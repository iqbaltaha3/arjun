import { useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Bot,
  Building2,
  Home,
  LayoutGrid,
  Map as MapIcon,
  MapPin,
  Search,
  SlidersHorizontal,
  Users,
  Vote,
} from "lucide-react";
import { apiGet, countActiveFilters, summarizeFilters, toQueryParams } from "./api/client";
import { DynamicFilterBar } from "./components/DynamicFilterBar";
import { SidebarFilters } from "./components/SidebarFilters";
import { MobileSheet, PrayaganchalCrest } from "./components/UiParts";
import { ArjunAgentPage } from "./pages/ArjunAgentPage";
import { BoothExplorerPage } from "./pages/BoothExplorerPage";
import { DemographicsPage } from "./pages/DemographicsPage";
import { ElectionHistoryPage } from "./pages/ElectionHistoryPage";
import { FamiliesPage } from "./pages/FamiliesPage";
import { OverviewPage } from "./pages/OverviewPage";
import { PrayaganchalMapPage } from "./pages/PrayaganchalMapPage";
import { VoterFinderPage } from "./pages/VoterFinderPage";
import type { DynamicFacets, FilterOptions, GlobalFilters, ViewKey } from "./types";

const TABS: { key: ViewKey; label: string; shortLabel: string; icon: typeof BarChart3 }[] = [
  { key: "map", label: "Prayaganchal Map", shortLabel: "Map", icon: MapIcon },
  { key: "overview", label: "Overview", shortLabel: "Overview", icon: BarChart3 },
  { key: "booths", label: "Booth Studio", shortLabel: "Booths", icon: Building2 },
  { key: "elections", label: "Form 20 Elections", shortLabel: "Form 20", icon: Vote },
  { key: "demographics", label: "Demographics", shortLabel: "Caste/Demo", icon: Users },
  { key: "families", label: "Families", shortLabel: "Families", icon: Home },
  { key: "voters", label: "Voter Finder", shortLabel: "Voters", icon: Search },
  { key: "arjun", label: "Arjun AI", shortLabel: "Arjun AI", icon: Bot },
];

const PRIMARY_MOBILE_KEYS: ViewKey[] = ["map", "overview", "voters", "arjun"];
const MORE_MOBILE_KEYS: ViewKey[] = ["booths", "elections", "demographics", "families"];

export default function App() {
  const [view, setView] = useState<ViewKey>("map");
  const [filters, setFilters] = useState<GlobalFilters>({});
  const [facets, setFacets] = useState<DynamicFacets | null>(null);
  const [acOptions, setAcOptions] = useState<FilterOptions["acs"]>([]);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    apiGet<FilterOptions>("/api/filters/options")
      .then((res) => setAcOptions(res.acs))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const qs = toQueryParams(filters, { year: filters.election_year ?? 2022, election_type: filters.election_type ?? "VS" }, { boothOnly: true });
    apiGet<DynamicFacets>(`/api/filters/facets${qs}`)
      .then(setFacets)
      .catch(() => {});
  }, [
    filters.district, filters.districts, filters.pc_name, filters.pcs, filters.ac_no, filters.ac_nos,
    filters.tehsil, filters.tehsils, filters.urban_rural, filters.block, filters.blocks,
    filters.ward, filters.wards, filters.panchayat, filters.panchayats, filters.pin_codes,
    filters.part_no, filters.part_nos, filters.winner_parties, filters.min_margin, filters.max_margin,
    filters.min_turnout, filters.close_only, filters.min_obc, filters.min_muslim, filters.min_sc, filters.min_youth,
    filters.dominant_castes, filters.election_year, filters.election_type,
  ]);

  const handleSelectAc = (acNo: number, acName?: string) => {
    const hit = acOptions.find((a) => a.ac_no === acNo);
    setFilters((prev) => ({
      ...prev,
      ac_no: acNo,
      ac_nos: [acNo],
      ac_name: acName || hit?.ac_name,
      part_no: undefined,
      part_nos: undefined,
    }));
  };

  const handleEnterAnalysis = (acNos: number[], targetView: ViewKey = "overview") => {
    if (acNos.length === 1) {
      const hit = acOptions.find((a) => a.ac_no === acNos[0]);
      setFilters((prev) => ({ ...prev, ac_no: acNos[0], ac_nos: [acNos[0]], ac_name: hit?.ac_name, part_no: undefined, part_nos: undefined }));
    } else if (acNos.length > 1) {
      setFilters((prev) => ({ ...prev, ac_no: undefined, ac_nos: acNos, ac_name: undefined, part_no: undefined, part_nos: undefined }));
    } else {
      setFilters({});
    }
    setView(targetView);
  };

  const initialMapAcs = filters.ac_nos && filters.ac_nos.length > 0 ? filters.ac_nos : filters.ac_no !== undefined ? [filters.ac_no] : [];
  const activeFilterCount = useMemo(() => countActiveFilters(filters), [filters]);
  const scopeBadgeText = useMemo(() => summarizeFilters(filters), [filters]);
  const isMoreActive = MORE_MOBILE_KEYS.includes(view);

  return (
    <div className="min-h-screen bg-[#FAF5EB] text-[#1F1815]">
      <header className="sticky top-0 z-30 border-b border-[#E6D9BF] bg-white/95 shadow-2xs backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 px-3.5 py-2.5 sm:px-5 sm:py-3">
          <button type="button" onClick={() => setView("map")} className="flex min-w-0 items-center gap-2.5 text-left">
            <PrayaganchalCrest size={36} />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-devanagari text-[17px] font-extrabold leading-none text-[#821912] sm:text-[18px]">प्रयागांचल</span>
                <span className="text-xs font-bold uppercase tracking-wider text-[#B45309] sm:text-[13px]">· Arjun AI</span>
              </div>
              <p className="hidden truncate text-[11.5px] text-[#6E5C4F] sm:block">
                40 Constituencies · Electoral Rolls, Form 20 &amp; Booth Intelligence
              </p>
            </div>
          </button>

          <nav className="hidden flex-wrap items-center gap-1 rounded-xl border border-[#E8DBC2] bg-[#FAF4E8] p-1 lg:flex">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = view === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setView(t.key)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active ? "bg-[#821912] text-white shadow-xs" : "text-[#5C4E45] hover:bg-white/70 hover:text-[#1F1815]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </nav>

          {view !== "map" && (
            <button
              type="button"
              onClick={() => setMobileFilterOpen(true)}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-[#E2D3B8] bg-[#FDF6E7] px-3 text-xs font-bold text-[#821912] active:bg-[#F7E9CB] lg:hidden"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>Scope</span>
              {activeFilterCount > 0 && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#821912] px-1 text-[10px] font-bold text-white">
                  {activeFilterCount}
                </span>
              )}
            </button>
          )}
        </div>
      </header>

      <div className="mx-auto flex max-w-[1600px] flex-col lg:flex-row">
        {view !== "map" && (
          <SidebarFilters
            filters={filters}
            facets={facets}
            onChange={setFilters}
            onOpenMap={() => setView("map")}
            mobileOpen={mobileFilterOpen}
            onCloseMobile={() => setMobileFilterOpen(false)}
          />
        )}

        <main className="min-w-0 flex-1 px-3 pt-3 pb-24 sm:p-5 lg:p-6 lg:pb-8">
          {view !== "map" && (
            <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-[#E8DBC2] bg-white px-3 py-2 text-xs shadow-2xs lg:hidden">
              <button
                type="button"
                onClick={() => setMobileFilterOpen(true)}
                className="flex min-w-0 flex-1 items-center gap-1.5 text-left font-semibold text-[#2D201B]"
              >
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#821912]" />
                <span className="truncate">{scopeBadgeText}</span>
              </button>
              <button type="button" onClick={() => setView("map")} className="shrink-0 rounded-lg bg-[#FDF6E7] px-2.5 py-1 font-bold text-[#821912]">
                Map
              </button>
            </div>
          )}

          {view !== "map" && (
            <DynamicFilterBar filters={filters} facets={facets} onChange={setFilters} onNavigate={setView} />
          )}

          {view === "map" && <PrayaganchalMapPage initialSelectedAcs={initialMapAcs} onEnterAnalysis={handleEnterAnalysis} />}
          {view === "overview" && <OverviewPage filters={filters} onSelectAc={handleSelectAc} onChangeFilters={setFilters} />}
          {view === "booths" && <BoothExplorerPage filters={filters} onChangeFilters={setFilters} onNavigate={setView} />}
          {view === "elections" && <ElectionHistoryPage filters={filters} acOptions={acOptions} onSelectAc={handleSelectAc} />}
          {view === "demographics" && <DemographicsPage filters={filters} onChangeFilters={setFilters} />}
          {view === "families" && <FamiliesPage filters={filters} acOptions={acOptions} onSelectAc={handleSelectAc} />}
          {view === "voters" && <VoterFinderPage filters={filters} />}
          {view === "arjun" && (
            <ArjunAgentPage
              filters={filters}
              onNavigate={setView}
              onApplyAgentFilters={(f) => {
                setFilters((prev) => ({
                  ...prev,
                  districts: f.district ? [f.district] : prev.districts,
                  district: f.district || undefined,
                  ac_no: f.ac_no ?? undefined,
                  ac_nos: f.ac_no ? [f.ac_no] : undefined,
                  ac_name: f.ac_no ? acOptions.find((a) => a.ac_no === f.ac_no)?.ac_name : undefined,
                }));
              }}
            />
          )}
        </main>
      </div>

      <nav
        aria-label="Mobile Navigation"
        className="fixed right-0 bottom-0 left-0 z-30 border-t border-[#E6D9BF] bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_18px_rgba(31,24,21,0.06)] backdrop-blur lg:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {PRIMARY_MOBILE_KEYS.map((key) => {
            const tab = TABS.find((t) => t.key === key)!;
            const Icon = tab.icon;
            const active = view === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setView(key)}
                className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-semibold transition ${
                  active ? "text-[#821912]" : "text-[#6E5C4F]"
                }`}
              >
                <span className={`flex h-7 w-11 items-center justify-center rounded-full transition ${active ? "bg-[#FDF2DF] text-[#821912]" : ""}`}>
                  <Icon className="h-[18px] w-[18px]" />
                </span>
                <span className="truncate">{tab.shortLabel}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={`flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-semibold transition ${
              isMoreActive ? "text-[#821912]" : "text-[#6E5C4F]"
            }`}
          >
            <span className={`flex h-7 w-11 items-center justify-center rounded-full transition ${isMoreActive ? "bg-[#FDF2DF] text-[#821912]" : ""}`}>
              <LayoutGrid className="h-[18px] w-[18px]" />
            </span>
            <span className="truncate">{isMoreActive ? TABS.find((t) => t.key === view)?.shortLabel : "Modules"}</span>
          </button>
        </div>
      </nav>

      <MobileSheet open={moreOpen} onClose={() => setMoreOpen(false)} title="Electoral Modules" subtitle={`Current scope: ${scopeBadgeText}`}>
        <div className="grid grid-cols-2 gap-2.5">
          {TABS.filter((t) => MORE_MOBILE_KEYS.includes(t.key)).map((t) => {
            const Icon = t.icon;
            const active = view === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setView(t.key);
                  setMoreOpen(false);
                }}
                className={`flex min-h-[84px] flex-col items-start justify-between rounded-2xl border p-3.5 text-left transition ${
                  active ? "border-[#821912] bg-[#FDF2DF] text-[#821912]" : "border-[#E8DBC2] bg-white text-[#1F1815] active:bg-[#FAF4E8]"
                }`}
              >
                <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${active ? "bg-[#821912] text-white" : "bg-[#FAF4E8] text-[#821912]"}`}>
                  <Icon className="h-4.5 w-4.5" />
                </span>
                <span className="text-sm font-bold">{t.label}</span>
              </button>
            );
          })}
        </div>
      </MobileSheet>
    </div>
  );
}
