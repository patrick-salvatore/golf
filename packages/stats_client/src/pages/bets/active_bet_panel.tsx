import { For, Show } from 'solid-js';
import {
  formatAmount,
  formatUnsignedAmount,
  GAME_CATALOG_MAP,
  type BetGame,
  type BetMatch,
  type BetSideBet,
  type GameEvaluation,
  type SideBetEvaluation,
} from '~/bets/engine';
import {
  Badge,
  Button,
  Card,
  LeaderboardRow,
  SectionHeader,
} from '~/components/ui';

interface ActiveBetPanelProps {
  match: BetMatch;
  isAdmin?: boolean;
  selectedGame?: { game: BetGame; evaluation: GameEvaluation } | null;
  selectedSideBet?: { sideBet: BetSideBet; evaluation: SideBetEvaluation } | null;
  onUpdateSideBet?: (sideBetId: number, attrs: Record<string, any>) => Promise<void>;
  onVoidGame?: (game: BetGame) => void;
  onVoidSideBet?: (sideBet: BetSideBet) => void;
}

export default function ActiveBetPanel(props: ActiveBetPanelProps) {
  const playerName = (id: number) =>
    props.match.players.find((p) => p.id === id)?.displayName || 'Player';

  return (
    <>
      {/* ── INLINE PANEL FOR SELECTED GAME / SUB-MATCH ────────────────── */}
      <Show when={props.selectedGame}>
        {(sg) => {
          const game = () => sg().game;
          const ev = () => sg().evaluation;
          const participants = () =>
            game().participantIds.length > 0
              ? props.match.players.filter((p) => game().participantIds.includes(p.id))
              : props.match.players;

          const stakeLabel = () => {
            const cfg = game().config;
            const sym = props.match.stakeSymbol;
            if (game().gameType === 'nassau') {
              const f = cfg.frontStake ?? cfg.stake ?? 1;
              const b = cfg.backStake ?? cfg.stake ?? 1;
              const o = cfg.overallStake ?? cfg.stake ?? 1;
              const suffix = cfg.matchPayoutMode === 'per_hole' ? ' / hole' : '';
              return `${formatUnsignedAmount(f, sym)} / ${formatUnsignedAmount(b, sym)} / ${formatUnsignedAmount(o, sym)}${suffix}`;
            }
            if (game().gameType === 'match_play' || game().gameType === 'best_ball' || game().gameType === 'sixes') {
              return cfg.matchPayoutMode === 'per_hole'
                ? `${formatUnsignedAmount(cfg.stake ?? 1, sym)} / hole`
                : `${formatUnsignedAmount(cfg.stake ?? 1, sym)} overall`;
            }
            return `${formatUnsignedAmount(cfg.stake ?? 1, sym)} base`;
          };

          const configTags = () => {
            const cfg = game().config;
            const tags: string[] = [stakeLabel(), `Holes ${game().startHole}–${game().endHole}`];
            if (cfg.scoringMode) tags.push(cfg.scoringMode.toUpperCase());
            if (cfg.autoPressAt && cfg.autoPressAt > 0) tags.push(`Auto-Press @ ${cfg.autoPressAt} DN`);
            if (game().gameType === 'skins') {
              if (cfg.carryovers !== false) tags.push('Carryovers');
              if (cfg.backNineDouble) tags.push('Back-9 2x');
            }
            if (cfg.birdieStake !== undefined) {
              tags.push(`🐦 ${formatUnsignedAmount(cfg.birdieStake, props.match.stakeSymbol)}`);
            }
            if (cfg.eagleStake !== undefined) {
              tags.push(`🦅 ${formatUnsignedAmount(cfg.eagleStake, props.match.stakeSymbol)}`);
            }
            if (game().gameType === 'vegas' && cfg.birdieFlip !== false) tags.push('Birdie Flip');
            if (game().gameType === 'snake') tags.push(`${cfg.snakeMode || 'escalating'}`);
            return tags;
          };

          const playerSubtitle = (pid: number) => {
            const extra = ev().extra || {};
            if (extra.skinsWonByPlayer) {
              const s = extra.skinsWonByPlayer[pid] || 0;
              return `${s} skin${s === 1 ? '' : 's'} won`;
            }
            if (extra.dotsByPlayer) {
              const d = extra.dotsByPlayer[pid] || 0;
              return `${d} dot${d === 1 ? '' : 's'}`;
            }
            if (extra.pointsByPlayer) {
              const pts = extra.pointsByPlayer[pid] || 0;
              if (extra.quotas?.[pid] !== undefined) {
                return `${pts} pts (Quota ${extra.quotas[pid]})`;
              }
              return `${pts} pts`;
            }
            if (extra.snakeHolderId === pid) {
              return `🐍 Holding Snake (${extra.threePuttCount || 0} 3-putts)`;
            }
            if (extra.rabbitHolderId === pid) {
              return '🐇 Holding Rabbit';
            }
            const p = props.match.players.find((x) => x.id === pid);
            return p ? `HCP ${p.handicap}${p.teamId ? ` · Team ${p.teamId}` : ''}` : '';
          };

          const gameEvents = () =>
            (props.match.events || []).filter(
              (e) =>
                (e.eventType === 'press' ||
                  e.eventType === 'double' ||
                  e.eventType === 'hammer_throw' ||
                  e.eventType === 'hammer_response') &&
                Number(e.payload?.gameId) === game().id,
            );

          return (
            <Card
              tone={game().isSideBet ? 'turf' : 'gold'}
              padding="md"
              class="space-y-3 animate-ch-pop"
            >
              {/* Header & Rule Tags */}
              <div class="space-y-1.5">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <div
                      class={`text-[10px] font-black uppercase tracking-widest ${
                        game().isSideBet ? 'text-ch-turf' : 'text-ch-gold'
                      }`}
                    >
                      {game().isSideBet ? '↳ Active Side Game' : '🏆 Active Bet'}
                    </div>
                    <h2 class="font-display text-lg font-extrabold text-ch-ink leading-tight">
                      {game().name}
                    </h2>
                  </div>
                  <Badge tone={game().isSideBet ? 'turf' : 'gold'} size="sm">
                    {ev().statusBadge}
                  </Badge>
                </div>

                <div class="flex flex-wrap gap-1">
                  <For each={configTags()}>
                    {(tag) => (
                      <Badge tone="surface" size="xs">
                        {tag}
                      </Badge>
                    )}
                  </For>
                </div>
              </div>

              {/* Segments & Active Presses (Nassau / Match Play / Sixes / Best Ball) */}
              <Show when={ev().segments.length > 0}>
                <div class="space-y-1.5">
                  <SectionHeader
                    title={`Matches & Presses (${ev().segments.length})`}
                    tone="gold"
                  />
                  <div class="space-y-1.5">
                    <For each={ev().segments}>
                      {(seg) => (
                        <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-ch-inset border border-ch-border">
                          <div class="min-w-0">
                            <div class="flex items-center gap-1.5 flex-wrap">
                              <span class="font-display font-extrabold text-xs text-ch-ink">
                                {seg.isPress ? '⚡ ' : ''}
                                {seg.label}
                              </span>
                              <Show when={seg.isAutoPress}>
                                <Badge tone="gold" size="xs">Auto</Badge>
                              </Show>
                              <Show when={seg.multiplier > 1}>
                                <Badge tone="coral" size="xs">🔥 {seg.multiplier}x</Badge>
                              </Show>
                              <Show when={seg.isDormie}>
                                <Badge tone="coral" size="xs">DORMIE</Badge>
                              </Show>
                            </div>
                            <div class="text-[11px] text-ch-muted">
                              Holes {seg.startHole}–{seg.endHole} ·{' '}
                              {formatUnsignedAmount(seg.stake, props.match.stakeSymbol)}
                              {seg.holesRemaining > 0 ? ` · ${seg.holesRemaining} left` : ' · Final'}
                            </div>
                          </div>
                          <Badge
                            tone={seg.isClosedOut ? 'turf' : seg.margin > 0 ? 'gold' : 'muted'}
                            size="xs"
                          >
                            {seg.statusText}
                          </Badge>
                        </div>
                      )}
                    </For>
                  </div>
                </div>
              </Show>

              {/* Carried Skins Pot */}
              <Show when={ev().extra?.carriedSkins > 0}>
                <div class="flex items-center justify-between p-2.5 rounded-xl bg-ch-gold/15 border border-ch-gold/40">
                  <span class="text-xs font-display font-extrabold text-ch-gold">
                    🔥 Carried Pot Live
                  </span>
                  <Badge tone="gold" size="xs" mono>
                    {ev().extra!.carriedSkins} skin{ev().extra!.carriedSkins > 1 ? 's' : ''} (
                    {formatUnsignedAmount(
                      ev().extra!.carriedSkins * (game().config.stake || 1),
                      props.match.stakeSymbol,
                    )}
                    /player)
                  </Badge>
                </div>
              </Show>

              {/* Standings for THIS Bet */}
              <div class="space-y-1.5">
                <SectionHeader title="Standings" tone="turf" />
                <div class="space-y-1.5">
                  <For
                    each={[...participants()].sort(
                      (a, b) => (ev().netByPlayer[b.id] || 0) - (ev().netByPlayer[a.id] || 0),
                    )}
                  >
                    {(p, idx) => (
                      <LeaderboardRow
                        rank={idx() + 1}
                        name={p.displayName}
                        subtitle={playerSubtitle(p.id)}
                        valueText={formatAmount(ev().netByPlayer[p.id] || 0, props.match.stakeSymbol)}
                        numericValue={ev().netByPlayer[p.id] || 0}
                      />
                    )}
                  </For>
                </div>
              </div>

              {/* Active Escalations / Details for THIS Bet */}
              <Show when={gameEvents().length > 0}>
                <div class="space-y-1">
                  <SectionHeader title="Presses, Doubles & Hammers" tone="azalea" />
                  <div class="p-2.5 rounded-xl bg-ch-inset border border-ch-border space-y-1">
                    <For each={gameEvents()}>
                      {(ge) => (
                        <div class="text-xs text-ch-ink flex items-center gap-1.5">
                          <span>
                            {ge.eventType === 'press'
                              ? '⚡'
                              : ge.eventType === 'double'
                                ? '🔥'
                                : '🔨'}
                          </span>
                          <span>
                            Hole #{ge.holeNumber || ge.payload?.startHole}:{' '}
                            <strong>{playerName(ge.actorPlayerId || 0)}</strong>{' '}
                            {ge.eventType === 'press'
                              ? ge.payload?.isAirPress
                                ? 'called Air Press'
                                : 'called Press'
                              : ge.eventType === 'double'
                                ? `doubled (${ge.payload?.factor || 2}x)`
                                : ge.eventType === 'hammer_throw'
                                  ? `threw Hammer (${ge.payload?.proposedMultiplier || 2}x)`
                                  : ge.payload?.accepted
                                    ? 'accepted Hammer'
                                    : 'folded to Hammer'}
                          </span>
                        </div>
                      )}
                    </For>
                  </div>
                </div>
              </Show>

              <Show when={ev().details.length > 0 && ev().segments.length === 0}>
                <div class="space-y-1">
                  <SectionHeader title="Breakdown" />
                  <div class="p-2.5 rounded-xl bg-ch-inset border border-ch-border space-y-1 max-h-32 overflow-y-auto">
                    <For each={ev().details}>
                      {(line) => <div class="text-[11px] text-ch-muted">{line}</div>}
                    </For>
                  </div>
                </div>
              </Show>

              <Show when={GAME_CATALOG_MAP[game().gameType]?.tagline && ev().details.length === 0 && ev().segments.length === 0}>
                <p class="text-[11px] text-ch-muted">
                  {GAME_CATALOG_MAP[game().gameType].tagline}
                </p>
              </Show>

              {/* Admin-only Single Bet Void (active matches only) */}
              <Show
                when={
                  props.isAdmin &&
                  props.match.status !== 'completed' &&
                  props.match.status !== 'voided' &&
                  !game().voidedAt &&
                  props.onVoidGame
                }
              >
                <div class="pt-2 border-t border-ch-border/70 flex justify-end">
                  <Button
                    variant="ghost"
                    size="xs"
                    class="text-ch-coral"
                    onClick={() => props.onVoidGame?.(game())}
                  >
                    🚫 Void This Bet ($0)
                  </Button>
                </div>
              </Show>
            </Card>
          );
        }}
      </Show>

      {/* ── INLINE PANEL FOR SELECTED THROW-IN SIDE BET ───────────────── */}
      <Show when={!props.selectedGame && props.selectedSideBet}>
        {(ssb) => {
          const sb = () => ssb().sideBet;
          const ev = () => ssb().evaluation;
          const participantIds = () =>
            Array.from(
              new Set([
                sb().proposerPlayerId,
                ...sb()
                  .takers.filter((t) => t.status === 'accepted')
                  .map((t) => t.playerId),
              ]),
            );
          const parentGame = () =>
            props.match.games.find((g) => g.id === sb().parentGameId);

          return (
            <Card tone="azalea" padding="md" class="space-y-3 animate-ch-pop">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <div class="text-[10px] font-black uppercase tracking-widest text-ch-azalea">
                    🎲 Side Bet · {ev().holeLabel}
                  </div>
                  <h2 class="font-display text-lg font-extrabold text-ch-ink leading-tight">
                    {sb().title}
                  </h2>
                </div>
                <Badge tone="azalea" size="sm">
                  {ev().summaryText}
                </Badge>
              </div>

              <div class="flex flex-wrap gap-1.5">
                <Badge tone="gold" size="xs" mono>
                  {formatUnsignedAmount(sb().stake * (sb().multiplier || 1), props.match.stakeSymbol)}
                </Badge>
                <Show when={sb().oddsNum !== 1 || sb().oddsDen !== 1}>
                  <Badge tone="gold" size="xs" mono>
                    {sb().oddsNum}:{sb().oddsDen} odds
                  </Badge>
                </Show>
                <Show when={(sb().multiplier || 1) > 1}>
                  <Badge tone="coral" size="xs">🔥 {sb().multiplier}x Doubled</Badge>
                </Show>
                <Show when={sb().autoResolveRule}>
                  <Badge tone="turf" size="xs">Auto-Scored</Badge>
                </Show>
                <Show when={parentGame()}>
                  {(pg) => <Badge tone="surface" size="xs">Under {pg().name}</Badge>}
                </Show>
              </div>

              <div class="p-2.5 rounded-xl bg-ch-inset border border-ch-border space-y-1 text-xs">
                <div class="flex justify-between">
                  <span class="text-ch-muted">Thrown By</span>
                  <span class="font-display font-bold text-ch-ink">
                    {playerName(sb().proposerPlayerId)}
                  </span>
                </div>
                <div class="flex justify-between">
                  <span class="text-ch-muted">Takers</span>
                  <span class="font-display font-bold text-ch-ink">
                    {sb().takers.map((t) => playerName(t.playerId)).join(', ') || 'None'}
                  </span>
                </div>
              </div>

              <Show when={ev().status === 'resolved'}>
                <div class="space-y-1.5">
                  <SectionHeader title="Payout Breakdown" tone="turf" />
                  <For each={participantIds()}>
                    {(pid, idx) => (
                      <LeaderboardRow
                        rank={idx() + 1}
                        name={playerName(pid)}
                        valueText={formatAmount(ev().netByPlayer[pid] || 0, props.match.stakeSymbol)}
                        numericValue={ev().netByPlayer[pid] || 0}
                      />
                    )}
                  </For>
                </div>
              </Show>

              <Show when={ev().status === 'active' || ev().status === 'proposed'}>
                <div class="space-y-2.5 pt-2 border-t border-ch-border">
                  <div class="flex items-center justify-between">
                    <span class="text-[11px] font-bold text-ch-muted">
                      {sb().autoResolveRule ? 'Auto-resolves from scorecard' : 'Tap Winner to Settle:'}
                    </span>
                    <Button
                      variant="coral"
                      size="xs"
                      onClick={() =>
                        props.onUpdateSideBet?.(sb().id, {
                          multiplier: Math.min(8, (sb().multiplier || 1) * 2),
                        })
                      }
                    >
                      🔥 2x Double
                    </Button>
                  </div>

                  <Show when={!sb().autoResolveRule}>
                    <div class="flex flex-wrap gap-1.5">
                      <For each={participantIds()}>
                        {(pid) => (
                          <Button
                            variant="turf"
                            size="xs"
                            onClick={() =>
                              props.onUpdateSideBet?.(sb().id, {
                                status: 'resolved',
                                winner_player_ids: [pid],
                              })
                            }
                          >
                            🏆 {playerName(pid)} Won
                          </Button>
                        )}
                      </For>
                      <Button
                        variant="surface"
                        size="xs"
                        onClick={() =>
                          props.onUpdateSideBet?.(sb().id, {
                            status: 'pushed',
                            winner_player_ids: [],
                          })
                        }
                      >
                        Push
                      </Button>
                    </div>
                  </Show>

                  <Show when={props.isAdmin && props.onVoidSideBet}>
                    <div class="pt-1 flex justify-end">
                      <Button
                        variant="ghost"
                        size="xs"
                        class="text-ch-coral"
                        onClick={() => props.onVoidSideBet?.(sb())}
                      >
                        🚫 Void Side Bet ($0)
                      </Button>
                    </div>
                  </Show>
                </div>
              </Show>
            </Card>
          );
        }}
      </Show>
    </>
  );
}
