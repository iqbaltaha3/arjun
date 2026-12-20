import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ListFilter, Search, Users } from "lucide-react";
import { apiGet } from "../api/client";

export interface BoothVoterRow {
  serial_no: number;
  page_no: number;
  panna_no: number;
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
}

interface BoothVotersResponse {
  ac_no: number;
  part_no: number;
  total_voters: number;
  page: number;
  page_size: number;
  total_pages: number;
  voters: BoothVoterRow[];
}

export function BoothVoterListPanel({
  acNo,
  partNo,
  totalBoothVoters,
  sections,
}: {
  acNo: number;
  partNo: number;
  totalBoothVoters: number;
  sections: { section_no: string; section_name: string; total_voters: number }[];
}) {
  const [expanded, setExpanded] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [sectionName, setSectionName] = useState("");
  const [religion, setReligion] = useState("");
  const [gender, setGender] = useState("");
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<BoothVotersResponse | null>(null);

  // Reset filters & pagination when switching booth
  useEffect(() => {
    setPage(1);
    setShowAll(false);
    setSectionName("");
    setReligion("");
    setGender("");
    setQ("");
    setData(null);
  }, [acNo, partNo]);

  useEffect(() => {
    if (!expanded) return;
    let active = true;
    setLoading(true);
    const params = new URLSearchParams();
    params.set("page", showAll ? "1" : String(page));
    params.set("page_size", showAll ? "2500" : "100");
    if (q.trim()) params.set("q", q.trim());
    if (sectionName) params.set("section_name", sectionName);
    if (religion) params.set("religion", religion);
    if (gender) params.set("gender", gender);

    apiGet<BoothVotersResponse>(`/api/booths/${acNo}/${partNo}/voters?${params.toString()}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {
        if (active) setData(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [expanded, acNo, partNo, page, showAll, q, sectionName, religion, gender]);

  if (!expanded) {
    return (
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#DFC79A] bg-[#FDF6E7] px-4 py-3">
        <div>
          <div className="text-sm font-bold text-[#1F1815]">
            Full Booth Voter List ({Number(totalBoothVoters || 0).toLocaleString("en-IN")} voters)
          </div>
          <div className="text-xs text-[#5C4E45]">
            Open the serial-by-serial roll for Booth #{partNo} sorted by Panna number, with Mohalla, Religion, Caste & Search filters.
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#821912] px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-[#6A130D]"
        >
          <Users className="h-4 w-4" /> Open Full Voter List
        </button>
      </div>
    );
  }

  return (
    <div className="mt-5 rounded-2xl border border-[#DFC79A] bg-[#FFFDF8] p-3.5 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5">
        <div>
          <h4 className="text-sm font-bold text-[#1F1815]">
            Booth #{partNo} Full Voter Roll ({data ? data.total_voters.toLocaleString("en-IN") : totalBoothVoters.toLocaleString("en-IN")} matching)
          </h4>
          <p className="text-xs text-[#6E5C4F]">
            Sorted by Serial No & Panna (~30 voters per Panna). Switch between 100/page or Entire Booth.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowAll((v) => !v);
              setPage(1);
            }}
            className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
              showAll
                ? "border-[#821912] bg-[#821912] text-white"
                : "border-[#DFC79A] bg-white text-[#821912] hover:bg-[#FAF4E8]"
            }`}
          >
            {showAll ? "Showing Entire Booth" : `Show All (${totalBoothVoters.toLocaleString("en-IN")})`}
          </button>
          <button
            type="button"
            onClick={() => setExpanded(false)}
            className="rounded-lg border border-[#E2D3B8] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#5C4E45] hover:bg-[#FAF4E8]"
          >
            Collapse
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#7A6657]" />
          <input
            type="text"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            placeholder="Filter by name, relative, EPIC, house no..."
            className="w-full rounded-lg border border-[#E2D3B8] bg-white py-1.5 pr-3 pl-9 text-xs text-[#1F1815] focus:border-[#821912] focus:outline-none"
          />
        </div>
        <select
          value={sectionName}
          onChange={(e) => {
            setSectionName(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-[#E2D3B8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1F1815]"
        >
          <option value="">All Mohallas / Sections</option>
          {sections.map((s) => (
            <option key={`${s.section_no}-${s.section_name}`} value={s.section_name}>
              Sec {s.section_no}: {s.section_name} ({s.total_voters})
            </option>
          ))}
        </select>
        <select
          value={religion}
          onChange={(e) => {
            setReligion(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-[#E2D3B8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1F1815]"
        >
          <option value="">All Religions</option>
          <option value="Hindu">Hindu</option>
          <option value="Muslim">Muslim</option>
          <option value="Undetermined">Undetermined</option>
        </select>
        <div className="flex items-center gap-1.5">
          <ListFilter className="h-3.5 w-3.5 shrink-0 text-[#7A6657]" />
          <select
            value={gender}
            onChange={(e) => {
              setGender(e.target.value);
              setPage(1);
            }}
            className="w-full rounded-lg border border-[#E2D3B8] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1F1815]"
          >
            <option value="">All Genders</option>
            <option value="Male">Male</option>
            <option value="Female">Female</option>
            <option value="Third">Third</option>
          </select>
        </div>
      </div>

      {loading && !data ? (
        <div className="py-10 text-center text-xs text-[#6E5C4F]">Loading Booth #{partNo} voter roll...</div>
      ) : !data || data.voters.length === 0 ? (
        <div className="rounded-xl border border-[#E8DBC2] bg-white py-8 text-center text-xs text-[#6E5C4F]">
          No voters match the selected booth filters.
        </div>
      ) : (
        <>
          <div className="max-h-[460px] overflow-auto rounded-xl border border-[#E8DBC2] bg-white">
            <table className="min-w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 z-10 bg-[#FAF4E8] text-[10.5px] font-bold uppercase tracking-wider text-[#5C4E45]">
                <tr>
                  <th className="border-b border-[#E8DBC2] px-2.5 py-2">S.No</th>
                  <th className="border-b border-[#E8DBC2] px-2.5 py-2">Panna</th>
                  <th className="border-b border-[#E8DBC2] px-2.5 py-2">Voter Name</th>
                  <th className="border-b border-[#E8DBC2] px-2.5 py-2">Relative</th>
                  <th className="border-b border-[#E8DBC2] px-2.5 py-2">House</th>
                  <th className="border-b border-[#E8DBC2] px-2.5 py-2">Age/Sex</th>
                  <th className="border-b border-[#E8DBC2] px-2.5 py-2">Caste / Cat</th>
                  <th className="border-b border-[#E8DBC2] px-2.5 py-2">Religion</th>
                  <th className="border-b border-[#E8DBC2] px-2.5 py-2">Mohalla</th>
                  <th className="border-b border-[#E8DBC2] px-2.5 py-2">EPIC ID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3EAD8]">
                {data.voters.map((v) => (
                  <tr key={`${v.serial_no}-${v.epic_id}`} className="hover:bg-[#FFF9ED]">
                    <td className="whitespace-nowrap px-2.5 py-1.5 font-semibold tabular-nums text-[#1F1815]">
                      #{v.serial_no}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-1.5 text-[#7A6657] tabular-nums">P{v.panna_no}</td>
                    <td className="px-2.5 py-1.5 font-bold text-[#1F1815]">{v.name}</td>
                    <td className="px-2.5 py-1.5 text-[#5C4E45]">
                      <span className="text-[10px] text-[#8C7A6B]">{v.relation_type}:</span> {v.relative_name}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-1.5 text-[#3D2E25] tabular-nums">
                      {v.house_no || "-"} {v.house_size > 1 ? <span className="text-[10px] text-[#821912]">({v.house_size})</span> : ""}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-1.5 text-[#3D2E25] tabular-nums">
                      {v.age} · {v.gender?.slice(0, 1)}
                    </td>
                    <td className="px-2.5 py-1.5 text-[#3D2E25]">
                      <span className="font-semibold">{v.caste || "Unknown"}</span>{" "}
                      <span className="text-[10px] text-[#7A6657]">({v.social_category || "-"})</span>
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-1.5 text-[#3D2E25]">{v.religion}</td>
                    <td className="max-w-[160px] truncate px-2.5 py-1.5 text-[#5C4E45]" title={v.section_name}>
                      {v.section_name}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[11px] text-[#6E5C4F]">
                      {v.epic_id || "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {!showAll && data.total_pages > 1 && (
            <div className="mt-2.5 flex items-center justify-between text-xs text-[#5C4E45]">
              <span>
                Page <b>{data.page}</b> of <b>{data.total_pages}</b> ({data.voters.length} rows shown)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={data.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2D3B8] bg-white px-2.5 py-1 font-semibold disabled:opacity-45"
                >
                  <ChevronLeft className="h-3.5 w-3.5" /> Prev
                </button>
                <button
                  type="button"
                  disabled={data.page >= data.total_pages}
                  onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#E2D3B8] bg-white px-2.5 py-1 font-semibold disabled:opacity-45"
                >
                  Next <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
