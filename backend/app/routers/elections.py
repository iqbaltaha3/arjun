"""Form 20 Election History, Booth Performance, Swing & Demographic Overlay APIs."""
from __future__ import annotations

import json
from typing import Any
from fastapi import APIRouter, HTTPException, Query

from app.db import get_core_conn, rows_to_dicts
from app.routers.overview import parse_ac_list

router = APIRouter(prefix="/api/elections", tags=["elections"])


@router.get("/scorecard")
def get_multi_ac_scorecard(
    district: str | None = None,
    pc_name: str | None = None,
    ac_no: int | None = None,
    ac_nos: str | None = None,
    election_type: str = Query("VS", pattern="^(VS|LS)$"),
) -> dict[str, Any]:
    with get_core_conn() as conn:
        where_parts = ["fe.election_type = ?"]
        params: list[Any] = [election_type]
        if district:
            where_parts.append("c.district = ?")
            params.append(district)
        if pc_name:
            where_parts.append("c.pc_name = ?")
            params.append(pc_name)
        ac_list = parse_ac_list(ac_no, ac_nos)
        if len(ac_list) == 1:
            where_parts.append("fe.ac_no = ?")
            params.append(ac_list[0])
        elif ac_list:
            ph = ",".join("?" * len(ac_list))
            where_parts.append(f"fe.ac_no IN ({ph})")
            params.extend(ac_list)

        w_sql = " AND ".join(where_parts)
        rows = rows_to_dicts(
            conn.execute(
                f"""
                WITH ranked AS (
                    SELECT
                        fe.*,
                        c.district,
                        c.pc_name,
                        ROW_NUMBER() OVER (PARTITION BY fe.ac_no ORDER BY fe.year DESC) AS rn
                    FROM form20_elections fe
                    JOIN constituencies c ON c.ac_no = fe.ac_no
                    WHERE {w_sql}
                )
                SELECT
                    ac_no, ac_name, district, pc_name, year, election_type,
                    booths_extracted, total_turnout, turnout_pct,
                    winner_name, winner_party, winner_votes, winner_pct,
                    runner_up_name, runner_up_party, runner_up_votes,
                    margin_votes, margin_pct, arithmetic_pass_pct
                FROM ranked
                WHERE rn = 1
                ORDER BY margin_votes ASC
                """,
                params,
            ).fetchall()
        )
    return {"election_type": election_type, "constituencies": rows}


@router.get("/{ac_no}")
def get_ac_election_detail(
    ac_no: int,
    year: int | None = None,
    booth_sort: str = "margin_votes",
    booth_order: str = Query("asc", pattern="^(asc|desc)$"),
    winner_party: str | None = None,
    overlay_metric: str = Query("obc_pct", pattern="^(obc_pct|muslim_pct|sc_pct|general_pct|youth_18_25_pct)$"),
) -> dict[str, Any]:
    with get_core_conn() as conn:
        elections = rows_to_dicts(
            conn.execute(
                "SELECT * FROM form20_elections WHERE ac_no = ? ORDER BY year ASC",
                (ac_no,),
            ).fetchall()
        )
        if not elections:
            raise HTTPException(status_code=404, detail=f"No Form 20 data found for AC {ac_no}.")

        for e in elections:
            e["standings"] = json.loads(e.pop("standings_json", "[]") or "[]")

        sel_year = year or elections[-1]["year"]
        selected_elec = next((e for e in elections if e["year"] == sel_year), elections[-1])
        sel_year = selected_elec["year"]

        # Multi-year trend for top parties
        trend = []
        for e in elections:
            for s in e["standings"][:5]:
                if s.get("party") in ("Unlisted", "IND") and s.get("vote_share_pct", 0) < 5.0:
                    continue
                trend.append(
                    {
                        "year": e["year"],
                        "election_type": e["election_type"],
                        "label": f"{e['year']} ({e['election_type']})",
                        "party": s["party"],
                        "vote_share_pct": s["vote_share_pct"],
                        "total_votes": s["total_votes"],
                    }
                )

        allowed_sorts = {"margin_votes", "winner_pct", "turnout_pct", "nota_votes", "winner_votes"}
        s_col = booth_sort if booth_sort in allowed_sorts else "margin_votes"

        b_clauses = ["fb.ac_no = ?", "fb.year = ?"]
        b_params: list[Any] = [ac_no, sel_year]
        if winner_party:
            b_clauses.append("fb.winner_party = ?")
            b_params.append(winner_party)
        if s_col == "margin_votes":
            b_clauses.append("fb.total_valid_votes > 0")
        elif s_col == "turnout_pct":
            b_clauses.append("fb.turnout_pct <= 100")

        booth_rows = rows_to_dicts(
            conn.execute(
                f"""
                SELECT
                    fb.part_no,
                    COALESCE(NULLIF(b.polling_station_name, ''), fb.form20_booth_name) AS polling_station_name,
                    fb.turnout_pct,
                    fb.winner_party,
                    fb.winner_votes,
                    fb.winner_pct,
                    fb.runner_up_party,
                    fb.runner_up_votes,
                    fb.margin_votes,
                    fb.nota_votes
                FROM form20_booths fb
                LEFT JOIN booths b ON b.ac_no = fb.ac_no AND b.part_no = fb.part_no
                WHERE {' AND '.join(b_clauses)}
                ORDER BY fb.{s_col} {booth_order.upper()}
                LIMIT 50
                """,
                b_params,
            ).fetchall()
        )

        close_count = conn.execute(
            "SELECT COUNT(*) FROM form20_booths WHERE ac_no = ? AND year = ? AND total_valid_votes > 0 AND margin_votes <= 25",
            (ac_no, sel_year),
        ).fetchone()[0]

        parties_present = [
            r[0]
            for r in conn.execute(
                "SELECT DISTINCT winner_party FROM form20_booths WHERE ac_no = ? AND year = ? AND winner_party != '' ORDER BY 1",
                (ac_no, sel_year),
            ).fetchall()
        ]

        # Demographic x Form 20 Tier Overlay (Low / Medium / High share booths for top 3 parties)
        top3_parties = [s["party"] for s in selected_elec["standings"][:3] if s.get("party")]
        overlay_rows: list[dict[str, Any]] = []
        if top3_parties:
            placeholders = ",".join("?" * len(top3_parties))
            overlay_rows = rows_to_dicts(
                conn.execute(
                    f"""
                    WITH tiered AS (
                        SELECT
                            b.ac_no,
                            b.part_no,
                            NTILE(3) OVER (ORDER BY b.{overlay_metric}) AS tier_num
                        FROM booths b
                        JOIN form20_booths fb ON fb.ac_no = b.ac_no AND fb.part_no = b.part_no
                        WHERE b.ac_no = ? AND fb.year = ?
                    )
                    SELECT
                        CASE t.tier_num
                            WHEN 1 THEN 'Low Share Booths'
                            WHEN 2 THEN 'Medium Share Booths'
                            ELSE 'High Share Booths'
                        END AS tier,
                        t.tier_num,
                        fc.party,
                        ROUND(AVG(fc.vote_share_pct), 1) AS avg_vote_share_pct,
                        COUNT(DISTINCT fc.part_no) AS booths_count
                    FROM tiered t
                    JOIN form20_candidates fc
                      ON fc.ac_no = t.ac_no AND fc.part_no = t.part_no AND fc.year = ?
                    WHERE fc.party IN ({placeholders})
                    GROUP BY t.tier_num, fc.party
                    ORDER BY t.tier_num ASC, avg_vote_share_pct DESC
                    """,
                    [ac_no, sel_year, sel_year, *top3_parties],
                ).fetchall()
            )

    return {
        "ac_no": ac_no,
        "selected_year": sel_year,
        "selected_election": selected_elec,
        "close_booths_count": close_count,
        "available_elections": [{"year": e["year"], "election_type": e["election_type"]} for e in elections],
        "trend": trend,
        "parties_present": parties_present,
        "booth_results": booth_rows,
        "overlay": {"metric": overlay_metric, "rows": overlay_rows},
    }


@router.get("/{ac_no}/swing")
def get_party_swing(
    ac_no: int,
    party: str = "SP",
    year_from: int = 2017,
    year_to: int = 2022,
    limit: int = Query(25, ge=5, le=100),
) -> dict[str, Any]:
    p_up = party.strip().upper()
    with get_core_conn() as conn:
        rows = rows_to_dicts(
            conn.execute(
                """
                SELECT
                    c1.part_no,
                    COALESCE(b.polling_station_name, '') AS polling_station_name,
                    c1.votes AS votes_from,
                    c1.vote_share_pct AS pct_from,
                    c2.votes AS votes_to,
                    c2.vote_share_pct AS pct_to,
                    ROUND(c2.vote_share_pct - c1.vote_share_pct, 2) AS swing_pct
                FROM form20_candidates c1
                JOIN form20_candidates c2
                  ON c1.ac_no = c2.ac_no AND c1.part_no = c2.part_no AND UPPER(c1.party) = UPPER(c2.party)
                LEFT JOIN booths b ON b.ac_no = c1.ac_no AND b.part_no = c1.part_no
                WHERE c1.ac_no = ? AND c1.year = ? AND c2.year = ? AND UPPER(c1.party) = ?
                ORDER BY swing_pct DESC
                """,
                (ac_no, year_from, year_to, p_up),
            ).fetchall()
        )
    if not rows:
        raise HTTPException(status_code=404, detail=f"No swing rows for {p_up} ({year_from}->{year_to}) in AC {ac_no}.")
    avg_swing = round(sum(r["swing_pct"] for r in rows) / len(rows), 2)
    return {
        "ac_no": ac_no,
        "party": p_up,
        "year_from": year_from,
        "year_to": year_to,
        "matched_booths": len(rows),
        "avg_swing_pct": avg_swing,
        "top_gains": rows[:limit],
        "top_drops": list(reversed(rows[-10:])),
    }
