import { createResource, createSignal, Show, For, createMemo } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import * as statsApi from '~/api/stats';
import type { TimeRange, DashboardStats } from '~/api/stats';
import {
  Button,
  Card as ClubhouseCard,
  EmptyState,
  PageHeader,
  PageShell,
  ProgressBar,
  SegmentedTabs,
  StatTile,
} from '~/components/ui';

// ── Inline SVG chart primitives ───────────────────────────────────────────

/** Single horizontal bar showing a percentage fill */
function PctBar(props: { pct: number; color?: string; height?: number }) {
  const tone = () => {
    if (props.color?.includes('red')) return 'coral';
    if (props.color?.includes('amber') || props.color?.includes('yellow')) return 'gold';
    if (props.color?.includes('blue') || props.color?.includes('sky')) return 'sky';
    return 'turf';
  };
  return <ProgressBar pct={props.pct} tone={tone()} height={props.height ?? 9} />;
}

/** Three-segment bar: left miss / hit / right miss */
function FairwayBar(props: {
  leftPct: number;
  hitPct: number;
  rightPct: number;
}) {
  return (
    <div class="h-5 w-full bg-ch-inset border border-ch-border/70 rounded-full flex overflow-hidden">
      <div
        class="bg-ch-coral/85 h-full transition-all duration-500"
        style={{ width: `${props.leftPct}%` }}
      />
      <div
        class="bg-ch-turf h-full transition-all duration-500"
        style={{ width: `${props.hitPct}%` }}
      />
      <div
        class="bg-ch-gold/85 h-full transition-all duration-500"
        style={{ width: `${props.rightPct}%` }}
      />
    </div>
  );
}

/** SVG sparkline — renders a trend line for an array of values */
function Sparkline(props: {
  values: number[];
  color?: string;
  height?: number;
}) {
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
              <div
                class="w-full bg-slate-700 rounded-sm overflow-hidden"
                style={{ height: '48px' }}
              >
                <div
                  class="w-full bg-teal-500 rounded-sm transition-all duration-500"
                  style={{ height: `${h()}%`, 'margin-top': `${100 - h()}%` }}
                />
              </div>
              <span class="text-[10px] text-slate-500 text-center leading-tight">
                {label}ft
              </span>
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
  const tone = () =>
    props.trend === 'good' ? 'turf' : props.trend === 'bad' ? 'coral' : 'default';

  return (
    <StatTile
      label={props.title}
      value={props.value}
      subtext={props.sub}
      tone={tone()}
    />
  );
}

function SectionHeader(props: { children: string }) {
  return (
    <h2 class="text-xs font-black uppercase tracking-widest text-ch-gold mb-3">
      {props.children}
    </h2>
  );
}

function Card(props: { children: any; class?: string }) {
  return (
    <ClubhouseCard padding="md" class={props.class}>
      {props.children}
    </ClubhouseCard>
  );
}

// ── Time range picker ─────────────────────────────────────────────────────

const RANGES: { label: string; value: TimeRange }[] = [
  { label: 'Last 5', value: 'last5' },
  { label: 'Last 10', value: 'last10' },
  { label: 'Last 20', value: 'last20' },
  { label: 'All Time', value: 'all' },
];

function RangePicker(props: {
  value: TimeRange;
  onChange: (r: TimeRange) => void;
}) {
  return (
    <SegmentedTabs
      value={props.value}
      onChange={props.onChange}
      tone="turf"
      size="sm"
      options={RANGES}
    />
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

  const [stats] = createResource(range, async (r) => {
    try {
      return await statsApi.getStats({ range: r, perRound: true });
    } catch (e) {
      console.error('[Dashboard] Failed to load stats', e);
      return {};
    }
  });

  const selectedCount = createMemo(() => selectedIds().size);

  const s = createMemo(() => stats()! as DashboardStats);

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
    <PageShell>
      <PageHeader
        backHref="/stats"
        eyebrow="📊 Golf Stats"
        eyebrowTone="sky"
        title="Analytics"
        subtitle="Scoring trends, GIR, putting & Strokes Gained"
      />

      {/* Time range */}
      <RangePicker value={range()} onChange={setRange} />

      {/* Loading skeleton */}
      <Show when={stats.loading}>
        <div class="space-y-4 animate-pulse">
          {[1, 2, 3, 4].map(() => (
            <div class="h-32 bg-ch-surface rounded-2xl border border-ch-border" />
          ))}
        </div>
      </Show>

      <Show when={!stats.loading}>
        <Show
          when={s() && s()!.round_count > 0}
          fallback={
            <EmptyState
              emoji="📊"
              title="No completed rounds yet"
              subtitle="Complete rounds in Golf Stats to unlock scoring trends and Strokes Gained."
            />
          }
        >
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
                  trend={
                    s().avg_score_to_par <= 0
                      ? 'good'
                      : s().avg_score_to_par <= 10
                        ? 'neutral'
                        : 'bad'
                  }
                />
              </div>
              <div class="grid grid-cols-3 gap-3">
                <StatCard
                  title="Par 3"
                  value={s().avg_par3.toFixed(2)}
                  sub="avg"
                />
                <StatCard
                  title="Par 4"
                  value={s().avg_par4.toFixed(2)}
                  sub="avg"
                />
                <StatCard
                  title="Par 5"
                  value={s().avg_par5.toFixed(2)}
                  sub="avg"
                />
              </div>
            </section>

            {/* ── Strokes Gained ───────────────────────────────── */}
            <section>
              <SectionHeader>Strokes Gained</SectionHeader>

              {/* SG summary cards — 2x2 grid */}
              <div class="grid grid-cols-2 gap-3 mb-3">
                {(
                  [
                    { key: 'sg_ott', label: 'SG: Off-the-Tee', abbr: 'OTT' },
                    { key: 'sg_app', label: 'SG: Approach', abbr: 'APP' },
                    { key: 'sg_arg', label: 'SG: Around Green', abbr: 'ARG' },
                    { key: 'sg_putting', label: 'SG: Putting', abbr: 'P' },
                  ] as const
                ).map(({ key, label, abbr }) => {
                  const val = () => (s() as any)[key]?.avg_per_round ?? null;
                  return (
                    <div class="bg-slate-800 p-4 rounded-xl border border-white/5">
                      <div class="text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-1">
                        {abbr}
                      </div>
                      <div class={`text-2xl font-black ${sgColor(val())}`}>
                        {val() !== null
                          ? (val()! >= 0 ? '+' : '') + val()!.toFixed(2)
                          : '—'}
                      </div>
                      <div class="text-[10px] text-slate-500 mt-0.5 truncate">
                        {label}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* SG:Putting sparkline */}
              <Card>
                <div class="flex items-start justify-between mb-3">
                  <div>
                    <div class="text-[11px] text-slate-400 font-bold uppercase tracking-wider mb-1">
                      SG: Putting trend
                    </div>
                    <Show
                      when={s().sg_putting.avg_per_round !== null}
                      fallback={
                        <div class="text-slate-500 text-sm">
                          No proximity data yet — enter shots to unlock SG
                        </div>
                      }
                    >
                      <div
                        class={`text-3xl font-black ${sgColor(s().sg_putting.avg_per_round)}`}
                      >
                        {s().sg_putting.avg_per_round !== null
                          ? (s().sg_putting.avg_per_round! >= 0 ? '+' : '') +
                            s().sg_putting.avg_per_round!.toFixed(2)
                          : '—'}
                      </div>
                      <div class="text-[11px] text-slate-500 mt-0.5">
                        avg / round vs PGA Tour
                      </div>
                    </Show>
                  </div>
                  <Show
                    when={
                      s().rounds.filter((r) => r.sg_putting !== null).length >=
                      3
                    }
                  >
                    <div class="w-32">
                      <Sparkline
                        values={s()
                          .rounds.filter((r) => r.sg_putting !== null)
                          .map((r) => r.sg_putting!)
                          .reverse()}
                        color={
                          s().sg_putting.avg_per_round !== null &&
                          s().sg_putting.avg_per_round! >= 0
                            ? '#10b981'
                            : '#f59e0b'
                        }
                      />
                    </div>
                  </Show>
                </div>
                <div class="pt-3 border-t border-white/5">
                  <div class="text-[10px] text-slate-500 leading-relaxed">
                    All SG categories compare your performance to PGA Tour
                    baseline (Broadie). Negative values are normal for amateur
                    golfers. Track shots in each round to unlock OTT, APP, and
                    ARG.
                  </div>
                </div>
              </Card>
            </section>

            {/* ── Club Usage ───────────────────────────────────── */}
            <Show when={(s() as any).club_stats?.length > 0}>
              <section>
                <SectionHeader>Club Usage</SectionHeader>
                <Card>
                  <div class="space-y-2">
                    <For
                      each={(
                        (s() as any).club_stats as Array<{
                          club_definition_id: number;
                          usage_count: number;
                        }>
                      ).slice(0, 10)}
                    >
                      {(club, i) => {
                        const maxCount =
                          ((s() as any).club_stats as any[])[0]?.usage_count ??
                          1;
                        const pctVal = (club.usage_count / maxCount) * 100;
                        return (
                          <div class="flex items-center gap-3">
                            <div class="text-[11px] text-slate-400 w-5 text-right shrink-0">
                              #{i() + 1}
                            </div>
                            <div class="flex-1">
                              <div class="flex justify-between mb-0.5">
                                <span class="text-xs text-white font-medium">
                                  Club #{club.club_definition_id}
                                </span>
                                <span class="text-xs text-slate-400">
                                  {club.usage_count} shots
                                </span>
                              </div>
                              <PctBar
                                pct={pctVal}
                                color="bg-violet-500"
                                height={5}
                              />
                            </div>
                          </div>
                        );
                      }}
                    </For>
                  </div>
                </Card>
              </section>
            </Show>

            {/* ── Fairways ─────────────────────────────────────── */}
            <section>
              <SectionHeader>Off the Tee</SectionHeader>
              <Card>
                <div class="flex items-center justify-between mb-5">
                  <div>
                    <div class="text-3xl font-black text-white">
                      {s().fairways.pct.toFixed(1)}%
                    </div>
                    <div class="text-[11px] text-slate-400 font-bold uppercase tracking-wider">
                      Fairways Hit
                    </div>
                  </div>
                  <div class="text-right text-[11px] text-slate-400">
                    <div>
                      {s().fairways.hit} of {s().fairways.total}
                    </div>
                    <div class="text-slate-600">tracked holes</div>
                  </div>
                </div>
                <FairwayBar
                  leftPct={
                    s().fairways.total > 0
                      ? (s().fairways.miss_left / s().fairways.total) * 100
                      : 0
                  }
                  hitPct={
                    s().fairways.total > 0
                      ? (s().fairways.hit / s().fairways.total) * 100
                      : 0
                  }
                  rightPct={
                    s().fairways.total > 0
                      ? (s().fairways.miss_right / s().fairways.total) * 100
                      : 0
                  }
                />
                <div class="flex justify-between text-[11px] mt-2">
                  <span class="text-red-400 font-medium">
                    ← Left{' '}
                    {s().fairways.total > 0
                      ? Math.round(
                          (s().fairways.miss_left / s().fairways.total) * 100,
                        )
                      : 0}
                    %
                  </span>
                  <span class="text-emerald-400 font-bold">
                    Hit {s().fairways.pct.toFixed(0)}%
                  </span>
                  <span class="text-amber-400 font-medium">
                    Right{' '}
                    {s().fairways.total > 0
                      ? Math.round(
                          (s().fairways.miss_right / s().fairways.total) * 100,
                        )
                      : 0}
                    % →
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
                  trend={
                    s().gir.pct >= 50
                      ? 'good'
                      : s().gir.pct >= 33
                        ? 'neutral'
                        : 'bad'
                  }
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
                  trend={
                    s().putting.avg_putts_per_hole <= 1.8
                      ? 'good'
                      : s().putting.avg_putts_per_hole <= 2.0
                        ? 'neutral'
                        : 'bad'
                  }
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
                  trend={
                    s().putting.three_putt_pct <= 5
                      ? 'good'
                      : s().putting.three_putt_pct <= 10
                        ? 'neutral'
                        : 'bad'
                  }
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
                        data() && data().count > 0
                          ? data().putts / data().count
                          : null;
                      const pct = () =>
                        avg() !== null ? (avg()! / 3) * 100 : 0;

                      return (
                        <div class="flex items-center gap-3">
                          <div class="text-[11px] text-slate-400 w-14 shrink-0">
                            {bucket} ft
                          </div>
                          <div class="flex-1">
                            <PctBar
                              pct={pct()}
                              color="bg-teal-500"
                              height={6}
                            />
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
                    values={[...s().rounds]
                      .reverse()
                      .map((r) => r.score_to_par)}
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

            {/* ── Per-Round Table ───────────────────────────────── */}
            <Show when={s().rounds.length > 0}>
              <section>
                <div class="flex items-center justify-between mb-3">
                  <h2 class="text-base font-bold text-white tracking-tight">
                    Round Breakdown
                  </h2>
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
                        <th class="pb-2 text-right">SG:OTT</th>
                        <th class="pb-2 text-right">SG:APP</th>
                        <th class="pb-2 text-right">SG:ARG</th>
                        <th class="pb-2 text-right">SG:P</th>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={s().rounds}>
                        {(r) => {
                          const isSelected = () => selectedIds().has(r.id);
                          const isDisabled = () =>
                            !isSelected() && selectedCount() >= 4;
                          const fmtSg = (v: number | null) =>
                            v !== null
                              ? (v >= 0 ? '+' : '') + v.toFixed(1)
                              : '—';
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
                                <div
                                  class={`w-4 h-4 rounded border flex items-center justify-center transition-all ${
                                    isSelected()
                                      ? 'bg-emerald-500 border-emerald-500'
                                      : 'border-slate-600'
                                  }`}
                                >
                                  <Show when={isSelected()}>
                                    <svg
                                      class="w-2.5 h-2.5 text-white"
                                      fill="none"
                                      viewBox="0 0 24 24"
                                      stroke="currentColor"
                                    >
                                      <path
                                        stroke-linecap="round"
                                        stroke-linejoin="round"
                                        stroke-width="3"
                                        d="M5 13l4 4L19 7"
                                      />
                                    </svg>
                                  </Show>
                                </div>
                              </td>
                              <td class="py-2.5 text-slate-400 text-xs whitespace-nowrap">
                                {r.date}
                              </td>
                              <td class="py-2.5 text-white font-medium max-w-[90px] truncate">
                                {r.course_name}
                              </td>
                              <td class="py-2.5 text-right text-white font-bold">
                                {r.score}
                              </td>
                              <td
                                class={`py-2.5 text-right font-bold ${toParColor(r.score_to_par)}`}
                              >
                                {fmtToPar(r.score_to_par)}
                              </td>
                              <td class="py-2.5 text-right text-slate-300">
                                {r.gir_pct.toFixed(0)}%
                              </td>
                              <td class="py-2.5 text-right text-slate-300">
                                {r.fairway_pct.toFixed(0)}%
                              </td>
                              <td class="py-2.5 text-right text-slate-300">
                                {r.total_putts}
                              </td>
                              <td
                                class={`py-2.5 text-right font-mono font-bold text-xs ${sgColor((r as any).sg_ott)}`}
                              >
                                {fmtSg((r as any).sg_ott)}
                              </td>
                              <td
                                class={`py-2.5 text-right font-mono font-bold text-xs ${sgColor((r as any).sg_app)}`}
                              >
                                {fmtSg((r as any).sg_app)}
                              </td>
                              <td
                                class={`py-2.5 text-right font-mono font-bold text-xs ${sgColor((r as any).sg_arg)}`}
                              >
                                {fmtSg((r as any).sg_arg)}
                              </td>
                              <td
                                class={`py-2.5 text-right font-mono font-bold ${sgColor(r.sg_putting)}`}
                              >
                                {fmtSg(r.sg_putting)}
                              </td>
                            </tr>
                          );
                        }}
                      </For>
                    </tbody>
                  </table>
                </div>
                <div class="mt-2 text-[10px] text-slate-600 text-right">
                  SG = Strokes Gained vs PGA Tour baseline (Broadie)
                </div>
              </section>
            </Show>

            {/* ── Compare footer ───────────────────────────────── */}
            <Show when={selectedCount() >= 2}>
              <div class="fixed bottom-0 inset-x-0 z-30 flex justify-center px-4 pb-5 pointer-events-none">
                <div class="w-full max-w-lg bg-ch-surface border-[1.5px] border-ch-turf/50 rounded-2xl shadow-2xl px-4 py-3 flex items-center gap-3 pointer-events-auto">
                  <div class="flex-1">
                    <p class="font-display text-sm font-extrabold text-ch-ink">
                      {selectedCount()} rounds selected
                    </p>
                    <p class="text-[11px] text-ch-muted">
                      Tap Compare for a side-by-side breakdown
                    </p>
                  </div>
                  <Button variant="ghost" size="xs" onClick={() => setSelectedIds(new Set())}>
                    Clear
                  </Button>
                  <Button variant="turf" size="sm" onClick={handleCompare}>
                    Compare →
                  </Button>
                </div>
              </div>
            </Show>
          </div>
        </Show>
      </Show>
    </PageShell>
  );
}
