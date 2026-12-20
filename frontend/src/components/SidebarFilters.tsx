import { useState } from "react";
import { RotateCcw, ChevronDown, ChevronRight, MapPin, X, Check } from "lucide-react";
import { MobileSheet } from "./UiParts";
import type { DynamicFacets, GlobalFilters } from "../types";

function MultiChips({
  label,
  items,
  selected,
  onToggle,
  formatLabel,
}: {
  label: string;
  items: { value: string; count?: number; sub?: string }[];
  selected: string[];
  onToggle: (v: string) => void;
  formatLabel?: (v: string) => string;
}) {
  const [q, setQ] = useState("");
  const shown = items.filter((i) => !q || (formatLabel ? formatLabel(i.value) : i.value).toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <label className="text-xs font-semibold text-[#5C4E45]">{label}</label>
        {selected.length > 0 && <span className="text-[10.5px] font-bold text-[#821912]">{selected.length} selected</span>}
      </div>
      {items.length > 8 && (
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`Filter ${label.toLowerCase()}...`}
          className="mb-1.5 w-full rounded-lg border border-[#E8DBC2] px-2.5 py-1 text-xs focus:border-[#821912] focus:outline-none"
        />
      )}
      <div className="max-h-32 space-y-1 overflow-auto rounded-xl border border-[#EFE5D1] bg-[#FFFDF8] p-1.5">
        {shown.length === 0 ? (
          <div className="px-2 py-1 text-[11px] text-[#7A6657]">No matches</div>
        ) : (
          shown.slice(0, 60).map((item) => {
            const on = selected.includes(item.value);
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => onToggle(item.value)}
                className={`flex w-full items-center justify-between rounded-lg px-2 py-1 text-left text-xs transition ${
                  on ? "bg-[#821912] font-bold text-white" : "text-[#2D201B] hover:bg-[#FAF4E8]"
                }`}
              >
                <span className="truncate">{formatLabel ? formatLabel(item.value) : item.value}</span>
                <span className={`ml-2 shrink-0 text-[10.5px] ${on ? "text-[#FBE6C2]" : "text-[#7A6657]"}`}>
                  {on ? <Check className="inline h-3 w-3" /> : item.count !== undefined ? `${item.count}` : ""}
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}

export function SidebarFilters({
  filters,
  facets,
  onChange,
  onOpenMap,
  mobileOpen = false,
  onCloseMobile,
}: {
  filters: GlobalFilters;
  facets: DynamicFacets | null;
  onChange: (next: GlobalFilters) => void;
  onOpenMap?: () => void;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}) {
  const [moreOpen, setMoreOpen] = useState(false);

  const toggleArr = (cur: string[] | undefined, v: string) => {
    const arr = cur || [];
    const next = arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
    return next.length ? next : undefined;
  };

  const toggleAc = (acNo: number) => {
    const cur = filters.ac_nos || (filters.ac_no !== undefined ? [filters.ac_no] : []);
    const next = cur.includes(acNo) ? cur.filter((x) => x !== acNo) : [...cur, acNo];
    const hit = facets?.acs.find((a) => a.ac_no === next[0]);
    onChange({
      ...filters,
      ac_nos: next.length ? next : undefined,
      ac_no: next.length === 1 ? next[0] : undefined,
      ac_name: next.length === 1 ? hit?.ac_name : undefined,
      part_no: undefined,
      part_nos: undefined,
    });
  };

  const selectCls =
    "mt-1 w-full rounded-xl border border-[#E2D3B8] bg-white px-3 py-2 text-base text-[#1F1815] shadow-2xs focus:border-[#821912] focus:outline-none sm:rounded-lg sm:px-2.5 sm:py-1.5 sm:text-[13px]";

  const selectedDistricts = filters.districts || (filters.district ? [filters.district] : []);
  const selectedPcs = filters.pcs || (filters.pc_name ? [filters.pc_name] : []);
  const selectedAcs = filters.ac_nos || (filters.ac_no !== undefined ? [filters.ac_no] : []);

  const fieldsContent = (
    <div className="space-y-3.5">
      {selectedAcs.length > 0 && (
        <div className="rounded-xl border border-[#ECCD92] bg-[#FDF6E7] p-3">
          <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#821912]">
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" /> Selected ACs ({selectedAcs.length})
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
          <div className="flex max-h-24 flex-wrap gap-1.5 overflow-auto">
            {selectedAcs.map((id) => {
              const hit = facets?.acs.find((a) => a.ac_no === id);
              return (
                <span key={id} className="inline-flex items-center gap-1 rounded-full border border-[#E8DBC2] bg-white py-0.5 pr-1.5 pl-2 text-xs font-semibold text-[#2D201B]">
                  {id} {hit ? `· ${hit.ac_name}` : ""}
                  <button
                    type="button"
                    aria-label={`Remove AC ${id}`}
                    onClick={() => toggleAc(id)}
                    className="flex h-4 w-4 items-center justify-center rounded-full text-[#7A6657] hover:text-[#821912]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              );
            })}
          </div>
        </div>
      )}

      <MultiChips
        label={`Districts (${facets?.districts.length ?? 6})`}
        items={(facets?.districts || []).map((d) => ({ value: d.value, count: d.booths }))}
        selected={selectedDistricts}
        onToggle={(v) => onChange({ ...filters, districts: toggleArr(selectedDistricts, v), district: undefined })}
      />

      <MultiChips
        label={`Lok Sabha Seats (${facets?.pcs.length ?? 8})`}
        items={(facets?.pcs || []).map((p) => ({ value: p.value, count: p.booths }))}
        selected={selectedPcs}
        onToggle={(v) => onChange({ ...filters, pcs: toggleArr(selectedPcs, v), pc_name: undefined })}
      />

      <MultiChips
        label={`Constituencies (${facets?.acs.length ?? 40})`}
        items={(facets?.acs || []).map((a) => ({ value: String(a.ac_no), count: a.booths }))}
        selected={selectedAcs.map(String)}
        formatLabel={(v) => {
          const hit = facets?.acs.find((a) => String(a.ac_no) === v);
          return hit ? `${hit.ac_no} · ${hit.ac_name}` : v;
        }}
        onToggle={(v) => toggleAc(Number(v))}
      />

      {(facets?.booths || []).length > 0 && (
        <div>
          <label className="text-xs font-semibold text-[#5C4E45]">Polling Booth ({facets?.booths.length})</label>
          <select
            className={selectCls}
            value={filters.part_no ?? ""}
            onChange={(e) => onChange({ ...filters, part_no: e.target.value ? Number(e.target.value) : undefined, part_nos: undefined })}
          >
            <option value="">All Scoped Booths ({facets?.booths.length})</option>
            {(facets?.booths || []).map((b) => (
              <option key={`${b.ac_no}_${b.part_no}`} value={b.part_no}>
                {selectedAcs.length > 1 ? `AC ${b.ac_no} · ` : ""}#{b.part_no} — {b.polling_station_name.slice(0, 26)}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="pt-1">
        <button
          type="button"
          onClick={() => setMoreOpen(!moreOpen)}
          className="flex min-h-[40px] w-full items-center justify-between rounded-xl border border-[#EFE5D1] bg-[#FAF4E8] px-3 py-2 text-xs font-bold text-[#4A3B32] hover:bg-[#F3E9D6]"
        >
          <span>Tehsil, Area, Block &amp; PIN</span>
          {moreOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </button>

        {moreOpen && (
          <div className="mt-2.5 space-y-2.5 pl-1">
            <div>
              <label className="text-xs font-semibold text-[#5C4E45]">Area Type</label>
              <select
                className={selectCls}
                value={filters.urban_rural || ""}
                onChange={(e) => onChange({ ...filters, urban_rural: e.target.value || undefined })}
              >
                <option value="">Rural &amp; Urban</option>
                <option value="Rural / Panchayat">Rural / Panchayat</option>
                <option value="Urban (Ward)">Urban (Ward)</option>
              </select>
            </div>

            {(facets?.tehsils || []).length > 0 && (
              <MultiChips
                label="Tehsils"
                items={(facets?.tehsils || []).map((t) => ({ value: t.value, count: t.booths }))}
                selected={filters.tehsils || (filters.tehsil ? [filters.tehsil] : [])}
                onToggle={(v) => onChange({ ...filters, tehsils: toggleArr(filters.tehsils, v), tehsil: undefined })}
              />
            )}

            {(facets?.blocks || []).length > 0 && (
              <MultiChips
                label="Blocks"
                items={(facets?.blocks || []).map((b) => ({ value: b.value, count: b.booths }))}
                selected={filters.blocks || (filters.block ? [filters.block] : [])}
                onToggle={(v) => onChange({ ...filters, blocks: toggleArr(filters.blocks, v), block: undefined })}
              />
            )}

            {(facets?.pin_codes || []).length > 0 && (
              <MultiChips
                label="PIN Codes"
                items={(facets?.pin_codes || []).map((p) => ({ value: p.value, count: p.booths }))}
                selected={filters.pin_codes || []}
                onToggle={(v) => onChange({ ...filters, pin_codes: toggleArr(filters.pin_codes, v) })}
              />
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
          <span className="text-xs font-bold uppercase tracking-wider text-[#6E5C4F]">Dynamic Scope</span>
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
        title="Dynamic Scope Filters"
        subtitle="Multi-select geography & booths across all views"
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
              className="min-h-[44px] flex-1 rounded-xl bg-[#821912] px-4 text-sm font-bold text-white shadow-xs"
            >
              Apply Scope
            </button>
          </div>
        }
      >
        {fieldsContent}
      </MobileSheet>
    </>
  );
}
