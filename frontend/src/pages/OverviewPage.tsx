import { useEffect, useMemo, useState } from "react";
import type { EChartsOption } from "echarts";
import { apiGet, toQueryParams } from "../api/client";
import { EChartBox, useIsCompactViewport } from "../components/EChartCard";
import { Card, ColorLegend, KpiCard, SimpleTable, TakeawayBar } from "../components/UiParts";
import type { GlobalFilters } from "../types";

interface OverviewResponse {
  kpis: {
    ac_count: number;
    district_count: number;
    booth_count: number;
    total_voters: number;
    male_voters: number;
    female_voters: number;
    youth_voters: number;
    hindu_voters: number;
    muslim_voters: number;
    undetermined_religion_voters?: number;
    general_voters: number;
    obc_voters: number;
    sc_voters: number;
    st_voters: number;
    caste_identified_voters: number;
    avg_age?: number;
    avg_household_size?: number;
  };
  breakdown: Record<string, unknown>[];
}

const GROUP_OPTIONS: { value: "ac" | "pc" | "district" | "tehsil" | "block" | "pin_code" | "panchayat"; label: string }[] = [
  { value: "ac", label: "Assembly Constituency" },
  { value: "pc", label: "Lok Sabha Seat" },
  { value: "district", label: "District" },
  { value: "tehsil", label: "Tehsil" },
  { value: "block", label: "Block / Urban Ward" },
  { value: "pin_code", label: "PIN Code" },
  { value: "panchayat", label: "Panchayat / Ward" },
];

const METRIC_OPTIONS = [
  { key: "muslim_pct", label: "Muslim Voter Share (%)", color: "#0284c7" },
  { key: "obc_pct", label: "OBC Voter Share (%)", color: "#7c3aed" },
  { key: "sc_pct", label: "SC Voter Share (%)", color: "#d97706" },
  { key: "general_pct", label: "General Category Share (%)", color: "#0d9488" },
  { key: "youth_pct", label: "Youth 18–25 Share (%)", color: "#821912" },
  { key: "females_per_1000m", label: "Women per 1,000 Men", color: "#e11d48" },
  { key: "caste_coverage_pct", label: "Caste Identification (%)", color: "#b45309" },
  { key: "avg_enp", label: "Caste Diversity (ENP)", color: "#0f766e" },
];

function unitName(row: Record<string, unknown>, groupBy: string): string {
  if (groupBy === "ac") return `AC ${row.ac_no} · ${row.ac_name}`;
  if (groupBy === "pc") return String(row.pc_name || "Unknown");
  if (groupBy === "district") return String(row.district || "Unknown");
  if (groupBy === "tehsil") return String(row.tehsil || "Unknown");
  if (groupBy === "pin_code") return String(row.pin_code || "Unmapped");
  if (groupBy === "panchayat") return String(row.panchayat || "Other");
  return String(row.local_unit || "Other");
}

function shortUnitLabel(label: string, compact: boolean): string {
  if (!compact || label.length <= 16) return label;
  return `${label.slice(0, 15)}…`;
}

export function OverviewPage({
  filters,
  onSelectAc,
  onChangeFilters,
}: {
  filters: GlobalFilters;
  onSelectAc: (acNo: number, acName?: string) => void;
  onChangeFilters?: (next: GlobalFilters) => void;
}) {
  const [groupBy, setGroupBy] = useState<"ac" | "pc" | "district" | "tehsil" | "block" | "pin_code" | "panchayat">("ac");
  const [rankChartMode, setRankChartMode] = useState<"bar" | "treemap">("bar");
  const [compareMetric, setCompareMetric] = useState(METRIC_OPTIONS[0].key);
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const compact = useIsCompactViewport(640);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErr("");
    const qs = toQueryParams(filters, { group_by: groupBy }, { boothOnly: true });
    apiGet<OverviewResponse>(`/api/overview${qs}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((e) => {
        if (active) setErr(e.message || "Failed to load overview.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters, groupBy]);

  const k = data?.kpis;
  const rows: Record<string, unknown>[] = useMemo(() => {
    return (data?.breakdown || []).map((r) => ({ ...r, unit_label: unitName(r, groupBy) }));
  }, [data, groupBy]);

  const rankOption: EChartsOption = useMemo(() => {
    if (rankChartMode === "treemap") {
      const palette = ["#821912", "#D97706", "#0D9488", "#2563EB", "#7C3AED", "#0284C7", "#B45309"];
      return {
        tooltip: {
          formatter: (params: unknown) => {
            const p = params as { name?: string; value?: unknown; data?: { extra?: string } };
            return `<b>${p.name || ""}</b><br/>Voters: ${Number(p.value || 0).toLocaleString("en-IN")}${p.data?.extra ? `<br/>${p.data.extra}` : ""}`;
          },
        },
        series: [
          {
            type: "treemap",
            nodeClick: false,
            breadcrumb: { show: false },
            label: { show: true, formatter: "{b}\n{c}", fontSize: 11, fontWeight: "bold", color: "#FFFDF8" },
            itemStyle: { borderColor: "#FFFDF8", borderWidth: 1.5 },
            data: rows.slice(0, 35).map((r, i) => ({
              name: String(r.unit_label),
              value: Number(r.total_voters || 0),
              extra: `${r.booths} booths · OBC ${r.obc_pct}% · Muslim ${r.muslim_pct}% · Youth ${r.youth_pct}%`,
              itemStyle: { color: palette[i % palette.length] },
            })),
          },
        ],
      };
    }

    const top = rows.slice(0, compact ? 10 : 15).reverse();
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      grid: { left: 6, right: compact ? 48 : 64, top: 8, bottom: 18, containLabel: true },
      xAxis: {
        type: "value",
        splitLine: { lineStyle: { color: "#F4ECDC" } },
        axisLabel: { color: "#6E5C4F", fontSize: compact ? 10 : 11, formatter: (v: number) => (v >= 100000 ? `${(v / 100000).toFixed(1)}L` : `${(v / 1000).toFixed(0)}k`) },
      },
      yAxis: {
        type: "category",
        data: top.map((r) => shortUnitLabel(String(r.unit_label), compact)),
        axisLabel: { color: "#1F1815", fontSize: compact ? 10.5 : 11.5 },
        axisLine: { lineStyle: { color: "#E8DBC2" } },
      },
      series: [
        {
          type: "bar",
          data: top.map((r) => Number(r.total_voters || 0)),
          itemStyle: { color: "#821912", borderRadius: [0, 5, 5, 0] },
          label: {
            show: true,
            position: "right",
            color: "#1F1815",
            fontSize: compact ? 10 : 11,
            formatter: (p) => {
              const v = Number(p.value || 0);
              return compact && v >= 100000 ? `${(v / 100000).toFixed(2)}L` : v.toLocaleString("en-IN");
            },
          },
        },
      ],
    };
  }, [rows, compact, rankChartMode]);

  const categoryPieOption: EChartsOption = useMemo(() => {
    if (!k) return {};
    const identified = k.caste_identified_voters || 0;
    const other = Math.max(0, (k.total_voters || 0) - identified);
    return {
      tooltip: { trigger: "item", formatter: "{b}: {c} ({d}%)" },
      legend: { bottom: 0, textStyle: { color: "#5C4E45", fontSize: compact ? 11 : 12 } },
      series: [
        {
          type: "pie",
          radius: compact ? ["38%", "60%"] : ["42%", "64%"],
          center: ["50%", compact ? "42%" : "44%"],
          itemStyle: { borderColor: "#fff", borderWidth: 2 },
          label: compact ? { show: false } : { formatter: "{b}\n{d}%", fontSize: 11, color: "#2D201B", overflow: "break" },
          data: [
            { name: "OBC", value: k.obc_voters || 0, itemStyle: { color: "#7c3aed" } },
            { name: "General", value: k.general_voters || 0, itemStyle: { color: "#0d9488" } },
            { name: "SC", value: k.sc_voters || 0, itemStyle: { color: "#d97706" } },
            { name: "ST", value: k.st_voters || 0, itemStyle: { color: "#0284c7" } },
            ...(other > 0 ? [{ name: "Unmapped", value: other, itemStyle: { color: "#cbd5e1" } }] : []),
          ].filter((d) => d.value > 0),
        },
      ],
    };
  }, [k, compact]);

  const metricMeta = METRIC_OPTIONS.find((m) => m.key === compareMetric) || METRIC_OPTIONS[0];
  const compareOption: EChartsOption = useMemo(() => {
    const sorted = [...rows].sort((a, b) => Number(b[compareMetric] || 0) - Number(a[compareMetric] || 0)).slice(0, compact ? 10 : 15).reverse();
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      grid: { left: 6, right: compact ? 42 : 56, top: 8, bottom: 18, containLabel: true },
      xAxis: { type: "value", splitLine: { lineStyle: { color: "#F4ECDC" } }, axisLabel: { color: "#6E5C4F", fontSize: compact ? 10 : 11 } },
      yAxis: {
        type: "category",
        data: sorted.map((r) => shortUnitLabel(String(r.unit_label), compact)),
        axisLabel: { color: "#1F1815", fontSize: compact ? 10.5 : 11.5 },
        axisLine: { lineStyle: { color: "#E8DBC2" } },
      },
      series: [
        {
          type: "bar",
          data: sorted.map((r) => Number(r[compareMetric] || 0)),
          itemStyle: { color: metricMeta.color, borderRadius: [0, 5, 5, 0] },
          label: {
            show: true,
            position: "right",
            color: "#1F1815",
            fontSize: compact ? 10 : 11,
            formatter: (p) => (compareMetric === "females_per_1000m" || compareMetric === "avg_enp" ? `${p.value}` : `${p.value}%`),
          },
        },
      ],
    };
  }, [rows, compareMetric, metricMeta, compact]);

  const bubbleOption: EChartsOption = useMemo(() => {
    return {
      tooltip: {
        trigger: "item",
        formatter: (p: unknown) => {
          const r = (p as { data?: { row?: Record<string, unknown> } }).data?.row;
          return r
            ? `<b>${r.unit_label}</b><br/>Voters: ${Number(r.total_voters || 0).toLocaleString("en-IN")} (${r.booths} booths)<br/>OBC: ${r.obc_pct}% · Muslim: ${r.muslim_pct}% · Youth: ${r.youth_pct}%<br/>Avg Booth Size: ${r.avg_booth_size}`
            : "";
        },
      },
      grid: { left: 28, right: 20, top: 24, bottom: 38, containLabel: true },
      xAxis: { type: "value", name: "OBC Share %", nameLocation: "middle", nameGap: 26, nameTextStyle: { fontWeight: 700, color: "#2D201B" }, splitLine: { lineStyle: { color: "#F4ECDC" } } },
      yAxis: { type: "value", name: "Muslim Share %", nameLocation: "middle", nameGap: 38, nameTextStyle: { fontWeight: 700, color: "#2D201B" }, splitLine: { lineStyle: { color: "#F4ECDC" } } },
      series: [
        {
          type: "scatter",
          data: rows.slice(0, 60).map((r) => ({
            value: [Number(r.obc_pct || 0), Number(r.muslim_pct || 0), Number(r.total_voters || 0)],
            row: r,
            symbolSize: Math.max(10, Math.min(36, Math.sqrt(Number(r.total_voters || 0)) * 0.045)),
            itemStyle: { color: Number(r.youth_pct || 0) >= 15 ? "#821912" : "#0284c7", opacity: 0.78, borderColor: "#FFFDF8", borderWidth: 1.2 },
          })),
        },
      ],
    };
  }, [rows]);

  if (loading && !data) return <div className="py-16 text-center text-sm text-[#6E5C4F]">Loading electoral overview...</div>;
  if (err) return <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{err}</div>;
  if (!k) return null;

  const totalV = Math.max(k.total_voters || 0, 1);
  const femPer1000 = Math.round((1000 * (k.female_voters || 0)) / Math.max(k.male_voters || 1, 1));
  const youthPct = ((100 * (k.youth_voters || 0)) / totalV).toFixed(1);
  const hinduPct = ((100 * (k.hindu_voters || 0)) / totalV).toFixed(1);
  const muslimPct = ((100 * (k.muslim_voters || 0)) / totalV).toFixed(1);
  const undetRel = Math.max(0, k.undetermined_religion_voters ?? (totalV - (k.hindu_voters || 0) - (k.muslim_voters || 0)));
  const undetPct = ((100 * undetRel) / totalV).toFixed(2);
  const castePct = ((100 * (k.caste_identified_voters || 0)) / totalV).toFixed(1);

  const handleUnitDrill = (name: string) => {
    const hit = rows.find((r) => String(r.unit_label) === name || shortUnitLabel(String(r.unit_label), compact) === name);
    if (!hit) return;
    if (groupBy === "ac") {
      onSelectAc(Number(hit.ac_no), String(hit.ac_name));
    } else if (groupBy === "district" && onChangeFilters) {
      onChangeFilters({ ...filters, districts: [String(hit.district)], district: undefined });
    } else if (groupBy === "pc" && onChangeFilters) {
      onChangeFilters({ ...filters, pcs: [String(hit.pc_name)], pc_name: undefined });
    } else if (groupBy === "pin_code" && onChangeFilters && /^\d{6}$/.test(String(hit.pin_code))) {
      onChangeFilters({ ...filters, pin_codes: [String(hit.pin_code)] });
    } else if (groupBy === "block" && onChangeFilters && hit.local_unit) {
      onChangeFilters({ ...filters, blocks: [String(hit.local_unit)], block: undefined });
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-4">
        <KpiCard label="Total Voters" value={(k.total_voters || 0).toLocaleString("en-IN")} sub={`${k.ac_count} constituencies · ${k.district_count} districts`} />
        <KpiCard label="Polling Booths" value={(k.booth_count || 0).toLocaleString("en-IN")} sub={`Avg ${Math.round(totalV / Math.max(k.booth_count, 1))} voters / booth`} />
        <KpiCard label="Gender Ratio" value={`${femPer1000} / 1k M`} sub={`${(k.female_voters || 0).toLocaleString("en-IN")} Women · ${(k.male_voters || 0).toLocaleString("en-IN")} Men`} />
        <KpiCard label="Youth & Caste" value={`${youthPct}% Youth`} sub={`${(k.youth_voters || 0).toLocaleString("en-IN")} (18–25) · ${castePct}% Caste Match`} />
      </div>

      <TakeawayBar>
        <strong>Snapshot:</strong> Scope covers <strong>{(k.total_voters || 0).toLocaleString("en-IN")} voters</strong> across{" "}
        <strong>{(k.booth_count || 0).toLocaleString("en-IN")} polling booths</strong> ({hinduPct}% Hindu, {muslimPct}% Muslim
        {undetRel > 0 ? `, ${undetPct}% Undetermined` : ""}). Click any unit bar or treemap block below to drill directly into that region.
      </TakeawayBar>

      <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <Card
            title="Electorate Size & Hierarchy"
            subtitle="Compare voter scale across seats, blocks, or PIN zones (click any bar/tile to drill in)"
            guide={{
              label: "What does this chart show?",
              summary:
                "Ranks administrative units (Constituency, Block, PIN Code, or Panchayat) by total voter count. Switch between Bars and Treemap blocks.",
              action: "Click any bar or treemap block to drill the dashboard directly into that area.",
            }}
            rightSlot={
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-[#E2D3B8] bg-[#FAF4E8] p-0.5 text-xs">
                  {(["bar", "treemap"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setRankChartMode(m)}
                      className={`rounded-md px-2.5 py-1 font-bold ${rankChartMode === m ? "bg-[#821912] text-white" : "text-[#5C4E45]"}`}
                    >
                      {m === "bar" ? "Bars" : "Treemap"}
                    </button>
                  ))}
                </div>
                <select
                  value={groupBy}
                  onChange={(e) => setGroupBy(e.target.value as typeof groupBy)}
                  className="rounded-xl border border-[#E2D3B8] bg-white px-3 py-1.5 text-xs font-medium text-[#1F1815]"
                >
                  {GROUP_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              </div>
            }
          >
            <EChartBox option={rankOption} height={370} mobileHeight={290} onBarClick={handleUnitDrill} />
          </Card>
        </div>

        <div className="xl:col-span-5">
          <Card
            title="Social Category Mix"
            subtitle="Verified direct surname lookup + unanimous household caste match"
            guide={{
              label: "How are Social Categories calculated?",
              summary: "Combines direct surname/community roll matching with unanimous family-head caste assignment across households.",
              colors: "OBC (Purple), General (Teal), SC (Amber), ST (Blue), Unmapped (Grey).",
              action: "Click any donut slice to filter the entire dashboard to that Social Category.",
            }}
          >
            <EChartBox
              option={categoryPieOption}
              height={370}
              mobileHeight={280}
              onBarClick={(cat) => {
                if (onChangeFilters && ["General", "OBC", "SC", "ST"].includes(cat)) {
                  onChangeFilters({ ...filters, social_categories: [cat] });
                }
              }}
            />
          </Card>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-2">
        <Card
          title={`Demographic Metric: ${metricMeta.label}`}
          subtitle="Ranked comparison across active regions"
          rightSlot={
            <select
              value={compareMetric}
              onChange={(e) => setCompareMetric(e.target.value)}
              className="rounded-xl border border-[#E2D3B8] bg-white px-3 py-1.5 text-xs font-medium text-[#1F1815]"
            >
              {METRIC_OPTIONS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
            </select>
          }
        >
          <EChartBox option={compareOption} height={340} mobileHeight={270} onBarClick={handleUnitDrill} />
        </Card>

        <Card
          title="2D Demographic Matrix (OBC % × Muslim %)"
          subtitle="Bubble size = total voters across active units. Click any bubble to drill directly into that unit."
          guide={{
            label: "How to read the Demographic Matrix?",
            summary:
              "Positions each area by OBC Share % (horizontal) and Muslim Share % (vertical). Larger circles hold more voters.",
            colors: "Crimson bubbles mark Youth-Heavy regions (15%+ voters aged 18–25); Blue bubbles represent < 15% youth share.",
            action: "Click any bubble to drill down into that constituency, block, or PIN code.",
          }}
        >
          <div className="mb-2">
            <ColorLegend
              title="Bubble Color"
              items={[
                { label: "Youth >= 15%", color: "#821912" },
                { label: "Youth < 15%", color: "#0284C7" },
              ]}
            />
          </div>
          <EChartBox
            option={bubbleOption}
            height={340}
            mobileHeight={270}
            onChartClick={(p) => {
              const row = (p.data as { row?: Record<string, unknown> } | undefined)?.row;
              if (row) handleUnitDrill(String(row.unit_label));
            }}
          />
        </Card>
      </div>

      <Card title="Detailed Breakdown Table" subtitle={`Showing ${rows.length} units matching current scope (tap row to filter)`}>
        <SimpleTable
          rows={rows}
          maxHeight={340}
          onRowClick={(r) => handleUnitDrill(String(r.unit_label))}
          columns={[
            { key: "unit_label", label: GROUP_OPTIONS.find((g) => g.value === groupBy)?.label || "Area" },
            { key: "booths", label: "Booths", align: "right", format: (v) => Number(v || 0).toLocaleString("en-IN") },
            { key: "total_voters", label: "Total Voters", align: "right", format: (v) => Number(v || 0).toLocaleString("en-IN") },
            { key: "females_per_1000m", label: "F / 1,000 M", align: "right" },
            { key: "youth_pct", label: "Youth %", align: "right", format: (v) => `${v}%` },
            { key: "hindu_pct", label: "Hindu %", align: "right", format: (v) => `${v}%` },
            { key: "muslim_pct", label: "Muslim %", align: "right", format: (v) => `${v}%` },
            { key: "obc_pct", label: "OBC %", align: "right", format: (v) => `${v}%` },
            { key: "sc_pct", label: "SC %", align: "right", format: (v) => `${v}%` },
            { key: "caste_coverage_pct", label: "Caste %", align: "right", format: (v) => `${v}%` },
          ]}
        />
      </Card>
    </div>
  );
}
