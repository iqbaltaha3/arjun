import { useEffect, useState } from "react";
import { Download, Search, UserRound } from "lucide-react";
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

interface SearchSummary {
  returned: number;
  male: number;
  female: number;
  hindu: number;
  muslim: number;
  undetermined: number;
  avg_age: number;
}

export function VoterFinderPage({ filters }: { filters: GlobalFilters }) {
  const [query, setQuery] = useState("");
  const [field, setField] = useState<"all" | "epic" | "name" | "relative" | "house" | "serial">("all");
  const [voters, setVoters] = useState<VoterRecord[]>([]);
  const [summary, setSummary] = useState<SearchSummary | null>(null);
  const [activeVoter, setActiveVoter] = useState<VoterRecord | null>(null);
  const [coResidents, setCoResidents] = useState<Record<string, unknown>[]>([]);
  const [mobileProfileOpen, setMobileProfileOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errMsg, setErrMsg] = useState("");

  const runSearch = () => {
    setLoading(true);
    setErrMsg("");
    const qs = toQueryParams(filters, { q: query.trim() || undefined, field, limit: 200 });
    apiGet<{ count: number; summary?: SearchSummary; voters: VoterRecord[] }>(`/api/voters/search${qs}`)
      .then((res) => {
        setVoters(res.voters);
        setSummary(res.summary || null);
        setActiveVoter(res.voters[0] || null);
      })
      .catch((e: Error) => {
        setVoters([]);
        setSummary(null);
        try {
          const parsed = JSON.parse(e.message) as { detail?: string };
          setErrMsg(parsed.detail || "");
        } catch {
          setErrMsg("");
        }
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    runSearch();
  }, [filters]);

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
    const qs = toQueryParams(filters, { panna_sorted: pannaSorted ? "true" : "false" });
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
            <div className="font-semibold text-[#1F1815]">{activeVoter.age} yrs · {activeVoter.gender}</div>
          </div>
          <div className="rounded-xl border border-[#EFE5D1] bg-white p-2.5">
            <div className="text-[#7A6657]">{activeVoter.relation_type || "Relative"}</div>
            <div className="font-semibold text-[#1F1815]">{activeVoter.relative_name || "N/A"}</div>
          </div>
          <div className="rounded-xl border border-[#EFE5D1] bg-white p-2.5">
            <div className="text-[#7A6657]">Religion &amp; Category</div>
            <div className="font-semibold text-[#1F1815]">{activeVoter.religion} · {activeVoter.social_category}</div>
          </div>
          <div className="rounded-xl border border-[#EFE5D1] bg-white p-2.5">
            <div className="text-[#7A6657]">Caste ({activeVoter.caste_source})</div>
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
        subtitle="Uses all active filters (District, Block, PIN, Caste, Age, Margin) + FTS5 name/EPIC lookup"
        rightSlot={
          <div className="flex flex-wrap gap-2">
            <a href={exportUrl(false)} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E2D3B8] bg-white px-3 py-1.5 text-xs font-semibold text-[#2D201B] hover:bg-[#FAF4E8]">
              <Download className="h-3.5 w-3.5" /> Voter CSV
            </a>
            <a href={exportUrl(true)} className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#821912] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#6A130D]">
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
          className="mb-3 grid grid-cols-1 gap-2 md:grid-cols-12"
        >
          <div className="relative md:col-span-6">
            <Search className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-[#7A6657] sm:top-2.5" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. Mohammad Rizwan, AOM2346922, or House 42..."
              className="w-full rounded-xl border border-[#E2D3B8] py-2.5 pr-3 pl-9 text-base focus:border-[#821912] focus:outline-none sm:rounded-lg sm:py-2 sm:text-sm"
            />
          </div>
          <select value={field} onChange={(e) => setField(e.target.value as typeof field)} className={`${selectCls} md:col-span-4`}>
            <option value="all">Smart Auto Match (Name / EPIC / House)</option>
            <option value="epic">EPIC / Voter ID</option>
            <option value="name">Voter Name</option>
            <option value="relative">Father / Husband</option>
            <option value="house">House Number</option>
            <option value="serial">Serial Number</option>
          </select>
          <button
            type="submit"
            className="min-h-[44px] rounded-xl bg-[#821912] px-4 py-2 text-sm font-bold text-white hover:bg-[#6A130D] sm:min-h-0 sm:rounded-lg sm:text-xs md:col-span-2"
          >
            {loading ? "Searching..." : "Find Voters"}
          </button>
        </form>

        {errMsg && <div className="mb-3 rounded-xl border border-[#ECCD92] bg-[#FDF6E7] px-3 py-2 text-xs text-[#821912]">{errMsg}</div>}

        {summary && summary.returned > 0 && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-[#EFE5D1] bg-[#FFFDF8] px-3 py-2 text-xs text-[#4A3B32]">
            <span><strong>{summary.returned}</strong> shown</span>
            <span>·</span>
            <span>{summary.male} Male / {summary.female} Female</span>
            <span>·</span>
            <span>Avg age {summary.avg_age} yrs</span>
            <span>·</span>
            <span>Hindu {summary.hindu} · Muslim {summary.muslim}{summary.undetermined > 0 ? ` · Undet ${summary.undetermined}` : ""}</span>
          </div>
        )}

        <SimpleTable
          maxHeight={350}
          rows={voters}
          onRowClick={(r) => {
            setActiveVoter(r as unknown as VoterRecord);
            if (window.innerWidth < 1280) setMobileProfileOpen(true);
          }}
          columns={[
            { key: "ac_no", label: "AC" },
            { key: "part_no", label: "Booth", align: "right" },
            { key: "serial_no", label: "Sr#", align: "right" },
            { key: "epic_id", label: "EPIC ID" },
            { key: "name", label: "Name" },
            { key: "relative_name", label: "Relative" },
            { key: "house_no", label: "House" },
            { key: "age", label: "Age", align: "right" },
            { key: "gender", label: "Gender" },
            { key: "caste", label: "Caste" },
            { key: "religion", label: "Religion" },
          ]}
        />
      </Card>

      {activeVoter && (
        <div className="hidden gap-5 xl:grid xl:grid-cols-12">
          <div className="xl:col-span-5">
            <Card title="Voter 360° Profile" subtitle={`AC ${activeVoter.ac_no} (${activeVoter.ac_name}) · Booth #${activeVoter.part_no}`}>
              {voterProfileDetail}
            </Card>
          </div>
          <div className="xl:col-span-7">
            <Card title={`Household Family Tree — House ${activeVoter.house_no || "N/A"}`} subtitle={`${coResidents.length} co-residents sharing House Key '${activeVoter.house_key || "-"}'`}>
              {coResidentsTable}
            </Card>
          </div>
        </div>
      )}

      {activeVoter && (
        <MobileSheet open={mobileProfileOpen} onClose={() => setMobileProfileOpen(false)} title={`AC ${activeVoter.ac_no} · Booth #${activeVoter.part_no}`} subtitle={`House ${activeVoter.house_no || "N/A"} · ${activeVoter.section_name}`}>
          <div className="space-y-4">
            {voterProfileDetail}
            <div>
              <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-[#6E5C4F]">Co-Residents ({coResidents.length})</h4>
              {coResidentsTable}
            </div>
          </div>
        </MobileSheet>
      )}
    </div>
  );
}
