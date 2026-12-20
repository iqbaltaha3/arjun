"""Voter Demographics, Age Pyramid, Household Clusters, FTS5 Search & CSV Export APIs."""
from __future__ import annotations

import io
from dataclasses import asdict
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse

from app.db import get_core_conn, get_voters_conn, rows_to_dicts
from app.filters import (
    BoothFilterParams,
    booth_scope_params,
    build_booth_where,
    parse_str_list,
    resolve_voter_scope_from_core,
)

router = APIRouter(prefix="/api/voters", tags=["voters"])


def _append_voter_predicates(
    clauses: list[str],
    params: list[Any],
    alias: str = "",
    *,
    religion: str | None = None,
    religions: str | None = None,
    social_category: str | None = None,
    social_categories: str | None = None,
    caste: str | None = None,
    castes: str | None = None,
    caste_source: str | None = None,
    caste_sources: str | None = None,
    gender: str | None = None,
    genders: str | None = None,
    relation_type: str | None = None,
    min_age: int = 18,
    max_age: int = 110,
    min_house_size: int = 0,
    max_house_size: int = 999,
    house_no: str | None = None,
    section_name: str | None = None,
    section_names: str | None = None,
) -> None:
    p = f"{alias}." if alias else ""
    for col, vals in (
        ("religion", parse_str_list(religion, religions)),
        ("social_category", parse_str_list(social_category, social_categories)),
        ("caste_source", parse_str_list(caste_source, caste_sources)),
        ("gender", parse_str_list(gender, genders)),
    ):
        if len(vals) == 1:
            clauses.append(f"{p}{col} = ?")
            params.append(vals[0])
        elif vals:
            clauses.append(f"{p}{col} IN ({','.join('?' * len(vals))})")
            params.extend(vals)

    c_list = parse_str_list(caste, castes)
    if len(c_list) == 1:
        clauses.append(f"LOWER({p}caste) = LOWER(?)")
        params.append(c_list[0])
    elif c_list:
        clauses.append(f"LOWER({p}caste) IN ({','.join('?' * len(c_list))})")
        params.extend([c.lower() for c in c_list])

    if relation_type:
        clauses.append(f"{p}relation_type = ?")
        params.append(relation_type)
    if min_age > 18 or max_age < 110:
        clauses.append(f"{p}age BETWEEN ? AND ?")
        params.extend([min_age, max_age])
    if min_house_size > 0 or max_house_size < 999:
        clauses.append(f"{p}house_size BETWEEN ? AND ?")
        params.extend([min_house_size, max_house_size])
    if house_no:
        clauses.append(f"{p}house_no LIKE ?")
        params.append(f"%{house_no.strip()}%")

    sec_list = parse_str_list(section_name, section_names)
    if len(sec_list) == 1:
        clauses.append(f"{p}section_name LIKE ?")
        params.append(f"%{sec_list[0]}%")
    elif sec_list:
        clauses.append(f"{p}section_name IN ({','.join('?' * len(sec_list))})")
        params.extend(sec_list)


def _core_scope_for_voters(scope: BoothFilterParams, alias: str = "") -> tuple[bool, str, list[Any], list[int]]:
    kw = asdict(scope)
    kw.pop("search", None)
    kw.pop("min_voters", None)
    kw.pop("max_voters", None)
    kw.pop("min_caste_cov", None)
    return resolve_voter_scope_from_core(alias=alias, **kw)


@router.get("/demographics")
def get_voter_demographics(
    scope: BoothFilterParams = Depends(booth_scope_params),
    religion: str | None = None,
    religions: str | None = None,
    social_category: str | None = None,
    social_categories: str | None = None,
    caste: str | None = None,
    castes: str | None = None,
    caste_source: str | None = None,
    caste_sources: str | None = None,
    gender: str | None = None,
    genders: str | None = None,
    min_age: int = 18,
    max_age: int = 110,
    min_house_size: int = 0,
    max_house_size: int = 999,
    section_name: str | None = None,
    section_names: str | None = None,
) -> dict[str, Any]:
    has_scope, scope_sql, scope_params, ac_list = _core_scope_for_voters(scope)
    has_voter_filter = any([
        religion, religions, social_category, social_categories, caste, castes,
        caste_source, caste_sources, gender, genders,
        min_age > 18, max_age < 110, min_house_size > 0, max_house_size < 999,
        section_name, section_names,
    ])

    # Fast sub-15ms core rollup path when scope spans > 12 ACs (or all 40 seats) with no row-level voter filters
    if (not has_scope or len(ac_list) > 12) and not has_voter_filter:
        w_core, p_core = build_booth_where(**asdict(scope))
        with get_core_conn() as conn:
            row = dict(
                conn.execute(
                    f"""
                    SELECT
                        COALESCE(SUM(total_voters), 0) AS total_voters,
                        COUNT(*) AS booths_count,
                        COALESCE(SUM(male_voters), 0) AS male_voters,
                        COALESCE(SUM(female_voters), 0) AS female_voters,
                        ROUND(AVG(avg_age), 1) AS avg_age,
                        COALESCE(SUM(age_18_25), 0) AS youth_18_25,
                        COALESCE(SUM(age_26_40), 0) AS age_26_40,
                        COALESCE(SUM(age_41_60), 0) AS age_41_60,
                        COALESCE(SUM(age_60_plus), 0) AS age_60_plus,
                        COALESCE(SUM(hindu_voters), 0) AS hindu_voters,
                        COALESCE(SUM(muslim_voters), 0) AS muslim_voters,
                        MAX(0, COALESCE(SUM(total_voters), 0) - COALESCE(SUM(hindu_voters), 0) - COALESCE(SUM(muslim_voters), 0)) AS undet_rel_voters,
                        COALESCE(SUM(general_voters), 0) AS general_voters,
                        COALESCE(SUM(obc_voters), 0) AS obc_voters,
                        COALESCE(SUM(sc_voters), 0) AS sc_voters,
                        COALESCE(SUM(st_voters), 0) AS st_voters,
                        COALESCE(SUM(undetermined_caste_voters), 0) AS undet_caste_voters,
                        COALESCE(SUM(caste_identified_voters), 0) AS direct_caste
                    FROM booths {w_core}
                    """,
                    p_core,
                ).fetchone()
            )
            top_dom = rows_to_dicts(
                conn.execute(
                    f"""
                    SELECT dominant_caste AS caste, 'Booth Majority' AS social_category,
                           SUM(total_voters) AS voters,
                           SUM(male_voters) AS male, SUM(female_voters) AS female,
                           ROUND(AVG(avg_age), 1) AS avg_age,
                           SUM(age_18_25) AS youth_18_25,
                           SUM(caste_identified_voters) AS direct_matches,
                           0 AS family_matches
                    FROM booths {(w_core + ' AND ' if w_core else 'WHERE ')} dominant_caste != '' AND dominant_caste != 'Undetermined'
                    GROUP BY dominant_caste
                    ORDER BY voters DESC
                    LIMIT 30
                    """,
                    p_core,
                ).fetchall()
            )
        m_share = (row["male_voters"] or 0) / max(1, row["total_voters"] or 1)
        age_buckets = [
            {"age_group": "18-25 Youth", "voters": row["youth_18_25"], "male": round(row["youth_18_25"] * m_share), "female": round(row["youth_18_25"] * (1 - m_share))},
            {"age_group": "26-40", "voters": row["age_26_40"], "male": round(row["age_26_40"] * m_share), "female": round(row["age_26_40"] * (1 - m_share))},
            {"age_group": "41-60", "voters": row["age_41_60"], "male": round(row["age_41_60"] * m_share), "female": round(row["age_41_60"] * (1 - m_share))},
            {"age_group": "61+ Senior", "voters": row["age_60_plus"], "male": round(row["age_60_plus"] * m_share), "female": round(row["age_60_plus"] * (1 - m_share))},
        ]
        rel_cat = [
            {"religion": "Hindu", "social_category": "All", "voters": row["hindu_voters"]},
            {"religion": "Muslim", "social_category": "All", "voters": row["muslim_voters"]},
        ]
        if row["undet_rel_voters"] > 0:
            rel_cat.append({"religion": "Undetermined", "social_category": "All", "voters": row["undet_rel_voters"]})
        cat_summary = [
            {"social_category": "General", "voters": row["general_voters"]},
            {"social_category": "OBC", "voters": row["obc_voters"]},
            {"social_category": "SC", "voters": row["sc_voters"]},
            {"social_category": "ST", "voters": row["st_voters"]},
            {"social_category": "Undetermined", "voters": row["undet_caste_voters"]},
        ]
        return {
            "mode": "core_rollup",
            "kpis": {
                "total_voters": row["total_voters"],
                "booths_count": row["booths_count"],
                "male_voters": row["male_voters"],
                "female_voters": row["female_voters"],
                "avg_age": row["avg_age"],
                "youth_18_25": row["youth_18_25"],
                "direct_caste": row["direct_caste"],
                "family_caste": 0,
            },
            "age_buckets": age_buckets,
            "age_pyramid": age_buckets,
            "religion_category": rel_cat,
            "category_summary": cat_summary,
            "top_castes": top_dom,
        }

    clauses: list[str] = []
    params: list[Any] = []
    if has_scope:
        clauses.append(scope_sql)
        params.extend(scope_params)
    _append_voter_predicates(
        clauses, params,
        religion=religion, religions=religions,
        social_category=social_category, social_categories=social_categories,
        caste=caste, castes=castes,
        caste_source=caste_source, caste_sources=caste_sources,
        gender=gender, genders=genders,
        min_age=min_age, max_age=max_age,
        min_house_size=min_house_size, max_house_size=max_house_size,
        section_name=section_name, section_names=section_names,
    )
    where_sql = ("WHERE " + " AND ".join(clauses)) if clauses else ""

    with get_voters_conn() as conn:
        kpis = dict(
            conn.execute(
                f"""
                SELECT
                    COUNT(*) AS total_voters,
                    COUNT(DISTINCT ac_no || '_' || part_no) AS booths_count,
                    SUM(CASE WHEN gender='Male' THEN 1 ELSE 0 END) AS male_voters,
                    SUM(CASE WHEN gender='Female' THEN 1 ELSE 0 END) AS female_voters,
                    ROUND(AVG(CASE WHEN age >= 18 THEN age END), 1) AS avg_age,
                    SUM(CASE WHEN age BETWEEN 18 AND 25 THEN 1 ELSE 0 END) AS youth_18_25,
                    SUM(CASE WHEN caste_source='direct_lookup' THEN 1 ELSE 0 END) AS direct_caste,
                    SUM(CASE WHEN caste_source='household_propagated' THEN 1 ELSE 0 END) AS family_caste
                FROM voters {where_sql}
                """,
                params,
            ).fetchone()
        )
        age_buckets = rows_to_dicts(
            conn.execute(
                f"""
                SELECT
                    CASE
                        WHEN age BETWEEN 18 AND 21 THEN '18-21 First-Time'
                        WHEN age BETWEEN 22 AND 25 THEN '22-25 Youth'
                        WHEN age BETWEEN 26 AND 35 THEN '26-35'
                        WHEN age BETWEEN 36 AND 45 THEN '36-45'
                        WHEN age BETWEEN 46 AND 60 THEN '46-60'
                        ELSE '61+ Senior'
                    END AS age_group,
                    COUNT(*) AS voters,
                    SUM(CASE WHEN gender='Male' THEN 1 ELSE 0 END) AS male,
                    SUM(CASE WHEN gender='Female' THEN 1 ELSE 0 END) AS female
                FROM voters {where_sql}
                GROUP BY age_group
                """,
                params,
            ).fetchall()
        )
        age_pyramid = rows_to_dicts(
            conn.execute(
                f"""
                SELECT
                    CASE
                        WHEN age BETWEEN 18 AND 21 THEN '18-21'
                        WHEN age BETWEEN 22 AND 25 THEN '22-25'
                        WHEN age BETWEEN 26 AND 30 THEN '26-30'
                        WHEN age BETWEEN 31 AND 35 THEN '31-35'
                        WHEN age BETWEEN 36 AND 40 THEN '36-40'
                        WHEN age BETWEEN 41 AND 45 THEN '41-45'
                        WHEN age BETWEEN 46 AND 50 THEN '46-50'
                        WHEN age BETWEEN 51 AND 55 THEN '51-55'
                        WHEN age BETWEEN 56 AND 60 THEN '56-60'
                        WHEN age BETWEEN 61 AND 70 THEN '61-70'
                        ELSE '71+'
                    END AS age_group,
                    MIN(age) AS sort_k,
                    SUM(CASE WHEN gender='Male' THEN 1 ELSE 0 END) AS male,
                    SUM(CASE WHEN gender='Female' THEN 1 ELSE 0 END) AS female
                FROM voters {where_sql}
                GROUP BY age_group
                ORDER BY sort_k ASC
                """,
                params,
            ).fetchall()
        )
        rel_cat = rows_to_dicts(
            conn.execute(
                f"""
                SELECT religion, social_category, COUNT(*) AS voters
                FROM voters {where_sql}
                GROUP BY religion, social_category
                ORDER BY voters DESC
                """,
                params,
            ).fetchall()
        )
        w_known = (where_sql + " AND " if where_sql else "WHERE ") + "caste != 'Undetermined'"
        top_castes = rows_to_dicts(
            conn.execute(
                f"""
                SELECT
                    caste,
                    social_category,
                    COUNT(*) AS voters,
                    SUM(CASE WHEN gender='Male' THEN 1 ELSE 0 END) AS male,
                    SUM(CASE WHEN gender='Female' THEN 1 ELSE 0 END) AS female,
                    ROUND(AVG(CASE WHEN age >= 18 THEN age END), 1) AS avg_age,
                    SUM(CASE WHEN age BETWEEN 18 AND 25 THEN 1 ELSE 0 END) AS youth_18_25,
                    SUM(CASE WHEN caste_source='direct_lookup' THEN 1 ELSE 0 END) AS direct_matches,
                    SUM(CASE WHEN caste_source='household_propagated' THEN 1 ELSE 0 END) AS family_matches
                FROM voters {w_known}
                GROUP BY caste, social_category
                ORDER BY voters DESC
                LIMIT 40
                """,
                params,
            ).fetchall()
        )
    return {
        "mode": "exact_voters",
        "kpis": kpis,
        "age_buckets": age_buckets,
        "age_pyramid": age_pyramid,
        "religion_category": rel_cat,
        "top_castes": top_castes,
    }


@router.get("/families")
def get_families(
    scope: BoothFilterParams = Depends(booth_scope_params),
    religion: str | None = None,
    religions: str | None = None,
    social_category: str | None = None,
    social_categories: str | None = None,
    caste: str | None = None,
    castes: str | None = None,
    min_size: int = 1,
    max_size: int = 999,
    composition: str = Query("All", pattern="^(All|Single Community|Multi-Caste|Mixed Religion)$"),
    limit: int = Query(200, ge=10, le=500),
) -> dict[str, Any]:
    has_scope, scope_sql, scope_params, ac_list = _core_scope_for_voters(scope)
    if not has_scope:
        raise HTTPException(status_code=400, detail="Select a District, Lok Sabha seat, Constituency, or Booth filter for Household analysis.")
    if len(ac_list) > 12:
        raise HTTPException(status_code=400, detail="Narrow your geographic filter to 12 or fewer constituencies for Household clustering.")

    clauses = [scope_sql, "house_key != ''"]
    params: list[Any] = [*scope_params]
    _append_voter_predicates(
        clauses, params,
        religion=religion, religions=religions,
        social_category=social_category, social_categories=social_categories,
        caste=caste, castes=castes,
    )
    w_valid = "WHERE " + " AND ".join(clauses)

    with get_voters_conn() as conn:
        tiers = rows_to_dicts(
            conn.execute(
                f"""
                WITH hh AS (
                    SELECT ac_no, part_no, section_no, house_key, COUNT(*) AS members
                    FROM voters {w_valid}
                    GROUP BY ac_no, part_no, section_no, house_key
                )
                SELECT
                    CASE
                        WHEN members = 1 THEN 'Single (1)'
                        WHEN members BETWEEN 2 AND 4 THEN 'Small (2-4)'
                        WHEN members BETWEEN 5 AND 8 THEN 'Joint (5-8)'
                        WHEN members BETWEEN 9 AND 15 THEN 'Large Joint (9-15)'
                        ELSE 'Shared Building (16+)'
                    END AS size_tier,
                    COUNT(*) AS households,
                    SUM(members) AS voters
                FROM hh
                GROUP BY size_tier
                """,
                params,
            ).fetchall()
        )

        comp_having = ""
        if composition == "Mixed Religion":
            comp_having = "AND COUNT(DISTINCT NULLIF(religion, 'Undetermined')) > 1"
        elif composition == "Multi-Caste":
            comp_having = "AND COUNT(DISTINCT NULLIF(religion, 'Undetermined')) <= 1 AND COUNT(DISTINCT NULLIF(caste, 'Undetermined')) > 1"
        elif composition == "Single Community":
            comp_having = "AND COUNT(DISTINCT NULLIF(religion, 'Undetermined')) <= 1 AND COUNT(DISTINCT NULLIF(caste, 'Undetermined')) <= 1"

        households = rows_to_dicts(
            conn.execute(
                f"""
                SELECT
                    ac_no, part_no, section_no, MIN(section_name) AS section_name,
                    house_key, MIN(house_no) AS house_no,
                    COUNT(*) AS members,
                    SUM(CASE WHEN gender='Male' THEN 1 ELSE 0 END) AS males,
                    SUM(CASE WHEN gender='Female' THEN 1 ELSE 0 END) AS females,
                    MIN(age) AS min_age, MAX(age) AS max_age,
                    (MAX(age) - MIN(age)) AS age_span,
                    GROUP_CONCAT(DISTINCT NULLIF(caste, 'Undetermined')) AS castes,
                    GROUP_CONCAT(DISTINCT NULLIF(religion, 'Undetermined')) AS religions,
                    CASE
                        WHEN COUNT(DISTINCT NULLIF(religion, 'Undetermined')) > 1 THEN 'Mixed Religion'
                        WHEN COUNT(DISTINCT NULLIF(caste, 'Undetermined')) > 1 THEN 'Multi-Caste'
                        ELSE 'Single Community'
                    END AS composition
                FROM voters {w_valid}
                GROUP BY ac_no, part_no, section_no, house_key
                HAVING members BETWEEN ? AND ? {comp_having}
                ORDER BY members DESC, age_span DESC
                LIMIT ?
                """,
                [*params, min_size, max_size, limit],
            ).fetchall()
        )

        section_heatmap = rows_to_dicts(
            conn.execute(
                f"""
                WITH hh AS (
                    SELECT
                        section_name, house_key, ac_no, part_no,
                        COUNT(*) AS members,
                        CASE
                            WHEN COUNT(DISTINCT NULLIF(religion, 'Undetermined')) > 1 THEN 'Mixed Religion'
                            WHEN COUNT(DISTINCT NULLIF(caste, 'Undetermined')) > 1 THEN 'Multi-Caste'
                            ELSE 'Single Community'
                        END AS comp
                    FROM voters {w_valid}
                    GROUP BY ac_no, part_no, section_no, house_key
                    HAVING members >= 2
                )
                SELECT
                    COALESCE(NULLIF(section_name, ''), 'Unspecified Section') AS section_name,
                    COUNT(*) AS households,
                    SUM(members) AS voters,
                    SUM(CASE WHEN comp='Single Community' THEN 1 ELSE 0 END) AS single_community,
                    SUM(CASE WHEN comp='Multi-Caste' THEN 1 ELSE 0 END) AS multi_caste,
                    SUM(CASE WHEN comp='Mixed Religion' THEN 1 ELSE 0 END) AS mixed_religion
                FROM hh
                GROUP BY section_name
                ORDER BY voters DESC
                LIMIT 20
                """,
                params,
            ).fetchall()
        )
    return {"tiers": tiers, "households": households, "section_heatmap": section_heatmap}


@router.get("/{ac_no}/{part_no}/house")
def get_house_members(ac_no: int, part_no: int, house_key: str, section_no: str = "") -> dict[str, Any]:
    with get_voters_conn() as conn:
        if section_no:
            rows = rows_to_dicts(
                conn.execute(
                    """
                    SELECT serial_no, epic_id, name, age, gender, relation_type, relative_name,
                           caste, social_category, caste_source, religion, page_no, house_no, section_name
                    FROM voters
                    WHERE ac_no = ? AND part_no = ? AND section_no = ? AND house_key = ?
                    ORDER BY age DESC, serial_no ASC
                    """,
                    (ac_no, part_no, section_no, house_key),
                ).fetchall()
            )
        else:
            rows = rows_to_dicts(
                conn.execute(
                    """
                    SELECT serial_no, epic_id, name, age, gender, relation_type, relative_name,
                           caste, social_category, caste_source, religion, page_no, house_no, section_name
                    FROM voters
                    WHERE ac_no = ? AND part_no = ? AND house_key = ?
                    ORDER BY age DESC, serial_no ASC
                    """,
                    (ac_no, part_no, house_key),
                ).fetchall()
            )
    return {"members": rows}


@router.get("/search")
def search_voters(
    q: str = "",
    field: str = Query("all", pattern="^(all|epic|name|relative|house|serial)$"),
    scope: BoothFilterParams = Depends(booth_scope_params),
    religion: str | None = None,
    religions: str | None = None,
    social_category: str | None = None,
    social_categories: str | None = None,
    caste: str | None = None,
    castes: str | None = None,
    caste_source: str | None = None,
    caste_sources: str | None = None,
    gender: str | None = None,
    genders: str | None = None,
    min_age: int = 18,
    max_age: int = 110,
    min_house_size: int = 0,
    max_house_size: int = 999,
    section_name: str | None = None,
    section_names: str | None = None,
    limit: int = Query(150, ge=1, le=500),
) -> dict[str, Any]:
    q_clean = q.strip()
    has_scope, scope_sql, scope_params, ac_list = _core_scope_for_voters(scope, alias="v")

    clauses: list[str] = []
    params: list[Any] = []
    if has_scope:
        clauses.append(scope_sql)
        params.extend(scope_params)
    _append_voter_predicates(
        clauses, params, alias="v",
        religion=religion, religions=religions,
        social_category=social_category, social_categories=social_categories,
        caste=caste, castes=castes,
        caste_source=caste_source, caste_sources=caste_sources,
        gender=gender, genders=genders,
        min_age=min_age, max_age=max_age,
        min_house_size=min_house_size, max_house_size=max_house_size,
        section_name=section_name, section_names=section_names,
    )
    where_v = ("WHERE " + " AND ".join(clauses)) if clauses else ""
    and_v = ("AND " + " AND ".join(clauses)) if clauses else ""

    with get_voters_conn() as conn:
        select_cols = """
            v.ac_no, v.ac_name, v.district, v.pc_name, v.part_no, v.serial_no, v.page_no,
            v.epic_id, v.name, v.relation_type, v.relative_name, v.house_no, v.house_key,
            v.house_size, v.age, v.gender, v.status, v.caste, v.social_category,
            v.caste_source, v.religion, v.section_no, v.section_name, v.tehsil,
            v.town_village, v.pin_code, v.polling_station_name, v.polling_station_address
        """
        if q_clean:
            if field == "epic" or (field == "all" and q_clean.isalnum() and len(q_clean) >= 7 and any(c.isdigit() for c in q_clean)):
                extra = "v.epic_id LIKE ?"
                full_w = f"{where_v} AND {extra}" if where_v else f"WHERE {extra}"
                rows = rows_to_dicts(
                    conn.execute(f"SELECT {select_cols} FROM voters v {full_w} LIMIT ?", [*params, f"{q_clean.upper()}%", limit]).fetchall()
                )
            elif field == "serial" and q_clean.isdigit():
                full_w = f"{where_v} AND v.serial_no = ?" if where_v else "WHERE v.serial_no = ?"
                rows = rows_to_dicts(
                    conn.execute(f"SELECT {select_cols} FROM voters v {full_w} LIMIT ?", [*params, int(q_clean), limit]).fetchall()
                )
            elif field == "house":
                full_w = f"{where_v} AND v.house_no LIKE ?" if where_v else "WHERE v.house_no LIKE ?"
                rows = rows_to_dicts(
                    conn.execute(f"SELECT {select_cols} FROM voters v {full_w} LIMIT ?", [*params, f"%{q_clean}%", limit]).fetchall()
                )
            else:
                tokens = [t.replace('"', "") for t in q_clean.split() if t.strip()]
                fts_q = " AND ".join(f'"{t}"*' for t in tokens)
                if field == "name":
                    fts_q = " AND ".join(f'name:"{t}"*' for t in tokens)
                elif field == "relative":
                    fts_q = " AND ".join(f'relative_name:"{t}"*' for t in tokens)
                rows = rows_to_dicts(
                    conn.execute(
                        f"""
                        SELECT {select_cols}
                        FROM voters_fts f
                        JOIN voters v ON v.id = f.rowid
                        WHERE voters_fts MATCH ? {and_v}
                        LIMIT ?
                        """,
                        [fts_q, *params, limit],
                    ).fetchall()
                )
        else:
            if not has_scope:
                raise HTTPException(status_code=400, detail="Enter a search query OR pick a District, AC, or Booth filter.")
            rows = rows_to_dicts(
                conn.execute(
                    f"SELECT {select_cols} FROM voters v {where_v} ORDER BY v.ac_no, v.part_no, v.serial_no LIMIT ?",
                    [*params, limit],
                ).fetchall()
            )

    summary = {
        "returned": len(rows),
        "male": sum(1 for r in rows if r.get("gender") == "Male"),
        "female": sum(1 for r in rows if r.get("gender") == "Female"),
        "hindu": sum(1 for r in rows if r.get("religion") == "Hindu"),
        "muslim": sum(1 for r in rows if r.get("religion") == "Muslim"),
        "undetermined": sum(1 for r in rows if r.get("religion") == "Undetermined"),
        "avg_age": round(sum(int(r["age"]) for r in rows if r.get("age")) / len(rows), 1) if rows else 0.0,
    }
    return {"count": len(rows), "summary": summary, "voters": rows}


@router.get("/export.csv")
def export_voters_csv(
    scope: BoothFilterParams = Depends(booth_scope_params),
    religion: str | None = None,
    religions: str | None = None,
    social_category: str | None = None,
    social_categories: str | None = None,
    caste: str | None = None,
    castes: str | None = None,
    caste_source: str | None = None,
    caste_sources: str | None = None,
    gender: str | None = None,
    genders: str | None = None,
    min_age: int = 18,
    max_age: int = 110,
    min_house_size: int = 0,
    max_house_size: int = 999,
    section_name: str | None = None,
    section_names: str | None = None,
    panna_sorted: bool = False,
) -> StreamingResponse:
    import csv

    has_scope, scope_sql, scope_params, _ac_list = _core_scope_for_voters(scope)
    if not has_scope:
        raise HTTPException(status_code=400, detail="Select at least one location scope (District, AC, Block, or Booth) to export.")

    clauses = [scope_sql]
    params: list[Any] = [*scope_params]
    _append_voter_predicates(
        clauses, params,
        religion=religion, religions=religions,
        social_category=social_category, social_categories=social_categories,
        caste=caste, castes=castes,
        caste_source=caste_source, caste_sources=caste_sources,
        gender=gender, genders=genders,
        min_age=min_age, max_age=max_age,
        min_house_size=min_house_size, max_house_size=max_house_size,
        section_name=section_name, section_names=section_names,
    )
    where_sql = "WHERE " + " AND ".join(clauses)
    order_sql = "ORDER BY ac_no, part_no, page_no, serial_no" if panna_sorted else "ORDER BY ac_no, part_no, serial_no"

    def _iter_csv():
        buf = io.StringIO()
        writer = csv.writer(buf)
        headers = [
            "ac_no", "ac_name", "part_no", "panna_no", "page_no", "serial_no", "epic_id",
            "name", "relation_type", "relative_name", "house_no", "age", "gender",
            "caste", "social_category", "caste_source", "religion", "section_name",
        ]
        writer.writerow(headers)
        yield ("\ufeff" + buf.getvalue()).encode("utf-8")
        buf.seek(0); buf.truncate(0)

        with get_voters_conn() as conn:
            cur = conn.execute(
                f"""
                SELECT ac_no, ac_name, part_no, page_no, serial_no, epic_id,
                       name, relation_type, relative_name, house_no, age, gender,
                       caste, social_category, caste_source, religion, section_name
                FROM voters {where_sql} {order_sql}
                LIMIT 50000
                """,
                params,
            )
            while True:
                batch = cur.fetchmany(2000)
                if not batch:
                    break
                for r in batch:
                    ser = int(r["serial_no"] or 1)
                    panna = ((max(ser, 1) - 1) // 30) + 1
                    writer.writerow([
                        r["ac_no"], r["ac_name"], r["part_no"], panna, r["page_no"], r["serial_no"],
                        r["epic_id"], r["name"], r["relation_type"], r["relative_name"],
                        r["house_no"], r["age"], r["gender"], r["caste"],
                        r["social_category"], r["caste_source"], r["religion"], r["section_name"],
                    ])
                yield buf.getvalue().encode("utf-8")
                buf.seek(0); buf.truncate(0)

    fname = "panna_walk_list.csv" if panna_sorted else "filtered_voters.csv"
    return StreamingResponse(
        _iter_csv(),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )
