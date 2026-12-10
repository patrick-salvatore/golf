import { createSignal, For, Show } from 'solid-js';
import type {
  BetMatch,
  BetSideBet,
  GameType,
  SideBetKind,
  SideBetTaker,
} from '~/bets/engine/types';
import { formatUnsignedAmount } from '~/bets/engine';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  Chip,
  EmptyState,
  Input,
  SectionHeader,
  SegmentedTabs,
  Select,
} from '~/components/ui';

interface SideBetDrawerProps {
  match: BetMatch;
  currentHole: number;
  currentPlayerId: number;
  onClose: () => void;
  onCreateSideBet: (attrs: Record<string, any>) => Promise<void>;
  onUpdateSideBet: (sideBetId: number, attrs: Record<string, any>) => Promise<void>;
  onAddSubGame: (game: {
    game_type: string;
    name: string;
    is_side_bet: boolean;
    parent_game_id?: number | null;
    participant_ids: number[];
    start_hole: number;
    end_hole: number;
    config: Record<string, any>;
  }) => Promise<void>;
}

const QUICK_TEMPLATES: Array<{
  kind: SideBetKind;
  emoji: string;
  label: string;
  defaultTitle: (hole: number) => string;
  autoRule?: 'hole_low' | 'stretch_low' | 'next_birdie' | null;
}> = [
  { kind: 'prop', emoji: '⛳', label: 'Sink Putt', defaultTitle: (h) => `Sink the putt on #${h}` },
  { kind: 'prop', emoji: '🌊', label: 'Clear Hazard', defaultTitle: (h) => `Clear the hazard on #${h}` },
  { kind: 'prop', emoji: '🏖️', label: 'Up & Down', defaultTitle: (h) => `Get up-and-down on #${h}` },
  { kind: 'ctp', emoji: '🎯', label: 'Hole CTP', defaultTitle: (h) => `Closest to Pin on #${h}` },
  { kind: 'long_drive', emoji: '🚀', label: 'Long Drive', defaultTitle: (h) => `Long Drive on #${h}` },
  { kind: 'hole_low', emoji: '⚡', label: 'Low Hole (Auto)', defaultTitle: (h) => `Low Score on #${h}`, autoRule: 'hole_low' },
  { kind: 'next_birdie', emoji: '🐦', label: 'Next Birdie (Auto)', defaultTitle: () => 'Next Birdie Wins', autoRule: 'next_birdie' },
  { kind: 'custom', emoji: '🎲', label: 'Custom Dare', defaultTitle: (h) => `Custom bet on #${h}` },
];

const ODDS_PRESETS = [
  { label: '1:1 (Even)', num: 1, den: 1 },
  { label: '2:1', num: 2, den: 1 },
  { label: '3:1', num: 3, den: 1 },
  { label: '5:1', num: 5, den: 1 },
];

export default function SideBetDrawer(props: SideBetDrawerProps) {
  const [tab, setTab] = createSignal<'dare' | 'submatch' | 'open'>('dare');

  const [kind, setKind] = createSignal<SideBetKind>('prop');
  const [title, setTitle] = createSignal(`Sink the putt on #${props.currentHole}`);
  const [autoRule, setAutoRule] = createSignal<'hole_low' | 'stretch_low' | 'next_birdie' | null>(null);
  const [proposerId, setProposerId] = createSignal<number>(props.currentPlayerId);
  const [takerIds, setTakerIds] = createSignal<number[]>(
    props.match.players.filter((p) => p.id !== props.currentPlayerId).map((p) => p.id),
  );
  const [stake, setStake] = createSignal<number>(2);
  const [oddsNum, setOddsNum] = createSignal<number>(1);
  const [oddsDen, setOddsDen] = createSignal<number>(1);
  const [parentGameId, setParentGameId] = createSignal<number | null>(
    props.match.games.find((g) => !g.isSideBet)?.id ?? null,
  );
  const [submitting, setSubmitting] = createSignal(false);

  const [subGameType, setSubGameType] = createSignal<GameType>('match_play');
  const [subPlayerIds, setSubPlayerIds] = createSignal<number[]>(
    props.match.players.slice(0, 2).map((p) => p.id),
  );
  const [subStartHole, setSubStartHole] = createSignal<number>(props.currentHole);
  const [subEndHole, setSubEndHole] = createSignal<number>(props.match.holesCount);
  const [subStake, setSubStake] = createSignal<number>(20);
  const [subMatchPayoutMode, setSubMatchPayoutMode] = createSignal<'flat' | 'per_hole'>('flat');

  const toggleTaker = (pid: number) => {
    setTakerIds((prev) =>
      prev.includes(pid) ? prev.filter((x) => x !== pid) : [...prev, pid],
    );
  };

  const toggleSubPlayer = (pid: number) => {
    setSubPlayerIds((prev) =>
      prev.includes(pid) ? prev.filter((x) => x !== pid) : [...prev, pid],
    );
  };

  const handleThrowDare = async (e: Event) => {
    e.preventDefault();
    if (!title().trim() || takerIds().length === 0) return;
    setSubmitting(true);
    try {
      const takers: SideBetTaker[] = takerIds()
        .filter((id) => id !== proposerId())
        .map((id) => ({
          playerId: id,
          side: 'against',
          status: 'accepted',
        }));

      await props.onCreateSideBet({
        parent_game_id: parentGameId(),
        hole_number: kind() === 'next_birdie' ? null : props.currentHole,
        start_hole: props.currentHole,
        end_hole: kind() === 'next_birdie' ? props.match.holesCount : props.currentHole,
        kind: kind(),
        title: title().trim(),
        proposer_player_id: proposerId(),
        takers,
        stake: stake(),
        odds_num: oddsNum(),
        odds_den: oddsDen(),
        multiplier: 1,
        auto_resolve_rule: autoRule(),
        status: 'active',
      });
      setTab('open');
    } finally {
      setSubmitting(false);
    }
  };

  const handleAddSubMatch = async (e: Event) => {
    e.preventDefault();
    if (subPlayerIds().length < 2) return;
    setSubmitting(true);
    try {
      const names = subPlayerIds()
        .map((id) => props.match.players.find((p) => p.id === id)?.displayName)
        .filter(Boolean)
        .join(' vs ');
      await props.onAddSubGame({
        game_type: subGameType(),
        name: `Side ${subGameType().replace('_', ' ')}: ${names} (${subStartHole()}–${subEndHole()})`,
        is_side_bet: true,
        parent_game_id: parentGameId(),
        participant_ids: subPlayerIds(),
        start_hole: subStartHole(),
        end_hole: subEndHole(),
        config: {
          stake: subStake(),
          scoringMode: 'net',
          matchPayoutMode: subMatchPayoutMode(),
          autoPressAt: 2,
          carryovers: true,
        },
      });
      props.onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const openSideBets = () =>
    props.match.sideBets.filter((sb) => sb.status === 'active' || sb.status === 'proposed');

  const resolvedSideBets = () =>
    props.match.sideBets.filter((sb) => sb.status === 'resolved' || sb.status === 'pushed');

  const playerName = (id: number) =>
    props.match.players.find((p) => p.id === id)?.displayName || 'Player';

  const handleRunItBack = async (sb: BetSideBet) => {
    const nextHole = Math.min(props.match.holesCount, props.currentHole + 1);
    await props.onCreateSideBet({
      parent_game_id: sb.parentGameId,
      hole_number: nextHole,
      start_hole: nextHole,
      end_hole: nextHole,
      kind: sb.kind,
      title: `${sb.title.replace(/#\d+/, `#${nextHole}`)} (Rematch)`,
      proposer_player_id: sb.proposerPlayerId,
      takers: sb.takers,
      stake: sb.stake,
      odds_num: sb.oddsNum,
      odds_den: sb.oddsDen,
      multiplier: 1,
      auto_resolve_rule: sb.autoResolveRule,
      status: 'active',
    });
  };

  return (
    <BottomSheet
      open
      onClose={props.onClose}
      eyebrow={`↳ Underneath Main Bet · Hole #${props.currentHole}`}
      eyebrowTone="azalea"
      title="Throw In Side Action"
      headerExtra={
        <div class="p-2.5 bg-ch-inset/70 border-b border-ch-border">
          <SegmentedTabs
            value={tab()}
            onChange={setTab}
            tone={tab() === 'dare' ? 'azalea' : tab() === 'submatch' ? 'gold' : 'turf'}
            size="sm"
            options={[
              { value: 'dare', label: '⚡ Quick Dare' },
              { value: 'submatch', label: '🔥 Sub-Match' },
              { value: 'open', label: '📋 Active', badge: openSideBets().length },
            ]}
          />
        </div>
      }
    >
      {/* ── TAB 1: QUICK DARE / PROP ──────────────────────────────── */}
      <Show when={tab() === 'dare'}>
        <form onSubmit={handleThrowDare} class="space-y-4">
          <div class="flex flex-wrap gap-1.5">
            <For each={QUICK_TEMPLATES}>
              {(t) => (
                <Chip
                  size="xs"
                  tone="azalea"
                  active={kind() === t.kind && title() === t.defaultTitle(props.currentHole)}
                  onClick={() => {
                    setKind(t.kind);
                    setTitle(t.defaultTitle(props.currentHole));
                    setAutoRule(t.autoRule ?? null);
                  }}
                >
                  {t.emoji} {t.label}
                </Chip>
              )}
            </For>
          </div>

          <Input
            label="What’s the Bet?"
            value={title()}
            onInput={(e) => setTitle(e.currentTarget.value)}
            required
          />

          <Show when={props.match.games.filter((g) => !g.isSideBet).length > 1}>
            <Select
              label="Layered Underneath"
              value={String(parentGameId() ?? '')}
              onChange={(e) =>
                setParentGameId(e.currentTarget.value ? Number(e.currentTarget.value) : null)
              }
            >
              <For each={props.match.games.filter((g) => !g.isSideBet)}>
                {(g) => <option value={String(g.id)}>{g.name}</option>}
              </For>
            </Select>
          </Show>

          <div class="grid grid-cols-2 gap-3">
            <Select
              label="Thrown By"
              value={String(proposerId())}
              onChange={(e) => {
                const nextP = Number(e.currentTarget.value);
                setProposerId(nextP);
                setTakerIds((prev) => prev.filter((id) => id !== nextP));
              }}
            >
              <For each={props.match.players}>
                {(p) => <option value={String(p.id)}>{p.displayName}</option>}
              </For>
            </Select>

            <Input
              label={`Stake (${props.match.stakeSymbol})`}
              type="number"
              step="0.5"
              min="0.5"
              mono
              value={stake()}
              onInput={(e) => setStake(Number(e.currentTarget.value) || 1)}
            />
          </div>

          <div class="space-y-1.5">
            <label class="block text-xs font-bold text-ch-muted">Who’s In? (Takers)</label>
            <div class="flex flex-wrap gap-1.5">
              <For each={props.match.players.filter((p) => p.id !== proposerId())}>
                {(p) => (
                  <Chip
                    size="sm"
                    tone="turf"
                    active={takerIds().includes(p.id)}
                    onClick={() => toggleTaker(p.id)}
                  >
                    {takerIds().includes(p.id) ? '✓ ' : '+ '}
                    {p.displayName}
                  </Chip>
                )}
              </For>
            </div>
          </div>

          <Show when={kind() === 'prop' || kind() === 'custom'}>
            <div class="space-y-1.5">
              <label class="block text-xs font-bold text-ch-muted">
                Odds (Proposer gives odds to Taker)
              </label>
              <div class="grid grid-cols-4 gap-1.5">
                <For each={ODDS_PRESETS}>
                  {(o) => (
                    <Chip
                      size="xs"
                      tone="gold"
                      class="justify-center"
                      active={oddsNum() === o.num && oddsDen() === o.den}
                      onClick={() => {
                        setOddsNum(o.num);
                        setOddsDen(o.den);
                      }}
                    >
                      {o.label}
                    </Chip>
                  )}
                </For>
              </div>
            </div>
          </Show>

          <Button
            type="submit"
            variant="azalea"
            size="lg"
            fullWidth
            loading={submitting()}
            disabled={takerIds().length === 0}
          >
            🎲 Throw Side Bet ({formatUnsignedAmount(stake(), props.match.stakeSymbol)}
            {oddsNum() !== 1 ? ` @ ${oddsNum()}:${oddsDen()}` : ''})
          </Button>
        </form>
      </Show>

      {/* ── TAB 2: UNDERLYING SUB-MATCH ──────────────────────────── */}
      <Show when={tab() === 'submatch'}>
        <form onSubmit={handleAddSubMatch} class="space-y-4">
          <p class="text-xs text-ch-muted">
            Spin up a subset match (like a 1v1 Back-9 Match Play or Side Skins) running
            automatically underneath the main game.
          </p>

          <div class="grid grid-cols-2 gap-2">
            {(
              [
                { type: 'match_play', label: '⚔️ Side Match Play' },
                { type: 'nassau', label: '🏆 Side Nassau' },
                { type: 'skins', label: '🔥 Side Skins' },
                { type: 'stroke_play', label: '⛳ Side Stroke Play' },
              ] as const
            ).map((opt) => (
              <Chip
                size="md"
                tone="gold"
                class="justify-center"
                active={subGameType() === opt.type}
                onClick={() => setSubGameType(opt.type)}
              >
                {opt.label}
              </Chip>
            ))}
          </div>

          <div class="space-y-1.5">
            <label class="block text-xs font-bold text-ch-muted">
              Players in Side Match ({subPlayerIds().length})
            </label>
            <div class="flex flex-wrap gap-1.5">
              <For each={props.match.players}>
                {(p) => (
                  <Chip
                    size="sm"
                    tone="gold"
                    active={subPlayerIds().includes(p.id)}
                    onClick={() => toggleSubPlayer(p.id)}
                  >
                    {subPlayerIds().includes(p.id) ? '✓ ' : '+ '}
                    {p.displayName}
                  </Chip>
                )}
              </For>
            </div>
          </div>

          <Show when={subGameType() === 'match_play' || subGameType() === 'nassau'}>
            <div class="flex flex-wrap items-center gap-2 text-xs">
              <span class="font-bold text-ch-muted">Payout:</span>
              <Chip
                size="xs"
                tone="gold"
                active={subMatchPayoutMode() === 'flat'}
                onClick={() => setSubMatchPayoutMode('flat')}
              >
                🏆 {subGameType() === 'nassau' ? 'Overall / 9s' : 'Overall Match'}
              </Chip>
              <Chip
                size="xs"
                tone="gold"
                active={subMatchPayoutMode() === 'per_hole'}
                onClick={() => setSubMatchPayoutMode('per_hole')}
              >
                ⛳ Per Hole
              </Chip>
            </div>
          </Show>

          <div class="grid grid-cols-3 gap-2">
            <Input
              label="Start Hole"
              type="number"
              min="1"
              max={props.match.holesCount}
              mono
              value={subStartHole()}
              onInput={(e) => setSubStartHole(Number(e.currentTarget.value) || 1)}
              class="text-center"
            />
            <Input
              label="End Hole"
              type="number"
              min={subStartHole()}
              max={props.match.holesCount}
              mono
              value={subEndHole()}
              onInput={(e) => setSubEndHole(Number(e.currentTarget.value) || props.match.holesCount)}
              class="text-center"
            />
            <Input
              label={
                subGameType() === 'match_play'
                  ? subMatchPayoutMode() === 'per_hole'
                    ? `Per Hole (${props.match.stakeSymbol})`
                    : `Total (${props.match.stakeSymbol})`
                  : `Stake (${props.match.stakeSymbol})`
              }
              type="number"
              step="0.5"
              min="0.5"
              mono
              value={subStake()}
              onInput={(e) => setSubStake(Number(e.currentTarget.value) || 1)}
              class="text-center"
            />
          </div>

          <Button
            type="submit"
            variant="gold"
            size="lg"
            fullWidth
            loading={submitting()}
            disabled={subPlayerIds().length < 2}
          >
            🔥 Add Side Match Underneath
          </Button>
        </form>
      </Show>

      {/* ── TAB 3: ACTIVE & RESOLVE ──────────────────────────────── */}
      <Show when={tab() === 'open'}>
        <div class="space-y-3">
          <Show when={openSideBets().length === 0}>
            <EmptyState
              emoji="🎲"
              title="No open side bets yet"
              subtitle="Throw a quick dare, CTP, or Next Birdie from the Quick Dare tab!"
            />
          </Show>

          <For each={openSideBets()}>
            {(sb) => {
              const participantIds = () =>
                Array.from(
                  new Set([
                    sb.proposerPlayerId,
                    ...sb.takers.filter((t) => t.status === 'accepted').map((t) => t.playerId),
                  ]),
                );

              return (
                <Card tone="azalea" padding="sm" class="space-y-3">
                  <div class="flex items-start justify-between gap-2">
                    <div>
                      <div class="flex items-center flex-wrap gap-1.5">
                        <Badge tone="azalea" size="xs">
                          {sb.holeNumber ? `#${sb.holeNumber}` : 'Round'}
                        </Badge>
                        <Show when={sb.multiplier > 1}>
                          <Badge tone="coral" size="xs">🔥 {sb.multiplier}x</Badge>
                        </Show>
                        <Show when={sb.autoResolveRule}>
                          <Badge tone="turf" size="xs">Auto-Scored</Badge>
                        </Show>
                      </div>
                      <h4 class="font-display font-extrabold text-sm text-ch-ink mt-1">
                        {sb.title}
                      </h4>
                      <p class="text-[11px] text-ch-muted">
                        {formatUnsignedAmount(sb.stake * sb.multiplier, props.match.stakeSymbol)}
                        {sb.oddsNum !== 1 || sb.oddsDen !== 1
                          ? ` (${sb.oddsNum}:${sb.oddsDen} odds)`
                          : ''}{' '}
                        · {playerName(sb.proposerPlayerId)} vs{' '}
                        {sb.takers.map((t) => playerName(t.playerId)).join(', ')}
                      </p>
                    </div>

                    <Button
                      variant="coral"
                      size="xs"
                      onClick={() =>
                        props.onUpdateSideBet(sb.id, {
                          multiplier: Math.min(8, (sb.multiplier || 1) * 2),
                        })
                      }
                    >
                      2x
                    </Button>
                  </div>

                  <Show when={!sb.autoResolveRule}>
                    <div class="space-y-1.5">
                      <div class="text-[10px] font-black uppercase tracking-wider text-ch-muted">
                        Tap Winner to Settle:
                      </div>
                      <div class="flex flex-wrap gap-1.5">
                        <For each={participantIds()}>
                          {(pid) => (
                            <Button
                              variant="turf"
                              size="xs"
                              onClick={() =>
                                props.onUpdateSideBet(sb.id, {
                                  status: 'resolved',
                                  winner_player_ids: [pid],
                                })
                              }
                            >
                              🏆 {playerName(pid)}
                            </Button>
                          )}
                        </For>
                        <Button
                          variant="surface"
                          size="xs"
                          onClick={() =>
                            props.onUpdateSideBet(sb.id, {
                              status: 'pushed',
                              winner_player_ids: [],
                            })
                          }
                        >
                          Push
                        </Button>
                      </div>
                    </div>
                  </Show>
                </Card>
              );
            }}
          </For>

          <Show when={resolvedSideBets().length > 0}>
            <div class="pt-3 border-t border-ch-border space-y-2">
              <SectionHeader title="Settled Side Bets" />
              <For each={resolvedSideBets()}>
                {(sb) => (
                  <Card tone="inset" padding="sm" class="flex items-center justify-between gap-2 text-xs">
                    <div class="min-w-0">
                      <div class="font-display font-bold text-ch-ink truncate">{sb.title}</div>
                      <div class="text-[11px] font-bold text-ch-turf">
                        {sb.status === 'pushed'
                          ? 'Push'
                          : `Won by ${sb.winnerPlayerIds.map(playerName).join(' & ')}`}
                      </div>
                    </div>
                    <Button variant="surface" size="xs" onClick={() => handleRunItBack(sb)}>
                      🔁 Next Hole
                    </Button>
                  </Card>
                )}
              </For>
            </div>
          </Show>
        </div>
      </Show>
    </BottomSheet>
  );
}
