import type { AgentResult, GlobalFilters } from "../types";

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || "";

export function toQueryParams(filters: GlobalFilters, extra?: Record<string, string | number | undefined>): string {
  const qs = new URLSearchParams();
  if (filters.district) qs.set("district", filters.district);
  if (filters.pc_name) qs.set("pc_name", filters.pc_name);
  if (filters.ac_nos && filters.ac_nos.length > 0) qs.set("ac_nos", filters.ac_nos.join(","));
  else if (filters.ac_no !== undefined) qs.set("ac_no", String(filters.ac_no));
  if (filters.tehsil) qs.set("tehsil", filters.tehsil);
  if (filters.urban_rural) qs.set("urban_rural", filters.urban_rural);
  if (filters.block) qs.set("block", filters.block);
  if (filters.ward) qs.set("ward", filters.ward);
  if (filters.part_no !== undefined) qs.set("part_no", String(filters.part_no));
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v !== undefined && v !== "") qs.set(k, String(v));
    }
  }
  const str = qs.toString();
  return str ? `?${str}` : "";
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
