import { createMemo, createSignal, For, onMount, Show } from 'solid-js';
import { A } from '@solidjs/router';
import { useAuth } from '~/context/auth_provider';
import { BetsStore } from '~/bets/bets_store';
import type { StoredBetMatch } from '~/bets/bets_db';
import { evaluateMatch, formatAmount, formatUnsignedAmount } from '~/bets/engine';
import { showAlert } from '~/lib/dialog';
import VoidModal from './void_modal';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  PageShell,
  PlayerAvatar,
  SectionHeader,
  SegmentedTabs,
  StatTile,
  Toast,
} from '~/components/ui';

type HistoryRange = '7d' | '30d' | '90d' | 'ytd' | 'all';

function matchTimestamp(m: StoredBetMatch): number {
  const raw = m.endedAt || m.startedAt || m.insertedAt || m.updatedAt;
  const ts = raw ? new Date(raw).getTime() : 0;
  return Number.isNaN(ts) ? 0 : ts;
}

function formatDate(raw?: string | null): string {
  if (!raw) return '';
  try {
    return new Date(raw).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return raw;
  }
}

function isWithinRange(ts: number, range: HistoryRange): boolean {
  if (range === 'all' || ts === 0) return true;
  const now = new Date();
  if (range === 'ytd') {
    const startOfYear = new Date(now.getFullYear(), 0, 1).getTime();
    return ts >= startOfYear;
  }
  const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
  const cutoff = now.getTime() - days * 24 * 60 * 60 * 1000;
  return ts >= cutoff;
}

function CumulativeSparkline(props: { values: number[] }) {
  const width = 320;
  const height = 76;
  const pad = 10;

  const coords = createMemo(() => {
    const vals = [0, ...props.values];
    const min = Math.min(...vals, 0);
    const max = Math.max(...vals, 0);
    const span = max - min || 1;

    const toY = (v: number) =>
      height - pad - ((v - min) / span) * (height - pad * 2);
    const zeroY = toY(0);

    const pts = vals.map((v, idx) => ({
      x: (idx / Math.max(1, vals.length - 1)) * (width - pad * 2) + pad,
      y: toY(v),
      v,
    }));

    return { pts, zeroY };
  });

  const finalVal = () => props.values[props.values.length - 1] ?? 0;
  const strokeColor = () => (finalVal() >= 0 ? 'rgb(var(--ch-turf))' : 'rgb(var(--ch-coral))');

  return (
    <svg viewBox={`0 0 ${width} ${height}`} class="w-full h-20 overflow-visible">
      {/* Zero baseline */}
      <line
        x1={pad}
        x2={width - pad}
        y1={coords().zeroY}
        y2={coords().zeroY}
        stroke="rgb(var(--ch-border-strong))"
        stroke-dasharray="4 4"
        stroke-width="1"
      />
      <polyline
        fill="none"
        stroke={strokeColor()}
        stroke-width="2.5"
        stroke-linejoin="round"
        stroke-linecap="round"
        points={coords()
          .pts.map((p) => `${p.x},${p.y}`)
          .join(' ')}
      />
      <For each={coords().pts.slice(1)}>
        {(pt) => (
          <circle
            cx={pt.x}
            cy={pt.y}
            r="3.2"
            fill={pt.v >= 0 ? 'rgb(var(--ch-turf))' : 'rgb(var(--ch-coral))'}
          />
        )}
      </For>
    </svg>
  );
}

export default function BetsHistory() {
  const { user } = useAuth();
  const [matches, setMatches] = createSignal<StoredBetMatch[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [tab, setTab] = createSignal<'history' | 'graveyard'>('history');
  const [range, setRange] = createSignal<HistoryRange>('30d');
  const [toast, setToast] = createSignal('');
  const [voidingMatch, setVoidingMatch] = createSignal<StoredBetMatch | null>(null);

  const flashToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      if (toast() === msg) setToast('');
    }, 2600);
  };

  const loadAll = async () => {
    const local = await BetsStore.listLocal();
    setMatches(local);
    setLoading(false);
    const synced = await BetsStore.fetchAllFromServer(true);
    setMatches(synced);
  };

  onMount(loadAll);

  const isCreator = (m: StoredBetMatch): boolean => {
    const u = user();
    if (!u) return false;
    if (m.createdByUsername && u.username && m.createdByUsername === u.username) return true;
    const myId = u.serverId ?? u.id;
    if (m.createdByUserId && myId && m.createdByUserId === myId) return true;
    // Offline-only local matches created on this device have no serverId yet
    if (!m.serverId) return true;
    return false;
  };

  const myNetInMatch = (m: StoredBetMatch) => {
    const u = user();
    const ev = evaluateMatch(m);
    const myPlayer = m.players.find(
      (p) =>
        (u?.username && p.username === u.username) ||
        (u?.serverId && p.userId === u.serverId) ||
        (u?.id && p.userId === u.id),
    );
    const myNet = myPlayer ? ev.combined.netByPlayer[myPlayer.id] || 0 : 0;
    const sorted = [...m.players].sort(
      (a, b) => (ev.combined.netByPlayer[b.id] || 0) - (ev.combined.netByPlayer[a.id] || 0),
    );
    const winner = sorted[0];
    const winnerNet = winner ? ev.combined.netByPlayer[winner.id] || 0 : 0;
    return { ev, myPlayer, myNet, winner, winnerNet };
  };

  // Non-voided matches (active or completed, ordered newest first)
  const nonArchivedMatches = createMemo(() =>
    matches()
      .filter((m) => !m.archivedAt && m.status !== 'voided')
      .sort((a, b) => matchTimestamp(b) - matchTimestamp(a)),
  );

  // Graveyard (voided / tombstoned matches)
  const graveyardMatches = createMemo(() =>
    matches()
      .filter((m) => Boolean(m.archivedAt) || m.status === 'voided')
      .sort((a, b) => {
        const ta = a.archivedAt ? new Date(a.archivedAt).getTime() : 0;
        const tb = b.archivedAt ? new Date(b.archivedAt).getTime() : 0;
        return tb - ta;
      }),
  );

  // Matches filtered by selected date range
  const rangedMatches = createMemo(() =>
    nonArchivedMatches().filter((m) => isWithinRange(matchTimestamp(m), range())),
  );

  // Personal P&L analytics over the selected time range
  const ledgerStats = createMemo(() => {
    const list = rangedMatches();
    let totalWinnings = 0;
    let totalLosings = 0;
    let wins = 0;
    let losses = 0;
    let pushes = 0;
    let bestWin = 0;
    let worstLoss = 0;
    const primarySymbol = list[0]?.stakeSymbol || '$';

    // Chronological order for cumulative sparkline
    const chrono = [...list].sort((a, b) => matchTimestamp(a) - matchTimestamp(b));
    const cumulative: number[] = [];
    let running = 0;

    for (const m of chrono) {
      const { myNet } = myNetInMatch(m);
      running = Math.round((running + myNet) * 100) / 100;
      cumulative.push(running);

      if (myNet > 0.004) {
        totalWinnings = Math.round((totalWinnings + myNet) * 100) / 100;
        wins++;
        if (myNet > bestWin) bestWin = myNet;
      } else if (myNet < -0.004) {
        totalLosings = Math.round((totalLosings + Math.abs(myNet)) * 100) / 100;
        losses++;
        if (Math.abs(myNet) > worstLoss) worstLoss = Math.abs(myNet);
      } else {
        pushes++;
      }
    }

    const net = Math.round((totalWinnings - totalLosings) * 100) / 100;
    const decided = wins + losses;
    const winRate = decided > 0 ? Math.round((wins / decided) * 100) : 0;

    return {
      count: list.length,
      net,
      totalWinnings,
      totalLosings,
      wins,
      losses,
      pushes,
      winRate,
      bestWin,
      worstLoss,
      cumulative,
      symbol: primarySymbol,
    };
  });

  const handleOpenVoid = (e: Event, m: StoredBetMatch) => {
    e.preventDefault();
    e.stopPropagation();
    setVoidingMatch(m);
  };

  const renderMatchCard = (m: StoredBetMatch, inGraveyard: boolean) => {
    const info = () => myNetInMatch(m);
    const admin = () => isCreator(m);
    const creatorLabel = () =>
      m.createdByDisplayName || m.createdByUsername || 'Host';

    return (
      <Card
        tone={inGraveyard ? 'inset' : m.status === 'active' ? 'gold' : 'default'}
        padding="md"
        class={`space-y-3 ${inGraveyard ? 'opacity-85' : ''}`}
      >
        <A
          href={m.status === 'active' && !inGraveyard ? `/bets/${m.id}` : `/bets/${m.id}/summary`}
          class="block space-y-2.5"
        >
          {/* Top Row: Title + Personal Result */}
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0 flex-1">
              <div class="flex items-center flex-wrap gap-1.5">
                <Show when={inGraveyard}>
                  <Badge tone="coral" size="xs">🚫 Voided ($0)</Badge>
                </Show>
                <Show when={!inGraveyard && m.status === 'completed'}>
                  <Badge tone="muted" size="xs">🔒 Finalized</Badge>
                </Show>
                <Show when={!inGraveyard && m.status === 'active'}>
                  <Badge tone="gold" size="xs">● Live</Badge>
                </Show>
                <Badge tone="surface" size="xs">
                  👑 {admin() ? 'You (Admin)' : creatorLabel()}
                </Badge>
                <Show when={m.endedAt || m.startedAt || m.insertedAt}>
                  <span class="text-[11px] text-ch-muted">
                    {formatDate(m.endedAt || m.startedAt || m.insertedAt)}
                  </span>
                </Show>
              </div>
              <h3 class="font-display text-base font-extrabold text-ch-ink truncate mt-1">
                {m.name}
              </h3>
              <p class="text-xs text-ch-muted">
                {m.courseName ? `${m.courseName} · ` : ''}
                {info().ev.holesCompleted}/{m.holesCount} holes
                {inGraveyard && m.voidReason ? ` · Reason: ${m.voidReason}` : ''}
              </p>
            </div>

            {/* Your Personal Win / Loss */}
            <div class="text-right shrink-0">
              <div
                class={`font-score text-xl font-extrabold leading-none ${
                  info().myNet > 0.004
                    ? 'text-ch-turf'
                    : info().myNet < -0.004
                      ? 'text-ch-coral'
                      : 'text-ch-muted'
                }`}
              >
                {formatAmount(info().myNet, m.stakeSymbol)}
              </div>
              <div class="text-[10px] font-black uppercase tracking-wider text-ch-muted mt-1">
                {info().myNet > 0.004 ? 'You Won' : info().myNet < -0.004 ? 'You Lost' : 'Even'}
              </div>
            </div>
          </div>

          {/* Game Format Tags */}
          <div class="flex flex-wrap gap-1">
            <For each={m.games}>
              {(g) => (
                <Badge tone={g.isSideBet ? 'azalea' : 'surface'} size="xs">
                  {g.isSideBet ? '↳ ' : ''}
                  {g.name}
                </Badge>
              )}
            </For>
            <Show when={m.sideBets.length > 0}>
              <Badge tone="azalea" size="xs">
                🎲 {m.sideBets.length} Side Bet{m.sideBets.length > 1 ? 's' : ''}
              </Badge>
            </Show>
          </div>

          {/* Crew Avatars & Winner */}
          <div class="flex items-center justify-between gap-2 pt-2 border-t border-ch-border/60 text-xs">
            <div class="flex items-center -space-x-1.5 min-w-0">
              <For each={m.players.slice(0, 4)}>
                {(p) => <PlayerAvatar name={p.displayName} size="xs" />}
              </For>
              <span class="pl-3 text-[11px] text-ch-muted truncate">
                {m.players.map((p) => p.displayName).join(', ')}
              </span>
            </div>
            <Show when={info().winner && info().winnerNet > 0}>
              <span class="text-[11px] font-bold text-ch-gold shrink-0">
                🏆 {info().winner!.displayName}
              </span>
            </Show>
          </div>
        </A>

        {/* Footer: Inspect + Admin Void (ONLY on active matches; completed matches are permanently locked!) */}
        <div class="flex items-center justify-between gap-2 pt-2 border-t border-ch-border/60">
          <A
            href={`/bets/${m.id}/summary`}
            class="text-xs font-display font-extrabold text-ch-turf hover:underline"
          >
            Inspect Full Breakdown →
          </A>

          <Show when={!inGraveyard && m.status !== 'completed' && admin()}>
            <Button variant="surface" size="xs" class="text-ch-coral" onClick={(e) => handleOpenVoid(e, m)}>
              🚫 Void Match
            </Button>
          </Show>
          <Show when={inGraveyard}>
            <span class="text-[11px] font-bold text-ch-muted">
              Slate cleared · $0
            </span>
          </Show>
        </div>
      </Card>
    );
  };

  return (
    <PageShell>
      <Toast message={toast()} />

      <PageHeader
        backHref="/bets"
        eyebrow="Money Games Ledger"
        eyebrowTone="gold"
        title="Game History"
        subtitle="Track your winnings, losings, match breakdowns & archived graveyard"
      />

      {/* History vs Graveyard Tabs */}
      <SegmentedTabs
        value={tab()}
        onChange={setTab}
        tone={tab() === 'graveyard' ? 'surface' : 'gold'}
        options={[
          { value: 'history', label: '📜 History', badge: nonArchivedMatches().length },
          { value: 'graveyard', label: '🪦 Graveyard', badge: graveyardMatches().length },
        ]}
      />

      {/* ════════════════════════════════════════════════════════════════
          TAB 1: PERSONAL WINNINGS / LOSINGS LEDGER + HISTORY LIST
         ════════════════════════════════════════════════════════════════ */}
      <Show when={tab() === 'history'}>
        {/* Time Range Selector */}
        <SegmentedTabs
          value={range()}
          onChange={setRange}
          tone="turf"
          size="sm"
          options={[
            { value: '7d', label: '7D' },
            { value: '30d', label: '30D' },
            { value: '90d', label: '90D' },
            { value: 'ytd', label: 'YTD' },
            { value: 'all', label: 'All' },
          ]}
        />

        {/* Personal P&L Hero Card */}
        <Card
          tone={
            ledgerStats().net > 0
              ? 'turf'
              : ledgerStats().net < 0
                ? 'coral'
                : 'default'
          }
          padding="lg"
          class="space-y-4"
        >
          <div class="flex items-start justify-between gap-3">
            <div>
              <div class="text-[10px] font-black uppercase tracking-widest text-ch-muted">
                Your Net Balance ({range().toUpperCase()})
              </div>
              <div
                class={`font-score text-4xl font-extrabold tracking-tight mt-0.5 ${
                  ledgerStats().net > 0.004
                    ? 'text-ch-turf'
                    : ledgerStats().net < -0.004
                      ? 'text-ch-coral'
                      : 'text-ch-ink'
                }`}
              >
                {formatAmount(ledgerStats().net, ledgerStats().symbol)}
              </div>
            </div>

            <div class="text-right">
              <Badge
                tone={ledgerStats().winRate >= 50 ? 'turf' : 'muted'}
                size="sm"
                mono
              >
                {ledgerStats().wins}W · {ledgerStats().losses}L
                {ledgerStats().pushes > 0 ? ` · ${ledgerStats().pushes}P` : ''}
              </Badge>
              <div class="text-[11px] text-ch-muted mt-1 font-semibold">
                {ledgerStats().winRate}% Win Rate
              </div>
            </div>
          </div>

          <Show when={ledgerStats().cumulative.length >= 2}>
            <div class="pt-1">
              <div class="text-[10px] font-bold uppercase tracking-wider text-ch-muted mb-1">
                Cumulative Trend (oldest → newest)
              </div>
              <CumulativeSparkline values={ledgerStats().cumulative} />
            </div>
          </Show>
        </Card>

        {/* Winnings / Losings / Best & Worst Breakdown */}
        <div class="grid grid-cols-3 gap-2.5">
          <StatTile
            label="Winnings"
            value={
              ledgerStats().totalWinnings > 0
                ? `+${formatUnsignedAmount(ledgerStats().totalWinnings, ledgerStats().symbol)}`
                : formatUnsignedAmount(0, ledgerStats().symbol)
            }
            subtext={
              ledgerStats().bestWin > 0
                ? `Best +${formatUnsignedAmount(ledgerStats().bestWin, ledgerStats().symbol)}`
                : 'No wins yet'
            }
            tone="turf"
          />
          <StatTile
            label="Losings"
            value={
              ledgerStats().totalLosings > 0
                ? `-${formatUnsignedAmount(ledgerStats().totalLosings, ledgerStats().symbol)}`
                : formatUnsignedAmount(0, ledgerStats().symbol)
            }
            subtext={
              ledgerStats().worstLoss > 0
                ? `Worst -${formatUnsignedAmount(ledgerStats().worstLoss, ledgerStats().symbol)}`
                : 'No losses'
            }
            tone="coral"
          />
          <StatTile
            label="Matches"
            value={ledgerStats().count}
            subtext={range() === 'all' ? 'All time' : `Last ${range().toUpperCase()}`}
            tone="gold"
          />
        </div>

        {/* Detailed Match List */}
        <section class="space-y-3">
          <SectionHeader
            title={`Matches in Range (${rangedMatches().length})`}
            tone="gold"
          />

          <Show when={!loading() && rangedMatches().length === 0}>
            <EmptyState
              emoji="📜"
              title="No matches in this time range"
              subtitle="Try switching to All Time or start a new Money Match."
            />
          </Show>

          <div class="space-y-3">
            <For each={rangedMatches()}>{(m) => renderMatchCard(m, false)}</For>
          </div>
        </section>
      </Show>

      {/* ════════════════════════════════════════════════════════════════
          TAB 2: GRAVEYARD (ARCHIVED / TOMBSTONED MATCHES)
         ════════════════════════════════════════════════════════════════ */}
      <Show when={tab() === 'graveyard'}>
        <section class="space-y-3">
          <SectionHeader
            title={`🪦 Voided Matches (${graveyardMatches().length})`}
          />
          <p class="text-xs text-ch-muted px-0.5">
            Voided matches have their slate cleared ($0 for everyone), join codes revoked, and are permanently excluded from P&amp;L totals. Completed rounds are permanently locked and can never be voided.
          </p>

          <Show when={!loading() && graveyardMatches().length === 0}>
            <EmptyState
              emoji="🪦"
              title="The Graveyard is empty"
              subtitle="Only cancelled / voided in-progress matches appear here."
            />
          </Show>

          <div class="space-y-3">
            <For each={graveyardMatches()}>{(m) => renderMatchCard(m, true)}</For>
          </div>
        </section>
      </Show>

      <VoidModal
        open={Boolean(voidingMatch())}
        title={`Void "${voidingMatch()?.name ?? ''}"?`}
        description="This cancels every bet and side bet in this active match ($0 for everyone), revokes the join code, and tombstones it in the Graveyard. Completed matches are permanently locked."
        onClose={() => setVoidingMatch(null)}
        onConfirm={async (reason) => {
          const target = voidingMatch();
          if (!target) return;
          try {
            const updated = await BetsStore.voidMatch(target, reason);
            if (updated) {
              setMatches((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
              flashToast(`🚫 "${target.name}" voided — slate cleared to $0`);
            }
          } catch {
            showAlert('Only the match creator (admin) can void an active match.', {
              title: 'Cannot Void',
              variant: 'error',
            });
          }
        }}
      />
    </PageShell>
  );
}
