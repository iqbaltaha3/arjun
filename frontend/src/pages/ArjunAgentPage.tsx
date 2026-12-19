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
    <div className="mx-auto max-w-5xl space-y-5">
      <Card
        title="Arjun — Autonomous Electoral & Web Intelligence"
        subtitle={`Active scope: ${scopeSummary}`}
        rightSlot={
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-slate-200 p-0.5 text-xs">
              <button
                onClick={() => setModelMode("fast")}
                className={`rounded-md px-2.5 py-1 font-medium ${modelMode === "fast" ? "bg-blue-600 text-white" : "text-slate-600"}`}
              >
                Fast
              </button>
              <button
                onClick={() => setModelMode("deep")}
                className={`rounded-md px-2.5 py-1 font-medium ${modelMode === "deep" ? "bg-blue-600 text-white" : "text-slate-600"}`}
              >
                Deep Analysis
              </button>
            </div>
            {turns.length > 0 && (
              <button
                onClick={() => {
                  setTurns([]);
                  setThreadId(undefined);
                }}
                className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                New Chat
              </button>
            )}
          </div>
        }
      >
        {turns.length === 0 ? (
          <div className="py-4">
            <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <Sparkles className="h-3.5 w-3.5 text-blue-600" />
              Try an example question
            </div>
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {STARTER_PROMPTS.map((p) => (
                <button
                  key={p}
                  onClick={() => askArjun(p)}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-left text-[13px] leading-snug text-slate-700 transition hover:border-blue-300 hover:bg-blue-50/50"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {turns.map((turn, idx) => (
              <div key={idx} className={turn.role === "user" ? "flex justify-end" : ""}>
                {turn.role === "user" ? (
                  <div className="max-w-2xl rounded-2xl bg-slate-900 px-4 py-2.5 text-sm text-white">{turn.text}</div>
                ) : (
                  <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/40 p-4 sm:p-5">
                    <div className="whitespace-pre-wrap text-[14px] leading-relaxed text-slate-800">{turn.text}</div>

                    {turn.result?.charts && turn.result.charts.length > 0 && (
                      <div className="grid grid-cols-1 gap-4">
                        {turn.result.charts.map((c, ci) => (
                          <div key={ci} className="rounded-xl border border-slate-200 bg-white p-4">
                            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">{c.title}</div>
                            <EChartBox option={buildAgentChartOption(c)} height={310} />
                          </div>
                        ))}
                      </div>
                    )}

                    {turn.result?.tables && turn.result.tables.length > 0 && (
                      <div className="space-y-3">
                        {turn.result.tables.map((tb, ti) => (
                          <div key={ti} className="rounded-xl border border-slate-200 bg-white p-3">
                            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">{tb.title}</div>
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
                            onClick={() => downloadCsv(ex.filename, ex.csv_text)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Download className="h-3.5 w-3.5" /> {ex.label} ({ex.row_count} rows)
                          </button>
                        ))}
                        {turn.result?.filters && (
                          <button
                            onClick={() => {
                              onApplyAgentFilters(turn.result!.filters!);
                              onNavigate(turn.result!.filters!.target_view || "overview");
                            }}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                          >
                            Open in Dashboard <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}

                    {turn.result?.sources && turn.result.sources.length > 0 && (
                      <div className="border-t border-slate-200 pt-3">
                        <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Sources Consulted</div>
                        <div className="flex flex-wrap gap-2">
                          {turn.result.sources.map((s, si) => (
                            <a
                              key={si}
                              href={s.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs text-blue-700 hover:bg-blue-50"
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
          <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-sm text-blue-800">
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
          className="mt-5 flex gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask Arjun about booths, castes, Form 20 swings, households, or live political context..."
            className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm focus:border-blue-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Ask Arjun <Send className="h-4 w-4" />
          </button>
        </form>
      </Card>
    </div>
  );
}
