import { useEffect, useMemo, useState } from "react";
import { Bot, Filter, Plus, RotateCcw, Search, Sparkles, X } from "lucide-react";
import { apiGet, countActiveFilters, toQueryParams } from "../api/client";
import { MobileSheet } from "./UiParts";
import type { DynamicFacets, FacetItem, GlobalFilters, ViewKey } from "../types";

interface PresetDef {
  id: string;
  label: string;
  isActive: (f: GlobalFilters) => boolean;
  toggle: (f: GlobalFilters) => GlobalFilters;
}

const CAMPAIGN_PRESETS: PresetDef[] = [
  {
    id: "close5",
    label: "Close Fights (<5% Margin)",
    isActive: (f) => Boolean(f.close_only || (f.max_margin !== undefined && f.max_margin <= 5)),
    toggle: (f) => ({
      ...f,
      close_only: f.close_only ? undefined : true,
      max_margin: f.close_only ? undefined : 5,
    }),
  },
  {
    id: "youth",
    label: "Youth 18–25 Focus",
    isActive: (f) => f.min_age === 18 && f.max_age === 25,
    toggle: (f) =>
      f.min_age === 18 && f.max_age === 25
        ? { ...f, min_age: undefined, max_age: undefined }
        : { ...f, min_age: 18, max_age: 25 },
  },
  {
    id: "obc35",
    label: "OBC >= 35% Booths",
    isActive: (f) => (f.min_obc ?? 0) >= 35,
    toggle: (f) => ({ ...f, min_obc: (f.min_obc ?? 0) >= 35 ? undefined : 35 }),
  },
  {
    id: "muslim20",
    label: "Muslim >= 20% Booths",
    isActive: (f) => (f.min_muslim ?? 0) >= 20,
    toggle: (f) => ({ ...f, min_muslim: (f.min_muslim ?? 0) >= 20 ? undefined : 20 }),
  },
  {
    id: "sc20",
    label: "SC >= 20% Booths",
    isActive: (f) => (f.min_sc ?? 0) >= 20,
    toggle: (f) => ({ ...f, min_sc: (f.min_sc ?? 0) >= 20 ? undefined : 20 }),
  },
];

function toggleStr(list: string[] | undefined, val: string): string[] | undefined {
  const cur = list || [];
  const next = cur.includes(val) ? cur.filter((x) => x !== val) : [...cur, val];
  return next.length > 0 ? next : undefined;
}

export function DynamicFilterBar({
  filters,
  facets,
  onChange,
  onNavigate,
}: {
  filters: GlobalFilters;
  facets: DynamicFacets | null;
  onChange: (next: GlobalFilters) => void;
  onNavigate: (v: ViewKey) => void;
}) {
  const [builderOpen, setBuilderOpen] = useState(false);
  const [tab, setTab] = useState<"demo" | "geo" | "election" | "house">("demo");
  const [casteOpts, setCasteOpts] = useState<FacetItem[]>([]);
  const [casteSearch, setCasteSearch] = useState("");
  const [geoSearch, setGeoSearch] = useState("");

  useEffect(() => {
    if (!builderOpen || tab !== "demo") return;
    const qs = toQueryParams(filters, { limit: 120 }, { boothOnly: true });
    apiGet<{ castes: FacetItem[] }>(`/api/filters/castes${qs}`)
      .then((r) => setCasteOpts(r.castes || []))
      .catch(() => {});
  }, [builderOpen, tab, filters]);

  const chips = useMemo(() => {
    const out: { key: string; label: string; clear: () => void }[] = [];
    if (filters.districts?.length) {
      out.push({ key: "districts", label: `District: ${filters.districts.join(", ")}`, clear: () => onChange({ ...filters, districts: undefined, district: undefined }) });
    } else if (filters.district) {
      out.push({ key: "district", label: `District: ${filters.district}`, clear: () => onChange({ ...filters, district: undefined }) });
    }
    if (filters.pcs?.length) {
      out.push({ key: "pcs", label: `PC: ${filters.pcs.join(", ")}`, clear: () => onChange({ ...filters, pcs: undefined, pc_name: undefined }) });
    } else if (filters.pc_name) {
      out.push({ key: "pc", label: `PC: ${filters.pc_name}`, clear: () => onChange({ ...filters, pc_name: undefined }) });
    }
    if (filters.ac_nos?.length) {
      out.push({
        key: "ac_nos",
        label: filters.ac_nos.length === 1 && filters.ac_name ? `AC ${filters.ac_nos[0]} · ${filters.ac_name}` : `ACs: ${filters.ac_nos.join(", ")}`,
        clear: () => onChange({ ...filters, ac_nos: undefined, ac_no: undefined, ac_name: undefined, part_no: undefined, part_nos: undefined }),
      });
    }
    if (filters.blocks?.length || filters.block) {
      const lbl = filters.blocks?.length ? filters.blocks.join(", ") : filters.block;
      out.push({ key: "blocks", label: `Block: ${lbl}`, clear: () => onChange({ ...filters, blocks: undefined, block: undefined }) });
    }
    if (filters.panchayats?.length || filters.panchayat) {
      const lbl = filters.panchayats?.length ? filters.panchayats.join(", ") : filters.panchayat;
      out.push({ key: "panchayats", label: `Panchayat: ${lbl}`, clear: () => onChange({ ...filters, panchayats: undefined, panchayat: undefined }) });
    }
    if (filters.wards?.length || filters.ward) {
      const lbl = filters.wards?.length ? filters.wards.join(", ") : filters.ward;
      out.push({ key: "wards", label: `Ward: ${lbl}`, clear: () => onChange({ ...filters, wards: undefined, ward: undefined }) });
    }
    if (filters.pin_codes?.length) {
      out.push({ key: "pin_codes", label: `PIN: ${filters.pin_codes.join(", ")}`, clear: () => onChange({ ...filters, pin_codes: undefined }) });
    }
    if (filters.urban_rural) {
      out.push({ key: "urban_rural", label: filters.urban_rural, clear: () => onChange({ ...filters, urban_rural: undefined }) });
    }
    if (filters.part_nos?.length || filters.part_no !== undefined) {
      const lbl = filters.part_nos?.length ? filters.part_nos.map((p) => `#${p}`).join(", ") : `#${filters.part_no}`;
      out.push({ key: "parts", label: `Booth: ${lbl}`, clear: () => onChange({ ...filters, part_no: undefined, part_nos: undefined }) });
    }
    if (filters.section_names?.length) {
      out.push({ key: "sections", label: `Mohalla: ${filters.section_names.join(", ")}`, clear: () => onChange({ ...filters, section_names: undefined }) });
    }
    if (filters.winner_parties?.length) {
      out.push({ key: "winner", label: `2022 Winner: ${filters.winner_parties.join(", ")}`, clear: () => onChange({ ...filters, winner_parties: undefined }) });
    }
    if (filters.close_only || filters.max_margin !== undefined || filters.min_margin !== undefined) {
      const lbl = filters.close_only ? "Margin <= 5%" : `Margin ${filters.min_margin ?? 0}–${filters.max_margin ?? 50}%`;
      out.push({ key: "margin", label: lbl, clear: () => onChange({ ...filters, close_only: undefined, min_margin: undefined, max_margin: undefined }) });
    }
    if ((filters.min_obc ?? 0) > 0) {
      out.push({ key: "min_obc", label: `OBC >= ${filters.min_obc}%`, clear: () => onChange({ ...filters, min_obc: undefined }) });
    }
    if ((filters.min_muslim ?? 0) > 0) {
      out.push({ key: "min_muslim", label: `Muslim >= ${filters.min_muslim}%`, clear: () => onChange({ ...filters, min_muslim: undefined }) });
    }
    if ((filters.min_sc ?? 0) > 0) {
      out.push({ key: "min_sc", label: `SC >= ${filters.min_sc}%`, clear: () => onChange({ ...filters, min_sc: undefined }) });
    }
    if ((filters.min_youth ?? 0) > 0) {
      out.push({ key: "min_youth", label: `Youth Booths >= ${filters.min_youth}%`, clear: () => onChange({ ...filters, min_youth: undefined }) });
    }
    if (filters.religions?.length) {
      out.push({ key: "rel", label: `Religion: ${filters.religions.join(", ")}`, clear: () => onChange({ ...filters, religions: undefined }) });
    }
    if (filters.social_categories?.length) {
      out.push({ key: "cat", label: `Category: ${filters.social_categories.join(", ")}`, clear: () => onChange({ ...filters, social_categories: undefined }) });
    }
    if (filters.castes?.length) {
      out.push({ key: "castes", label: `Caste: ${filters.castes.join(", ")}`, clear: () => onChange({ ...filters, castes: undefined }) });
    }
    if (filters.dominant_castes?.length) {
      out.push({ key: "domc", label: `Booth Top Caste: ${filters.dominant_castes.join(", ")}`, clear: () => onChange({ ...filters, dominant_castes: undefined }) });
    }
    if (filters.caste_sources?.length) {
      out.push({ key: "csrc", label: `Match: ${filters.caste_sources.join(", ")}`, clear: () => onChange({ ...filters, caste_sources: undefined }) });
    }
    if (filters.genders?.length) {
      out.push({ key: "gen", label: `Gender: ${filters.genders.join(", ")}`, clear: () => onChange({ ...filters, genders: undefined }) });
    }
    if ((filters.min_age && filters.min_age > 18) || (filters.max_age && filters.max_age < 110)) {
      out.push({ key: "age", label: `Age ${filters.min_age ?? 18}–${filters.max_age ?? 110}`, clear: () => onChange({ ...filters, min_age: undefined, max_age: undefined }) });
    }
    if ((filters.min_house_size && filters.min_house_size > 0) || (filters.max_house_size && filters.max_house_size < 999)) {
      out.push({ key: "hsize", label: `Family ${filters.min_house_size ?? 1}–${filters.max_house_size ?? 99}`, clear: () => onChange({ ...filters, min_house_size: undefined, max_house_size: undefined }) });
    }
    return out;
  }, [filters, onChange]);

  const activeCount = countActiveFilters(filters);
  const matchingBooths = facets?.summary?.matching_booths ?? 16816;
  const matchingVoters = facets?.summary?.matching_voters ?? 13349287;

  const drawerContent = (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5 rounded-xl bg-[#FAF4E8] p-1">
        {(
          [
            ["demo", "Demographics & Caste"],
            ["geo", "PIN, Panchayat & Ward"],
            ["election", "Form 20 Election"],
            ["house", "Booth & Family Thresholds"],
          ] as const
        ).map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
              tab === k ? "bg-[#821912] text-white shadow-2xs" : "text-[#5C4E45] hover:bg-white/70"
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {tab === "demo" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <div className="mb-1.5 text-xs font-bold text-[#4A3B32]">Religion</div>
              <div className="flex flex-wrap gap-1.5">
                {["Hindu", "Muslim", "Undetermined"].map((r) => {
                  const on = (filters.religions || []).includes(r);
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => onChange({ ...filters, religions: toggleStr(filters.religions, r) })}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold ${on ? "border-[#821912] bg-[#821912] text-white" : "border-[#E2D3B8] bg-white text-[#2D201B]"}`}
                    >
                      {r}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-xs font-bold text-[#4A3B32]">Social Category</div>
              <div className="flex flex-wrap gap-1.5">
                {["General", "OBC", "SC", "ST"].map((cat) => {
                  const on = (filters.social_categories || []).includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => onChange({ ...filters, social_categories: toggleStr(filters.social_categories, cat) })}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold ${on ? "border-[#821912] bg-[#821912] text-white" : "border-[#E2D3B8] bg-white text-[#2D201B]"}`}
                    >
                      {cat}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="mb-1.5 text-xs font-bold text-[#4A3B32]">Gender</div>
              <div className="flex flex-wrap gap-1.5">
                {["Male", "Female"].map((g) => {
                  const on = (filters.genders || []).includes(g);
                  return (
                    <button
                      key={g}
                      type="button"
                      onClick={() => onChange({ ...filters, genders: toggleStr(filters.genders, g) })}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold ${on ? "border-[#821912] bg-[#821912] text-white" : "border-[#E2D3B8] bg-white text-[#2D201B]"}`}
                    >
                      {g}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="text-xs font-bold text-[#4A3B32]">Min Age</label>
              <input
                type="number"
                min={18}
                max={105}
                value={filters.min_age ?? 18}
                onChange={(e) => onChange({ ...filters, min_age: Number(e.target.value) || undefined })}
                className="mt-1 w-full rounded-lg border border-[#E2D3B8] px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#4A3B32]">Max Age</label>
              <input
                type="number"
                min={18}
                max={110}
                value={filters.max_age ?? 110}
                onChange={(e) => onChange({ ...filters, max_age: Number(e.target.value) || undefined })}
                className="mt-1 w-full rounded-lg border border-[#E2D3B8] px-2.5 py-1.5 text-sm"
              />
            </div>
            <div className="col-span-2 flex flex-wrap items-end gap-1.5">
              {[
                { label: "18–21 First-Time", lo: 18, hi: 21 },
                { label: "18–25 Youth", lo: 18, hi: 25 },
                { label: "26–40 Core", lo: 26, hi: 40 },
                { label: "60+ Senior", lo: 60, hi: 110 },
              ].map((b) => (
                <button
                  key={b.label}
                  type="button"
                  onClick={() => onChange({ ...filters, min_age: b.lo, max_age: b.hi })}
                  className="rounded-lg border border-[#E2D3B8] bg-[#FAF4E8] px-2.5 py-1.5 text-xs font-semibold text-[#4A3B32] hover:border-[#821912]"
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#4A3B32]">Dynamic Castes in Selected Scope</span>
              <div className="relative w-52">
                <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[#7A6657]" />
                <input
                  value={casteSearch}
                  onChange={(e) => setCasteSearch(e.target.value)}
                  placeholder="Search caste..."
                  className="w-full rounded-lg border border-[#E2D3B8] py-1 pr-2 pl-7 text-xs"
                />
              </div>
            </div>
            <div className="flex max-h-40 flex-wrap gap-1.5 overflow-auto rounded-xl border border-[#EFE5D1] bg-[#FFFDF8] p-2.5">
              {casteOpts
                .filter((c) => !casteSearch || c.value.toLowerCase().includes(casteSearch.toLowerCase()))
                .slice(0, 60)
                .map((c) => {
                  const on = (filters.castes || []).includes(c.value);
                  return (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => onChange({ ...filters, castes: toggleStr(filters.castes, c.value) })}
                      className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                        on ? "border-[#821912] bg-[#821912] text-white" : "border-[#E8DBC2] bg-white text-[#2D201B]"
                      }`}
                    >
                      {c.value} {c.voters ? `(${Number(c.voters).toLocaleString("en-IN")})` : ""}
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {tab === "geo" && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#7A6657]" />
            <input
              value={geoSearch}
              onChange={(e) => setGeoSearch(e.target.value)}
              placeholder="Filter PIN codes, Blocks, Panchayats, or Wards..."
              className="w-full rounded-xl border border-[#E2D3B8] py-2 pr-3 pl-9 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="mb-1 text-xs font-bold text-[#4A3B32]">PIN Codes ({facets?.pin_codes.length ?? 0})</div>
              <div className="flex max-h-40 flex-wrap gap-1.5 overflow-auto rounded-xl border border-[#EFE5D1] p-2">
                {(facets?.pin_codes || [])
                  .filter((p) => !geoSearch || p.value.includes(geoSearch))
                  .slice(0, 60)
                  .map((p) => {
                    const on = (filters.pin_codes || []).includes(p.value);
                    return (
                      <button
                        key={p.value}
                        type="button"
                        onClick={() => onChange({ ...filters, pin_codes: toggleStr(filters.pin_codes, p.value) })}
                        className={`rounded-lg border px-2 py-1 text-xs font-semibold ${on ? "border-[#821912] bg-[#821912] text-white" : "border-[#E8DBC2] bg-white"}`}
                      >
                        {p.value} ({p.booths})
                      </button>
                    );
                  })}
              </div>
            </div>
            <div>
              <div className="mb-1 text-xs font-bold text-[#4A3B32]">Panchayats / Wards</div>
              <div className="flex max-h-40 flex-wrap gap-1.5 overflow-auto rounded-xl border border-[#EFE5D1] p-2">
                {[...(facets?.panchayats || []), ...(facets?.wards || [])]
                  .filter((x) => !geoSearch || x.value.toLowerCase().includes(geoSearch.toLowerCase()))
                  .slice(0, 60)
                  .map((x) => {
                    const isWard = (facets?.wards || []).some((w) => w.value === x.value);
                    const on = isWard ? (filters.wards || []).includes(x.value) : (filters.panchayats || []).includes(x.value);
                    return (
                      <button
                        key={`${isWard ? "w" : "p"}_${x.value}`}
                        type="button"
                        onClick={() =>
                          onChange(
                            isWard
                              ? { ...filters, wards: toggleStr(filters.wards, x.value) }
                              : { ...filters, panchayats: toggleStr(filters.panchayats, x.value) },
                          )
                        }
                        className={`rounded-lg border px-2 py-1 text-xs font-semibold ${on ? "border-[#821912] bg-[#821912] text-white" : "border-[#E8DBC2] bg-white"}`}
                      >
                        {x.value} ({x.booths})
                      </button>
                    );
                  })}
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "election" && (
        <div className="space-y-4">
          <div>
            <div className="mb-1.5 text-xs font-bold text-[#4A3B32]">2022 Booth Winner Party</div>
            <div className="flex flex-wrap gap-1.5">
              {(facets?.parties || []).slice(0, 12).map((pt) => {
                const on = (filters.winner_parties || []).includes(pt.value);
                return (
                  <button
                    key={pt.value}
                    type="button"
                    onClick={() => onChange({ ...filters, winner_parties: toggleStr(filters.winner_parties, pt.value) })}
                    className={`rounded-full border px-3 py-1 text-xs font-bold ${on ? "border-[#821912] bg-[#821912] text-white" : "border-[#E2D3B8] bg-white text-[#2D201B]"}`}
                  >
                    {pt.value} ({pt.booths} booths)
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="text-xs font-bold text-[#4A3B32]">Max Victory Margin %</label>
              <input
                type="number"
                min={0}
                max={80}
                placeholder="e.g. 5 or 10"
                value={filters.max_margin ?? ""}
                onChange={(e) => onChange({ ...filters, close_only: undefined, max_margin: e.target.value ? Number(e.target.value) : undefined })}
                className="mt-1 w-full rounded-lg border border-[#E2D3B8] px-2.5 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#4A3B32]">Min Turnout %</label>
              <input
                type="number"
                min={0}
                max={100}
                placeholder="e.g. 55"
                value={filters.min_turnout ?? ""}
                onChange={(e) => onChange({ ...filters, min_turnout: e.target.value ? Number(e.target.value) : undefined })}
                className="mt-1 w-full rounded-lg border border-[#E2D3B8] px-2.5 py-1.5 text-sm"
              />
            </div>
            <div className="flex items-end">
              <label className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-[#E2D3B8] bg-[#FAF4E8] px-3 py-2 text-xs font-bold text-[#4A3B32]">
                <input
                  type="checkbox"
                  checked={Boolean(filters.close_only)}
                  onChange={(e) => onChange({ ...filters, close_only: e.target.checked || undefined })}
                />
                Swing / Close Booths Only (&lt;= 5%)
              </label>
            </div>
          </div>
        </div>
      )}

      {tab === "house" && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[
            { label: "Min OBC % in Booth", key: "min_obc" as const },
            { label: "Min Muslim % in Booth", key: "min_muslim" as const },
            { label: "Min SC % in Booth", key: "min_sc" as const },
            { label: "Min Youth 18–25 %", key: "min_youth" as const },
            { label: "Min Family Size", key: "min_house_size" as const },
            { label: "Max Family Size", key: "max_house_size" as const },
          ].map((item) => (
            <div key={item.key}>
              <label className="text-xs font-bold text-[#4A3B32]">{item.label}</label>
              <input
                type="number"
                min={0}
                max={item.key.includes("house") ? 50 : 100}
                value={filters[item.key] ?? ""}
                onChange={(e) =>
                  onChange({ ...filters, [item.key]: e.target.value ? Number(e.target.value) : undefined })
                }
                className="mt-1 w-full rounded-lg border border-[#E2D3B8] px-2.5 py-1.5 text-sm"
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="mb-4 rounded-2xl border border-[#E8DBC2] bg-white px-3.5 py-2.5 shadow-2xs sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#7A6657]">
            <Sparkles className="h-3.5 w-3.5 text-[#D97706]" /> Quick Lenses:
          </span>
          {CAMPAIGN_PRESETS.map((p) => {
            const on = p.isActive(filters);
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onChange(p.toggle(filters))}
                className={`rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition ${
                  on
                    ? "border-[#821912] bg-[#821912] text-white shadow-2xs"
                    : "border-[#E8DBC2] bg-[#FAF4E8] text-[#4A3B32] hover:border-[#821912]"
                }`}
              >
                {p.label}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setBuilderOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-[#821912] bg-white px-3 py-1 text-[11.5px] font-bold text-[#821912] hover:bg-[#FDF6E7]"
          >
            <Plus className="h-3.5 w-3.5" /> Add Filter {activeCount > 0 ? `(${activeCount})` : ""}
          </button>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="hidden rounded-lg bg-[#FAF4E8] px-2.5 py-1 font-semibold text-[#5C4E45] sm:inline-flex">
            <Filter className="mr-1.5 h-3.5 w-3.5 text-[#821912]" />
            {matchingBooths.toLocaleString("en-IN")} booths · {(matchingVoters / 100000).toFixed(2)}L voters
          </span>
          {activeCount > 0 && (
            <button
              type="button"
              onClick={() => onChange({})}
              className="inline-flex items-center gap-1 rounded-lg border border-[#E2D3B8] px-2.5 py-1 font-semibold text-[#5C4E45] hover:bg-[#FAF4E8]"
            >
              <RotateCcw className="h-3 w-3" /> Clear
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate("arjun")}
            className="inline-flex items-center gap-1 rounded-lg bg-[#821912] px-2.5 py-1 font-bold text-white shadow-2xs hover:bg-[#6A130D]"
          >
            <Bot className="h-3.5 w-3.5" /> Ask Arjun
          </button>
        </div>
      </div>

      {chips.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-[#F4ECDC] pt-2">
          {chips.map((c) => (
            <span
              key={c.key}
              className="inline-flex items-center gap-1 rounded-full border border-[#ECCD92] bg-[#FDF6E7] py-0.5 pr-1.5 pl-2.5 text-[11.5px] font-semibold text-[#2D201B]"
            >
              {c.label}
              <button
                type="button"
                aria-label={`Remove ${c.label}`}
                onClick={c.clear}
                className="flex h-4 w-4 items-center justify-center rounded-full text-[#7A6657] hover:bg-white hover:text-[#821912]"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {builderOpen && (
        <div className="mt-3 hidden border-t border-[#EFE5D1] pt-3 sm:block">{drawerContent}</div>
      )}

      <MobileSheet
        open={builderOpen && typeof window !== "undefined" && window.innerWidth < 640}
        onClose={() => setBuilderOpen(false)}
        title="Dynamic Filter Builder"
        subtitle="Combine geography, caste, age, family size & election margins"
      >
        {drawerContent}
      </MobileSheet>
    </div>
  );
}
