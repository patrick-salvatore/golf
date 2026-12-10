import {
  For,
  Show,
  createMemo,
  createSignal,
  createResource,
  createEffect,
} from 'solid-js';
import { showConfirm } from '~/lib/dialog';
import { getRoundStats, type SingleRoundStats } from '~/api/stats';
import { Card as ClubhouseCard, ProgressBar, StatTile } from '~/components/ui';

// ── Types ─────────────────────────────────────────────────────────────────

interface Hole {
  id?: number;
  holeNumber: number;
  par: number;
  score: number;
  putts: number;
  chips?: number;
  penaltyDrops?: number;
  fairwayStatus?: 'hit' | 'left' | 'right';
  girStatus?: 'hit' | 'long' | 'short' | 'left' | 'right';
  fairwayBunker: boolean;
  greensideBunker: boolean;
  proximityToHole?: number;
}

interface RoundSummaryProps {
  courseName: string;
  holes: Hole[];
  isSynced: boolean;
  /** Server ID — defined once the round has been pushed. Triggers stats fetch. */
  serverId?: number;
  /** Incremented after every hole edit — forces a stats re-fetch. */
  statsVersion?: number;
  onSave: () => void | Promise<void>;
  onDashboard: () => void | Promise<void>;
  loading?: boolean;
  onHoleClick?: (holeNumber: number) => void;
  onDelete?: () => void | Promise<void>;
  onEdit?: () => void | Promise<void>;
  onSaveAsCourse?: () => void | Promise<void>;
  showSaveAsCourse?: boolean;
}

// ── Chart primitives (same visual language as dashboard.tsx) ──────────────

function PctBar(props: { pct: number; color?: string; height?: number }) {
  const tone = () => {
    if (props.color?.includes('red')) return 'coral';
    if (props.color?.includes('amber') || props.color?.includes('yellow')) return 'gold';
    if (props.color?.includes('blue') || props.color?.includes('sky')) return 'sky';
    return 'turf';
  };
  return <ProgressBar pct={props.pct} tone={tone()} height={props.height ?? 9} />;
}

function FairwayBar(props: {
  leftPct: number;
  hitPct: number;
  rightPct: number;
}) {
  return (
    <div class="h-5 w-full bg-ch-inset border border-ch-border/70 rounded-full flex overflow-hidden">
      <div class="bg-ch-coral/85 h-full transition-all" style={{ width: `${props.leftPct}%` }} />
      <div class="bg-ch-turf h-full transition-all" style={{ width: `${props.hitPct}%` }} />
      <div class="bg-ch-gold/85 h-full transition-all" style={{ width: `${props.rightPct}%` }} />
    </div>
  );
}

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
                  class="w-full bg-teal-500 rounded-sm transition-all"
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

function StatCard(props: {
  title: string;
  value: string | number;
  sub?: string;
  trend?: 'good' | 'bad' | 'neutral';
}) {
  const tone = () =>
    props.trend === 'good' ? 'turf' : props.trend === 'bad' ? 'coral' : 'default';
  return <StatTile label={props.title} value={props.value} subtext={props.sub} tone={tone()} />;
}

function Card(props: { children: any; class?: string }) {
  return (
    <ClubhouseCard padding="md" class={props.class}>
      {props.children}
    </ClubhouseCard>
  );
}

function SectionHeader(props: { children: string }) {
  return (
    <h2 class="text-xs font-black text-ch-gold tracking-widest mb-3 uppercase">
      {props.children}
    </h2>
  );
}

// ── Formatting helpers ────────────────────────────────────────────────────

function fmtToPar(n: number) {
  if (n === 0) return 'E';
  return n > 0 ? `+${n}` : `${n}`;
}

function toParColor(n: number) {
  if (n <= 0) return 'text-emerald-400';
  if (n <= 5) return 'text-amber-400';
  return 'text-red-400';
}

function sgColor(n: number | null) {
  if (n === null) return 'text-slate-400';
  if (n >= 0) return 'text-emerald-400';
  if (n >= -1) return 'text-amber-400';
  return 'text-red-400';
}

// ── Stats tab ─────────────────────────────────────────────────────────────

function StatsTab(props: { stats: SingleRoundStats }) {
  const s = props.stats;
  return (
    <div class="space-y-6 pb-2">
      {/* Scoring */}
      <section>
        <SectionHeader>Scoring</SectionHeader>
        <div class="grid grid-cols-2 gap-3 mb-3">
          <StatCard
            title="Score"
            value={s.score}
            sub={`of par ${s.total_par}`}
          />
          <StatCard
            title="To Par"
            value={fmtToPar(s.score_to_par)}
            trend={
              s.score_to_par <= 0
                ? 'good'
                : s.score_to_par <= 10
                  ? 'neutral'
                  : 'bad'
            }
          />
        </div>
        {/* Par averages — only pars that were actually played */}
        <Show
          when={
            s.avg_par3 !== null || s.avg_par4 !== null || s.avg_par5 !== null
          }
        >
          <div
            class={`grid gap-3 ${[s.avg_par3, s.avg_par4, s.avg_par5].filter((x) => x !== null).length === 3 ? 'grid-cols-3' : [s.avg_par3, s.avg_par4, s.avg_par5].filter((x) => x !== null).length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}
          >
            <Show when={s.avg_par3 !== null}>
              <StatCard title="Par 3 avg" value={s.avg_par3!.toFixed(2)} />
            </Show>
            <Show when={s.avg_par4 !== null}>
              <StatCard title="Par 4 avg" value={s.avg_par4!.toFixed(2)} />
            </Show>
            <Show when={s.avg_par5 !== null}>
              <StatCard title="Par 5 avg" value={s.avg_par5!.toFixed(2)} />
            </Show>
          </div>
        </Show>
      </section>

      {/* Strokes Gained */}
      <section>
        <SectionHeader>Strokes Gained</SectionHeader>

        {/* 2×2 SG card grid */}
        <div class="grid grid-cols-2 gap-3 mb-3">
          {([
            { key: 'sg_ott', label: 'Off-the-Tee',  abbr: 'OTT' },
            { key: 'sg_app', label: 'Approach',      abbr: 'APP' },
            { key: 'sg_arg', label: 'Around Green',  abbr: 'ARG' },
            { key: 'sg_putting', label: 'Putting',   abbr: 'P'   },
          ] as const).map(({ key, label, abbr }) => {
            const val = (s as any)[key] as number | null;
            return (
              <div class="bg-slate-700/60 p-3 rounded-xl border border-white/5">
                <div class="text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-1">
                  SG: {abbr}
                </div>
                <Show
                  when={val !== null}
                  fallback={<div class="text-slate-500 text-lg font-black">—</div>}
                >
                  <div class={`text-xl font-black ${sgColor(val)}`}>
                    {val! >= 0 ? '+' : ''}{val!.toFixed(2)}
                  </div>
                </Show>
                <div class="text-[10px] text-slate-500 mt-0.5 truncate">{label}</div>
              </div>
            );
          })}
        </div>

        <div class="text-[10px] text-slate-600 pb-1">
          vs PGA Tour baseline (Broadie). Enter shots each hole to unlock OTT, APP, ARG.
        </div>
      </section>

      {/* Club Usage */}
      <Show when={(s as any).club_stats?.length > 0}>
        <section>
          <SectionHeader>Club Usage</SectionHeader>
          <Card>
            <div class="space-y-2">
              <For each={((s as any).club_stats as Array<{club_definition_id: number; usage_count: number}>).slice(0, 8)}>
                {(club, i) => {
                  const maxCount = ((s as any).club_stats as any[])[0]?.usage_count ?? 1;
                  const pct = (club.usage_count / maxCount) * 100;
                  return (
                    <div class="flex items-center gap-3">
                      <div class="text-[11px] text-slate-500 w-5 text-right shrink-0">
                        {i() + 1}
                      </div>
                      <div class="flex-1">
                        <div class="flex justify-between mb-0.5">
                          <span class="text-xs text-white">Club #{club.club_definition_id}</span>
                          <span class="text-xs text-slate-400">{club.usage_count} shots</span>
                        </div>
                        <PctBar pct={pct} color="bg-violet-500" height={5} />
                      </div>
                    </div>
                  );
                }}
              </For>
            </div>
          </Card>
        </section>
      </Show>

      {/* Off the Tee */}
      <Show when={s.fairway_total > 0}>
        <section>
          <SectionHeader>Off the Tee</SectionHeader>
          <Card>
            <div class="flex items-center justify-between mb-5">
              <div>
                <div class="text-3xl font-black text-white">
                  {s.fairway_pct.toFixed(1)}%
                </div>
                <div class="text-[11px] text-slate-400 font-bold uppercase tracking-wider">
                  Fairways Hit
                </div>
              </div>
              <div class="text-right text-[11px] text-slate-400">
                <div>
                  {s.fairway_hit} of {s.fairway_total}
                </div>
              </div>
            </div>
            <FairwayBar
              leftPct={
                s.fairway_total > 0
                  ? (s.fairway_miss_left / s.fairway_total) * 100
                  : 0
              }
              hitPct={
                s.fairway_total > 0
                  ? (s.fairway_hit / s.fairway_total) * 100
                  : 0
              }
              rightPct={
                s.fairway_total > 0
                  ? (s.fairway_miss_right / s.fairway_total) * 100
                  : 0
              }
            />
            <div class="flex justify-between text-[11px] mt-2">
              <span class="text-red-400 font-medium">
                ← Left{' '}
                {s.fairway_total > 0
                  ? Math.round((s.fairway_miss_left / s.fairway_total) * 100)
                  : 0}
                %
              </span>
              <span class="text-emerald-400 font-bold">
                Hit {s.fairway_pct.toFixed(0)}%
              </span>
              <span class="text-amber-400 font-medium">
                Right{' '}
                {s.fairway_total > 0
                  ? Math.round((s.fairway_miss_right / s.fairway_total) * 100)
                  : 0}
                % →
              </span>
            </div>
          </Card>
        </section>
      </Show>

      {/* Approach */}
      <section>
        <SectionHeader>Approach</SectionHeader>
        <div class="grid grid-cols-2 gap-3 mb-3">
          <StatCard
            title="GIR %"
            value={`${s.gir_pct.toFixed(1)}%`}
            sub={`${s.gir_hit} of ${s.gir_total}`}
            trend={
              s.gir_pct >= 50 ? 'good' : s.gir_pct >= 33 ? 'neutral' : 'bad'
            }
          />
          <StatCard
            title="Scrambling"
            value={`${s.scrambling_pct.toFixed(1)}%`}
            trend={s.scrambling_pct >= 50 ? 'good' : 'neutral'}
          />
        </div>
        <Show when={Object.values(s.proximity_buckets).some((v) => v > 0)}>
          <Card>
            <div class="text-[11px] text-slate-400 font-bold uppercase tracking-wider mb-4">
              Proximity to Hole
            </div>
            <ProximityBarChart
              buckets={s.proximity_buckets}
              labels={['0-10', '10-15', '15-30', '30-45', '45+']}
            />
          </Card>
        </Show>
      </section>

      {/* Putting */}
      <section>
        <SectionHeader>Putting</SectionHeader>
        <div class="grid grid-cols-2 gap-3 mb-3">
          <StatCard
            title="Total Putts"
            value={s.total_putts}
            sub={`${s.avg_putts.toFixed(2)} per hole`}
          />
          <StatCard
            title="1-Putt %"
            value={`${s.one_putt_pct.toFixed(1)}%`}
            sub={`${s.one_putts} holes`}
            trend={s.one_putt_pct >= 35 ? 'good' : 'neutral'}
          />
        </div>
        <div class="grid grid-cols-2 gap-3 mb-3">
          <StatCard
            title="3-Putt %"
            value={`${s.three_putt_pct.toFixed(1)}%`}
            sub={`${s.three_putts} holes`}
            trend={
              s.three_putt_pct <= 5
                ? 'good'
                : s.three_putt_pct <= 10
                  ? 'neutral'
                  : 'bad'
            }
          />
          <Show when={s.penalty_drops_total > 0}>
            <StatCard
              title="Penalties"
              value={s.penalty_drops_total}
              trend="bad"
            />
          </Show>
        </div>
        <Show when={Object.values(s.putts_by_prox).some((b) => b.count > 0)}>
          <Card>
            <div class="text-[11px] text-slate-400 font-bold uppercase tracking-wider mb-4">
              Avg Putts by Proximity
            </div>
            <div class="space-y-3">
              <For each={['0-15', '15-30', '30-45', '45+']}>
                {(bucket) => {
                  const data = () => s.putts_by_prox[bucket];
                  const avg = () =>
                    data()?.count > 0 ? data().putts / data().count : null;
                  return (
                    <Show when={data()?.count > 0}>
                      <div class="flex items-center gap-3">
                        <div class="text-[11px] text-slate-400 w-14 shrink-0">
                          {bucket} ft
                        </div>
                        <div class="flex-1">
                          <PctBar
                            pct={avg() !== null ? (avg()! / 3) * 100 : 0}
                            color="bg-teal-500"
                            height={6}
                          />
                        </div>
                        <div class="text-sm font-bold text-white w-10 text-right">
                          {avg()?.toFixed(2) ?? '—'}
                        </div>
                        <div class="text-[10px] text-slate-600 w-8">
                          ({data()?.count})
                        </div>
                      </div>
                    </Show>
                  );
                }}
              </For>
            </div>
          </Card>
        </Show>
      </section>

      {/* Around the green */}
      <section>
        <SectionHeader>Around the Green</SectionHeader>
        <div class="grid grid-cols-2 gap-3">
          <StatCard
            title="Up & Down"
            value={`${s.up_and_down_pct.toFixed(1)}%`}
            trend={s.up_and_down_pct >= 50 ? 'good' : 'neutral'}
          />
          <StatCard
            title="Sand Save"
            value={`${s.sand_save_pct.toFixed(1)}%`}
            trend={s.sand_save_pct >= 50 ? 'good' : 'neutral'}
          />
        </div>
      </section>
    </div>
  );
}

// ── Skeleton loader ───────────────────────────────────────────────────────

function StatsSkeleton() {
  return (
    <div class="space-y-4 animate-pulse">
      {[80, 64, 96, 80, 64].map((h) => (
        <div
          class={`bg-slate-800 rounded-xl border border-white/5`}
          style={{ height: `${h}px` }}
        />
      ))}
    </div>
  );
}

export const [statsVersion, setStatsVersion] = createSignal(0);

export function RoundSummary(props: RoundSummaryProps) {
  const [tab, setTab] = createSignal<'stats' | 'scorecard'>('stats');

  const [roundStats, { refetch }] = createResource(
    () => (props.serverId ? props.serverId : undefined),
    (id) => getRoundStats(id),
  );

  createEffect(() => {
    if (props.isSynced && statsVersion() > 0) {
      refetch();
    }
  });

  const totalScore = createMemo(() =>
    props.holes.reduce((acc, h) => acc + h.score, 0),
  );
  const totalPar = createMemo(() =>
    props.holes.reduce((acc, h) => acc + h.par, 0),
  );
  const toPar = createMemo(() => totalScore() - totalPar());

  const toParLabel = () => {
    const n = toPar();
    return n === 0 ? 'E' : n > 0 ? `+${n}` : `${n}`;
  };

  return (
    <div class="flex-1 max-w-md mx-auto w-full flex flex-col min-h-0">
      {/* ── Header ─────────────────────────────────────────────────── */}
      <div class="flex items-center justify-between px-6 pt-6 pb-3 shrink-0">
        <div class="w-16" />
        <h1 class="text-xl font-bold text-white text-center">
          {props.isSynced ? 'Round Summary' : 'Round Complete'}
        </h1>
        <div class="flex items-center gap-1 w-16 justify-end">
          <Show when={props.onDelete}>
            <button
              onClick={() =>
                showConfirm('Delete this round? This cannot be undone.', {
                  title: 'Delete Round',
                  confirmLabel: 'Delete',
                  destructive: true,
                  onConfirm: () => props.onDelete?.(),
                })
              }
              class="w-9 h-9 flex items-center justify-center rounded-full hover:bg-red-500/20 transition-colors text-slate-400 hover:text-red-400"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                class="h-4 w-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                />
              </svg>
            </button>
          </Show>
        </div>
      </div>

      {/* ── Score hero ──────────────────────────────────────────────── */}
      <div class="px-6 shrink-0">
        <div class="bg-slate-800 rounded-2xl border border-white/5 text-center py-5 relative overflow-hidden mb-3">
          <div class="absolute inset-0 bg-gradient-to-b from-emerald-500/10 to-transparent pointer-events-none" />
          <div class="relative z-10">
            <p class="text-sm font-medium text-slate-400 mb-1">
              {props.courseName}
            </p>
            <div class="text-6xl font-black text-emerald-400 tracking-tighter leading-none">
              {totalScore()}
            </div>
            <div class="flex items-center justify-center gap-3 mt-3">
              <div class="bg-slate-700 rounded-full px-3 py-0.5">
                <span class="text-xs font-bold text-slate-400 uppercase tracking-widest">
                  Total
                </span>
              </div>
              <Show when={props.holes.length > 0 && totalPar() > 0}>
                <div
                  class={`bg-slate-700 rounded-full px-3 py-0.5 font-black font-mono text-sm ${toParColor(toPar())}`}
                >
                  {toParLabel()}
                </div>
              </Show>
            </div>
          </div>
        </div>

        {/* Sync badge */}
        <div class="flex justify-center mb-4">
          <Show
            when={props.isSynced}
            fallback={
              <div class="flex items-center gap-1.5 text-xs text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-full px-3 py-1">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  class="h-3 w-3 shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    stroke-width="2"
                    d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                  />
                </svg>
                Not saved to server
              </div>
            }
          >
            <div class="flex items-center gap-1.5 text-xs text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 rounded-full px-3 py-1">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                class="h-3 w-3 shrink-0"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  stroke-width="2"
                  d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
              Saved to server
            </div>
          </Show>
        </div>

        {/* Tab toggle */}
        <div class="flex bg-slate-800 rounded-xl p-1 gap-1 border border-white/5 mb-4">
          {(['stats', 'scorecard'] as const).map((t) => (
            <button
              onClick={() => setTab(t)}
              class={`flex-1 text-xs font-bold py-2 rounded-lg transition-all capitalize ${tab() === t ? 'bg-emerald-500 text-white' : 'text-slate-400 hover:text-white'}`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {/* ── Tab content (scrollable) ────────────────────────────────── */}
      <div class="flex-1 overflow-y-auto px-6 min-h-0">
        {/* Stats tab */}
        <Show when={tab() === 'stats'}>
          <Show
            when={props.isSynced}
            fallback={
              <div class="text-center py-16 bg-slate-800/40 rounded-2xl border border-dashed border-slate-700">
                <div class="text-4xl mb-3">📊</div>
                <p class="text-white font-bold mb-1">
                  Stats available after saving
                </p>
                <p class="text-slate-400 text-sm">
                  Save this round to the server to see
                  <br />
                  your performance breakdown.
                </p>
              </div>
            }
          >
            <Show when={roundStats.loading}>
              <StatsSkeleton />
            </Show>
            <Show when={!roundStats.loading && roundStats()}>
              <StatsTab stats={roundStats()!} />
            </Show>
            <Show when={!roundStats.loading && roundStats.error}>
              <div class="text-center py-12 text-slate-400 text-sm">
                Failed to load stats. Try again later.
              </div>
            </Show>
          </Show>
        </Show>

        {/* Scorecard tab */}
        <Show when={tab() === 'scorecard'}>
          <div class="space-y-2 pb-2">
            <For each={props.holes}>
              {(h) => {
                const diff = h.score - h.par;
                const scoreClass =
                  diff < 0
                    ? 'text-emerald-400 font-bold'
                    : diff > 0
                      ? 'text-slate-300'
                      : 'text-white';
                return (
                  <div
                    class="flex justify-between items-center p-3 rounded-xl bg-slate-800/60 border border-white/5 cursor-pointer hover:bg-slate-700/60 transition-colors"
                    onClick={() => props.onHoleClick?.(h.holeNumber)}
                  >
                    <div class="flex items-center gap-3">
                      <div class="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center text-xs font-bold text-slate-400">
                        {h.holeNumber}
                      </div>
                      <div class="text-xs text-slate-500">Par {h.par}</div>
                    </div>
                    <div class="flex items-center gap-3">
                      <Show when={h.girStatus}>
                        <span class="text-[10px] px-1.5 py-0.5 rounded bg-slate-700 text-slate-400 uppercase">
                          {h.girStatus === 'hit' ? 'GIR' : h.girStatus}
                        </span>
                      </Show>
                      <Show when={h.chips != null && h.chips! > 0}>
                        <span class="text-[10px] text-slate-500">
                          {h.chips}c
                        </span>
                      </Show>
                      <Show when={h.putts !== undefined}>
                        <span class="text-[10px] text-slate-500">
                          {h.putts}p
                        </span>
                      </Show>
                      <span class={`text-lg ${scoreClass}`}>{h.score}</span>
                      <svg
                        class="w-4 h-4 text-slate-600"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          stroke-linecap="round"
                          stroke-linejoin="round"
                          stroke-width="2"
                          d="M9 5l7 7-7 7"
                        />
                      </svg>
                    </div>
                  </div>
                );
              }}
            </For>
          </div>
        </Show>
      </div>

      {/* ── Actions (always visible) ─────────────────────────────────── */}
      <div class="px-6 pb-6 pt-3 space-y-3 shrink-0">
        <Show when={props.showSaveAsCourse && props.onSaveAsCourse}>
          <button
            onClick={props.onSaveAsCourse}
            class="w-full bg-blue-600 hover:bg-blue-500 text-white p-4 rounded-xl font-bold text-lg shadow-lg active:scale-[0.98] transition-all flex items-center justify-center gap-2"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              class="h-5 w-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4"
              />
            </svg>
            Save as Course
          </button>
        </Show>

        <Show
          when={props.isSynced}
          fallback={
            <button
              onClick={props.onSave}
              disabled={props.loading}
              class="w-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-white p-4 rounded-xl font-bold text-lg shadow-lg shadow-emerald-900/40 active:scale-[0.98] transition-all flex items-center justify-center gap-2"
            >
              <Show
                when={props.loading}
                fallback={
                  <>
                    <svg
                      xmlns="http://www.w3.org/2000/svg"
                      class="h-5 w-5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                    >
                      <path
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        stroke-width="2"
                        d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                      />
                    </svg>
                    Save Round
                  </>
                }
              >
                <svg
                  class="animate-spin h-5 w-5"
                  xmlns="http://www.w3.org/2000/svg"
                  fill="none"
                  viewBox="0 0 24 24"
                >
                  <circle
                    class="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    stroke-width="4"
                  />
                  <path
                    class="opacity-75"
                    fill="currentColor"
                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                  />
                </svg>
                Saving…
              </Show>
            </button>
          }
        >
          <button
            onClick={props.onDashboard}
            class="w-full bg-slate-700 hover:bg-slate-600 text-white p-4 rounded-xl font-bold text-lg shadow-lg active:scale-[0.98] transition-all flex items-center justify-center gap-2"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              class="h-5 w-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"
              />
            </svg>
            Dashboard
          </button>
        </Show>
      </div>
    </div>
  );
}
