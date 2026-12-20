"""Form 20 Election History, Booth Performance, Swing, Winner-Transfer Sankey & Overlay APIs."""
from __future__ import annotations

import json
from collections import Counter
from dataclasses import asdict
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from app.db import get_core_conn, rows_to_dicts
from app.filters import (
    BoothFilterParams,
    booth_scope_params,
    build_booth_where,
    parse_ac_list,
    parse_str_list,
)

router = APIRouter(prefix="/api/elections", tags=["elections"])


@router.get("/scorecard")
def get_multi_ac_scorecard(
    district: str | None = None,
    districts: str | None = None,
    pc_name: str | None = None,
    pcs: str | None = None,
    ac_no: int | None = None,
    ac_nos: str | None = None,
    winner_party: str | None = None,
    winner_parties: str | None = None,
    min_margin: float | None = None,
    max_margin: float | None = None,
    election_type: str = Query("VS", pattern="^(VS|LS)$"),
) -> dict[str, Any]:
    with get_core_conn() as conn:
        where_parts = ["fe.election_type = ?"]
        params: list[Any] = [election_type]
        for col, vals in (
            ("c.district", parse_str_list(district, districts)),
            ("c.pc_name", parse_str_list(pc_name, pcs)),
        ):
            if len(vals) == 1:
                where_parts.append(f"{col} = ?")
                params.append(vals[0])
            elif vals:
                where_parts.append(f"{col} IN ({','.join('?' * len(vals))})")
                params.extend(vals)
        ac_list = parse_ac_list(ac_no, ac_nos)
        if len(ac_list) == 1:
            where_parts.append("fe.ac_no = ?")
            params.append(ac_list[0])
        elif ac_list:
            where_parts.append(f"fe.ac_no IN ({','.join('?' * len(ac_list))})")
            params.extend(ac_list)

        w_sql = " AND ".join(where_parts)
        rows = rows_to_dicts(
            conn.execute(
                f"""
                WITH ranked AS (
                    SELECT
                        fe.*, c.district, c.pc_name,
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
        win_list = {w.upper() for w in parse_str_list(winner_party, winner_parties)}
        if win_list:
            rows = [r for r in rows if str(r.get("winner_party") or "").upper() in win_list]
        if min_margin is not None:
            rows = [r for r in rows if float(r.get("margin_pct") or 0) >= min_margin]
        if max_margin is not None:
            rows = [r for r in rows if float(r.get("margin_pct") or 0) <= max_margin]
    return {"election_type": election_type, "constituencies": rows}


def _sub_ac_booth_sql(ac_no: int, scope: BoothFilterParams) -> tuple[str, list[Any]]:
    kw = asdict(scope)
    for k in ("district", "districts", "pc_name", "pcs", "ac_no", "ac_nos", "winner_party", "winner_parties", "min_margin", "max_margin", "min_turnout", "max_turnout", "close_only", "election_year", "election_type"):
        kw[k] = None
    kw["close_only"] = False
    kw["ac_no"] = ac_no
    return build_booth_where(alias="b", **kw)


@router.get("/{ac_no}")
def get_ac_election_detail(
    ac_no: int,
    year: int | None = None,
    booth_sort: str = "margin_votes",
    booth_order: str = Query("asc", pattern="^(asc|desc)$"),
    winner_party: str | None = None,
    overlay_metric: str = Query("obc_pct", pattern="^(obc_pct|muslim_pct|sc_pct|general_pct|youth_18_25_pct)$"),
    scope: BoothFilterParams = Depends(booth_scope_params),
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

        allowed_sorts = {"margin_votes", "margin_pct", "winner_pct", "turnout_pct", "nota_votes", "winner_votes", "part_no"}
        s_col = booth_sort if booth_sort in allowed_sorts else "margin_votes"

        b_where, b_params = _sub_ac_booth_sql(ac_no, scope)
        clauses = ["fb.ac_no = ?", "fb.year = ?"]
        params: list[Any] = [ac_no, sel_year]
        if b_where:
            clauses.append(b_where.replace("WHERE ", ""))
            params.extend(b_params)
        if winner_party:
            clauses.append("UPPER(fb.winner_party) = UPPER(?)")
            params.append(winner_party)
        if scope.min_margin is not None:
            clauses.append("fb.margin_pct >= ?")
            params.append(scope.min_margin)
        if scope.max_margin is not None:
            clauses.append("fb.margin_pct <= ?")
            params.append(scope.max_margin)
        if scope.close_only:
            clauses.append("fb.margin_pct <= 5.0 AND fb.total_valid_votes > 0")
        if s_col == "margin_votes":
            clauses.append("fb.total_valid_votes > 0")
        elif s_col == "turnout_pct":
            clauses.append("fb.turnout_pct <= 100")

        booth_rows = rows_to_dicts(
            conn.execute(
                f"""
                SELECT
                    fb.part_no,
                    COALESCE(NULLIF(b.polling_station_name, ''), fb.form20_booth_name) AS polling_station_name,
                    b.block, b.urban_rural, b.dominant_caste,
                    b.obc_pct, b.muslim_pct, b.sc_pct, b.general_pct, b.youth_18_25_pct,
                    fb.turnout_pct, fb.winner_party, fb.winner_votes, fb.winner_pct,
                    fb.runner_up_party, fb.runner_up_votes, fb.margin_votes, fb.margin_pct, fb.nota_votes
                FROM form20_booths fb
                LEFT JOIN booths b ON b.ac_no = fb.ac_no AND b.part_no = fb.part_no
                WHERE {' AND '.join(clauses)}
                ORDER BY fb.{s_col} {booth_order.upper()}
                LIMIT 500
                """,
                params,
            ).fetchall()
        )

        # Correlation scatter across all matching booths in the AC for top party
        top_party = selected_elec["winner_party"]
        scatter_rows = rows_to_dicts(
            conn.execute(
                f"""
                SELECT
                    fb.part_no,
                    COALESCE(NULLIF(b.polling_station_name, ''), fb.form20_booth_name) AS polling_station_name,
                    b.total_voters, b.obc_pct, b.muslim_pct, b.sc_pct, b.general_pct, b.youth_18_25_pct, b.dominant_caste,
                    fb.winner_party, fb.margin_pct, fb.turnout_pct,
                    COALESCE(fc.vote_share_pct, fb.winner_pct) AS focus_party_pct
                FROM form20_booths fb
                JOIN booths b ON b.ac_no = fb.ac_no AND b.part_no = fb.part_no
                LEFT JOIN form20_candidates fc
                  ON fc.ac_no = fb.ac_no AND fc.part_no = fb.part_no AND fc.year = fb.year AND UPPER(fc.party) = UPPER(?)
                WHERE fb.ac_no = ? AND fb.year = ? AND fb.turnout_pct <= 100
                {( 'AND ' + b_where.replace('WHERE ', '') ) if b_where else ''}
                ORDER BY fb.part_no
                """,
                [top_party, ac_no, sel_year, *b_params],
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
        swing_parties = [
            r[0]
            for r in conn.execute(
                """
                SELECT UPPER(c22.party) AS p
                FROM form20_candidates c22
                JOIN form20_candidates c17
                  ON c17.ac_no = c22.ac_no AND c17.part_no = c22.part_no AND UPPER(c17.party) = UPPER(c22.party)
                WHERE c22.ac_no = ? AND c22.year = 2022 AND c17.year = 2017
                GROUP BY p
                HAVING COUNT(*) >= 10
                ORDER BY SUM(c22.votes) DESC
                """,
                (ac_no,),
            ).fetchall()
        ]

        top3_parties = [s["party"] for s in selected_elec["standings"][:3] if s.get("party")]
        overlay_rows: list[dict[str, Any]] = []
        if top3_parties:
            placeholders = ",".join("?" * len(top3_parties))
            overlay_rows = rows_to_dicts(
                conn.execute(
                    f"""
                    WITH tiered AS (
                        SELECT
                            b.ac_no, b.part_no,
                            NTILE(3) OVER (ORDER BY b.{overlay_metric}) AS tier_num
                        FROM booths b
                        JOIN form20_booths fb ON fb.ac_no = b.ac_no AND fb.part_no = b.part_no
                        WHERE b.ac_no = ? AND fb.year = ?
                        {( 'AND ' + b_where.replace('WHERE ', '') ) if b_where else ''}
                    )
                    SELECT
                        CASE t.tier_num
                            WHEN 1 THEN 'Low Share Booths'
                            WHEN 2 THEN 'Medium Share Booths'
                            ELSE 'High Share Booths'
                        END AS tier,
                        t.tier_num, fc.party,
                        ROUND(AVG(fc.vote_share_pct), 1) AS avg_vote_share_pct,
                        COUNT(DISTINCT fc.part_no) AS booths_count
                    FROM tiered t
                    JOIN form20_candidates fc
                      ON fc.ac_no = t.ac_no AND fc.part_no = t.part_no AND fc.year = ?
                    WHERE fc.party IN ({placeholders})
                    GROUP BY t.tier_num, fc.party
                    ORDER BY t.tier_num ASC, avg_vote_share_pct DESC
                    """,
                    [ac_no, sel_year, *b_params, sel_year, *top3_parties],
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
        "swing_parties": swing_parties,
        "booth_results": booth_rows,
        "booth_scatter": scatter_rows,
        "focus_party": top_party,
        "overlay": {"metric": overlay_metric, "rows": overlay_rows},
    }


@router.get("/{ac_no}/sankey")
def get_election_sankey(
    ac_no: int,
    election_type: str = Query("VS", pattern="^(VS|LS)$"),
    scope: BoothFilterParams = Depends(booth_scope_params),
) -> dict[str, Any]:
    """Return booth-level winner transfer links across available years for Sankey visualization."""
    b_where, b_params = _sub_ac_booth_sql(ac_no, scope)
    with get_core_conn() as conn:
        years = [
            int(r[0])
            for r in conn.execute(
                "SELECT DISTINCT year FROM form20_booths WHERE ac_no = ? AND election_type = ? ORDER BY year ASC",
                (ac_no, election_type),
            ).fetchall()
        ]
        if len(years) < 2:
            return {"years": years, "nodes": [], "links": [], "retained_booths": 0, "flipped_booths": 0}

        rows = conn.execute(
            f"""
            SELECT fb.part_no, fb.year, fb.winner_party
            FROM form20_booths fb
            LEFT JOIN booths b ON b.ac_no = fb.ac_no AND b.part_no = fb.part_no
            WHERE fb.ac_no = ? AND fb.election_type = ? AND fb.winner_party != ''
            {( 'AND ' + b_where.replace('WHERE ', '') ) if b_where else ''}
            ORDER BY fb.part_no, fb.year
            """,
            [ac_no, election_type, *b_params],
        ).fetchall()

    by_booth: dict[int, dict[int, str]] = {}
    for part_no, yr, wp in rows:
        by_booth.setdefault(int(part_no), {})[int(yr)] = str(wp).strip()

    use_years = years[-3:]  # Last 3 election cycles keep Sankey super readable
    edge_counts: Counter[tuple[str, str]] = Counter()
    node_set: set[str] = set()
    retained = 0
    flipped = 0

    for _part, ym in by_booth.items():
        for i in range(len(use_years) - 1):
            y1, y2 = use_years[i], use_years[i + 1]
            if y1 in ym and y2 in ym:
                src = f"{y1}: {ym[y1]}"
                dst = f"{y2}: {ym[y2]}"
                node_set.add(src)
                node_set.add(dst)
                edge_counts[(src, dst)] += 1
                if i == len(use_years) - 2:
                    if ym[y1] == ym[y2]:
                        retained += 1
                    else:
                        flipped += 1

    links = [
        {"source": s, "target": t, "value": v}
        for (s, t), v in edge_counts.items()
        if v > 0
    ]
    nodes = [{"name": n} for n in sorted(node_set)]
    return {
        "years": use_years,
        "nodes": nodes,
        "links": links,
        "retained_booths": retained,
        "flipped_booths": flipped,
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
                    c1.votes AS votes_from, c1.vote_share_pct AS pct_from,
                    c2.votes AS votes_to, c2.vote_share_pct AS pct_to,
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
        return {
            "ac_no": ac_no,
            "party": p_up,
            "year_from": year_from,
            "year_to": year_to,
            "matched_booths": 0,
            "avg_swing_pct": 0.0,
            "note": f"{p_up} did not contest independently in both {year_from} and {year_to} in AC {ac_no}.",
            "top_gains": [],
            "top_drops": [],
        }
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
