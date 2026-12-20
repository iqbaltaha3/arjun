import { useEffect, useMemo, useRef, useState } from "react";
import type { EChartsOption } from "echarts";
import { apiGet, toQueryParams } from "../api/client";
import { EChartBox, useIsCompactViewport } from "../components/EChartCard";
import { Card, ColorLegend, MobileSheet, SimpleTable, TakeawayBar } from "../components/UiParts";
import type { FilterOptions, GlobalFilters } from "../types";

interface FamiliesResponse {
  tiers: { size_tier: string; households: number; voters: number }[];
  households: {
    ac_no: number;
    part_no: number;
    section_no: string;
    section_name: string;
    house_key: string;
    house_no: string;
    members: number;
    males: number;
    females: number;
    min_age: number;
    max_age: number;
    age_span: number;
    castes: string | null;
    religions: string | null;
    composition: string;
  }[];
  section_heatmap: {
    section_name: string;
    households: number;
    voters: number;
    single_community: number;
    multi_caste: number;
    mixed_religion: number;
  }[];
}

export function FamiliesPage({
  filters,
  acOptions,
  onSelectAc,
}: {
  filters: GlobalFilters;
  acOptions: FilterOptions["acs"];
  onSelectAc: (acNo: number, acName?: string) => void;
}) {
  const [minSize, setMinSize] = useState(4);
  const [maxSize, setMaxSize] = useState(30);
  const [composition, setComposition] = useState("All");
  const [data, setData] = useState<FamiliesResponse | null>(null);
  const [scopeMsg, setScopeMsg] = useState("");
  const [activeHouse, setActiveHouse] = useState<FamiliesResponse["households"][0] | null>(null);
  const [members, setMembers] = useState<Record<string, unknown>[]>([]);
  const [mobileHouseOpen, setMobileHouseOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const compact = useIsCompactViewport(640);
  const familyCardRef = useRef<HTMLDivElement | null>(null);

  const selectHousehold = (h: FamiliesResponse["households"][0]) => {
    setActiveHouse(h);
    if (window.innerWidth < 1280) {
      setMobileHouseOpen(true);
    } else {
      window.setTimeout(() => familyCardRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 60);
    }
  };

  useEffect(() => {
    setLoading(true);
    setScopeMsg("");
    const qs = toQueryParams(filters, { min_size: minSize, max_size: maxSize, composition, limit: 200 });
    apiGet<FamiliesResponse>(`/api/voters/families${qs}`)
      .then((res) => {
        setData(res);
        if (res.households.length > 0) setActiveHouse(res.households[0]);
        else {
          setActiveHouse(null);
          setMembers([]);
        }
      })
      .catch((e: Error) => {
        setData(null);
        try {
          const parsed = JSON.parse(e.message) as { detail?: string };
          setScopeMsg(parsed.detail || e.message);
        } catch {
          setScopeMsg(e.message);
        }
      })
      .finally(() => setLoading(false));
  }, [filters, minSize, maxSize, composition]);

  useEffect(() => {
    if (!activeHouse) return;
    apiGet<{ members: Record<string, unknown>[] }>(
      `/api/voters/${activeHouse.ac_no}/${activeHouse.part_no}/house?house_key=${encodeURIComponent(activeHouse.house_key)}&section_no=${encodeURIComponent(activeHouse.section_no || "")}`,
    )
      .then((res) => setMembers(res.members))
      .catch(() => setMembers([]));
  }, [activeHouse]);

  const tierOrder = ["Single (1)", "Small (2-4)", "Joint (5-8)", "Large Joint (9-15)", "Shared Building (16+)"];
  const tiers = useMemo(() => {
    if (!data) return [];
    return [...data.tiers].sort((a, b) => tierOrder.indexOf(a.size_tier) - tierOrder.indexOf(b.size_tier));
  }, [data]);

  const hhOption: EChartsOption = useMemo(
    () => ({
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: { bottom: 0, textStyle: { fontSize: 11 } },
      grid: { left: 8, right: 14, top: 18, bottom: 42, containLabel: true },
      xAxis: {
        type: "category",
        data: tiers.map((t) => (compact ? t.size_tier.replace("Shared Building", "Shared") : t.size_tier)),
        axisLabel: { color: "#2D201B", fontSize: compact ? 10 : 11, rotate: compact ? 18 : 0 },
      },
      yAxis: { type: "value", splitLine: { lineStyle: { color: "#F4ECDC" } }, axisLabel: { color: "#6E5C4F", fontSize: 10.5 } },
      series: [
        { name: "Households", type: "bar", data: tiers.map((t) => t.households), itemStyle: { color: "#821912", borderRadius: [4, 4, 0, 0] } },
        { name: "Total Voters", type: "bar", data: tiers.map((t) => t.voters), itemStyle: { color: "#D97706", borderRadius: [4, 4, 0, 0] } },
      ],
    }),
    [tiers, compact],
  );

  const ageSpanBubbleOption: EChartsOption = useMemo(() => {
    if (!data) return {};
    const compColors: Record<string, string> = {
      "Single Community": "#0D9488",
      "Multi-Caste": "#D97706",
      "Mixed Religion": "#DC2626",
    };
    return {
      tooltip: {
        trigger: "item",
        formatter: (p: unknown) => {
          const h = (p as { data?: { h?: FamiliesResponse["households"][0] } }).data?.h;
          return h
            ? `<b>House ${h.house_no}</b> (${h.section_name})<br/>Members: ${h.members} (${h.males}M / ${h.females}F)<br/>Ages: ${h.min_age}–${h.max_age} yrs (span ${h.age_span}y)<br/>${h.composition} · ${h.castes || "-"}`
            : "";
        },
      },
      grid: { left: 28, right: 20, top: 28, bottom: 38, containLabel: true },
      xAxis: { type: "value", name: "Members", nameLocation: "middle", nameGap: 26, nameTextStyle: { fontWeight: 700, color: "#2D201B" }, splitLine: { lineStyle: { color: "#F4ECDC" } } },
      yAxis: { type: "value", name: "Age Span (yrs)", nameLocation: "middle", nameGap: 36, nameTextStyle: { fontWeight: 700, color: "#2D201B" }, splitLine: { lineStyle: { color: "#F4ECDC" } } },
      series: [
        {
          type: "scatter",
          data: data.households.map((h) => ({
            value: [h.members, h.age_span],
            h,
            symbolSize: Math.max(7, Math.min(24, h.members * 1.1)),
            itemStyle: { color: compColors[h.composition] || "#64748B", opacity: 0.78, borderColor: "#FFFDF8", borderWidth: 1 },
          })),
        },
      ],
    };
  }, [data]);

  const sectionOption: EChartsOption = useMemo(() => {
    const rows = [...(data?.section_heatmap || [])].reverse();
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: { bottom: 0, textStyle: { fontSize: 11 } },
      grid: { left: 8, right: 16, top: 10, bottom: 40, containLabel: true },
      xAxis: { type: "value", splitLine: { lineStyle: { color: "#F4ECDC" } } },
      yAxis: { type: "category", data: rows.map((r) => r.section_name), axisLabel: { fontSize: 10.5, width: 110, overflow: "truncate" } },
      series: [
        { name: "Single Community", type: "bar", stack: "s", data: rows.map((r) => r.single_community), itemStyle: { color: "#0D9488" } },
        { name: "Multi-Caste", type: "bar", stack: "s", data: rows.map((r) => r.multi_caste), itemStyle: { color: "#D97706" } },
        { name: "Mixed Religion", type: "bar", stack: "s", data: rows.map((r) => r.mixed_religion), itemStyle: { color: "#DC2626" } },
      ],
    };
  }, [data]);

  const familyGraphOption: EChartsOption = useMemo(() => {
    if (members.length === 0) return {};
    const shown = members.slice(0, 14);
    const head = shown[0];
    const relColors: Record<string, string> = { Hindu: "#EA580C", Muslim: "#0D9488", Undetermined: "#94A3B8" };
    const nodes = shown.map((m, idx) => {
      const firstNm = String(m.name || "").split(" ")[0];
      return {
        id: String(idx),
        name: `${firstNm} (${String(m.age)}y)`,
        symbolSize: idx === 0 ? 34 : 20,
        itemStyle: {
          color: relColors[String(m.religion || "Undetermined")] || "#821912",
          borderColor: idx === 0 ? "#1F1815" : "#FFFDF8",
          borderWidth: idx === 0 ? 2.5 : 1.2,
        },
        label: {
          show: true,
          fontSize: idx === 0 ? 11 : 10,
          fontWeight: idx === 0 ? ("bold" as const) : ("normal" as const),
          color: "#1F1815",
          position: idx === 0 ? ("bottom" as const) : ("top" as const),
          distance: idx === 0 ? 8 : 5,
          backgroundColor: "rgba(255, 253, 248, 0.9)",
          borderRadius: 4,
          padding: [2, 4],
        },
        member: m,
      };
    });
    const links = shown.slice(1).map((m, idx) => ({
      source: "0",
      target: String(idx + 1),
      label: { show: shown.length <= 10, formatter: String(m.relation_type || ""), fontSize: 9, color: "#6E5C4F" },
      lineStyle: { color: "#D6C4A3", width: 1.5, curveness: 0.1 },
    }));
    return {
      tooltip: {
        formatter: (p: unknown) => {
          const m = (p as { data?: { member?: Record<string, unknown> } }).data?.member;
          return m
            ? `<b>${m.name}</b><br/>${m.age} yrs · ${m.gender}<br/>${m.relation_type}: ${m.relative_name}<br/>${m.religion} · ${m.caste}`
            : `House #${head.house_no}`;
        },
      },
      series: [
        {
          type: "graph",
          layout: shown.length > 8 ? "circular" : "force",
          circular: { rotateLabel: false },
          roam: true,
          left: "12%",
          right: "12%",
          top: "14%",
          bottom: "14%",
          labelLayout: { hideOverlap: true },
          force: { repulsion: 260, edgeLength: 75 },
          data: nodes,
          links,
        },
      ],
    };
  }, [members]);

  const rosterTable = (
    <SimpleTable
      maxHeight={320}
      rows={members}
      columns={[
        { key: "serial_no", label: "Sr#", align: "right" },
        { key: "name", label: "Voter Name" },
        { key: "age", label: "Age", align: "right" },
        { key: "gender", label: "Gender" },
        { key: "relation_type", label: "Rel" },
        { key: "relative_name", label: "Relative" },
        { key: "caste", label: "Caste" },
        { key: "religion", label: "Religion" },
      ]}
    />
  );

  const controlCls =
    "rounded-xl border border-[#E2D3B8] bg-white px-3 py-2 text-base text-[#1F1815] focus:border-[#821912] focus:outline-none sm:rounded-lg sm:px-2.5 sm:py-1.5 sm:text-xs";

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#E8DBC2] bg-white p-3.5 shadow-xs sm:px-5 sm:py-3">
        <div className="flex items-center gap-1.5 text-xs">
          <span className="font-semibold text-[#5C4E45]">Family Size:</span>
          <input type="number" min={1} max={50} value={minSize} onChange={(e) => setMinSize(Number(e.target.value) || 1)} className={`w-16 ${controlCls}`} />
          <span>–</span>
          <input type="number" min={1} max={99} value={maxSize} onChange={(e) => setMaxSize(Number(e.target.value) || 30)} className={`w-16 ${controlCls}`} />
        </div>

        <select value={composition} onChange={(e) => setComposition(e.target.value)} className={controlCls}>
          <option value="All">All Household Types</option>
          <option value="Single Community">Single Community</option>
          <option value="Multi-Caste">Multi-Caste Houses</option>
          <option value="Mixed Religion">Mixed Religion</option>
        </select>

        {scopeMsg && (
          <select
            value=""
            onChange={(e) => {
              const id = Number(e.target.value);
              const hit = acOptions.find((a) => a.ac_no === id);
              if (id) onSelectAc(id, hit?.ac_name);
            }}
            className={`font-semibold text-[#821912] ${controlCls}`}
          >
            <option value="">Pick a Constituency to inspect families...</option>
            {acOptions.map((a) => <option key={a.ac_no} value={a.ac_no}>AC {a.ac_no} · {a.ac_name}</option>)}
          </select>
        )}
      </div>

      {scopeMsg && (
        <TakeawayBar>
          <strong>Scope Needed for Household Clustering:</strong> {scopeMsg} Choose any constituency from the dropdown above or sidebar.
        </TakeawayBar>
      )}

      {loading && !data && !scopeMsg && <div className="py-12 text-center text-sm text-[#6E5C4F]">Grouping households by house number &amp; locality...</div>}

      {data && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-2">
            <Card
              title="Households & Voters by Family Size"
              subtitle="Compares household count vs total electorate across joint-family tiers"
              guide={{
                label: "What does this chart show?",
                summary:
                  "Groups registered homes by voter headcount — from Single (1) and Small (2–4) up to Large Joint (9–15) — comparing number of families against total voters they represent.",
              }}
            >
              <EChartBox option={hhOption} height={300} mobileHeight={250} />
            </Card>
            <Card
              title="Household Size vs. Age Span"
              subtitle="Bubble size scales with family size. Click any bubble to inspect its full member roster."
              guide={{
                label: "How to read this bubble plot?",
                summary:
                  "Plots number of voters in a home (X-axis) against the age gap between oldest and youngest member (Y-axis) to spot multi-generation joint families.",
                colors: "Teal = Single Community · Amber = Multi-Caste · Red = Mixed Religion.",
                action: "Click any bubble to jump to that home's Family Tree and full co-resident roster.",
              }}
            >
              <div className="mb-2.5">
                <ColorLegend
                  title="Household Type"
                  items={[
                    { label: "Single Community", color: "#0D9488" },
                    { label: "Multi-Caste", color: "#D97706" },
                    { label: "Mixed Religion", color: "#DC2626" },
                  ]}
                />
              </div>
              <EChartBox
                option={ageSpanBubbleOption}
                height={300}
                mobileHeight={250}
                onChartClick={(p) => {
                  const h = (p.data as { h?: FamiliesResponse["households"][0] } | undefined)?.h;
                  if (h) selectHousehold(h);
                }}
              />
            </Card>
          </div>

          <Card
            title="Locality / Section Household Composition"
            subtitle="Shows top sections split by Single-Community vs Multi-Caste vs Mixed-Religion houses"
            guide={{
              label: "What does Locality Composition show?",
              summary: "Breaks down top mohallas/villages by whether houses share a single caste/community or bring together multiple communities.",
            }}
          >
            <EChartBox option={sectionOption} height={310} mobileHeight={260} />
          </Card>

          <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-12">
            <div className="xl:col-span-6">
              <Card
                title="Matching Households"
                subtitle="Sorted by largest family & widest age span (click any row to inspect family network)"
              >
                <SimpleTable
                  maxHeight={420}
                  rows={data.households}
                  onRowClick={(r) => {
                    selectHousehold(r as unknown as FamiliesResponse["households"][0]);
                  }}
                  columns={[
                    { key: "part_no", label: "Booth", align: "right" },
                    { key: "house_no", label: "House #" },
                    { key: "section_name", label: "Mohalla / Locality" },
                    { key: "members", label: "Size", align: "right" },
                    { key: "age_span", label: "Span", align: "right", format: (v) => `${v}y` },
                    { key: "castes", label: "Castes" },
                    { key: "composition", label: "Type" },
                  ]}
                />
              </Card>
            </div>

            <div ref={familyCardRef} className="hidden scroll-mt-4 xl:col-span-6 xl:block">
              <Card
                title={activeHouse ? `House #${activeHouse.house_no} (${activeHouse.section_name})` : "Family Tree & Member Roster"}
                subtitle={activeHouse ? `${activeHouse.members} co-residents · ${activeHouse.composition}` : "Tap a household row"}
              >
                {members.length > 0 && (
                  <>
                    <div className="mb-2">
                      <ColorLegend
                        title="Node Religion"
                        items={[
                          { label: "Hindu", color: "#EA580C" },
                          { label: "Muslim", color: "#0D9488" },
                          { label: "Undetermined", color: "#94A3B8" },
                        ]}
                      />
                    </div>
                    <EChartBox option={familyGraphOption} height={260} />
                  </>
                )}
                <div className="mt-3">{rosterTable}</div>
              </Card>
            </div>
          </div>

          {activeHouse && (
            <MobileSheet open={mobileHouseOpen} onClose={() => setMobileHouseOpen(false)} title={`House #${activeHouse.house_no}`} subtitle={`${activeHouse.section_name} · ${activeHouse.members} members`}>
              {members.length > 0 && <EChartBox option={familyGraphOption} height={220} />}
              <div className="mt-2">{rosterTable}</div>
            </MobileSheet>
          )}
        </>
      )}
    </div>
  );
}
