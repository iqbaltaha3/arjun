import { useEffect, useMemo, useState } from "react";
import type { EChartsOption } from "echarts";
import { apiGet, toQueryParams } from "../api/client";
import { EChartBox, useIsCompactViewport } from "../components/EChartCard";
import { Card, KpiCard, SimpleTable } from "../components/UiParts";
import type { FilterOptions, GlobalFilters } from "../types";

interface DemoResponse {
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

export function DemographicsPage({
  filters,
  acOptions,
  onSelectAc,
}: {
  filters: GlobalFilters;
  acOptions: FilterOptions["acs"];
  onSelectAc: (acNo: number, acName?: string) => void;
}) {
  const [selectedAc, setSelectedAc] = useState<number>(filters.ac_no || 256);
  const [religion, setReligion] = useState("");
  const [category, setCategory] = useState("");
  const [gender, setGender] = useState("");
  const [caste, setCaste] = useState("");
  const [splitGender, setSplitGender] = useState(true);
  const [data, setData] = useState<DemoResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const compact = useIsCompactViewport(640);

  useEffect(() => {
    if (filters.ac_no !== undefined) setSelectedAc(filters.ac_no);
    else if (acOptions.length > 0 && !acOptions.some((a) => a.ac_no === selectedAc)) setSelectedAc(acOptions[0].ac_no);
  }, [filters.ac_no, acOptions, selectedAc]);

  useEffect(() => {
    const activeNos = filters.ac_nos && filters.ac_nos.length > 0 ? filters.ac_nos : [selectedAc];
    if (activeNos.length === 0 || !activeNos[0]) return;
    setLoading(true);
    const qs = toQueryParams(
      { ac_nos: activeNos, part_no: filters.part_no },
      {
        religion: religion || undefined,
        social_category: category || undefined,
        gender: gender || undefined,
        caste: caste.trim() || undefined,
      },
    );
    apiGet<DemoResponse>(`/api/voters/demographics${qs}`)
      .then(setData)
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [selectedAc, filters.ac_nos, filters.part_no, religion, category, gender, caste]);

  const ageOption: EChartsOption = useMemo(() => {
    if (!data) return {};
    const buckets = data.age_buckets;
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: { bottom: 0, textStyle: { color: "#5C4E45", fontSize: compact ? 10.5 : 12 } },
      grid: { left: 8, right: 12, top: 18, bottom: 44, containLabel: true },
      xAxis: { type: "category", data: buckets.map((b) => b.age_group), axisLabel: { color: "#2D201B", fontSize: compact ? 10 : 11.5 } },
      yAxis: { type: "value", splitLine: { lineStyle: { color: "#F4ECDC" } }, axisLabel: { color: "#6E5C4F", fontSize: compact ? 10 : 11 } },
      series: splitGender
        ? [
            { name: "Men", type: "bar", data: buckets.map((b) => b.male), itemStyle: { color: "#821912", borderRadius: [4, 4, 0, 0] } },
            { name: "Women", type: "bar", data: buckets.map((b) => b.female), itemStyle: { color: "#D97706", borderRadius: [4, 4, 0, 0] } },
          ]
        : [{ name: "Total Voters", type: "bar", data: buckets.map((b) => b.voters), itemStyle: { color: "#821912", borderRadius: [4, 4, 0, 0] } }],
    };
  }, [data, splitGender, compact]);

  const topCasteOption: EChartsOption = useMemo(() => {
    if (!data) return {};
    const top15 = data.top_castes.slice(0, compact ? 10 : 15).reverse();
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: { bottom: 0, textStyle: { color: "#5C4E45", fontSize: compact ? 10.5 : 12 } },
      grid: { left: 8, right: compact ? 16 : 32, top: 10, bottom: 40, containLabel: true },
      xAxis: { type: "value", splitLine: { lineStyle: { color: "#F4ECDC" } }, axisLabel: { color: "#6E5C4F", fontSize: compact ? 10 : 11 } },
      yAxis: { type: "category", data: top15.map((c) => c.caste), axisLabel: { color: "#1F1815", fontSize: compact ? 10.5 : 11.5 } },
      series: [
        { name: "Surname Match", type: "bar", stack: "total", data: top15.map((c) => c.direct_matches), itemStyle: { color: "#821912" } },
        {
          name: "Family-Verified",
          type: "bar",
          stack: "total",
          data: top15.map((c) => c.family_matches),
          itemStyle: { color: "#D97706", borderRadius: [0, 4, 4, 0] },
        },
      ],
    };
  }, [data, compact]);

  const k = data?.kpis;
  const selectCls =
    "rounded-xl border border-[#E2D3B8] bg-white px-3 py-2 text-base text-[#1F1815] focus:border-[#821912] focus:outline-none sm:rounded-lg sm:px-2.5 sm:py-1.5 sm:text-xs";

  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-[#E8DBC2] bg-white p-3.5 shadow-xs sm:flex sm:flex-wrap sm:items-center sm:gap-3 sm:px-5 sm:py-3">
        <select
          value={selectedAc}
          onChange={(e) => {
            const id = Number(e.target.value);
            const hit = acOptions.find((a) => a.ac_no === id);
            setSelectedAc(id);
            onSelectAc(id, hit?.ac_name);
          }}
          className={`col-span-2 font-semibold sm:col-span-1 ${selectCls}`}
        >
          {acOptions.map((a) => (
            <option key={a.ac_no} value={a.ac_no}>
              AC {a.ac_no} · {a.ac_name}
            </option>
          ))}
        </select>

        <select value={religion} onChange={(e) => setReligion(e.target.value)} className={selectCls}>
          <option value="">All Religions</option>
          <option value="Hindu">Hindu</option>
          <option value="Muslim">Muslim</option>
          <option value="Undetermined">Other / Unmapped</option>
        </select>

        <select value={category} onChange={(e) => setCategory(e.target.value)} className={selectCls}>
          <option value="">All Categories</option>
          <option value="General">General</option>
          <option value="OBC">OBC</option>
          <option value="SC">SC</option>
          <option value="ST">ST</option>
        </select>

        <select value={gender} onChange={(e) => setGender(e.target.value)} className={selectCls}>
          <option value="">All Genders</option>
          <option value="Male">Men</option>
          <option value="Female">Women</option>
        </select>

        <input
          type="text"
          value={caste}
          onChange={(e) => setCaste(e.target.value)}
          placeholder="Filter caste (e.g. Yadav, Patel)"
          className={`col-span-2 sm:col-span-1 ${selectCls}`}
        />
      </div>

      {loading && !k && <div className="py-12 text-center text-sm text-[#6E5C4F]">Analyzing voter demographics...</div>}

      {k && (
        <>
          <div className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-4">
            <KpiCard label="Filtered Voters" value={k.total_voters.toLocaleString("en-IN")} sub={`Across ${k.booths_count} booths`} />
            <KpiCard
              label="Gender Split"
              value={`${k.male_voters.toLocaleString("en-IN")} M`}
              sub={`${k.female_voters.toLocaleString("en-IN")} Female`}
            />
            <KpiCard label="Avg Age & Youth" value={`${k.avg_age ?? 0} yrs`} sub={`${k.youth_18_25.toLocaleString("en-IN")} age 18–25`} />
            <KpiCard
              label="Caste Mapped"
              value={`${(k.direct_caste + k.family_caste).toLocaleString("en-IN")}`}
              sub={`${k.direct_caste.toLocaleString("en-IN")} surname · ${k.family_caste.toLocaleString("en-IN")} family`}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-2">
            <Card
              title="Voter Age Distribution"
              subtitle="First-time and youth cohorts compared against senior voters"
              rightSlot={
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[#5C4E45]">
                  <input type="checkbox" checked={splitGender} onChange={(e) => setSplitGender(e.target.checked)} />
                  Split Men / Women
                </label>
              }
            >
              <EChartBox option={ageOption} height={340} mobileHeight={260} />
            </Card>

            <Card title="Top Castes (Surname vs Family)" subtitle="Maroon = surname match, Saffron = family-verified">
              <EChartBox option={topCasteOption} height={340} mobileHeight={290} />
            </Card>
          </div>

          <Card title="Complete Caste Breakdown" subtitle="Detailed voter counts, gender split, and youth totals">
            <SimpleTable
              maxHeight={380}
              rows={data.top_castes}
              mobileCard={(c) => (
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-bold text-[#1F1815]">
                      {String(c.caste)} <span className="text-xs font-normal text-[#6E5C4F]">({String(c.social_category)})</span>
                    </div>
                    <span className="rounded-lg bg-[#FDF2DF] px-2 py-0.5 text-xs font-bold text-[#821912]">
                      {Number(c.voters || 0).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 text-[11px] text-[#5C4E45]">
                    <span>Men {Number(c.male || 0).toLocaleString("en-IN")}</span>
                    <span>Women {Number(c.female || 0).toLocaleString("en-IN")}</span>
                    <span>Youth {Number(c.youth_18_25 || 0).toLocaleString("en-IN")}</span>
                    <span>Avg {String(c.avg_age)}y</span>
                  </div>
                </div>
              )}
              columns={[
                { key: "caste", label: "Caste" },
                { key: "social_category", label: "Category" },
                { key: "voters", label: "Total Voters", align: "right", format: (v) => Number(v || 0).toLocaleString("en-IN") },
                { key: "male", label: "Men", align: "right", format: (v) => Number(v || 0).toLocaleString("en-IN") },
                { key: "female", label: "Women", align: "right", format: (v) => Number(v || 0).toLocaleString("en-IN") },
                { key: "avg_age", label: "Avg Age", align: "right" },
                { key: "youth_18_25", label: "Youth (18–25)", align: "right", format: (v) => Number(v || 0).toLocaleString("en-IN") },
                { key: "direct_matches", label: "Direct Surname", align: "right", format: (v) => Number(v || 0).toLocaleString("en-IN") },
                { key: "family_matches", label: "Family Link", align: "right", format: (v) => Number(v || 0).toLocaleString("en-IN") },
              ]}
            />
          </Card>
        </>
      )}
    </div>
  );
}
