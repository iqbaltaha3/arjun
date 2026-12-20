import { useEffect, useMemo, useState } from "react";
import type { EChartsOption } from "echarts";
import { apiGet, toQueryParams } from "../api/client";
import { EChartBox, useIsCompactViewport } from "../components/EChartCard";
import { Card, KpiCard, SimpleTable, TakeawayBar } from "../components/UiParts";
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
    general_voters: number;
    obc_voters: number;
    sc_voters: number;
    st_voters: number;
    caste_identified_voters: number;
  };
  breakdown: Record<string, unknown>[];
}

const GROUP_OPTIONS: { value: "ac" | "pc" | "district" | "tehsil" | "block"; label: string }[] = [
  { value: "ac", label: "Assembly Constituency" },
  { value: "pc", label: "Lok Sabha Seat" },
  { value: "district", label: "District" },
  { value: "tehsil", label: "Tehsil" },
  { value: "block", label: "Block / Urban Ward" },
];

const METRIC_OPTIONS = [
  { key: "muslim_pct", label: "Muslim Voter Share (%)", color: "#0284c7" },
  { key: "obc_pct", label: "OBC Voter Share (%)", color: "#7c3aed" },
  { key: "sc_pct", label: "SC Voter Share (%)", color: "#d97706" },
  { key: "general_pct", label: "General Category Share (%)", color: "#0d9488" },
  { key: "youth_pct", label: "Youth 18–25 Share (%)", color: "#821912" },
  { key: "females_per_1000m", label: "Women per 1,000 Men", color: "#e11d48" },
  { key: "caste_coverage_pct", label: "Caste Identification (%)", color: "#b45309" },
];

function unitName(row: Record<string, unknown>, groupBy: string): string {
  if (groupBy === "ac") return `AC ${row.ac_no} · ${row.ac_name}`;
  if (groupBy === "pc") return String(row.pc_name || "Unknown");
  if (groupBy === "district") return String(row.district || "Unknown");
  if (groupBy === "tehsil") return String(row.tehsil || "Unknown");
  return String(row.local_unit || "Other");
}

function shortUnitLabel(label: string, compact: boolean): string {
  if (!compact || label.length <= 16) return label;
  return `${label.slice(0, 15)}…`;
}

export function OverviewPage({
  filters,
  onSelectAc,
}: {
  filters: GlobalFilters;
  onSelectAc: (acNo: number, acName?: string) => void;
}) {
  const [groupBy, setGroupBy] = useState<"ac" | "pc" | "district" | "tehsil" | "block">("ac");
  const [compareMetric, setCompareMetric] = useState(METRIC_OPTIONS[0].key);
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const compact = useIsCompactViewport(640);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErr("");
    const qs = toQueryParams(filters, { group_by: groupBy });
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
    return (data?.breakdown || []).map((r) => ({
      ...r,
      unit_label: unitName(r, groupBy),
    }));
  }, [data, groupBy]);

  const rankOption: EChartsOption = useMemo(() => {
    const top = rows.slice(0, compact ? 10 : 15).reverse();
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      grid: { left: 6, right: compact ? 48 : 64, top: 8, bottom: 18, containLabel: true },
      xAxis: {
        type: "value",
        splitLine: { lineStyle: { color: "#F4ECDC" } },
        axisLabel: {
          color: "#6E5C4F",
          fontSize: compact ? 10 : 11,
          formatter: (v: number) => (v >= 100000 ? `${(v / 100000).toFixed(1)}L` : `${(v / 1000).toFixed(0)}k`),
        },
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
  }, [rows, compact]);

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
          radius: compact ? ["44%", "70%"] : ["48%", "74%"],
          center: ["50%", compact ? "42%" : "44%"],
          itemStyle: { borderColor: "#fff", borderWidth: 2 },
          label: compact ? { show: false } : { formatter: "{b}\n{d}%", fontSize: 11.5, color: "#2D201B" },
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
    const sorted = [...rows]
      .sort((a, b) => Number(b[compareMetric] || 0) - Number(a[compareMetric] || 0))
      .slice(0, compact ? 10 : 15)
      .reverse();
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
            formatter: (p) => (compareMetric === "females_per_1000m" ? `${p.value}` : `${p.value}%`),
          },
        },
      ],
    };
  }, [rows, compareMetric, metricMeta.color, compact]);

  if (loading && !data) {
    return <div className="py-16 text-center text-sm text-[#6E5C4F]">Loading constituency scorecard...</div>;
  }
  if (err) {
    return <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{err}</div>;
  }
  if (!k) return null;

  const total = Math.max(1, k.total_voters);
  const fPer1k = k.male_voters > 0 ? Math.round((1000 * k.female_voters) / k.male_voters) : 0;
  const youthPct = ((100 * k.youth_voters) / total).toFixed(1);
  const castePct = ((100 * k.caste_identified_voters) / total).toFixed(1);
  const topUnit = rows[0];

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-4">
        <KpiCard
          label="Total Voters"
          value={k.total_voters.toLocaleString("en-IN")}
          sub={`Across ${k.booth_count.toLocaleString("en-IN")} polling booths`}
        />
        <KpiCard
          label="Coverage"
          value={`${k.ac_count} Seat${k.ac_count === 1 ? "" : "s"}`}
          sub={`${k.district_count} District${k.district_count === 1 ? "" : "s"} selected`}
        />
        <KpiCard
          label="Women / 1,000M"
          value={`${fPer1k}`}
          sub={`${youthPct}% youth (18–25 yrs)`}
        />
        <KpiCard
          label="Caste Mapped"
          value={`${castePct}%`}
          sub={`${k.caste_identified_voters.toLocaleString("en-IN")} identified`}
        />
      </div>

      {topUnit && (
        <TakeawayBar>
          <strong>Quick Summary:</strong>{" "}
          {String(topUnit.unit_label)} is the largest unit in the current view with{" "}
          <strong>{Number(topUnit.total_voters || 0).toLocaleString("en-IN")}</strong> voters across{" "}
          <strong>{Number(topUnit.booths || 0).toLocaleString("en-IN")}</strong> booths. Overall Hindu share is{" "}
          <strong>{((100 * k.hindu_voters) / total).toFixed(1)}%</strong>, Muslim share is{" "}
          <strong>{((100 * k.muslim_voters) / total).toFixed(1)}%</strong>
          {total - k.hindu_voters - k.muslim_voters > 0 && (
            <>
              , and undetermined is{" "}
              <strong>{((100 * Math.max(0, total - k.hindu_voters - k.muslim_voters)) / total).toFixed(1)}%</strong>
            </>
          )}
          .
        </TakeawayBar>
      )}

      <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-12">
        <div className="xl:col-span-7">
          <Card
            title="Voters Ranked by Geographic Unit"
            subtitle="Tap any Assembly Constituency bar to focus filters on that seat"
            rightSlot={
              <select
                value={groupBy}
                onChange={(e) => setGroupBy(e.target.value as typeof groupBy)}
                className="w-full rounded-xl border border-[#E2D3B8] bg-white px-3 py-2 text-base font-medium text-[#1F1815] sm:w-auto sm:rounded-lg sm:px-2.5 sm:py-1.5 sm:text-xs"
              >
                {GROUP_OPTIONS.map((g) => (
                  <option key={g.value} value={g.value}>
                    Group by {g.label}
                  </option>
                ))}
              </select>
            }
          >
            <EChartBox
              option={rankOption}
              height={370}
              mobileHeight={300}
              onBarClick={(name) => {
                if (groupBy === "ac") {
                  const m = name.match(/^AC\s+(\d+)\s+·\s+(.+)$/);
                  if (m) onSelectAc(Number(m[1]), m[2].replace("…", ""));
                }
              }}
            />
          </Card>
        </div>

        <div className="xl:col-span-5">
          <Card title="Social Category Breakdown" subtitle="Distribution of General, OBC, SC, and ST voters">
            <EChartBox option={categoryPieOption} height={370} mobileHeight={270} />
          </Card>
        </div>
      </div>

      <Card
        title="Compare Units on a Single Demographic Metric"
        subtitle="Clean one-metric comparison with zero cluttered multi-axis bars"
        rightSlot={
          <select
            value={compareMetric}
            onChange={(e) => setCompareMetric(e.target.value)}
            className="w-full rounded-xl border border-[#E2D3B8] bg-white px-3 py-2 text-base font-medium text-[#1F1815] sm:w-auto sm:rounded-lg sm:px-2.5 sm:py-1.5 sm:text-xs"
          >
            {METRIC_OPTIONS.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </select>
        }
      >
        <EChartBox option={compareOption} height={360} mobileHeight={290} />
      </Card>

      <Card title="Complete Scorecard Table" subtitle="All metrics across the current geographic grouping">
        <SimpleTable
          rows={rows}
          maxHeight={400}
          onRowClick={
            groupBy === "ac"
              ? (r) => {
                  if (r.ac_no) onSelectAc(Number(r.ac_no), String(r.ac_name || ""));
                }
              : undefined
          }
          mobileCard={(r) => (
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 font-bold text-[#1F1815]">{String(r.unit_label)}</div>
                <span className="shrink-0 rounded-lg bg-[#FDF2DF] px-2 py-0.5 text-xs font-bold text-[#821912]">
                  {Number(r.total_voters || 0).toLocaleString("en-IN")} voters
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px] text-[#5C4E45]">
                <span className="rounded bg-[#FAF4E8] px-2 py-0.5">{Number(r.booths || 0).toLocaleString("en-IN")} booths</span>
                <span className="rounded bg-[#FAF4E8] px-2 py-0.5">OBC {String(r.obc_pct ?? 0)}%</span>
                <span className="rounded bg-[#FAF4E8] px-2 py-0.5">Muslim {String(r.muslim_pct ?? 0)}%</span>
                <span className="rounded bg-[#FAF4E8] px-2 py-0.5">SC {String(r.sc_pct ?? 0)}%</span>
                <span className="rounded bg-[#FAF4E8] px-2 py-0.5">Youth {String(r.youth_pct ?? 0)}%</span>
              </div>
            </div>
          )}
          columns={[
            { key: "unit_label", label: "Unit" },
            { key: "booths", label: "Booths", align: "right", format: (v) => Number(v || 0).toLocaleString("en-IN") },
            { key: "total_voters", label: "Voters", align: "right", format: (v) => Number(v || 0).toLocaleString("en-IN") },
            { key: "avg_booth_size", label: "Avg Booth", align: "right", format: (v) => Number(v || 0).toLocaleString("en-IN") },
            { key: "females_per_1000m", label: "Women/1000M", align: "right" },
            { key: "youth_pct", label: "Youth %", align: "right", format: (v) => `${v ?? 0}%` },
            { key: "hindu_pct", label: "Hindu %", align: "right", format: (v) => `${v ?? 0}%` },
            { key: "muslim_pct", label: "Muslim %", align: "right", format: (v) => `${v ?? 0}%` },
            { key: "obc_pct", label: "OBC %", align: "right", format: (v) => `${v ?? 0}%` },
            { key: "sc_pct", label: "SC %", align: "right", format: (v) => `${v ?? 0}%` },
            { key: "general_pct", label: "Gen %", align: "right", format: (v) => `${v ?? 0}%` },
            { key: "caste_coverage_pct", label: "Coverage %", align: "right", format: (v) => `${v ?? 0}%` },
          ]}
        />
      </Card>
    </div>
  );
}
