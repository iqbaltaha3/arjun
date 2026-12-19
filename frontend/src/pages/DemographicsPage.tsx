import { useEffect, useMemo, useState } from "react";
import type { EChartsOption } from "echarts";
import { apiGet, toQueryParams } from "../api/client";
import { EChartBox } from "../components/EChartCard";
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
      legend: { bottom: 0, textStyle: { color: "#475569" } },
      grid: { left: 12, right: 16, top: 18, bottom: 44, containLabel: true },
      xAxis: { type: "category", data: buckets.map((b) => b.age_group), axisLabel: { color: "#334155", fontSize: 11.5 } },
      yAxis: { type: "value", splitLine: { lineStyle: { color: "#f1f5f9" } }, axisLabel: { color: "#64748b" } },
      series: splitGender
        ? [
            { name: "Men", type: "bar", data: buckets.map((b) => b.male), itemStyle: { color: "#2563eb", borderRadius: [4, 4, 0, 0] } },
            { name: "Women", type: "bar", data: buckets.map((b) => b.female), itemStyle: { color: "#e11d48", borderRadius: [4, 4, 0, 0] } },
          ]
        : [{ name: "Total Voters", type: "bar", data: buckets.map((b) => b.voters), itemStyle: { color: "#2563eb", borderRadius: [4, 4, 0, 0] } }],
    };
  }, [data, splitGender]);

  const topCasteOption: EChartsOption = useMemo(() => {
    if (!data) return {};
    const top15 = data.top_castes.slice(0, 15).reverse();
    return {
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      legend: { bottom: 0, textStyle: { color: "#475569" } },
      grid: { left: 12, right: 32, top: 10, bottom: 40, containLabel: true },
      xAxis: { type: "value", splitLine: { lineStyle: { color: "#f1f5f9" } }, axisLabel: { color: "#64748b" } },
      yAxis: { type: "category", data: top15.map((c) => c.caste), axisLabel: { color: "#1e293b", fontSize: 11.5 } },
      series: [
        { name: "Surname Match", type: "bar", stack: "total", data: top15.map((c) => c.direct_matches), itemStyle: { color: "#2563eb" } },
        {
          name: "Family-Verified",
          type: "bar",
          stack: "total",
          data: top15.map((c) => c.family_matches),
          itemStyle: { color: "#10b981", borderRadius: [0, 4, 4, 0] },
        },
      ],
    };
  }, [data]);

  const k = data?.kpis;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-xs">
        <select
          value={selectedAc}
          onChange={(e) => {
            const id = Number(e.target.value);
            const hit = acOptions.find((a) => a.ac_no === id);
            setSelectedAc(id);
            onSelectAc(id, hit?.ac_name);
          }}
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-800"
        >
          {acOptions.map((a) => (
            <option key={a.ac_no} value={a.ac_no}>
              AC {a.ac_no} · {a.ac_name}
            </option>
          ))}
        </select>

        <select value={religion} onChange={(e) => setReligion(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs">
          <option value="">All Religions</option>
          <option value="Hindu">Hindu</option>
          <option value="Muslim">Muslim</option>
          <option value="Undetermined">Other / Unmapped</option>
        </select>

        <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs">
          <option value="">All Social Categories</option>
          <option value="General">General</option>
          <option value="OBC">OBC</option>
          <option value="SC">SC</option>
          <option value="ST">ST</option>
        </select>

        <select value={gender} onChange={(e) => setGender(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs">
          <option value="">All Genders</option>
          <option value="Male">Men</option>
          <option value="Female">Women</option>
        </select>

        <input
          type="text"
          value={caste}
          onChange={(e) => setCaste(e.target.value)}
          placeholder="Filter caste (e.g. Yadav, Patel)"
          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
        />
      </div>

      {loading && !k && <div className="py-12 text-center text-sm text-slate-500">Analyzing voter demographics...</div>}

      {k && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard label="Filtered Voters" value={k.total_voters.toLocaleString("en-IN")} sub={`Across ${k.booths_count} booths`} />
            <KpiCard
              label="Gender Split"
              value={`${k.male_voters.toLocaleString("en-IN")} M`}
              sub={`${k.female_voters.toLocaleString("en-IN")} Female voters`}
            />
            <KpiCard label="Average Age & Youth" value={`${k.avg_age ?? 0} yrs`} sub={`${k.youth_18_25.toLocaleString("en-IN")} voters age 18–25`} />
            <KpiCard
              label="Caste Identification"
              value={`${(k.direct_caste + k.family_caste).toLocaleString("en-IN")}`}
              sub={`${k.direct_caste.toLocaleString("en-IN")} surname · ${k.family_caste.toLocaleString("en-IN")} family`}
            />
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            <Card
              title="Voter Age Distribution"
              subtitle="First-time and youth cohorts compared against senior voters"
              rightSlot={
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600">
                  <input type="checkbox" checked={splitGender} onChange={(e) => setSplitGender(e.target.checked)} />
                  Split Men / Women
                </label>
              }
            >
              <EChartBox option={ageOption} height={340} />
            </Card>

            <Card title="Top 15 Castes (Surname vs Family-Verified)" subtitle="Blue = direct surname match, Green = propagated via shared household">
              <EChartBox option={topCasteOption} height={340} />
            </Card>
          </div>

          <Card title="Complete Caste Breakdown" subtitle="Click any caste filter above or inspect detailed counts here">
            <SimpleTable
              maxHeight={380}
              rows={data.top_castes}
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
