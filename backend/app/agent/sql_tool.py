"""Safe Read-Only SQLite Execution & Schema Tool + Chart Builder for Arjun Booth Agent."""
from __future__ import annotations

import ast
import contextvars
import json
import re
from dataclasses import dataclass, field
from typing import Any

from langchain_core.tools import tool

from app.db import get_agent_unified_conn, rows_to_dicts

SCHEMA_SUMMARY = """
SQLite Databases Attached (ALL READ-ONLY):
1) `main` (`electoral_core.db` — fast, Prayaganchal region: 40 ACs across Prayagraj, Pratapgarh, Kaushambi, Bhadohi, Fatehpur & Jaunpur):
   - `constituencies` (ac_no PK, ac_name, ac_reservation, pc_no, pc_name, district, booths_count, total_voters, male_voters, female_voters, youth_18_25, hindu_voters, muslim_voters, general_voters, obc_voters, sc_voters, st_voters, female_ratio_pct, females_per_1000m, youth_pct, muslim_pct, obc_pct, sc_pct, general_pct, caste_coverage_pct)
   - `booths` (ac_no, ac_name, pc_name, district, part_no, polling_station_name, polling_station_address, town_village, ward, block, tehsil, panchayat, pin_code, urban_rural, total_voters, male_voters, female_voters, female_ratio_pct, females_per_1000m, unique_households, avg_household_size, avg_age, age_18_25, age_26_40, age_41_60, age_60_plus, youth_18_25_pct, senior_60_plus_pct, hindu_voters, muslim_voters, hindu_pct, muslim_pct, general_voters, obc_voters, sc_voters, st_voters, caste_identified_voters, caste_coverage_pct, general_pct, obc_pct, sc_pct, st_pct, dominant_caste, top_3_castes, enp_index, top_3_caste_pct)
   - `form20_elections` (ac_no, ac_name, year, election_type ['VS'|'LS'], booths_extracted, electors_in_roll, total_turnout, turnout_pct, evm_nota_votes, grand_valid_plus_nota, winner_name, winner_party, winner_votes, winner_pct, runner_up_name, runner_up_party, runner_up_votes, margin_votes, margin_pct)
   - `form20_booths` (ac_no, year, election_type, part_no, form20_booth_name, electors_in_roll, votes_male, votes_female, total_turnout, turnout_pct, nota_votes, total_valid_votes, winner_candidate, winner_party, winner_votes, winner_pct, runner_up_candidate, runner_up_party, runner_up_votes, margin_votes, margin_pct)
   - `form20_candidates` (ac_no, year, election_type, part_no, candidate_sl, candidate_name, party, votes, vote_share_pct, rank)
   - `booth_sections` (ac_no, part_no, section_no, section_name, total_voters, pct_of_booth, male, female, avg_age, hindu, muslim, valid_households, top_castes_json)
   - `caste_lookup` (surname_hi, caste_hi, category)

2) `vdb` (`voters.db` — full voter rolls across all 40 Prayaganchal ACs):
   - `vdb.voters` (id, ac_no, ac_name, district, pc_name, part_no, serial_no, page_no, epic_id, name, relation_type, relative_name, house_no, house_key, house_size, age, gender, status, caste, social_category, caste_source ['direct_lookup'|'household_propagated'|'undetermined'], religion, section_no, section_name, tehsil, block, panchayat, town_village, pin_code, polling_station_name)
   - `vdb.voters_fts` (FTS5 index on name, relative_name — ALWAYS JOIN `vdb.voters v ON v.id = vdb.voters_fts.rowid` when searching voter names!)
"""


@dataclass
class AgentScratchpad:
    tables: list[dict[str, Any]] = field(default_factory=list)
    charts: list[dict[str, Any]] = field(default_factory=list)
    exports: list[dict[str, Any]] = field(default_factory=list)
    sources: list[dict[str, str]] = field(default_factory=list)
    filters: dict[str, Any] | None = None


_SCRATCHPAD: contextvars.ContextVar[AgentScratchpad | None] = contextvars.ContextVar("arjun_sql_pad", default=None)


def set_scratchpad(pad: AgentScratchpad) -> contextvars.Token:
    return _SCRATCHPAD.set(pad)


def reset_scratchpad(tok: contextvars.Token) -> None:
    _SCRATCHPAD.reset(tok)


def _pad() -> AgentScratchpad:
    p = _SCRATCHPAD.get()
    if p is None:
        raise RuntimeError("AgentScratchpad not initialized.")
    return p


@tool
def run_sql_query(sql: str, table_title: str = "Query Results", export_csv_filename: str = "") -> str:
    """
    Execute a READ-ONLY SQLite SELECT query across `electoral_core.db` (`main`) and `voters.db` (`vdb`).
    Always include a reasonable LIMIT (<= 200 for inspection, or up to 5000 if export_csv_filename is provided).
    - Use `main` tables (`booths`, `constituencies`, `form20_booths`, `form20_candidates`, `form20_elections`, `booth_sections`) for booth/election questions.
    - Use `vdb.voters` (always filtering by `ac_no` or indexed `epic_id` / `vdb.voters_fts`) for individual voters & families.
    """
    pad = _pad()
    cleaned = sql.strip().rstrip(";")
    if not re.match(r"^(?:select|with)\b", cleaned, flags=re.I):
        return json.dumps({"error": "Only SELECT / WITH read-only queries are permitted."})

    # Enforce safe upper row limit unless aggregate without limit
    max_rows = 5000 if export_csv_filename else 200
    try:
        with get_agent_unified_conn() as conn:
            cur = conn.execute(cleaned)
            cols = [d[0] for d in cur.description] if cur.description else []
            fetched = cur.fetchmany(max_rows)
            rows = rows_to_dicts(fetched)
    except Exception as exc:
        return json.dumps({"error": f"SQL error: {exc}. Verify column names against the schema and retry."})

    if not rows:
        return json.dumps({"row_count": 0, "rows": []})

    display_rows = rows[:100]
    pad.tables.append({"title": table_title, "columns": cols, "rows": display_rows})

    if export_csv_filename:
        import csv, io
        buf = io.StringIO()
        w = csv.DictWriter(buf, fieldnames=cols)
        w.writeheader()
        w.writerows(rows)
        safe_fn = re.sub(r"[^a-zA-Z0-9_.-]+", "_", export_csv_filename)
        if not safe_fn.endswith(".csv"):
            safe_fn += ".csv"
        pad.exports.append(
            {
                "label": f"Download {safe_fn} ({len(rows):,} rows)",
                "filename": safe_fn,
                "csv_text": buf.getvalue(),
                "row_count": len(rows),
            }
        )

    return json.dumps({"row_count": len(rows), "columns": cols, "rows": rows[:35]}, ensure_ascii=False, default=str)


@tool
def create_chart(
    title: str,
    chart_type: str,
    x_key: str,
    y_key: str,
    data_json: str,
    x_label: str = "",
    y_label: str = "",
    series_key: str = "",
) -> str:
    """
    Create a clean interactive chart specification rendered natively in the React dashboard.
    - chart_type: 'bar', 'horizontal_bar', 'line', or 'pie'.
    - data_json: JSON array of row dicts, e.g. '[{"booth": "Booth 12", "margin": 4}, ...]'.
    """
    pad = _pad()
    try:
        data = json.loads(data_json)
    except json.JSONDecodeError:
        try:
            data = ast.literal_eval(data_json)
        except Exception as exc:
            return json.dumps({"error": f"Invalid data_json: {exc}"})

    if not isinstance(data, list) or not data:
        return json.dumps({"error": "data_json must be a non-empty list of objects."})

    pad.charts.append(
        {
            "title": title,
            "chart_type": chart_type,
            "x_key": x_key,
            "y_key": y_key,
            "x_label": x_label or x_key,
            "y_label": y_label or y_key,
            "series_key": series_key,
            "data": data,
        }
    )
    return json.dumps({"chart_created": title})


@tool
def apply_dashboard_view(
    district: str = "",
    ac_no: int = 0,
    target_view: str = "booths",
) -> str:
    """
    Stage a clean filter & navigation shortcut for the user to jump straight to that constituency or booth view.
    - target_view: 'overview' | 'booths' | 'elections' | 'demographics' | 'families' | 'voters'
    """
    pad = _pad()
    pad.filters = {
        "district": district.strip() or None,
        "ac_no": int(ac_no) if ac_no > 0 else None,
        "target_view": target_view.strip() or "booths",
    }
    return json.dumps({"filters_staged": pad.filters})
