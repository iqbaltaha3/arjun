import { useEffect, useMemo, useRef, useState } from "react";
import * as echarts from "echarts";
import { Search, MapPin, Box, Layers, Grid2X2, ScatterChart, Home, Users, X, Navigation, Globe, Maximize2, Minimize2 } from "lucide-react";
import { apiGet, toQueryParams } from "../api/client";
import { BoothVoterListPanel } from "../components/BoothVoterListPanel";
import { EChartBox, hasWebGLSupport, useIsCompactViewport } from "../components/EChartCard";
import { LeafletMapView, type LeafletPointItem, type LeafletPolygonStyle } from "../components/LeafletMapView";
import { Card, ColorLegend, KpiCard, MobileSheet, SimpleTable, type LegendItem } from "../components/UiParts";
import type { GlobalFilters, ViewKey } from "../types";

interface BoothPoint {
  ac_no: number;
  ac_name: string;
  district: string;
  part_no: number;
  polling_station_name: string;
  tehsil: string;
  block: string;
  panchayat: string;
  ward: string;
  pin_code: string;
  urban_rural: string;
  total_voters: number;
  females_per_1000m: number;
  youth_18_25_pct: number;
  senior_60_plus_pct: number;
  hindu_pct: number;
  muslim_pct: number;
  obc_pct: number;
  sc_pct: number;
  general_pct: number;
  caste_coverage_pct: number;
  dominant_caste: string;
  avg_household_size: number;
  enp_index: number;
  lat: number | null;
  lon: number | null;
  cluster_lat: number | null;
  cluster_lon: number | null;
  coord_source: string | null;
  winner_party: string | null;
  winner_pct: number | null;
  runner_up_party: string | null;
  margin_pct: number | null;
  margin_votes: number | null;
  turnout_pct: number | null;
  swing_pct: number | null;
  top_3_castes?: string;
  unique_households?: number;
  avg_age?: number;
  polling_station_address?: string;
  [key: string]: unknown;
}

interface ClusterRow {
  cluster_name: string;
  ac_no: number;
  ac_name: string;
  district: string;
  booths: number;
  voters: number;
  lat: number | null;
  lon: number | null;
  muslim_pct: number;
  obc_pct: number;
  sc_pct: number;
  youth_pct: number;
  avg_turnout_pct: number | null;
  avg_margin_pct: number | null;
  sample_winner_party: string | null;
  sample_dominant_caste: string | null;
}

interface BoothDetailResponse {
  booth: BoothPoint;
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
    margin_pct: number;
  }[];
  ac_benchmarks: {
    youth_18_25_pct: number;
    female_ratio_pct: number;
    caste_coverage_pct: number;
    avg_household_size: number;
    enp_index: number;
    turnout_2022_pct: number;
  };
}

type StudioMode = "geo" | "treemap" | "scatter2d" | "cube3d" | "skyline3d";
type ColorLens = "winner_party" | "margin_pct" | "turnout_pct" | "swing_pct" | "obc_pct" | "muslim_pct" | "sc_pct" | "youth_18_25_pct" | "dominant_caste";

const PARTY_COLORS: Record<string, string> = {
  BJP: "#ea580c",
  SP: "#dc2626",
  BSP: "#2563eb",
  INC: "#0284c7",
  "AD(S)": "#d97706",
  AD: "#d97706",
  SBSP: "#ca8a04",
  NISHAD: "#9333ea",
  JDL: "#6d28d9",
  IND: "#475569",
};

const CASTE_PALETTE = ["#821912", "#2563eb", "#0d9488", "#d97706", "#7c3aed", "#0284c7", "#65a30d", "#db2777"];

const SORT_OPTIONS = [
  { value: "total_voters", label: "Largest Booths (Voters)" },
  { value: "margin_pct", label: "Tightest 2022 Margin %" },
  { value: "turnout_pct", label: "Turnout % (2022)" },
  { value: "youth_18_25_pct", label: "Highest Youth Share (%)" },
  { value: "muslim_pct", label: "Highest Muslim Share (%)" },
  { value: "obc_pct", label: "Highest OBC Share (%)" },
  { value: "sc_pct", label: "Highest SC Share (%)" },
  { value: "general_pct", label: "Highest General Share (%)" },
  { value: "enp_index", label: "Most Diverse Castes (ENP)" },
  { value: "part_no", label: "Booth Number (Ascending)" },
];

const AXIS_METRICS: { key: keyof BoothPoint; label: string }[] = [
  { key: "turnout_pct", label: "2022 Turnout %" },
  { key: "margin_pct", label: "2022 Margin %" },
  { key: "swing_pct", label: "SP Swing 17→22 (%)" },
  { key: "obc_pct", label: "OBC Share %" },
  { key: "muslim_pct", label: "Muslim Share %" },
  { key: "sc_pct", label: "SC Share %" },
  { key: "youth_18_25_pct", label: "Youth (18–25) %" },
  { key: "avg_household_size", label: "Avg Family Size" },
  { key: "enp_index", label: "Caste Diversity (ENP)" },
];

function casteColor(caste: string): string {
  const c = String(caste || "");
  let hash = 0;
  for (let i = 0; i < c.length; i++) hash = (hash * 31 + c.charCodeAt(i)) | 0;
  return CASTE_PALETTE[Math.abs(hash) % CASTE_PALETTE.length];
}

function metricColor(b: BoothPoint, lens: ColorLens): string {
  if (lens === "winner_party") {
    const p = String(b.winner_party || "").toUpperCase();
    return PARTY_COLORS[p] || "#64748b";
  }
  if (lens === "dominant_caste") {
    return casteColor(String(b.dominant_caste || ""));
  }
  const v = Number(b[lens] ?? 0);
  if (lens === "margin_pct") return v <= 3 ? "#dc2626" : v <= 8 ? "#f59e0b" : v <= 18 ? "#0d9488" : "#15803d";
  if (lens === "swing_pct") return v >= 10 ? "#15803d" : v >= 2 ? "#0d9488" : v <= -5 ? "#dc2626" : "#d97706";
  if (lens === "turnout_pct") return v >= 62 ? "#821912" : v >= 55 ? "#d97706" : v >= 48 ? "#0284c7" : "#64748b";
  if (lens === "youth_18_25_pct") return v >= 15 ? "#821912" : v >= 11 ? "#d97706" : v >= 8 ? "#0284c7" : "#64748b";
  if (lens === "sc_pct" || lens === "muslim_pct") return v >= 30 ? "#821912" : v >= 18 ? "#d97706" : v >= 8 ? "#0284c7" : "#64748b";
  return v >= 45 ? "#821912" : v >= 28 ? "#d97706" : v >= 15 ? "#0284c7" : "#64748b";
}

export function BoothExplorerPage({
  filters,
  onChangeFilters,
  onNavigate,
}: {
  filters: GlobalFilters;
  onChangeFilters: (next: GlobalFilters) => void;
  onNavigate: (v: ViewKey) => void;
}) {
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState("total_voters");
  const [order, setOrder] = useState<"desc" | "asc">("desc");
  const [booths, setBooths] = useState<BoothPoint[]>([]);
  const [totalMatching, setTotalMatching] = useState(0);
  const [analyticsPoints, setAnalyticsPoints] = useState<BoothPoint[]>([]);
  const [clusters, setClusters] = useState<ClusterRow[]>([]);
  const [clusterLevel, setClusterLevel] = useState<"block" | "pin_code" | "panchayat">("pin_code");
  const [medians, setMedians] = useState({ turnout_pct: 58, margin_pct: 12, obc_pct: 25, muslim_pct: 14, youth_pct: 14 });
  const [geoReady, setGeoReady] = useState(false);

  const [studioMode, setStudioMode] = useState<StudioMode>("geo");
  const [geoBaseLayer, setGeoBaseLayer] = useState<"boundary" | "road" | "satellite">("boundary");
  const [mapExpanded, setMapExpanded] = useState(false);
  const [geoGranularity, setGeoGranularity] = useState<"booths" | "clusters">("booths");
  const [colorLens, setColorLens] = useState<ColorLens>("winner_party");
  const [xMetric, setXMetric] = useState<keyof BoothPoint>("turnout_pct");
  const [yMetric, setYMetric] = useState<keyof BoothPoint>("margin_pct");
  const [zMetric, setZMetric] = useState<keyof BoothPoint>("obc_pct");
  const [brushedBoothKeys, setBrushedBoothKeys] = useState<Set<string> | null>(null);

  const [selected, setSelected] = useState<{ ac_no: number; part_no: number } | null>(null);
  const [detail, setDetail] = useState<BoothDetailResponse | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const reportCardRef = useRef<HTMLDivElement | null>(null);
  const pendingScrollRef = useRef(false);

  const selectBoothAndReveal = (acNo: number, partNo: number) => {
    const sameBooth = selected?.ac_no === acNo && selected?.part_no === partNo;
    if (window.innerWidth < 1024) {
      setMobileDetailOpen(true);
    } else if (sameBooth && reportCardRef.current) {
      reportCardRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    } else {
      pendingScrollRef.current = true;
    }
    setSelected({ ac_no: acNo, part_no: partNo });
  };

  const compact = useIsCompactViewport(640);
  const webglOk = useMemo(() => hasWebGLSupport(), []);

  useEffect(() => {
    let ok = true;
    fetch("/maps/prayaganchal_acs.geojson")
      .then((r) => r.json())
      .then((gj) => {
        if (!ok) return;
        echarts.registerMap("prayaganchal", gj as Parameters<typeof echarts.registerMap>[1]);
        setGeoReady(true);
      })
      .catch(() => {});
    return () => {
      ok = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setBrushedBoothKeys(null);
    const actualOrder = sortBy === "part_no" || sortBy === "margin_pct" ? "asc" : order;
    const qsList = toQueryParams(filters, { search: search.trim(), sort_by: sortBy, order: actualOrder, limit: 250 }, { boothOnly: true });
    const qsAnalytics = toQueryParams(filters, { search: search.trim(), year: filters.election_year ?? 2022, compare_year: 2017, swing_party: "SP", limit: 3000 }, { boothOnly: true });
    const qsClusters = toQueryParams(filters, { level: clusterLevel, year: filters.election_year ?? 2022 }, { boothOnly: true });

    Promise.all([
      apiGet<{ total_matching: number; booths: BoothPoint[] }>(`/api/booths${qsList}`),
      apiGet<{ booths: BoothPoint[]; medians: typeof medians }>(`/api/booths/analytics${qsAnalytics}`),
      apiGet<{ clusters: ClusterRow[] }>(`/api/booths/clusters${qsClusters}`),
    ])
      .then(([listRes, anRes, clRes]) => {
        if (!active) return;
        setTotalMatching(listRes.total_matching);
        setBooths(listRes.booths);
        setAnalyticsPoints(anRes.booths);
        setMedians(anRes.medians);
        setClusters(clRes.clusters);
        if (filters.ac_no !== undefined && filters.part_no !== undefined) {
          setSelected({ ac_no: filters.ac_no, part_no: filters.part_no });
        } else if (listRes.booths.length > 0 && !selected) {
          setSelected({ ac_no: listRes.booths[0].ac_no, part_no: listRes.booths[0].part_no });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters, search, sortBy, order, clusterLevel]);

  useEffect(() => {
    if (!selected) return;
    let active = true;
    apiGet<BoothDetailResponse>(`/api/booths/${selected.ac_no}/${selected.part_no}`)
      .then((res) => {
        if (!active) return;
        setDetail(res);
        if (pendingScrollRef.current) {
          pendingScrollRef.current = false;
          window.setTimeout(() => {
            reportCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          }, 80);
        }
      })
      .catch(() => {
        if (active) setDetail(null);
      });
    return () => {
      active = false;
    };
  }, [selected]);

  const effectiveGeoMode = analyticsPoints.length > 1800 && geoGranularity === "booths" ? "clusters" : geoGranularity;

  const colorLegendItems = useMemo((): LegendItem[] => {
    if (studioMode === "treemap" || (studioMode === "geo" && effectiveGeoMode === "clusters")) {
      const partyCounts = new Map<string, number>();
      for (const c of clusters) {
        const p = String(c.sample_winner_party || "Other").toUpperCase();
        partyCounts.set(p, (partyCounts.get(p) || 0) + 1);
      }
      return Array.from(partyCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 7)
        .map(([p, n]) => ({ label: `${p} (${n} clusters)`, color: PARTY_COLORS[p] || "#821912" }));
    }

    if (colorLens === "winner_party") {
      const counts = new Map<string, number>();
      for (const b of analyticsPoints) {
        const p = String(b.winner_party || "N/A").toUpperCase();
        counts.set(p, (counts.get(p) || 0) + 1);
      }
      return Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 7)
        .map(([p, n]) => ({ label: `${p} (${n})`, color: PARTY_COLORS[p] || "#64748b" }));
    }
    if (colorLens === "dominant_caste") {
      const counts = new Map<string, number>();
      for (const b of analyticsPoints) {
        const c = String(b.dominant_caste || "Unknown");
        counts.set(c, (counts.get(c) || 0) + 1);
      }
      return Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([c, n]) => ({ label: `${c} (${n})`, color: casteColor(c) }));
    }
    if (colorLens === "margin_pct") {
      return [
        { label: "Razor-thin (≤ 3%)", color: "#dc2626" },
        { label: "Tight (3–8%)", color: "#f59e0b" },
        { label: "Moderate (8–18%)", color: "#0d9488" },
        { label: "Safe (18%+)", color: "#15803d" },
      ];
    }
    if (colorLens === "swing_pct") {
      return [
        { label: "Loss (≤ -5%)", color: "#dc2626" },
        { label: "Flat (-5% to +2%)", color: "#d97706" },
        { label: "Gain (+2% to +10%)", color: "#0d9488" },
        { label: "Surge (+10%+)", color: "#15803d" },
      ];
    }
    if (colorLens === "turnout_pct") {
      return [
        { label: "Low (< 48%)", color: "#64748b" },
        { label: "Moderate (48–55%)", color: "#0284c7" },
        { label: "Active (55–62%)", color: "#d97706" },
        { label: "High Turnout (62%+)", color: "#821912" },
      ];
    }
    if (colorLens === "youth_18_25_pct") {
      return [
        { label: "Low (< 8%)", color: "#64748b" },
        { label: "Moderate (8–11%)", color: "#0284c7" },
        { label: "Elevated (11–15%)", color: "#d97706" },
        { label: "Youth-Heavy (15%+)", color: "#821912" },
      ];
    }
    if (colorLens === "sc_pct" || colorLens === "muslim_pct") {
      return [
        { label: "< 8%", color: "#64748b" },
        { label: "8–18%", color: "#0284c7" },
        { label: "18–30%", color: "#d97706" },
        { label: "30%+", color: "#821912" },
      ];
    }
    return [
      { label: "< 15%", color: "#64748b" },
      { label: "15–28%", color: "#0284c7" },
      { label: "28–45%", color: "#d97706" },
      { label: "45%+", color: "#821912" },
    ];
  }, [studioMode, effectiveGeoMode, clusters, colorLens, analyticsPoints]);

  const applyClusterFilter = (c: ClusterRow) => {
    if (clusterLevel === "pin_code" && /^\d{6}$/.test(c.cluster_name)) {
      onChangeFilters({ ...filters, pin_codes: [c.cluster_name] });
    } else if (clusterLevel === "block") {
      onChangeFilters({ ...filters, blocks: [c.cluster_name] });
    } else {
      setSearch(c.cluster_name);
    }
  };

  const leafletPoints = useMemo((): LeafletPointItem[] => {
    if (studioMode !== "geo" || geoBaseLayer === "boundary") return [];
    if (effectiveGeoMode === "clusters") {
      return clusters
        .filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lon))
        .map((c) => ({
          id: `cl-${c.ac_no}-${c.cluster_name}`,
          lat: Number(c.lat),
          lon: Number(c.lon),
          color: c.sample_winner_party ? PARTY_COLORS[c.sample_winner_party.toUpperCase()] || "#821912" : "#821912",
          radius: Math.max(8, Math.min(20, Math.sqrt(c.booths) * 2.8)),
          label: `${c.cluster_name} (${c.booths})`,
          showLabel: clusters.length <= 35,
          tooltipHtml: `<b>${c.cluster_name}</b> (${c.ac_name})<br/>${c.booths} booths · ${c.voters.toLocaleString("en-IN")} voters<br/>OBC ${c.obc_pct}% · Muslim ${c.muslim_pct}% · Youth ${c.youth_pct}%<br/>Avg Margin ${c.avg_margin_pct ?? "-"}% · Turnout ${c.avg_turnout_pct ?? "-"}%<br/><span style="color:#821912;font-weight:600">Click to filter this ${clusterLevel.replace("_", " ")}</span>`,
          onClick: () => applyClusterFilter(c),
        }));
    }
    const pts = analyticsPoints.filter((b) => Number.isFinite(b.lat) && Number.isFinite(b.lon));
    return pts.map((b) => {
      const isSel = selected?.ac_no === b.ac_no && selected?.part_no === b.part_no;
      return {
        id: `b-${b.ac_no}-${b.part_no}`,
        lat: Number(b.lat),
        lon: Number(b.lon),
        color: metricColor(b, colorLens),
        radius: isSel ? 10 : Math.max(5.5, Math.min(10, Math.sqrt(b.total_voters) * 0.24)),
        label: isSel ? `#${b.part_no} ${b.polling_station_name.slice(0, 20)}` : `#${b.part_no}`,
        showLabel: isSel || pts.length <= 45,
        tooltipHtml: `<b>AC ${b.ac_no} (${b.ac_name}) · Booth #${b.part_no}</b><br/>${b.polling_station_name}<br/>PIN: ${b.pin_code || "N/A"} · Block: ${b.block || "Urban"}<br/>Voters: <b>${b.total_voters.toLocaleString("en-IN")}</b> · Top Caste: <b>${b.dominant_caste}</b><br/>OBC ${b.obc_pct}% · Muslim ${b.muslim_pct}% · Youth ${b.youth_18_25_pct}%<br/>2022: <b>${b.winner_party || "-"}</b> (Margin ${b.margin_pct ?? "-"}%, Turnout ${b.turnout_pct ?? "-"}%)<br/><span style="color:#821912;font-weight:600">Click pin for full Booth Report Card & Voter List</span>`,
        onClick: () => selectBoothAndReveal(b.ac_no, b.part_no),
      };
    });
  }, [studioMode, geoBaseLayer, effectiveGeoMode, clusters, analyticsPoints, selected, colorLens, clusterLevel, filters]);

  const leafletAcStyle = useMemo(() => {
    const scopedAcs = new Set(analyticsPoints.map((b) => b.ac_no));
    return (acNo: number): LeafletPolygonStyle => {
      const inScope = scopedAcs.size === 0 || scopedAcs.has(acNo);
      return {
        fillColor: inScope ? "#FBF3E4" : "#E5D8C0",
        fillOpacity: inScope ? 0.14 : 0.04,
        color: inScope ? "#821912" : "#B8A58B",
        weight: inScope ? 2 : 0.9,
      };
    };
  }, [analyticsPoints]);

  const studioOption = useMemo<Record<string, unknown>>(() => {
    if (studioMode === "geo") {
      if (!geoReady) return {};
      const pts = effectiveGeoMode === "clusters"
        ? clusters
            .filter((c) => c.lat && c.lon)
            .map((c) => ({
              name: `${c.cluster_name} (${c.ac_name})`,
              value: [c.lon, c.lat, c.voters],
              cluster: c,
              symbolSize: Math.max(9, Math.min(34, Math.sqrt(c.booths) * 4.5)),
              itemStyle: { color: c.sample_winner_party ? PARTY_COLORS[c.sample_winner_party.toUpperCase()] || "#821912" : "#821912", opacity: 0.85, borderColor: "#FFFDF8", borderWidth: 1.5 },
            }))
        : analyticsPoints
            .filter((b) => b.lat && b.lon)
            .map((b) => {
              const isSel = selected?.ac_no === b.ac_no && selected?.part_no === b.part_no;
              return {
                name: `AC ${b.ac_no} Booth #${b.part_no} · ${b.polling_station_name}`,
                value: [b.lon, b.lat, b.total_voters],
                booth: b,
                symbolSize: isSel ? 16 : Math.max(6, Math.min(14, Math.sqrt(b.total_voters) * 0.34)),
                label: {
                  show: isSel || analyticsPoints.length <= 50,
                  formatter: () => `#${b.part_no}`,
                  position: "top",
                  fontSize: 9.5,
                  fontWeight: "bold",
                  color: "#1F1815",
                  textBorderColor: "#FFFDF8",
                  textBorderWidth: 2,
                },
                itemStyle: {
                  color: metricColor(b, colorLens),
                  borderColor: isSel ? "#1F1815" : "#FFFDF8",
                  borderWidth: isSel ? 2.5 : 0.8,
                  opacity: 0.88,
                },
              };
            });

      const scopedAcs = new Set(analyticsPoints.map((b) => b.ac_no));
      const regions = Array.from(scopedAcs).map((ac) => ({
        name: String(ac),
        itemStyle: { areaColor: "#FBF3E4", borderColor: "#821912", borderWidth: 1.2 },
      }));

      return {
        tooltip: {
          trigger: "item",
          formatter: (p: { data?: { booth?: BoothPoint; cluster?: ClusterRow } }) => {
            const b = p.data?.booth;
            if (b) {
              return `<b>AC ${b.ac_no} (${b.ac_name}) · Booth #${b.part_no}</b><br/>${b.polling_station_name}<br/>PIN: ${b.pin_code || "N/A"} · Block: ${b.block || "Urban"}<br/>Voters: ${b.total_voters.toLocaleString("en-IN")} | Top Caste: ${b.dominant_caste}<br/>OBC ${b.obc_pct}% · Muslim ${b.muslim_pct}% · Youth ${b.youth_18_25_pct}%<br/>2022: ${b.winner_party || "-"} (Margin ${b.margin_pct ?? "-"}%, Turnout ${b.turnout_pct ?? "-"}%)`;
            }
            const c = p.data?.cluster;
            if (c) {
              return `<b>${c.cluster_name}</b> (${c.ac_name})<br/>${c.booths} booths · ${c.voters.toLocaleString("en-IN")} voters<br/>OBC ${c.obc_pct}% · Muslim ${c.muslim_pct}% · Youth ${c.youth_pct}%<br/>Avg Margin ${c.avg_margin_pct ?? "-"}% · Turnout ${c.avg_turnout_pct ?? "-"}%<br/><i>Tap to filter by this ${clusterLevel}</i>`;
            }
            return "";
          },
        },
        geo: {
          map: "prayaganchal",
          roam: true,
          zoom: scopedAcs.size <= 3 && scopedAcs.size > 0 ? 3.2 : 1.15,
          center: pts.length > 0 && scopedAcs.size <= 4
            ? [
                pts.reduce((s, p) => s + Number(p.value[0]), 0) / pts.length,
                pts.reduce((s, p) => s + Number(p.value[1]), 0) / pts.length,
              ]
            : undefined,
          itemStyle: { areaColor: "#F5ECE0", borderColor: "#CBB592", borderWidth: 0.9 },
          emphasis: { itemStyle: { areaColor: "#F8E5C2" }, label: { show: false } },
          regions,
        },
        series: [{ name: "Booths", type: "scatter", coordinateSystem: "geo", data: pts }],
      };
    }

    if (studioMode === "treemap") {
      return {
        tooltip: {
          formatter: (p: { name: string; value: number; data?: { extra?: string } }) =>
            `<b>${p.name}</b><br/>Voters: ${Number(p.value || 0).toLocaleString("en-IN")}${p.data?.extra ? `<br/>${p.data.extra}` : ""}`,
        },
        series: [
          {
            type: "treemap",
            roam: false,
            nodeClick: false,
            breadcrumb: { show: false },
            label: {
              show: true,
              formatter: "{b}\n{c} voters",
              fontSize: 11,
              fontWeight: "bold",
              color: "#FFFDF8",
            },
            itemStyle: { borderColor: "#FFFDF8", borderWidth: 1.5, gapWidth: 1.5 },
            data: clusters.slice(0, 45).map((c, idx) => ({
              name: c.cluster_name,
              value: c.voters,
              cluster: c,
              extra: `${c.booths} booths · OBC ${c.obc_pct}% · Muslim ${c.muslim_pct}% · Margin ${c.avg_margin_pct ?? "-"}%<br/><i>Click tile to filter this ${clusterLevel.replace("_", " ")}</i>`,
              itemStyle: {
                color: c.sample_winner_party ? PARTY_COLORS[c.sample_winner_party.toUpperCase()] || CASTE_PALETTE[idx % CASTE_PALETTE.length] : CASTE_PALETTE[idx % CASTE_PALETTE.length],
              },
            })),
          },
        ],
      };
    }

    if (studioMode === "scatter2d") {
      const xLbl = AXIS_METRICS.find((m) => m.key === xMetric)?.label || String(xMetric);
      const yLbl = AXIS_METRICS.find((m) => m.key === yMetric)?.label || String(yMetric);
      return {
        toolbox: { right: 8, feature: { brush: { type: ["rect", "clear"] } } },
        brush: { toolbox: ["rect", "clear"], xAxisIndex: 0, yAxisIndex: 0 },
        tooltip: {
          trigger: "item",
          formatter: (p: { data?: { booth?: BoothPoint } }) => {
            const b = p.data?.booth;
            return b
              ? `<b>AC ${b.ac_no} Booth #${b.part_no}</b><br/>${b.polling_station_name}<br/>${xLbl}: <b>${b[xMetric] ?? 0}</b> | ${yLbl}: <b>${b[yMetric] ?? 0}</b><br/>Voters: ${b.total_voters} · Top Caste: ${b.dominant_caste} · Winner: ${b.winner_party || "-"}`
              : "";
          },
        },
        grid: { left: 32, right: 24, top: 44, bottom: 40, containLabel: true },
        xAxis: { type: "value", name: xLbl, nameLocation: "middle", nameGap: 28, nameTextStyle: { color: "#2D201B", fontWeight: 700, fontSize: 11.5 }, splitLine: { lineStyle: { color: "#F4ECDC" } } },
        yAxis: { type: "value", name: yLbl, nameLocation: "middle", nameGap: 44, nameTextStyle: { color: "#2D201B", fontWeight: 700, fontSize: 11.5 }, splitLine: { lineStyle: { color: "#F4ECDC" } } },
        series: [
          {
            type: "scatter",
            data: analyticsPoints.map((b) => ({
              value: [Number(b[xMetric] ?? 0), Number(b[yMetric] ?? 0), b.total_voters],
              booth: b,
              symbolSize: Math.max(6, Math.min(18, Math.sqrt(b.total_voters) * 0.42)),
              itemStyle: { color: metricColor(b, colorLens), opacity: 0.78, borderColor: "#FFFDF8", borderWidth: 0.8 },
            })),
            markLine: {
              silent: true,
              lineStyle: { color: "#821912", type: "dashed", opacity: 0.45 },
              data: [
                xMetric === "turnout_pct" ? { xAxis: medians.turnout_pct } : xMetric === "obc_pct" ? { xAxis: medians.obc_pct } : { type: "average", valueIndex: 0 },
                yMetric === "margin_pct" ? { yAxis: medians.margin_pct } : { type: "average", valueIndex: 1 },
              ],
            },
          },
        ],
      };
    }

    if (studioMode === "cube3d" && webglOk) {
      const xLbl = AXIS_METRICS.find((m) => m.key === xMetric)?.label || String(xMetric);
      const yLbl = AXIS_METRICS.find((m) => m.key === yMetric)?.label || String(yMetric);
      const zLbl = AXIS_METRICS.find((m) => m.key === zMetric)?.label || String(zMetric);
      return {
        tooltip: {
          formatter: (p: { data?: { booth?: BoothPoint } }) => {
            const b = p.data?.booth;
            return b
              ? `<b>AC ${b.ac_no} Booth #${b.part_no}</b><br/>${b.polling_station_name}<br/>${xLbl}: ${b[xMetric] ?? 0} | ${yLbl}: ${b[yMetric] ?? 0} | ${zLbl}: ${b[zMetric] ?? 0}<br/>Winner: ${b.winner_party || "-"} · Top Caste: ${b.dominant_caste}`
              : "";
          },
        },
        grid3D: {
          boxWidth: 105,
          boxDepth: 105,
          boxHeight: 80,
          viewControl: { autoRotate: false, distance: 255, alpha: 24, beta: 38 },
          axisLine: { lineStyle: { color: "#8C7B6E" } },
          splitLine: { lineStyle: { color: "#EFE5D1" } },
        },
        xAxis3D: { type: "value", name: xLbl, nameGap: 24, nameTextStyle: { color: "#2D201B", fontSize: 11, fontWeight: "bold" } },
        yAxis3D: { type: "value", name: yLbl, nameGap: 24, nameTextStyle: { color: "#2D201B", fontSize: 11, fontWeight: "bold" } },
        zAxis3D: { type: "value", name: zLbl, nameGap: 24, nameTextStyle: { color: "#2D201B", fontSize: 11, fontWeight: "bold" } },
        series: [
          {
            type: "scatter3D",
            data: analyticsPoints.slice(0, 1200).map((b) => ({
              value: [Number(b[xMetric] ?? 0), Number(b[yMetric] ?? 0), Number(b[zMetric] ?? 0)],
              booth: b,
              symbolSize: Math.max(5, Math.min(13, Math.sqrt(b.total_voters) * 0.32)),
              itemStyle: { color: metricColor(b, colorLens), opacity: 0.85 },
            })),
          },
        ],
      };
    }

    if (studioMode === "skyline3d" && webglOk) {
      const topSky = booths.slice(0, 40);
      const metrics3d = ["Turnout %", "Margin %", "OBC %", "Muslim %", "Youth %"];
      const barData: { value: [number, number, number]; booth: BoothPoint }[] = [];
      topSky.forEach((b, bx) => {
        [b.turnout_pct ?? 0, b.margin_pct ?? 0, b.obc_pct ?? 0, b.muslim_pct ?? 0, b.youth_18_25_pct ?? 0].forEach((val, my) => {
          barData.push({ value: [bx, my, Number(val)], booth: b });
        });
      });
      return {
        tooltip: {
          formatter: (p: { value: [number, number, number]; data?: { booth?: BoothPoint } }) => {
            const b = p.data?.booth;
            return b ? `<b>Booth #${b.part_no} (${b.ac_name})</b><br/>${metrics3d[p.value[1]]}: <b>${p.value[2]}%</b>` : "";
          },
        },
        visualMap: { max: 80, min: 0, inRange: { color: ["#FDE68A", "#D97706", "#821912"] }, right: 8, top: 10 },
        xAxis3D: { type: "category", name: "Booths", data: topSky.map((b) => `#${b.part_no}`) },
        yAxis3D: { type: "category", name: "Metric", data: metrics3d },
        zAxis3D: { type: "value", name: "%" },
        grid3D: { boxWidth: 165, boxDepth: 65, boxHeight: 75, viewControl: { distance: 225, alpha: 26, beta: 32 } },
        series: [{ type: "bar3D", data: barData, shading: "lambert" }],
      };
    }

    return {};
  }, [studioMode, geoReady, effectiveGeoMode, clusters, analyticsPoints, selected, colorLens, clusterLevel, xMetric, yMetric, zMetric, medians, booths, webglOk]);

  const displayedBooths = useMemo(() => {
    if (!brushedBoothKeys) return booths;
    return analyticsPoints.filter((b) => brushedBoothKeys.has(`${b.ac_no}_${b.part_no}`));
  }, [booths, analyticsPoints, brushedBoothKeys]);

  const radarOption = useMemo(() => {
    if (!detail) return {};
    const b = detail.booth;
    const bench = detail.ac_benchmarks;
    const latestTurnout = detail.form20_history[0]?.turnout_pct || 0;
    return {
      tooltip: { trigger: "item" },
      legend: { bottom: 0, textStyle: { fontSize: 11 } },
      radar: {
        radius: "62%",
        center: ["50%", "46%"],
        indicator: [
          { name: "Youth %", max: 35 },
          { name: "Women %", max: 60 },
          { name: "Turnout %", max: 85 },
          { name: "Caste Cov %", max: 100 },
          { name: "Family Size", max: 10 },
          { name: "Diversity ENP", max: 10 },
        ],
      },
      series: [
        {
          type: "radar",
          data: [
            {
              name: `Booth #${b.part_no}`,
              value: [b.youth_18_25_pct, Number(b.female_ratio_pct || 46), latestTurnout, b.caste_coverage_pct, b.avg_household_size, b.enp_index],
              itemStyle: { color: "#821912" },
              areaStyle: { color: "rgba(130, 25, 18, 0.2)" },
            },
            {
              name: `AC ${b.ac_no} Avg`,
              value: [bench.youth_18_25_pct, bench.female_ratio_pct, bench.turnout_2022_pct, bench.caste_coverage_pct, bench.avg_household_size, bench.enp_index],
              itemStyle: { color: "#0284c7" },
              lineStyle: { type: "dashed" },
            },
          ],
        },
      ],
    };
  }, [detail]);

  const sectionSunburstOption = useMemo(() => {
    if (!detail || detail.sections.length === 0) return {};
    const treeData = detail.sections.slice(0, 10).map((sec, idx) => {
      const secLabel = sec.section_name || `Sec ${sec.section_no}`;
      return {
        name: secLabel,
        value: sec.total_voters,
        sectionName: secLabel,
        itemStyle: { color: CASTE_PALETTE[idx % CASTE_PALETTE.length] },
        children: (sec.top_castes || []).slice(0, 4).map((c) => ({
          name: c.caste,
          value: c.count,
          sectionName: secLabel,
          casteName: c.caste,
        })),
      };
    });
    return {
      tooltip: { trigger: "item", formatter: "{b}: {c} voters" },
      series: [
        {
          type: "sunburst",
          radius: ["16%", "88%"],
          nodeClick: false,
          itemStyle: { borderColor: "#FFFDF8", borderWidth: 1.5 },
          levels: [
            {},
            {
              r0: "16%",
              r1: "52%",
              label: { rotate: "tangential", fontSize: compact ? 8.5 : 10, minAngle: 14, overflow: "truncate", width: 56 },
            },
            {
              r0: "52%",
              r1: "88%",
              label: { rotate: "radial", align: "right", fontSize: compact ? 8 : 9.5, minAngle: 11, overflow: "truncate", width: 58 },
            },
          ],
          data: treeData,
        },
      ],
    };
  }, [detail, compact]);

  const reportCardBody = detail ? (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#5C4E45]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-[#FAF4E8] px-3 py-1">
            <MapPin className="h-3.5 w-3.5 text-[#821912]" />
            {String(detail.booth.polling_station_address || detail.booth.town_village || detail.booth.district || "")}
          </span>
          {detail.booth.pin_code && <span className="rounded-full bg-[#FAF4E8] px-2.5 py-1 font-semibold">PIN {detail.booth.pin_code}</span>}
          {detail.booth.urban_rural && <span className="rounded-full bg-[#FDF2DF] px-3 py-1 font-semibold text-[#821912]">{detail.booth.urban_rural}</span>}
          {detail.booth.top_3_castes && <span className="rounded-full bg-[#FEF3C7] px-3 py-1 font-semibold text-[#92400E]">Top Castes: {detail.booth.top_3_castes}</span>}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onChangeFilters({ ...filters, ac_no: detail.booth.ac_no, ac_nos: [detail.booth.ac_no], ac_name: detail.booth.ac_name, part_no: detail.booth.part_no });
              onNavigate("families");
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E2D3B8] bg-[#FAF4E8] px-2.5 py-1.5 font-bold text-[#821912] hover:bg-[#F3E9D6]"
          >
            <Home className="h-3.5 w-3.5" /> Families
          </button>
          <button
            type="button"
            onClick={() => {
              onChangeFilters({ ...filters, ac_no: detail.booth.ac_no, ac_nos: [detail.booth.ac_no], ac_name: detail.booth.ac_name, part_no: detail.booth.part_no });
              onNavigate("voters");
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-[#821912] px-2.5 py-1.5 font-bold text-white hover:bg-[#6A130D]"
          >
            <Users className="h-3.5 w-3.5" /> View Voters
          </button>
        </div>
      </div>

      <div className="mb-5 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <KpiCard label="Total Voters" value={Number(detail.booth.total_voters || 0).toLocaleString("en-IN")} sub={`${Number(detail.booth.male_voters || 0).toLocaleString("en-IN")} M · ${Number(detail.booth.female_voters || 0).toLocaleString("en-IN")} F`} />
        <KpiCard label="Households" value={Number(detail.booth.unique_households || 0).toLocaleString("en-IN")} sub={`Avg ${detail.booth.avg_household_size} voters / home`} />
        <KpiCard label="Avg Age & Youth" value={`${detail.booth.avg_age} yrs`} sub={`${detail.booth.youth_18_25_pct}% age 18–25`} />
        <KpiCard label="Caste Diversity (ENP)" value={`${detail.booth.enp_index}`} sub={`Coverage ${detail.booth.caste_coverage_pct}% · Top: ${detail.booth.dominant_caste || "N/A"}`} />
      </div>

      <div className="mb-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card
          title="Mohalla / Section Caste Sunburst"
          subtitle="Inner ring = locality/mohalla; outer ring = dominant castes. Tap any ring slice to filter Voters."
          guide={{
            label: "How to read this Sunburst?",
            summary:
              "Inner slices show the biggest localities (mohallas/villages) in this polling booth. Outer slices break down the leading castes inside each locality.",
            action: "Click any inner locality or outer caste slice to jump straight to those filtered voters.",
          }}
        >
          {detail.sections.length > 0 ? (
            <EChartBox
              option={sectionSunburstOption}
              height={310}
              onChartClick={(p) => {
                const d = p.data as { sectionName?: string; casteName?: string } | undefined;
                const sec = d?.sectionName;
                if (sec) {
                  onChangeFilters({
                    ...filters,
                    ac_no: detail.booth.ac_no,
                    ac_nos: [detail.booth.ac_no],
                    part_no: detail.booth.part_no,
                    section_names: [sec],
                    castes: d?.casteName ? [d.casteName] : filters.castes,
                  });
                  onNavigate("voters");
                }
              }}
            />
          ) : (
            <div className="py-12 text-center text-sm text-[#6E5C4F]">No section breakdown found.</div>
          )}
        </Card>
        <Card
          title="Booth vs. Constituency Radar"
          subtitle="Compares this polling booth against the AC-wide average across 6 structural axes."
          guide={{
            label: "What do the Radar rings mean?",
            summary:
              "Overlays this booth (crimson shaded shape) against the constituency average (dashed blue line) across Youth %, Women %, Turnout %, Caste Coverage, Family Size, and Caste Diversity.",
          }}
        >
          <EChartBox option={radarOption} height={310} />
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div>
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#6E5C4F]">Mohallas / Sections ({detail.sections.length})</h4>
          <SimpleTable
            maxHeight={260}
            rows={detail.sections.map((s) => ({ ...s, top_castes_str: (s.top_castes || []).map((c) => `${c.caste} (${c.count})`).join(", ") }))}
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
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#6E5C4F]">Past Form 20 Results ({detail.form20_history.length} elections)</h4>
          {detail.form20_history.length === 0 ? (
            <div className="rounded-xl border border-[#E8DBC2] bg-[#FAF4E8] p-6 text-center text-sm text-[#6E5C4F]">No Form 20 records for this part number.</div>
          ) : (
            <SimpleTable
              maxHeight={260}
              rows={detail.form20_history}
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

      <BoothVoterListPanel
        acNo={detail.booth.ac_no}
        partNo={detail.booth.part_no}
        totalBoothVoters={Number(detail.booth.total_voters || 0)}
        sections={detail.sections}
      />
    </>
  ) : null;

  return (
    <div className="space-y-4 sm:space-y-5">
      <Card
        title="Interactive Booth Map & 2D/3D Studio"
        subtitle={`Visualizing ${analyticsPoints.length.toLocaleString("en-IN")} of ${totalMatching.toLocaleString("en-IN")} matching booths across PIN/Block centroids & Form 20 history.`}
        guide={{
          label: "How does Booth Studio work?",
          summary:
            "Explore every polling booth in 5 modes: Booth Map (Boundary, Road Streets, or Satellite Imagery), Cluster Map (PIN/Block tiles sized by voters), 2D Brush (drag a box to filter outlier booths), and 3D Cube / Skyline.",
          colors: "Pin and dot colors always follow the active 'Color By' lens and the exact Color Key shown below.",
          action: "Click any pin, scatter point, treemap tile, or table row below to scroll directly to its Booth Report Card and open its Full Voter List.",
        }}
        rightSlot={
          <div className="flex flex-wrap gap-1 rounded-xl bg-[#FAF4E8] p-1">
            {(
              [
                ["geo", "Booth Map", MapPin],
                ["treemap", "Cluster Map", Grid2X2],
                ["scatter2d", "2D Brush", ScatterChart],
                ...(webglOk && !compact ? ([["cube3d", "3D Cube", Box], ["skyline3d", "3D Skyline", Layers]] as const) : []),
              ] as const
            ).map(([k, lbl, Icon]) => (
              <button
                key={k}
                type="button"
                onClick={() => setStudioMode(k as StudioMode)}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                  studioMode === k ? "bg-[#821912] text-white shadow-2xs" : "text-[#5C4E45] hover:bg-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {lbl}
              </button>
            ))}
          </div>
        }
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[#EFE5D1] bg-[#FFFDF8] px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-[#6E5C4F]">Color By:</span>
            <select
              value={colorLens}
              onChange={(e) => setColorLens(e.target.value as ColorLens)}
              className="rounded-lg border border-[#E2D3B8] bg-white px-2.5 py-1 text-xs font-semibold text-[#1F1815]"
            >
              <option value="winner_party">2022 Winner Party</option>
              <option value="margin_pct">Victory Margin %</option>
              <option value="swing_pct">SP Swing 17→22 (%)</option>
              <option value="turnout_pct">Turnout %</option>
              <option value="obc_pct">OBC Share %</option>
              <option value="muslim_pct">Muslim Share %</option>
              <option value="sc_pct">SC Share %</option>
              <option value="youth_18_25_pct">Youth 18–25 %</option>
              <option value="dominant_caste">Dominant Caste</option>
            </select>

            {(studioMode === "geo" || studioMode === "treemap") && (
              <>
                <span className="font-bold text-[#6E5C4F]">Cluster By:</span>
                <select
                  value={clusterLevel}
                  onChange={(e) => setClusterLevel(e.target.value as "block" | "pin_code" | "panchayat")}
                  className="rounded-lg border border-[#E2D3B8] bg-white px-2.5 py-1 text-xs font-semibold text-[#1F1815]"
                >
                  <option value="pin_code">PIN Code Zones</option>
                  <option value="block">Blocks / Urban Wards</option>
                  <option value="panchayat">Panchayats</option>
                </select>
              </>
            )}

            {studioMode === "geo" && (
              <div className="inline-flex rounded-lg border border-[#E2D3B8] bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setGeoBaseLayer("boundary")}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${geoBaseLayer === "boundary" ? "bg-[#821912] text-white" : "text-[#5C4E45]"}`}
                >
                  Boundary
                </button>
                <button
                  type="button"
                  onClick={() => setGeoBaseLayer("road")}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${geoBaseLayer === "road" ? "bg-[#821912] text-white" : "text-[#5C4E45]"}`}
                >
                  <Navigation className="h-3 w-3" /> Road
                </button>
                <button
                  type="button"
                  onClick={() => setGeoBaseLayer("satellite")}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold ${geoBaseLayer === "satellite" ? "bg-[#821912] text-white" : "text-[#5C4E45]"}`}
                >
                  <Globe className="h-3 w-3" /> Satellite
                </button>
              </div>
            )}

            {!compact && studioMode === "geo" && (
              <button
                type="button"
                onClick={() => setMapExpanded((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E2D3B8] bg-white px-2.5 py-1 text-[11px] font-bold text-[#5C4E45] hover:text-[#821912]"
              >
                {mapExpanded ? <Minimize2 className="h-3 w-3" /> : <Maximize2 className="h-3 w-3" />}
                {mapExpanded ? "Compact Map" : "Expand Map"}
              </button>
            )}

            {studioMode === "geo" && analyticsPoints.length <= 1800 && (
              <div className="inline-flex rounded-lg border border-[#E2D3B8] bg-white p-0.5">
                {(["booths", "clusters"] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGeoGranularity(g)}
                    className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${geoGranularity === g ? "bg-[#821912] text-white" : "text-[#5C4E45]"}`}
                  >
                    {g === "booths" ? "All Booth Pins" : "Cluster Bubbles"}
                  </button>
                ))}
              </div>
            )}

            {(studioMode === "scatter2d" || studioMode === "cube3d") && (
              <>
                <select value={String(xMetric)} onChange={(e) => setXMetric(e.target.value as keyof BoothPoint)} className="rounded-lg border border-[#E2D3B8] bg-white px-2 py-1 text-xs font-semibold">
                  {AXIS_METRICS.map((m) => <option key={String(m.key)} value={String(m.key)}>X: {m.label}</option>)}
                </select>
                <select value={String(yMetric)} onChange={(e) => setYMetric(e.target.value as keyof BoothPoint)} className="rounded-lg border border-[#E2D3B8] bg-white px-2 py-1 text-xs font-semibold">
                  {AXIS_METRICS.map((m) => <option key={String(m.key)} value={String(m.key)}>Y: {m.label}</option>)}
                </select>
                {studioMode === "cube3d" && (
                  <select value={String(zMetric)} onChange={(e) => setZMetric(e.target.value as keyof BoothPoint)} className="rounded-lg border border-[#E2D3B8] bg-white px-2 py-1 text-xs font-semibold">
                    {AXIS_METRICS.map((m) => <option key={String(m.key)} value={String(m.key)}>Z: {m.label}</option>)}
                  </select>
                )}
              </>
            )}
          </div>

          {brushedBoothKeys && (
            <button
              type="button"
              onClick={() => setBrushedBoothKeys(null)}
              className="inline-flex items-center gap-1 rounded-full bg-[#821912] px-2.5 py-1 text-[11px] font-bold text-white"
            >
              Brushed: {brushedBoothKeys.size} booths <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {colorLegendItems.length > 0 && (
          <div className="mb-3">
            <ColorLegend title="Color Key" items={colorLegendItems} />
          </div>
        )}

        {studioMode === "geo" && geoBaseLayer !== "boundary" ? (
          <LeafletMapView
            baseLayer={geoBaseLayer}
            height={compact ? 420 : mapExpanded ? 680 : 560}
            geojsonUrl="/maps/prayaganchal_acs.geojson"
            polygonStyle={leafletAcStyle}
            showPolygonLabels={false}
            points={leafletPoints}
            selectedPointId={selected ? `b-${selected.ac_no}-${selected.part_no}` : null}
            fitBoundsKey={`${geoBaseLayer}-${effectiveGeoMode}-${analyticsPoints.length}-${clusters.length}-${filters.ac_nos?.join(",") || filters.ac_no || "all"}`}
            emptyMessage={
              effectiveGeoMode === "clusters"
                ? "Showing cluster bubbles (>1,800 matching booths). Filter to 1–4 ACs to inspect individual polling booth pins."
                : undefined
            }
          />
        ) : (
          <EChartBox
            option={studioOption}
            height={studioMode === "geo" ? (compact ? 420 : mapExpanded ? 680 : 560) : 440}
            mobileHeight={360}
            onChartClick={(p) => {
              const d = p.data as { booth?: BoothPoint; cluster?: ClusterRow } | undefined;
              if (d?.booth) {
                selectBoothAndReveal(d.booth.ac_no, d.booth.part_no);
              } else if (d?.cluster && (studioMode === "geo" || studioMode === "treemap")) {
                applyClusterFilter(d.cluster);
              }
            }}
            onBrushEnd={(idxs) => {
              if (studioMode !== "scatter2d") return;
              if (idxs.length === 0) setBrushedBoothKeys(null);
              else {
                const s = new Set<string>();
                for (const i of idxs) {
                  const b = analyticsPoints[i];
                  if (b) s.add(`${b.ac_no}_${b.part_no}`);
                }
                setBrushedBoothKeys(s);
              }
            }}
          />
        )}
      </Card>

      <Card
        title="Priority Booth Finder"
        subtitle={`Showing ${displayedBooths.length} of ${totalMatching.toLocaleString("en-IN")} booths. Click any row for full Booth Report Card & Voter List.`}
        guide={{
          label: "How does Priority Booth Finder work?",
          summary:
            "Lists booths matching your global filters (or your brushed selection box in 2D Brush mode). Sort by tightness of 2022 margin, voter count, or demographic share.",
          action: "Click any table row to open that booth's Report Card, Form 20 history, and serial-by-serial Voter List.",
        }}
      >
        <div className="mb-4 grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap sm:items-center sm:gap-3">
          <div className="relative col-span-2 sm:min-w-[240px] sm:flex-1">
            <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#7A6657] sm:top-2.5" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search polling station, village, PIN, or booth no..."
              className="w-full rounded-xl border border-[#E2D3B8] py-2.5 pr-3 pl-9 text-base focus:border-[#821912] focus:outline-none sm:rounded-lg sm:py-2 sm:text-sm"
            />
          </div>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="rounded-xl border border-[#E2D3B8] bg-white px-3 py-2.5 text-base text-[#1F1815] sm:rounded-lg sm:py-2 sm:text-sm">
            {SORT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
          <select value={order} onChange={(e) => setOrder(e.target.value as "desc" | "asc")} className="rounded-xl border border-[#E2D3B8] bg-white px-3 py-2.5 text-base text-[#1F1815] sm:rounded-lg sm:py-2 sm:text-sm">
            <option value="desc">Highest First</option>
            <option value="asc">Lowest First</option>
          </select>
        </div>

        {loading && booths.length === 0 ? (
          <div className="py-10 text-center text-sm text-[#6E5C4F]">Loading booths...</div>
        ) : (
          <SimpleTable
            rows={displayedBooths}
            maxHeight={340}
            onRowClick={(r) => {
              selectBoothAndReveal(Number(r.ac_no), Number(r.part_no));
            }}
            columns={[
              { key: "ac_no", label: "AC", format: (v, r) => `${v} · ${r.ac_name}` },
              { key: "part_no", label: "Booth #", align: "right" },
              { key: "polling_station_name", label: "Polling Station" },
              { key: "total_voters", label: "Voters", align: "right", format: (v) => Number(v || 0).toLocaleString("en-IN") },
              { key: "winner_party", label: "2022 Win", format: (v) => String(v || "-") },
              { key: "margin_pct", label: "Margin %", align: "right", format: (v) => (v != null ? `${v}%` : "-") },
              { key: "turnout_pct", label: "Turnout", align: "right", format: (v) => (v != null ? `${v}%` : "-") },
              { key: "obc_pct", label: "OBC %", align: "right", format: (v) => `${v ?? 0}%` },
              { key: "muslim_pct", label: "Muslim %", align: "right", format: (v) => `${v ?? 0}%` },
              { key: "dominant_caste", label: "Top Caste" },
            ]}
          />
        )}
      </Card>

      {detail && (
        <div ref={reportCardRef} className="hidden scroll-mt-4 lg:block">
          <Card title={`Booth Report Card — AC ${detail.booth.ac_no} (${detail.booth.ac_name}) · Booth #${detail.booth.part_no}`} subtitle={detail.booth.polling_station_name}>
            {reportCardBody}
          </Card>
        </div>
      )}

      {detail && (
        <MobileSheet open={mobileDetailOpen} onClose={() => setMobileDetailOpen(false)} title={`AC ${detail.booth.ac_no} · Booth #${detail.booth.part_no}`} subtitle={detail.booth.polling_station_name}>
          {reportCardBody}
        </MobileSheet>
      )}
    </div>
  );
}
