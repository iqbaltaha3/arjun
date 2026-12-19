import { useEffect, useState } from "react";
import { Search, MapPin } from "lucide-react";
import { apiGet, toQueryParams } from "../api/client";
import { Card, KpiCard, MobileSheet, SimpleTable } from "../components/UiParts";
import type { GlobalFilters } from "../types";

interface BoothRow {
  ac_no: number;
  ac_name: string;
  district: string;
  part_no: number;
  polling_station_name: string;
  polling_station_address: string;
  tehsil: string;
  block: string;
  urban_rural: string;
  total_voters: number;
  females_per_1000m: number;
  youth_18_25_pct: number;
  hindu_pct: number;
  muslim_pct: number;
  obc_pct: number;
  sc_pct: number;
  general_pct: number;
  caste_coverage_pct: number;
  dominant_caste: string;
  top_3_castes: string;
  unique_households: number;
  avg_household_size: number;
  [key: string]: unknown;
}

interface BoothDetailResponse {
  booth: BoothRow;
  sections: {
    section_no: string;
    section_name: string;
    total_voters: number;
    pct_of_booth: number;
    male: number;
    female: number;
    avg_age: number;
    hindu: number;
    muslim: number;
    valid_households: number;
    top_castes: { caste: string; count: number }[];
  }[];
  form20_history: {
    year: number;
    election_type: string;
    turnout_pct: number;
    winner_candidate: string;
    winner_party: string;
    winner_votes: number;
    winner_pct: number;
    runner_up_party: string;
    margin_votes: number;
  }[];
}

const SORT_OPTIONS = [
  { value: "total_voters", label: "Largest Booths (Voters)" },
  { value: "youth_18_25_pct", label: "Highest Youth Share (%)" },
  { value: "muslim_pct", label: "Highest Muslim Share (%)" },
  { value: "obc_pct", label: "Highest OBC Share (%)" },
  { value: "sc_pct", label: "Highest SC Share (%)" },
  { value: "general_pct", label: "Highest General Share (%)" },
  { value: "female_ratio_pct", label: "Highest Women Share (%)" },
  { value: "avg_household_size", label: "Largest Family Size" },
  { value: "part_no", label: "Booth Number (Ascending)" },
];

export function BoothExplorerPage({ filters }: { filters: GlobalFilters }) {
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("total_voters");
  const [order, setOrder] = useState<"desc" | "asc">("desc");
  const [booths, setBooths] = useState<BoothRow[]>([]);
  const [totalMatching, setTotalMatching] = useState(0);
  const [selected, setSelected] = useState<{ ac_no: number; part_no: number } | null>(null);
  const [detail, setDetail] = useState<BoothDetailResponse | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const actualOrder = sortBy === "part_no" ? "asc" : order;
    const qs = toQueryParams(filters, { search: search.trim(), sort_by: sortBy, order: actualOrder, limit: 150 });
    apiGet<{ total_matching: number; booths: BoothRow[] }>(`/api/booths${qs}`)
      .then((res) => {
        if (!active) return;
        setTotalMatching(res.total_matching);
        setBooths(res.booths);
        if (filters.ac_no !== undefined && filters.part_no !== undefined) {
          setSelected({ ac_no: filters.ac_no, part_no: filters.part_no });
        } else if (res.booths.length > 0 && !selected) {
          setSelected({ ac_no: res.booths[0].ac_no, part_no: res.booths[0].part_no });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters, search, sortBy, order]);

  useEffect(() => {
    if (filters.ac_no !== undefined && filters.part_no !== undefined) {
      setSelected({ ac_no: filters.ac_no, part_no: filters.part_no });
    }
  }, [filters.ac_no, filters.part_no]);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    apiGet<BoothDetailResponse>(`/api/booths/${selected.ac_no}/${selected.part_no}`)
      .then((res) => {
        if (active) setDetail(res);
      })
      .catch(() => {
        if (active) setDetail(null);
      });
    return () => {
      active = false;
    };
  }, [selected]);

  const reportCardBody = detail ? (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-[#5C4E45]">
        <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF4E8] px-3 py-1">
          <MapPin className="h-3.5 w-3.5 text-[#821912]" />
          {String(detail.booth.polling_station_address || detail.booth.town_village || detail.booth.district || "")}
        </span>
        {detail.booth.urban_rural && (
          <span className="rounded-full bg-[#FDF2DF] px-3 py-1 font-semibold text-[#821912]">{detail.booth.urban_rural}</span>
        )}
        {detail.booth.block && <span className="rounded-full bg-[#FAF4E8] px-3 py-1">Block: {detail.booth.block}</span>}
        {detail.booth.top_3_castes && (
          <span className="rounded-full bg-[#FEF3C7] px-3 py-1 font-semibold text-[#92400E]">
            Top Castes: {detail.booth.top_3_castes}
          </span>
        )}
      </div>

      <div className="mb-5 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <KpiCard
          label="Total Voters"
          value={Number(detail.booth.total_voters || 0).toLocaleString("en-IN")}
          sub={`${Number(detail.booth.male_voters || 0).toLocaleString("en-IN")} M · ${Number(detail.booth.female_voters || 0).toLocaleString("en-IN")} F`}
        />
        <KpiCard
          label="Households"
          value={Number(detail.booth.unique_households || 0).toLocaleString("en-IN")}
          sub={`Avg ${detail.booth.avg_household_size} voters / home`}
        />
        <KpiCard
          label="Avg Age & Youth"
          value={`${detail.booth.avg_age} yrs`}
          sub={`${detail.booth.youth_18_25_pct}% age 18–25`}
        />
        <KpiCard
          label="Caste Coverage"
          value={`${detail.booth.caste_coverage_pct}%`}
          sub={`Top: ${detail.booth.dominant_caste || "N/A"}`}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div>
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#6E5C4F]">
            Mohallas / Sections ({detail.sections.length})
          </h4>
          <SimpleTable
            maxHeight={280}
            rows={detail.sections.map((s) => ({
              ...s,
              top_castes_str: (s.top_castes || []).map((c) => `${c.caste} (${c.count})`).join(", "),
            }))}
            mobileCard={(s) => (
              <div className="space-y-1 text-xs">
                <div className="flex items-center justify-between font-bold text-[#1F1815]">
                  <span>Sec {String(s.section_no)} · {String(s.section_name)}</span>
                  <span className="text-[#821912]">{String(s.total_voters)} ({String(s.pct_of_booth)}%)</span>
                </div>
                {Boolean(s.top_castes_str) && <div className="text-[#6E5C4F]">{String(s.top_castes_str)}</div>}
              </div>
            )}
            columns={[
              { key: "section_no", label: "Sec" },
              { key: "section_name", label: "Locality / Mohalla" },
              { key: "total_voters", label: "Voters", align: "right" },
              { key: "pct_of_booth", label: "Share %", align: "right", format: (v) => `${v}%` },
              { key: "top_castes_str", label: "Top Castes" },
            ]}
          />
        </div>

        <div>
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#6E5C4F]">
            Past Form 20 Results ({detail.form20_history.length} elections)
          </h4>
          {detail.form20_history.length === 0 ? (
            <div className="rounded-xl border border-[#E8DBC2] bg-[#FAF4E8] p-6 text-center text-sm text-[#6E5C4F]">
              No Form 20 booth records mapped for this part number.
            </div>
          ) : (
            <SimpleTable
              maxHeight={280}
              rows={detail.form20_history}
              mobileCard={(h) => (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-bold text-[#1F1815]">{String(h.year)} ({String(h.election_type)}) · {String(h.winner_party)}</div>
                    <div className="text-[#6E5C4F]">Turnout {String(h.turnout_pct)}% · 2nd: {String(h.runner_up_party)}</div>
                  </div>
                  <div className="text-right font-bold text-[#821912]">
                    {String(h.winner_pct)}%<div className="text-[11px] font-normal text-[#6E5C4F]">+{String(h.margin_votes)}</div>
                  </div>
                </div>
              )}
              columns={[
                { key: "year", label: "Year" },
                { key: "election_type", label: "Type" },
                { key: "turnout_pct", label: "Turnout %", align: "right", format: (v) => `${v}%` },
                { key: "winner_party", label: "Winner" },
                { key: "winner_pct", label: "Win %", align: "right", format: (v) => `${v}%` },
                { key: "runner_up_party", label: "Runner-up" },
                { key: "margin_votes", label: "Margin", align: "right" },
              ]}
            />
          )}
        </div>
      </div>
    </>
  ) : null;

  return (
    <div className="space-y-4 sm:space-y-5">
      <Card
        title="Priority Booth Finder"
        subtitle={`Showing top ${booths.length} of ${totalMatching.toLocaleString("en-IN")} booths. Tap any booth for full Report Card.`}
      >
        <div className="mb-4 grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
          <div className="relative col-span-2 sm:min-w-[240px] sm:flex-1">
            <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#7A6657] sm:top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by polling station, village, or booth no..."
              className="w-full rounded-xl border border-[#E2D3B8] py-2.5 pr-3 pl-9 text-base focus:border-[#821912] focus:outline-none sm:rounded-lg sm:py-2 sm:text-sm"
            />
          </div>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="rounded-xl border border-[#E2D3B8] bg-white px-3 py-2.5 text-base text-[#1F1815] sm:rounded-lg sm:py-2 sm:text-sm"
          >
            {SORT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <select
            value={order}
            onChange={(e) => setOrder(e.target.value as "desc" | "asc")}
            className="rounded-xl border border-[#E2D3B8] bg-white px-3 py-2.5 text-base text-[#1F1815] sm:rounded-lg sm:py-2 sm:text-sm"
          >
            <option value="desc">Highest First</option>
            <option value="asc">Lowest First</option>
          </select>
        </div>

        {loading && booths.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#6E5C4F]">Searching booths...</div>
        ) : (
          <SimpleTable
            rows={booths}
            maxHeight={340}
            onRowClick={(r) => {
              setSelected({ ac_no: Number(r.ac_no), part_no: Number(r.part_no) });
              if (window.innerWidth < 1024) setMobileDetailOpen(true);
            }}
            mobileCard={(r) => (
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#821912]">
                      AC {String(r.ac_no)} · {String(r.ac_name)} · Booth #{String(r.part_no)}
                    </div>
                    <div className="line-clamp-2 text-sm font-bold text-[#1F1815]">{String(r.polling_station_name)}</div>
                  </div>
                  <span className="shrink-0 rounded-lg bg-[#FDF2DF] px-2 py-0.5 text-xs font-bold text-[#821912]">
                    {Number(r.total_voters || 0).toLocaleString("en-IN")}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px] text-[#5C4E45]">
                  <span className="rounded bg-[#FAF4E8] px-2 py-0.5 font-semibold">Top: {String(r.dominant_caste || "N/A")}</span>
                  <span className="rounded bg-[#FAF4E8] px-2 py-0.5">OBC {String(r.obc_pct ?? 0)}%</span>
                  <span className="rounded bg-[#FAF4E8] px-2 py-0.5">Muslim {String(r.muslim_pct ?? 0)}%</span>
                  <span className="rounded bg-[#FAF4E8] px-2 py-0.5">SC {String(r.sc_pct ?? 0)}%</span>
                </div>
              </div>
            )}
            columns={[
              { key: "ac_no", label: "AC", format: (v, r) => `${v} · ${r.ac_name}` },
              { key: "part_no", label: "Booth #", align: "right" },
              { key: "polling_station_name", label: "Polling Station" },
              { key: "total_voters", label: "Voters", align: "right", format: (v) => Number(v || 0).toLocaleString("en-IN") },
              { key: "youth_18_25_pct", label: "Youth %", align: "right", format: (v) => `${v ?? 0}%` },
              { key: "hindu_pct", label: "Hindu %", align: "right", format: (v) => `${v ?? 0}%` },
              { key: "muslim_pct", label: "Muslim %", align: "right", format: (v) => `${v ?? 0}%` },
              { key: "obc_pct", label: "OBC %", align: "right", format: (v) => `${v ?? 0}%` },
              { key: "sc_pct", label: "SC %", align: "right", format: (v) => `${v ?? 0}%` },
              { key: "dominant_caste", label: "Top Caste" },
            ]}
          />
        )}
      </Card>

      {detail && (
        <div className="hidden lg:block">
          <Card
            title={`Booth Report Card — AC ${detail.booth.ac_no} (${detail.booth.ac_name}) · Booth #${detail.booth.part_no}`}
            subtitle={detail.booth.polling_station_name}
          >
            {reportCardBody}
          </Card>
        </div>
      )}

      {detail && (
        <MobileSheet
          open={mobileDetailOpen}
          onClose={() => setMobileDetailOpen(false)}
          title={`AC ${detail.booth.ac_no} · Booth #${detail.booth.part_no}`}
          subtitle={detail.booth.polling_station_name}
        >
          {reportCardBody}
        </MobileSheet>
      )}
    </div>
  );
}
