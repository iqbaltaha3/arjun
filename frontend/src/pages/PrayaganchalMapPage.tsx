import { useEffect, useMemo, useRef, useState } from "react";
import * as echarts from "echarts";
import type { EChartsOption } from "echarts";
import {
  ArrowRight,
  Check,
  CheckSquare,
  Globe,
  Layers,
  List,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Minus,
  Navigation,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import { apiGet } from "../api/client";
import { hasWebGLSupport, useIsCompactViewport } from "../components/EChartCard";
import { LeafletMapView, type LeafletPolygonStyle } from "../components/LeafletMapView";
import { Card, ColorLegend, MobileSheet, type LegendItem } from "../components/UiParts";
import type { PrayaganchalMapResponse, PrayaganchalSeat, ViewKey } from "../types";

type ColorLens =
  | "winner_2022"
  | "winner_2017"
  | "winner_2012"
  | "winner_2019_ls"
  | "sp_swing_17_22"
  | "bjp_swing_17_22"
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
  { key: "sp_swing_17_22", label: "SP Swing (2017 → 2022)", group: "Election" },
  { key: "bjp_swing_17_22", label: "BJP Swing (2017 → 2022)", group: "Election" },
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
  "#821912", "#2563eb", "#0d9488", "#d97706", "#7c3aed",
  "#0284c7", "#65a30d", "#db2777", "#4f46e5", "#b45309",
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
  const isCompact = useIsCompactViewport(640);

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

  // Mobile UX states
  const [mobileMode, setMobileMode] = useState<"map" | "list">("map");
  const [mapFilterOpen, setMapFilterOpen] = useState(false);
  const [seatQuery, setSeatQuery] = useState("");
  const [mapZoom, setMapZoom] = useState(1.15);
  const [mapMode, setMapMode] = useState<"boundary" | "road" | "satellite" | "3d">("boundary");
  const [mapExpanded, setMapExpanded] = useState(false);
  const webglOk = useMemo(() => hasWebGLSupport(), []);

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

  const activeFilterCount = useMemo(() => {
    let n = 0;
    if (distFilter) n++;
    if (pcFilter) n++;
    if (partyFilter) n++;
    if (marginBand) n++;
    if (casteFilter) n++;
    if (minObc > 0) n++;
    if (minMuslim > 0) n++;
    return n;
  }, [distFilter, pcFilter, partyFilter, marginBand, casteFilter, minObc, minMuslim]);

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

  const lensStats = useMemo((): LegendItem[] => {
    const seats = payload?.seats || [];
    const hasFilteredOut = seats.length > matchingAcSet.size;
    const filteredNote: LegendItem[] = hasFilteredOut
      ? [{ label: `Filtered out (${seats.length - matchingAcSet.size})`, color: "#e8dec8" }]
      : [];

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
      return [
        ...Array.from(counts.entries())
          .sort((a, b) => b[1] - a[1])
          .map(([k, n]) => ({ label: `${k} (${n} seats)`, color: PARTY_COLORS[k] || "#64748b" })),
        ...filteredNote,
      ];
    }
    if (lens === "dominant_caste") {
      const counts = new Map<string, number>();
      for (const s of seats) {
        if (!matchingAcSet.has(s.ac_no)) continue;
        counts.set(s.dominant_caste, (counts.get(s.dominant_caste) || 0) + 1);
      }
      return [
        ...Array.from(counts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 8)
          .map(([k, n]) => ({ label: `${k} (${n} seats)`, color: casteColorMap[k] || "#94a3b8" })),
        ...filteredNote,
      ];
    }

    const NUMERIC_LEGENDS: Record<string, LegendItem[]> = {
      sp_swing_17_22: [
        { label: "Loss (-8% or worse)", color: "#ef4444" },
        { label: "Moderate gain (+5%)", color: "#fde68a" },
        { label: "Strong surge (+18%+)", color: "#16a34a" },
      ],
      bjp_swing_17_22: [
        { label: "Drop (-8% or worse)", color: "#ef4444" },
        { label: "Moderate (+5%)", color: "#fde68a" },
        { label: "Strong gain (+18%+)", color: "#ea580c" },
      ],
      margin_2022: [
        { label: "Razor-thin (< 3%)", color: "#dc2626" },
        { label: "Competitive (~10%)", color: "#f59e0b" },
        { label: "Safe lead (20%+)", color: "#059669" },
      ],
      turnout_2022: [
        { label: "Low (~46%)", color: "#fef3c7" },
        { label: "Medium (~56%)", color: "#d97706" },
        { label: "High (66%+)", color: "#821912" },
      ],
      obc_pct: [
        { label: "Lower OBC (10%)", color: "#ede9fe" },
        { label: "Medium (~22%)", color: "#7c3aed" },
        { label: "High OBC (35%+)", color: "#4c1d95" },
      ],
      muslim_pct: [
        { label: "Lower Muslim (5%)", color: "#e0f2fe" },
        { label: "Medium (~16%)", color: "#0284c7" },
        { label: "High Muslim (28%+)", color: "#0c4a6e" },
      ],
      sc_pct: [
        { label: "Lower SC (2%)", color: "#fef3c7" },
        { label: "Medium (~9%)", color: "#d97706" },
        { label: "High SC (16%+)", color: "#78350f" },
      ],
      general_pct: [
        { label: "Lower General (8%)", color: "#ccfbf1" },
        { label: "Medium (~16%)", color: "#0d9488" },
        { label: "High General (25%+)", color: "#134e4a" },
      ],
      youth_pct: [
        { label: "Lower Youth (7%)", color: "#fee2e2" },
        { label: "Medium (~10%)", color: "#b91c1c" },
        { label: "High Youth (13%+)", color: "#7f1d1d" },
      ],
      females_per_1000m: [
        { label: "Lower (~790/1k)", color: "#ffe4e6" },
        { label: "Balanced (~850/1k)", color: "#e11d48" },
        { label: "Higher (910+/1k)", color: "#881337" },
      ],
    };

    return [...(NUMERIC_LEGENDS[lens] || []), ...filteredNote];
  }, [payload, lens, matchingAcSet, casteColorMap]);

  const getSeatColor = (s: PrayaganchalSeat): string => {
    if (!matchingAcSet.has(s.ac_no)) return "#e8dec8";
    if (lens === "winner_2022") return PARTY_COLORS[s.winner_2022_party] || "#64748b";
    if (lens === "winner_2017") return PARTY_COLORS[s.winner_2017_party] || "#64748b";
    if (lens === "winner_2012") return PARTY_COLORS[s.winner_2012_party] || "#64748b";
    if (lens === "winner_2019_ls") return PARTY_COLORS[s.winner_2019_ls_party] || "#64748b";
    if (lens === "dominant_caste") return casteColorMap[s.dominant_caste] || "#94a3b8";
    if (lens === "sp_swing_17_22") return lerpHex(s.sp_swing_17_22 ?? 0, -8, 18, ["#ef4444", "#fde68a", "#16a34a"]);
    if (lens === "bjp_swing_17_22") return lerpHex(s.bjp_swing_17_22 ?? 0, -8, 18, ["#ef4444", "#fde68a", "#ea580c"]);
    if (lens === "margin_2022") return lerpHex(s.margin_2022_pct, 1, 20, ["#dc2626", "#f59e0b", "#059669"]);
    if (lens === "turnout_2022") return lerpHex(s.turnout_2022_pct, 46, 66, ["#fef3c7", "#d97706", "#821912"]);
    if (lens === "obc_pct") return lerpHex(s.obc_pct, 10, 35, ["#ede9fe", "#7c3aed", "#4c1d95"]);
    if (lens === "muslim_pct") return lerpHex(s.muslim_pct, 5, 28, ["#e0f2fe", "#0284c7", "#0c4a6e"]);
    if (lens === "sc_pct") return lerpHex(s.sc_pct, 2, 16, ["#fef3c7", "#d97706", "#78350f"]);
    if (lens === "general_pct") return lerpHex(s.general_pct, 8, 25, ["#ccfbf1", "#0d9488", "#134e4a"]);
    if (lens === "youth_pct") return lerpHex(s.youth_pct, 7, 13, ["#fee2e2", "#b91c1c", "#7f1d1d"]);
    return lerpHex(s.females_per_1000m, 790, 910, ["#ffe4e6", "#e11d48", "#881337"]);
  };

  const isLeafletMode = mapMode === "road" || mapMode === "satellite";

  useEffect(() => {
    if (isLeafletMode || !mapReady || !payload || !chartRef.current || (isCompact && mobileMode !== "map")) {
      if (chartInstRef.current) {
        chartInstRef.current.dispose();
        chartInstRef.current = null;
      }
      return;
    }
    if (!chartInstRef.current) {
      chartInstRef.current = echarts.init(chartRef.current);
      const ro = new ResizeObserver(() => chartInstRef.current?.resize());
      ro.observe(chartRef.current);
    }
    const chart = chartInstRef.current;

    const isTouchDevice = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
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
          borderColor: isSel ? "#821912" : "#ffffff",
          borderWidth: isSel ? (isCompact ? 2.4 : 2.8) : 1.0,
        },
        label: {
          show: true,
          formatter: () => (mapZoom >= 1.45 || isSel ? `${s.ac_no}\n${s.ac_name}` : `${s.ac_no}`),
          color: matched || isSel ? "#1F1815" : "#94a3b8",
          fontSize: isSel ? (isCompact ? 10 : 10.5) : isCompact ? 8.5 : 9.5,
          fontWeight: isSel ? ("bold" as const) : ("normal" as const),
          lineHeight: 11,
          textBorderColor: "rgba(255,253,248,0.92)",
          textBorderWidth: 2,
        },
      };
    });

    const option: EChartsOption = {
      tooltip: isTouchDevice
        ? { show: false }
        : {
            trigger: "item",
            confine: true,
            backgroundColor: "#1F1815",
            borderColor: "#821912",
            textStyle: { color: "#FFFDF8", fontSize: 12 },
            formatter: (params: unknown) => {
              const p = params as { data?: { seat?: PrayaganchalSeat } };
              const s = p.data?.seat;
              if (!s) return "";
              return `
                <div style="min-width:210px">
                  <div style="font-weight:700;font-size:13px;margin-bottom:3px">${s.ac_no} · ${s.ac_name} (${s.ac_reservation})</div>
                  <div style="color:#E8DBC2;font-size:11px;margin-bottom:6px">${s.district} · LS: ${s.pc_name}</div>
                  <div>2022 Winner: <b>${s.winner_2022_party}</b> (${s.winner_2022_name || "N/A"})</div>
                  <div>Margin: <b>${s.margin_2022_pct}%</b> (${s.margin_2022_votes.toLocaleString("en-IN")} votes) · Turnout: <b>${s.turnout_2022_pct}%</b></div>
                  <div style="margin-top:4px;border-top:1px solid #5C4E45;padding-top:4px">
                    Voters: <b>${s.total_voters.toLocaleString("en-IN")}</b> · Booths: <b>${s.booths_count}</b><br/>
                    Dom. Caste: <b>${s.dominant_caste}</b> · OBC ${s.obc_pct}% · SC ${s.sc_pct}% · Muslim ${s.muslim_pct}%
                  </div>
                  <div style="color:#F6C873;font-size:11px;margin-top:4px">Click polygon to select / deselect for analysis</div>
                </div>
              `;
            },
          },
      series: [
        mapMode === "3d" && webglOk
          ? ({
              type: "map3D",
              map: "prayaganchal",
              boxDepth: 90,
              boxWidth: 115,
              regionHeight: 2.2,
              shading: "lambert",
              viewControl: { distance: 120, alpha: 42, beta: 8 },
              light: { main: { intensity: 1.1, shadow: true }, ambient: { intensity: 0.4 } },
              data: payload.seats.map((s) => {
                const matched = matchingAcSet.has(s.ac_no);
                const isSel = selectedSet.has(s.ac_no);
                const metricH =
                  lens === "turnout_2022"
                    ? s.turnout_2022_pct / 12
                    : lens === "obc_pct"
                      ? s.obc_pct / 8
                      : lens === "muslim_pct"
                        ? s.muslim_pct / 8
                        : lens === "youth_pct"
                          ? s.youth_pct / 3
                          : Math.max(1.2, (s.margin_2022_pct || 4) / 4);
                return {
                  name: String(s.ac_no),
                  value: Number(s.margin_2022_pct || 0),
                  height: isSel ? metricH + 2.5 : matched ? metricH : 1.0,
                  seat: s,
                  itemStyle: {
                    color: getSeatColor(s),
                    opacity: matched || isSel ? 0.95 : 0.35,
                  },
                };
              }),
            } as never)
          : {
              name: "Prayaganchal",
              type: "map",
              map: "prayaganchal",
              // Avoid trapping page scroll on mobile until user explicitly zooms in
              roam: !isTouchDevice || mapZoom > 1.25,
              zoom: mapZoom,
              aspectScale: 0.92,
              emphasis: {
                label: { show: true, color: "#1F1815", fontWeight: "bold" },
                itemStyle: { borderColor: "#821912", borderWidth: 2.2 },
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
  }, [isLeafletMode, mapReady, payload, lens, matchingAcSet, selectedAcs, casteColorMap, isCompact, mobileMode, mapZoom, mapMode, webglOk]);

  const polygonStyleForAc = useMemo(() => {
    const selectedSet = new Set(selectedAcs);
    return (acNo: number): LeafletPolygonStyle => {
      const s = seatByAc.get(acNo);
      if (!s) {
        return { fillColor: "#e8dec8", fillOpacity: 0.2, color: "#821912", weight: 1.2 };
      }
      const matched = matchingAcSet.has(acNo);
      const isSel = selectedSet.has(acNo);
      return {
        fillColor: getSeatColor(s),
        fillOpacity: isSel ? 0.62 : matched ? 0.42 : 0.14,
        color: isSel ? "#821912" : "#ffffff",
        weight: isSel ? 3 : 1.4,
        labelText: `${s.ac_no} · ${s.ac_name}`,
        tooltipHtml: `<div style="min-width:190px"><b>AC ${s.ac_no} · ${s.ac_name} (${s.ac_reservation})</b><br/>${s.district} · LS: ${s.pc_name}<br/>2022 Winner: <b>${s.winner_2022_party}</b> (+${s.margin_2022_pct}%)<br/>Turnout: <b>${s.turnout_2022_pct}%</b> · Top: <b>${s.dominant_caste}</b><br/><span style="color:#821912;font-weight:600">Click polygon to ${isSel ? "remove from" : "add to"} selection</span></div>`,
      };
    };
  }, [seatByAc, matchingAcSet, selectedAcs, lens, casteColorMap]);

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

  const matchingSeatsList = useMemo(() => {
    const q = seatQuery.trim().toLowerCase();
    return (payload?.seats || []).filter((s) => {
      if (!matchingAcSet.has(s.ac_no)) return false;
      if (!q) return true;
      return `${s.ac_no} ${s.ac_name} ${s.district} ${s.pc_name} ${s.winner_2022_party}`.toLowerCase().includes(q);
    });
  }, [payload, matchingAcSet, seatQuery]);

  const resetAllFilters = () => {
    setDistFilter("");
    setPcFilter("");
    setPartyFilter("");
    setMarginBand("");
    setCasteFilter("");
    setMinObc(0);
    setMinMuslim(0);
  };

  const selectCls =
    "w-full rounded-xl border border-[#E2D3B8] bg-white px-3 py-2.5 text-base text-[#1F1815] focus:border-[#821912] focus:outline-none sm:rounded-lg sm:px-2.5 sm:py-1.5 sm:text-xs";

  const filterControls = (
    <>
      <select value={distFilter} onChange={(e) => setDistFilter(e.target.value)} className={selectCls}>
        <option value="">All Districts (6)</option>
        {(payload?.filters.districts || []).map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </select>

      <select value={pcFilter} onChange={(e) => setPcFilter(e.target.value)} className={selectCls}>
        <option value="">All Lok Sabha (8)</option>
        {(payload?.filters.pcs || []).map((p) => (
          <option key={p} value={p}>
            {p}
          </option>
        ))}
      </select>

      <select value={partyFilter} onChange={(e) => setPartyFilter(e.target.value)} className={selectCls}>
        <option value="">All 2022 Winners</option>
        {(payload?.filters.parties_2022 || []).map((p) => (
          <option key={p} value={p}>
            Won by {p}
          </option>
        ))}
      </select>

      <select value={marginBand} onChange={(e) => setMarginBand(e.target.value as typeof marginBand)} className={selectCls}>
        <option value="">All Margins</option>
        <option value="lt3">Razor-Thin (&lt;3%)</option>
        <option value="lt5">Close Seat (&lt;5%)</option>
        <option value="lt10">Competitive (&lt;10%)</option>
        <option value="gt15">Safe Seat (15%+)</option>
      </select>

      <select value={casteFilter} onChange={(e) => setCasteFilter(e.target.value)} className={selectCls}>
        <option value="">All Top Castes</option>
        {(payload?.filters.dominant_castes || []).map((c) => (
          <option key={c} value={c}>
            Top: {c}
          </option>
        ))}
      </select>

      <select value={minObc} onChange={(e) => setMinObc(Number(e.target.value))} className={selectCls}>
        <option value={0}>OBC % (Any)</option>
        <option value={20}>OBC ≥ 20%</option>
        <option value={25}>OBC ≥ 25%</option>
        <option value={30}>OBC ≥ 30%</option>
      </select>

      <select value={minMuslim} onChange={(e) => setMinMuslim(Number(e.target.value))} className={selectCls}>
        <option value={0}>Muslim % (Any)</option>
        <option value={12}>Muslim ≥ 12%</option>
        <option value={15}>Muslim ≥ 15%</option>
        <option value={20}>Muslim ≥ 20%</option>
      </select>
    </>
  );

  if (err) return <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{err}</div>;

  const isFocusedSelected = activeSeat ? selectedAcs.includes(activeSeat.ac_no) : false;

  return (
    <div className="space-y-4">
      {/* Sangam Heritage Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-[#E5D3B3] bg-gradient-to-r from-[#FFFDF8] via-[#FDF5E4] to-[#FAE9CA] shadow-xs">
        <div className="relative z-10 flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center sm:px-6 sm:py-4">
          <div className="max-w-xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-devanagari text-xl font-extrabold tracking-tight text-[#821912] sm:text-2xl">
                प्रयागांचल
              </span>
              <span className="text-sm font-bold uppercase tracking-widest text-[#B45309] sm:text-base">
                Prayaganchal
              </span>
              <span className="rounded-full border border-[#ECCD92] bg-white/90 px-2.5 py-0.5 text-[11px] font-bold text-[#821912]">
                40 Vidhan Sabha Seats
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[#5C4E45] sm:text-[13px]">
              Select <strong>1, 2, 3 or more</strong> constituencies on the boundary map or list, color by election or caste lenses, and enter booth-to-voter analysis.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#5C4E45] sm:justify-end">
            <span className="rounded-lg border border-[#E8DBC2] bg-white/90 px-2.5 py-1">6 Districts</span>
            <span className="rounded-lg border border-[#E8DBC2] bg-white/90 px-2.5 py-1">16,816 Booths</span>
            <span className="rounded-lg border border-[#E8DBC2] bg-white/90 px-2.5 py-1">1.33 Cr Voters</span>
          </div>
        </div>

        <img
          src="/images/prayaganchal-banner.jpg"
          alt="Prayaganchal Sangam Heritage"
          className="pointer-events-none absolute top-0 right-0 hidden h-full w-72 object-cover opacity-35 [mask-image:linear-gradient(to_left,black_30%,transparent)] lg:block xl:w-96 xl:opacity-50"
        />
      </div>

      <Card
        title="Prayaganchal Interactive Boundary Map"
        subtitle="Switch between Clean Boundary, Road Map, Satellite View, and 3D — then click seats to combine them for analysis."
        guide={{
          label: "What does this map do?",
          summary:
            "Shows all 40 Vidhan Sabha constituencies across the 6 districts of Prayaganchal. Use Road Map to inspect towns and highways, Satellite View to see actual terrain and settlements, or Clean Boundary for fast regional comparisons.",
          colors: "Colors change dynamically based on your selected 'Color Map By' lens — the exact key for every color appears right beneath the map.",
          action: "Click any constituency polygon on the map (or tap Seats on mobile) to add or remove it from your selected analysis basket.",
        }}
        rightSlot={
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="inline-flex flex-wrap rounded-lg border border-[#E2D3B8] bg-[#FAF4E8] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setMapMode("boundary")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-bold ${mapMode === "boundary" ? "bg-[#821912] text-white" : "text-[#5C4E45] hover:text-[#1F1815]"}`}
              >
                <MapIcon className="h-3.5 w-3.5" /> Boundary
              </button>
              <button
                type="button"
                onClick={() => setMapMode("road")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-bold ${mapMode === "road" ? "bg-[#821912] text-white" : "text-[#5C4E45] hover:text-[#1F1815]"}`}
              >
                <Navigation className="h-3.5 w-3.5" /> Road
              </button>
              <button
                type="button"
                onClick={() => setMapMode("satellite")}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-bold ${mapMode === "satellite" ? "bg-[#821912] text-white" : "text-[#5C4E45] hover:text-[#1F1815]"}`}
              >
                <Globe className="h-3.5 w-3.5" /> Satellite
              </button>
              {webglOk && !isCompact && (
                <button
                  type="button"
                  onClick={() => setMapMode("3d")}
                  className={`rounded-md px-2.5 py-1 font-bold ${mapMode === "3d" ? "bg-[#821912] text-white" : "text-[#5C4E45] hover:text-[#1F1815]"}`}
                >
                  3D
                </button>
              )}
            </div>

            {!isCompact && (
              <button
                type="button"
                onClick={() => setMapExpanded((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E2D3B8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#5C4E45] hover:border-[#821912]/40 hover:text-[#821912]"
                title={mapExpanded ? "Restore split view" : "Expand map full width"}
              >
                {mapExpanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                {mapExpanded ? "Compact" : "Expand"}
              </button>
            )}

            <div className="hidden items-center gap-1.5 rounded-lg border border-[#E8DBC2] bg-[#FAF4E8] px-2.5 py-1.5 text-xs font-semibold text-[#5C4E45] sm:inline-flex">
              <Layers className="h-3.5 w-3.5 text-[#821912]" />
              Color Map By:
            </div>
            <select
              aria-label="Color Map By"
              value={lens}
              onChange={(e) => setLens(e.target.value as ColorLens)}
              className="min-h-[42px] flex-1 rounded-xl border border-[#DFC79A] bg-[#FDF6E7] px-3 py-2 text-base font-semibold text-[#821912] focus:border-[#821912] focus:outline-none sm:min-h-0 sm:flex-none sm:rounded-lg sm:py-1.5 sm:text-xs"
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
        {/* Mobile Map Toolbar */}
        <div className="mb-3 flex flex-wrap items-center gap-2 xl:hidden">
          <div className="inline-flex rounded-xl border border-[#E8DBC2] bg-[#FAF4E8] p-1">
            <button
              type="button"
              onClick={() => setMobileMode("map")}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition ${
                mobileMode === "map" ? "bg-[#821912] text-white shadow-2xs" : "text-[#5C4E45]"
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" /> Map
            </button>
            <button
              type="button"
              onClick={() => setMobileMode("list")}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition ${
                mobileMode === "list" ? "bg-[#821912] text-white shadow-2xs" : "text-[#5C4E45]"
              }`}
            >
              <List className="h-3.5 w-3.5" /> Seats ({matchingSeatsList.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMapFilterOpen(true)}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#E2D3B8] bg-white px-3 text-xs font-bold text-[#1F1815]"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#821912]" />
            Filters
            {activeFilterCount > 0 && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#821912] px-1 text-[10px] text-white">
                {activeFilterCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSelectedAcs(matchingSeatsList.map((s) => s.ac_no))}
            className="ml-auto inline-flex min-h-[42px] items-center gap-1 rounded-xl bg-[#2D201B] px-3 text-xs font-semibold text-white"
          >
            <CheckSquare className="h-3.5 w-3.5" /> Select All ({matchingSeatsList.length})
          </button>
        </div>

        {/* Desktop 8-Column Filter Strip */}
        <div className="mb-4 hidden grid-cols-8 gap-2.5 rounded-xl border border-[#E8DBC2] bg-[#FAF4E8] p-3 xl:grid">
          {filterControls}
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedAcs(matchingSeatsList.map((s) => s.ac_no))}
              className="flex flex-1 items-center justify-center gap-1 rounded-lg bg-[#2D201B] px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1F1815]"
              title="Select all matching seats"
            >
              <CheckSquare className="h-3.5 w-3.5" /> All ({matchingSeatsList.length})
            </button>
            <button
              type="button"
              onClick={resetAllFilters}
              className="rounded-lg border border-[#E2D3B8] bg-white px-2.5 py-1.5 text-xs text-[#5C4E45] hover:bg-[#FAF5EB]"
              title="Reset map filters"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className={mapExpanded ? "xl:col-span-12" : "xl:col-span-9"}>
            {(!isCompact || mobileMode === "map") && (
              <>
                {isLeafletMode ? (
                  <LeafletMapView
                    baseLayer={mapMode === "satellite" ? "satellite" : "road"}
                    height={isCompact ? 450 : mapExpanded ? 740 : 620}
                    geojsonUrl="/maps/prayaganchal_acs.geojson"
                    polygonStyle={polygonStyleForAc}
                    showPolygonLabels
                    fitBoundsKey={mapMode}
                    onPolygonClick={(id) => {
                      setFocusedAc(id);
                      setSelectedAcs((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
                    }}
                  />
                ) : (
                  <div className="relative overflow-hidden rounded-2xl border border-[#E8DBC2] bg-[#FFFDF9]">
                    {!mapReady && (
                      <div className="flex h-[450px] items-center justify-center text-sm text-[#6E5C4F] sm:h-[620px]">
                        Loading Prayaganchal boundary map...
                      </div>
                    )}

                    {mapReady && (
                      <div className="absolute top-2.5 right-2.5 z-10 flex flex-col gap-1.5">
                        <button
                          type="button"
                          aria-label="Zoom in map"
                          onClick={() => setMapZoom((z) => Math.min(4, Number((z + 0.45).toFixed(2))))}
                          className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2D3B8] bg-white/95 text-[#1F1815] shadow-xs active:bg-[#FDF2DF]"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          aria-label="Zoom out map"
                          onClick={() => setMapZoom((z) => Math.max(1, Number((z - 0.45).toFixed(2))))}
                          className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2D3B8] bg-white/95 text-[#1F1815] shadow-xs active:bg-[#FDF2DF]"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        {mapZoom > 1.2 && (
                          <button
                            type="button"
                            aria-label="Reset map zoom"
                            onClick={() => {
                              setMapZoom(1.15);
                              chartInstRef.current?.dispatchAction({ type: "restore" });
                            }}
                            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#ECCD92] bg-[#FDF6E7] text-[#821912] shadow-xs"
                          >
                            <RotateCcw className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    )}

                    <div
                      ref={chartRef}
                      style={{
                        width: "100%",
                        height: mapReady ? (isCompact ? "450px" : mapExpanded ? "740px" : "620px") : "0px",
                      }}
                    />
                  </div>
                )}

                {isCompact && activeSeat && (
                  <div className="mt-2.5 flex items-center justify-between gap-3 rounded-xl border border-[#E8DBC2] bg-[#FFFDF8] p-3">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-[#1F1815]">
                        AC {activeSeat.ac_no} · {activeSeat.ac_name}
                      </div>
                      <div className="mt-0.5 text-xs text-[#6E5C4F]">
                        {activeSeat.district} · 2022: <strong>{activeSeat.winner_2022_party}</strong> (+{activeSeat.margin_2022_pct}%) · Top: {activeSeat.dominant_caste}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedAcs((prev) =>
                          prev.includes(activeSeat.ac_no) ? prev.filter((x) => x !== activeSeat.ac_no) : [...prev, activeSeat.ac_no],
                        )
                      }
                      className={`inline-flex h-10 shrink-0 items-center gap-1 rounded-xl px-3 text-xs font-bold transition ${
                        isFocusedSelected
                          ? "bg-[#821912] text-white"
                          : "border border-[#821912] bg-white text-[#821912]"
                      }`}
                    >
                      {isFocusedSelected ? (
                        <>
                          <Check className="h-3.5 w-3.5" /> Selected
                        </>
                      ) : (
                        <>+ Select</>
                      )}
                    </button>
                  </div>
                )}

                {lensStats.length > 0 && (
                  <div className="mt-3">
                    <ColorLegend title={LENS_OPTIONS.find((o) => o.key === lens)?.label || "Color Key"} items={lensStats} />
                  </div>
                )}
              </>
            )}

            {/* Mobile Full-Height Searchable Seat Picker */}
            {isCompact && mobileMode === "list" && (
              <div className="space-y-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#7A6657]" />
                  <input
                    type="text"
                    value={seatQuery}
                    onChange={(e) => setSeatQuery(e.target.value)}
                    placeholder="Search constituency, district, or party..."
                    className="w-full rounded-xl border border-[#E2D3B8] bg-white py-2.5 pr-3 pl-9 text-base text-[#1F1815] focus:border-[#821912] focus:outline-none"
                  />
                </div>
                <div className="max-h-[460px] space-y-2 overflow-y-auto pr-0.5">
                  {matchingSeatsList.map((s) => {
                    const isSel = selectedAcs.includes(s.ac_no);
                    return (
                      <button
                        key={s.ac_no}
                        type="button"
                        onClick={() => {
                          setFocusedAc(s.ac_no);
                          setSelectedAcs((prev) => (prev.includes(s.ac_no) ? prev.filter((x) => x !== s.ac_no) : [...prev, s.ac_no]));
                        }}
                        className={`flex min-h-[54px] w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition ${
                          isSel
                            ? "border-[#821912] bg-[#FDF2DF]"
                            : "border-[#E8DBC2] bg-white active:bg-[#FAF4E8]"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-bold text-[#1F1815]">
                            {s.ac_no} · {s.ac_name} <span className="text-xs font-normal text-[#6E5C4F]">({s.ac_reservation})</span>
                          </div>
                          <div className="mt-0.5 text-xs text-[#6E5C4F]">
                            {s.district} · Top: {s.dominant_caste} · Margin {s.margin_2022_pct}%
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span
                            className="rounded-md px-2 py-0.5 text-[11px] font-bold text-white"
                            style={{ backgroundColor: PARTY_COLORS[s.winner_2022_party] || "#64748b" }}
                          >
                            {s.winner_2022_party}
                          </span>
                          <span
                            className={`flex h-6 w-6 items-center justify-center rounded-full border ${
                              isSel ? "border-[#821912] bg-[#821912] text-white" : "border-[#D6C5A7] bg-white"
                            }`}
                          >
                            {isSel && <Check className="h-3.5 w-3.5" />}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Right Panel: Selected Basket + Snapshot + Matching List */}
          <div className={mapExpanded ? "grid grid-cols-1 gap-4 md:grid-cols-2 xl:col-span-12" : "flex flex-col gap-4 xl:col-span-3"}>
            <div className="rounded-2xl border border-[#ECCD92] bg-[#FDF6E7] p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[#821912]">
                  Selected for Analysis ({selectedAcs.length})
                </span>
                {selectedAcs.length > 0 && (
                  <button type="button" onClick={() => setSelectedAcs([])} className="text-xs font-semibold text-[#821912] hover:underline">
                    Clear all
                  </button>
                )}
              </div>

              {selectedAcs.length === 0 ? (
                <p className="mt-2 text-xs leading-relaxed text-[#5C4E45]">
                  Tap any <b>1, 2, 3 or more</b> constituencies on the Prayaganchal map (or in the list) to combine them into your analysis workspace.
                </p>
              ) : (
                <>
                  <div className="mt-2.5 flex max-h-32 flex-wrap gap-1.5 overflow-auto">
                    {selectedAcs.map((id) => {
                      const s = seatByAc.get(id);
                      return (
                        <span
                          key={id}
                          className="inline-flex items-center gap-1 rounded-full border border-[#DFC79A] bg-white py-1 pr-1.5 pl-2.5 text-xs font-semibold text-[#1F1815]"
                        >
                          {id} · {s?.ac_name || `AC ${id}`}
                          <button
                            type="button"
                            aria-label={`Remove AC ${id}`}
                            onClick={() => setSelectedAcs((prev) => prev.filter((x) => x !== id))}
                            className="flex h-5 w-5 items-center justify-center rounded-full text-[#7A6657] hover:bg-[#FAF5EB] hover:text-[#821912]"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      );
                    })}
                  </div>
                  <div className="mt-3 rounded-xl border border-[#EFE1C6] bg-white/90 px-3 py-2 text-xs text-[#4A3B32]">
                    <b>{selectedSummary.voters.toLocaleString("en-IN")}</b> voters across <b>{selectedSummary.booths.toLocaleString("en-IN")}</b> booths ({selectedSummary.districts.join(", ")})
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onEnterAnalysis(selectedAcs, "overview")}
                      className="col-span-2 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#821912] px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#6A130D]"
                    >
                      Enter Analysis ({selectedAcs.length} Seat{selectedAcs.length === 1 ? "" : "s"}) <ArrowRight className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onEnterAnalysis(selectedAcs, "elections")}
                      className="min-h-[40px] rounded-xl border border-[#E2D3B8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#2D201B] hover:bg-[#FAF5EB]"
                    >
                      Form 20 History
                    </button>
                    <button
                      type="button"
                      onClick={() => onEnterAnalysis(selectedAcs, "arjun")}
                      className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl border border-[#E2D3B8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#2D201B] hover:bg-[#FAF5EB]"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-[#D97706]" /> Ask Arjun AI
                    </button>
                  </div>
                </>
              )}
            </div>

            {activeSeat && (
              <div className="rounded-2xl border border-[#E8DBC2] bg-white p-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#B45309]">Seat Snapshot</div>
                <div className="mt-0.5 text-sm font-bold text-[#1F1815]">
                  AC {activeSeat.ac_no} · {activeSeat.ac_name} ({activeSeat.ac_reservation})
                </div>
                <div className="text-xs text-[#6E5C4F]">
                  {activeSeat.district} · Lok Sabha: {activeSeat.pc_name}
                </div>
                <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div className="rounded-xl bg-[#FAF4E8] p-2.5">
                    <div className="text-[#7A6657]">2022 Winner</div>
                    <div className="font-bold text-[#1F1815]">{activeSeat.winner_2022_party} (+{activeSeat.margin_2022_pct}%)</div>
                  </div>
                  <div className="rounded-xl bg-[#FAF4E8] p-2.5">
                    <div className="text-[#7A6657]">Voters &amp; Booths</div>
                    <div className="font-bold text-[#1F1815]">{activeSeat.total_voters.toLocaleString("en-IN")} · {activeSeat.booths_count}</div>
                  </div>
                  <div className="rounded-xl bg-[#FAF4E8] p-2.5">
                    <div className="text-[#7A6657]">Top Caste / OBC</div>
                    <div className="font-bold text-[#1F1815]">{activeSeat.dominant_caste} · {activeSeat.obc_pct}% OBC</div>
                  </div>
                  <div className="rounded-xl bg-[#FAF4E8] p-2.5">
                    <div className="text-[#7A6657]">Muslim / SC Share</div>
                    <div className="font-bold text-[#1F1815]">{activeSeat.muslim_pct}% M · {activeSeat.sc_pct}% SC</div>
                  </div>
                </div>
              </div>
            )}

            <div className="hidden rounded-2xl border border-[#E8DBC2] bg-white p-3 xl:block">
              <div className="mb-2 flex items-center justify-between px-1 text-xs font-semibold text-[#5C4E45]">
                <span>Matching Seats ({matchingSeatsList.length})</span>
                <span className="text-[11px] font-normal text-[#7A6657]">Click to toggle</span>
              </div>
              <div className="max-h-52 space-y-1 overflow-auto pr-1">
                {matchingSeatsList.map((s) => {
                  const isSel = selectedAcs.includes(s.ac_no);
                  return (
                    <button
                      key={s.ac_no}
                      type="button"
                      onClick={() => {
                        setFocusedAc(s.ac_no);
                        setSelectedAcs((prev) => (prev.includes(s.ac_no) ? prev.filter((x) => x !== s.ac_no) : [...prev, s.ac_no]));
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                        isSel ? "bg-[#FDF2DF] font-semibold text-[#821912]" : "text-[#2D201B] hover:bg-[#FAF4E8]"
                      }`}
                    >
                      <span>
                        {s.ac_no} · {s.ac_name} <span className="text-[#7A6657]">({s.district})</span>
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

      {/* Mobile Floating Enter Analysis Bar when seats are selected */}
      {selectedAcs.length > 0 && (
        <div className="fixed right-3 bottom-[calc(64px+env(safe-area-inset-bottom))] left-3 z-20 flex items-center justify-between gap-2.5 rounded-2xl border border-[#DFC79A] bg-[#1F1815]/95 px-3.5 py-2.5 text-white shadow-xl backdrop-blur xl:hidden">
          <div className="min-w-0">
            <div className="text-xs font-bold text-[#F6C873]">
              {selectedAcs.length} Seat{selectedAcs.length === 1 ? "" : "s"} Selected
            </div>
            <div className="truncate text-[11px] text-[#E8DBC2]">
              {selectedSummary.voters.toLocaleString("en-IN")} voters · {selectedSummary.booths.toLocaleString("en-IN")} booths
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedAcs([])}
              aria-label="Clear selection"
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-[#E8DBC2]"
            >
              <X className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onEnterAnalysis(selectedAcs, "overview")}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#821912] px-3.5 text-xs font-bold text-white shadow-xs"
            >
              Enter Analysis <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Mobile Map Filters Sheet */}
      <MobileSheet
        open={mapFilterOpen}
        onClose={() => setMapFilterOpen(false)}
        title="Filter Prayaganchal Map"
        subtitle={`Showing ${matchingSeatsList.length} of 40 constituencies`}
        footer={
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#E2D3B8] bg-[#FAF5EB] px-4 text-sm font-semibold text-[#4A3B32]"
            >
              <RotateCcw className="h-4 w-4" /> Reset
            </button>
            <button
              type="button"
              onClick={() => setMapFilterOpen(false)}
              className="min-h-[44px] flex-1 rounded-xl bg-[#821912] px-4 text-sm font-bold text-white"
            >
              Show {matchingSeatsList.length} Seats
            </button>
          </div>
        }
      >
        <div className="space-y-2.5">{filterControls}</div>
      </MobileSheet>
    </div>
  );
}
