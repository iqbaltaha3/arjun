import { useEffect, useState } from "react";
import { Download, Search, UserRound } from "lucide-react";
import { apiGet, toQueryParams } from "../api/client";
import { Card, SimpleTable } from "../components/UiParts";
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
  const [voters, setVoters] = useState<VoterRecord[]>([]);
  const [activeVoter, setActiveVoter] = useState<VoterRecord | null>(null);
  const [coResidents, setCoResidents] = useState<Record<string, unknown>[]>([]);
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

  return (
    <div className="space-y-5">
      <Card
        title="Search Across Prayaganchal Registered Voters"
        subtitle="Instant lookup by Voter ID (EPIC), voter name, guardian name, house number, or serial number"
        rightSlot={
          <div className="flex flex-wrap gap-2">
            <a
              href={exportUrl(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> Voter CSV
            </a>
            <a
              href={exportUrl(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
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
          className="mb-4 grid grid-cols-1 gap-2.5 md:grid-cols-12"
        >
          <div className="relative md:col-span-4">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. Ramesh Yadav or AOM2346922..."
              className="w-full rounded-lg border border-slate-200 py-2 pr-3 pl-9 text-sm focus:border-blue-500 focus:outline-none"
            />
          </div>
          <select value={field} onChange={(e) => setField(e.target.value as typeof field)} className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs md:col-span-2">
            <option value="all">Smart Auto Match</option>
            <option value="epic">EPIC / Voter ID</option>
            <option value="name">Voter Name</option>
            <option value="relative">Father / Husband Name</option>
            <option value="house">House Number</option>
            <option value="serial">Serial Number</option>
          </select>
          <select value={religion} onChange={(e) => setReligion(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs md:col-span-2">
            <option value="">All Religions</option>
            <option value="Hindu">Hindu</option>
            <option value="Muslim">Muslim</option>
          </select>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs md:col-span-1">
            <option value="">Category</option>
            <option value="General">Gen</option>
            <option value="OBC">OBC</option>
            <option value="SC">SC</option>
            <option value="ST">ST</option>
          </select>
          <select value={gender} onChange={(e) => setGender(e.target.value)} className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs md:col-span-1">
            <option value="">Gender</option>
            <option value="Male">Male</option>
            <option value="Female">Female</option>
          </select>
          <button type="submit" className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 md:col-span-2">
            {loading ? "Searching..." : "Find Voters"}
          </button>
        </form>

        <div className="mb-3 flex items-center justify-between text-xs text-slate-500">
          <span>
            Showing <strong>{voters.length}</strong> matching voters {filters.ac_no ? `in AC ${filters.ac_no}` : "(across all seats)"} — click any row to view full profile & family
          </span>
          <input
            type="text"
            value={caste}
            onChange={(e) => setCaste(e.target.value)}
            placeholder="Optional caste filter (e.g. Patel)"
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs focus:border-blue-500 focus:outline-none"
          />
        </div>

        <SimpleTable
          maxHeight={330}
          rows={voters}
          onRowClick={(r) => setActiveVoter(r as unknown as VoterRecord)}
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
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="xl:col-span-5">
            <Card title="Voter 360° Profile Card" subtitle={`${activeVoter.ac_name} (AC ${activeVoter.ac_no}) · Booth #${activeVoter.part_no}`}>
              <div className="space-y-3 text-sm">
                <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3.5">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-100 text-blue-700">
                    <UserRound className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-bold text-slate-900">{activeVoter.name}</div>
                    <div className="text-xs text-slate-500">
                      EPIC: <strong>{activeVoter.epic_id}</strong> · Roll Sr# {activeVoter.serial_no} (Page {activeVoter.page_no})
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-lg border border-slate-100 p-2.5">
                    <div className="text-slate-400">Age & Gender</div>
                    <div className="font-semibold text-slate-800">
                      {activeVoter.age} yrs · {activeVoter.gender}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-100 p-2.5">
                    <div className="text-slate-400">{activeVoter.relation_type || "Relative"}</div>
                    <div className="font-semibold text-slate-800">{activeVoter.relative_name || "N/A"}</div>
                  </div>
                  <div className="rounded-lg border border-slate-100 p-2.5">
                    <div className="text-slate-400">Religion & Category</div>
                    <div className="font-semibold text-slate-800">
                      {activeVoter.religion} · {activeVoter.social_category}
                    </div>
                  </div>
                  <div className="rounded-lg border border-slate-100 p-2.5">
                    <div className="text-slate-400">Inferred Caste</div>
                    <div className="font-semibold text-slate-800">{activeVoter.caste}</div>
                  </div>
                  <div className="col-span-2 rounded-lg border border-slate-100 p-2.5">
                    <div className="text-slate-400">Locality & Polling Station</div>
                    <div className="font-semibold text-slate-800">
                      House {activeVoter.house_no} · {activeVoter.section_name}
                    </div>
                    <div className="mt-0.5 text-slate-500">{activeVoter.polling_station_name}</div>
                  </div>
                </div>
              </div>
            </Card>
          </div>

          <div className="xl:col-span-7">
            <Card
              title={`Co-Residents Living at House ${activeVoter.house_no}`}
              subtitle={`${coResidents.length} registered family members at the same address`}
            >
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
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
