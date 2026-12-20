export type ViewKey =
  | "map"
  | "overview"
  | "booths"
  | "elections"
  | "demographics"
  | "families"
  | "voters"
  | "arjun";

export interface GlobalFilters {
  // Multi-select & cascading geography
  district?: string;
  districts?: string[];
  pc_name?: string;
  pcs?: string[];
  ac_no?: number;
  ac_nos?: number[];
  ac_name?: string;
  tehsil?: string;
  tehsils?: string[];
  urban_rural?: string;
  block?: string;
  blocks?: string[];
  ward?: string;
  wards?: string[];
  panchayat?: string;
  panchayats?: string[];
  pin_codes?: string[];
  part_no?: number;
  part_nos?: number[];
  section_names?: string[];

  // Booth & Form 20 election filters
  dominant_castes?: string[];
  election_year?: number;
  election_type?: "VS" | "LS";
  winner_parties?: string[];
  min_margin?: number;
  max_margin?: number;
  min_turnout?: number;
  close_only?: boolean;
  min_obc?: number;
  min_muslim?: number;
  min_sc?: number;
  min_youth?: number;

  // Voter & Household demographic filters
  religions?: string[];
  social_categories?: string[];
  castes?: string[];
  caste_sources?: string[];
  genders?: string[];
  min_age?: number;
  max_age?: number;
  min_house_size?: number;
  max_house_size?: number;
}

export interface FacetItem {
  value: string;
  booths?: number;
  voters?: number;
  social_category?: string;
}

export interface DynamicFacets {
  districts: FacetItem[];
  pcs: FacetItem[];
  acs: { ac_no: number; ac_name: string; district: string; pc_name: string; booths: number; voters: number }[];
  tehsils: FacetItem[];
  blocks: FacetItem[];
  panchayats: FacetItem[];
  wards: FacetItem[];
  pin_codes: FacetItem[];
  dominant_castes: FacetItem[];
  parties: FacetItem[];
  years: { year: number; election_type: string }[];
  sections: FacetItem[];
  booths: { ac_no: number; part_no: number; polling_station_name: string; total_voters: number }[];
  summary: {
    matching_booths: number;
    matching_voters: number;
    min_obc: number | null;
    max_obc: number | null;
    min_muslim: number | null;
    max_muslim: number | null;
    min_youth: number | null;
    max_youth: number | null;
  };
}

export interface PrayaganchalSeat {
  ac_no: number;
  ac_name: string;
  ac_reservation: string;
  pc_no: number;
  pc_name: string;
  district: string;
  booths_count: number;
  total_voters: number;
  hindu_pct: number;
  muslim_pct: number;
  obc_pct: number;
  sc_pct: number;
  general_pct: number;
  youth_pct: number;
  females_per_1000m: number;
  caste_coverage_pct: number;
  dominant_caste: string;
  winner_2022_party: string;
  winner_2022_name: string;
  margin_2022_pct: number;
  margin_2022_votes: number;
  turnout_2022_pct: number;
  winner_2017_party: string;
  winner_2012_party: string;
  winner_2019_ls_party: string;
  sp_swing_17_22: number | null;
  bjp_swing_17_22: number | null;
}

export interface PrayaganchalMapResponse {
  total_seats: number;
  seats: PrayaganchalSeat[];
  filters: {
    districts: string[];
    pcs: string[];
    parties_2022: string[];
    dominant_castes: string[];
  };
}

export interface FilterOptions {
  districts: string[];
  pcs: string[];
  acs: { ac_no: number; ac_name: string; district: string; pc_name: string }[];
  tehsils: string[];
  blocks: string[];
  wards: string[];
  panchayats: string[];
  pin_codes?: string[];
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
  filters?: { district?: string | null; ac_no?: number | null; target_view?: ViewKey };
  steps_count: number;
  model_used: string;
}
