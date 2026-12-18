import { useEffect, useState } from "react";
import { RotateCcw, ChevronDown, ChevronRight } from "lucide-react";
import { apiGet, toQueryParams } from "../api/client";
import type { FilterOptions, GlobalFilters } from "../types";

export function SidebarFilters({
  filters,
  onChange,
}: {
  filters: GlobalFilters;
  onChange: (next: GlobalFilters) => void;
}) {
  const [opts, setOpts] = useState<FilterOptions>({
    districts: [],
    pcs: [],
    acs: [],
    tehsils: [],
    blocks: [],
    wards: [],
    panchayats: [],
    booths: [],
  });
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    const qs = toQueryParams({
      district: filters.district,
      pc_name: filters.pc_name,
      ac_no: filters.ac_no,
      tehsil: filters.tehsil,
      urban_rural: filters.urban_rural,
      block: filters.block,
    });
    apiGet<FilterOptions>(`/api/filters/options${qs}`)
      .then(setOpts)
      .catch(() => {});
  }, [filters.district, filters.pc_name, filters.ac_no, filters.tehsil, filters.urban_rural, filters.block]);

  const selectCls =
    "mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[13px] text-slate-800 shadow-2xs focus:border-blue-500 focus:outline-none";

  return (
    <aside className="w-full shrink-0 border-b border-slate-200 bg-white p-4 lg:w-72 lg:border-r lg:border-b-0">
      <div className="mb-4 flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Location Filters</span>
        <button
          onClick={() => onChange({})}
          className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
        >
          <RotateCcw className="h-3 w-3" /> Reset
        </button>
      </div>

      <div className="space-y-3">
        <div>
          <label className="text-xs font-medium text-slate-600">District</label>
          <select
            className={selectCls}
            value={filters.district || ""}
            onChange={(e) => onChange({ district: e.target.value || undefined })}
          >
            <option value="">All Districts (4)</option>
            {opts.districts.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-xs font-medium text-slate-600">Lok Sabha (PC)</label>
          <select
            className={selectCls}
            value={filters.pc_name || ""}
            onChange={(e) => onChange({ district: filters.district, pc_name: e.target.value || undefined })}
          >
            <option value="">All Lok Sabha Seats</option>
            {opts.pcs.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-xs font-medium text-slate-600">Assembly Constituency (AC)</label>
          <select
            className={selectCls}
            value={filters.ac_no ?? ""}
            onChange={(e) => {
              const val = e.target.value ? Number(e.target.value) : undefined;
              const hit = opts.acs.find((a) => a.ac_no === val);
              onChange({
                district: filters.district,
                pc_name: filters.pc_name,
                ac_no: val,
                ac_name: hit?.ac_name,
              });
            }}
          >
            <option value="">All Constituencies ({opts.acs.length})</option>
            {opts.acs.map((a) => (
              <option key={a.ac_no} value={a.ac_no}>
                {a.ac_no} - {a.ac_name}
              </option>
            ))}
          </select>
        </div>

        {filters.ac_no !== undefined && (
          <div>
            <label className="text-xs font-medium text-slate-600">Polling Booth</label>
            <select
              className={selectCls}
              value={filters.part_no ?? ""}
              onChange={(e) =>
                onChange({ ...filters, part_no: e.target.value ? Number(e.target.value) : undefined })
              }
            >
              <option value="">All Booths ({opts.booths.length})</option>
              {opts.booths.map((b) => (
                <option key={b.part_no} value={b.part_no}>
                  Booth #{b.part_no} — {b.polling_station_name.slice(0, 28)}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="pt-1">
          <button
            onClick={() => setMoreOpen(!moreOpen)}
            className="flex w-full items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
          >
            <span>Tehsil, Area & Block</span>
            {moreOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
          </button>

          {moreOpen && (
            <div className="mt-2.5 space-y-2.5 pl-1">
              <div>
                <label className="text-xs font-medium text-slate-600">Tehsil</label>
                <select
                  className={selectCls}
                  value={filters.tehsil || ""}
                  onChange={(e) => onChange({ ...filters, tehsil: e.target.value || undefined, part_no: undefined })}
                >
                  <option value="">All Tehsils</option>
                  {opts.tehsils.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-medium text-slate-600">Area Type</label>
                <select
                  className={selectCls}
                  value={filters.urban_rural || ""}
                  onChange={(e) => onChange({ ...filters, urban_rural: e.target.value || undefined, part_no: undefined })}
                >
                  <option value="">Rural & Urban</option>
                  <option value="Rural / Panchayat">Rural / Panchayat</option>
                  <option value="Urban (Ward)">Urban (Ward)</option>
                </select>
              </div>

              {opts.blocks.length > 0 && (
                <div>
                  <label className="text-xs font-medium text-slate-600">Block</label>
                  <select
                    className={selectCls}
                    value={filters.block || ""}
                    onChange={(e) => onChange({ ...filters, block: e.target.value || undefined, part_no: undefined })}
                  >
                    <option value="">All Blocks</option>
                    {opts.blocks.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
