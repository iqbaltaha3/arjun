import { useEffect, useMemo, useRef, useState } from "react";
import type { EChartsOption } from "echarts";
import { Box, TrendingUp } from "lucide-react";
import { apiGet, toQueryParams } from "../api/client";
import { EChartBox, hasWebGLSupport, useIsCompactViewport } from "../components/EChartCard";
import { Card, ColorLegend, KpiCard, SimpleTable, TakeawayBar } from "../components/UiParts";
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
  swing_parties?: string[];
  booth_results: Record<string, unknown>[];
  booth_scatter: {
    part_no: number;
    polling_station_name: string;
    total_voters: number;
    obc_pct: number;
    muslim_pct: number;
    sc_pct: number;
    general_pct: number;
    youth_18_25_pct: number;
    dominant_caste: string;
    winner_party: string;
    margin_pct: number;
    turnout_pct: number;
    focus_party_pct: number;
  }[];
  focus_party: string;
  overlay: { metric: string; rows: { tier: string; tier_num: number; party: string; avg_vote_share_pct: number; booths_count: number }[] };
}

interface SankeyResponse {
  years: number[];
  nodes: { name: string }[];
  links: { source: string; target: string; value: number }[];
  retained_booths: number;
  flipped_booths: number;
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
  { value: "obc_pct", label: "OBC Voter Share %" },
  { value: "muslim_pct", label: "Muslim Voter Share %" },
  { value: "sc_pct", label: "SC Voter Share %" },
  { value: "general_pct", label: "General Voter Share %" },
  { value: "youth_18_25_pct", label: "Youth (18–25) Share %" },
];

const PARTY_COLORS: Record<string, string> = {
  BJP: "#EA580C",
  SP: "#DC2626",
  BSP: "#2563EB",
  INC: "#0284C7",
  "AD(S)": "#D97706",
  AD: "#D97706",
  SBSP: "#CA8A04",
  NISHAD: "#9333EA",
  JDL: "#6D28D9",
};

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
  const [overlayMetric, setOverlayMetric] = useState<"obc_pct" | "muslim_pct" | "sc_pct" | "general_pct" | "youth_18_25_pct">("obc_pct");
  const [trendMode, setTrendMode] = useState<"2d" | "3d">("2d");
  const [boothSort, setBoothSort] = useState("margin_votes");
  const [boothOrder, setBoothOrder] = useState<"asc" | "desc">("asc");
  const [winnerFilter, setWinnerFilter] = useState("");
  const [detail, setDetail] = useState<ElectionDetailResponse | null>(null);
  const [sankey, setSankey] = useState<SankeyResponse | null>(null);
  const [swingParty, setSwingParty] = useState("SP");
  const [swing, setSwing] = useState<SwingResponse | null>(null);
  const compact = useIsCompactViewport(640);
  const webglOk = useMemo(() => hasWebGLSupport(), []);
  const deepDiveRef = useRef<HTMLDivElement | null>(null);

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
    const qs = toQueryParams(filters, { election_type: elecType }, { boothOnly: true });
    apiGet<{ constituencies: ScorecardRow[] }>(`/api/elections/scorecard${qs}`)
      .then((res) => setScorecard(res.constituencies))
      .catch(() => setScorecard([]));
  }, [filters, elecType]);

  useEffect(() => {
    if (!selectedAc) return;
    const qsDetail = toQueryParams(
      filters,
      {
        year,
        booth_sort: boothSort,
        booth_order: boothOrder,
        winner_party: winnerFilter || undefined,
        overlay_metric: overlayMetric,
      },
      { boothOnly: true },
    );
    apiGet<ElectionDetailResponse>(`/api/elections/${selectedAc}${qsDetail}`)
      .then(setDetail)
      .catch(() => setDetail(null));

    const qsSankey = toQueryParams(filters, { election_type: elecType }, { boothOnly: true });
    apiGet<SankeyResponse>(`/api/elections/${selectedAc}/sankey${qsSankey}`)
      .then(setSankey)
      .catch(() => setSankey(null));
  }, [selectedAc, year, boothSort, boothOrder, winnerFilter, overlayMetric, elecType, filters]);

  useEffect(() => {
    if (!detail?.swing_parties || detail.swing_parties.length === 0) return;
    if (!detail.swing_parties.includes(swingParty)) {
      setSwingParty(detail.swing_parties[0]);
    }
  }, [detail, swingParty]);

  useEffect(() => {
    if (!selectedAc) return;
    apiGet<SwingResponse>(`/api/elections/${selectedAc}/swing?party=${encodeURIComponent(swingParty)}&year_from=2017&year_to=2022&limit=15`)
      .then(setSwing)
      .catch(() => setSwing(null));
  }, [selectedAc, swingParty]);

  const trendOption = useMemo<Record<string, unknown>>(() => {
    if (!detail) return {};
    const labels = Array.from(new Set(detail.trend.map((t) => t.label)));
    const parties = Array.from(new Set(detail.trend.map((t) => t.party)));

    if (trendMode === "3d" && webglOk) {
      const barData: { value: [number, number, number]; party: string; lbl: string }[] = [];
      labels.forEach((lb, xi) => {
        parties.forEach((pt, yi) => {
          const hit = detail.trend.find((t) => t.label === lb && t.party === pt);
          barData.push({ value: [xi, yi, hit?.vote_share_pct ?? 0], party: pt, lbl: lb });
        });
      });
      return {
        tooltip: {
          formatter: (p: { value: [number, number, number]; data?: { party: string; lbl: string } }) =>
            `<b>${p.data?.party}</b> · ${p.data?.lbl}<br/>Vote Share: <b>${p.value[2]}%</b>`,
        },
        visualMap: { max: 60, min: 0, inRange: { color: ["#FEF3C7", "#D97706", "#821912"] }, right: 8, top: 10 },
        xAxis3D: { type: "category", data: labels, name: "Election" },
        yAxis3D: { type: "category", data: parties, name: "Party" },
        zAxis3D: { type: "value", name: "Vote %" },
        grid3D: { boxWidth: 140, boxDepth: 85, boxHeight: 75, viewControl: { distance: 225, alpha: 24, beta: 36 } },
        series: [{ type: "bar3D", data: barData, shading: "lambert" }],
      };
    }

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
        itemStyle: { color: PARTY_COLORS[p.toUpperCase()] },
        data: labels.map((lb) => detail.trend.find((t) => t.label === lb && t.party === p)?.vote_share_pct ?? null),
      })),
    };
  }, [detail, trendMode, webglOk, compact]);

  const sankeyOption: EChartsOption = useMemo(() => {
    if (!sankey || sankey.links.length === 0) return {};
    return {
      tooltip: { trigger: "item", triggerOn: "mousemove", formatter: "{b}: {c} booths" },
      series: [
        {
          type: "sankey",
          emphasis: { focus: "adjacency" },
          nodeAlign: "left",
          lineStyle: { color: "source", curveness: 0.45, opacity: 0.45 },
          label: { color: "#1F1815", fontSize: compact ? 10 : 11.5, fontWeight: 600 },
          data: sankey.nodes.map((n) => {
            const p = n.name.split(": ")[1]?.toUpperCase() || "";
            return { name: n.name, itemStyle: { color: PARTY_COLORS[p] || "#64748B", borderColor: "#FFFDF8" } };
          }),
          links: sankey.links,
        },
      ],
    };
  }, [sankey, compact]);

  const scatterOption: EChartsOption = useMemo(() => {
    if (!detail || !detail.booth_scatter?.length) return {};
    const rows = detail.booth_scatter;
    const mLbl = OVERLAY_METRICS.find((m) => m.value === overlayMetric)?.label || overlayMetric;
    const xs = rows.map((r) => Number(r[overlayMetric] || 0));
    const ys = rows.map((r) => Number(r.focus_party_pct || 0));
    const n = rows.length;
    const mx = xs.reduce((a, b) => a + b, 0) / n;
    const my = ys.reduce((a, b) => a + b, 0) / n;
    const num = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0);
    const den = xs.reduce((s, x) => s + (x - mx) ** 2, 0) || 1;
    const slope = num / den;
    const intercept = my - slope * mx;
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);

    return {
      tooltip: {
        trigger: "item",
        formatter: (p: unknown) => {
          const r = (p as { data?: { row?: ElectionDetailResponse["booth_scatter"][0] } }).data?.row;
          return r
            ? `<b>Booth #${r.part_no}</b> · ${r.polling_station_name}<br/>${mLbl}: <b>${r[overlayMetric]}%</b><br/>${detail.focus_party} Share: <b>${r.focus_party_pct}%</b> · Winner: ${r.winner_party}<br/>Turnout: ${r.turnout_pct}% · Top Caste: ${r.dominant_caste}`
            : "";
        },
      },
      grid: { left: 28, right: 20, top: 24, bottom: 38, containLabel: true },
      xAxis: { type: "value", name: mLbl, nameLocation: "middle", nameGap: 26, nameTextStyle: { fontWeight: 700, color: "#2D201B" }, splitLine: { lineStyle: { color: "#F4ECDC" } } },
      yAxis: { type: "value", name: `${detail.focus_party} Vote %`, nameLocation: "middle", nameGap: 40, nameTextStyle: { fontWeight: 700, color: "#2D201B" }, splitLine: { lineStyle: { color: "#F4ECDC" } } },
      series: [
        {
          type: "scatter",
          data: rows.map((r) => ({
            value: [Number(r[overlayMetric] || 0), Number(r.focus_party_pct || 0)],
            row: r,
            symbolSize: Math.max(6, Math.min(15, Math.sqrt(r.total_voters) * 0.35)),
            itemStyle: { color: PARTY_COLORS[String(r.winner_party).toUpperCase()] || "#64748B", opacity: 0.72 },
          })),
        },
        {
          type: "line",
          showSymbol: false,
          lineStyle: { color: "#1F1815", width: 2, type: "dashed" },
          data: [
            [minX, Number((slope * minX + intercept).toFixed(1))],
            [maxX, Number((slope * maxX + intercept).toFixed(1))],
          ],
        },
      ],
    };
  }, [detail, overlayMetric]);

  const se = detail?.selected_election;
  const selectCls =
    "rounded-xl border border-[#E2D3B8] bg-white px-3 py-2 text-base font-medium text-[#1F1815] focus:border-[#821912] focus:outline-none sm:rounded-lg sm:px-2.5 sm:py-1.5 sm:text-xs";

  return (
    <div className="space-y-4 sm:space-y-5">
      <Card
        title="Multi-Constituency Form 20 Scorecard"
        subtitle="Filtered verified Form 20 results sorted by closest winning margin (click any row to inspect below)"
        guide={{
          label: "What does this Scorecard show?",
          summary:
            "Lists official verified Form 20 election results across constituencies in scope, sorted from closest margin to safest seat.",
          action: "Click any constituency row to load its Deep Dive trends, Sankey booth shifts, and booth-level votes below.",
        }}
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
          maxHeight={260}
          onRowClick={(r) => {
            setSelectedAc(Number(r.ac_no));
            setYear(undefined);
            onSelectAc(Number(r.ac_no), String(r.ac_name));
            window.setTimeout(() => deepDiveRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
          }}
          columns={[
            { key: "ac_no", label: "AC", format: (v, r) => `${v} · ${r.ac_name}` },
            { key: "district", label: "District" },
            { key: "year", label: "Year" },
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
          <div ref={deepDiveRef} className="flex scroll-mt-4 flex-col gap-2.5 rounded-2xl border border-[#E8DBC2] bg-white px-4 py-3 shadow-xs sm:flex-row sm:items-center sm:justify-between sm:px-5">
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
                  <option key={a.ac_no} value={a.ac_no}>AC {a.ac_no} · {a.ac_name}</option>
                ))}
              </select>
              <select value={detail.selected_year} onChange={(e) => setYear(Number(e.target.value))} className={selectCls}>
                {detail.available_elections.map((el) => (
                  <option key={`${el.year}-${el.election_type}`} value={el.year}>{el.year} ({el.election_type})</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-4">
            <KpiCard label="Winner" value={se.winner_party} sub={`${se.winner_name} · ${se.winner_pct}% (${se.winner_votes.toLocaleString("en-IN")})`} />
            <KpiCard label="Margin" value={`${se.margin_votes.toLocaleString("en-IN")}`} sub={`${se.margin_pct}% ahead of ${se.runner_up_party}`} />
            <KpiCard label="Turnout" value={`${se.turnout_pct}%`} sub={`${se.booths_extracted} booths · ${se.arithmetic_pass_pct}% ok`} />
            <KpiCard label="Booth Transitions" value={sankey ? `${sankey.flipped_booths} flipped` : `${detail.close_booths_count} close`} sub={sankey ? `${sankey.retained_booths} retained last cycle` : "Decided by <=25 votes"} />
          </div>

          {sankey && sankey.links.length > 0 && (
            <Card
              title={`Booth Winner Transfer Sankey (${sankey.years.join(" → ")})`}
              subtitle={`Traces how individual polling booths shifted or stayed loyal across ${elecType} cycles (${sankey.retained_booths} retained, ${sankey.flipped_booths} flipped last cycle)`}
              guide={{
                label: "How to read Booth Transitions?",
                summary:
                  "Follows each polling booth from one election year (left) to the next (right). Thick straight ribbons represent loyal booths retained by the same party; cross-ribbons show flipped booths.",
              }}
            >
              <EChartBox option={sankeyOption} height={310} mobileHeight={250} />
            </Card>
          )}

          <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-2">
            <Card
              title="Party Vote Share Trend"
              subtitle="Historical trajectory across Vidhan Sabha & Lok Sabha cycles"
              guide={{
                label: "What does Vote Share Trend show?",
                summary: "Compares how major parties performed across election cycles in this constituency (switch to 3D for surface columns).",
              }}
              rightSlot={
                webglOk && !compact ? (
                  <div className="inline-flex rounded-lg border border-[#E2D3B8] bg-[#FAF4E8] p-0.5 text-xs">
                    {(["2d", "3d"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setTrendMode(m)}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-bold ${trendMode === m ? "bg-[#821912] text-white" : "text-[#5C4E45]"}`}
                      >
                        {m === "2d" ? <TrendingUp className="h-3.5 w-3.5" /> : <Box className="h-3.5 w-3.5" />}
                        {m.toUpperCase()}
                      </button>
                    ))}
                  </div>
                ) : undefined
              }
            >
              <EChartBox option={trendOption} height={330} mobileHeight={260} />
            </Card>

            <Card
              title={`Booth Regression: ${detail.focus_party} Vote % vs. Demographics`}
              subtitle="Each dot is a polling booth colored by its winning party, with a dashed regression trendline"
              guide={{
                label: "How does Booth Regression work?",
                summary:
                  "Plots every booth by a demographic share (X-axis) against the winning/focus party's vote share (Y-axis). An upward dashed line shows stronger performance in booths with more voters from that group.",
                colors: "Each booth dot is colored by the party that won that booth in the selected election (see key below).",
              }}
              rightSlot={
                <select value={overlayMetric} onChange={(e) => setOverlayMetric(e.target.value as typeof overlayMetric)} className={`w-full sm:w-auto ${selectCls}`}>
                  {OVERLAY_METRICS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              }
            >
              <div className="mb-2">
                <ColorLegend
                  title="Booth Winner"
                  items={Object.entries(
                    detail.booth_scatter.reduce<Record<string, number>>((acc, r) => {
                      const p = String(r.winner_party || "Other").toUpperCase();
                      acc[p] = (acc[p] || 0) + 1;
                      return acc;
                    }, {}),
                  )
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 6)
                    .map(([p, n]) => ({ label: `${p} (${n})`, color: PARTY_COLORS[p] || "#64748B" }))}
                />
              </div>
              <EChartBox option={scatterOption} height={330} mobileHeight={260} />
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-12">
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
                subtitle={`Showing ${detail.booth_results.length} matching booths`}
                rightSlot={
                  <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                    <select value={winnerFilter} onChange={(e) => setWinnerFilter(e.target.value)} className={`col-span-2 sm:col-span-1 ${selectCls}`}>
                      <option value="">All Winning Parties</option>
                      {detail.parties_present.map((p) => <option key={p} value={p}>Won by {p}</option>)}
                    </select>
                    <select value={boothSort} onChange={(e) => setBoothSort(e.target.value)} className={selectCls}>
                      <option value="margin_votes">Margin (Votes)</option>
                      <option value="margin_pct">Margin %</option>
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
                  {(detail.swing_parties && detail.swing_parties.length > 0 ? detail.swing_parties : ["SP", "BJP", "BSP", "INC"]).map((p) => (
                    <option key={p} value={p}>Track {p} Swing</option>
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
                    { key: "swing_pct", label: "Swing", align: "right", format: (v) => `${Number(v) >= 0 ? "+" : ""}${v}%` },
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
