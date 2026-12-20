"""Shared multi-dimensional query parsing, booth filtering, and cross-DB scoping helpers."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from app.db import get_core_conn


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


def parse_str_list(single: str | None = None, multi: str | None = None) -> list[str]:
    vals: list[str] = []
    for raw in (multi, single):
        if not raw:
            continue
        for tok in raw.split(","):
            t = tok.strip()
            if t and t not in vals:
                vals.append(t)
    return vals


def parse_int_list(single: int | None = None, multi: str | None = None) -> list[int]:
    vals: list[int] = []
    if multi:
        for tok in multi.split(","):
            t = tok.strip()
            if t.isdigit():
                iv = int(t)
                if iv not in vals:
                    vals.append(iv)
    if single is not None and single not in vals:
        vals.append(single)
    return vals


def _add_str_in(clauses: list[str], params: list[Any], col: str, vals: list[str]) -> None:
    if len(vals) == 1:
        clauses.append(f"{col} = ?")
        params.append(vals[0])
    elif vals:
        ph = ",".join("?" * len(vals))
        clauses.append(f"{col} IN ({ph})")
        params.extend(vals)


def _add_int_in(clauses: list[str], params: list[Any], col: str, vals: list[int]) -> None:
    if len(vals) == 1:
        clauses.append(f"{col} = ?")
        params.append(vals[0])
    elif vals:
        ph = ",".join("?" * len(vals))
        clauses.append(f"{col} IN ({ph})")
        params.extend(vals)


@dataclass
class BoothFilterParams:
    district: str | None = None
    districts: str | None = None
    pc_name: str | None = None
    pcs: str | None = None
    ac_no: int | None = None
    ac_nos: str | None = None
    tehsil: str | None = None
    tehsils: str | None = None
    urban_rural: str | None = None
    block: str | None = None
    blocks: str | None = None
    ward: str | None = None
    wards: str | None = None
    panchayat: str | None = None
    panchayats: str | None = None
    pin_code: str | None = None
    pin_codes: str | None = None
    part_no: int | None = None
    part_nos: str | None = None
    search: str | None = None
    dominant_caste: str | None = None
    dominant_castes: str | None = None
    min_voters: int | None = None
    max_voters: int | None = None
    min_obc: float | None = None
    max_obc: float | None = None
    min_muslim: float | None = None
    max_muslim: float | None = None
    min_sc: float | None = None
    max_sc: float | None = None
    min_youth: float | None = None
    max_youth: float | None = None
    min_caste_cov: float | None = None
    election_year: int | None = None
    election_type: str | None = None
    winner_party: str | None = None
    winner_parties: str | None = None
    min_margin: float | None = None
    max_margin: float | None = None
    min_turnout: float | None = None
    max_turnout: float | None = None
    close_only: bool = False


def build_booth_where(
    alias: str = "",
    *,
    district: str | None = None,
    districts: str | None = None,
    pc_name: str | None = None,
    pcs: str | None = None,
    ac_no: int | None = None,
    ac_nos: str | None = None,
    tehsil: str | None = None,
    tehsils: str | None = None,
    urban_rural: str | None = None,
    block: str | None = None,
    blocks: str | None = None,
    ward: str | None = None,
    wards: str | None = None,
    panchayat: str | None = None,
    panchayats: str | None = None,
    pin_code: str | None = None,
    pin_codes: str | None = None,
    part_no: int | None = None,
    part_nos: str | None = None,
    search: str | None = None,
    dominant_caste: str | None = None,
    dominant_castes: str | None = None,
    min_voters: int | None = None,
    max_voters: int | None = None,
    min_obc: float | None = None,
    max_obc: float | None = None,
    min_muslim: float | None = None,
    max_muslim: float | None = None,
    min_sc: float | None = None,
    max_sc: float | None = None,
    min_youth: float | None = None,
    max_youth: float | None = None,
    min_caste_cov: float | None = None,
    election_year: int | None = None,
    election_type: str | None = None,
    winner_party: str | None = None,
    winner_parties: str | None = None,
    min_margin: float | None = None,
    max_margin: float | None = None,
    min_turnout: float | None = None,
    max_turnout: float | None = None,
    close_only: bool = False,
) -> tuple[str, list[Any]]:
    p = f"{alias}." if alias else ""
    clauses: list[str] = []
    params: list[Any] = []

    _add_str_in(clauses, params, f"{p}district", parse_str_list(district, districts))
    _add_str_in(clauses, params, f"{p}pc_name", parse_str_list(pc_name, pcs))
    _add_int_in(clauses, params, f"{p}ac_no", parse_ac_list(ac_no, ac_nos))
    _add_str_in(clauses, params, f"{p}tehsil", parse_str_list(tehsil, tehsils))
    if urban_rural:
        clauses.append(f"{p}urban_rural = ?")
        params.append(urban_rural)
    _add_str_in(clauses, params, f"{p}block", parse_str_list(block, blocks))
    _add_str_in(clauses, params, f"{p}ward", parse_str_list(ward, wards))
    _add_str_in(clauses, params, f"{p}panchayat", parse_str_list(panchayat, panchayats))
    _add_str_in(clauses, params, f"{p}pin_code", parse_str_list(pin_code, pin_codes))
    _add_int_in(clauses, params, f"{p}part_no", parse_int_list(part_no, part_nos))
    _add_str_in(clauses, params, f"{p}dominant_caste", parse_str_list(dominant_caste, dominant_castes))

    if search:
        q = f"%{search.strip()}%"
        clauses.append(
            f"({p}polling_station_name LIKE ? OR {p}town_village LIKE ? OR {p}sections LIKE ? OR {p}panchayat LIKE ? OR {p}pin_code LIKE ? OR CAST({p}part_no AS TEXT) = ?)"
        )
        s_trim = search.strip()
        params.extend([q, q, q, q, q, s_trim])

    for col, lo, hi in (
        ("total_voters", min_voters, max_voters),
        ("obc_pct", min_obc, max_obc),
        ("muslim_pct", min_muslim, max_muslim),
        ("sc_pct", min_sc, max_sc),
        ("youth_18_25_pct", min_youth, max_youth),
    ):
        if lo is not None:
            clauses.append(f"{p}{col} >= ?")
            params.append(lo)
        if hi is not None:
            clauses.append(f"{p}{col} <= ?")
            params.append(hi)
    if min_caste_cov is not None:
        clauses.append(f"{p}caste_coverage_pct >= ?")
        params.append(min_caste_cov)

    win_list = [w.upper() for w in parse_str_list(winner_party, winner_parties)]
    has_f20 = bool(
        win_list
        or min_margin is not None
        or max_margin is not None
        or min_turnout is not None
        or max_turnout is not None
        or close_only
    )
    if has_f20:
        yr = election_year or 2022
        etype = election_type or ("LS" if yr in (2009, 2014, 2019, 2024) else "VS")
        fb_clauses = [f"fb.ac_no = {p}ac_no", f"fb.part_no = {p}part_no", "fb.year = ?", "fb.election_type = ?"]
        fb_params: list[Any] = [yr, etype]
        if win_list:
            ph = ",".join("?" * len(win_list))
            fb_clauses.append(f"UPPER(fb.winner_party) IN ({ph})")
            fb_params.extend(win_list)
        if min_margin is not None:
            fb_clauses.append("fb.margin_pct >= ?")
            fb_params.append(min_margin)
        if max_margin is not None:
            fb_clauses.append("fb.margin_pct <= ?")
            fb_params.append(max_margin)
        if close_only:
            fb_clauses.append("fb.margin_pct <= 5.0 AND fb.total_valid_votes > 0")
        if min_turnout is not None:
            fb_clauses.append("fb.turnout_pct >= ?")
            fb_params.append(min_turnout)
        if max_turnout is not None:
            fb_clauses.append("fb.turnout_pct <= ?")
            fb_params.append(max_turnout)
        clauses.append(f"EXISTS (SELECT 1 FROM form20_booths fb WHERE {' AND '.join(fb_clauses)})")
        params.extend(fb_params)

    where_sql = ("WHERE " + " AND ".join(clauses)) if clauses else ""
    return where_sql, params


def resolve_voter_scope_from_core(
    alias: str = "",
    *,
    district: str | None = None,
    districts: str | None = None,
    pc_name: str | None = None,
    pcs: str | None = None,
    ac_no: int | None = None,
    ac_nos: str | None = None,
    tehsil: str | None = None,
    tehsils: str | None = None,
    urban_rural: str | None = None,
    block: str | None = None,
    blocks: str | None = None,
    ward: str | None = None,
    wards: str | None = None,
    panchayat: str | None = None,
    panchayats: str | None = None,
    pin_code: str | None = None,
    pin_codes: str | None = None,
    part_no: int | None = None,
    part_nos: str | None = None,
    dominant_caste: str | None = None,
    dominant_castes: str | None = None,
    min_obc: float | None = None,
    max_obc: float | None = None,
    min_muslim: float | None = None,
    max_muslim: float | None = None,
    min_sc: float | None = None,
    max_sc: float | None = None,
    min_youth: float | None = None,
    max_youth: float | None = None,
    election_year: int | None = None,
    election_type: str | None = None,
    winner_party: str | None = None,
    winner_parties: str | None = None,
    min_margin: float | None = None,
    max_margin: float | None = None,
    min_turnout: float | None = None,
    max_turnout: float | None = None,
    close_only: bool = False,
) -> tuple[bool, str, list[Any], list[int]]:
    """
    Resolve all geographic + booth + Form 20 predicates against electoral_core.db into an optimized
    SQL predicate for voters.db (`ac_no IN (...)` or per-AC `(ac_no = ? AND part_no IN (...))`).
    Returns `(has_scope_filter, sql_clause_without_WHERE, params, matched_ac_list)`.
    """
    p = f"{alias}." if alias else ""
    has_any = any(
        [
            district, districts, pc_name, pcs, ac_no is not None, ac_nos,
            tehsil, tehsils, urban_rural, block, blocks, ward, wards, panchayat, panchayats,
            pin_code, pin_codes, part_no is not None, part_nos, dominant_caste, dominant_castes,
            min_obc is not None, max_obc is not None, min_muslim is not None, max_muslim is not None,
            min_sc is not None, max_sc is not None, min_youth is not None, max_youth is not None,
            winner_party, winner_parties, min_margin is not None, max_margin is not None,
            min_turnout is not None, max_turnout is not None, close_only,
        ]
    )
    if not has_any:
        return False, "", [], []

    where_sql, params = build_booth_where(
        district=district, districts=districts, pc_name=pc_name, pcs=pcs,
        ac_no=ac_no, ac_nos=ac_nos, tehsil=tehsil, tehsils=tehsils,
        urban_rural=urban_rural, block=block, blocks=blocks, ward=ward, wards=wards,
        panchayat=panchayat, panchayats=panchayats, pin_code=pin_code, pin_codes=pin_codes,
        part_no=part_no, part_nos=part_nos, dominant_caste=dominant_caste, dominant_castes=dominant_castes,
        min_obc=min_obc, max_obc=max_obc, min_muslim=min_muslim, max_muslim=max_muslim,
        min_sc=min_sc, max_sc=max_sc, min_youth=min_youth, max_youth=max_youth,
        election_year=election_year, election_type=election_type,
        winner_party=winner_party, winner_parties=winner_parties,
        min_margin=min_margin, max_margin=max_margin,
        min_turnout=min_turnout, max_turnout=max_turnout, close_only=close_only,
    )

    with get_core_conn() as conn:
        matched = conn.execute(f"SELECT ac_no, part_no FROM booths {where_sql} ORDER BY ac_no, part_no", params).fetchall()
        if not matched:
            return True, "1 = 0", [], []
        ac_totals = dict(conn.execute("SELECT ac_no, COUNT(*) FROM booths GROUP BY ac_no").fetchall())

    by_ac: dict[int, list[int]] = {}
    for r in matched:
        by_ac.setdefault(int(r[0]), []).append(int(r[1]))

    ac_list = sorted(by_ac.keys())
    full_acs = [ac for ac in ac_list if len(by_ac[ac]) == ac_totals.get(ac, -1)]
    partial_acs = [ac for ac in ac_list if ac not in full_acs]

    or_parts: list[str] = []
    out_params: list[Any] = []
    if len(full_acs) == 1:
        or_parts.append(f"{p}ac_no = ?")
        out_params.append(full_acs[0])
    elif full_acs:
        ph = ",".join("?" * len(full_acs))
        or_parts.append(f"{p}ac_no IN ({ph})")
        out_params.extend(full_acs)

    for ac in partial_acs:
        pts = by_ac[ac]
        if len(pts) == 1:
            or_parts.append(f"({p}ac_no = ? AND {p}part_no = ?)")
            out_params.extend([ac, pts[0]])
        else:
            ph = ",".join("?" * len(pts))
            or_parts.append(f"({p}ac_no = ? AND {p}part_no IN ({ph}))")
            out_params.append(ac)
            out_params.extend(pts)

    combined = f"({' OR '.join(or_parts)})" if len(or_parts) > 1 else or_parts[0]
    return True, combined, out_params, ac_list


def booth_scope_params(
    district: str | None = None,
    districts: str | None = None,
    pc_name: str | None = None,
    pcs: str | None = None,
    ac_no: int | None = None,
    ac_nos: str | None = None,
    tehsil: str | None = None,
    tehsils: str | None = None,
    urban_rural: str | None = None,
    block: str | None = None,
    blocks: str | None = None,
    ward: str | None = None,
    wards: str | None = None,
    panchayat: str | None = None,
    panchayats: str | None = None,
    pin_code: str | None = None,
    pin_codes: str | None = None,
    part_no: int | None = None,
    part_nos: str | None = None,
    search: str | None = None,
    dominant_caste: str | None = None,
    dominant_castes: str | None = None,
    min_voters: int | None = None,
    max_voters: int | None = None,
    min_obc: float | None = None,
    max_obc: float | None = None,
    min_muslim: float | None = None,
    max_muslim: float | None = None,
    min_sc: float | None = None,
    max_sc: float | None = None,
    min_youth: float | None = None,
    max_youth: float | None = None,
    min_caste_cov: float | None = None,
    election_year: int | None = None,
    election_type: str | None = None,
    winner_party: str | None = None,
    winner_parties: str | None = None,
    min_margin: float | None = None,
    max_margin: float | None = None,
    min_turnout: float | None = None,
    max_turnout: float | None = None,
    close_only: bool = False,
) -> BoothFilterParams:
    return BoothFilterParams(
        district=district, districts=districts, pc_name=pc_name, pcs=pcs,
        ac_no=ac_no, ac_nos=ac_nos, tehsil=tehsil, tehsils=tehsils,
        urban_rural=urban_rural, block=block, blocks=blocks, ward=ward, wards=wards,
        panchayat=panchayat, panchayats=panchayats, pin_code=pin_code, pin_codes=pin_codes,
        part_no=part_no, part_nos=part_nos, search=search,
        dominant_caste=dominant_caste, dominant_castes=dominant_castes,
        min_voters=min_voters, max_voters=max_voters,
        min_obc=min_obc, max_obc=max_obc, min_muslim=min_muslim, max_muslim=max_muslim,
        min_sc=min_sc, max_sc=max_sc, min_youth=min_youth, max_youth=max_youth,
        min_caste_cov=min_caste_cov,
        election_year=election_year, election_type=election_type,
        winner_party=winner_party, winner_parties=winner_parties,
        min_margin=min_margin, max_margin=max_margin,
        min_turnout=min_turnout, max_turnout=max_turnout, close_only=close_only,
    )
