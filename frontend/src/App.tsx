import { useEffect, useState } from "react";
import { BarChart3, Bot, Building2, Home, Map as MapIcon, Search, Users, Vote } from "lucide-react";
import { apiGet } from "./api/client";
import { SidebarFilters } from "./components/SidebarFilters";
import { ArjunAgentPage } from "./pages/ArjunAgentPage";
import { BoothExplorerPage } from "./pages/BoothExplorerPage";
import { DemographicsPage } from "./pages/DemographicsPage";
import { ElectionHistoryPage } from "./pages/ElectionHistoryPage";
import { FamiliesPage } from "./pages/FamiliesPage";
import { OverviewPage } from "./pages/OverviewPage";
import { PrayaganchalMapPage } from "./pages/PrayaganchalMapPage";
import { VoterFinderPage } from "./pages/VoterFinderPage";
import type { FilterOptions, GlobalFilters, ViewKey } from "./types";

const TABS: { key: ViewKey; label: string; icon: typeof BarChart3 }[] = [
  { key: "map", label: "Prayaganchal Map", icon: MapIcon },
  { key: "overview", label: "Overview", icon: BarChart3 },
  { key: "booths", label: "Booths", icon: Building2 },
  { key: "elections", label: "Form 20 Elections", icon: Vote },
  { key: "demographics", label: "Demographics", icon: Users },
  { key: "families", label: "Families", icon: Home },
  { key: "voters", label: "Voter Finder", icon: Search },
  { key: "arjun", label: "Arjun AI", icon: Bot },
];

export default function App() {
  const [view, setView] = useState<ViewKey>("map");
  const [filters, setFilters] = useState<GlobalFilters>({});
  const [acOptions, setAcOptions] = useState<FilterOptions["acs"]>([]);

  useEffect(() => {
    apiGet<FilterOptions>("/api/filters/options")
      .then((res) => setAcOptions(res.acs))
      .catch(() => {});
  }, []);

  const handleSelectAc = (acNo: number, acName?: string) => {
    const hit = acOptions.find((a) => a.ac_no === acNo);
    setFilters((prev) => ({
      ...prev,
      ac_no: acNo,
      ac_nos: [acNo],
      ac_name: acName || hit?.ac_name,
      part_no: undefined,
    }));
  };

  const handleEnterAnalysis = (acNos: number[], targetView: ViewKey = "overview") => {
    if (acNos.length === 1) {
      const hit = acOptions.find((a) => a.ac_no === acNos[0]);
      setFilters({ ac_no: acNos[0], ac_nos: [acNos[0]], ac_name: hit?.ac_name });
    } else if (acNos.length > 1) {
      setFilters({ ac_nos: acNos });
    } else {
      setFilters({});
    }
    setView(targetView);
  };

  const initialMapAcs = filters.ac_nos && filters.ac_nos.length > 0 ? filters.ac_nos : filters.ac_no !== undefined ? [filters.ac_no] : [];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-4 px-5 py-3">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 font-bold text-white shadow-xs">A</div>
            <div>
              <h1 className="text-[16px] font-bold tracking-tight text-slate-900">Arjun · Prayaganchal Intelligence</h1>
              <p className="text-xs text-slate-500">40 Constituencies · Electoral Rolls, Form 20 Results &amp; AI</p>
            </div>
          </div>

          <nav className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/70 p-1">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = view === t.key;
              return (
                <button
                  key={t.key}
                  onClick={() => setView(t.key)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    active ? "bg-white text-blue-700 shadow-2xs" : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <div className="mx-auto flex max-w-[1600px] flex-col lg:flex-row">
        {view !== "map" && <SidebarFilters filters={filters} onChange={setFilters} onOpenMap={() => setView("map")} />}

        <main className="min-w-0 flex-1 p-5 sm:p-6">
          {view === "map" && <PrayaganchalMapPage initialSelectedAcs={initialMapAcs} onEnterAnalysis={handleEnterAnalysis} />}
          {view === "overview" && <OverviewPage filters={filters} onSelectAc={handleSelectAc} />}
          {view === "booths" && <BoothExplorerPage filters={filters} />}
          {view === "elections" && <ElectionHistoryPage filters={filters} acOptions={acOptions} onSelectAc={handleSelectAc} />}
          {view === "demographics" && <DemographicsPage filters={filters} acOptions={acOptions} onSelectAc={handleSelectAc} />}
          {view === "families" && <FamiliesPage filters={filters} acOptions={acOptions} onSelectAc={handleSelectAc} />}
          {view === "voters" && <VoterFinderPage filters={filters} />}
          {view === "arjun" && (
            <ArjunAgentPage
              filters={filters}
              onNavigate={setView}
              onApplyAgentFilters={(f) => {
                setFilters((prev) => ({
                  ...prev,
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
    </div>
  );
}
