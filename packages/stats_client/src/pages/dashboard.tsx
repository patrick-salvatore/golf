import { createResource, createSignal, Show, For, createMemo } from 'solid-js';
import { A, useNavigate } from '@solidjs/router';
import * as statsApi from '~/api/stats';
import type { TimeRange } from '~/api/stats';

// ── Inline SVG chart primitives ───────────────────────────────────────────

/** Single horizontal bar showing a percentage fill */
function PctBar(props: { pct: number; color?: string; height?: number }) {
  const h = props.height ?? 8;
  const color = props.color ?? 'bg-emerald-500';
  return (
    <div class={`w-full bg-slate-700 rounded-full overflow-hidden`} style={{ height: `${h}px` }}>
      <div
        class={`h-full rounded-full transition-all duration-500 ${color}`}
        style={{ width: `${Math.min(100, Math.max(0, props.pct))}%` }}
      />
    </div>
  );
}

/** Three-segment bar: left miss / hit / right miss */
function FairwayBar(props: { leftPct: number; hitPct: number; rightPct: number }) {
  return (
    <div class="h-5 w-full bg-slate-700 rounded-full flex overflow-hidden">
      <div class="bg-red-500/80 h-full transition-all duration-500" style={{ width: `${props.leftPct}%` }} />
      <div class="bg-emerald-500 h-full transition-all duration-500" style={{ width: `${props.hitPct}%` }} />
      <div class="bg-amber-500/80 h-full transition-all duration-500" style={{ width: `${props.rightPct}%` }} />
    </div>
  );
}

/** SVG sparkline — renders a trend line for an array of values */
function Sparkline(props: { values: number[]; color?: string; height?: number }) {
  const height = props.height ?? 48;
  const width = 200;
  const color = props.color ?? '#10b981';

  const points = () => {
    const vals = props.values;
    if (vals.length < 2) return '';
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const range = max - min || 1;
    return vals
      .map((v, i) => {
        const x = (i / (vals.length - 1)) * width;
        const y = height - ((v - min) / range) * (height - 8) - 4;
        return `${x},${y}`;
      })
      .join(' ');
  };

  return (
    <svg
      width="100%"
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
    >
      <polyline
        points={points()}
        fill="none"
        stroke={color}
        stroke-width="2"
        stroke-linejoin="round"
        stroke-linecap="round"
      />
      {/* Dots at each data point */}
      <For each={props.values}>
        {(v, i) => {
          const vals = props.values;
          const min = Math.min(...vals);
          const max = Math.max(...vals);
          const range = max - min || 1;
          const x = (i() / (vals.length - 1)) * width;
          const y = height - ((v - min) / range) * (height - 8) - 4;
          return <circle cx={x} cy={y} r="3" fill={color} />;
        }}
      </For>
    </svg>
  );
}

/** Vertical bar chart for proximity distribution */
function ProximityBarChart(props: {
  buckets: Record<string, number>;
  labels: string[];
}) {
  const vals = () => props.labels.map((l) => props.buckets[l] ?? 0);
  const maxVal = () => Math.max(...vals(), 1);

  return (
    <div class="flex items-end gap-2 h-20">
      <For each={props.labels}>
        {(label) => {
          const v = () => props.buckets[label] ?? 0;
          const h = () => Math.round((v() / maxVal()) * 100);
          return (
            <div class="flex flex-col items-center flex-1 gap-1">
              <span class="text-[10px] text-slate-400 font-mono">{v()}</span>
              <div class="w-full bg-slate-700 rounded-sm overflow-hidden" style={{ height: '48px' }}>
                <div
                  class="w-full bg-teal-500 rounded-sm transition-all duration-500"
                  style={{ height: `${h()}%`, 'margin-top': `${100 - h()}%` }}
                />
              </div>
              <span class="text-[10px] text-slate-500 text-center leading-tight">{label}ft</span>
            </div>
          );
        }}
      </For>
    </div>
  );
}

// ── Stat card ─────────────────────────────────────────────────────────────

function StatCard(props: {
  title: string;
  value: string | number;
  sub?: string;
  trend?: 'good' | 'bad' | 'neutral';
}) {
  const trendColor = () =>
    props.trend === 'good' ? 'text-emerald-400' :
    props.trend === 'bad'  ? 'text-red-400' :
    'text-white';

  return (
    <div class="bg-slate-800 p-4 rounded-xl border border-white/5">
      <div class="text-[11px] text-slate-400 font-bold uppercase tracking-wider mb-1">{props.title}</div>
      <div class={`text-2xl font-black ${trendColor()}`}>{props.value}</div>
      <Show when={props.sub}>
        <div class="text-[11px] text-slate-500 mt-0.5">{props.sub}</div>
      </Show>
    </div>
  );
}

function SectionHeader(props: { children: string }) {
  return (
    <h2 class="text-base font-bold text-white tracking-tight mb-3">{props.children}</h2>
  );
}

function Card(props: { children: any; class?: string }) {
  return (
    <div class={`bg-slate-800 rounded-xl border border-white/5 p-5 ${props.class ?? ''}`}>
      {props.children}
    </div>
  );
}

// ── Time range picker ─────────────────────────────────────────────────────

const RANGES: { label: string; value: TimeRange }[] = [
  { label: 'Last 5', value: 'last5' },
  { label: 'Last 10', value: 'last10' },
  { label: 'Last 20', value: 'last20' },
  { label: 'All Time', value: 'all' },
];

function RangePicker(props: { value: TimeRange; onChange: (r: TimeRange) => void }) {
  return (
    <div class="flex bg-slate-800 rounded-xl p-1 gap-1 border border-white/5">
      <For each={RANGES}>
        {(r) => (
          <button
            onClick={() => props.onChange(r.value)}
            class={`flex-1 text-xs font-bold py-2 px-2 rounded-lg transition-all ${
              props.value === r.value
                ? 'bg-emerald-500 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {r.label}
          </button>
        )}
      </For>
    </div>
  );
}

// ── Score to par formatting ───────────────────────────────────────────────

function fmtToPar(n: number): string {
  if (n === 0) return 'E';
  return n > 0 ? `+${n}` : `${n}`;
}

function toParColor(n: number): string {
  if (n <= 0) return 'text-emerald-400';
  if (n <= 5) return 'text-amber-400';
  return 'text-red-400';
}

function sgColor(n: number | null): string {
  if (n === null) return 'text-slate-400';
  if (n >= 0) return 'text-emerald-400';
  if (n >= -1) return 'text-amber-400';
  return 'text-red-400';
}

// ── Main Dashboard ────────────────────────────────────────────────────────

export default function Dashboard() {
  const navigate = useNavigate();
  const [range, setRange] = createSignal<TimeRange>('last20');
  const [selectedIds, setSelectedIds] = createSignal<Set<number>>(new Set());

  const [stats] = createResource(
    range,
    async (r) => {
      try {
        return await statsApi.getStats({ range: r, perRound: true });
      } catch (e) {
        console.error('[Dashboard] Failed to load stats', e);
        return null;
      }
    },
  );

  const selectedCount = createMemo(() => selectedIds().size);

  const toggleRound = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else if (next.size < 4) {
        next.add(id);
      }
      return next;
    });
  };

  const handleCompare = () => {
    const ids = Array.from(selectedIds()).join(',');
    navigate(`/stats/compare?ids=${ids}`);
  };

  return (
    <div class="max-w-lg mx-auto p-4 pt-8 pb-10">
      {/* Header */}
      <div class="flex items-center mb-6">
        <A
          href="/"
          class="group flex items-center text-slate-400 hover:text-white transition-colors mr-4"
        >
          <div class="w-10 h-10 rounded-full bg-slate-800 flex items-center justify-center group-hover:bg-slate-700 transition-colors border border-white/5">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
              <path fill-rule="evenodd" d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z" clip-rule="evenodd" />
            </svg>
          </div>
        </A>
        <h1 class="text-2xl font-black text-white">Analytics</h1>
      </div>

      {/* Time range */}
      <div class="mb-6">
        <RangePicker value={range()} onChange={setRange} />
      </div>

      {/* Loading skeleton */}
      <Show when={stats.loading}>
        <div class="space-y-4 animate-pulse">
          {[1, 2, 3, 4].map(() => (
            <div class="h-32 bg-slate-800 rounded-xl border border-white/5" />
          ))}
        </div>
      </Show>

      <Show when={!stats.loading}>
        <Show
          when={stats() && stats()!.round_count > 0}
          fallback={
            <div class="text-center py-20 bg-slate-800/50 rounded-2xl border border-dashed border-slate-700">
              <div class="text-5xl mb-4">⛳</div>
              <p class="text-white font-bold mb-1">No completed rounds yet</p>
              <p class="text-slate-400 text-sm">Complete rounds to generate stats</p>
            </div>
          }
        >
          {(_) => {
            const s = () => stats()!;

            return (
              <div class="space-y-8">

                {/* ── Scoring ─────────────────────────────────────── */}
                <section>
                  <SectionHeader>Scoring</SectionHeader>
                  <div class="grid grid-cols-2 gap-3 mb-3">
                    <StatCard
                      title="Avg Score"
                      value={s().avg_score}
                      sub={`${s().round_count} rounds`}
                    />
                    <StatCard
                      title="Avg to Par"
                      value={fmtToPar(Math.round(s().avg_score_to_par))}
                      sub="per round"
                      trend={s().avg_score_to_par <= 0 ? 'good' : s().avg_score_to_par <= 10 ? 'neutral' : 'bad'}
                    />
                  </div>
                  <div class="grid grid-cols-3 gap-3">
                    <StatCard title="Par 3" value={s().avg_par3.toFixed(2)} sub="avg" />
                    <StatCard title="Par 4" value={s().avg_par4.toFixed(2)} sub="avg" />
                    <StatCard title="Par 5" value={s().avg_par5.toFixed(2)} sub="avg" />
                  </div>
                </section>

                {/* ── Strokes Gained: Putting ──────────────────────── */}
                <section>
                  <SectionHeader>Strokes Gained</SectionHeader>
                  <Card>
                    <div class="flex items-start justify-between mb-4">
                      <div>
                        <div class="text-[11px] text-slate-400 font-bold uppercase tracking-wider mb-1">SG: Putting (avg/round)</div>
                        <Show
                          when={s().sg_putting.avg_per_round !== null}
                          fallback={<div class="text-slate-500 text-sm">No proximity data recorded yet</div>}
                        >
                          <div class={`text-3xl font-black ${sgColor(s().sg_putting.avg_per_round)}`}>
                            {s().sg_putting.avg_per_round !== null
                              ? (s().sg_putting.avg_per_round! >= 0 ? '+' : '') + s().sg_putting.avg_per_round!.toFixed(2)
                              : '—'}
                          </div>
                          <div class="text-[11px] text-slate-500 mt-0.5">vs PGA Tour baseline</div>
                        </Show>
                      </div>
                      <Show when={s().rounds.filter(r => r.sg_putting !== null).length >= 3}>
                        <div class="w-32">
                          <Sparkline
                            values={s().rounds.filter(r => r.sg_putting !== null).map(r => r.sg_putting!).reverse()}
                            color={s().sg_putting.avg_per_round !== null && s().sg_putting.avg_per_round! >= 0 ? '#10b981' : '#f59e0b'}
                          />
                        </div>
                      </Show>
                    </div>
                    <div class="pt-3 border-t border-white/5">
                      <div class="text-[10px] text-slate-500 leading-relaxed">
                        SG:Putting measures putts gained/lost vs PGA Tour averages from each distance.
                        Negative values are normal for amateur golfers.
                        SG:Approach and SG:Off-the-Tee require distance data.
                      </div>
                    </div>
                  </Card>
                </section>

                {/* ── Fairways ─────────────────────────────────────── */}
                <section>
                  <SectionHeader>Off the Tee</SectionHeader>
                  <Card>
                    <div class="flex items-center justify-between mb-5">
                      <div>
                        <div class="text-3xl font-black text-white">{s().fairways.pct.toFixed(1)}%</div>
                        <div class="text-[11px] text-slate-400 font-bold uppercase tracking-wider">Fairways Hit</div>
                      </div>
                      <div class="text-right text-[11px] text-slate-400">
                        <div>{s().fairways.hit} of {s().fairways.total}</div>
                        <div class="text-slate-600">tracked holes</div>
                      </div>
                    </div>
                    <FairwayBar
                      leftPct={s().fairways.total > 0 ? (s().fairways.miss_left / s().fairways.total) * 100 : 0}
                      hitPct={s().fairways.total > 0 ? (s().fairways.hit / s().fairways.total) * 100 : 0}
                      rightPct={s().fairways.total > 0 ? (s().fairways.miss_right / s().fairways.total) * 100 : 0}
                    />
                    <div class="flex justify-between text-[11px] mt-2">
                      <span class="text-red-400 font-medium">
                        ← Left {s().fairways.total > 0 ? Math.round((s().fairways.miss_left / s().fairways.total) * 100) : 0}%
                      </span>
                      <span class="text-emerald-400 font-bold">
                        Hit {s().fairways.pct.toFixed(0)}%
                      </span>
                      <span class="text-amber-400 font-medium">
                        Right {s().fairways.total > 0 ? Math.round((s().fairways.miss_right / s().fairways.total) * 100) : 0}% →
                      </span>
                    </div>
                  </Card>
                </section>

                {/* ── GIR & Approach ───────────────────────────────── */}
                <section>
                  <SectionHeader>Approach</SectionHeader>
                  <div class="grid grid-cols-2 gap-3 mb-3">
                    <StatCard
                      title="GIR %"
                      value={`${s().gir.pct.toFixed(1)}%`}
                      sub={`${s().gir.hit} of ${s().gir.total}`}
                      trend={s().gir.pct >= 50 ? 'good' : s().gir.pct >= 33 ? 'neutral' : 'bad'}
                    />
                    <StatCard
                      title="Scrambling"
                      value={`${s().scrambling.pct.toFixed(1)}%`}
                      sub={`${s().scrambling.successes}/${s().scrambling.attempts}`}
                      trend={s().scrambling.pct >= 50 ? 'good' : 'neutral'}
                    />
                  </div>
                  <Card>
                    <div class="text-[11px] text-slate-400 font-bold uppercase tracking-wider mb-4">
                      Proximity to Hole (GIR hits)
                    </div>
                    <ProximityBarChart
                      buckets={s().approach.proximity}
                      labels={['0-10', '10-15', '15-30', '30-45', '45+']}
                    />
                  </Card>
                </section>

                {/* ── Putting ──────────────────────────────────────── */}
                <section>
                  <SectionHeader>Putting</SectionHeader>
                  <div class="grid grid-cols-2 gap-3 mb-3">
                    <StatCard
                      title="Avg Putts/Round"
                      value={s().putting.avg_putts_per_round.toFixed(1)}
                      sub="per completed round"
                    />
                    <StatCard
                      title="Avg Putts/Hole"
                      value={s().putting.avg_putts_per_hole.toFixed(2)}
                      trend={s().putting.avg_putts_per_hole <= 1.8 ? 'good' : s().putting.avg_putts_per_hole <= 2.0 ? 'neutral' : 'bad'}
                    />
                  </div>
                  <div class="grid grid-cols-2 gap-3 mb-3">
                    <StatCard
                      title="1-Putt %"
                      value={`${s().putting.one_putt_pct.toFixed(1)}%`}
                      sub={`${s().putting.one_putts} holes`}
                      trend={s().putting.one_putt_pct >= 35 ? 'good' : 'neutral'}
                    />
                    <StatCard
                      title="3-Putt %"
                      value={`${s().putting.three_putt_pct.toFixed(1)}%`}
                      sub={`${s().putting.three_putts} holes`}
                      trend={s().putting.three_putt_pct <= 5 ? 'good' : s().putting.three_putt_pct <= 10 ? 'neutral' : 'bad'}
                    />
                  </div>
                  <Card>
                    <div class="text-[11px] text-slate-400 font-bold uppercase tracking-wider mb-4">
                      Avg Putts by Proximity (GIR holes)
                    </div>
                    <div class="space-y-3">
                      <For each={['0-15', '15-30', '30-45', '45+']}>
                        {(bucket) => {
                          const data = () => s().putting.putts_by_prox[bucket];
                          const avg = () =>
                            data() && data().count > 0 ? data().putts / data().count : null;
                          const pct = () => (avg() !== null ? (avg()! / 3) * 100 : 0);

                          return (
                            <div class="flex items-center gap-3">
                              <div class="text-[11px] text-slate-400 w-14 shrink-0">{bucket} ft</div>
                              <div class="flex-1">
                                <PctBar pct={pct()} color="bg-teal-500" height={6} />
                              </div>
                              <div class="text-sm font-bold text-white w-10 text-right">
                                {avg() !== null ? avg()!.toFixed(2) : '—'}
                              </div>
                              <div class="text-[10px] text-slate-600 w-10">
                                {data() ? `(${data().count})` : ''}
                              </div>
                            </div>
                          );
                        }}
                      </For>
                    </div>
                  </Card>
                </section>

                {/* ── Around the Green ─────────────────────────────── */}
                <section>
                  <SectionHeader>Around the Green</SectionHeader>
                  <div class="grid grid-cols-3 gap-3">
                    <StatCard
                      title="Up & Down"
                      value={`${s().up_and_down.pct.toFixed(1)}%`}
                      sub={`${s().up_and_down.successes}/${s().up_and_down.attempts}`}
                      trend={s().up_and_down.pct >= 50 ? 'good' : 'neutral'}
                    />
                    <StatCard
                      title="Sand Save"
                      value={`${s().sand_save.pct.toFixed(1)}%`}
                      sub={`${s().sand_save.successes}/${s().sand_save.attempts}`}
                      trend={s().sand_save.pct >= 50 ? 'good' : 'neutral'}
                    />
                    <StatCard
                      title="Scrambling"
                      value={`${s().scrambling.pct.toFixed(1)}%`}
                      sub={`${s().scrambling.successes}/${s().scrambling.attempts}`}
                      trend={s().scrambling.pct >= 50 ? 'good' : 'neutral'}
                    />
                  </div>
                </section>

                {/* ── Score Trend ───────────────────────────────────── */}
                <Show when={s().rounds.length >= 3}>
                  <section>
                    <SectionHeader>Score Trend</SectionHeader>
                    <Card>
                      <div class="text-[11px] text-slate-400 font-bold uppercase tracking-wider mb-3">
                        Score to par (oldest → newest)
                      </div>
                      <Sparkline
                        values={[...s().rounds].reverse().map((r) => r.score_to_par)}
                        color="#10b981"
                        height={64}
                      />
                      <div class="flex justify-between text-[10px] text-slate-500 mt-1">
                        <span>{s().rounds[s().rounds.length - 1]?.date}</span>
                        <span>{s().rounds[0]?.date}</span>
                      </div>
                    </Card>
                  </section>
                </Show>

                {/* ── Club Performance ──────────────────────────────── */}
                <Show when={s().club_stats.length > 0}>
                  <section>
                    <SectionHeader>Club Performance</SectionHeader>
                    <Card>
                      <div class="grid grid-cols-12 text-[10px] font-bold text-slate-500 uppercase tracking-wider pb-2 border-b border-white/5 mb-1">
                        <div class="col-span-5">Club</div>
                        <div class="col-span-3 text-center">Uses</div>
                        <div class="col-span-4 text-right">FW %</div>
                      </div>
                      <For each={s().club_stats}>
                        {(club) => {
                          const pct = club.fairway_data?.pct ?? null;
                          const color =
                            pct === null ? 'text-slate-600'
                            : pct >= 60 ? 'text-emerald-400'
                            : pct >= 40 ? 'text-amber-400'
                            : 'text-red-400';
                          return (
                            <div class="grid grid-cols-12 items-center py-2.5 border-b border-white/5 last:border-0">
                              <div class="col-span-5 font-semibold text-white text-sm leading-tight">
                                {club.name}
                                <span class="text-[10px] text-slate-500 font-normal ml-1">{club.type}</span>
                              </div>
                              <div class="col-span-3 text-center text-slate-400 text-sm">{club.usage_count}</div>
                              <div class="col-span-4 text-right">
                                <span class={`font-bold font-mono text-sm ${color}`}>
                                  {pct !== null ? `${pct.toFixed(0)}%` : '—'}
                                </span>
                              </div>
                            </div>
                          );
                        }}
                      </For>
                    </Card>
                  </section>
                </Show>

                {/* ── Per-Round Table ───────────────────────────────── */}
                <Show when={s().rounds.length > 0}>
                  <section>
                    <div class="flex items-center justify-between mb-3">
                      <h2 class="text-base font-bold text-white tracking-tight">Round Breakdown</h2>
                      <span class="text-[10px] text-slate-500">
                        Tap rows to compare (max 4)
                      </span>
                    </div>
                    <div class="overflow-x-auto -mx-4 px-4">
                      <table class="w-full text-sm min-w-[540px]">
                        <thead>
                          <tr class="text-[10px] text-slate-500 font-bold uppercase tracking-wider border-b border-white/5">
                            <th class="pb-2 w-8" />
                            <th class="pb-2 text-left">Date</th>
                            <th class="pb-2 text-left">Course</th>
                            <th class="pb-2 text-right">Score</th>
                            <th class="pb-2 text-right">+/-</th>
                            <th class="pb-2 text-right">GIR</th>
                            <th class="pb-2 text-right">FW</th>
                            <th class="pb-2 text-right">Putts</th>
                            <th class="pb-2 text-right">SG:P</th>
                          </tr>
                        </thead>
                        <tbody>
                          <For each={s().rounds}>
                            {(r) => {
                              const isSelected = () => selectedIds().has(r.id);
                              const isDisabled = () => !isSelected() && selectedCount() >= 4;
                              return (
                                <tr
                                  onClick={() => !isDisabled() && toggleRound(r.id)}
                                  class={`border-b border-white/5 transition-colors cursor-pointer ${
                                    isSelected()
                                      ? 'bg-emerald-500/10'
                                      : isDisabled()
                                        ? 'opacity-40 cursor-not-allowed'
                                        : 'hover:bg-white/[0.02]'
                                  }`}
                                >
                                  <td class="py-2.5 pl-1">
                                    <div class={`w-4 h-4 rounded border flex items-center justify-center transition-all ${
                                      isSelected()
                                        ? 'bg-emerald-500 border-emerald-500'
                                        : 'border-slate-600'
                                    }`}>
                                      <Show when={isSelected()}>
                                        <svg class="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M5 13l4 4L19 7" />
                                        </svg>
                                      </Show>
                                    </div>
                                  </td>
                                  <td class="py-2.5 text-slate-400 text-xs whitespace-nowrap">{r.date}</td>
                                  <td class="py-2.5 text-white font-medium max-w-[90px] truncate">{r.course_name}</td>
                                  <td class="py-2.5 text-right text-white font-bold">{r.score}</td>
                                  <td class={`py-2.5 text-right font-bold ${toParColor(r.score_to_par)}`}>
                                    {fmtToPar(r.score_to_par)}
                                  </td>
                                  <td class="py-2.5 text-right text-slate-300">{r.gir_pct.toFixed(0)}%</td>
                                  <td class="py-2.5 text-right text-slate-300">{r.fairway_pct.toFixed(0)}%</td>
                                  <td class="py-2.5 text-right text-slate-300">{r.total_putts}</td>
                                  <td class={`py-2.5 text-right font-mono font-bold ${sgColor(r.sg_putting)}`}>
                                    {r.sg_putting !== null
                                      ? (r.sg_putting >= 0 ? '+' : '') + r.sg_putting.toFixed(1)
                                      : '—'}
                                  </td>
                                </tr>
                              );
                            }}
                          </For>
                        </tbody>
                      </table>
                    </div>
                    <div class="mt-2 text-[10px] text-slate-600 text-right">
                      SG:P = Strokes Gained: Putting vs PGA Tour baseline
                    </div>
                  </section>
                </Show>

                {/* ── Compare footer ───────────────────────────────── */}
                <Show when={selectedCount() >= 2}>
                  <div class="fixed bottom-0 inset-x-0 z-30 flex justify-center px-4 pb-6 pointer-events-none">
                    <div class="w-full max-w-lg bg-slate-900 border border-white/10 rounded-2xl shadow-2xl px-4 py-3 flex items-center gap-3 pointer-events-auto">
                      <div class="flex-1">
                        <p class="text-sm font-bold text-white">
                          {selectedCount()} rounds selected
                        </p>
                        <p class="text-[11px] text-slate-400">
                          Tap Compare to see a side-by-side breakdown
                        </p>
                      </div>
                      <button
                        onClick={() => setSelectedIds(new Set())}
                        class="text-slate-400 hover:text-white text-xs px-2 py-1 rounded transition-colors"
                      >
                        Clear
                      </button>
                      <button
                        onClick={handleCompare}
                        class="bg-emerald-500 hover:bg-emerald-400 text-white font-bold text-sm px-4 py-2 rounded-xl active:scale-95 transition-all flex items-center gap-1.5"
                      >
                        Compare
                        <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                          <path fill-rule="evenodd" d="M10.293 3.293a1 1 0 011.414 0l6 6a1 1 0 010 1.414l-6 6a1 1 0 01-1.414-1.414L14.586 11H3a1 1 0 110-2h11.586l-4.293-4.293a1 1 0 010-1.414z" clip-rule="evenodd" />
                        </svg>
                      </button>
                    </div>
                  </div>
                </Show>

              </div>
            );
          }}
        </Show>
      </Show>
    </div>
  );
}
