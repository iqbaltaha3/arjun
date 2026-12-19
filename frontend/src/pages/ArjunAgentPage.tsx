import { useState } from "react";
import { ArrowRight, Download, ExternalLink, Send, Sparkles, Loader2 } from "lucide-react";
import { streamArjunQuery } from "../api/client";
import { buildAgentChartOption, EChartBox } from "../components/EChartCard";
import { Card, SimpleTable } from "../components/UiParts";
import type { AgentResult, GlobalFilters, ViewKey } from "../types";

interface ChatTurn {
  role: "user" | "assistant";
  text: string;
  result?: AgentResult;
}

const STARTER_PROMPTS = [
  "Which 10 booths in Phulpur saw the biggest SP swing between 2017 and 2022, and what are their dominant castes?",
  "Find all constituencies where BJP won by less than 5% margin in the latest Vidhan Sabha election.",
  "Compare voter turnout trends and current sitting MLA news for Phulpur (AC 256).",
  "In Raniganj (AC 250), list the top 10 booths with highest OBC voter share alongside their 2022 Form 20 winner.",
];

export function ArjunAgentPage({
  filters,
  onNavigate,
  onApplyAgentFilters,
}: {
  filters: GlobalFilters;
  onNavigate: (view: ViewKey) => void;
  onApplyAgentFilters: (f: { district?: string | null; ac_no?: number | null; target_view?: ViewKey }) => void;
}) {
  const [threadId, setThreadId] = useState<string | undefined>(undefined);
  const [modelMode, setModelMode] = useState<"fast" | "deep">("fast");
  const [input, setInput] = useState("");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errMsg, setErrMsg] = useState("");

  const scopeSummary =
    filters.ac_nos && filters.ac_nos.length > 1
      ? `Selected Constituencies (${filters.ac_nos.length}): AC ${filters.ac_nos.join(", ")}`
      : filters.ac_no !== undefined
        ? `AC ${filters.ac_no}${filters.ac_name ? ` (${filters.ac_name})` : ""}`
        : filters.district
          ? `District: ${filters.district}`
          : filters.pc_name
            ? `Lok Sabha: ${filters.pc_name}`
            : "All 40 Prayaganchal Constituencies (Voters & Form 20)";

  const askArjun = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || busy) return;
    setInput("");
    setErrMsg("");
    setTurns((prev) => [...prev, { role: "user", text: q }]);
    setBusy(true);
    setStatusMsg("Arjun is reviewing your question...");

    try {
      const res = await streamArjunQuery(
        {
          query: q,
          thread_id: threadId,
          scope_context: scopeSummary,
          model_mode: modelMode,
        },
        (msg) => setStatusMsg(msg),
      );
      setThreadId(res.thread_id);
      setTurns((prev) => [...prev, { role: "assistant", text: res.answer, result: res }]);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Unable to reach Arjun right now.");
    } finally {
      setBusy(false);
      setStatusMsg("");
    }
  };

  const downloadCsv = (filename: string, csvText: string) => {
    const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "arjun_export.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-4 sm:space-y-5">
      <Card
        title="Arjun — Autonomous Electoral & Web Intelligence"
        subtitle={`Active scope: ${scopeSummary}`}
        rightSlot={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-xl border border-[#E2D3B8] bg-[#FAF4E8] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setModelMode("fast")}
                className={`min-h-[32px] rounded-lg px-3 py-1 font-semibold ${modelMode === "fast" ? "bg-[#821912] text-white" : "text-[#5C4E45]"}`}
              >
                Fast
              </button>
              <button
                type="button"
                onClick={() => setModelMode("deep")}
                className={`min-h-[32px] rounded-lg px-3 py-1 font-semibold ${modelMode === "deep" ? "bg-[#821912] text-white" : "text-[#5C4E45]"}`}
              >
                Deep Analysis
              </button>
            </div>
            {turns.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setTurns([]);
                  setThreadId(undefined);
                }}
                className="min-h-[34px] rounded-xl border border-[#E2D3B8] px-3 py-1 text-xs font-semibold text-[#5C4E45] hover:bg-[#FAF4E8]"
              >
                New Chat
              </button>
            )}
          </div>
        }
      >
        {turns.length === 0 ? (
          <div className="py-2 sm:py-4">
            <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#821912]">
              <Sparkles className="h-3.5 w-3.5 text-[#D97706]" />
              Try an example question
            </div>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {STARTER_PROMPTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => askArjun(p)}
                  className="min-h-[48px] rounded-xl border border-[#E8DBC2] bg-[#FAF4E8]/70 p-3.5 text-left text-[13px] leading-snug text-[#2D201B] transition hover:border-[#821912] hover:bg-[#FDF2DF]"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-4 sm:space-y-5">
            {turns.map((turn, idx) => (
              <div key={idx} className={turn.role === "user" ? "flex justify-end" : ""}>
                {turn.role === "user" ? (
                  <div className="max-w-[90%] rounded-2xl bg-[#1F1815] px-4 py-2.5 text-sm text-white sm:max-w-2xl">{turn.text}</div>
                ) : (
                  <div className="space-y-4 rounded-2xl border border-[#E8DBC2] bg-[#FFFDF8] p-3.5 sm:p-5">
                    <div className="whitespace-pre-wrap text-[14px] leading-relaxed text-[#1F1815]">{turn.text}</div>

                    {turn.result?.charts && turn.result.charts.length > 0 && (
                      <div className="grid grid-cols-1 gap-4">
                        {turn.result.charts.map((c, ci) => (
                          <div key={ci} className="rounded-xl border border-[#E8DBC2] bg-white p-3 sm:p-4">
                            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#6E5C4F]">{c.title}</div>
                            <EChartBox option={buildAgentChartOption(c)} height={310} mobileHeight={260} />
                          </div>
                        ))}
                      </div>
                    )}

                    {turn.result?.tables && turn.result.tables.length > 0 && (
                      <div className="space-y-3">
                        {turn.result.tables.map((tb, ti) => (
                          <div key={ti} className="rounded-xl border border-[#E8DBC2] bg-white p-3">
                            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-[#6E5C4F]">{tb.title}</div>
                            <SimpleTable
                              maxHeight={300}
                              rows={tb.rows}
                              columns={tb.columns.map((col) => ({ key: col, label: col.replace(/_/g, " ") }))}
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    {((turn.result?.exports && turn.result.exports.length > 0) || turn.result?.filters) && (
                      <div className="flex flex-wrap gap-2">
                        {turn.result?.exports?.map((ex, ei) => (
                          <button
                            key={ei}
                            type="button"
                            onClick={() => downloadCsv(ex.filename, ex.csv_text)}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#E2D3B8] bg-white px-3 py-1.5 text-xs font-semibold text-[#2D201B] hover:bg-[#FAF4E8]"
                          >
                            <Download className="h-3.5 w-3.5" /> {ex.label} ({ex.row_count} rows)
                          </button>
                        ))}
                        {turn.result?.filters && (
                          <button
                            type="button"
                            onClick={() => {
                              onApplyAgentFilters(turn.result!.filters!);
                              onNavigate(turn.result!.filters!.target_view || "overview");
                            }}
                            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#821912] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#6A130D]"
                          >
                            Open in Dashboard <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}

                    {turn.result?.sources && turn.result.sources.length > 0 && (
                      <div className="border-t border-[#EFE5D1] pt-3">
                        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6E5C4F]">Sources Consulted</div>
                        <div className="flex flex-wrap gap-2">
                          {turn.result.sources.map((s, si) => (
                            <a
                              key={si}
                              href={s.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-full border border-[#E2D3B8] bg-white px-2.5 py-1 text-xs text-[#821912] hover:bg-[#FDF2DF]"
                            >
                              {s.title || s.url} <ExternalLink className="h-3 w-3" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {busy && (
          <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-[#ECCD92] bg-[#FDF6E7] px-4 py-3 text-sm text-[#821912]">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>{statusMsg || "Arjun is analyzing..."}</span>
          </div>
        )}

        {errMsg && <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{errMsg}</div>}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            askArjun(input);
          }}
          className="mt-4 flex flex-col gap-2 sm:mt-5 sm:flex-row sm:gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask Arjun about booths, castes, Form 20 swings, or news..."
            className="min-h-[44px] flex-1 rounded-xl border border-[#D8C7A8] px-3.5 py-2.5 text-base focus:border-[#821912] focus:outline-none sm:text-sm"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#821912] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#6A130D] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Ask Arjun <Send className="h-4 w-4" />
          </button>
        </form>
      </Card>
    </div>
  );
}
