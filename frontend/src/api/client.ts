import type { AgentResult, GlobalFilters } from "../types";

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || "";

const PASS_THROUGH_EXTRA_KEYS = new Set([
  "group_by", "sort_by", "order", "limit", "year", "compare_year", "swing_party",
  "election_type", "level", "overlay_metric", "booth_sort", "booth_order",
  "winner_party", "q", "field", "panna_sorted", "composition", "min_size", "max_size", "search",
]);

export function toQueryParams(
  filters: GlobalFilters,
  extra?: Record<string, string | number | boolean | undefined>,
  options?: { boothOnly?: boolean },
): string {
  const qs = new URLSearchParams();
  const setList = (key: string, vals?: (string | number)[]) => {
    if (vals && vals.length > 0) qs.set(key, vals.join(","));
  };

  if (filters.districts?.length) setList("districts", filters.districts);
  else if (filters.district) qs.set("district", filters.district);

  if (filters.pcs?.length) setList("pcs", filters.pcs);
  else if (filters.pc_name) qs.set("pc_name", filters.pc_name);

  if (filters.ac_nos?.length) setList("ac_nos", filters.ac_nos);
  else if (filters.ac_no !== undefined) qs.set("ac_no", String(filters.ac_no));

  if (filters.tehsils?.length) setList("tehsils", filters.tehsils);
  else if (filters.tehsil) qs.set("tehsil", filters.tehsil);

  if (filters.urban_rural) qs.set("urban_rural", filters.urban_rural);

  if (filters.blocks?.length) setList("blocks", filters.blocks);
  else if (filters.block) qs.set("block", filters.block);

  if (filters.wards?.length) setList("wards", filters.wards);
  else if (filters.ward) qs.set("ward", filters.ward);

  if (filters.panchayats?.length) setList("panchayats", filters.panchayats);
  else if (filters.panchayat) qs.set("panchayat", filters.panchayat);

  setList("pin_codes", filters.pin_codes);

  if (filters.part_nos?.length) setList("part_nos", filters.part_nos);
  else if (filters.part_no !== undefined) qs.set("part_no", String(filters.part_no));

  setList("dominant_castes", filters.dominant_castes);
  if (filters.election_year !== undefined) qs.set("election_year", String(filters.election_year));
  if (filters.election_type) qs.set("election_type", filters.election_type);
  setList("winner_parties", filters.winner_parties);
  if (filters.min_margin !== undefined) qs.set("min_margin", String(filters.min_margin));
  if (filters.max_margin !== undefined) qs.set("max_margin", String(filters.max_margin));
  if (filters.min_turnout !== undefined) qs.set("min_turnout", String(filters.min_turnout));
  if (filters.close_only) qs.set("close_only", "true");
  if (filters.min_obc !== undefined && filters.min_obc > 0) qs.set("min_obc", String(filters.min_obc));
  if (filters.min_muslim !== undefined && filters.min_muslim > 0) qs.set("min_muslim", String(filters.min_muslim));
  if (filters.min_sc !== undefined && filters.min_sc > 0) qs.set("min_sc", String(filters.min_sc));
  if (filters.min_youth !== undefined && filters.min_youth > 0) qs.set("min_youth", String(filters.min_youth));

  if (!options?.boothOnly) {
    setList("religions", filters.religions);
    setList("social_categories", filters.social_categories);
    setList("castes", filters.castes);
    setList("caste_sources", filters.caste_sources);
    setList("genders", filters.genders);
    setList("section_names", filters.section_names);
    if (filters.min_age !== undefined && filters.min_age > 18) qs.set("min_age", String(filters.min_age));
    if (filters.max_age !== undefined && filters.max_age < 110) qs.set("max_age", String(filters.max_age));
    if (filters.min_house_size !== undefined && filters.min_house_size > 0) qs.set("min_house_size", String(filters.min_house_size));
    if (filters.max_house_size !== undefined && filters.max_house_size < 999) qs.set("max_house_size", String(filters.max_house_size));
  }

  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v !== undefined && v !== "" && (PASS_THROUGH_EXTRA_KEYS.has(k) || !qs.has(k))) {
        qs.set(k, String(v));
      }
    }
  }
  const str = qs.toString();
  return str ? `?${str}` : "";
}

export function countActiveFilters(f: GlobalFilters): number {
  let n = 0;
  if (f.districts?.length || f.district) n++;
  if (f.pcs?.length || f.pc_name) n++;
  if (f.ac_nos?.length || f.ac_no !== undefined) n++;
  if (f.tehsils?.length || f.tehsil) n++;
  if (f.urban_rural) n++;
  if (f.blocks?.length || f.block) n++;
  if (f.wards?.length || f.ward) n++;
  if (f.panchayats?.length || f.panchayat) n++;
  if (f.pin_codes?.length) n++;
  if (f.part_nos?.length || f.part_no !== undefined) n++;
  if (f.section_names?.length) n++;
  if (f.dominant_castes?.length) n++;
  if (f.winner_parties?.length) n++;
  if (f.min_margin !== undefined || f.max_margin !== undefined || f.close_only) n++;
  if (f.min_turnout !== undefined) n++;
  if ((f.min_obc ?? 0) > 0 || (f.min_muslim ?? 0) > 0 || (f.min_sc ?? 0) > 0 || (f.min_youth ?? 0) > 0) n++;
  if (f.religions?.length) n++;
  if (f.social_categories?.length) n++;
  if (f.castes?.length) n++;
  if (f.caste_sources?.length) n++;
  if (f.genders?.length) n++;
  if ((f.min_age !== undefined && f.min_age > 18) || (f.max_age !== undefined && f.max_age < 110)) n++;
  if ((f.min_house_size !== undefined && f.min_house_size > 0) || (f.max_house_size !== undefined && f.max_house_size < 999)) n++;
  return n;
}

export function summarizeFilters(f: GlobalFilters): string {
  const parts: string[] = [];
  if (f.districts?.length) parts.push(`District: ${f.districts.join(", ")}`);
  else if (f.district) parts.push(`District: ${f.district}`);
  if (f.pcs?.length) parts.push(`PC: ${f.pcs.join(", ")}`);
  else if (f.pc_name) parts.push(`PC: ${f.pc_name}`);
  if (f.ac_no !== undefined && (!f.ac_nos || f.ac_nos.length <= 1)) {
    parts.push(f.ac_name ? `AC ${f.ac_no} (${f.ac_name})` : `AC ${f.ac_no}`);
  } else if (f.ac_nos?.length) {
    parts.push(`${f.ac_nos.length} ACs [${f.ac_nos.join(", ")}]`);
  }
  if (f.tehsils?.length) parts.push(`Tehsil: ${f.tehsils.join(", ")}`);
  else if (f.tehsil) parts.push(`Tehsil: ${f.tehsil}`);
  if (f.blocks?.length) parts.push(`Block: ${f.blocks.join(", ")}`);
  else if (f.block) parts.push(`Block: ${f.block}`);
  if (f.urban_rural) parts.push(f.urban_rural);
  if (f.pin_codes?.length) parts.push(`PIN: ${f.pin_codes.join(", ")}`);
  if (f.part_nos?.length) parts.push(`Booths: ${f.part_nos.join(", ")}`);
  else if (f.part_no !== undefined) parts.push(`Booth #${f.part_no}`);
  if (f.winner_parties?.length) parts.push(`Winner: ${f.winner_parties.join(", ")}`);
  if (f.close_only) parts.push("Margin <= 5%");
  else if (f.max_margin !== undefined) parts.push(`Margin <= ${f.max_margin}%`);
  if ((f.min_obc ?? 0) > 0) parts.push(`OBC >= ${f.min_obc}%`);
  if ((f.min_muslim ?? 0) > 0) parts.push(`Muslim >= ${f.min_muslim}%`);
  if ((f.min_youth ?? 0) > 0) parts.push(`Youth >= ${f.min_youth}%`);
  if (f.religions?.length) parts.push(`Religion: ${f.religions.join(", ")}`);
  if (f.social_categories?.length) parts.push(`Category: ${f.social_categories.join(", ")}`);
  if (f.castes?.length) parts.push(`Caste: ${f.castes.join(", ")}`);
  if (f.genders?.length) parts.push(`Gender: ${f.genders.join(", ")}`);
  if ((f.min_age && f.min_age > 18) || (f.max_age && f.max_age < 110)) {
    parts.push(`Age ${f.min_age ?? 18}-${f.max_age ?? 110}`);
  }
  return parts.length ? parts.join(" | ") : "All 40 Prayaganchal Constituencies";
}

export async function apiGet<T>(path: string): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`);
  if (!res.ok) {
    const body = await res.text();
    throw new Error(body || `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export async function streamArjunQuery(
  payload: { query: string; thread_id?: string; scope_context: string; model_mode: "fast" | "deep" },
  onStatus: (msg: string) => void,
): Promise<AgentResult> {
  const res = await fetch(`${API_BASE}/api/agent/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok || !res.body) {
    throw new Error(`Agent request failed (${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalResult: AgentResult | null = null;
  let streamError: string | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() || "";

    for (const chunk of chunks) {
      let evType = "message";
      let dataStr = "";
      for (const line of chunk.split("\n")) {
        if (line.startsWith("event:")) evType = line.slice(6).trim();
        else if (line.startsWith("data:")) dataStr += line.slice(5).trim();
      }
      if (!dataStr) continue;
      const parsed = JSON.parse(dataStr);
      if (evType === "status" && parsed.message) onStatus(parsed.message);
      else if (evType === "result") finalResult = parsed as AgentResult;
      else if (evType === "error") streamError = parsed.message || "Agent error";
    }
  }

  if (streamError) throw new Error(streamError);
  if (!finalResult) throw new Error("No response received from Arjun.");
  return finalResult;
}
