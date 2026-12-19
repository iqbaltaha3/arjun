import { useEffect, useMemo, useState } from "react";
import type { EChartsOption } from "echarts";
import { apiGet, toQueryParams } from "../api/client";
import { EChartBox, useIsCompactViewport } from "../components/EChartCard";
import { Card, KpiCard, SimpleTable, TakeawayBar } from "../components/UiParts";
import type { FilterOptions, GlobalFilters } from "../types";

interface ScorecardRow {
  ac_no: number;
  ac_name: string;
  district: string;
  pc_name: string;
  year: number;
  election_type: string;
  booths_extracted: number;
  total_turnout: number;
  turnout_pct: number;
  winner_name: string;
  winner_party: string;
  winner_votes: number;
  winner_pct: number;
  runner_up_name: string;
  runner_up_party: string;
  margin_votes: number;
  margin_pct: number;
  [key: string]: unknown;
}

interface ElectionDetailResponse {
  ac_no: number;
  selected_year: number;
  selected_election: {
    ac_name: string;
    year: number;
    election_type: string;
    winner_name: string;
    winner_party: string;
    winner_votes: number;
    winner_pct: number;
    runner_up_name: string;
    runner_up_party: string;
    margin_votes: number;
    margin_pct: number;
    turnout_pct: number;
    total_turnout: number;
    booths_extracted: number;
    arithmetic_pass_pct: number;
    standings: { rank: number; candidate_name: string; party: string; evm_votes: number; postal_votes: number; total_votes: number; vote_share_pct: number }[];
  };
  close_booths_count: number;
  available_elections: { year: number; election_type: string }[];
  trend: { year: number; election_type: string; label: string; party: string; vote_share_pct: number; total_votes: number }[];
  parties_present: string[];
  booth_results: Record<string, unknown>[];
  overlay: { metric: string; rows: { tier: string; tier_num: number; party: string; avg_vote_share_pct: number; booths_count: number }[] };
}

interface SwingResponse {
  party: string;
  year_from: number;
  year_to: number;
  matched_booths: number;
  avg_swing_pct: number;
  top_gains: Record<string, unknown>[];
  top_drops: Record<string, unknown>[];
}

const OVERLAY_METRICS = [
  { value: "obc_pct", label: "OBC Voter Share" },
  { value: "muslim_pct", label: "Muslim Voter Share" },
  { value: "sc_pct", label: "SC Voter Share" },
  { value: "general_pct", label: "General Voter Share" },
  { value: "youth_18_25_pct", label: "Youth (18–25) Share" },
];

export function ElectionHistoryPage({
  filters,
  acOptions,
  onSelectAc,
}: {
  filters: GlobalFilters;
  acOptions: FilterOptions["acs"];
  onSelectAc: (acNo: number, acName?: string) => void;
}) {
  const [elecType, setElecType] = useState<"VS" | "LS">("VS");
  const [scorecard, setScorecard] = useState<ScorecardRow[]>([]);
  const [selectedAc, setSelectedAc] = useState<number>(filters.ac_no || 256);
  const [year, setYear] = useState<number | undefined>(undefined);
  const [overlayMetric, setOverlayMetric] = useState("obc_pct");
  const [boothSort, setBoothSort] = useState("margin_votes");
  const [boothOrder, setBoothOrder] = useState<"asc" | "desc">("asc");
  const [winnerFilter, setWinnerFilter] = useState("");
  const [detail, setDetail] = useState<ElectionDetailResponse | null>(null);
  const [swingParty, setSwingParty] = useState("SP");
  const [swing, setSwing] = useState<SwingResponse | null>(null);
  const compact = useIsCompactViewport(640);

  useEffect(() => {
    if (filters.ac_no !== undefined) {
      setSelectedAc(filters.ac_no);
      setYear(undefined);
    } else if (acOptions.length > 0 && !acOptions.some((a) => a.ac_no === selectedAc)) {
      setSelectedAc(acOptions[0].ac_no);
      setYear(undefined);
    }
  }, [filters.ac_no, acOptions, selectedAc]);

  useEffect(() => {
    const qs = toQueryParams(
      { district: filters.district, pc_name: filters.pc_name, ac_no: filters.ac_no, ac_nos: filters.ac_nos },
      { election_type: elecType },
    );
    apiGet<{ constituencies: ScorecardRow[] }>(`/api/elections/scorecard${qs}`)
      .then((res) => setScorecard(res.constituencies))
      .catch(() => setScorecard([]));
  }, [filters.district, filters.pc_name, filters.ac_no, filters.ac_nos, elecType]);

  useEffect(() => {
    if (!selectedAc) return;
    const qs = toQueryParams(
      {},
      {
        year,
        booth_sort: boothSort,
        booth_order: boothOrder,
        winner_party: winnerFilter || undefined,
        overlay_metric: overlayMetric,
      },
    );
    apiGet<ElectionDetailResponse>(`/api/elections/${selectedAc}${qs}`)
      .then(setDetail)
      .catch(() => setDetail(null));
  }, [selectedAc, year, boothSort, boothOrder, winnerFilter, overlayMetric]);

  useEffect(() => {
    if (!selectedAc) return;
    apiGet<SwingResponse>(`/api/elections/${selectedAc}/swing?party=${encodeURIComponent(swingParty)}&year_from=2017&year_to=2022&limit=15`)
      .then(setSwing)
      .catch(() => setSwing(null));
  }, [selectedAc, swingParty]);

  const trendOption: EChartsOption = useMemo(() => {
    if (!detail) return {};
    const labels = Array.from(new Set(detail.trend.map((t) => t.label)));
    const parties = Array.from(new Set(detail.trend.map((t) => t.party)));
    return {
      tooltip: { trigger: "axis" },
      legend: { bottom: 0, textStyle: { color: "#5C4E45", fontSize: compact ? 10.5 : 12 } },
      grid: { left: 8, right: 14, top: 18, bottom: 44, containLabel: true },
      xAxis: { type: "category", data: labels, axisLabel: { color: "#5C4E45", fontSize: compact ? 10 : 11 } },
      yAxis: { type: "value", axisLabel: { color: "#6E5C4F", fontSize: compact ? 10 : 11, formatter: "{value}%" }, splitLine: { lineStyle: { color: "#F4ECDC" } } },
      series: parties.map((p) => ({
        name: p,
        type: "line",
        smooth: true,
        symbolSize: 8,
        data: labels.map((lb) => detail.trend.find((t) => t.label === lb && t.party === p)?.vote_share_pct ?? null),
      })),
    };
  }, [detail, compact]);

  const overlayOption: EChartsOption = useMemo(() => {
    if (!detail) return {};
    const tiers = ["Low Share Booths", "Medium Share Booths", "High Share Booths"];
    const shortTiers = compact ? ["Low", "Medium", "High"] : tiers;
    const parties = Array.from(new Set(detail.overlay.rows.map((r) => r.party)));
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: { bottom: 0, textStyle: { color: "#5C4E45", fontSize: compact ? 10.5 : 12 } },
      grid: { left: 8, right: 12, top: 18, bottom: 44, containLabel: true },
      xAxis: { type: "category", data: shortTiers, axisLabel: { color: "#2D201B", fontSize: compact ? 11 : 12 } },
      yAxis: { type: "value", axisLabel: { color: "#6E5C4F", fontSize: compact ? 10 : 11, formatter: "{value}%" }, splitLine: { lineStyle: { color: "#F4ECDC" } } },
      series: parties.map((p) => ({
        name: p,
        type: "bar",
        data: tiers.map((t) => detail.overlay.rows.find((r) => r.tier === t && r.party === p)?.avg_vote_share_pct ?? 0),
        label: { show: !compact, position: "top", formatter: "{c}%", fontSize: 10.5, color: "#1F1815" },
      })),
    };
  }, [detail, compact]);

  const se = detail?.selected_election;
  const selectCls =
    "rounded-xl border border-[#E2D3B8] bg-white px-3 py-2 text-base font-medium text-[#1F1815] focus:border-[#821912] focus:outline-none sm:rounded-lg sm:px-2.5 sm:py-1.5 sm:text-xs";

  return (
    <div className="space-y-4 sm:space-y-5">
      <Card
        title="Multi-Constituency Form 20 Scorecard"
        subtitle="Latest verified Form 20 results sorted by closest winning margin (tap any seat to inspect)"
        rightSlot={
          <div className="flex w-full rounded-xl border border-[#E2D3B8] bg-[#FAF4E8] p-0.5 sm:w-auto sm:rounded-lg">
            {(["VS", "LS"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setElecType(t)}
                className={`min-h-[34px] flex-1 rounded-lg px-3 py-1 text-xs font-semibold sm:flex-none sm:rounded-md ${
                  elecType === t ? "bg-[#821912] text-white" : "text-[#5C4E45] hover:bg-white/70"
                }`}
              >
                {t === "VS" ? "Vidhan Sabha (VS)" : "Lok Sabha (LS)"}
              </button>
            ))}
          </div>
        }
      >
        <SimpleTable
          rows={scorecard}
          maxHeight={280}
          onRowClick={(r) => {
            setSelectedAc(Number(r.ac_no));
            setYear(undefined);
            onSelectAc(Number(r.ac_no), String(r.ac_name));
          }}
          mobileCard={(r) => (
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#1F1815]">
                    {String(r.ac_no)} · {String(r.ac_name)}
                  </div>
                  <div className="text-xs text-[#6E5C4F]">
                    {String(r.district)} · {String(r.year)} · Turnout {String(r.turnout_pct)}%
                  </div>
                </div>
                <span className="shrink-0 rounded-lg bg-[#FDF2DF] px-2 py-0.5 text-xs font-bold text-[#821912]">
                  {String(r.winner_party)} ({String(r.winner_pct)}%)
                </span>
              </div>
              <div className="flex items-center justify-between text-xs text-[#5C4E45]">
                <span className="truncate">{String(r.winner_name)}</span>
                <span className="shrink-0 font-semibold text-[#1F1815]">
                  +{Number(r.margin_votes || 0).toLocaleString("en-IN")} vs {String(r.runner_up_party)}
                </span>
              </div>
            </div>
          )}
          columns={[
            { key: "ac_no", label: "AC", format: (v, r) => `${v} · ${r.ac_name}` },
            { key: "district", label: "District" },
            { key: "year", label: "Year" },
            { key: "booths_extracted", label: "Booths", align: "right" },
            { key: "turnout_pct", label: "Turnout %", align: "right", format: (v) => `${v}%` },
            { key: "winner_party", label: "Winner Party" },
            { key: "winner_name", label: "Winner" },
            { key: "winner_pct", label: "Win %", align: "right", format: (v) => `${v}%` },
            { key: "runner_up_party", label: "Runner-Up" },
            { key: "margin_votes", label: "Margin", align: "right", format: (v) => Number(v || 0).toLocaleString("en-IN") },
          ]}
        />
      </Card>

      {detail && se && (
        <>
          <div className="flex flex-col gap-2.5 rounded-2xl border border-[#E8DBC2] bg-white px-4 py-3 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <div className="text-sm font-bold text-[#1F1815]">
              Deep Dive: AC {detail.ac_no} ({se.ac_name}) — {se.year} ({se.election_type})
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <select
                value={selectedAc}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  setSelectedAc(id);
                  setYear(undefined);
                }}
                className={selectCls}
              >
                {acOptions.map((a) => (
                  <option key={a.ac_no} value={a.ac_no}>
                    AC {a.ac_no} · {a.ac_name}
                  </option>
                ))}
              </select>
              <select
                value={detail.selected_year}
                onChange={(e) => setYear(Number(e.target.value))}
                className={selectCls}
              >
                {detail.available_elections.map((el) => (
                  <option key={`${el.year}-${el.election_type}`} value={el.year}>
                    {el.year} ({el.election_type})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-4">
            <KpiCard
              label="Winner"
              value={se.winner_party}
              sub={`${se.winner_name} · ${se.winner_pct}% (${se.winner_votes.toLocaleString("en-IN")})`}
            />
            <KpiCard
              label="Margin"
              value={`${se.margin_votes.toLocaleString("en-IN")}`}
              sub={`${se.margin_pct}% ahead of ${se.runner_up_party}`}
            />
            <KpiCard
              label="Turnout"
              value={`${se.turnout_pct}%`}
              sub={`${se.booths_extracted} booths · ${se.arithmetic_pass_pct}% ok`}
            />
            <KpiCard
              label="Close Booths"
              value={`${detail.close_booths_count}`}
              sub="Decided by ≤25 votes"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-2">
            <Card title="Party Vote Share Trend" subtitle="How major parties moved from 2012 to 2024">
              <EChartBox option={trendOption} height={320} mobileHeight={260} />
            </Card>
            <Card
              title="Demographics vs Voting Overlay"
              subtitle="Party share across Low / Medium / High booth tiers"
              rightSlot={
                <select value={overlayMetric} onChange={(e) => setOverlayMetric(e.target.value)} className={`w-full sm:w-auto ${selectCls}`}>
                  {OVERLAY_METRICS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              }
            >
              <EChartBox option={overlayOption} height={320} mobileHeight={260} />
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-12">
            <div className="xl:col-span-5">
              <Card title={`Candidate Standings (${se.year})`} subtitle="Official Form 20 totals including postal ballots">
                <SimpleTable
                  maxHeight={320}
                  rows={se.standings}
                  mobileCard={(st) => (
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="truncate font-bold text-[#1F1815]">
                          #{String(st.rank)} · {String(st.candidate_name)}
                        </div>
                        <div className="text-[#6E5C4F]">{String(st.party)}</div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="font-bold text-[#821912]">{String(st.vote_share_pct)}%</div>
                        <div className="text-[11px] text-[#6E5C4F]">{Number(st.total_votes || 0).toLocaleString("en-IN")}</div>
                      </div>
                    </div>
                  )}
                  columns={[
                    { key: "rank", label: "#" },
                    { key: "candidate_name", label: "Candidate" },
                    { key: "party", label: "Party" },
                    { key: "total_votes", label: "Votes", align: "right", format: (v) => Number(v || 0).toLocaleString("en-IN") },
                    { key: "vote_share_pct", label: "Share %", align: "right", format: (v) => `${v}%` },
                  ]}
                />
              </Card>
            </div>
            <div className="xl:col-span-7">
              <Card
                title={`Booth-Level Results (${se.year})`}
                subtitle="Top 50 booths for chosen sort order"
                rightSlot={
                  <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                    <select value={winnerFilter} onChange={(e) => setWinnerFilter(e.target.value)} className={`col-span-2 sm:col-span-1 ${selectCls}`}>
                      <option value="">All Winning Parties</option>
                      {detail.parties_present.map((p) => (
                        <option key={p} value={p}>
                          Won by {p}
                        </option>
                      ))}
                    </select>
                    <select value={boothSort} onChange={(e) => setBoothSort(e.target.value)} className={selectCls}>
                      <option value="margin_votes">Margin (Votes)</option>
                      <option value="winner_pct">Winner Share %</option>
                      <option value="turnout_pct">Turnout %</option>
                      <option value="nota_votes">NOTA Votes</option>
                    </select>
                    <select value={boothOrder} onChange={(e) => setBoothOrder(e.target.value as "asc" | "desc")} className={selectCls}>
                      <option value="asc">Lowest First</option>
                      <option value="desc">Highest First</option>
                    </select>
                  </div>
                }
              >
                <SimpleTable
                  maxHeight={320}
                  rows={detail.booth_results}
                  mobileCard={(b) => (
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="truncate font-bold text-[#1F1815]">
                          Booth #{String(b.part_no)} · {String(b.polling_station_name)}
                        </div>
                        <div className="text-[#6E5C4F]">
                          Turnout {String(b.turnout_pct)}% · 2nd: {String(b.runner_up_party)} · Margin {String(b.margin_votes)}
                        </div>
                      </div>
                      <span className="shrink-0 rounded bg-[#FDF2DF] px-2 py-0.5 font-bold text-[#821912]">
                        {String(b.winner_party)} {String(b.winner_pct)}%
                      </span>
                    </div>
                  )}
                  columns={[
                    { key: "part_no", label: "Booth", align: "right" },
                    { key: "polling_station_name", label: "Polling Station" },
                    { key: "winner_party", label: "Winner" },
                    { key: "winner_pct", label: "Win %", align: "right", format: (v) => `${v}%` },
                    { key: "runner_up_party", label: "2nd" },
                    { key: "margin_votes", label: "Margin", align: "right" },
                    { key: "turnout_pct", label: "Turnout %", align: "right", format: (v) => `${v}%` },
                  ]}
                />
              </Card>
            </div>
          </div>

          {swing && (
            <Card
              title={`2017 → 2022 Booth Swing Tracker (${swing.party})`}
              subtitle={`Matched ${swing.matched_booths} booths · Avg swing: ${swing.avg_swing_pct >= 0 ? "+" : ""}${swing.avg_swing_pct}%`}
              rightSlot={
                <select value={swingParty} onChange={(e) => setSwingParty(e.target.value)} className={`w-full sm:w-auto ${selectCls}`}>
                  {["SP", "BJP", "BSP", "INC"].map((p) => (
                    <option key={p} value={p}>
                      Track {p} Swing
                    </option>
                  ))}
                </select>
              }
            >
              <TakeawayBar>
                Average swing for <strong>{swing.party}</strong> from 2017 to 2022 across {swing.matched_booths} booths was{" "}
                <strong>{swing.avg_swing_pct >= 0 ? `+${swing.avg_swing_pct}%` : `${swing.avg_swing_pct}%`}</strong>.
              </TakeawayBar>
              <div className="mt-4">
                <SimpleTable
                  maxHeight={280}
                  rows={swing.top_gains}
                  mobileCard={(sw) => (
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="truncate font-bold text-[#1F1815]">
                          Booth #{String(sw.part_no)} · {String(sw.polling_station_name)}
                        </div>
                        <div className="text-[#6E5C4F]">
                          2017: {String(sw.pct_from)}% → 2022: {String(sw.pct_to)}%
                        </div>
                      </div>
                      <span className="shrink-0 rounded-lg bg-[#FDF2DF] px-2 py-0.5 font-bold text-[#821912]">
                        {Number(sw.swing_pct) >= 0 ? "+" : ""}{String(sw.swing_pct)}%
                      </span>
                    </div>
                  )}
                  columns={[
                    { key: "part_no", label: "Booth", align: "right" },
                    { key: "polling_station_name", label: "Polling Station" },
                    { key: "pct_from", label: "2017 %", align: "right", format: (v) => `${v}%` },
                    { key: "pct_to", label: "2022 %", align: "right", format: (v) => `${v}%` },
                    {
                      key: "swing_pct",
                      label: "Swing",
                      align: "right",
                      format: (v) => `${Number(v) >= 0 ? "+" : ""}${v}%`,
                    },
                  ]}
                />
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
