import { createResource, createMemo, For, Show } from 'solid-js';
import { A, useSearchParams } from '@solidjs/router';
import { compareRounds, type SingleRoundStats } from '~/api/stats';

// ── Stat row definition ───────────────────────────────────────────────────

type CompareRow = {
  section: string;
  label: string;
  getValue: (s: SingleRoundStats) => number | null;
  format: (v: number) => string;
  /** true = bigger is better (e.g. GIR%); false = smaller is better (e.g. score) */
  higherIsBetter: boolean;
};

const COMPARE_ROWS: CompareRow[] = [
  // Scoring
  {
    section: 'Scoring',
    label: 'Score',
    getValue: (s) => s.score,
    format: (v) => String(v),
    higherIsBetter: false,
  },
  {
    section: 'Scoring',
    label: 'To Par',
    getValue: (s) => s.score_to_par,
    format: (v) => fmtToPar(v),
    higherIsBetter: false,
  },
  {
    section: 'Scoring',
    label: 'Par 3 Avg',
    getValue: (s) => s.avg_par3,
    format: (v) => v.toFixed(2),
    higherIsBetter: false,
  },
  {
    section: 'Scoring',
    label: 'Par 4 Avg',
    getValue: (s) => s.avg_par4,
    format: (v) => v.toFixed(2),
    higherIsBetter: false,
  },
  {
    section: 'Scoring',
    label: 'Par 5 Avg',
    getValue: (s) => s.avg_par5,
    format: (v) => v.toFixed(2),
    higherIsBetter: false,
  },
  // Strokes Gained
  {
    section: 'Strokes Gained',
    label: 'SG: Putting',
    getValue: (s) => s.sg_putting,
    format: (v) => (v >= 0 ? '+' : '') + v.toFixed(2),
    higherIsBetter: true,
  },
  // Off the Tee
  {
    section: 'Off the Tee',
    label: 'Fairway %',
    getValue: (s) => (s.fairway_total > 0 ? s.fairway_pct : null),
    format: (v) => v.toFixed(1) + '%',
    higherIsBetter: true,
  },
  {
    section: 'Off the Tee',
    label: 'Miss Left',
    getValue: (s) =>
      s.fairway_total > 0
        ? (s.fairway_miss_left / s.fairway_total) * 100
        : null,
    format: (v) => v.toFixed(1) + '%',
    higherIsBetter: false,
  },
  {
    section: 'Off the Tee',
    label: 'Miss Right',
    getValue: (s) =>
      s.fairway_total > 0
        ? (s.fairway_miss_right / s.fairway_total) * 100
        : null,
    format: (v) => v.toFixed(1) + '%',
    higherIsBetter: false,
  },
  // Approach
  {
    section: 'Approach',
    label: 'GIR %',
    getValue: (s) => s.gir_pct,
    format: (v) => v.toFixed(1) + '%',
    higherIsBetter: true,
  },
  {
    section: 'Approach',
    label: 'Scrambling %',
    getValue: (s) => s.scrambling_pct,
    format: (v) => v.toFixed(1) + '%',
    higherIsBetter: true,
  },
  // Putting
  {
    section: 'Putting',
    label: 'Total Putts',
    getValue: (s) => s.total_putts,
    format: (v) => String(v),
    higherIsBetter: false,
  },
  {
    section: 'Putting',
    label: 'Avg / Hole',
    getValue: (s) => s.avg_putts,
    format: (v) => v.toFixed(2),
    higherIsBetter: false,
  },
  {
    section: 'Putting',
    label: '1-Putt %',
    getValue: (s) => s.one_putt_pct,
    format: (v) => v.toFixed(1) + '%',
    higherIsBetter: true,
  },
  {
    section: 'Putting',
    label: '3-Putt %',
    getValue: (s) => s.three_putt_pct,
    format: (v) => v.toFixed(1) + '%',
    higherIsBetter: false,
  },
  {
    section: 'Putting',
    label: 'SG: Putting',
    getValue: (s) => s.sg_putting,
    format: (v) => (v >= 0 ? '+' : '') + v.toFixed(2),
    higherIsBetter: true,
  },
  // Around the Green
  {
    section: 'Around the Green',
    label: 'Up & Down %',
    getValue: (s) => s.up_and_down_pct,
    format: (v) => v.toFixed(1) + '%',
    higherIsBetter: true,
  },
  {
    section: 'Around the Green',
    label: 'Sand Save %',
    getValue: (s) => s.sand_save_pct,
    format: (v) => v.toFixed(1) + '%',
    higherIsBetter: true,
  },
  {
    section: 'Around the Green',
    label: 'Penalties',
    getValue: (s) => s.penalty_drops_total,
    format: (v) => String(v),
    higherIsBetter: false,
  },
];

// ── Helpers ───────────────────────────────────────────────────────────────

function fmtToPar(n: number) {
  if (n === 0) return 'E';
  return n > 0 ? `+${n}` : `${n}`;
}

function toParColor(n: number) {
  if (n <= 0) return 'text-emerald-400';
  if (n <= 5) return 'text-amber-400';
  return 'text-red-400';
}

/** For a row, compute which index is best/worst among non-null values */
function winnerLoser(values: (number | null)[], higherIsBetter: boolean) {
  const valid = values
    .map((v, i) => (v !== null ? { v, i } : null))
    .filter(Boolean) as { v: number; i: number }[];
  if (valid.length < 2) {
    return { best: -1, worst: -1 };
  }
  const sorted = [...valid].sort((a, b) =>
    higherIsBetter ? b.v - a.v : a.v - b.v,
  );
  return { best: sorted[0].i, worst: sorted[sorted.length - 1].i };
}

// ── Round header card ─────────────────────────────────────────────────────

function RoundHeader(props: { round: SingleRoundStats; index: number }) {
  const COLORS = [
    'text-blue-400',
    'text-purple-400',
    'text-amber-400',
    'text-pink-400',
  ];
  const color = COLORS[props.index] ?? 'text-slate-400';
  return (
    <div class="text-center min-w-0">
      <div
        class={`text-[10px] font-bold uppercase tracking-wider mb-0.5 ${color}`}
      >
        Round {props.index + 1}
      </div>
      <div class="text-white font-black text-lg leading-none">
        {props.round.score}
      </div>
      <div class={`text-xs font-bold ${toParColor(props.round.score_to_par)}`}>
        {fmtToPar(props.round.score_to_par)}
      </div>
      <div class="text-[10px] text-slate-500 mt-0.5 truncate">
        {props.round.course_name}
      </div>
      <div class="text-[10px] text-slate-600">{props.round.date}</div>
    </div>
  );
}

// ── Section header row ────────────────────────────────────────────────────

function SectionRow(props: { label: string; cols: number }) {
  return (
    <tr class="bg-slate-800/80">
      <td
        colspan={props.cols + 1}
        class="py-2 px-3 text-[10px] font-black text-slate-400 uppercase tracking-widest"
      >
        {props.label}
      </td>
    </tr>
  );
}

// ── Stat value cell ───────────────────────────────────────────────────────

function ValueCell(props: {
  value: number | null;
  format: (v: number) => string;
  isBest: boolean;
  isWorst: boolean;
  showIndicator: boolean;
}) {
  const display = () =>
    props.value !== null ? props.format(props.value) : '—';
  const color = () => {
    if (props.value === null) return 'text-slate-600';
    if (props.isBest) return 'text-emerald-400 font-bold';
    if (props.isWorst) return 'text-red-400';
    return 'text-slate-200';
  };

  return (
    <td class="py-2.5 text-right pr-3">
      <span class={`text-sm font-mono ${color()}`}>{display()}</span>
      <Show when={props.showIndicator && props.value !== null}>
        <span
          class={`ml-0.5 text-[10px] ${props.isBest ? 'text-emerald-400' : props.isWorst ? 'text-red-400' : 'text-transparent'}`}
        >
          {props.isBest ? '↑' : props.isWorst ? '↓' : '·'}
        </span>
      </Show>
    </td>
  );
}

// ── Main page ─────────────────────────────────────────────────────────────

export default function Compare() {
  const [searchParams] = useSearchParams<{ ids?: string }>();

  const ids = createMemo(() =>
    (searchParams.ids ?? '')
      .split(',')
      .map(Number)
      .filter((n) => n > 0),
  );

  const [rounds] = createResource(ids, async (idList) => {
    if (idList.length < 2) return [];
    try {
      return await compareRounds(idList);
    } catch (e) {
      console.error('[Compare] Failed to load comparison', e);
      return [];
    }
  });

  // Group rows by section, preserving order
  const sections = createMemo(() => {
    const seen = new Set<string>();
    const order: string[] = [];
    for (const row of COMPARE_ROWS) {
      if (!seen.has(row.section)) {
        seen.add(row.section);
        order.push(row.section);
      }
    }
    return order.map((section) => ({
      section,
      rows: COMPARE_ROWS.filter((r) => r.section === section),
    }));
  });

  return (
    <div class="max-w-lg mx-auto pt-8 pb-14">
      {/* Header */}
      <div class="flex items-center px-4 mb-6">
        <A
          href="/stats"
          class="group w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center border border-white/5 mr-4 hover:bg-slate-700 transition-colors text-slate-400 hover:text-white"
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            class="h-5 w-5"
            viewBox="0 0 20 20"
            fill="currentColor"
          >
            <path
              fill-rule="evenodd"
              d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z"
              clip-rule="evenodd"
            />
          </svg>
        </A>
        <h1 class="text-2xl font-black text-white">Compare</h1>
      </div>

      {/* Loading */}
      <Show when={rounds.loading}>
        <div class="px-4 space-y-3 animate-pulse">
          {[1, 2, 3, 4].map(() => (
            <div class="h-10 bg-slate-800 rounded-xl" />
          ))}
        </div>
      </Show>

      {/* Empty / error */}
      <Show when={!rounds.loading && (!rounds() || rounds()!.length < 2)}>
        <div class="text-center py-20 mx-4 bg-slate-800/50 rounded-2xl border border-dashed border-slate-700">
          <div class="text-4xl mb-3">📊</div>
          <p class="text-white font-bold mb-1">No rounds to compare</p>
          <p class="text-slate-400 text-sm mb-6">
            Select 2–4 rounds from the Analytics page
          </p>
          <A
            href="/stats"
            class="inline-block bg-emerald-500 hover:bg-emerald-400 text-white font-bold px-6 py-2.5 rounded-xl transition-all"
          >
            Back to Stats
          </A>
        </div>
      </Show>

      {/* Content */}
      <Show when={!rounds.loading && rounds() && rounds()!.length >= 2}>
        {(_) => {
          const data = () => rounds()!;
          const colCount = () => data().length;

          return (
            <>
              {/* Round header cards */}
              <div
                class={`grid gap-2 px-4 mb-4`}
                style={{
                  'grid-template-columns': `repeat(${colCount()}, minmax(0, 1fr))`,
                }}
              >
                <For each={data()}>
                  {(r, i) => <RoundHeader round={r} index={i()} />}
                </For>
              </div>

              {/* Stat table */}
              <div class="overflow-x-auto">
                <table
                  class="w-full"
                  style={{ 'min-width': `${200 + colCount() * 80}px` }}
                >
                  <thead>
                    <tr class="border-b border-white/10">
                      <th class="pb-2 pl-3 text-left text-[10px] font-bold text-slate-500 uppercase tracking-wider w-32">
                        Stat
                      </th>
                      <For each={data()}>
                        {(_r, i) => {
                          const COLORS = [
                            'text-blue-400',
                            'text-purple-400',
                            'text-amber-400',
                            'text-pink-400',
                          ];
                          return (
                            <th
                              class={`pb-2 pr-3 text-right text-[10px] font-bold uppercase tracking-wider ${COLORS[i()] ?? 'text-slate-400'}`}
                            >
                              R{i() + 1}
                            </th>
                          );
                        }}
                      </For>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={sections()}>
                      {({ section, rows }) => (
                        <>
                          <SectionRow label={section} cols={colCount()} />
                          <For each={rows}>
                            {(row) => {
                              const values = () =>
                                data().map((r) => row.getValue(r));
                              const { best, worst } = winnerLoser(
                                values(),
                                row.higherIsBetter,
                              );
                              const showIndicators = () =>
                                values().filter((v) => v !== null).length >= 2;
                              return (
                                <tr class="border-b border-white/5 hover:bg-white/[0.02] transition-colors">
                                  <td class="py-2.5 pl-3 text-[11px] text-slate-400 font-medium">
                                    {row.label}
                                  </td>
                                  <For each={values()}>
                                    {(v, i) => (
                                      <ValueCell
                                        value={v}
                                        format={row.format}
                                        isBest={i() === best}
                                        isWorst={i() === worst}
                                        showIndicator={showIndicators()}
                                      />
                                    )}
                                  </For>
                                </tr>
                              );
                            }}
                          </For>
                        </>
                      )}
                    </For>
                  </tbody>
                </table>
              </div>

              {/* Legend */}
              <div class="flex items-center gap-4 px-4 mt-4">
                <div class="flex items-center gap-1 text-[11px] text-slate-500">
                  <span class="text-emerald-400 font-bold">↑</span> Best
                </div>
                <div class="flex items-center gap-1 text-[11px] text-slate-500">
                  <span class="text-red-400">↓</span> Worst
                </div>
                <div class="text-[11px] text-slate-600 ml-auto">
                  Highlighted when ≥2 rounds have data
                </div>
              </div>
            </>
          );
        }}
      </Show>
    </div>
  );
}
