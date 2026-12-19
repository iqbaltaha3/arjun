import { useEffect, useMemo, useState } from "react";
import type { EChartsOption } from "echarts";
import { apiGet, toQueryParams } from "../api/client";
import { EChartBox, useIsCompactViewport } from "../components/EChartCard";
import { Card, MobileSheet, SimpleTable } from "../components/UiParts";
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
  const [mobileHouseOpen, setMobileHouseOpen] = useState(false);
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
      grid: { left: 8, right: 14, top: 18, bottom: 20, containLabel: true },
      xAxis: {
        type: "category",
        data: tiers.map((t) => (compact ? t.size_tier.replace("Shared Building", "Shared") : t.size_tier)),
        axisLabel: { color: "#2D201B", fontSize: compact ? 10 : 11, rotate: compact ? 20 : 0 },
      },
      yAxis: { type: "value", splitLine: { lineStyle: { color: "#F4ECDC" } }, axisLabel: { color: "#6E5C4F", fontSize: compact ? 10 : 11 } },
      series: [
        {
          name: "Households",
          type: "bar",
          data: tiers.map((t) => t.households),
          itemStyle: { color: "#821912", borderRadius: [5, 5, 0, 0] },
          label: { show: !compact, position: "top", fontSize: 11, color: "#1F1815" },
        },
      ],
    }),
    [tiers, compact],
  );

  const votersTierOption: EChartsOption = useMemo(
    () => ({
      tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
      grid: { left: 8, right: 14, top: 18, bottom: 20, containLabel: true },
      xAxis: {
        type: "category",
        data: tiers.map((t) => (compact ? t.size_tier.replace("Shared Building", "Shared") : t.size_tier)),
        axisLabel: { color: "#2D201B", fontSize: compact ? 10 : 11, rotate: compact ? 20 : 0 },
      },
      yAxis: { type: "value", splitLine: { lineStyle: { color: "#F4ECDC" } }, axisLabel: { color: "#6E5C4F", fontSize: compact ? 10 : 11 } },
      series: [
        {
          name: "Voters",
          type: "bar",
          data: tiers.map((t) => t.voters),
          itemStyle: { color: "#D97706", borderRadius: [5, 5, 0, 0] },
          label: { show: !compact, position: "top", fontSize: 11, color: "#1F1815" },
        },
      ],
    }),
    [tiers, compact],
  );

  const rosterTable = (
    <SimpleTable
      maxHeight={400}
      rows={members}
      mobileCard={(m) => (
        <div className="flex items-center justify-between gap-2 text-xs">
          <div>
            <div className="font-bold text-[#1F1815]">
              Sr# {String(m.serial_no)} · {String(m.name)}
            </div>
            <div className="text-[#6E5C4F]">
              {String(m.age)} yrs · {String(m.gender)} · {String(m.relative_name || "")}
            </div>
          </div>
          <span className="shrink-0 rounded bg-[#FDF2DF] px-2 py-0.5 font-semibold text-[#821912]">
            {String(m.caste || "N/A")}
          </span>
        </div>
      )}
      columns={[
        { key: "serial_no", label: "Sr#", align: "right" },
        { key: "name", label: "Voter Name" },
        { key: "age", label: "Age", align: "right" },
        { key: "gender", label: "Gender" },
        { key: "relative_name", label: "Relative" },
        { key: "caste", label: "Caste" },
      ]}
    />
  );

  const controlCls =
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
          className={`col-span-2 font-semibold sm:col-span-1 ${controlCls}`}
        >
          {acOptions.map((a) => (
            <option key={a.ac_no} value={a.ac_no}>
              AC {a.ac_no} · {a.ac_name}
            </option>
          ))}
        </select>

        <label className="flex items-center justify-between gap-2 text-xs font-medium text-[#5C4E45]">
          <span>Min Size:</span>
          <input
            type="number"
            min={1}
            max={50}
            value={minSize}
            onChange={(e) => setMinSize(Number(e.target.value) || 1)}
            className="w-16 rounded-xl border border-[#E2D3B8] px-2 py-1.5 text-base sm:rounded-lg sm:py-1 sm:text-xs"
          />
        </label>

        <label className="flex items-center justify-between gap-2 text-xs font-medium text-[#5C4E45]">
          <span>Max Size:</span>
          <input
            type="number"
            min={1}
            max={200}
            value={maxSize}
            onChange={(e) => setMaxSize(Number(e.target.value) || 50)}
            className="w-16 rounded-xl border border-[#E2D3B8] px-2 py-1.5 text-base sm:rounded-lg sm:py-1 sm:text-xs"
          />
        </label>

        <select value={composition} onChange={(e) => setComposition(e.target.value)} className={`col-span-2 sm:col-span-1 ${controlCls}`}>
          <option value="">All Compositions</option>
          <option value="Single Community">Single Community</option>
          <option value="Multi-Caste">Multi-Caste</option>
          <option value="Mixed Religion">Mixed Religion</option>
        </select>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:gap-5 xl:grid-cols-2">
        <Card title="Households by Family Size Tier" subtitle="Physical homes grouped by registered voter count">
          <EChartBox option={hhOption} height={300} mobileHeight={240} />
        </Card>
        <Card title="Total Voters Living in Each Tier" subtitle="Reveals where joint-family vote clusters dominate">
          <EChartBox option={votersTierOption} height={300} mobileHeight={240} />
        </Card>
      </div>

      {loading && !data ? (
        <div className="py-10 text-center text-sm text-[#6E5C4F]">Scanning households...</div>
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="xl:col-span-7">
            <Card title="Household Leaderboard" subtitle="Tap any household to inspect every registered voter living there">
              <SimpleTable
                maxHeight={400}
                rows={data?.households || []}
                onRowClick={(r) => {
                  setActiveHouse(r as unknown as FamiliesResponse["households"][0]);
                  if (window.innerWidth < 1280) setMobileHouseOpen(true);
                }}
                mobileCard={(h) => (
                  <div className="space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-sm font-bold text-[#1F1815]">
                        Booth #{String(h.part_no)} · House {String(h.house_no)}
                      </div>
                      <span className="shrink-0 rounded-lg bg-[#FDF2DF] px-2 py-0.5 text-xs font-bold text-[#821912]">
                        {String(h.members)} voters
                      </span>
                    </div>
                    <div className="text-xs text-[#6E5C4F]">{String(h.section_name)}</div>
                    <div className="flex flex-wrap gap-1.5 text-[11px] text-[#5C4E45]">
                      {Boolean(h.castes) && <span className="rounded bg-[#FAF4E8] px-2 py-0.5 font-semibold">{String(h.castes)}</span>}
                      <span className="rounded bg-[#FEF3C7] px-2 py-0.5 text-[#92400E]">{String(h.composition)}</span>
                    </div>
                  </div>
                )}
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
          <div className="hidden xl:col-span-5 xl:block">
            <Card
              title={activeHouse ? `Family Roster · Booth #${activeHouse.part_no} · House ${activeHouse.house_no}` : "Family Roster"}
              subtitle={activeHouse ? `${activeHouse.section_name} (${activeHouse.members} registered voters)` : "Select a household"}
            >
              {rosterTable}
            </Card>
          </div>
        </div>
      )}

      {activeHouse && (
        <MobileSheet
          open={mobileHouseOpen}
          onClose={() => setMobileHouseOpen(false)}
          title={`Booth #${activeHouse.part_no} · House ${activeHouse.house_no}`}
          subtitle={`${activeHouse.section_name} (${activeHouse.members} registered voters)`}
        >
          {rosterTable}
        </MobileSheet>
      )}
    </div>
  );
}
