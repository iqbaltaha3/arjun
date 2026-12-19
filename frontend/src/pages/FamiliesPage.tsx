import { useEffect, useMemo, useState } from "react";
import type { EChartsOption } from "echarts";
import { apiGet, toQueryParams } from "../api/client";
import { EChartBox } from "../components/EChartCard";
import { Card, SimpleTable } from "../components/UiParts";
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
    castes: string | null;
    religions: string | null;
    composition: string;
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
  const [selectedAc, setSelectedAc] = useState<number>(filters.ac_no || 256);
  const [minSize, setMinSize] = useState(4);
  const [maxSize, setMaxSize] = useState(30);
  const [composition, setComposition] = useState("");
  const [data, setData] = useState<FamiliesResponse | null>(null);
  const [activeHouse, setActiveHouse] = useState<FamiliesResponse["households"][0] | null>(null);
  const [members, setMembers] = useState<Record<string, unknown>[]>([]);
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
      { min_size: minSize, max_size: maxSize, composition: composition || undefined, limit: 150 },
    );
    apiGet<FamiliesResponse>(`/api/voters/families${qs}`)
      .then((res) => {
        setData(res);
        if (res.households.length > 0) setActiveHouse(res.households[0]);
        else {
          setActiveHouse(null);
          setMembers([]);
        }
      })
      .catch(() => setData(null))
      .finally(() => setLoading(false));
  }, [selectedAc, filters.ac_nos, filters.part_no, minSize, maxSize, composition]);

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
      grid: { left: 12, right: 20, top: 18, bottom: 20, containLabel: true },
      xAxis: { type: "category", data: tiers.map((t) => t.size_tier), axisLabel: { color: "#334155", fontSize: 11 } },
      yAxis: { type: "value", splitLine: { lineStyle: { color: "#f1f5f9" } }, axisLabel: { color: "#64748b" } },
      series: [
        {
          name: "Households",
          type: "bar",
          data: tiers.map((t) => t.households),
          itemStyle: { color: "#2563eb", borderRadius: [5, 5, 0, 0] },
          label: { show: true, position: "top", fontSize: 11, color: "#0f172a" },
        },
      ],
    }),
    [tiers],
  );

  const votersTierOption: EChartsOption = useMemo(
    () => ({
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      grid: { left: 12, right: 20, top: 18, bottom: 20, containLabel: true },
      xAxis: { type: "category", data: tiers.map((t) => t.size_tier), axisLabel: { color: "#334155", fontSize: 11 } },
      yAxis: { type: "value", splitLine: { lineStyle: { color: "#f1f5f9" } }, axisLabel: { color: "#64748b" } },
      series: [
        {
          name: "Voters",
          type: "bar",
          data: tiers.map((t) => t.voters),
          itemStyle: { color: "#0d9488", borderRadius: [5, 5, 0, 0] },
          label: { show: true, position: "top", fontSize: 11, color: "#0f172a" },
        },
      ],
    }),
    [tiers],
  );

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

        <label className="flex items-center gap-1.5 text-xs text-slate-600">
          Min Family Size:
          <input
            type="number"
            min={1}
            max={50}
            value={minSize}
            onChange={(e) => setMinSize(Number(e.target.value) || 1)}
            className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-xs"
          />
        </label>

        <label className="flex items-center gap-1.5 text-xs text-slate-600">
          Max Size:
          <input
            type="number"
            min={1}
            max={200}
            value={maxSize}
            onChange={(e) => setMaxSize(Number(e.target.value) || 50)}
            className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-xs"
          />
        </label>

        <select value={composition} onChange={(e) => setComposition(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs">
          <option value="">All Compositions</option>
          <option value="Single Community">Single Community</option>
          <option value="Multi-Caste">Multi-Caste</option>
          <option value="Mixed Religion">Mixed Religion</option>
        </select>
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card title="Households by Family Size Tier" subtitle="Number of physical homes grouped by registered voter count">
          <EChartBox option={hhOption} height={300} />
        </Card>
        <Card title="Total Voters Living in Each Tier" subtitle="Reveals where joint-family vote clusters dominate">
          <EChartBox option={votersTierOption} height={300} />
        </Card>
      </div>

      {loading && !data ? (
        <div className="py-10 text-center text-sm text-slate-500">Scanning households...</div>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="xl:col-span-7">
            <Card title="Household Leaderboard" subtitle="Click any household to inspect every registered voter living there">
              <SimpleTable
                maxHeight={400}
                rows={data?.households || []}
                onRowClick={(r) => setActiveHouse(r as unknown as FamiliesResponse["households"][0])}
                columns={[
                  { key: "part_no", label: "Booth", align: "right" },
                  { key: "house_no", label: "House #" },
                  { key: "section_name", label: "Mohalla / Locality" },
                  { key: "members", label: "Voters", align: "right" },
                  { key: "castes", label: "Caste(s)" },
                  { key: "composition", label: "Mix" },
                ]}
              />
            </Card>
          </div>
          <div className="xl:col-span-5">
            <Card
              title={activeHouse ? `Family Roster · Booth #${activeHouse.part_no} · House ${activeHouse.house_no}` : "Family Roster"}
              subtitle={activeHouse ? `${activeHouse.section_name} (${activeHouse.members} registered voters)` : "Select a household"}
            >
              <SimpleTable
                maxHeight={400}
                rows={members}
                columns={[
                  { key: "serial_no", label: "Sr#", align: "right" },
                  { key: "name", label: "Voter Name" },
                  { key: "age", label: "Age", align: "right" },
                  { key: "gender", label: "Gender" },
                  { key: "relative_name", label: "Relative" },
                  { key: "caste", label: "Caste" },
                ]}
              />
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
