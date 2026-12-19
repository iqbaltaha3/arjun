import { useEffect, useMemo, useRef, useState } from "react";
import * as echarts from "echarts";
import type { EChartsOption } from "echarts";
import { ArrowRight, CheckSquare, Layers, RotateCcw, Sparkles, X } from "lucide-react";
import { apiGet } from "../api/client";
import { Card } from "../components/UiParts";
import type { PrayaganchalMapResponse, PrayaganchalSeat, ViewKey } from "../types";

type ColorLens =
  | "winner_2022"
  | "winner_2017"
  | "winner_2012"
  | "winner_2019_ls"
  | "margin_2022"
  | "turnout_2022"
  | "dominant_caste"
  | "obc_pct"
  | "muslim_pct"
  | "sc_pct"
  | "general_pct"
  | "youth_pct"
  | "females_per_1000m";

const LENS_OPTIONS: { key: ColorLens; label: string; group: "Election" | "Demographics" }[] = [
  { key: "winner_2022", label: "2022 Vidhan Sabha Winner", group: "Election" },
  { key: "winner_2017", label: "2017 Vidhan Sabha Winner", group: "Election" },
  { key: "winner_2012", label: "2012 Vidhan Sabha Winner", group: "Election" },
  { key: "winner_2019_ls", label: "2019 Lok Sabha Leader", group: "Election" },
  { key: "margin_2022", label: "Victory Margin % (2022)", group: "Election" },
  { key: "turnout_2022", label: "Turnout % (2022)", group: "Election" },
  { key: "dominant_caste", label: "Dominant Caste (Roll)", group: "Demographics" },
  { key: "obc_pct", label: "OBC Voter Share %", group: "Demographics" },
  { key: "muslim_pct", label: "Muslim Voter Share %", group: "Demographics" },
  { key: "sc_pct", label: "SC Voter Share %", group: "Demographics" },
  { key: "general_pct", label: "General Category %", group: "Demographics" },
  { key: "youth_pct", label: "Youth (18–25) Share %", group: "Demographics" },
  { key: "females_per_1000m", label: "Women per 1,000 Men", group: "Demographics" },
];

const PARTY_COLORS: Record<string, string> = {
  BJP: "#ea580c",
  SP: "#dc2626",
  BSP: "#2563eb",
  INC: "#0284c7",
  "AD(S)": "#d97706",
  AD: "#d97706",
  "Apna Dal": "#d97706",
  SBSP: "#ca8a04",
  NISHAD: "#9333ea",
  JDL: "#6d28d9",
  IND: "#475569",
  PECP: "#0d9488",
  "N/A": "#cbd5e1",
};

const CASTE_PALETTE = [
  "#2563eb", "#7c3aed", "#0d9488", "#ea580c", "#db2777",
  "#0284c7", "#65a30d", "#b45309", "#4f46e5", "#e11d48",
];

function lerpHex(val: number, min: number, max: number, stops: [string, string, string]): string {
  const t = max > min ? Math.max(0, Math.min(1, (val - min) / (max - min))) : 0.5;
  const pick = t < 0.5 ? [stops[0], stops[1], t * 2] : [stops[1], stops[2], (t - 0.5) * 2];
  const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const a = hex(pick[0] as string);
  const b = hex(pick[1] as string);
  const f = pick[2] as number;
  const r = Math.round(a[0] + (b[0] - a[0]) * f);
  const g = Math.round(a[1] + (b[1] - a[1]) * f);
  const bl = Math.round(a[2] + (b[2] - a[2]) * f);
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${bl.toString(16).padStart(2, "0")}`;
}

export function PrayaganchalMapPage({
  initialSelectedAcs,
  onEnterAnalysis,
}: {
  initialSelectedAcs: number[];
  onEnterAnalysis: (acNos: number[], targetView?: ViewKey) => void;
}) {
  const chartRef = useRef<HTMLDivElement | null>(null);
  const chartInstRef = useRef<echarts.ECharts | null>(null);

  const [mapReady, setMapReady] = useState(false);
  const [payload, setPayload] = useState<PrayaganchalMapResponse | null>(null);
  const [err, setErr] = useState("");

  // Dynamic map lenses & filters
  const [lens, setLens] = useState<ColorLens>("winner_2022");
  const [distFilter, setDistFilter] = useState("");
  const [pcFilter, setPcFilter] = useState("");
  const [partyFilter, setPartyFilter] = useState("");
  const [marginBand, setMarginBand] = useState<"" | "lt3" | "lt5" | "lt10" | "gt15">("");
  const [casteFilter, setCasteFilter] = useState("");
  const [minObc, setMinObc] = useState(0);
  const [minMuslim, setMinMuslim] = useState(0);

  // Selected constituencies (1, 2, 3...) + focused seat preview
  const [selectedAcs, setSelectedAcs] = useState<number[]>(initialSelectedAcs);
  const [focusedAc, setFocusedAc] = useState<number>(initialSelectedAcs[0] || 256);

  useEffect(() => {
    setSelectedAcs(initialSelectedAcs);
  }, [initialSelectedAcs]);

  useEffect(() => {
    let alive = true;
    Promise.all([
      fetch("/maps/prayaganchal_acs.geojson").then((r) => {
        if (!r.ok) throw new Error("Could not load Prayaganchal boundary map.");
        return r.json();
      }),
      apiGet<PrayaganchalMapResponse>("/api/maps/prayaganchal"),
    ])
      .then(([geojson, apiRes]) => {
        if (!alive) return;
        echarts.registerMap("prayaganchal", geojson as Parameters<typeof echarts.registerMap>[1]);
        setPayload(apiRes);
        setMapReady(true);
      })
      .catch((e) => {
        if (alive) setErr(e.message || "Failed to initialize Prayaganchal map.");
      });
    return () => {
      alive = false;
    };
  }, []);

  const seatByAc = useMemo(() => {
    const m = new Map<number, PrayaganchalSeat>();
    for (const s of payload?.seats || []) m.set(s.ac_no, s);
    return m;
  }, [payload]);

  const casteColorMap = useMemo(() => {
    const map: Record<string, string> = {};
    (payload?.filters.dominant_castes || []).forEach((c, i) => {
      map[c] = CASTE_PALETTE[i % CASTE_PALETTE.length];
    });
    return map;
  }, [payload]);

  const matchingAcSet = useMemo(() => {
    const set = new Set<number>();
    for (const s of payload?.seats || []) {
      if (distFilter && s.district !== distFilter) continue;
      if (pcFilter && s.pc_name !== pcFilter) continue;
      if (partyFilter && s.winner_2022_party !== partyFilter) continue;
      if (casteFilter && s.dominant_caste !== casteFilter) continue;
      if (minObc > 0 && s.obc_pct < minObc) continue;
      if (minMuslim > 0 && s.muslim_pct < minMuslim) continue;
      if (marginBand === "lt3" && s.margin_2022_pct >= 3) continue;
      if (marginBand === "lt5" && s.margin_2022_pct >= 5) continue;
      if (marginBand === "lt10" && s.margin_2022_pct >= 10) continue;
      if (marginBand === "gt15" && s.margin_2022_pct < 15) continue;
      set.add(s.ac_no);
    }
    return set;
  }, [payload, distFilter, pcFilter, partyFilter, casteFilter, minObc, minMuslim, marginBand]);

  const lensStats = useMemo(() => {
    const seats = payload?.seats || [];
    if (lens === "winner_2022" || lens === "winner_2017" || lens === "winner_2012" || lens === "winner_2019_ls") {
      const counts = new Map<string, number>();
      const field =
        lens === "winner_2022"
          ? "winner_2022_party"
          : lens === "winner_2017"
            ? "winner_2017_party"
            : lens === "winner_2012"
              ? "winner_2012_party"
              : "winner_2019_ls_party";
      for (const s of seats) {
        if (!matchingAcSet.has(s.ac_no)) continue;
        const p = s[field] || "N/A";
        counts.set(p, (counts.get(p) || 0) + 1);
      }
      return Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([k, n]) => ({ label: `${k} (${n})`, color: PARTY_COLORS[k] || "#64748b" }));
    }
    if (lens === "dominant_caste") {
      const counts = new Map<string, number>();
      for (const s of seats) {
        if (!matchingAcSet.has(s.ac_no)) continue;
        counts.set(s.dominant_caste, (counts.get(s.dominant_caste) || 0) + 1);
      }
      return Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([k, n]) => ({ label: `${k} (${n})`, color: casteColorMap[k] || "#94a3b8" }));
    }
    return [];
  }, [payload, lens, matchingAcSet, casteColorMap]);

  const getSeatColor = (s: PrayaganchalSeat): string => {
    if (!matchingAcSet.has(s.ac_no)) return "#e2e8f0";
    if (lens === "winner_2022") return PARTY_COLORS[s.winner_2022_party] || "#64748b";
    if (lens === "winner_2017") return PARTY_COLORS[s.winner_2017_party] || "#64748b";
    if (lens === "winner_2012") return PARTY_COLORS[s.winner_2012_party] || "#64748b";
    if (lens === "winner_2019_ls") return PARTY_COLORS[s.winner_2019_ls_party] || "#64748b";
    if (lens === "dominant_caste") return casteColorMap[s.dominant_caste] || "#94a3b8";
    if (lens === "margin_2022") return lerpHex(s.margin_2022_pct, 1, 20, ["#dc2626", "#f59e0b", "#059669"]);
    if (lens === "turnout_2022") return lerpHex(s.turnout_2022_pct, 46, 66, ["#dbeafe", "#3b82f6", "#1e3a8a"]);
    if (lens === "obc_pct") return lerpHex(s.obc_pct, 10, 35, ["#ede9fe", "#7c3aed", "#4c1d95"]);
    if (lens === "muslim_pct") return lerpHex(s.muslim_pct, 5, 28, ["#e0f2fe", "#0284c7", "#0c4a6e"]);
    if (lens === "sc_pct") return lerpHex(s.sc_pct, 2, 16, ["#fef3c7", "#d97706", "#78350f"]);
    if (lens === "general_pct") return lerpHex(s.general_pct, 8, 25, ["#ccfbf1", "#0d9488", "#134e4a"]);
    if (lens === "youth_pct") return lerpHex(s.youth_pct, 7, 13, ["#dbeafe", "#2563eb", "#1e3a8a"]);
    return lerpHex(s.females_per_1000m, 790, 910, ["#ffe4e6", "#e11d48", "#881337"]);
  };

  useEffect(() => {
    if (!mapReady || !payload || !chartRef.current) return;
    if (!chartInstRef.current) {
      chartInstRef.current = echarts.init(chartRef.current);
      const ro = new ResizeObserver(() => chartInstRef.current?.resize());
      ro.observe(chartRef.current);
    }
    const chart = chartInstRef.current;

    const selectedSet = new Set(selectedAcs);
    const dataItems = payload.seats.map((s) => {
      const matched = matchingAcSet.has(s.ac_no);
      const isSel = selectedSet.has(s.ac_no);
      const color = getSeatColor(s);
      return {
        name: String(s.ac_no),
        value: Number(s.margin_2022_pct || 0),
        seat: s,
        itemStyle: {
          areaColor: color,
          opacity: matched || isSel ? 1 : 0.35,
          borderColor: isSel ? "#0f172a" : "#ffffff",
          borderWidth: isSel ? 2.8 : 1.0,
        },
        label: {
          show: true,
          formatter: () => `${s.ac_no}`,
          color: matched || isSel ? "#0f172a" : "#94a3b8",
          fontSize: isSel ? 11 : 9.5,
          fontWeight: isSel ? ("bold" as const) : ("normal" as const),
          textBorderColor: "rgba(255,255,255,0.85)",
          textBorderWidth: 2,
        },
      };
    });

    const option: EChartsOption = {
      tooltip: {
        trigger: "item",
        backgroundColor: "#0f172a",
        borderColor: "#334155",
        textStyle: { color: "#f8fafc", fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as { data?: { seat?: PrayaganchalSeat } };
          const s = p.data?.seat;
          if (!s) return "";
          return `
            <div style="min-width:210px">
              <div style="font-weight:700;font-size:13px;margin-bottom:3px">${s.ac_no} · ${s.ac_name} (${s.ac_reservation})</div>
              <div style="color:#94a3b8;font-size:11px;margin-bottom:6px">${s.district} · LS: ${s.pc_name}</div>
              <div>2022 Winner: <b>${s.winner_2022_party}</b> (${s.winner_2022_name || "N/A"})</div>
              <div>Margin: <b>${s.margin_2022_pct}%</b> (${s.margin_2022_votes.toLocaleString("en-IN")} votes) · Turnout: <b>${s.turnout_2022_pct}%</b></div>
              <div style="margin-top:4px;border-top:1px solid #334155;padding-top:4px">
                Voters: <b>${s.total_voters.toLocaleString("en-IN")}</b> · Booths: <b>${s.booths_count}</b><br/>
                Dom. Caste: <b>${s.dominant_caste}</b> · OBC ${s.obc_pct}% · SC ${s.sc_pct}% · Muslim ${s.muslim_pct}%
              </div>
              <div style="color:#60a5fa;font-size:11px;margin-top:4px">Click polygon to select / deselect for analysis</div>
            </div>
          `;
        },
      },
      series: [
        {
          name: "Prayaganchal",
          type: "map",
          map: "prayaganchal",
          roam: true,
          zoom: 1.15,
          aspectScale: 0.92,
          emphasis: {
            label: { show: true, color: "#0f172a", fontWeight: "bold" },
            itemStyle: { borderColor: "#0f172a", borderWidth: 2.2 },
          },
          select: { disabled: true },
          data: dataItems,
        },
      ],
    };

    chart.setOption(option, { notMerge: true });
    chart.off("click");
    chart.on("click", (params: { name?: string }) => {
      const id = Number(params.name);
      if (!id) return;
      setFocusedAc(id);
      setSelectedAcs((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    });
  }, [mapReady, payload, lens, matchingAcSet, selectedAcs, casteColorMap]);

  const activeSeat = seatByAc.get(focusedAc) || payload?.seats[0];

  const selectedSummary = useMemo(() => {
    let voters = 0;
    let booths = 0;
    const dists = new Set<string>();
    for (const id of selectedAcs) {
      const s = seatByAc.get(id);
      if (s) {
        voters += s.total_voters;
        booths += s.booths_count;
        dists.add(s.district);
      }
    }
    return { voters, booths, districts: Array.from(dists) };
  }, [selectedAcs, seatByAc]);

  const matchingSeatsList = useMemo(
    () => (payload?.seats || []).filter((s) => matchingAcSet.has(s.ac_no)),
    [payload, matchingAcSet],
  );

  const resetAllFilters = () => {
    setDistFilter("");
    setPcFilter("");
    setPartyFilter("");
    setMarginBand("");
    setCasteFilter("");
    setMinObc(0);
    setMinMuslim(0);
  };

  if (err) return <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{err}</div>;

  return (
    <div className="space-y-4">
      <Card
        title="Prayaganchal Interactive Boundary Map (40 Constituencies)"
        subtitle="Filter dynamically to recolor the region, then click 1, 2, 3 or more constituencies to analyze together."
        rightSlot={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700">
              <Layers className="h-3.5 w-3.5 text-blue-600" />
              Color Map By:
            </div>
            <select
              value={lens}
              onChange={(e) => setLens(e.target.value as ColorLens)}
              className="rounded-lg border border-blue-200 bg-blue-50/50 px-3 py-1.5 text-xs font-semibold text-blue-900 focus:border-blue-500 focus:outline-none"
            >
              <optgroup label="Election & Form 20 Lenses">
                {LENS_OPTIONS.filter((o) => o.group === "Election").map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Voter Roll Demographics">
                {LENS_OPTIONS.filter((o) => o.group === "Demographics").map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
        }
      >
        <div className="mb-4 grid grid-cols-2 gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 md:grid-cols-4 xl:grid-cols-8">
          <select value={distFilter} onChange={(e) => setDistFilter(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
            <option value="">All Districts (6)</option>
            {(payload?.filters.districts || []).map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select value={pcFilter} onChange={(e) => setPcFilter(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
            <option value="">All Lok Sabha (8)</option>
            {(payload?.filters.pcs || []).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>

          <select value={partyFilter} onChange={(e) => setPartyFilter(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
            <option value="">All 2022 Winners</option>
            {(payload?.filters.parties_2022 || []).map((p) => (
              <option key={p} value={p}>
                Won by {p}
              </option>
            ))}
          </select>

          <select value={marginBand} onChange={(e) => setMarginBand(e.target.value as typeof marginBand)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
            <option value="">All Margins</option>
            <option value="lt3">Razor-Thin (&lt;3%)</option>
            <option value="lt5">Close Seat (&lt;5%)</option>
            <option value="lt10">Competitive (&lt;10%)</option>
            <option value="gt15">Safe Seat (15%+)</option>
          </select>

          <select value={casteFilter} onChange={(e) => setCasteFilter(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
            <option value="">All Top Castes</option>
            {(payload?.filters.dominant_castes || []).map((c) => (
              <option key={c} value={c}>
                Top: {c}
              </option>
            ))}
          </select>

          <select value={minObc} onChange={(e) => setMinObc(Number(e.target.value))} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
            <option value={0}>OBC % (Any)</option>
            <option value={20}>OBC ≥ 20%</option>
            <option value={25}>OBC ≥ 25%</option>
            <option value={30}>OBC ≥ 30%</option>
          </select>

          <select value={minMuslim} onChange={(e) => setMinMuslim(Number(e.target.value))} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs">
            <option value={0}>Muslim % (Any)</option>
            <option value={12}>Muslim ≥ 12%</option>
            <option value={15}>Muslim ≥ 15%</option>
            <option value={20}>Muslim ≥ 20%</option>
          </select>

          <div className="flex gap-1.5">
            <button
              onClick={() => setSelectedAcs(matchingSeatsList.map((s) => s.ac_no))}
              className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-900 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-800"
              title="Select all matching seats"
            >
              <CheckSquare className="h-3.5 w-3.5" /> All ({matchingSeatsList.length})
            </button>
            <button
              onClick={resetAllFilters}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-100"
              title="Reset map filters"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="xl:col-span-8">
            <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/40">
              {!mapReady && (
                <div className="flex h-[540px] items-center justify-center text-sm text-slate-500">
                  Loading Prayaganchal boundary map...
                </div>
              )}
              <div ref={chartRef} style={{ width: "100%", height: mapReady ? "560px" : "0px" }} />
            </div>

            {lensStats.length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                {lensStats.map((it) => (
                  <span key={it.label} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: it.color }} />
                    {it.label}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-4 xl:col-span-4">
            <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-blue-900">
                  Selected for Analysis ({selectedAcs.length})
                </span>
                {selectedAcs.length > 0 && (
                  <button onClick={() => setSelectedAcs([])} className="text-xs font-medium text-blue-700 hover:underline">
                    Clear all
                  </button>
                )}
              </div>

              {selectedAcs.length === 0 ? (
                <p className="mt-2 text-xs leading-relaxed text-slate-600">
                  Click any <b>1, 2, 3 or more</b> constituencies on the Prayaganchal map (or in the list below) to combine them into your analysis workspace.
                </p>
              ) : (
                <>
                  <div className="mt-2.5 flex max-h-32 flex-wrap gap-1.5 overflow-auto">
                    {selectedAcs.map((id) => {
                      const s = seatByAc.get(id);
                      return (
                        <span
                          key={id}
                          className="inline-flex items-center gap-1 rounded-full border border-blue-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-800"
                        >
                          {id} · {s?.ac_name || `AC ${id}`}
                          <button
                            onClick={() => setSelectedAcs((prev) => prev.filter((x) => x !== id))}
                            className="rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                  <div className="mt-3 rounded-xl bg-white/80 px-3 py-2 text-xs text-slate-600">
                    <b>{selectedSummary.voters.toLocaleString("en-IN")}</b> voters across <b>{selectedSummary.booths.toLocaleString("en-IN")}</b> booths ({selectedSummary.districts.join(", ")})
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      onClick={() => onEnterAnalysis(selectedAcs, "overview")}
                      className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-blue-700"
                    >
                      Enter Analysis ({selectedAcs.length} Seat{selectedAcs.length === 1 ? "" : "s"}) <ArrowRight className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => onEnterAnalysis(selectedAcs, "elections")}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Form 20 History
                    </button>
                    <button
                      onClick={() => onEnterAnalysis(selectedAcs, "arjun")}
                      className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-blue-600" /> Ask Arjun AI
                    </button>
                  </div>
                </>
              )}
            </div>

            {activeSeat && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Seat Snapshot</div>
                <div className="mt-0.5 text-sm font-bold text-slate-900">
                  AC {activeSeat.ac_no} · {activeSeat.ac_name} ({activeSeat.ac_reservation})
                </div>
                <div className="text-xs text-slate-500">
                  {activeSeat.district} · Lok Sabha: {activeSeat.pc_name}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-lg bg-slate-50 p-2">
                    <div className="text-slate-400">2022 Winner</div>
                    <div className="font-semibold text-slate-800">{activeSeat.winner_2022_party} (+{activeSeat.margin_2022_pct}%)</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2">
                    <div className="text-slate-400">Voters & Booths</div>
                    <div className="font-semibold text-slate-800">{activeSeat.total_voters.toLocaleString("en-IN")} · {activeSeat.booths_count}</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2">
                    <div className="text-slate-400">Top Caste / OBC</div>
                    <div className="font-semibold text-slate-800">{activeSeat.dominant_caste} · {activeSeat.obc_pct}% OBC</div>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-2">
                    <div className="text-slate-400">Muslim / SC Share</div>
                    <div className="font-semibold text-slate-800">{activeSeat.muslim_pct}% M · {activeSeat.sc_pct}% SC</div>
                  </div>
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-slate-200 bg-white p-3">
              <div className="mb-2 flex items-center justify-between px-1 text-xs font-semibold text-slate-600">
                <span>Matching Seats ({matchingSeatsList.length})</span>
                <span className="text-[11px] font-normal text-slate-400">Click to toggle</span>
              </div>
              <div className="max-h-52 space-y-1 overflow-auto pr-1">
                {matchingSeatsList.map((s) => {
                  const isSel = selectedAcs.includes(s.ac_no);
                  return (
                    <button
                      key={s.ac_no}
                      onClick={() => {
                        setFocusedAc(s.ac_no);
                        setSelectedAcs((prev) => (prev.includes(s.ac_no) ? prev.filter((x) => x !== s.ac_no) : [...prev, s.ac_no]));
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                        isSel ? "bg-blue-50 font-semibold text-blue-900" : "hover:bg-slate-50 text-slate-700"
                      }`}
                    >
                      <span>
                        {s.ac_no} · {s.ac_name} <span className="text-slate-400">({s.district})</span>
                      </span>
                      <span className="rounded px-1.5 py-0.5 text-[10px] font-bold text-white" style={{ backgroundColor: PARTY_COLORS[s.winner_2022_party] || "#64748b" }}>
                        {s.winner_2022_party}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
