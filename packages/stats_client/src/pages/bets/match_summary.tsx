import { createMemo, createSignal, For, onMount, Show } from 'solid-js';
import { useNavigate, useParams } from '@solidjs/router';
import { useAuth } from '~/context/auth_provider';
import { BetsStore } from '~/bets/bets_store';
import type { StoredBetMatch } from '~/bets/bets_db';
import { showAlert } from '~/lib/dialog';
import VoidModal from './void_modal';
import {
  evaluateMatch,
  formatAmount,
  formatShareableSummary,
  formatUnsignedAmount,
  type BetGame,
  type BetSideBet,
  type GameEvaluation,
  type SideBetEvaluation,
} from '~/bets/engine';
import {
  ActionRow,
  AlertBanner,
  AwardCard,
  Badge,
  Button,
  ButtonLink,
  Card,
  LeaderboardRow,
  PageHeader,
  PageShell,
  SectionHeader,
  SegmentedTabs,
} from '~/components/ui';
import MatchScorecard from './match_scorecard';

export default function MatchSummary() {
  const params = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [match, setMatch] = createSignal<StoredBetMatch | null>(null);
  const [viewMode, setViewMode] = createSignal<'main' | 'side'>('main');
  const [copied, setCopied] = createSignal(false);
  const [extending, setExtending] = createSignal(false);
  const [showScorecard, setShowScorecard] = createSignal(false);
  const [showVoidModal, setShowVoidModal] = createSignal(false);

  onMount(async () => {
    const local = await BetsStore.getByLocalOrServerId(Number(params.id));
    if (local) {
      setMatch(local);
      const fresh = await BetsStore.refreshMatch(local);
      setMatch(fresh);
    }
  });

  const evaluation = createMemo(() => {
    const m = match();
    return m ? evaluateMatch(m) : null;
  });

  const activeLedger = createMemo(() => {
    const ev = evaluation();
    if (!ev) return null;
    return viewMode() === 'side' ? ev.sideOnly : ev.mainOnly;
  });

  const handleCopySummary = async () => {
    const m = match();
    const ev = evaluation();
    if (!m || !ev) return;
    try {
      await navigator.clipboard.writeText(formatShareableSummary(m, ev));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // ignore
    }
  };

  const handleExtend = async (
    type: 'playoff' | 'back_nine' | 'rematch' | 'double_rematch',
  ) => {
    const m = match();
    if (!m?.id) return;
    setExtending(true);
    try {
      let attrs: Record<string, any>;
      if (type === 'playoff') {
        attrs = { extension_type: 'playoff', extra_holes: 1 };
      } else if (type === 'back_nine') {
        attrs = { extension_type: 'back_nine', add_back_nine_game: true };
      } else if (type === 'double_rematch') {
        attrs = {
          extension_type: 'rematch',
          stake_multiplier: 2,
          name: `${m.name} — Double or Nothing (2x)`,
          create_series: true,
        };
      } else {
        attrs = {
          extension_type: 'rematch',
          stake_multiplier: 1,
          name: `${m.name} — Rematch`,
          create_series: true,
        };
      }
      const next = await BetsStore.extendMatch(m.id, attrs);
      if (next?.id) {
        navigate(`/bets/${next.id}`);
      }
    } finally {
      setExtending(false);
    }
  };

  const summaryData = createMemo(() => {
    const m = match();
    const ev = evaluation();
    const ledger = activeLedger();
    if (!m || !ev || !ledger) return null;
    return { m, ev, ledger };
  });

  return (
    <PageShell>
      <Show
        when={summaryData()}
        fallback={
          <div class="text-center py-20 text-ch-muted font-display font-bold">
            Loading 19th-Hole Summary...
          </div>
        }
      >
        {(data) => {
          const m = data().m;
          const ev = data().ev;
          const hasSideAction =
            ev.gameEvaluations.some((g) => g.isSideBet) ||
            ev.sideBetEvaluations.some((sb) => sb.status !== 'cancelled');
          const effectiveMode: 'main' | 'side' = hasSideAction ? viewMode() : 'main';
          const ledger = effectiveMode === 'side' ? ev.sideOnly : ev.mainOnly;

          const playerName = (id: number) =>
            m.players.find((p) => p.id === id)?.displayName || 'Player';

          const grossForPlayer = (pid: number) => {
            let sum = 0;
            let count = 0;
            for (const row of Object.values(ev.holeScores)) {
              const g = row?.[pid]?.gross;
              if (g !== undefined) {
                sum += g;
                count++;
              }
            }
            return count > 0 ? `${sum} gross (${count}H)` : `HCP ${m.players.find((p) => p.id === pid)?.handicap ?? 0}`;
          };

          const mainGames = () =>
            ev.gameEvaluations
              .filter((g) => !g.isSideBet)
              .map((ge) => ({ ge, game: m.games.find((x) => x.id === ge.gameId) }))
              .filter((x): x is { ge: GameEvaluation; game: BetGame } => Boolean(x.game));

          const sideGames = () =>
            ev.gameEvaluations
              .filter((g) => g.isSideBet)
              .map((ge) => ({ ge, game: m.games.find((x) => x.id === ge.gameId) }))
              .filter((x): x is { ge: GameEvaluation; game: BetGame } => Boolean(x.game));

          const sideBets = () =>
            ev.sideBetEvaluations
              .filter((sbe) => sbe.status !== 'cancelled')
              .map((sbe) => ({ sbe, sb: m.sideBets.find((x) => x.id === sbe.sideBetId) }))
              .filter((x): x is { sbe: SideBetEvaluation; sb: BetSideBet } => Boolean(x.sb));

          const showMainSection = () => effectiveMode === 'main';
          const showSideSection = () => hasSideAction && effectiveMode === 'side';

          const isCreator = () => {
            const u = user();
            if (!u) return false;
            if (m.createdByUsername && u.username && m.createdByUsername === u.username) return true;
            const myId = u.serverId ?? u.id;
            if (m.createdByUserId && myId && m.createdByUserId === myId) return true;
            return !m.serverId;
          };

          const isVoided = () => m.status === 'voided' || Boolean(m.archivedAt);

          return (
            <>
              <PageHeader
                backHref="/bets/history"
                eyebrow={
                  isVoided()
                    ? '🚫 Voided · Slate Cleared'
                    : m.status === 'completed'
                      ? '🔒 Finalized · 19th-Hole Summary'
                      : '⛳ Live Match Summary'
                }
                eyebrowTone={isVoided() ? 'coral' : 'gold'}
                title={m.name}
                subtitle={`${m.courseName ? `${m.courseName} · ` : ''}${m.seriesName ? `🏆 ${m.seriesName} · ` : ''}${ev.holesCompleted}/${m.holesCount} holes${m.createdByDisplayName ? ` · 👑 ${m.createdByDisplayName}` : ''}`}
                rightSlot={
                  <div class="flex items-center gap-1.5">
                    <Show when={m.status !== 'completed' && !isVoided()}>
                      <ButtonLink href={`/bets/${m.id}`} variant="gold" size="xs">
                        Resume →
                      </ButtonLink>
                    </Show>
                    <Show when={isCreator() && m.status !== 'completed' && !isVoided()}>
                      <Button
                        variant="surface"
                        size="xs"
                        class="text-ch-coral"
                        onClick={() => setShowVoidModal(true)}
                      >
                        🚫 Void
                      </Button>
                    </Show>
                  </div>
                }
              />

              <Show when={isVoided()}>
                <AlertBanner
                  tone="coral"
                  icon="🚫"
                  title="Match Voided — Slate Cleared ($0)"
                  description={
                    m.voidReason
                      ? `Voided by ${m.createdByDisplayName || 'Admin'}: "${m.voidReason}". All bets cleared to $0 and excluded from P&L history.`
                      : `Voided by ${m.createdByDisplayName || 'Admin'}. All bets cleared to $0 and excluded from P&L history.`
                  }
                />
              </Show>

              <VoidModal
                open={showVoidModal()}
                title={`Void "${m.name}"?`}
                description="This cancels every bet and side bet in this active match ($0 for everyone), revokes the join code, and moves it permanently to the Graveyard."
                onClose={() => setShowVoidModal(false)}
                onConfirm={async (reason) => {
                  try {
                    const updated = await BetsStore.voidMatch(m, reason);
                    if (updated) setMatch(updated);
                  } catch {
                    showAlert('Only the match creator (admin) can void an active match.', {
                      title: 'Cannot Void',
                      variant: 'error',
                    });
                  }
                }}
              />

              <Show when={hasSideAction}>
                <SegmentedTabs
                  value={viewMode()}
                  onChange={setViewMode}
                  tone={viewMode() === 'side' ? 'azalea' : 'gold'}
                  options={[
                    { value: 'main', label: 'Main' },
                    { value: 'side', label: '↳ Side Action' },
                  ]}
                />
              </Show>

              {/* ── 1. NET STANDINGS ──────────────────────────────────── */}
              <Card tone={effectiveMode === 'side' ? 'azalea' : 'gold'} padding="md" class="space-y-3">
                <SectionHeader
                  title={
                    effectiveMode === 'side'
                      ? 'Side Action Net Standings'
                      : 'Main Net Standings'
                  }
                  tone={effectiveMode === 'side' ? 'azalea' : 'gold'}
                  rightSlot={
                    <Button variant="surface" size="xs" onClick={handleCopySummary}>
                      {copied() ? '✓ Copied!' : '📋 Share'}
                    </Button>
                  }
                />
                <div class="space-y-2">
                  <For
                    each={[...m.players].sort(
                      (a, b) => (ledger.netByPlayer[b.id] || 0) - (ledger.netByPlayer[a.id] || 0),
                    )}
                  >
                    {(p, idx) => (
                      <LeaderboardRow
                        rank={idx() + 1}
                        name={p.displayName}
                        subtitle={`${grossForPlayer(p.id)} · HCP ${p.handicap}`}
                        valueText={formatAmount(ledger.netByPlayer[p.id] || 0, m.stakeSymbol)}
                        numericValue={ledger.netByPlayer[p.id] || 0}
                      />
                    )}
                  </For>
                </div>
              </Card>

              {/* ── 2. INDIVIDUAL MAIN BET BREAKDOWNS ─────────────────── */}
              <Show when={showMainSection() && mainGames().length > 0}>
                <div class="space-y-3">
                  <SectionHeader
                    title={`Match Breakdown (${mainGames().length})`}
                    tone="gold"
                  />
                  <For each={mainGames()}>
                    {({ game, ge }) => (
                      <GameBreakdownCard match={m} game={game} evaluation={ge} />
                    )}
                  </For>
                </div>
              </Show>

              {/* ── 3. INDIVIDUAL SIDE GAMES & THROW-IN SIDE BETS ─────── */}
              <Show when={showSideSection() && (sideGames().length > 0 || sideBets().length > 0)}>
                <div class="space-y-3">
                  <SectionHeader
                    title={`↳ Side Bets Underneath (${sideGames().length + sideBets().length})`}
                    tone="azalea"
                  />

                  <For each={sideGames()}>
                    {({ game, ge }) => (
                      <GameBreakdownCard match={m} game={game} evaluation={ge} />
                    )}
                  </For>

                  <For each={sideBets()}>
                    {({ sb, sbe }) => {
                      const participants = Array.from(
                        new Set([
                          sb.proposerPlayerId,
                          ...sb.takers.filter((t) => t.status === 'accepted').map((t) => t.playerId),
                        ]),
                      );
                      return (
                        <Card tone="azalea" padding="md" class="space-y-3">
                          <div class="flex items-start justify-between gap-2">
                            <div>
                              <div class="text-[10px] font-black uppercase tracking-widest text-ch-azalea">
                                🎲 Throw-In Side Bet · {sbe.holeLabel}
                              </div>
                              <h3 class="font-display text-base font-extrabold text-ch-ink">
                                {sb.title}
                              </h3>
                            </div>
                            <Badge tone="azalea" size="xs">{sbe.summaryText}</Badge>
                          </div>

                          <div class="flex flex-wrap gap-1.5">
                            <Badge tone="gold" size="xs" mono>
                              {formatUnsignedAmount(sb.stake * (sb.multiplier || 1), m.stakeSymbol)}
                            </Badge>
                            <Show when={sb.oddsNum !== 1 || sb.oddsDen !== 1}>
                              <Badge tone="gold" size="xs" mono>
                                {sb.oddsNum}:{sb.oddsDen} odds
                              </Badge>
                            </Show>
                            <Show when={(sb.multiplier || 1) > 1}>
                              <Badge tone="coral" size="xs">🔥 {sb.multiplier}x</Badge>
                            </Show>
                            <Badge tone="surface" size="xs">
                              {playerName(sb.proposerPlayerId)} vs{' '}
                              {sb.takers.map((t) => playerName(t.playerId)).join(', ')}
                            </Badge>
                          </div>

                          <Show when={sbe.status === 'resolved'}>
                            <div class="space-y-1.5 pt-2 border-t border-ch-border/60">
                              <For each={participants}>
                                {(pid) => {
                                  const amt = sbe.netByPlayer[pid] || 0;
                                  return (
                                    <div class="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-xl bg-ch-inset">
                                      <span class="font-display font-bold text-ch-ink">
                                        {playerName(pid)}
                                      </span>
                                      <span
                                        class={`font-score font-extrabold ${
                                          amt > 0
                                            ? 'text-ch-turf'
                                            : amt < 0
                                              ? 'text-ch-coral'
                                              : 'text-ch-muted'
                                        }`}
                                      >
                                        {formatAmount(amt, m.stakeSymbol)}
                                      </span>
                                    </div>
                                  );
                                }}
                              </For>
                            </div>
                          </Show>
                        </Card>
                      );
                    }}
                  </For>
                </div>
              </Show>

              {/* ── 4. FULL GROUP SCORECARD TOGGLE ────────────────────── */}
              <div class="space-y-3">
                <Button
                  variant="surface"
                  size="md"
                  fullWidth
                  onClick={() => setShowScorecard(!showScorecard())}
                >
                  📋 {showScorecard() ? 'Hide Full Scorecard' : 'View Full Group Scorecard'}
                </Button>
                <Show when={showScorecard()}>
                  <MatchScorecard
                    match={m}
                    holeScores={ev.holeScores}
                    netByPlayer={ev.combined.netByPlayer}
                    currentHole={0}
                    onSelectHole={() => {
                      if (m.status !== 'completed') navigate(`/bets/${m.id}`);
                    }}
                  />
                </Show>
              </div>

              {/* ── 5. SUPERLATIVE AWARDS ─────────────────────────────── */}
              <Show when={ev.awards.length > 0}>
                <div class="space-y-2.5">
                  <SectionHeader title="🏅 19th-Hole Awards" tone="gold" />
                  <div class="grid grid-cols-2 gap-2.5">
                    <For each={ev.awards}>
                      {(aw) => (
                        <AwardCard
                          emoji={aw.emoji}
                          title={aw.title}
                          playerName={aw.playerName}
                          subtitle={aw.subtitle}
                        />
                      )}
                    </For>
                  </div>
                </div>
              </Show>

              {/* ── 6. MATCH EXTENSIONS (ONLY WHEN COMPLETED) ─────────── */}
              <Show when={m.status === 'completed'}>
                <Card tone="gold" padding="md" class="space-y-3">
                  <div>
                    <div class="font-display font-extrabold text-base text-ch-gold">
                      🔁 Extend This Match
                    </div>
                    <p class="text-xs text-ch-muted mt-0.5">
                      Keep the momentum alive — play extra holes or spin up a linked rematch in a Series.
                    </p>
                  </div>

                  <div class="space-y-2">
                    <ActionRow
                      icon="🔁"
                      tone="turf"
                      title="Run It Back"
                      subtitle="Start a new rematch with the same crew, games & stakes in a Series"
                      badge="1x"
                      disabled={extending()}
                      onClick={() => handleExtend('rematch')}
                    />

                    <ActionRow
                      icon="🔥"
                      tone="gold"
                      title="Double or Nothing"
                      subtitle="Launch a linked rematch with every game's stake doubled"
                      badge="2x"
                      disabled={extending()}
                      onClick={() => handleExtend('double_rematch')}
                    />

                    <ActionRow
                      icon="➕"
                      tone="surface"
                      title="19th-Hole Playoff"
                      subtitle="Add a sudden-death extra hole onto this match"
                      badge={`Hole ${m.holesCount + 1}`}
                      disabled={extending()}
                      onClick={() => handleExtend('playoff')}
                    />

                    <Show when={m.holesCount <= 9}>
                      <ActionRow
                        icon="⛳"
                        tone="sky"
                        title="Extend to Back 9"
                        subtitle="Upgrade this 9-hole round into a full 18-hole match"
                        badge="18H"
                        disabled={extending()}
                        onClick={() => handleExtend('back_nine')}
                      />
                    </Show>
                  </div>
                </Card>
              </Show>
            </>
          );
        }}
      </Show>
    </PageShell>
  );
}

/* ── Descriptive Individual Game Breakdown Card ───────────────────────────── */

function GameBreakdownCard(props: {
  match: StoredBetMatch;
  game: BetGame;
  evaluation: GameEvaluation;
}) {
  const [showLog, setShowLog] = createSignal(false);

  const participants = () =>
    props.game.participantIds.length > 0
      ? props.match.players.filter((p) => props.game.participantIds.includes(p.id))
      : props.match.players;

  const stakeTag = () => {
    const cfg = props.game.config;
    const sym = props.match.stakeSymbol;
    if (props.game.gameType === 'nassau') {
      const f = cfg.frontStake ?? cfg.stake ?? 1;
      const b = cfg.backStake ?? cfg.stake ?? 1;
      const o = cfg.overallStake ?? cfg.stake ?? 1;
      const suffix = cfg.matchPayoutMode === 'per_hole' ? ' / hole' : '';
      return `${formatUnsignedAmount(f, sym)} · ${formatUnsignedAmount(b, sym)} · ${formatUnsignedAmount(o, sym)}${suffix}`;
    }
    if (props.game.gameType === 'match_play' || props.game.gameType === 'best_ball' || props.game.gameType === 'sixes') {
      return cfg.matchPayoutMode === 'per_hole'
        ? `${formatUnsignedAmount(cfg.stake ?? 1, sym)} / hole`
        : `${formatUnsignedAmount(cfg.stake ?? 1, sym)} overall`;
    }
    return `${formatUnsignedAmount(cfg.stake ?? 1, sym)} / unit`;
  };

  const playerNote = (pid: number) => {
    const extra = props.evaluation.extra || {};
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
      return extra.quotas?.[pid] !== undefined
        ? `${pts} pts (Quota ${extra.quotas[pid]})`
        : `${pts} pts`;
    }
    if (extra.snakeHolderId === pid) {
      return `🐍 Held Snake (${extra.threePuttCount || 0} 3-putts)`;
    }
    if (extra.rabbitHolderId === pid) {
      return '🐇 Held Rabbit';
    }
    return null;
  };

  const gameEvents = () =>
    (props.match.events || []).filter(
      (e) =>
        (e.eventType === 'press' ||
          e.eventType === 'double' ||
          e.eventType === 'hammer_throw' ||
          e.eventType === 'hammer_response') &&
        Number(e.payload?.gameId) === props.game.id,
    );

  const playerName = (id: number) =>
    props.match.players.find((p) => p.id === id)?.displayName || 'Player';

  return (
    <Card tone={props.game.isSideBet ? 'turf' : 'default'} padding="md" class="space-y-3">
      {/* Game Title & Rules Tags */}
      <div class="space-y-1.5">
        <div class="flex items-start justify-between gap-2">
          <div>
            <h3 class="font-display text-base font-extrabold text-ch-ink">
              {props.game.isSideBet ? '↳ ' : ''}
              {props.game.name}
            </h3>
            <div class="flex flex-wrap gap-1 mt-1">
              <Badge tone="surface" size="xs">{stakeTag()}</Badge>
              <Badge tone="surface" size="xs">
                Holes {props.game.startHole}–{props.game.endHole}
              </Badge>
              <Show when={props.game.config.scoringMode}>
                <Badge tone="surface" size="xs">
                  {props.game.config.scoringMode!.toUpperCase()}
                </Badge>
              </Show>
              <Show when={props.game.config.birdieStake !== undefined}>
                <Badge tone="turf" size="xs" mono>
                  🐦 {formatUnsignedAmount(props.game.config.birdieStake!, props.match.stakeSymbol)}
                </Badge>
              </Show>
              <Show when={props.game.config.eagleStake !== undefined}>
                <Badge tone="gold" size="xs" mono>
                  🦅 {formatUnsignedAmount(props.game.config.eagleStake!, props.match.stakeSymbol)}
                </Badge>
              </Show>
            </div>
          </div>
          <Badge tone={props.game.isSideBet ? 'turf' : 'gold'} size="xs">
            {props.evaluation.statusBadge}
          </Badge>
        </div>
      </div>

      {/* Segments & Presses Breakdown (Nassau / Match Play / Sixes / Best Ball) */}
      <Show when={props.evaluation.segments.length > 0}>
        <div class="space-y-1.5">
          <div class="text-[10px] font-black uppercase tracking-widest text-ch-muted">
            Segments &amp; Presses
          </div>
          <For each={props.evaluation.segments}>
            {(seg) => (
              <div class="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-ch-inset border border-ch-border">
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="font-display font-bold text-xs text-ch-ink">
                      {seg.isPress ? '⚡ ' : ''}
                      {seg.label}
                    </span>
                    <Show when={seg.isAutoPress}>
                      <Badge tone="gold" size="xs">Auto</Badge>
                    </Show>
                    <Show when={seg.multiplier > 1}>
                      <Badge tone="coral" size="xs">🔥 {seg.multiplier}x</Badge>
                    </Show>
                  </div>
                  <div class="text-[11px] text-ch-muted">
                    Holes {seg.startHole}–{seg.endHole} ·{' '}
                    {formatUnsignedAmount(seg.stake, props.match.stakeSymbol)}
                  </div>
                </div>
                <Badge tone={seg.margin > 0 ? 'gold' : 'muted'} size="xs">
                  {seg.statusText}
                </Badge>
              </div>
            )}
          </For>
        </div>
      </Show>

      {/* Carried Skins Note */}
      <Show when={props.evaluation.extra?.carriedSkins > 0}>
        <div class="flex items-center justify-between px-3 py-2 rounded-xl bg-ch-gold/15 border border-ch-gold/40 text-xs">
          <span class="font-display font-bold text-ch-gold">🔥 Unclaimed Carried Skins</span>
          <span class="font-score font-extrabold text-ch-gold">
            {props.evaluation.extra!.carriedSkins} skin
            {props.evaluation.extra!.carriedSkins > 1 ? 's' : ''}
          </span>
        </div>
      </Show>

      {/* Per-Player Payouts in THIS Bet */}
      <div class="space-y-1.5">
        <div class="text-[10px] font-black uppercase tracking-widest text-ch-muted">
          Result by Player
        </div>
        <div class="space-y-1">
          <For
            each={[...participants()].sort(
              (a, b) =>
                (props.evaluation.netByPlayer[b.id] || 0) -
                (props.evaluation.netByPlayer[a.id] || 0),
            )}
          >
            {(p) => {
              const amt = props.evaluation.netByPlayer[p.id] || 0;
              const note = playerNote(p.id);
              return (
                <div class="flex items-center justify-between px-3 py-2 rounded-xl bg-ch-inset border border-ch-border/70 text-xs">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="font-display font-bold text-ch-ink truncate">
                      {p.displayName}
                    </span>
                    <Show when={note}>
                      <span class="text-[11px] text-ch-muted truncate">· {note}</span>
                    </Show>
                  </div>
                  <span
                    class={`font-score font-extrabold text-sm shrink-0 ${
                      amt > 0
                        ? 'text-ch-turf'
                        : amt < 0
                          ? 'text-ch-coral'
                          : 'text-ch-muted'
                    }`}
                  >
                    {formatAmount(amt, props.match.stakeSymbol)}
                  </span>
                </div>
              );
            }}
          </For>
        </div>
      </div>

      {/* Presses / Doubles / Hammers log on this bet */}
      <Show when={gameEvents().length > 0}>
        <div class="space-y-1 pt-1 border-t border-ch-border/60">
          <div class="text-[10px] font-black uppercase tracking-widest text-ch-azalea">
            Escalations
          </div>
          <For each={gameEvents()}>
            {(ge) => (
              <div class="text-[11px] text-ch-muted">
                • Hole #{ge.holeNumber || ge.payload?.startHole}:{' '}
                <strong class="text-ch-ink">{playerName(ge.actorPlayerId || 0)}</strong>{' '}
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
              </div>
            )}
          </For>
        </div>
      </Show>

      {/* Expandable Hole-by-Hole Event Log (Skins, Wolf, Vegas, Junk, Snake, Rabbit) */}
      <Show when={props.evaluation.details.length > 0 && props.evaluation.segments.length === 0}>
        <div class="pt-1 border-t border-ch-border/60">
          <button
            type="button"
            onClick={() => setShowLog(!showLog())}
            class="text-xs font-display font-bold text-ch-gold hover:underline cursor-pointer"
          >
            {showLog()
              ? 'Hide hole-by-hole details ▲'
              : `Show hole-by-hole details (${props.evaluation.details.length}) ▼`}
          </button>
          <Show when={showLog()}>
            <div class="mt-2 p-2.5 rounded-xl bg-ch-inset border border-ch-border space-y-1">
              <For each={props.evaluation.details}>
                {(line) => <div class="text-[11px] text-ch-muted">• {line}</div>}
              </For>
            </div>
          </Show>
        </div>
      </Show>
    </Card>
  );
}
