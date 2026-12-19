import { useEffect, useState } from "react";
import { RotateCcw, ChevronDown, ChevronRight, MapPin, X } from "lucide-react";
import { apiGet, toQueryParams } from "../api/client";
import { MobileSheet } from "./UiParts";
import type { FilterOptions, GlobalFilters } from "../types";

export function SidebarFilters({
  filters,
  onChange,
  onOpenMap,
  mobileOpen = false,
  onCloseMobile,
}: {
  filters: GlobalFilters;
  onChange: (next: GlobalFilters) => void;
  onOpenMap?: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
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
      ac_nos: filters.ac_nos,
      tehsil: filters.tehsil,
      urban_rural: filters.urban_rural,
      block: filters.block,
    });
    apiGet<FilterOptions>(`/api/filters/options${qs}`)
      .then(setOpts)
      .catch(() => {});
  }, [filters.district, filters.pc_name, filters.ac_no, filters.ac_nos, filters.tehsil, filters.urban_rural, filters.block]);

  const selectCls =
    "mt-1 w-full rounded-xl border border-[#E2D3B8] bg-white px-3 py-2.5 text-base text-[#1F1815] shadow-2xs focus:border-[#821912] focus:outline-none sm:rounded-lg sm:px-2.5 sm:py-2 sm:text-[13px]";

  const fieldsContent = (
    <div className="space-y-3.5">
      {filters.ac_nos && filters.ac_nos.length > 0 && (
        <div className="rounded-xl border border-[#ECCD92] bg-[#FDF6E7] p-3">
          <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#821912]">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" /> Map Selection ({filters.ac_nos.length})
            </span>
            {onOpenMap && (
              <button
                type="button"
                onClick={() => {
                  onCloseMobile?.();
                  onOpenMap();
                }}
                className="font-bold text-[#821912] hover:underline"
              >
                Edit on Map
              </button>
            )}
          </div>
          <div className="flex max-h-28 flex-wrap gap-1.5 overflow-auto">
            {filters.ac_nos.map((id) => {
              const hit = opts.acs.find((a) => a.ac_no === id);
              return (
                <span key={id} className="inline-flex items-center gap-1 rounded-full border border-[#E8DBC2] bg-white py-1 pr-1.5 pl-2.5 text-xs font-semibold text-[#2D201B] shadow-2xs">
                  {id} {hit ? `· ${hit.ac_name}` : ""}
                  <button
                    type="button"
                    aria-label={`Remove AC ${id}`}
                    onClick={() => {
                      const next = (filters.ac_nos || []).filter((x) => x !== id);
                      onChange({ ...filters, ac_nos: next.length ? next : undefined, ac_no: next.length === 1 ? next[0] : undefined, part_no: undefined });
                    }}
                    className="flex h-5 w-5 items-center justify-center rounded-full text-[#7A6657] hover:bg-[#FAF5EB] hover:text-[#821912]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              );
            })}
          </div>
        </div>
      )}

      <div>
        <label className="text-xs font-semibold text-[#5C4E45]">District</label>
        <select
          className={selectCls}
          value={filters.district || ""}
          onChange={(e) => onChange({ district: e.target.value || undefined })}
        >
          <option value="">All Districts ({opts.districts.length || 6})</option>
          {opts.districts.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="text-xs font-semibold text-[#5C4E45]">Lok Sabha (PC)</label>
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
        <label className="text-xs font-semibold text-[#5C4E45]">Assembly Constituency (AC)</label>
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
              ac_nos: val ? [val] : undefined,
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
          <label className="text-xs font-semibold text-[#5C4E45]">Polling Booth</label>
          <select
            className={selectCls}
            value={filters.part_no ?? ""}
            onChange={(e) => onChange({ ...filters, part_no: e.target.value ? Number(e.target.value) : undefined })}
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
          type="button"
          onClick={() => setMoreOpen(!moreOpen)}
          className="flex min-h-[42px] w-full items-center justify-between rounded-xl border border-[#EFE5D1] bg-[#FAF4E8] px-3 py-2 text-xs font-bold text-[#4A3B32] hover:bg-[#F3E9D6]"
        >
          <span>Tehsil, Area &amp; Block</span>
          {moreOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </button>

        {moreOpen && (
          <div className="mt-2.5 space-y-2.5 pl-1">
            <div>
              <label className="text-xs font-semibold text-[#5C4E45]">Tehsil</label>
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
              <label className="text-xs font-semibold text-[#5C4E45]">Area Type</label>
              <select
                className={selectCls}
                value={filters.urban_rural || ""}
                onChange={(e) => onChange({ ...filters, urban_rural: e.target.value || undefined, part_no: undefined })}
              >
                <option value="">Rural &amp; Urban</option>
                <option value="Rural / Panchayat">Rural / Panchayat</option>
                <option value="Urban (Ward)">Urban (Ward)</option>
              </select>
            </div>

            {opts.blocks.length > 0 && (
              <div>
                <label className="text-xs font-semibold text-[#5C4E45]">Block</label>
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
  );

  return (
    <>
      <aside className="hidden w-72 shrink-0 border-r border-[#E8DBC2] bg-white p-4 lg:block">
        <div className="mb-4 flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-wider text-[#6E5C4F]">Location Filters</span>
          <button
            type="button"
            onClick={() => onChange({})}
            className="inline-flex items-center gap-1 rounded-lg border border-[#E8DBC2] px-2.5 py-1 text-xs font-semibold text-[#5C4E45] hover:bg-[#FAF5EB]"
          >
            <RotateCcw className="h-3 w-3" /> Reset
          </button>
        </div>
        {fieldsContent}
      </aside>

      <MobileSheet
        open={mobileOpen}
        onClose={() => onCloseMobile?.()}
        title="Location & Constituency Filters"
        subtitle="Scope applies across Overview, Booths, Voters & Arjun AI"
        footer={
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onChange({})}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#E2D3B8] bg-[#FAF5EB] px-4 text-sm font-semibold text-[#4A3B32]"
            >
              <RotateCcw className="h-4 w-4" /> Reset
            </button>
            <button
              type="button"
              onClick={() => onCloseMobile?.()}
              className="min-h-[44px] flex-1 rounded-xl bg-[#821912] px-4 text-sm font-bold text-white shadow-xs active:bg-[#6A130D]"
            >
              Apply Filters
            </button>
          </div>
        }
      >
        {fieldsContent}
      </MobileSheet>
    </>
  );
}
