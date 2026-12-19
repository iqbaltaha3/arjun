"""Voter Demographics, Household Clusters, Single-Voter FTS5 Search & CSV Export APIs."""
from __future__ import annotations

import io
from typing import Any
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import StreamingResponse

from app.db import get_voters_conn, rows_to_dicts
from app.routers.overview import parse_ac_list

router = APIRouter(prefix="/api/voters", tags=["voters"])


def _build_voter_where(
    ac_no: int | None = None,
    ac_nos: str | None = None,
    part_no: int | None = None,
    religion: str | None = None,
    social_category: str | None = None,
    caste: str | None = None,
    caste_source: str | None = None,
    gender: str | None = None,
    relation_type: str | None = None,
    min_age: int = 18,
    max_age: int = 110,
    min_house_size: int = 0,
    max_house_size: int = 999,
    house_no: str | None = None,
    section_name: str | None = None,
) -> tuple[str, list[Any]]:
    clauses: list[str] = []
    params: list[Any] = []
    ac_list = parse_ac_list(ac_no, ac_nos)
    if len(ac_list) == 1:
        clauses.append("ac_no = ?")
        params.append(ac_list[0])
    elif ac_list:
        ph = ",".join("?" * len(ac_list))
        clauses.append(f"ac_no IN ({ph})")
        params.extend(ac_list)
    if part_no is not None:
        clauses.append("part_no = ?")
        params.append(part_no)
    if religion:
        clauses.append("religion = ?")
        params.append(religion)
    if social_category:
        clauses.append("social_category = ?")
        params.append(social_category)
    if caste:
        castes = [c.strip() for c in caste.split(",") if c.strip()]
        if len(castes) == 1:
            clauses.append("LOWER(caste) = LOWER(?)")
            params.append(castes[0])
        elif castes:
            ph = ",".join("?" * len(castes))
            clauses.append(f"LOWER(caste) IN ({ph})")
            params.extend([c.lower() for c in castes])
    if caste_source:
        clauses.append("caste_source = ?")
        params.append(caste_source)
    if gender:
        clauses.append("gender = ?")
        params.append(gender)
    if relation_type:
        clauses.append("relation_type = ?")
        params.append(relation_type)
    if min_age > 18 or max_age < 110:
        clauses.append("age BETWEEN ? AND ?")
        params.extend([min_age, max_age])
    if min_house_size > 0 or max_house_size < 999:
        clauses.append("house_size BETWEEN ? AND ?")
        params.extend([min_house_size, max_house_size])
    if house_no:
        clauses.append("house_no LIKE ?")
        params.append(f"%{house_no.strip()}%")
    if section_name:
        clauses.append("section_name LIKE ?")
        params.append(f"%{section_name.strip()}%")

    return ("WHERE " + " AND ".join(clauses)) if clauses else "", params


@router.get("/demographics")
def get_voter_demographics(
    ac_no: int | None = None,
    ac_nos: str | None = None,
    part_no: int | None = None,
    religion: str | None = None,
    social_category: str | None = None,
    caste: str | None = None,
    caste_source: str | None = None,
    gender: str | None = None,
    min_age: int = 18,
    max_age: int = 110,
) -> dict[str, Any]:
    if not parse_ac_list(ac_no, ac_nos):
        raise HTTPException(status_code=400, detail="Select at least one constituency.")
    where_sql, params = _build_voter_where(
        ac_no=ac_no, ac_nos=ac_nos, part_no=part_no, religion=religion, social_category=social_category,
        caste=caste, caste_source=caste_source, gender=gender, min_age=min_age, max_age=max_age,
    )
    with get_voters_conn() as conn:
        kpis = dict(
            conn.execute(
                f"""
                SELECT
                    COUNT(*) AS total_voters,
                    COUNT(DISTINCT part_no) AS booths_count,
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
                LIMIT 30
                """,
                params,
            ).fetchall()
        )
    return {"kpis": kpis, "age_buckets": age_buckets, "religion_category": rel_cat, "top_castes": top_castes}


@router.get("/families")
def get_families(
    ac_no: int | None = None,
    ac_nos: str | None = None,
    part_no: int | None = None,
    min_size: int = 1,
    max_size: int = 999,
    composition: str = Query("All", pattern="^(All|Single Community|Multi-Caste|Mixed Religion)$"),
    limit: int = Query(200, ge=10, le=500),
) -> dict[str, Any]:
    if not parse_ac_list(ac_no, ac_nos):
        raise HTTPException(status_code=400, detail="Select at least one constituency.")
    where_sql, params = _build_voter_where(ac_no=ac_no, ac_nos=ac_nos, part_no=part_no)
    w_valid = (where_sql + " AND " if where_sql else "WHERE ") + "house_key != ''"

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
                    ac_no,
                    part_no,
                    section_no,
                    MIN(section_name) AS section_name,
                    house_key,
                    MIN(house_no) AS house_no,
                    COUNT(*) AS members,
                    SUM(CASE WHEN gender='Male' THEN 1 ELSE 0 END) AS males,
                    SUM(CASE WHEN gender='Female' THEN 1 ELSE 0 END) AS females,
                    MIN(age) AS min_age,
                    MAX(age) AS max_age,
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
                ORDER BY members DESC, (max_age - min_age) DESC
                LIMIT ?
                """,
                [*params, min_size, max_size, limit],
            ).fetchall()
        )
    return {"tiers": tiers, "households": households}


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
    ac_no: int | None = None,
    ac_nos: str | None = None,
    part_no: int | None = None,
    religion: str | None = None,
    social_category: str | None = None,
    caste: str | None = None,
    gender: str | None = None,
    min_age: int = 18,
    max_age: int = 110,
    limit: int = Query(150, ge=1, le=500),
) -> dict[str, Any]:
    q_clean = q.strip()
    ac_list = parse_ac_list(ac_no, ac_nos)
    where_sql, params = _build_voter_where(
        ac_no=ac_no, ac_nos=ac_nos, part_no=part_no, religion=religion, social_category=social_category,
        caste=caste, gender=gender, min_age=min_age, max_age=max_age,
    )

    with get_voters_conn() as conn:
        select_cols = """
            v.ac_no, v.ac_name, v.district, v.pc_name, v.part_no, v.serial_no, v.page_no,
            v.epic_id, v.name, v.relation_type, v.relative_name, v.house_no, v.house_key,
            v.house_size, v.age, v.gender, v.status, v.caste, v.social_category,
            v.caste_source, v.religion, v.section_no, v.section_name, v.tehsil,
            v.town_village, v.pin_code, v.polling_station_name, v.polling_station_address
        """
        if q_clean:
            # Ultra-fast index paths for EPIC, Serial, House, or FTS5 Name lookup across 7.59M rows
            if field == "epic" or (field == "all" and q_clean.isalnum() and len(q_clean) >= 7 and any(c.isdigit() for c in q_clean)):
                extra = "v.epic_id LIKE ?"
                q_params: list[Any] = [f"{q_clean.upper()}%"]
                w = where_sql.replace("WHERE ", "WHERE v.") if where_sql else ""
                full_w = f"{w} AND {extra}" if w else f"WHERE {extra}"
                rows = rows_to_dicts(
                    conn.execute(f"SELECT {select_cols} FROM voters v {full_w} LIMIT ?", [*params, *q_params, limit]).fetchall()
                )
            elif field == "serial" and q_clean.isdigit():
                w = where_sql.replace("WHERE ", "WHERE v.") if where_sql else ""
                full_w = f"{w} AND v.serial_no = ?" if w else "WHERE v.serial_no = ?"
                rows = rows_to_dicts(
                    conn.execute(f"SELECT {select_cols} FROM voters v {full_w} LIMIT ?", [*params, int(q_clean), limit]).fetchall()
                )
            elif field == "house":
                w = where_sql.replace("WHERE ", "WHERE v.") if where_sql else ""
                full_w = f"{w} AND v.house_no LIKE ?" if w else "WHERE v.house_no LIKE ?"
                rows = rows_to_dicts(
                    conn.execute(f"SELECT {select_cols} FROM voters v {full_w} LIMIT ?", [*params, f"%{q_clean}%", limit]).fetchall()
                )
            else:
                # FTS5 full-text search across 7.59M voters (<15ms!)
                tokens = [t.replace('"', "") for t in q_clean.split() if t.strip()]
                fts_q = " AND ".join(f'"{t}"*' for t in tokens)
                if field == "name":
                    fts_q = " AND ".join(f'name:"{t}"*' for t in tokens)
                elif field == "relative":
                    fts_q = " AND ".join(f'relative_name:"{t}"*' for t in tokens)
                w = where_sql.replace("WHERE ", "AND v.") if where_sql else ""
                rows = rows_to_dicts(
                    conn.execute(
                        f"""
                        SELECT {select_cols}
                        FROM voters_fts f
                        JOIN voters v ON v.id = f.rowid
                        WHERE voters_fts MATCH ? {w}
                        LIMIT ?
                        """,
                        [fts_q, *params, limit],
                    ).fetchall()
                )
        else:
            if not ac_list and part_no is None:
                raise HTTPException(status_code=400, detail="Enter a search query OR pick an Assembly Constituency to browse voters.")
            rows = rows_to_dicts(
                conn.execute(
                    f"SELECT {select_cols} FROM voters v {where_sql.replace('WHERE ', 'WHERE v.')} ORDER BY v.part_no, v.serial_no LIMIT ?",
                    [*params, limit],
                ).fetchall()
            )
    return {"count": len(rows), "voters": rows}


@router.get("/export.csv")
def export_voters_csv(
    ac_no: int | None = None,
    ac_nos: str | None = None,
    part_no: int | None = None,
    religion: str | None = None,
    social_category: str | None = None,
    caste: str | None = None,
    gender: str | None = None,
    min_age: int = 18,
    max_age: int = 110,
    panna_sorted: bool = False,
) -> StreamingResponse:
    import csv

    if not parse_ac_list(ac_no, ac_nos):
        raise HTTPException(status_code=400, detail="Select at least one constituency to export.")
    where_sql, params = _build_voter_where(
        ac_no=ac_no, ac_nos=ac_nos, part_no=part_no, religion=religion, social_category=social_category,
        caste=caste, gender=gender, min_age=min_age, max_age=max_age,
    )
    order_sql = "ORDER BY part_no, page_no, serial_no" if panna_sorted else "ORDER BY part_no, serial_no"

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
