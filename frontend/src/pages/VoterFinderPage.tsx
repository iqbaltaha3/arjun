import { useEffect, useState } from "react";
import { Download, Search, SlidersHorizontal, UserRound } from "lucide-react";
import { apiGet, toQueryParams } from "../api/client";
import { Card, MobileSheet, SimpleTable } from "../components/UiParts";
import type { GlobalFilters } from "../types";

interface VoterRecord {
  ac_no: number;
  ac_name: string;
  district: string;
  part_no: number;
  serial_no: number;
  page_no: number;
  epic_id: string;
  name: string;
  relation_type: string;
  relative_name: string;
  house_no: string;
  house_key: string;
  house_size: number;
  age: number;
  gender: string;
  caste: string;
  social_category: string;
  caste_source: string;
  religion: string;
  section_no: string;
  section_name: string;
  polling_station_name: string;
  [key: string]: unknown;
}

export function VoterFinderPage({ filters }: { filters: GlobalFilters }) {
  const [query, setQuery] = useState("");
  const [field, setField] = useState<"all" | "epic" | "name" | "relative" | "house" | "serial">("all");
  const [religion, setReligion] = useState("");
  const [category, setCategory] = useState("");
  const [gender, setGender] = useState("");
  const [caste, setCaste] = useState("");
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [voters, setVoters] = useState<VoterRecord[]>([]);
  const [activeVoter, setActiveVoter] = useState<VoterRecord | null>(null);
  const [coResidents, setCoResidents] = useState<Record<string, unknown>[]>([]);
  const [mobileProfileOpen, setMobileProfileOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const runSearch = () => {
    setLoading(true);
    const qs = toQueryParams(
      { ac_no: filters.ac_no, ac_nos: filters.ac_nos, part_no: filters.part_no },
      {
        q: query.trim() || undefined,
        field,
        religion: religion || undefined,
        social_category: category || undefined,
        gender: gender || undefined,
        caste: caste.trim() || undefined,
        limit: 150,
      },
    );
    apiGet<{ count: number; voters: VoterRecord[] }>(`/api/voters/search${qs}`)
      .then((res) => {
        setVoters(res.voters);
        setActiveVoter(res.voters[0] || null);
      })
      .catch(() => setVoters([]))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    runSearch();
  }, [filters.ac_no, filters.ac_nos, filters.part_no]);

  useEffect(() => {
    if (!activeVoter || !activeVoter.house_key) {
      setCoResidents([]);
      return;
    }
    apiGet<{ members: Record<string, unknown>[] }>(
      `/api/voters/${activeVoter.ac_no}/${activeVoter.part_no}/house?house_key=${encodeURIComponent(activeVoter.house_key)}&section_no=${encodeURIComponent(activeVoter.section_no || "")}`,
    )
      .then((res) => setCoResidents(res.members))
      .catch(() => setCoResidents([]));
  }, [activeVoter]);

  const exportUrl = (pannaSorted: boolean) => {
    const base = (import.meta.env.VITE_API_BASE_URL as string | undefined) || "";
    const qs = toQueryParams(
      { ac_no: filters.ac_no, ac_nos: filters.ac_nos, part_no: filters.part_no },
      {
        religion: religion || undefined,
        social_category: category || undefined,
        gender: gender || undefined,
        caste: caste.trim() || undefined,
        panna_sorted: pannaSorted ? "true" : "false",
      },
    );
    return `${base}/api/voters/export.csv${qs}`;
  };

  const selectCls =
    "rounded-xl border border-[#E2D3B8] bg-white px-3 py-2.5 text-base text-[#1F1815] focus:border-[#821912] focus:outline-none sm:rounded-lg sm:px-2.5 sm:py-2 sm:text-xs";

  const voterProfileDetail = activeVoter ? (
    <div className="space-y-4">
      <div className="space-y-3 text-sm">
        <div className="flex items-center gap-3 rounded-xl border border-[#E8DBC2] bg-[#FAF4E8] p-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#FDF2DF] text-[#821912]">
            <UserRound className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-[#1F1815]">{activeVoter.name}</div>
            <div className="text-xs text-[#5C4E45]">
              EPIC: <strong>{activeVoter.epic_id}</strong> · Roll Sr# {activeVoter.serial_no} (Page {activeVoter.page_no})
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-xl border border-[#EFE5D1] bg-white p-2.5">
            <div className="text-[#7A6657]">Age &amp; Gender</div>
            <div className="font-semibold text-[#1F1815]">
              {activeVoter.age} yrs · {activeVoter.gender}
            </div>
          </div>
          <div className="rounded-xl border border-[#EFE5D1] bg-white p-2.5">
            <div className="text-[#7A6657]">{activeVoter.relation_type || "Relative"}</div>
            <div className="font-semibold text-[#1F1815]">{activeVoter.relative_name || "N/A"}</div>
          </div>
          <div className="rounded-xl border border-[#EFE5D1] bg-white p-2.5">
            <div className="text-[#7A6657]">Religion &amp; Category</div>
            <div className="font-semibold text-[#1F1815]">
              {activeVoter.religion} · {activeVoter.social_category}
            </div>
          </div>
          <div className="rounded-xl border border-[#EFE5D1] bg-white p-2.5">
            <div className="text-[#7A6657]">Inferred Caste</div>
            <div className="font-semibold text-[#1F1815]">{activeVoter.caste}</div>
          </div>
          <div className="col-span-2 rounded-xl border border-[#EFE5D1] bg-white p-2.5">
            <div className="text-[#7A6657]">Locality &amp; Polling Station</div>
            <div className="font-semibold text-[#1F1815]">
              House {activeVoter.house_no} · {activeVoter.section_name}
            </div>
            <div className="mt-0.5 text-[#5C4E45]">{activeVoter.polling_station_name}</div>
          </div>
        </div>
      </div>
    </div>
  ) : null;

  const coResidentsTable = activeVoter ? (
    <SimpleTable
      maxHeight={300}
      rows={coResidents}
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
          <div className="text-right">
            <span className="rounded bg-[#FDF2DF] px-2 py-0.5 font-semibold text-[#821912]">{String(m.caste || "N/A")}</span>
            <div className="mt-0.5 text-[10px] text-[#7A6657]">{String(m.epic_id)}</div>
          </div>
        </div>
      )}
      columns={[
        { key: "serial_no", label: "Sr#", align: "right" },
        { key: "epic_id", label: "EPIC ID" },
        { key: "name", label: "Name" },
        { key: "age", label: "Age", align: "right" },
        { key: "gender", label: "Gender" },
        { key: "relative_name", label: "Relative" },
        { key: "caste", label: "Caste" },
      ]}
    />
  ) : null;

  return (
    <div className="space-y-4 sm:space-y-5">
      <Card
        title="Search Registered Voters"
        subtitle="Lookup by EPIC ID, voter name, guardian name, house number, or serial number"
        rightSlot={
          <div className="flex flex-wrap gap-2">
            <a
              href={exportUrl(false)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E2D3B8] bg-white px-3 py-1.5 text-xs font-semibold text-[#2D201B] hover:bg-[#FAF4E8]"
            >
              <Download className="h-3.5 w-3.5" /> Voter CSV
            </a>
            <a
              href={exportUrl(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#821912] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#6A130D]"
            >
              <Download className="h-3.5 w-3.5" /> Panna Walk List
            </a>
          </div>
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch();
          }}
          className="mb-3 space-y-2.5"
        >
          <div className="grid grid-cols-1 gap-2 md:grid-cols-12">
            <div className="relative md:col-span-5">
              <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#7A6657] sm:top-2.5" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g. Ramesh Yadav or AOM2346922..."
                className="w-full rounded-xl border border-[#E2D3B8] py-2.5 pr-3 pl-9 text-base focus:border-[#821912] focus:outline-none sm:rounded-lg sm:py-2 sm:text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 md:col-span-5 md:grid-cols-4">
              <select value={field} onChange={(e) => setField(e.target.value as typeof field)} className={`${selectCls} md:col-span-2`}>
                <option value="all">Smart Auto Match</option>
                <option value="epic">EPIC / Voter ID</option>
                <option value="name">Voter Name</option>
                <option value="relative">Father / Husband</option>
                <option value="house">House Number</option>
                <option value="serial">Serial Number</option>
              </select>
              <button
                type="button"
                onClick={() => setShowMoreFilters(!showMoreFilters)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#E2D3B8] bg-[#FAF4E8] px-3 py-2 text-xs font-bold text-[#821912] md:hidden"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" /> Filters
              </button>
              <select value={religion} onChange={(e) => setReligion(e.target.value)} className={`hidden md:block ${selectCls}`}>
                <option value="">All Religions</option>
                <option value="Hindu">Hindu</option>
                <option value="Muslim">Muslim</option>
              </select>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className={`hidden md:block ${selectCls}`}>
                <option value="">Category</option>
                <option value="General">Gen</option>
                <option value="OBC">OBC</option>
                <option value="SC">SC</option>
                <option value="ST">ST</option>
              </select>
            </div>
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-[#821912] px-4 py-2 text-sm font-bold text-white hover:bg-[#6A130D] sm:min-h-0 sm:rounded-lg sm:text-xs md:col-span-2"
            >
              {loading ? "Searching..." : "Find Voters"}
            </button>
          </div>

          <div className={`${showMoreFilters ? "grid" : "hidden md:grid"} grid-cols-2 gap-2 md:grid-cols-3`}>
            <select value={religion} onChange={(e) => setReligion(e.target.value)} className={`md:hidden ${selectCls}`}>
              <option value="">All Religions</option>
              <option value="Hindu">Hindu</option>
              <option value="Muslim">Muslim</option>
            </select>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className={`md:hidden ${selectCls}`}>
              <option value="">All Categories</option>
              <option value="General">Gen</option>
              <option value="OBC">OBC</option>
              <option value="SC">SC</option>
              <option value="ST">ST</option>
            </select>
            <select value={gender} onChange={(e) => setGender(e.target.value)} className={selectCls}>
              <option value="">All Genders</option>
              <option value="Male">Male</option>
              <option value="Female">Female</option>
            </select>
            <input
              type="text"
              value={caste}
              onChange={(e) => setCaste(e.target.value)}
              placeholder="Caste filter (e.g. Patel)"
              className="rounded-xl border border-[#E2D3B8] px-3 py-2 text-base focus:border-[#821912] focus:outline-none sm:rounded-lg sm:py-1.5 sm:text-xs md:col-span-2"
            />
          </div>
        </form>

        <div className="mb-3 text-xs text-[#6E5C4F]">
          Showing <strong>{voters.length}</strong> matching voters {filters.ac_no ? `in AC ${filters.ac_no}` : ""} — tap any voter to view 360° profile &amp; family
        </div>

        <SimpleTable
          maxHeight={340}
          rows={voters}
          onRowClick={(r) => {
            setActiveVoter(r as unknown as VoterRecord);
            if (window.innerWidth < 1280) setMobileProfileOpen(true);
          }}
          mobileCard={(r) => (
            <div className="space-y-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-[#1F1815]">{String(r.name)}</div>
                  <div className="text-xs text-[#5C4E45]">
                    {String(r.age)} yrs · {String(r.gender)} · {String(r.relative_name || "N/A")}
                  </div>
                </div>
                <span className="shrink-0 rounded-lg bg-[#FDF2DF] px-2 py-0.5 text-[11px] font-bold text-[#821912]">
                  {String(r.epic_id)}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 text-[11px] text-[#5C4E45]">
                <span className="rounded bg-[#FAF4E8] px-2 py-0.5 font-semibold">
                  AC {String(r.ac_no)} · Booth #{String(r.part_no)} · Sr#{String(r.serial_no)}
                </span>
                <span className="rounded bg-[#FAF4E8] px-2 py-0.5">House {String(r.house_no)}</span>
                <span className="rounded bg-[#FEF3C7] px-2 py-0.5 font-semibold text-[#92400E]">
                  {String(r.caste)} ({String(r.social_category)})
                </span>
              </div>
            </div>
          )}
          columns={[
            { key: "ac_no", label: "AC" },
            { key: "part_no", label: "Booth", align: "right" },
            { key: "serial_no", label: "Sr#", align: "right" },
            { key: "epic_id", label: "EPIC ID" },
            { key: "name", label: "Voter Name" },
            { key: "age", label: "Age", align: "right" },
            { key: "gender", label: "Gender" },
            { key: "relative_name", label: "Relative" },
            { key: "house_no", label: "House #" },
            { key: "caste", label: "Caste" },
            { key: "social_category", label: "Category" },
          ]}
        />
      </Card>

      {activeVoter && (
        <div className="hidden grid-cols-1 gap-5 xl:grid xl:grid-cols-12">
          <div className="xl:col-span-5">
            <Card title="Voter 360° Profile Card" subtitle={`${activeVoter.ac_name} (AC ${activeVoter.ac_no}) · Booth #${activeVoter.part_no}`}>
              {voterProfileDetail}
            </Card>
          </div>

          <div className="xl:col-span-7">
            <Card
              title={`Co-Residents Living at House ${activeVoter.house_no}`}
              subtitle={`${coResidents.length} registered family members at the same address`}
            >
              {coResidentsTable}
            </Card>
          </div>
        </div>
      )}

      {activeVoter && (
        <MobileSheet
          open={mobileProfileOpen}
          onClose={() => setMobileProfileOpen(false)}
          title={`${activeVoter.name}`}
          subtitle={`AC ${activeVoter.ac_no} · Booth #${activeVoter.part_no} · House ${activeVoter.house_no}`}
        >
          <div className="space-y-4">
            {voterProfileDetail}
            <div>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#6E5C4F]">
                Co-Residents at House {activeVoter.house_no} ({coResidents.length})
              </h4>
              {coResidentsTable}
            </div>
          </div>
        </MobileSheet>
      )}
    </div>
  );
}
