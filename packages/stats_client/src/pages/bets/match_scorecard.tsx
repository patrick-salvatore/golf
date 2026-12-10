import { For, Show } from 'solid-js';
import {
  computeEffectiveHandicaps,
  defaultHoleMeta,
  formatAmount,
  strokesOnHole,
  type BetMatch,
  type HoleScoreEntry,
} from '~/bets/engine';
import { Card, ScoreGlyph, TeamBadge } from '~/components/ui';

interface MatchScorecardProps {
  match: BetMatch;
  holeScores: Record<number, Record<number, HoleScoreEntry>>;
  netByPlayer: Record<number, number>;
  currentHole: number;
  onSelectHole: (holeNumber: number) => void;
}

export default function MatchScorecard(props: MatchScorecardProps) {
  const holeMeta = () =>
    props.match.holeMeta.length > 0
      ? props.match.holeMeta
      : defaultHoleMeta(props.match.holesCount);

  const effHcp = () =>
    computeEffectiveHandicaps(props.match.players, 'net', props.match.settings);

  const parFor = (h: number) => holeMeta().find((x) => x.holeNumber === h)?.par ?? 4;

  const nines = () => {
    const count = props.match.holesCount;
    const segments: Array<{ label: string; holes: number[] }> = [];
    segments.push({
      label: 'OUT',
      holes: Array.from({ length: Math.min(9, count) }, (_, i) => i + 1),
    });
    if (count > 9) {
      segments.push({
        label: 'IN',
        holes: Array.from({ length: Math.min(9, count - 9) }, (_, i) => i + 10),
      });
    }
    if (count > 18) {
      segments.push({
        label: 'EXT',
        holes: Array.from({ length: count - 18 }, (_, i) => i + 19),
      });
    }
    return segments;
  };

  const sumPar = (holes: number[]) => holes.reduce((acc, h) => acc + parFor(h), 0);

  const sumGross = (playerId: number, holes: number[]) => {
    let total = 0;
    let played = 0;
    for (const h of holes) {
      const g = props.holeScores[h]?.[playerId]?.gross;
      if (g !== undefined) {
        total += g;
        played++;
      }
    }
    return played > 0 ? total : null;
  };

  const totalGross = (playerId: number) => {
    const all = Array.from({ length: props.match.holesCount }, (_, i) => i + 1);
    return sumGross(playerId, all);
  };

  return (
    <div class="space-y-4">
      <For each={nines()}>
        {(seg) => (
          <Card padding="none" class="overflow-x-auto">
            <div class="min-w-max">
              {/* Hole Row */}
              <div class="flex items-center border-b border-ch-border bg-ch-inset/80">
                <div class="w-28 shrink-0 px-3 py-2 text-[10px] font-black uppercase tracking-wider text-ch-muted sticky left-0 bg-ch-inset z-10">
                  Hole
                </div>
                <For each={seg.holes}>
                  {(h) => (
                    <button
                      type="button"
                      onClick={() => props.onSelectHole(h)}
                      class={`w-9 shrink-0 py-2 text-center font-score text-xs font-extrabold cursor-pointer ${
                        h === props.currentHole
                          ? 'bg-ch-gold/20 text-ch-gold'
                          : 'text-ch-muted hover:text-ch-ink'
                      }`}
                    >
                      {h}
                    </button>
                  )}
                </For>
                <div class="w-12 shrink-0 py-2 text-center text-[10px] font-black uppercase text-ch-gold">
                  {seg.label}
                </div>
              </div>

              {/* Par Row */}
              <div class="flex items-center border-b border-ch-border/60 bg-ch-inset/40">
                <div class="w-28 shrink-0 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-ch-subtle sticky left-0 bg-ch-surface z-10">
                  Par
                </div>
                <For each={seg.holes}>
                  {(h) => (
                    <div
                      onClick={() => props.onSelectHole(h)}
                      class={`w-9 shrink-0 py-1.5 text-center font-score text-xs text-ch-muted cursor-pointer ${
                        h === props.currentHole ? 'bg-ch-gold/10' : ''
                      }`}
                    >
                      {parFor(h)}
                    </div>
                  )}
                </For>
                <div class="w-12 shrink-0 py-1.5 text-center font-score text-xs font-bold text-ch-muted">
                  {sumPar(seg.holes)}
                </div>
              </div>

              {/* Player Rows */}
              <For each={props.match.players}>
                {(p, pIdx) => {
                  const segTotal = () => sumGross(p.id, seg.holes);
                  return (
                    <div
                      class={`flex items-center ${
                        pIdx() < props.match.players.length - 1 ? 'border-b border-ch-border/50' : ''
                      }`}
                    >
                      <div class="w-28 shrink-0 px-3 py-2 flex items-center gap-1.5 sticky left-0 bg-ch-surface z-10 border-r border-ch-border/40">
                        <Show when={p.teamId}>
                          <TeamBadge teamId={p.teamId} />
                        </Show>
                        <span class="font-display font-bold text-xs text-ch-ink truncate">
                          {p.displayName}
                        </span>
                      </div>
                      <For each={seg.holes}>
                        {(h) => {
                          const score = () => props.holeScores[h]?.[p.id]?.gross;
                          const pops = () => strokesOnHole(effHcp()[p.id] || 0, h, holeMeta());
                          return (
                            <div
                              onClick={() => props.onSelectHole(h)}
                              class={`w-9 shrink-0 py-1.5 flex flex-col items-center justify-center cursor-pointer relative ${
                                h === props.currentHole ? 'bg-ch-gold/10' : ''
                              }`}
                            >
                              <ScoreGlyph score={score()} par={parFor(h)} size="sm" />
                              <Show when={pops() > 0}>
                                <span class="text-[8px] leading-none text-ch-turf font-black mt-0.5">
                                  {'•'.repeat(Math.min(2, pops()))}
                                </span>
                              </Show>
                            </div>
                          );
                        }}
                      </For>
                      <div class="w-12 shrink-0 py-2 text-center font-score text-sm font-extrabold text-ch-ink">
                        {segTotal() ?? '—'}
                      </div>
                    </div>
                  );
                }}
              </For>
            </div>
          </Card>
        )}
      </For>

      {/* Round Totals Summary Strip */}
      <Card padding="sm" class="space-y-2">
        <div class="text-[10px] font-black uppercase tracking-widest text-ch-muted px-1">
          Totals (Tap any hole above to edit)
        </div>
        <div class="space-y-1.5">
          <For each={props.match.players}>
            {(p) => {
              const tot = () => totalGross(p.id);
              const net = () => props.netByPlayer[p.id] || 0;
              return (
                <div class="flex items-center justify-between px-3 py-2 rounded-xl bg-ch-inset border border-ch-border text-xs">
                  <div class="flex items-center gap-2">
                    <Show when={p.teamId}>
                      <TeamBadge teamId={p.teamId} />
                    </Show>
                    <span class="font-display font-bold text-ch-ink">{p.displayName}</span>
                    <span class="text-[11px] text-ch-muted">HCP {p.handicap}</span>
                  </div>
                  <div class="flex items-center gap-3 font-score">
                    <span class="font-extrabold text-ch-ink">
                      {tot() !== null ? `${tot()} gross` : '—'}
                    </span>
                    <span
                      class={`font-extrabold ${
                        net() > 0
                          ? 'text-ch-turf'
                          : net() < 0
                            ? 'text-ch-coral'
                            : 'text-ch-muted'
                      }`}
                    >
                      {formatAmount(net(), props.match.stakeSymbol)}
                    </span>
                  </div>
                </div>
              );
            }}
          </For>
        </div>
      </Card>

      {/* Score Legend */}
      <div class="flex items-center justify-center gap-3.5 flex-wrap pt-1">
        {[
          { score: 2, par: 4, label: 'Eagle' },
          { score: 3, par: 4, label: 'Birdie' },
          { score: 4, par: 4, label: 'Par' },
          { score: 5, par: 4, label: 'Bogey' },
          { score: 6, par: 4, label: 'Double+' },
        ].map((item) => (
          <div class="flex items-center gap-1">
            <ScoreGlyph score={item.score} par={item.par} size="sm" />
            <span class="text-[10px] font-bold text-ch-muted">{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
