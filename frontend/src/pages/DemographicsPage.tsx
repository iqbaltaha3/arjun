import { useEffect, useMemo, useState } from "react";
import type { EChartsOption } from "echarts";
import { apiGet, toQueryParams } from "../api/client";
import { EChartBox, useIsCompactViewport } from "../components/EChartCard";
import { Card, ColorLegend, KpiCard, SimpleTable, TakeawayBar } from "../components/UiParts";
import type { GlobalFilters } from "../types";

interface DemoResponse {
  mode: "core_rollup" | "exact_voters";
  kpis: {
    total_voters: number;
    booths_count: number;
    male_voters: number;
    female_voters: number;
    avg_age: number;
    youth_18_25: number;
    direct_caste: number;
    family_caste: number;
  };
  age_buckets: { age_group: string; voters: number; male: number; female: number }[];
  age_pyramid: { age_group: string; male: number; female: number }[];
  religion_category: { religion: string; social_category: string; voters: number }[];
  top_castes: {
    caste: string;
    social_category: string;
    voters: number;
    male: number;
    female: number;
    avg_age: number;
    youth_18_25: number;
    direct_matches: number;
    family_matches: number;
  }[];
}

const CAT_COLORS: Record<string, string> = {
  General: "#0D9488",
  OBC: "#7C3AED",
  SC: "#D97706",
  ST: "#0284C7",
  Undetermined: "#CBD5E1",
  All: "#821912",
};

const REL_COLORS: Record<string, string> = {
  Hindu: "#EA580C",
  Muslim: "#0D9488",
  Undetermined: "#94A3B8",
};

export function DemographicsPage({
  filters,
  onChangeFilters,
}: {
  filters: GlobalFilters;
  onChangeFilters: (next: GlobalFilters) => void;
}) {
  const [ageChartStyle, setAgeChartStyle] = useState<"pyramid" | "bars">("pyramid");
  const [data, setData] = useState<DemoResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const compact = useIsCompactViewport(640);

  useEffect(() => {
    setLoading(true);
    const qs = toQueryParams(filters);
    apiGet<DemoResponse>(`/api/voters/demographics${qs}`)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [filters]);

  const ageOption: EChartsOption = useMemo(() => {
    if (!data) return {};
    if (ageChartStyle === "pyramid" && data.age_pyramid?.length > 0) {
      const rows = data.age_pyramid;
      const maxVal = Math.max(10, ...rows.map((r) => Math.max(r.male || 0, r.female || 0)));
      return {
        tooltip: {
          trigger: "axis",
          axisPointer: { type: "shadow" },
          formatter: (params: unknown) => {
            const arr = params as { seriesName: string; value: number; axisValue: string }[];
            return `<b>Age ${arr[0]?.axisValue}</b><br/>` + arr.map((p) => `${p.seriesName}: ${Math.abs(p.value).toLocaleString("en-IN")}`).join("<br/>");
          },
        },
        legend: { bottom: 0, textStyle: { color: "#5C4E45", fontSize: compact ? 10.5 : 12 } },
        grid: { left: 10, right: 16, top: 14, bottom: 42, containLabel: true },
        xAxis: {
          type: "value",
          min: -maxVal,
          max: maxVal,
          axisLabel: {
            color: "#6E5C4F",
            fontSize: compact ? 10 : 11,
            formatter: (v: number) => {
              const av = Math.abs(v);
              return av >= 100000 ? `${(av / 100000).toFixed(1)}L` : av >= 1000 ? `${(av / 1000).toFixed(0)}k` : `${av}`;
            },
          },
          splitLine: { lineStyle: { color: "#F4ECDC" } },
        },
        yAxis: {
          type: "category",
          axisTick: { show: false },
          data: rows.map((r) => r.age_group),
          axisLabel: { color: "#1F1815", fontWeight: 600, fontSize: compact ? 10 : 11 },
        },
        series: [
          {
            name: "Men",
            type: "bar",
            stack: "pop",
            data: rows.map((r) => -(r.male || 0)),
            itemStyle: { color: "#821912", borderRadius: [4, 0, 0, 4] },
          },
          {
            name: "Women",
            type: "bar",
            stack: "pop",
            data: rows.map((r) => r.female || 0),
            itemStyle: { color: "#D97706", borderRadius: [0, 4, 4, 0] },
          },
        ],
      };
    }

    const buckets = data.age_buckets;
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: { bottom: 0, textStyle: { color: "#5C4E45", fontSize: compact ? 10.5 : 12 } },
      grid: { left: 8, right: 12, top: 18, bottom: 44, containLabel: true },
      xAxis: { type: "category", data: buckets.map((b) => b.age_group), axisLabel: { color: "#2D201B", fontSize: compact ? 10 : 11 } },
      yAxis: { type: "value", splitLine: { lineStyle: { color: "#F4ECDC" } }, axisLabel: { color: "#6E5C4F", fontSize: compact ? 10 : 11 } },
      series: [
        { name: "Men", type: "bar", data: buckets.map((b) => b.male), itemStyle: { color: "#821912", borderRadius: [4, 4, 0, 0] } },
        { name: "Women", type: "bar", data: buckets.map((b) => b.female), itemStyle: { color: "#D97706", borderRadius: [4, 4, 0, 0] } },
      ],
    };
  }, [data, ageChartStyle, compact]);

  const relSunburstOption: EChartsOption = useMemo(() => {
    if (!data) return {};
    const byRel = new Map<string, { name: string; value: number; itemStyle: { color: string } }[]>();
    for (const r of data.religion_category) {
      const list = byRel.get(r.religion) || [];
      list.push({
        name: `${r.religion} · ${r.social_category}`,
        value: r.voters,
        itemStyle: { color: CAT_COLORS[r.social_category] || "#94A3B8" },
      });
      byRel.set(r.religion, list);
    }
    const tree = Array.from(byRel.entries()).map(([rel, children]) => ({
      name: rel,
      itemStyle: { color: REL_COLORS[rel] || "#64748B" },
      children,
    }));
    return {
      tooltip: { trigger: "item", formatter: "{b}: {c} voters" },
      series: [
        {
          type: "sunburst",
          radius: ["16%", "86%"],
          nodeClick: false,
          itemStyle: { borderColor: "#FFFDF8", borderWidth: 1.5 },
          levels: [
            {},
            {
              r0: "16%",
              r1: "50%",
              label: { rotate: "tangential", fontSize: compact ? 9 : 11, fontWeight: "bold", minAngle: 12 },
            },
            {
              r0: "50%",
              r1: "86%",
              label: { rotate: "radial", align: "right", minAngle: 10, fontSize: compact ? 8.5 : 10, overflow: "truncate", width: 72 },
            },
          ],
          data: tree,
        },
      ],
    };
  }, [data, compact]);

  const topCasteOption: EChartsOption = useMemo(() => {
    if (!data) return {};
    const top = data.top_castes.slice(0, compact ? 10 : 18).reverse();
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: { bottom: 0, textStyle: { color: "#5C4E45", fontSize: compact ? 10.5 : 12 } },
      grid: { left: 8, right: compact ? 16 : 32, top: 10, bottom: 40, containLabel: true },
      xAxis: { type: "value", splitLine: { lineStyle: { color: "#F4ECDC" } }, axisLabel: { color: "#6E5C4F", fontSize: compact ? 10 : 11 } },
      yAxis: { type: "category", data: top.map((c) => c.caste), axisLabel: { color: "#1F1815", fontSize: compact ? 10.5 : 11.5 } },
      series: [
        { name: "Direct Surname / Roll", type: "bar", stack: "total", data: top.map((c) => c.direct_matches), itemStyle: { color: "#821912" } },
        { name: "Family Household Match", type: "bar", stack: "total", data: top.map((c) => c.family_matches), itemStyle: { color: "#D97706", borderRadius: [0, 4, 4, 0] } },
      ],
    };
  }, [data, compact]);

  const k = data?.kpis;

  return (
    <div className="space-y-4 sm:space-y-5">
      {loading && !k && <div className="py-12 text-center text-sm text-[#6E5C4F]">Analyzing demographic cross-sections...</div>}

      {k && (
        <>
          {data?.mode === "core_rollup" && (
            <TakeawayBar>
              <strong>Region-Wide Summary Mode:</strong> Showing instant rollups across all matching booths (`{k.booths_count.toLocaleString("en-IN")}` booths). Narrow to `1–12` constituencies or apply any age/caste/religion filter in the top bar for voter-by-voter granularity.
            </TakeawayBar>
          )}

          <div className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-4">
            <KpiCard label="Filtered Voters" value={(k.total_voters || 0).toLocaleString("en-IN")} sub={`Across ${(k.booths_count || 0).toLocaleString("en-IN")} booths`} />
            <KpiCard label="Gender Split" value={`${(k.male_voters || 0).toLocaleString("en-IN")} M`} sub={`${(k.female_voters || 0).toLocaleString("en-IN")} Female`} />
            <KpiCard label="Avg Age & Youth" value={`${k.avg_age ?? 0} yrs`} sub={`${(k.youth_18_25 || 0).toLocaleString("en-IN")} age 18–25`} />
            <KpiCard label="Caste Mapped" value={`${((k.direct_caste || 0) + (k.family_caste || 0)).toLocaleString("en-IN")}`} sub={`${(k.direct_caste || 0).toLocaleString("en-IN")} direct · ${(k.family_caste || 0).toLocaleString("en-IN")} family`} />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-2">
            <Card
              title="Population Age & Gender Pyramid"
              subtitle="Symmetric view of Male (left) vs Female (right) across age cohorts"
              guide={{
                label: "How to read this Pyramid?",
                summary:
                  "Compares Male (crimson, left) vs Female (amber, right) voter counts in each age group. Switch to Grouped Bars to compare side-by-side heights.",
              }}
              rightSlot={
                <div className="inline-flex rounded-lg border border-[#E2D3B8] bg-[#FAF4E8] p-0.5 text-xs">
                  {(["pyramid", "bars"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setAgeChartStyle(m)}
                      className={`rounded-md px-2.5 py-1 font-bold ${ageChartStyle === m ? "bg-[#821912] text-white" : "text-[#5C4E45]"}`}
                    >
                      {m === "pyramid" ? "Pyramid" : "Grouped"}
                    </button>
                  ))}
                </div>
              }
            >
              <EChartBox option={ageOption} height={350} mobileHeight={280} />
            </Card>

            <Card
              title="Religion → Social Category Sunburst"
              subtitle="Inner ring = Religion; outer ring = Social Category. Tap any slice to cross-filter."
              guide={{
                label: "What does this Sunburst show?",
                summary:
                  "Shows the share of voters by Religion on the inner ring, split into General, OBC, SC, ST categories on the outer ring.",
                colors: "Hindu (Orange), Muslim (Teal), OBC (Purple), General (Teal), SC (Amber), ST (Blue).",
                action: "Click any inner or outer slice to cross-filter the entire dashboard to that group.",
              }}
            >
              <div className="mb-2.5">
                <ColorLegend
                  title="Category Key"
                  items={[
                    { label: "Hindu", color: "#EA580C" },
                    { label: "Muslim", color: "#0D9488" },
                    { label: "OBC", color: "#7C3AED" },
                    { label: "SC", color: "#D97706" },
                    { label: "ST", color: "#0284C7" },
                    { label: "Unmapped", color: "#CBD5E1" },
                  ]}
                />
              </div>
              <EChartBox
                option={relSunburstOption}
                height={350}
                mobileHeight={280}
                onChartClick={(p) => {
                  const nm = String(p.name || "");
                  if (["Hindu", "Muslim", "Undetermined"].includes(nm)) {
                    onChangeFilters({ ...filters, religions: [nm] });
                  } else if (nm.includes(" · ")) {
                    const [rel, cat] = nm.split(" · ");
                    onChangeFilters({
                      ...filters,
                      religions: [rel],
                      social_categories: ["General", "OBC", "SC", "ST"].includes(cat) ? [cat] : filters.social_categories,
                    });
                  }
                }}
              />
            </Card>
          </div>

          <Card
            title="Top Castes — Direct Surname vs. Household Family Resolution"
            subtitle="Click any caste bar to filter the entire app to that caste"
            guide={{
              label: "Direct Surname vs Household Match?",
              summary:
                "Crimson bars show voters directly matched from their name/surname; amber bars show family co-residents matched via unanimous household caste.",
              action: "Click any caste bar or table row below to filter all charts to that community.",
            }}
          >
            <EChartBox
              option={topCasteOption}
              height={430}
              mobileHeight={320}
              onBarClick={(casteName) => {
                if (data?.mode === "core_rollup") {
                  onChangeFilters({ ...filters, dominant_castes: [casteName] });
                } else {
                  onChangeFilters({ ...filters, castes: [casteName] });
                }
              }}
            />
          </Card>

          <Card title="Caste Demographics Breakdown" subtitle="Headcount, gender balance, average age, and youth share by caste (tap row to filter)">
            <SimpleTable
              maxHeight={340}
              rows={data?.top_castes || []}
              onRowClick={(r) => {
                const c = String(r.caste || "");
                if (!c) return;
                onChangeFilters(data?.mode === "core_rollup" ? { ...filters, dominant_castes: [c] } : { ...filters, castes: [c] });
              }}
              columns={[
                { key: "caste", label: "Caste" },
                { key: "social_category", label: "Category" },
                { key: "voters", label: "Voters", align: "right", format: (v) => Number(v || 0).toLocaleString("en-IN") },
                { key: "male", label: "Men", align: "right", format: (v) => Number(v || 0).toLocaleString("en-IN") },
                { key: "female", label: "Women", align: "right", format: (v) => Number(v || 0).toLocaleString("en-IN") },
                { key: "avg_age", label: "Avg Age", align: "right", format: (v) => `${v ?? 0} yrs` },
                { key: "youth_18_25", label: "Youth (18–25)", align: "right", format: (v) => Number(v || 0).toLocaleString("en-IN") },
              ]}
            />
          </Card>
        </>
      )}
    </div>
  );
}
