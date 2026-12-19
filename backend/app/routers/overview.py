"""Overview, Cascading Filters & Booth Explorer endpoints backed by electoral_core.db."""
from __future__ import annotations

import json
from typing import Any
from fastapi import APIRouter, HTTPException, Query

from app.db import get_core_conn, rows_to_dicts

router = APIRouter(prefix="/api", tags=["overview"])


def parse_ac_list(ac_no: int | None = None, ac_nos: str | None = None) -> list[int]:
    ids: list[int] = []
    if ac_nos:
        for tok in ac_nos.split(","):
            tok = tok.strip()
            if tok.isdigit():
                val = int(tok)
                if val not in ids:
                    ids.append(val)
    if ac_no is not None and ac_no not in ids:
        ids.append(ac_no)
    return ids


def build_booth_where(
    district: str | None = None,
    pc_name: str | None = None,
    ac_no: int | None = None,
    ac_nos: str | None = None,
    tehsil: str | None = None,
    urban_rural: str | None = None,
    block: str | None = None,
    ward: str | None = None,
    panchayat: str | None = None,
    part_no: int | None = None,
    search: str | None = None,
) -> tuple[str, list[Any]]:
    clauses: list[str] = []
    params: list[Any] = []
    if district:
        clauses.append("district = ?")
        params.append(district)
    if pc_name:
        clauses.append("pc_name = ?")
        params.append(pc_name)
    ac_list = parse_ac_list(ac_no, ac_nos)
    if len(ac_list) == 1:
        clauses.append("ac_no = ?")
        params.append(ac_list[0])
    elif ac_list:
        ph = ",".join("?" * len(ac_list))
        clauses.append(f"ac_no IN ({ph})")
        params.extend(ac_list)
    if tehsil:
        clauses.append("tehsil = ?")
        params.append(tehsil)
    if urban_rural:
        clauses.append("urban_rural = ?")
        params.append(urban_rural)
    if block:
        clauses.append("block = ?")
        params.append(block)
    if ward:
        clauses.append("ward = ?")
        params.append(ward)
    if panchayat:
        clauses.append("panchayat = ?")
        params.append(panchayat)
    if part_no is not None:
        clauses.append("part_no = ?")
        params.append(part_no)
    if search:
        q = f"%{search.strip()}%"
        clauses.append("(polling_station_name LIKE ? OR town_village LIKE ? OR sections LIKE ?)")
        params.extend([q, q, q])

    where_sql = ("WHERE " + " AND ".join(clauses)) if clauses else ""
    return where_sql, params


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
        w3, p3 = build_booth_where(district=district, pc_name=pc_name, ac_no=ac_no, ac_nos=ac_nos, tehsil=tehsil, urban_rural=urban_rural, block=block)
        tehsils = [r[0] for r in conn.execute(f"SELECT DISTINCT tehsil FROM booths {w3} ORDER BY 1", p3).fetchall() if r[0]]
        blocks = [r[0] for r in conn.execute(f"SELECT DISTINCT block FROM booths {w3} ORDER BY 1", p3).fetchall() if r[0]]
        wards = [r[0] for r in conn.execute(f"SELECT DISTINCT ward FROM booths {w3} ORDER BY 1", p3).fetchall() if r[0]]
        panchayats = [r[0] for r in conn.execute(f"SELECT DISTINCT panchayat FROM booths {w3} ORDER BY 1", p3).fetchall() if r[0]]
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
            "booths": booths,
        }


@router.get("/overview")
def get_overview(
    district: str | None = None,
    pc_name: str | None = None,
    ac_no: int | None = None,
    ac_nos: str | None = None,
    tehsil: str | None = None,
    urban_rural: str | None = None,
    block: str | None = None,
    ward: str | None = None,
    group_by: str = Query("ac", pattern="^(ac|pc|district|tehsil|block)$"),
) -> dict[str, Any]:
    where_sql, params = build_booth_where(
        district=district, pc_name=pc_name, ac_no=ac_no, ac_nos=ac_nos, tehsil=tehsil, urban_rural=urban_rural, block=block, ward=ward
    )
    grp_map = {
        "ac": ("ac_no, ac_name, ac_reservation, district, pc_name", "total_voters DESC"),
        "pc": ("pc_name", "total_voters DESC"),
        "district": ("district", "total_voters DESC"),
        "tehsil": ("district, tehsil", "total_voters DESC"),
        "block": ("district, ac_name, urban_rural, COALESCE(NULLIF(block,''), NULLIF(ward,''), 'Other') AS local_unit", "total_voters DESC"),
    }
    grp_cols, order_by = grp_map[group_by]
    grp_expr = "district, ac_name, urban_rural, COALESCE(NULLIF(block,''), NULLIF(ward,''), 'Other')" if group_by == "block" else grp_cols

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
                    COALESCE(SUM(general_voters), 0) AS general_voters,
                    COALESCE(SUM(obc_voters), 0) AS obc_voters,
                    COALESCE(SUM(sc_voters), 0) AS sc_voters,
                    COALESCE(SUM(st_voters), 0) AS st_voters,
                    COALESCE(SUM(caste_identified_voters), 0) AS caste_identified_voters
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
                    ROUND(100.0 * SUM(caste_identified_voters) / NULLIF(SUM(total_voters), 0), 1) AS caste_coverage_pct
                FROM booths {where_sql}
                GROUP BY {grp_expr}
                ORDER BY {order_by}
                """,
                params,
            ).fetchall()
        )
    return {"kpis": kpis, "breakdown": rows}


@router.get("/booths")
def list_booths(
    district: str | None = None,
    pc_name: str | None = None,
    ac_no: int | None = None,
    ac_nos: str | None = None,
    tehsil: str | None = None,
    urban_rural: str | None = None,
    block: str | None = None,
    ward: str | None = None,
    search: str | None = None,
    sort_by: str = "total_voters",
    order: str = Query("desc", pattern="^(asc|desc)$"),
    limit: int = Query(100, ge=1, le=600),
) -> dict[str, Any]:
    allowed_sort = {
        "total_voters", "youth_18_25_pct", "muslim_pct", "obc_pct", "sc_pct",
        "general_pct", "female_ratio_pct", "avg_household_size", "caste_coverage_pct", "part_no",
    }
    s_col = sort_by if sort_by in allowed_sort else "total_voters"
    where_sql, params = build_booth_where(
        district=district, pc_name=pc_name, ac_no=ac_no, ac_nos=ac_nos, tehsil=tehsil, urban_rural=urban_rural, block=block, ward=ward, search=search
    )
    with get_core_conn() as conn:
        total = conn.execute(f"SELECT COUNT(*) FROM booths {where_sql}", params).fetchone()[0]
        rows = rows_to_dicts(
            conn.execute(
                f"""
                SELECT
                    ac_no, ac_name, district, pc_name, part_no, polling_station_name,
                    polling_station_address, tehsil, block, town_village, urban_rural,
                    total_voters, male_voters, female_voters, female_ratio_pct, females_per_1000m,
                    avg_age, youth_18_25_pct, senior_60_plus_pct, hindu_pct, muslim_pct,
                    general_pct, obc_pct, sc_pct, st_pct, caste_coverage_pct,
                    dominant_caste, top_3_castes, unique_households, avg_household_size,
                    enp_index, top_3_caste_pct
                FROM booths {where_sql}
                ORDER BY {s_col} {order.upper()}
                LIMIT ?
                """,
                [*params, limit],
            ).fetchall()
        )
    return {"total_matching": total, "booths": rows}


@router.get("/booths/{ac_no}/{part_no}")
def get_booth_detail(ac_no: int, part_no: int) -> dict[str, Any]:
    with get_core_conn() as conn:
        b = conn.execute("SELECT * FROM booths WHERE ac_no = ? AND part_no = ?", (ac_no, part_no)).fetchone()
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
    return {"booth": dict(b), "sections": sections, "form20_history": f20_hist}
