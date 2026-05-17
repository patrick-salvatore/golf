import {
  Component,
  For,
  Show,
  createSignal,
  createMemo,
  onMount,
} from "solid-js";
import { Play, Clock, Trash2, ChevronDown, ChevronRight } from "lucide-solid";

// ── Types ─────────────────────────────────────────────────────────────────────

type QueryResult = {
  columns: string[];
  rows: Record<string, unknown>[];
  rows_affected: number;
  execution_time_ms: number;
};

type QueryError = { error: string };

type HistoryEntry = {
  id: string;
  sql: string;
  executedAt: string;
  durationMs: number;
  rowCount: number;
  isError: boolean;
};

// ── Constants ─────────────────────────────────────────────────────────────────

const HISTORY_KEY = "sqlite_viewer_query_history";
const MAX_HISTORY = 50;
const PLACEHOLDER = `-- Write SQL here, then press Ctrl+Enter (or ⌘+Enter) to run
-- Examples:
--   SELECT * FROM rounds LIMIT 10;
--   SELECT h.id, h.club_ids FROM holes h WHERE h.round_id = 1;
--   UPDATE holes SET club_ids = '[1,2]' WHERE id = 42;`;

// ── Helpers ───────────────────────────────────────────────────────────────────

function loadHistory(): HistoryEntry[] {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]");
  } catch {
    return [];
  }
}

function saveHistory(entries: HistoryEntry[]) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, MAX_HISTORY)));
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString();
  } catch {
    return iso;
  }
}

function cellDisplay(val: unknown): string {
  if (val === null || val === undefined) return "NULL";
  if (typeof val === "boolean") return val ? "true" : "false";
  return String(val);
}

function isNull(val: unknown): boolean {
  return val === null || val === undefined;
}

// ── Component ─────────────────────────────────────────────────────────────────

const QueryEditor: Component = () => {
  const [sql, setSql] = createSignal("");
  const [result, setResult] = createSignal<QueryResult | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [running, setRunning] = createSignal(false);
  const [history, setHistory] = createSignal<HistoryEntry[]>(loadHistory());
  const [historyOpen, setHistoryOpen] = createSignal(true);

  let textareaRef: HTMLTextAreaElement | undefined;

  onMount(() => textareaRef?.focus());

  const isWriteStatement = createMemo(() => {
    const upper = sql().trimStart().toUpperCase();
    return (
      upper.startsWith("INSERT") ||
      upper.startsWith("UPDATE") ||
      upper.startsWith("DELETE") ||
      upper.startsWith("CREATE") ||
      upper.startsWith("DROP") ||
      upper.startsWith("ALTER")
    );
  });

  // ── Run query ──────────────────────────────────────────────────────────────

  const runQuery = async () => {
    const q = sql().trim();
    if (!q) return;

    setRunning(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch("/api/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sql: q }),
      });

      const data: QueryResult | QueryError = await res.json();

      if ("error" in data) {
        setError(data.error);
        appendHistory(q, 0, 0, true);
      } else {
        setResult(data);
        appendHistory(q, data.execution_time_ms, data.rows.length, false);
      }
    } catch (e: any) {
      setError(e?.message ?? "Network error");
      appendHistory(q, 0, 0, true);
    } finally {
      setRunning(false);
    }
  };

  const appendHistory = (
    q: string,
    durationMs: number,
    rowCount: number,
    isError: boolean,
  ) => {
    const entry: HistoryEntry = {
      id: crypto.randomUUID(),
      sql: q,
      executedAt: new Date().toISOString(),
      durationMs,
      rowCount,
      isError,
    };
    const next = [entry, ...history()].slice(0, MAX_HISTORY);
    setHistory(next);
    saveHistory(next);
  };

  const clearHistory = () => {
    setHistory([]);
    saveHistory([]);
  };

  // ── Keyboard shortcut ──────────────────────────────────────────────────────

  const handleKeyDown = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      runQuery();
    }
  };

  // ── Result summary ─────────────────────────────────────────────────────────

  const resultSummary = createMemo(() => {
    const r = result();
    if (!r) return null;
    if (r.columns.length === 0) {
      return `${r.rows_affected} row${r.rows_affected !== 1 ? "s" : ""} affected · ${r.execution_time_ms}ms`;
    }
    return `${r.rows.length} row${r.rows.length !== 1 ? "s" : ""} · ${r.execution_time_ms}ms`;
  });

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div class="flex gap-4 h-full min-h-0">

      {/* ── Left: editor + results ── */}
      <div class="flex-1 flex flex-col gap-4 min-w-0">

        {/* Editor card */}
        <div class="bg-white rounded-lg shadow border border-gray-200 flex flex-col">
          <div class="flex items-center justify-between px-4 py-2 border-b border-gray-100">
            <span class="text-sm font-semibold text-gray-700">SQL Query</span>
            <div class="flex items-center gap-2">
              <span class="text-xs text-gray-400 hidden sm:block">
                {navigator.platform.includes("Mac") ? "⌘" : "Ctrl"}+Enter to run
              </span>
              <button
                onClick={runQuery}
                disabled={running() || !sql().trim()}
                class="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white rounded text-sm font-medium hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <Play class="w-3.5 h-3.5" />
                {running() ? "Running…" : "Run"}
              </button>
            </div>
          </div>
          <textarea
            ref={textareaRef}
            value={sql()}
            onInput={(e) => setSql(e.currentTarget.value)}
            onKeyDown={handleKeyDown}
            placeholder={PLACEHOLDER}
            spellcheck={false}
            rows={10}
            class="w-full p-4 font-mono text-sm text-gray-800 placeholder-gray-300 resize-y focus:outline-none rounded-b-lg bg-gray-50"
          />
        </div>

        {/* Error banner */}
        <Show when={error()}>
          <div class="bg-red-50 border border-red-200 rounded-lg p-4">
            <p class="text-xs font-bold text-red-500 uppercase tracking-wide mb-1">
              Error
            </p>
            <pre class="text-sm text-red-700 whitespace-pre-wrap font-mono">
              {error()}
            </pre>
          </div>
        </Show>

        {/* Results */}
        <Show when={result()}>
          {(r) => (
            <div class="bg-white rounded-lg shadow border border-gray-200 flex flex-col min-h-0">
              {/* Result header */}
              <div class="flex items-center justify-between px-4 py-2 border-b border-gray-100">
                <div class="flex items-center gap-2">
                  <span class="text-sm font-semibold text-gray-700">Results</span>
                  <span class="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full font-mono">
                    {resultSummary()}
                  </span>
                  <Show when={isWriteStatement()}>
                    <span class="text-xs text-amber-600 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                      write
                    </span>
                  </Show>
                </div>
              </div>

              {/* No rows from a write */}
              <Show when={r().columns.length === 0}>
                <div class="px-4 py-6 text-sm text-gray-500 text-center">
                  Query executed successfully —{" "}
                  <strong>{r().rows_affected}</strong>{" "}
                  row{r().rows_affected !== 1 ? "s" : ""} affected.
                </div>
              </Show>

              {/* Result table */}
              <Show when={r().columns.length > 0}>
                <div class="overflow-auto max-h-[50vh]">
                  <table class="w-full border-collapse text-sm">
                    <thead class="bg-gray-50 sticky top-0 z-10">
                      <tr>
                        {/* Row number gutter */}
                        <th class="px-3 py-2 text-right text-xs font-normal text-gray-400 border-b border-gray-200 select-none w-10">
                          #
                        </th>
                        <For each={r().columns}>
                          {(col) => (
                            <th class="px-3 py-2 text-left text-xs font-semibold text-gray-600 border-b border-gray-200 whitespace-nowrap">
                              {col}
                            </th>
                          )}
                        </For>
                      </tr>
                    </thead>
                    <tbody class="divide-y divide-gray-100">
                      <For each={r().rows}>
                        {(row, i) => (
                          <tr class="hover:bg-blue-50 transition-colors">
                            <td class="px-3 py-1.5 text-right text-xs text-gray-300 select-none font-mono">
                              {i() + 1}
                            </td>
                            <For each={r().columns}>
                              {(col) => (
                                <td
                                  class="px-3 py-1.5 font-mono text-xs max-w-xs truncate"
                                  classList={{
                                    "text-gray-300 italic": isNull(row[col]),
                                    "text-gray-800": !isNull(row[col]),
                                  }}
                                  title={cellDisplay(row[col])}
                                >
                                  {cellDisplay(row[col])}
                                </td>
                              )}
                            </For>
                          </tr>
                        )}
                      </For>
                    </tbody>
                  </table>
                </div>
              </Show>
            </div>
          )}
        </Show>
      </div>

      {/* ── Right: query history ── */}
      <div class="w-72 flex-shrink-0 bg-white rounded-lg shadow border border-gray-200 flex flex-col self-start max-h-[calc(100vh-2rem)] overflow-hidden">
        <button
          onClick={() => setHistoryOpen((o) => !o)}
          class="flex items-center justify-between px-4 py-2.5 border-b border-gray-100 hover:bg-gray-50 transition-colors w-full text-left"
        >
          <div class="flex items-center gap-2">
            <Clock class="w-4 h-4 text-gray-500" />
            <span class="text-sm font-semibold text-gray-700">History</span>
            <Show when={history().length > 0}>
              <span class="text-xs bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded-full font-mono">
                {history().length}
              </span>
            </Show>
          </div>
          <div class="flex items-center gap-1">
            <Show when={history().length > 0}>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (confirm("Clear all query history?")) clearHistory();
                }}
                class="p-1 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded transition-colors"
                title="Clear history"
              >
                <Trash2 class="w-3.5 h-3.5" />
              </button>
            </Show>
            {historyOpen() ? (
              <ChevronDown class="w-4 h-4 text-gray-400" />
            ) : (
              <ChevronRight class="w-4 h-4 text-gray-400" />
            )}
          </div>
        </button>

        <Show when={historyOpen()}>
          <div class="flex-1 overflow-y-auto divide-y divide-gray-50">
            <Show
              when={history().length > 0}
              fallback={
                <div class="px-4 py-6 text-xs text-gray-400 text-center">
                  No queries yet
                </div>
              }
            >
              <For each={history()}>
                {(entry) => (
                  <button
                    onClick={() => {
                      setSql(entry.sql);
                      setResult(null);
                      setError(null);
                      textareaRef?.focus();
                    }}
                    class="w-full text-left px-3 py-2.5 hover:bg-gray-50 transition-colors group"
                  >
                    <div class="flex items-start justify-between gap-2 mb-1">
                      <span class="text-xs text-gray-400">
                        {formatTime(entry.executedAt)}
                      </span>
                      <div class="flex items-center gap-1 flex-shrink-0">
                        <Show when={entry.isError}>
                          <span class="text-xs text-red-400">err</span>
                        </Show>
                        <Show when={!entry.isError}>
                          <span class="text-xs text-gray-400 font-mono">
                            {entry.rowCount}r
                          </span>
                          <span class="text-xs text-gray-300 font-mono">
                            {entry.durationMs}ms
                          </span>
                        </Show>
                      </div>
                    </div>
                    <pre
                      class="text-xs font-mono text-gray-700 whitespace-pre-wrap break-all line-clamp-3 group-hover:text-blue-700 transition-colors"
                      classList={{ "text-red-400": entry.isError }}
                    >
                      {entry.sql}
                    </pre>
                  </button>
                )}
              </For>
            </Show>
          </div>
        </Show>
      </div>
    </div>
  );
};

export default QueryEditor;
