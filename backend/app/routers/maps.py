"""Prayaganchal 40-Constituency Regional Map Data API."""
from __future__ import annotations

import json
from typing import Any
from fastapi import APIRouter

from app.db import get_core_conn, rows_to_dicts

router = APIRouter(prefix="/api/maps", tags=["maps"])


@router.get("/prayaganchal")
def get_prayaganchal_map_data() -> dict[str, Any]:
    """Return constituency-level election + demographic metrics for all Prayaganchal seats."""
    with get_core_conn() as conn:
        cons = rows_to_dicts(
            conn.execute(
                """
                SELECT
                    ac_no, ac_name, ac_reservation, pc_no, pc_name, district,
                    booths_count, total_voters,
                    ROUND(100.0 * hindu_voters / NULLIF(total_voters, 0), 1) AS hindu_pct,
                    muslim_pct, obc_pct, sc_pct, general_pct, youth_pct,
                    females_per_1000m, caste_coverage_pct
                FROM constituencies
                ORDER BY ac_no
                """
            ).fetchall()
        )

        # Dominant caste per AC from booth totals weighted by voter count
        dom_rows = conn.execute(
            """
            SELECT ac_no, dominant_caste, SUM(total_voters) AS w
            FROM booths
            WHERE dominant_caste != '' AND dominant_caste != 'Unknown'
            GROUP BY ac_no, dominant_caste
            ORDER BY ac_no, w DESC
            """
        ).fetchall()
        dom_by_ac: dict[int, str] = {}
        for r in dom_rows:
            if r["ac_no"] not in dom_by_ac:
                dom_by_ac[r["ac_no"]] = r["dominant_caste"]

        # Form 20 election summaries per AC & year
        elec_rows = conn.execute(
            """
            SELECT ac_no, year, election_type, winner_name, winner_party, winner_pct,
                   margin_votes, margin_pct, turnout_pct, standings_json
            FROM form20_elections
            ORDER BY ac_no, year ASC
            """
        ).fetchall()

        by_ac_yr: dict[int, dict[tuple[int, str], dict[str, Any]]] = {}
        for r in elec_rows:
            standings = json.loads(r["standings_json"] or "[]")
            party_shares = {str(s.get("party", "")).upper(): float(s.get("vote_share_pct", 0.0)) for s in standings if s.get("party")}
            by_ac_yr.setdefault(r["ac_no"], {})[(int(r["year"]), str(r["election_type"]))] = {
                "winner_name": r["winner_name"] or "",
                "winner_party": r["winner_party"] or "",
                "winner_pct": float(r["winner_pct"] or 0.0),
                "margin_votes": int(r["margin_votes"] or 0),
                "margin_pct": float(r["margin_pct"] or 0.0),
                "turnout_pct": float(r["turnout_pct"] or 0.0),
                "party_shares": party_shares,
            }

    seats: list[dict[str, Any]] = []
    districts_set: set[str] = set()
    pcs_set: set[str] = set()
    parties_set: set[str] = set()
    castes_set: set[str] = set()

    for c in cons:
        ac = int(c["ac_no"])
        ymap = by_ac_yr.get(ac, {})
        e22 = ymap.get((2022, "VS")) or {}
        e17 = ymap.get((2017, "VS")) or {}
        e12 = ymap.get((2012, "VS")) or {}
        e19 = ymap.get((2019, "LS")) or {}

        # Fallback latest VS if 2022 wasn't keyed cleanly
        if not e22 and ymap:
            vs_keys = sorted([k for k in ymap if k[1] == "VS"], reverse=True)
            if vs_keys:
                e22 = ymap[vs_keys[0]]

        sp_swing = None
        bjp_swing = None
        if e22 and e17:
            s22, s17 = e22.get("party_shares", {}), e17.get("party_shares", {})
            if "SP" in s22 and "SP" in s17:
                sp_swing = round(s22["SP"] - s17["SP"], 2)
            if "BJP" in s22 and "BJP" in s17:
                bjp_swing = round(s22["BJP"] - s17["BJP"], 2)

        dom_caste = dom_by_ac.get(ac, "Unmapped")
        w22_party = e22.get("winner_party", "N/A") or "N/A"
        districts_set.add(c["district"])
        pcs_set.add(c["pc_name"])
        if w22_party != "N/A":
            parties_set.add(w22_party)
        if dom_caste != "Unmapped":
            castes_set.add(dom_caste)

        seats.append(
            {
                **c,
                "dominant_caste": dom_caste,
                "winner_2022_party": w22_party,
                "winner_2022_name": e22.get("winner_name", ""),
                "margin_2022_pct": e22.get("margin_pct", 0.0),
                "margin_2022_votes": e22.get("margin_votes", 0),
                "turnout_2022_pct": e22.get("turnout_pct", 0.0),
                "winner_2017_party": e17.get("winner_party", "N/A") or "N/A",
                "winner_2012_party": e12.get("winner_party", "N/A") or "N/A",
                "winner_2019_ls_party": e19.get("winner_party", "N/A") or "N/A",
                "sp_swing_17_22": sp_swing,
                "bjp_swing_17_22": bjp_swing,
            }
        )

    return {
        "total_seats": len(seats),
        "seats": seats,
        "filters": {
            "districts": sorted(districts_set),
            "pcs": sorted(pcs_set),
            "parties_2022": sorted(parties_set),
            "dominant_castes": sorted(castes_set),
        },
    }
