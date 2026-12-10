import { createSignal, For, onMount, Show } from 'solid-js';
import { A, useNavigate } from '@solidjs/router';
import { useAuth } from '~/context/auth_provider';
import { BetsStore } from '~/bets/bets_store';
import type { StoredBetMatch } from '~/bets/bets_db';
import { evaluateMatch, formatAmount } from '~/bets/engine';
import { showAlert } from '~/lib/dialog';
import VoidModal from './void_modal';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  HeroTile,
  Input,
  LivePill,
  PageHeader,
  PageShell,
  PlayerAvatar,
  SectionHeader,
} from '~/components/ui';

export default function BetsHome() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [matches, setMatches] = createSignal<StoredBetMatch[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [joinCode, setJoinCode] = createSignal('');
  const [voidingMatch, setVoidingMatch] = createSignal<StoredBetMatch | null>(null);

  const loadMatches = async () => {
    const local = await BetsStore.listLocal();
    setMatches(local);
    setLoading(false);
    const synced = await BetsStore.fetchAllFromServer();
    setMatches(synced);
  };

  onMount(loadMatches);

  const visibleMatches = () => matches().filter((m) => !m.archivedAt && m.status !== 'voided');
  const activeMatches = () => visibleMatches().filter((m) => m.status !== 'completed');
  const completedMatches = () => visibleMatches().filter((m) => m.status === 'completed');

  const isCreator = (m: StoredBetMatch) => {
    const u = user();
    if (!u) return false;
    if (m.createdByUsername && u.username && m.createdByUsername === u.username) return true;
    const myId = u.serverId ?? u.id;
    if (m.createdByUserId && myId && m.createdByUserId === myId) return true;
    return !m.serverId;
  };

  const handleJoin = (e: Event) => {
    e.preventDefault();
    const code = joinCode().trim().toUpperCase();
    if (!code) return;
    navigate(`/bets/join/${code}`);
  };

  const handleOpenVoid = (e: Event, m: StoredBetMatch) => {
    e.preventDefault();
    e.stopPropagation();
    setVoidingMatch(m);
  };

  return (
    <PageShell>
      <PageHeader
        centered
        eyebrowTone="gold"
        title="Money Games"
      />

      {/* Primary Launch Tile */}
      <HeroTile
        href="/bets/new"
        tone="gold"
        eyebrow="First Tee"
        title="New Money Match"
        subtitle="Nassau, Wolf, Skins, Vegas, Junk, Presses & Hammers"
        icon="+"
      />

      {/* Join Code + Quick Links */}
      <div class="space-y-3">
        <form onSubmit={handleJoin} class="flex gap-2">
          <div class="flex-1">
            <Input
              maxLength={6}
              mono
              value={joinCode()}
              onInput={(e) =>
                setJoinCode(e.currentTarget.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
              }
              placeholder="JOIN CODE (e.g. K7M2P9)"
              class="uppercase text-center"
            />
          </div>
          <Button type="submit" variant="surface" disabled={joinCode().trim().length < 4}>
            Join Room
          </Button>
        </form>

        <div class="grid grid-cols-3 gap-2">
          <A href="/bets/history" class="block">
            <Card tone="turf" padding="sm" interactive class="flex flex-col items-center text-center gap-1.5 h-full">
              <span class="text-xl">📜</span>
              <div class="font-display font-extrabold text-xs text-ch-ink">History</div>
              <div class="text-[10px] text-ch-muted">P&amp;L &amp; Graveyard</div>
            </Card>
          </A>

          <A href="/bets/series" class="block">
            <Card tone="gold" padding="sm" interactive class="flex flex-col items-center text-center gap-1.5 h-full">
              <span class="text-xl">🏆</span>
              <div class="font-display font-extrabold text-xs text-ch-ink">Series</div>
              <div class="text-[10px] text-ch-muted">Multi-round</div>
            </Card>
          </A>

          <A href="/bets/guide" class="block">
            <Card tone="sky" padding="sm" interactive class="flex flex-col items-center text-center gap-1.5 h-full">
              <span class="text-xl">📖</span>
              <div class="font-display font-extrabold text-xs text-ch-ink">Playbook</div>
              <div class="text-[10px] text-ch-muted">22+ rules</div>
            </Card>
          </A>
        </div>
      </div>

      {/* Active Matches */}
      <Show when={activeMatches().length > 0}>
        <section class="space-y-3">
          <SectionHeader title={`Live Matches (${activeMatches().length})`} tone="gold" />
          <For each={activeMatches()}>
            {(m) => {
              const evalRes = () => evaluateMatch(m);
              return (
                <A href={`/bets/${m.id}`} class="block">
                  <Card tone="gold" interactive class="space-y-3">
                    <div class="flex items-start justify-between gap-2">
                      <div class="min-w-0">
                        <div class="flex items-center flex-wrap gap-1.5">
                          <LivePill label={`Code ${m.joinCode}`} tone="gold" />
                          <Badge tone="muted" size="xs" mono>
                            {evalRes().holesCompleted}/{m.holesCount} holes
                          </Badge>
                        </div>
                        <h3 class="font-display text-lg font-extrabold text-ch-ink mt-1.5 truncate">
                          {m.name}
                        </h3>
                        <Show when={m.courseName}>
                          <Show when={m.courseName}>
                          <p class="text-xs text-ch-muted">{m.courseName}</p>
                        </Show>
                        </Show>
                      </div>
                      <Show when={isCreator(m) && m.status !== 'completed'}>
                        <button
                          type="button"
                          onClick={(e) => handleOpenVoid(e, m)}
                          class="px-2 py-1 rounded-lg bg-ch-raised hover:bg-ch-coral/20 text-ch-muted hover:text-ch-coral text-[11px] font-bold shrink-0"
                          title="Void / cancel active match"
                        >
                          🚫 Void
                        </button>
                      </Show>
                    </div>

                    <div class="flex flex-wrap gap-1.5">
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

                    <div class="flex items-center justify-between pt-2.5 border-t border-ch-border/70">
                      <div class="flex items-center -space-x-1.5">
                        <For each={m.players.slice(0, 5)}>
                          {(p) => <PlayerAvatar name={p.displayName} size="xs" />}
                        </For>
                        <span class="pl-3 text-xs text-ch-muted truncate max-w-[170px]">
                          {m.players.map((p) => p.displayName).join(', ')}
                        </span>
                      </div>
                      <span class="font-display font-extrabold text-xs text-ch-gold">
                        Resume →
                      </span>
                    </div>
                  </Card>
                </A>
              );
            }}
          </For>
        </section>
      </Show>

      {/* Past Matches */}
      <section class="space-y-3">
        <SectionHeader
          title="Recent Completed"
          rightSlot={
            <A href="/bets/history" class="text-xs font-display font-extrabold text-ch-gold hover:underline">
              Full History &amp; Ledger →
            </A>
          }
        />

        <Show when={!loading() && completedMatches().length === 0}>
          <EmptyState
            emoji="⛳"
            title="No completed money matches yet"
            subtitle="Kick off a Nassau, Wolf, or Skins match on the 1st tee and tally at the 19th hole."
          />
        </Show>

        <For each={completedMatches()}>
          {(m) => {
            const evalRes = () => evaluateMatch(m);
            const topPlayer = () => {
              const sorted = [...m.players].sort(
                (a, b) =>
                  (evalRes().combined.netByPlayer[b.id] || 0) -
                  (evalRes().combined.netByPlayer[a.id] || 0),
              );
              return sorted[0];
            };
            return (
              <A href={`/bets/${m.id}/summary`} class="block">
                <Card interactive padding="md" class="flex items-center justify-between gap-3">
                  <div class="min-w-0">
                    <h3 class="font-display font-extrabold text-ch-ink truncate">{m.name}</h3>
                    <p class="text-xs text-ch-muted mt-0.5">
                      {m.courseName ? `${m.courseName} · ` : ''}
                      {m.players.length} players
                    </p>
                  </div>
                  <Show when={topPlayer()}>
                    {(tp) => (
                      <div class="text-right shrink-0">
                        <div class="font-score text-base font-extrabold text-ch-turf">
                          {formatAmount(evalRes().combined.netByPlayer[tp().id] || 0, m.stakeSymbol)}
                        </div>
                        <div class="text-[11px] font-bold text-ch-gold">🏆 {tp().displayName}</div>
                      </div>
                    )}
                  </Show>
                </Card>
              </A>
            );
          }}
        </For>
      </section>

      <VoidModal
        open={Boolean(voidingMatch())}
        title={`Void "${voidingMatch()?.name ?? ''}"?`}
        description="This cancels every bet and side bet in this active match ($0 for everyone), revokes the join code, and tombstones it in the Graveyard."
        onClose={() => setVoidingMatch(null)}
        onConfirm={async (reason) => {
          const target = voidingMatch();
          if (!target) return;
          try {
            const updated = await BetsStore.voidMatch(target, reason);
            if (updated) {
              setMatches((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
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
