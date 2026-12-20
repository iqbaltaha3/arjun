"""Overview, Dynamic Faceted Filters, Spatial Booth Studio & Cluster APIs backed by electoral_core.db."""
from __future__ import annotations

import json
from dataclasses import asdict
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from app.db import get_core_conn, get_voters_conn, rows_to_dicts
from app.filters import (
    BoothFilterParams,
    booth_scope_params,
    build_booth_where,
    parse_ac_list,
    resolve_voter_scope_from_core,
)

router = APIRouter(prefix="/api", tags=["overview"])


@router.get("/filters/options")
def get_filter_options(
    district: str | None = None,
    pc_name: str | None = None,
    ac_no: int | None = None,
    ac_nos: str | None = None,
    tehsil: str | None = None,
    urban_rural: str | None = None,
    block: str | None = None,
) -> dict[str, Any]:
    with get_core_conn() as conn:
        all_districts = [r[0] for r in conn.execute("SELECT DISTINCT district FROM booths WHERE district != '' ORDER BY 1").fetchall()]
        w1, p1 = build_booth_where(district=district)
        pcs = [r[0] for r in conn.execute(f"SELECT DISTINCT pc_name FROM booths {w1} ORDER BY 1", p1).fetchall() if r[0]]
        w2, p2 = build_booth_where(district=district, pc_name=pc_name)
        acs = rows_to_dicts(
            conn.execute(
                f"SELECT DISTINCT ac_no, ac_name, district, pc_name FROM booths {w2} ORDER BY ac_no",
                p2,
            ).fetchall()
        )
        w3, p3 = build_booth_where(
            district=district, pc_name=pc_name, ac_no=ac_no, ac_nos=ac_nos,
            tehsil=tehsil, urban_rural=urban_rural, block=block,
        )
        tehsils = [r[0] for r in conn.execute(f"SELECT DISTINCT tehsil FROM booths {w3} ORDER BY 1", p3).fetchall() if r[0]]
        blocks = [r[0] for r in conn.execute(f"SELECT DISTINCT block FROM booths {w3} ORDER BY 1", p3).fetchall() if r[0]]
        wards = [r[0] for r in conn.execute(f"SELECT DISTINCT ward FROM booths {w3} ORDER BY 1", p3).fetchall() if r[0]]
        panchayats = [r[0] for r in conn.execute(f"SELECT DISTINCT panchayat FROM booths {w3} ORDER BY 1", p3).fetchall() if r[0]]
        pin_codes = [r[0] for r in conn.execute(f"SELECT DISTINCT pin_code FROM booths {w3} ORDER BY 1", p3).fetchall() if r[0]]
        ac_list = parse_ac_list(ac_no, ac_nos)
        booths = []
        if len(ac_list) == 1:
            booths = rows_to_dicts(
                conn.execute(
                    f"SELECT part_no, polling_station_name FROM booths {w3} ORDER BY part_no",
                    p3,
                ).fetchall()
            )
        return {
            "districts": all_districts,
            "pcs": pcs,
            "acs": acs,
            "tehsils": tehsils,
            "blocks": blocks,
            "wards": wards,
            "panchayats": panchayats[:400],
            "pin_codes": pin_codes,
            "booths": booths,
        }


def _facet_counts(conn, col: str, where_sql: str, params: list[Any], limit: int = 350) -> list[dict[str, Any]]:
    cond = f"{col} != '' AND {col} IS NOT NULL"
    w = f"{where_sql} AND {cond}" if where_sql else f"WHERE {cond}"
    return rows_to_dicts(
        conn.execute(
            f"""
            SELECT {col} AS value, COUNT(*) AS booths, COALESCE(SUM(total_voters), 0) AS voters
            FROM booths {w}
            GROUP BY {col}
            ORDER BY voters DESC, {col} ASC
            LIMIT ?
            """,
            [*params, limit],
        ).fetchall()
    )


@router.get("/filters/facets")
def get_dynamic_facets(
    scope: BoothFilterParams = Depends(booth_scope_params),
    year: int = 2022,
    election_type: str = Query("VS", pattern="^(VS|LS)$"),
) -> dict[str, Any]:
    """Return dynamic cascading filter options with live booth & voter counts under active scope."""
    kw = asdict(scope)
    # Build peer facets without locking the target dimension so multi-select remains bidirectional
    w_all, p_all = build_booth_where(**kw)
    kw_no_dist = {**kw, "district": None, "districts": None}
    w_dist, p_dist = build_booth_where(**kw_no_dist)
    kw_no_pc = {**kw, "pc_name": None, "pcs": None}
    w_pc, p_pc = build_booth_where(**kw_no_pc)
    kw_no_ac = {**kw, "ac_no": None, "ac_nos": None, "part_no": None, "part_nos": None}
    w_ac, p_ac = build_booth_where(**kw_no_ac)

    with get_core_conn() as conn:
        districts = _facet_counts(conn, "district", w_dist, p_dist, limit=50)
        pcs = _facet_counts(conn, "pc_name", w_pc, p_pc, limit=50)
        acs = rows_to_dicts(
            conn.execute(
                f"""
                SELECT ac_no, ac_name, district, pc_name, COUNT(*) AS booths, COALESCE(SUM(total_voters), 0) AS voters
                FROM booths {w_ac}
                GROUP BY ac_no, ac_name, district, pc_name
                ORDER BY ac_no ASC
                """,
                p_ac,
            ).fetchall()
        )
        tehsils = _facet_counts(conn, "tehsil", w_all, p_all, limit=100)
        blocks = _facet_counts(conn, "block", w_all, p_all, limit=200)
        panchayats = _facet_counts(conn, "panchayat", w_all, p_all, limit=400)
        wards = _facet_counts(conn, "ward", w_all, p_all, limit=300)
        pin_codes = _facet_counts(conn, "pin_code", w_all, p_all, limit=250)
        dominant_castes = _facet_counts(conn, "dominant_caste", w_all, p_all, limit=80)

        kw_no_party = {**kw, "winner_party": None, "winner_parties": None}
        w_party, p_party = build_booth_where(alias="b", **kw_no_party)
        w_party_sql = (w_party + " AND " if w_party else "WHERE ") + "fb.year = ? AND fb.election_type = ? AND fb.winner_party != ''"
        parties = rows_to_dicts(
            conn.execute(
                f"""
                SELECT fb.winner_party AS value, COUNT(*) AS booths, COALESCE(SUM(b.total_voters), 0) AS voters
                FROM booths b
                JOIN form20_booths fb ON fb.ac_no = b.ac_no AND fb.part_no = b.part_no
                {w_party_sql}
                GROUP BY fb.winner_party
                ORDER BY booths DESC
                """,
                [*p_party, year, election_type],
            ).fetchall()
        )
        # Keep parties query clean & unambiguous
        years = rows_to_dicts(
            conn.execute("SELECT DISTINCT year, election_type FROM form20_elections ORDER BY year DESC, election_type ASC").fetchall()
        )

        # Matching booths for direct picker when <= 600 booths
        summary = dict(
            conn.execute(
                f"""
                SELECT
                    COUNT(*) AS matching_booths,
                    COALESCE(SUM(total_voters), 0) AS matching_voters,
                    ROUND(MIN(obc_pct), 1) AS min_obc, ROUND(MAX(obc_pct), 1) AS max_obc,
                    ROUND(MIN(muslim_pct), 1) AS min_muslim, ROUND(MAX(muslim_pct), 1) AS max_muslim,
                    ROUND(MIN(youth_18_25_pct), 1) AS min_youth, ROUND(MAX(youth_18_25_pct), 1) AS max_youth
                FROM booths {w_all}
                """,
                p_all,
            ).fetchone()
        )
        booths: list[dict[str, Any]] = []
        if int(summary.get("matching_booths") or 0) <= 650:
            booths = rows_to_dicts(
                conn.execute(
                    f"SELECT ac_no, part_no, polling_station_name, total_voters FROM booths {w_all} ORDER BY ac_no, part_no",
                    p_all,
                ).fetchall()
            )

        # Sections inside scope when <= 4 ACs
        sections: list[dict[str, Any]] = []
        if len(acs) <= 4 and int(summary.get("matching_booths") or 0) <= 1800:
            sections = rows_to_dicts(
                conn.execute(
                    f"""
                    SELECT bs.section_name AS value, COUNT(*) AS booths, SUM(bs.total_voters) AS voters
                    FROM booth_sections bs
                    JOIN booths b ON b.ac_no = bs.ac_no AND b.part_no = bs.part_no
                    {build_booth_where(alias='b', **kw)[0]}
                    GROUP BY bs.section_name
                    HAVING value != ''
                    ORDER BY voters DESC
                    LIMIT 250
                    """,
                    build_booth_where(alias="b", **kw)[1],
                ).fetchall()
            )

    return {
        "districts": districts,
        "pcs": pcs,
        "acs": acs,
        "tehsils": tehsils,
        "blocks": blocks,
        "panchayats": panchayats,
        "wards": wards,
        "pin_codes": pin_codes,
        "dominant_castes": dominant_castes,
        "parties": parties,
        "years": years,
        "sections": sections,
        "booths": booths,
        "summary": summary,
    }


@router.get("/filters/castes")
def get_dynamic_castes(
    scope: BoothFilterParams = Depends(booth_scope_params),
    religion: str | None = None,
    social_category: str | None = None,
    limit: int = Query(100, ge=10, le=300),
) -> dict[str, Any]:
    """Return top castes with headcounts under current scope (uses voters.db when scoped <= 6 ACs, else booth rollups)."""
    kw = asdict(scope)
    kw.pop("search", None)
    kw.pop("min_voters", None)
    kw.pop("max_voters", None)
    kw.pop("min_caste_cov", None)
    has_scope, scope_sql, scope_params, ac_list = resolve_voter_scope_from_core(**kw)

    if has_scope and ac_list and len(ac_list) <= 6:
        clauses = [scope_sql, "caste != 'Undetermined'"]
        params: list[Any] = [*scope_params]
        if religion:
            rels = [r.strip() for r in religion.split(",") if r.strip()]
            if rels:
                clauses.append(f"religion IN ({','.join('?' * len(rels))})")
                params.extend(rels)
        if social_category:
            cats = [c.strip() for c in social_category.split(",") if c.strip()]
            if cats:
                clauses.append(f"social_category IN ({','.join('?' * len(cats))})")
                params.extend(cats)
        w = "WHERE " + " AND ".join(clauses)
        with get_voters_conn() as conn:
            rows = rows_to_dicts(
                conn.execute(
                    f"""
                    SELECT caste AS value, social_category, COUNT(*) AS voters
                    FROM voters {w}
                    GROUP BY caste, social_category
                    ORDER BY voters DESC
                    LIMIT ?
                    """,
                    [*params, limit],
                ).fetchall()
            )
        return {"source": "voters_db", "castes": rows}

    # Fast fallback across all 40 seats using booth dominant_caste rollups (<5ms)
    w_all, p_all = build_booth_where(**asdict(scope))
    cond = "dominant_caste != '' AND dominant_caste != 'Undetermined' AND dominant_caste != 'Unknown'"
    w = f"{w_all} AND {cond}" if w_all else f"WHERE {cond}"
    with get_core_conn() as conn:
        rows = rows_to_dicts(
            conn.execute(
                f"""
                SELECT dominant_caste AS value, '' AS social_category, SUM(total_voters) AS voters
                FROM booths {w}
                GROUP BY dominant_caste
                ORDER BY voters DESC
                LIMIT ?
                """,
                [*p_all, limit],
            ).fetchall()
        )
    return {"source": "booths_rollup", "castes": rows}


@router.get("/overview")
def get_overview(
    scope: BoothFilterParams = Depends(booth_scope_params),
    group_by: str = Query("ac", pattern="^(ac|pc|district|tehsil|block|pin_code|panchayat)$"),
) -> dict[str, Any]:
    where_sql, params = build_booth_where(**asdict(scope))
    grp_map = {
        "ac": ("ac_no, ac_name, ac_reservation, district, pc_name", "total_voters DESC"),
        "pc": ("pc_name", "total_voters DESC"),
        "district": ("district", "total_voters DESC"),
        "tehsil": ("district, tehsil", "total_voters DESC"),
        "block": ("district, ac_name, urban_rural, COALESCE(NULLIF(block,''), NULLIF(ward,''), 'Other') AS local_unit", "total_voters DESC"),
        "pin_code": ("district, COALESCE(NULLIF(pin_code,''), 'Unmapped') AS pin_code", "total_voters DESC"),
        "panchayat": ("district, block, COALESCE(NULLIF(panchayat,''), NULLIF(ward,''), 'Other') AS panchayat", "total_voters DESC"),
    }
    grp_cols, order_by = grp_map[group_by]
    if group_by == "block":
        grp_expr = "district, ac_name, urban_rural, COALESCE(NULLIF(block,''), NULLIF(ward,''), 'Other')"
    elif group_by == "pin_code":
        grp_expr = "district, COALESCE(NULLIF(pin_code,''), 'Unmapped')"
    elif group_by == "panchayat":
        grp_expr = "district, block, COALESCE(NULLIF(panchayat,''), NULLIF(ward,''), 'Other')"
    else:
        grp_expr = grp_cols

    with get_core_conn() as conn:
        kpis = dict(
            conn.execute(
                f"""
                SELECT
                    COUNT(DISTINCT ac_no) AS ac_count,
                    COUNT(DISTINCT district) AS district_count,
                    COUNT(*) AS booth_count,
                    COALESCE(SUM(total_voters), 0) AS total_voters,
                    COALESCE(SUM(male_voters), 0) AS male_voters,
                    COALESCE(SUM(female_voters), 0) AS female_voters,
                    COALESCE(SUM(age_18_25), 0) AS youth_voters,
                    COALESCE(SUM(hindu_voters), 0) AS hindu_voters,
                    COALESCE(SUM(muslim_voters), 0) AS muslim_voters,
                    MAX(0, COALESCE(SUM(total_voters), 0) - COALESCE(SUM(hindu_voters), 0) - COALESCE(SUM(muslim_voters), 0)) AS undetermined_religion_voters,
                    COALESCE(SUM(general_voters), 0) AS general_voters,
                    COALESCE(SUM(obc_voters), 0) AS obc_voters,
                    COALESCE(SUM(sc_voters), 0) AS sc_voters,
                    COALESCE(SUM(st_voters), 0) AS st_voters,
                    COALESCE(SUM(caste_identified_voters), 0) AS caste_identified_voters,
                    ROUND(AVG(avg_age), 1) AS avg_age,
                    ROUND(AVG(avg_household_size), 2) AS avg_household_size
                FROM booths {where_sql}
                """,
                params,
            ).fetchone()
        )
        rows = rows_to_dicts(
            conn.execute(
                f"""
                SELECT
                    {grp_cols},
                    COUNT(*) AS booths,
                    SUM(total_voters) AS total_voters,
                    ROUND(AVG(total_voters)) AS avg_booth_size,
                    CAST(ROUND(1000.0 * SUM(female_voters) / NULLIF(SUM(male_voters), 0)) AS INTEGER) AS females_per_1000m,
                    ROUND(100.0 * SUM(age_18_25) / NULLIF(SUM(total_voters), 0), 1) AS youth_pct,
                    ROUND(100.0 * SUM(hindu_voters) / NULLIF(SUM(total_voters), 0), 1) AS hindu_pct,
                    ROUND(100.0 * SUM(muslim_voters) / NULLIF(SUM(total_voters), 0), 1) AS muslim_pct,
                    ROUND(100.0 * SUM(general_voters) / NULLIF(SUM(total_voters), 0), 1) AS general_pct,
                    ROUND(100.0 * SUM(obc_voters) / NULLIF(SUM(total_voters), 0), 1) AS obc_pct,
                    ROUND(100.0 * SUM(sc_voters) / NULLIF(SUM(total_voters), 0), 1) AS sc_pct,
                    ROUND(100.0 * SUM(st_voters) / NULLIF(SUM(total_voters), 0), 1) AS st_pct,
                    ROUND(100.0 * SUM(caste_identified_voters) / NULLIF(SUM(total_voters), 0), 1) AS caste_coverage_pct,
                    ROUND(AVG(enp_index), 2) AS avg_enp
                FROM booths {where_sql}
                GROUP BY {grp_expr}
                ORDER BY {order_by}
                LIMIT 250
                """,
                params,
            ).fetchall()
        )
    return {"kpis": kpis, "breakdown": rows}


@router.get("/booths")
def list_booths(
    scope: BoothFilterParams = Depends(booth_scope_params),
    year: int = 2022,
    election_type: str = Query("VS", pattern="^(VS|LS)$"),
    sort_by: str = "total_voters",
    order: str = Query("desc", pattern="^(asc|desc)$"),
    limit: int = Query(150, ge=1, le=800),
) -> dict[str, Any]:
    allowed_sort = {
        "total_voters": "b.total_voters",
        "youth_18_25_pct": "b.youth_18_25_pct",
        "muslim_pct": "b.muslim_pct",
        "obc_pct": "b.obc_pct",
        "sc_pct": "b.sc_pct",
        "general_pct": "b.general_pct",
        "female_ratio_pct": "b.female_ratio_pct",
        "avg_household_size": "b.avg_household_size",
        "caste_coverage_pct": "b.caste_coverage_pct",
        "enp_index": "b.enp_index",
        "part_no": "b.part_no",
        "margin_pct": "COALESCE(fb.margin_pct, 999)",
        "turnout_pct": "COALESCE(fb.turnout_pct, 0)",
    }
    s_expr = allowed_sort.get(sort_by, "b.total_voters")
    where_sql, params = build_booth_where(alias="b", **asdict(scope))

    with get_core_conn() as conn:
        total = conn.execute(f"SELECT COUNT(*) FROM booths b {where_sql}", params).fetchone()[0]
        rows = rows_to_dicts(
            conn.execute(
                f"""
                SELECT
                    b.ac_no, b.ac_name, b.district, b.pc_name, b.part_no, b.polling_station_name,
                    b.polling_station_address, b.tehsil, b.block, b.panchayat, b.ward, b.town_village,
                    b.pin_code, b.urban_rural, b.total_voters, b.male_voters, b.female_voters,
                    b.female_ratio_pct, b.females_per_1000m, b.avg_age, b.youth_18_25_pct,
                    b.senior_60_plus_pct, b.hindu_pct, b.muslim_pct, b.general_pct, b.obc_pct,
                    b.sc_pct, b.st_pct, b.caste_coverage_pct, b.dominant_caste, b.top_3_castes,
                    b.unique_households, b.avg_household_size, b.enp_index, b.top_3_caste_pct,
                    bc.lat, bc.lon, bc.coord_source,
                    fb.winner_party, fb.winner_pct, fb.runner_up_party, fb.margin_pct, fb.margin_votes, fb.turnout_pct
                FROM booths b
                LEFT JOIN booth_coords bc ON bc.ac_no = b.ac_no AND bc.part_no = b.part_no
                LEFT JOIN form20_booths fb
                  ON fb.ac_no = b.ac_no AND fb.part_no = b.part_no AND fb.year = ? AND fb.election_type = ?
                {where_sql}
                ORDER BY {s_expr} {order.upper()}
                LIMIT ?
                """,
                [year, election_type, *params, limit],
            ).fetchall()
        )
    return {"total_matching": total, "booths": rows}


@router.get("/booths/analytics")
def get_booth_analytics(
    scope: BoothFilterParams = Depends(booth_scope_params),
    year: int = 2022,
    election_type: str = Query("VS", pattern="^(VS|LS)$"),
    compare_year: int = 2017,
    swing_party: str = "SP",
    limit: int = Query(3000, ge=50, le=17000),
) -> dict[str, Any]:
    """Return booth feature vectors + GPS centroids + Form 20 metrics & swing for 2D/3D charts and maps."""
    where_sql, params = build_booth_where(alias="b", **asdict(scope))
    sp_up = swing_party.strip().upper()
    with get_core_conn() as conn:
        total = conn.execute(f"SELECT COUNT(*) FROM booths b {where_sql}", params).fetchone()[0]
        rows = rows_to_dicts(
            conn.execute(
                f"""
                SELECT
                    b.ac_no, b.ac_name, b.district, b.part_no, b.polling_station_name,
                    b.tehsil, b.block, b.panchayat, b.ward, b.pin_code, b.urban_rural,
                    b.total_voters, b.females_per_1000m, b.youth_18_25_pct, b.senior_60_plus_pct,
                    b.hindu_pct, b.muslim_pct, b.general_pct, b.obc_pct, b.sc_pct,
                    b.caste_coverage_pct, b.dominant_caste, b.avg_household_size, b.enp_index,
                    bc.lat, bc.lon, bc.cluster_lat, bc.cluster_lon, bc.coord_source,
                    fb.winner_party, fb.winner_pct, fb.runner_up_party, fb.margin_pct, fb.margin_votes, fb.turnout_pct,
                    ROUND(c_to.vote_share_pct - c_from.vote_share_pct, 2) AS swing_pct
                FROM booths b
                LEFT JOIN booth_coords bc ON bc.ac_no = b.ac_no AND bc.part_no = b.part_no
                LEFT JOIN form20_booths fb
                  ON fb.ac_no = b.ac_no AND fb.part_no = b.part_no AND fb.year = ? AND fb.election_type = ?
                LEFT JOIN form20_candidates c_to
                  ON c_to.ac_no = b.ac_no AND c_to.part_no = b.part_no AND c_to.year = ? AND UPPER(c_to.party) = ?
                LEFT JOIN form20_candidates c_from
                  ON c_from.ac_no = b.ac_no AND c_from.part_no = b.part_no AND c_from.year = ? AND UPPER(c_from.party) = ?
                {where_sql}
                ORDER BY b.ac_no, b.part_no
                LIMIT ?
                """,
                [year, election_type, year, sp_up, compare_year, sp_up, *params, limit],
            ).fetchall()
        )
    turnouts = [float(r["turnout_pct"]) for r in rows if r.get("turnout_pct") is not None]
    margins = [float(r["margin_pct"]) for r in rows if r.get("margin_pct") is not None]
    obcs = [float(r["obc_pct"] or 0) for r in rows]
    mus = [float(r["muslim_pct"] or 0) for r in rows]
    yths = [float(r["youth_18_25_pct"] or 0) for r in rows]
    avg = lambda xs: round(sum(xs) / len(xs), 1) if xs else 0.0
    return {
        "total_matching": total,
        "returned": len(rows),
        "year": year,
        "election_type": election_type,
        "swing_party": sp_up,
        "medians": {
            "turnout_pct": avg(turnouts),
            "margin_pct": avg(margins),
            "obc_pct": avg(obcs),
            "muslim_pct": avg(mus),
            "youth_pct": avg(yths),
        },
        "booths": rows,
    }


@router.get("/booths/clusters")
def get_booth_clusters(
    scope: BoothFilterParams = Depends(booth_scope_params),
    level: str = Query("block", pattern="^(ac|tehsil|block|pin_code|panchayat|ward)$"),
    year: int = 2022,
    election_type: str = Query("VS", pattern="^(VS|LS)$"),
) -> dict[str, Any]:
    """Spatial & hierarchical booth clusters for interactive treemaps and geo maps."""
    where_sql, params = build_booth_where(alias="b", **asdict(scope))
    grp_expr_map = {
        "ac": "CAST(b.ac_no AS TEXT) || ' · ' || b.ac_name",
        "tehsil": "COALESCE(NULLIF(b.tehsil,''), 'Other Tehsil')",
        "block": "COALESCE(NULLIF(b.block,''), NULLIF(b.ward,''), 'Urban / Other')",
        "pin_code": "COALESCE(NULLIF(b.pin_code,''), 'Unmapped PIN')",
        "panchayat": "COALESCE(NULLIF(b.panchayat,''), NULLIF(b.ward,''), 'Other')",
        "ward": "COALESCE(NULLIF(b.ward,''), NULLIF(b.panchayat,''), 'Rural / Other')",
    }
    g_expr = grp_expr_map[level]
    with get_core_conn() as conn:
        rows = rows_to_dicts(
            conn.execute(
                f"""
                SELECT
                    {g_expr} AS cluster_name,
                    MAX(b.ac_no) AS ac_no,
                    MAX(b.ac_name) AS ac_name,
                    MAX(b.district) AS district,
                    COUNT(*) AS booths,
                    SUM(b.total_voters) AS voters,
                    ROUND(AVG(bc.cluster_lat), 5) AS lat,
                    ROUND(AVG(bc.cluster_lon), 5) AS lon,
                    ROUND(100.0 * SUM(b.muslim_voters) / NULLIF(SUM(b.total_voters), 0), 1) AS muslim_pct,
                    ROUND(100.0 * SUM(b.obc_voters) / NULLIF(SUM(b.total_voters), 0), 1) AS obc_pct,
                    ROUND(100.0 * SUM(b.sc_voters) / NULLIF(SUM(b.total_voters), 0), 1) AS sc_pct,
                    ROUND(100.0 * SUM(b.age_18_25) / NULLIF(SUM(b.total_voters), 0), 1) AS youth_pct,
                    ROUND(AVG(fb.turnout_pct), 1) AS avg_turnout_pct,
                    ROUND(AVG(fb.margin_pct), 1) AS avg_margin_pct,
                    MAX(fb.winner_party) AS sample_winner_party,
                    MAX(b.dominant_caste) AS sample_dominant_caste
                FROM booths b
                LEFT JOIN booth_coords bc ON bc.ac_no = b.ac_no AND bc.part_no = b.part_no
                LEFT JOIN form20_booths fb ON fb.ac_no = b.ac_no AND fb.part_no = b.part_no AND fb.year = ? AND fb.election_type = ?
                {where_sql}
                GROUP BY cluster_name
                ORDER BY voters DESC
                LIMIT 250
                """,
                [year, election_type, *params],
            ).fetchall()
        )
    return {"level": level, "clusters": rows}


@router.get("/booths/{ac_no}/{part_no}")
def get_booth_detail(ac_no: int, part_no: int) -> dict[str, Any]:
    with get_core_conn() as conn:
        b = conn.execute(
            """
            SELECT b.*, bc.lat, bc.lon, bc.coord_source
            FROM booths b
            LEFT JOIN booth_coords bc ON bc.ac_no = b.ac_no AND bc.part_no = b.part_no
            WHERE b.ac_no = ? AND b.part_no = ?
            """,
            (ac_no, part_no),
        ).fetchone()
        if not b:
            raise HTTPException(status_code=404, detail=f"Booth {part_no} in AC {ac_no} not found.")
        sections = rows_to_dicts(
            conn.execute(
                "SELECT * FROM booth_sections WHERE ac_no = ? AND part_no = ? ORDER BY total_voters DESC",
                (ac_no, part_no),
            ).fetchall()
        )
        for s in sections:
            s["top_castes"] = json.loads(s.pop("top_castes_json", "[]") or "[]")
        f20_hist = rows_to_dicts(
            conn.execute(
                "SELECT * FROM form20_booths WHERE ac_no = ? AND part_no = ? ORDER BY year DESC",
                (ac_no, part_no),
            ).fetchall()
        )
        ac_benchmarks = dict(
            conn.execute(
                """
                SELECT
                    ROUND(AVG(youth_18_25_pct), 1) AS youth_18_25_pct,
                    ROUND(AVG(female_ratio_pct), 1) AS female_ratio_pct,
                    ROUND(AVG(caste_coverage_pct), 1) AS caste_coverage_pct,
                    ROUND(AVG(avg_household_size), 2) AS avg_household_size,
                    ROUND(AVG(enp_index), 2) AS enp_index,
                    ROUND(AVG(muslim_pct), 1) AS muslim_pct,
                    ROUND(AVG(obc_pct), 1) AS obc_pct
                FROM booths WHERE ac_no = ?
                """,
                (ac_no,),
            ).fetchone()
        )
        latest_turnout = conn.execute(
            "SELECT ROUND(AVG(turnout_pct), 1) FROM form20_booths WHERE ac_no = ? AND year = 2022 AND election_type = 'VS'",
            (ac_no,),
        ).fetchone()[0]
        ac_benchmarks["turnout_2022_pct"] = latest_turnout or 0.0
    return {
        "booth": dict(b),
        "sections": sections,
        "form20_history": f20_hist,
        "ac_benchmarks": ac_benchmarks,
    }


@router.get("/booths/{ac_no}/{part_no}/voters")
def get_booth_voter_list(
    ac_no: int,
    part_no: int,
    page: int = Query(1, ge=1),
    page_size: int = Query(100, ge=25, le=2500),
    section_no: str | None = None,
    section_name: str | None = None,
    religion: str | None = None,
    social_category: str | None = None,
    caste: str | None = None,
    gender: str | None = None,
    min_age: int = 18,
    max_age: int = 110,
    q: str | None = None,
) -> dict[str, Any]:
    """Return full paginated voter roll for a single polling booth sorted by serial_no."""
    clauses = ["ac_no = ?", "part_no = ?"]
    params: list[Any] = [ac_no, part_no]
    if section_no:
        clauses.append("section_no = ?")
        params.append(section_no.strip())
    if section_name:
        clauses.append("section_name LIKE ?")
        params.append(f"%{section_name.strip()}%")
    if religion:
        clauses.append("religion = ?")
        params.append(religion.strip())
    if social_category:
        clauses.append("social_category = ?")
        params.append(social_category.strip())
    if caste:
        clauses.append("LOWER(caste) = LOWER(?)")
        params.append(caste.strip())
    if gender:
        clauses.append("gender = ?")
        params.append(gender.strip())
    if min_age > 18 or max_age < 110:
        clauses.append("age BETWEEN ? AND ?")
        params.extend([min_age, max_age])
    if q and q.strip():
        qt = f"%{q.strip()}%"
        clauses.append("(name LIKE ? OR relative_name LIKE ? OR epic_id LIKE ? OR house_no LIKE ? OR CAST(serial_no AS TEXT) = ?)")
        params.extend([qt, qt, qt.upper(), qt, q.strip()])

    w_sql = "WHERE " + " AND ".join(clauses)
    offset = (page - 1) * page_size
    with get_voters_conn() as conn:
        total = int(conn.execute(f"SELECT COUNT(*) FROM voters {w_sql}", params).fetchone()[0])
        rows = rows_to_dicts(
            conn.execute(
                f"""
                SELECT
                    serial_no, page_no,
                    ((MAX(COALESCE(serial_no, 1), 1) - 1) / 30) + 1 AS panna_no,
                    epic_id, name, relation_type, relative_name,
                    house_no, house_key, house_size, age, gender,
                    caste, social_category, caste_source, religion,
                    section_no, section_name
                FROM voters {w_sql}
                ORDER BY serial_no ASC
                LIMIT ? OFFSET ?
                """,
                [*params, page_size, offset],
            ).fetchall()
        )
    total_pages = max(1, (total + page_size - 1) // page_size)
    return {
        "ac_no": ac_no,
        "part_no": part_no,
        "total_voters": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
        "voters": rows,
    }
