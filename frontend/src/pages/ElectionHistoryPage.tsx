import { useEffect, useMemo, useState } from "react";
import type { EChartsOption } from "echarts";
import { apiGet, toQueryParams } from "../api/client";
import { EChartBox } from "../components/EChartCard";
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
      legend: { bottom: 0, textStyle: { color: "#475569", fontSize: 12 } },
      grid: { left: 12, right: 20, top: 18, bottom: 44, containLabel: true },
      xAxis: { type: "category", data: labels, axisLabel: { color: "#475569" } },
      yAxis: { type: "value", axisLabel: { color: "#64748b", formatter: "{value}%" }, splitLine: { lineStyle: { color: "#f1f5f9" } } },
      series: parties.map((p) => ({
        name: p,
        type: "line",
        smooth: true,
        symbolSize: 8,
        data: labels.map((lb) => detail.trend.find((t) => t.label === lb && t.party === p)?.vote_share_pct ?? null),
      })),
    };
  }, [detail]);

  const overlayOption: EChartsOption = useMemo(() => {
    if (!detail) return {};
    const tiers = ["Low Share Booths", "Medium Share Booths", "High Share Booths"];
    const parties = Array.from(new Set(detail.overlay.rows.map((r) => r.party)));
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: { bottom: 0, textStyle: { color: "#475569" } },
      grid: { left: 12, right: 20, top: 18, bottom: 44, containLabel: true },
      xAxis: { type: "category", data: tiers, axisLabel: { color: "#334155" } },
      yAxis: { type: "value", axisLabel: { color: "#64748b", formatter: "{value}%" }, splitLine: { lineStyle: { color: "#f1f5f9" } } },
      series: parties.map((p) => ({
        name: p,
        type: "bar",
        data: tiers.map((t) => detail.overlay.rows.find((r) => r.tier === t && r.party === p)?.avg_vote_share_pct ?? 0),
        label: { show: true, position: "top", formatter: "{c}%", fontSize: 11, color: "#0f172a" },
      })),
    };
  }, [detail]);

  const se = detail?.selected_election;

  return (
    <div className="space-y-5">
      <Card
        title="Multi-Constituency Form 20 Scorecard"
        subtitle="Latest verified official Form 20 results sorted by closest winning margin (click any row to inspect)"
        rightSlot={
          <div className="flex rounded-lg border border-slate-200 p-0.5">
            {(["VS", "LS"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setElecType(t)}
                className={`rounded-md px-3 py-1 text-xs font-semibold ${elecType === t ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}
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
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-xs">
            <div className="text-sm font-semibold text-slate-800">
              Deep Dive: AC {detail.ac_no} ({se.ac_name}) — {se.year} ({se.election_type})
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedAc}
                onChange={(e) => {
                  const id = Number(e.target.value);
                  setSelectedAc(id);
                  setYear(undefined);
                }}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700"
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
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700"
              >
                {detail.available_elections.map((el) => (
                  <option key={`${el.year}-${el.election_type}`} value={el.year}>
                    {el.year} ({el.election_type})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Constituency Winner"
              value={se.winner_party}
              sub={`${se.winner_name} · ${se.winner_pct}% (${se.winner_votes.toLocaleString("en-IN")})`}
            />
            <KpiCard
              label="Victory Margin"
              value={`${se.margin_votes.toLocaleString("en-IN")} votes`}
              sub={`${se.margin_pct}% ahead of ${se.runner_up_party}`}
            />
            <KpiCard
              label="Turnout & Booths"
              value={`${se.turnout_pct}%`}
              sub={`${se.booths_extracted} booths · ${se.arithmetic_pass_pct}% reconciled`}
            />
            <KpiCard
              label="Razor-Thin Booths"
              value={`${detail.close_booths_count}`}
              sub="Booths decided by 25 votes or less"
            />
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <Card title="Party Vote Share Trend Across Elections" subtitle="How major parties moved from 2012 to 2024 in this constituency">
              <EChartBox option={trendOption} height={320} />
            </Card>
            <Card
              title="Demographics vs Actual Voting Overlay"
              subtitle="Average party vote share across Low / Medium / High demographic tiers"
              rightSlot={
                <select
                  value={overlayMetric}
                  onChange={(e) => setOverlayMetric(e.target.value)}
                  className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700"
                >
                  {OVERLAY_METRICS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              }
            >
              <EChartBox option={overlayOption} height={320} />
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
            <div className="xl:col-span-5">
              <Card title={`Candidate Standings (${se.year})`} subtitle="Official Form 20 totals including postal ballots">
                <SimpleTable
                  maxHeight={320}
                  rows={se.standings}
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
                  <div className="flex flex-wrap gap-2">
                    <select
                      value={winnerFilter}
                      onChange={(e) => setWinnerFilter(e.target.value)}
                      className="rounded-lg border border-slate-200 px-2 py-1 text-xs"
                    >
                      <option value="">All Winning Parties</option>
                      {detail.parties_present.map((p) => (
                        <option key={p} value={p}>
                          Won by {p}
                        </option>
                      ))}
                    </select>
                    <select value={boothSort} onChange={(e) => setBoothSort(e.target.value)} className="rounded-lg border border-slate-200 px-2 py-1 text-xs">
                      <option value="margin_votes">Margin (Votes)</option>
                      <option value="winner_pct">Winner Share %</option>
                      <option value="turnout_pct">Turnout %</option>
                      <option value="nota_votes">NOTA Votes</option>
                    </select>
                    <select value={boothOrder} onChange={(e) => setBoothOrder(e.target.value as "asc" | "desc")} className="rounded-lg border border-slate-200 px-2 py-1 text-xs">
                      <option value="asc">Lowest First</option>
                      <option value="desc">Highest First</option>
                    </select>
                  </div>
                }
              >
                <SimpleTable
                  maxHeight={320}
                  rows={detail.booth_results}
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
              subtitle={`Matched ${swing.matched_booths} booths · Constituency average swing: ${swing.avg_swing_pct >= 0 ? "+" : ""}${swing.avg_swing_pct}%`}
              rightSlot={
                <select value={swingParty} onChange={(e) => setSwingParty(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium">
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
