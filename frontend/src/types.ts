export type ViewKey =
  | "overview"
  | "booths"
  | "elections"
  | "demographics"
  | "families"
  | "voters"
  | "arjun";

export interface GlobalFilters {
  district?: string;
  pc_name?: string;
  ac_no?: number;
  ac_name?: string;
  tehsil?: string;
  urban_rural?: string;
  block?: string;
  ward?: string;
  part_no?: number;
}

export interface FilterOptions {
  districts: string[];
  pcs: string[];
  acs: { ac_no: number; ac_name: string; district: string; pc_name: string }[];
  tehsils: string[];
  blocks: string[];
  wards: string[];
  panchayats: string[];
  booths: { part_no: number; polling_station_name: string }[];
}

export interface AgentTable {
  title: string;
  columns: string[];
  rows: Record<string, unknown>[];
}

export interface AgentChartSpec {
  title: string;
  chart_type: "bar" | "horizontal_bar" | "line" | "pie";
  x_key: string;
  y_key: string;
  x_label: string;
  y_label: string;
  series_key?: string;
  data: Record<string, unknown>[];
}

export interface AgentExport {
  label: string;
  filename: string;
  csv_text: string;
  row_count: number;
}

export interface AgentSource {
  title: string;
  url: string;
}

export interface AgentResult {
  thread_id: string;
  answer: string;
  tables: AgentTable[];
  charts: AgentChartSpec[];
  exports: AgentExport[];
  sources: AgentSource[];
  filters?: { district?: string | null; ac_no?: number | null; target_view?: ViewKey } | null;
}
