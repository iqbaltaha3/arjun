#!/usr/bin/env python3
"""
Deterministic ETL: Ingests all 23 constituencies from `electoral_roll_injection`
into two clean, indexed SQLite databases inside `Arjun_Booth_Agent/data/`:
  1. electoral_core.db  (~90 MB: constituencies, booths, Form 20 elections/booths/candidates, sections, caste_lookup)
  2. voters.db          (~2.2 GB: all 7.59M electors + indexes + FTS5 full-text search)
"""
from __future__ import annotations

import argparse
import json
import re
import sqlite3
import time
from pathlib import Path

import pandas as pd
import pyarrow as pa
import pyarrow.csv as pacsv

DEFAULT_SOURCE = Path("/Users/iqbaltaha3/Desktop/Electoral-Roll-Extractor/electoral_roll_injection")
DEFAULT_OUT = Path(__file__).resolve().parent.parent / "data"

HOUSE_SENTINELS = {"", "0", "00", "000", "na", "n/a", "nil", "none", "null", "-", "--", "---"}


def normalize_house_key(val: object) -> str:
    if val is None:
        return ""
    s = str(val).strip()
    if not s:
        return ""
    s = re.sub(
        r"^(h\.?\s*n\.?|h\.?\s*no\.?|h\.?\s*nan\.?|haus\s*(nan|no)?\.?|m\.?\s*n\.?|makan\s*(no|nan)?\.?|makn|house\s*(no|nan)?\.?)\s*[-:.,]?\s*",
        "",
        s,
        flags=re.I,
    )
    s = re.sub(r"(?<=\d),(?=\d{3}\b)", "", s)
    s = re.sub(r"\bphlat\b", "FLAT", s, flags=re.I)
    s = re.sub(r"(\d)\s+(\d)", r"\1/\2", s)
    s = re.sub(r"(\d)\s+([a-zA-Z]+)", r"\1\2", s)
    s = re.sub(r"[^a-zA-Z0-9/\-]+", "", s).upper().strip("-/")
    if not s or not re.search(r"\d", s) or re.fullmatch(r"0+([/-]0+)*", s):
        return ""
    return s


def _to_int(val: object, default: int = 0) -> int:
    try:
        if val is None or val == "" or pd.isna(val):
            return default
        return int(round(float(val)))
    except Exception:
        return default


def _to_float(val: object, default: float = 0.0) -> float:
    try:
        if val is None or val == "" or pd.isna(val):
            return default
        return float(val)
    except Exception:
        return default


def discover_ac_folders(src: Path) -> list[Path]:
    out = []
    for p in sorted(src.iterdir()):
        if p.is_dir() and not p.name.startswith(".") and (p / "boothlist.csv").exists() and (p / "all_voters.csv").exists():
            out.append(p)
    return out


def build_electoral_core_db(folders: list[Path], src_root: Path, db_path: Path) -> None:
    if db_path.exists():
        db_path.unlink()
    conn = sqlite3.connect(str(db_path))
    cur = conn.cursor()
    cur.executescript(
        """
        PRAGMA journal_mode = OFF;
        PRAGMA synchronous = OFF;
        PRAGMA temp_store = MEMORY;
        PRAGMA cache_size = -200000;

        CREATE TABLE constituencies (
            ac_no INTEGER PRIMARY KEY,
            ac_name TEXT,
            ac_reservation TEXT,
            pc_no INTEGER,
            pc_name TEXT,
            district TEXT,
            state_name TEXT,
            folder_name TEXT,
            booths_count INTEGER,
            total_voters INTEGER,
            male_voters INTEGER,
            female_voters INTEGER,
            youth_18_25 INTEGER,
            hindu_voters INTEGER,
            muslim_voters INTEGER,
            general_voters INTEGER,
            obc_voters INTEGER,
            sc_voters INTEGER,
            st_voters INTEGER,
            caste_identified INTEGER,
            female_ratio_pct REAL,
            females_per_1000m INTEGER,
            youth_pct REAL,
            muslim_pct REAL,
            obc_pct REAL,
            sc_pct REAL,
            general_pct REAL,
            caste_coverage_pct REAL
        );

        CREATE TABLE booths (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ac_no INTEGER,
            ac_name TEXT,
            ac_reservation TEXT,
            pc_no INTEGER,
            pc_name TEXT,
            district TEXT,
            part_no INTEGER,
            polling_station_no TEXT,
            polling_station_name TEXT,
            polling_station_address TEXT,
            sections TEXT,
            section_count INTEGER,
            town_village TEXT,
            ward TEXT,
            post_office TEXT,
            police_station TEXT,
            panchayat TEXT,
            block TEXT,
            tehsil TEXT,
            pin_code TEXT,
            urban_rural TEXT,
            total_voters INTEGER,
            male_voters INTEGER,
            female_voters INTEGER,
            third_voters INTEGER,
            female_ratio_pct REAL,
            females_per_1000m INTEGER,
            unique_households INTEGER,
            avg_household_size REAL,
            avg_age REAL,
            age_18_25 INTEGER,
            age_26_40 INTEGER,
            age_41_60 INTEGER,
            age_60_plus INTEGER,
            youth_18_25_pct REAL,
            senior_60_plus_pct REAL,
            hindu_voters INTEGER,
            muslim_voters INTEGER,
            hindu_pct REAL,
            muslim_pct REAL,
            general_voters INTEGER,
            obc_voters INTEGER,
            sc_voters INTEGER,
            st_voters INTEGER,
            undetermined_caste_voters INTEGER,
            caste_identified_voters INTEGER,
            caste_coverage_pct REAL,
            general_pct REAL,
            obc_pct REAL,
            sc_pct REAL,
            st_pct REAL,
            dominant_caste TEXT,
            top_3_castes TEXT,
            enp_index REAL,
            top_3_caste_pct REAL,
            serial_contiguous INTEGER,
            duplicate_epics INTEGER
        );

        CREATE TABLE form20_elections (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ac_no INTEGER,
            ac_name TEXT,
            year INTEGER,
            election_type TEXT,
            booths_extracted INTEGER,
            electors_in_roll INTEGER,
            total_turnout INTEGER,
            turnout_pct REAL,
            evm_nota_votes INTEGER,
            grand_valid_plus_nota INTEGER,
            winner_name TEXT,
            winner_party TEXT,
            winner_votes INTEGER,
            winner_pct REAL,
            runner_up_name TEXT,
            runner_up_party TEXT,
            runner_up_votes INTEGER,
            margin_votes INTEGER,
            margin_pct REAL,
            arithmetic_pass_pct REAL,
            standings_json TEXT
        );

        CREATE TABLE form20_booths (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ac_no INTEGER,
            year INTEGER,
            election_type TEXT,
            part_no INTEGER,
            form20_booth_name TEXT,
            electors_in_roll INTEGER,
            votes_male INTEGER,
            votes_female INTEGER,
            votes_other INTEGER,
            total_turnout INTEGER,
            turnout_pct REAL,
            nota_votes INTEGER,
            total_valid_votes INTEGER,
            winner_candidate TEXT,
            winner_party TEXT,
            winner_votes INTEGER,
            winner_pct REAL,
            runner_up_candidate TEXT,
            runner_up_party TEXT,
            runner_up_votes INTEGER,
            margin_votes INTEGER,
            margin_pct REAL
        );

        CREATE TABLE form20_candidates (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ac_no INTEGER,
            year INTEGER,
            election_type TEXT,
            part_no INTEGER,
            candidate_sl INTEGER,
            candidate_name TEXT,
            party TEXT,
            votes INTEGER,
            vote_share_pct REAL,
            rank INTEGER
        );

        CREATE TABLE booth_sections (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ac_no INTEGER,
            part_no INTEGER,
            section_no TEXT,
            section_name TEXT,
            total_voters INTEGER,
            pct_of_booth REAL,
            male INTEGER,
            female INTEGER,
            avg_age REAL,
            hindu INTEGER,
            muslim INTEGER,
            valid_households INTEGER,
            top_castes_json TEXT
        );

        CREATE TABLE caste_lookup (
            surname_hi TEXT,
            caste_hi TEXT,
            category TEXT
        );
        """
    )

    booth_rows_batch = []
    section_rows_batch = []
    con_rows_batch = []
    f20_elec_batch = []
    f20_booth_batch = []
    f20_cand_batch = []

    for ac_dir in folders:
        bl_df = pd.read_csv(ac_dir / "boothlist.csv", dtype=str, keep_default_na=False)
        if bl_df.empty:
            continue

        # Load per-booth JSON metrics (ENP, top3 concentration, sections)
        json_meta: dict[int, dict] = {}
        analysis_dir = ac_dir / "booth_analysis"
        if analysis_dir.is_dir():
            for jp in sorted(analysis_dir.glob("*.json")):
                if jp.name == "_index.json" or jp.name.startswith("."):
                    continue
                try:
                    d = json.loads(jp.read_text(encoding="utf-8"))
                    bm = d.get("booth_metadata", {})
                    pno = _to_int(bm.get("part_no"))
                    ac_n = _to_int(bm.get("ac_no"))
                    cb = d.get("caste_breakdown", {})
                    dq = d.get("data_quality_and_roll_health", {})
                    json_meta[pno] = {
                        "enp": _to_float(cb.get("effective_number_of_castes_enp")),
                        "top3_pct": _to_float(cb.get("top_3_caste_concentration_pct")),
                        "serial_ok": 1 if dq.get("serial_contiguous", True) else 0,
                        "dup_epics": _to_int(dq.get("duplicate_epic_ids_count")),
                    }
                    for sec in d.get("section_breakdown", []):
                        section_rows_batch.append(
                            (
                                ac_n,
                                pno,
                                str(sec.get("section_no", "")),
                                str(sec.get("section_name", "")),
                                _to_int(sec.get("total_voters")),
                                _to_float(sec.get("pct_of_booth")),
                                _to_int(sec.get("male")),
                                _to_int(sec.get("female")),
                                _to_float(sec.get("avg_age")),
                                _to_int(sec.get("hindu")),
                                _to_int(sec.get("muslim")),
                                _to_int(sec.get("valid_households")),
                                json.dumps(sec.get("top_castes", []), ensure_ascii=False),
                            )
                        )
                except Exception:
                    continue

        # Aggregate constituency stats & per-booth rows
        tot_v = tot_m = tot_f = tot_y = tot_h = tot_mus = tot_g = tot_o = tot_sc = tot_st = tot_id = 0
        for _, r in bl_df.iterrows():
            ac_no = _to_int(r.get("ac_no"))
            part_no = _to_int(r.get("part_no"))
            t = _to_int(r.get("total_voters"))
            m = _to_int(r.get("male_voters"))
            f = _to_int(r.get("female_voters"))
            th = _to_int(r.get("third_voters"))
            y = _to_int(r.get("age_18_25"))
            s60 = _to_int(r.get("age_60_plus"))
            h_v = _to_int(r.get("hindu_voters"))
            mus_v = _to_int(r.get("muslim_voters"))
            g_v = _to_int(r.get("general_voters"))
            o_v = _to_int(r.get("obc_voters"))
            sc_v = _to_int(r.get("sc_voters"))
            st_v = _to_int(r.get("st_voters"))
            und_c = _to_int(r.get("undetermined_caste_voters"))
            id_c = max(0, t - und_c)
            uh = _to_int(r.get("unique_households"))

            tot_v += t; tot_m += m; tot_f += f; tot_y += y; tot_h += h_v; tot_mus += mus_v
            tot_g += g_v; tot_o += o_v; tot_sc += sc_v; tot_st += st_v; tot_id += id_c

            denom = max(t, 1)
            top3 = str(r.get("top_3_castes", "")).strip()
            dom_m = re.match(r"^([^,(]+)", top3)
            dom_caste = dom_m.group(1).strip() if dom_m and dom_m.group(1).strip() else "Unknown"
            ward = str(r.get("ward", "")).strip()
            jm = json_meta.get(part_no, {})

            booth_rows_batch.append(
                (
                    ac_no, str(r.get("ac_name", "")).strip(), str(r.get("ac_reservation", "")).strip(),
                    _to_int(r.get("pc_no")), str(r.get("pc_name", "")).strip(), str(r.get("district", "")).strip(),
                    part_no, str(r.get("polling_station_no", "")).strip(), str(r.get("polling_station_name", "")).strip(),
                    str(r.get("polling_station_address", "")).strip(), str(r.get("sections", "")).strip(),
                    _to_int(r.get("section_count")), str(r.get("town_village", "")).strip(), ward,
                    str(r.get("post_office", "")).strip(), str(r.get("police_station", "")).strip(),
                    str(r.get("panchayat", "")).strip(), str(r.get("block", "")).strip(),
                    str(r.get("tehsil", "")).strip(), str(r.get("pin_code", "")).strip(),
                    "Urban (Ward)" if ward else "Rural / Panchayat",
                    t, m, f, th,
                    round(100.0 * f / denom, 1), round(1000.0 * f / m) if m else 0,
                    uh, round(t / uh, 1) if uh else 0.0,
                    round(_to_float(r.get("avg_age")), 1), y, _to_int(r.get("age_26_40")), _to_int(r.get("age_41_60")), s60,
                    round(100.0 * y / denom, 1), round(100.0 * s60 / denom, 1),
                    h_v, mus_v, round(100.0 * h_v / denom, 1), round(100.0 * mus_v / denom, 1),
                    g_v, o_v, sc_v, st_v, und_c, id_c,
                    round(100.0 * id_c / denom, 1), round(100.0 * g_v / denom, 1), round(100.0 * o_v / denom, 1),
                    round(100.0 * sc_v / denom, 1), round(100.0 * st_v / denom, 1),
                    dom_caste, top3,
                    jm.get("enp", 0.0), jm.get("top3_pct", 0.0), jm.get("serial_ok", 1), jm.get("dup_epics", 0),
                )
            )

        r0 = bl_df.iloc[0]
        cden = max(tot_v, 1)
        con_rows_batch.append(
            (
                _to_int(r0.get("ac_no")), str(r0.get("ac_name", "")).strip(), str(r0.get("ac_reservation", "")).strip(),
                _to_int(r0.get("pc_no")), str(r0.get("pc_name", "")).strip(), str(r0.get("district", "")).strip(),
                str(r0.get("state_name", "Uttar Pradesh")).strip(), ac_dir.name, len(bl_df),
                tot_v, tot_m, tot_f, tot_y, tot_h, tot_mus, tot_g, tot_o, tot_sc, tot_st, tot_id,
                round(100.0 * tot_f / cden, 1), round(1000.0 * tot_f / tot_m) if tot_m else 0,
                round(100.0 * tot_y / cden, 1), round(100.0 * tot_mus / cden, 1),
                round(100.0 * tot_o / cden, 1), round(100.0 * tot_sc / cden, 1),
                round(100.0 * tot_g / cden, 1), round(100.0 * tot_id / cden, 1),
            )
        )

        # Form 20 ingestion
        f20_dir = ac_dir / "form20"
        if (f20_dir / "form20_summary.json").exists():
            summ = json.loads((f20_dir / "form20_summary.json").read_text(encoding="utf-8"))
            for e in summ.get("elections", []):
                w = e.get("winner", {})
                ru = e.get("runner_up", {})
                f20_elec_batch.append(
                    (
                        _to_int(summ.get("ac_no")), str(summ.get("ac_name", "")),
                        _to_int(e.get("year")), str(e.get("election_type", "")),
                        _to_int(e.get("booths_extracted")), _to_int(e.get("electors_in_roll")),
                        _to_int(e.get("total_turnout")), _to_float(e.get("turnout_pct")),
                        _to_int(e.get("evm_nota_votes")), _to_int(e.get("grand_valid_plus_nota")),
                        str(w.get("candidate_name", "")), str(w.get("party", "")),
                        _to_int(w.get("total_votes")), _to_float(w.get("vote_share_pct")),
                        str(ru.get("candidate_name", "")), str(ru.get("party", "")),
                        _to_int(ru.get("total_votes")), _to_int(e.get("margin_votes")),
                        _to_float(e.get("margin_pct")), _to_float(e.get("arithmetic_pass_pct")),
                        json.dumps(e.get("standings", []), ensure_ascii=False),
                    )
                )

        if (f20_dir / "form20_booths.csv").exists():
            fb = pd.read_csv(f20_dir / "form20_booths.csv", dtype=str, keep_default_na=False)
            for _, r in fb.iterrows():
                f20_booth_batch.append(
                    (
                        _to_int(r.get("ac_no")), _to_int(r.get("year")), str(r.get("election_type", "")),
                        _to_int(r.get("part_no")), str(r.get("form20_booth_name", "")),
                        _to_int(r.get("electors_in_roll")), _to_int(r.get("votes_male")),
                        _to_int(r.get("votes_female")), _to_int(r.get("votes_other")),
                        _to_int(r.get("total_turnout")), _to_float(r.get("turnout_pct")),
                        _to_int(r.get("nota_votes")), _to_int(r.get("total_valid_votes")),
                        str(r.get("winner_candidate", "")), str(r.get("winner_party", "")),
                        _to_int(r.get("winner_votes")), _to_float(r.get("winner_pct")),
                        str(r.get("runner_up_candidate", "")), str(r.get("runner_up_party", "")),
                        _to_int(r.get("runner_up_votes")), _to_int(r.get("margin_votes")), _to_float(r.get("margin_pct")),
                    )
                )

        if (f20_dir / "form20_candidates.csv").exists():
            fc = pd.read_csv(f20_dir / "form20_candidates.csv", dtype=str, keep_default_na=False)
            f20_cand_batch.extend(
                zip(
                    fc["ac_no"].map(_to_int),
                    fc["year"].map(_to_int),
                    fc["election_type"].astype(str),
                    fc["part_no"].map(_to_int),
                    fc["candidate_sl"].map(_to_int),
                    fc["candidate_name"].astype(str),
                    fc["party"].astype(str),
                    fc["votes"].map(_to_int),
                    fc["vote_share_pct"].map(_to_float),
                    fc["rank"].map(_to_int),
                )
            )

    def _ins(table: str, rows: list[tuple], has_id: bool = True) -> None:
        if not rows:
            return
        ph = ",".join("?" * len(rows[0]))
        sql = f"INSERT INTO {table} VALUES (NULL,{ph})" if has_id else f"INSERT INTO {table} VALUES ({ph})"
        cur.executemany(sql, rows)

    _ins("constituencies", con_rows_batch, has_id=False)
    _ins("booths", booth_rows_batch)
    _ins("form20_elections", f20_elec_batch)
    _ins("form20_booths", f20_booth_batch)
    _ins("form20_candidates", f20_cand_batch)
    _ins("booth_sections", section_rows_batch)

    lookup_csv = src_root / "caste_lookup.csv"
    if not lookup_csv.exists():
        lookup_csv = Path("/Users/iqbaltaha3/Documents/PROJECTS/POLITICAL_PROJECTS/electoral_roll_injection/caste_lookup.csv")
    if lookup_csv.exists():
        cl = pd.read_csv(lookup_csv, dtype=str, keep_default_na=False)
        cur.executemany("INSERT INTO caste_lookup VALUES (?,?,?)", list(cl.itertuples(index=False, name=None)))

    cur.executescript(
        """
        CREATE INDEX idx_booths_ac_part ON booths(ac_no, part_no);
        CREATE INDEX idx_booths_geo ON booths(district, pc_name, ac_no, tehsil, block);
        CREATE INDEX idx_booths_caste ON booths(dominant_caste);
        CREATE INDEX idx_f20e_ac_yr ON form20_elections(ac_no, year, election_type);
        CREATE INDEX idx_f20b_ac_yr_part ON form20_booths(ac_no, year, election_type, part_no);
        CREATE INDEX idx_f20b_party_margin ON form20_booths(winner_party, year, margin_votes);
        CREATE INDEX idx_f20c_ac_yr_party ON form20_candidates(ac_no, year, party, part_no);
        CREATE INDEX idx_sec_ac_part ON booth_sections(ac_no, part_no);
        ANALYZE;
        """
    )
    conn.commit()
    conn.close()
    print(
        f"[electoral_core.db] Built cleanly ({db_path.stat().st_size/1024/1024:.1f} MB): "
        f"{len(con_rows_batch)} ACs, {len(booth_rows_batch):,} booths, "
        f"{len(f20_elec_batch)} elections, {len(f20_booth_batch):,} F20 booth rows, {len(f20_cand_batch):,} F20 candidate tallies."
    )


def build_voters_db(folders: list[Path], db_path: Path) -> None:
    if db_path.exists():
        db_path.unlink()
    conn = sqlite3.connect(str(db_path))
    cur = conn.cursor()
    cur.executescript(
        """
        PRAGMA journal_mode = OFF;
        PRAGMA synchronous = OFF;
        PRAGMA temp_store = MEMORY;
        PRAGMA cache_size = -300000;

        CREATE TABLE voters (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ac_no INTEGER,
            ac_name TEXT,
            district TEXT,
            pc_name TEXT,
            part_no INTEGER,
            serial_no INTEGER,
            page_no INTEGER,
            epic_id TEXT,
            name TEXT,
            relation_type TEXT,
            relative_name TEXT,
            house_no TEXT,
            house_key TEXT,
            house_size INTEGER,
            age INTEGER,
            gender TEXT,
            status TEXT,
            caste TEXT,
            social_category TEXT,
            caste_source TEXT,
            religion TEXT,
            section_no TEXT,
            section_name TEXT,
            tehsil TEXT,
            block TEXT,
            panchayat TEXT,
            town_village TEXT,
            pin_code TEXT,
            polling_station_name TEXT,
            polling_station_address TEXT
        );
        """
    )

    cols = [
        "ac_no", "ac_name", "district", "pc_name", "part_no", "serial_no", "page_no",
        "epic_id", "name", "relation_type", "relative_name", "house_no", "age", "gender",
        "status", "caste", "social_category", "caste_source", "religion", "section_no",
        "section_name", "tehsil", "block", "panchayat", "town_village", "pin_code",
        "polling_station_name", "polling_station_address",
    ]
    parse_opts = pacsv.ParseOptions(newlines_in_values=True)
    read_opts = pacsv.ReadOptions(block_size=1 << 23)
    col_types = {c: pa.string() for c in cols}
    conv_opts = pacsv.ConvertOptions(include_columns=cols, column_types=col_types, strings_can_be_null=True)

    total_rows = 0
    for idx_ac, ac_dir in enumerate(folders, 1):
        csv_path = ac_dir / "all_voters.csv"
        table = pacsv.read_csv(csv_path, read_options=read_opts, parse_options=parse_opts, convert_options=conv_opts)
        df = table.to_pandas(types_mapper=None).fillna("")

        df["ac_no_i"] = pd.to_numeric(df["ac_no"], errors="coerce").fillna(0).astype(int)
        df["part_no_i"] = pd.to_numeric(df["part_no"], errors="coerce").fillna(0).astype(int)
        df["serial_no_i"] = pd.to_numeric(df["serial_no"], errors="coerce").fillna(0).astype(int)
        df["page_no_i"] = pd.to_numeric(df["page_no"], errors="coerce").fillna(0).astype(int)
        df["age_i"] = pd.to_numeric(df["age"], errors="coerce").fillna(0).astype(int)
        df["house_key"] = [normalize_house_key(v) for v in df["house_no"].tolist()]

        valid_h = df["house_key"] != ""
        df["house_size"] = 0
        if valid_h.any():
            df.loc[valid_h, "house_size"] = df.loc[valid_h].groupby(["ac_no_i", "part_no_i", "section_no", "house_key"])["house_key"].transform("size").astype(int)

        rows = zip(
            df["ac_no_i"], df["ac_name"], df["district"], df["pc_name"], df["part_no_i"],
            df["serial_no_i"], df["page_no_i"], df["epic_id"], df["name"], df["relation_type"],
            df["relative_name"], df["house_no"], df["house_key"], df["house_size"], df["age_i"],
            df["gender"], df["status"], df["caste"], df["social_category"], df["caste_source"],
            df["religion"], df["section_no"], df["section_name"], df["tehsil"], df["block"],
            df["panchayat"], df["town_village"], df["pin_code"], df["polling_station_name"],
            df["polling_station_address"],
        )
        cur.executemany(f"INSERT INTO voters VALUES (NULL,{','.join('?'*30)})", rows)
        conn.commit()
        total_rows += len(df)
        print(f"  [{idx_ac}/{len(folders)}] Ingested {ac_dir.name:24s} -> {len(df):>7,} rows (total={total_rows:,})")

    print("Building indexes & FTS5 search table on voters.db (this takes ~20-40s)...")
    t_idx = time.perf_counter()
    cur.executescript(
        """
        CREATE INDEX idx_voters_epic ON voters(epic_id);
        CREATE INDEX idx_voters_ac_part ON voters(ac_no, part_no, serial_no);
        CREATE INDEX idx_voters_house ON voters(ac_no, part_no, house_key);
        CREATE INDEX idx_voters_caste ON voters(ac_no, caste, social_category);
        CREATE INDEX idx_voters_demo ON voters(ac_no, religion, social_category, gender, age);

        CREATE VIRTUAL TABLE voters_fts USING fts5(name, relative_name, content='voters', content_rowid='id', tokenize='unicode61');
        INSERT INTO voters_fts(voters_fts) VALUES('rebuild');
        ANALYZE;
        """
    )
    conn.commit()
    conn.close()
    print(f"[voters.db] Built cleanly ({db_path.stat().st_size/1024/1024/1024:.2f} GB) in {time.perf_counter()-t_idx:.1f}s index time: {total_rows:,} total voters.")


def main() -> None:
    parser = argparse.ArgumentParser(description="Build Arjun_Booth_Agent SQLite databases.")
    parser.add_argument("--source", default=str(DEFAULT_SOURCE), help="Path to electoral_roll_injection directory.")
    parser.add_argument("--out", default=str(DEFAULT_OUT), help="Output directory for SQLite DBs.")
    args = parser.parse_args()

    src_root = Path(args.source).expanduser()
    out_dir = Path(args.out).expanduser()
    out_dir.mkdir(parents=True, exist_ok=True)

    folders = discover_ac_folders(src_root)
    if not folders:
        raise SystemExit(f"No *_output constituency folders found in {src_root}")

    t0 = time.perf_counter()
    print(f"Discovered {len(folders)} constituencies in {src_root}")
    build_electoral_core_db(folders, src_root, out_dir / "electoral_core.db")
    build_voters_db(folders, out_dir / "voters.db")
    print(f"ALL SQLITE DATABASES COMPLETE in {time.perf_counter()-t0:.1f}s")


if __name__ == "__main__":
    main()
