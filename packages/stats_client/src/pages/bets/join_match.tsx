import { createSignal, For, onMount, Show } from 'solid-js';
import { useNavigate, useParams } from '@solidjs/router';
import * as betsApi from '~/api/bets';
import { BetsStore } from '~/bets/bets_store';
import type { BetMatch } from '~/bets/engine/types';
import { useAuth } from '~/context/auth_provider';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  Input,
  PageHeader,
  PageShell,
  PlayerAvatar,
  SectionHeader,
} from '~/components/ui';

export default function JoinMatch() {
  const params = useParams<{ code?: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [code, setCode] = createSignal((params.code || '').toUpperCase());
  const [match, setMatch] = createSignal<BetMatch | null>(null);
  const [loading, setLoading] = createSignal(false);
  const [joining, setJoining] = createSignal(false);
  const [error, setError] = createSignal('');
  const [handicap, setHandicap] = createSignal(
    String(user()?.handicap_index ?? user()?.handicapIndex ?? 0),
  );

  const lookup = async (targetCode?: string) => {
    const c = (targetCode ?? code()).trim().toUpperCase();
    if (!c) return;
    setLoading(true);
    setError('');
    try {
      const found = await betsApi.getMatchByCode(c);
      setMatch(found);
    } catch {
      setMatch(null);
      setError(`No live match found for code "${c}". Check the code with your group.`);
    } finally {
      setLoading(false);
    }
  };

  onMount(() => {
    if (params.code) lookup(params.code);
  });

  const alreadyInMatch = () =>
    match()?.players.some((p) => p.username === user()?.username);

  const unclaimedGuests = () =>
    (match()?.players || []).filter((p) => !p.userId);

  const handleJoin = async (claimPlayerId?: number) => {
    const m = match();
    if (!m || !m.joinCode) return;
    setJoining(true);
    setError('');
    try {
      const joined = await betsApi.joinMatch(m.joinCode, {
        claim_player_id: claimPlayerId,
        handicap: Number(handicap()) || 0,
      });
      const stored = await BetsStore.upsertFromServer(joined);
      navigate(`/bets/${stored.id}`);
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Could not join match.');
    } finally {
      setJoining(false);
    }
  };

  return (
    <PageShell size="sm">
      <PageHeader
        backHref="/bets"
        eyebrow="Live Room"
        title="Join Money Match"
        subtitle="Pair your phone for live scores, presses & hammers"
      />

      <Card padding="md">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            lookup();
          }}
          class="space-y-3"
        >
          <div class="flex gap-2 items-end">
            <div class="flex-1">
              <Input
                label="6-Character Match Code"
                maxLength={6}
                mono
                value={code()}
                onInput={(e) =>
                  setCode(e.currentTarget.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                }
                placeholder="K7M2P9"
                class="text-lg tracking-[0.25em] uppercase text-center"
              />
            </div>
            <Button type="submit" variant="gold" loading={loading()} disabled={code().length < 4}>
              Find
            </Button>
          </div>
        </form>
      </Card>

      <Show when={error()}>
        <AlertBanner tone="coral" icon="🚨" description={error()} />
      </Show>

      <Show when={match()}>
        {(m) => (
          <Card tone="gold" padding="lg" class="space-y-4">
            <div>
              <h2 class="font-display text-xl font-extrabold text-ch-ink mt-1.5">{m().name}</h2>
              <p class="text-xs text-ch-muted mt-0.5">
                {m().courseName ? `${m().courseName} · ` : ''}
                {m().holesCount} holes · {m().players.length} players
              </p>
            </div>

            <div class="flex flex-wrap gap-1.5">
              <For each={m().games}>
                {(g) => (
                  <Badge tone="surface" size="sm">
                    {g.name} ({m().stakeSymbol}{g.config.stake})
                  </Badge>
                )}
              </For>
            </div>

            <Show
              when={!alreadyInMatch()}
              fallback={
                <Button variant="turf" size="lg" fullWidth onClick={() => handleJoin()}>
                  You’re Already Paired — Open Match →
                </Button>
              }
            >
              <Show when={unclaimedGuests().length > 0}>
                <div class="space-y-2">
                  <SectionHeader title="Claim Your Guest Seat" tone="gold" />
                  <For each={unclaimedGuests()}>
                    {(guest) => (
                      <Card
                        tone="inset"
                        padding="sm"
                        interactive
                        onClick={() => !joining() && handleJoin(guest.id)}
                        class="flex items-center justify-between gap-3"
                      >
                        <div class="flex items-center gap-2.5">
                          <PlayerAvatar name={guest.displayName} size="sm" />
                          <div>
                            <div class="font-display font-bold text-sm text-ch-ink">
                              {guest.displayName}
                            </div>
                            <div class="text-[11px] text-ch-muted">HCP {guest.handicap}</div>
                          </div>
                        </div>
                        <Badge tone="gold" size="xs">Claim →</Badge>
                      </Card>
                    )}
                  </For>
                </div>
              </Show>

              <div class="pt-3 border-t border-ch-border space-y-3">
                <SectionHeader title="Or Join as New Player" />
                <div class="flex items-center gap-3">
                  <span class="text-xs font-bold text-ch-muted">Your Handicap:</span>
                  <div class="w-24">
                    <Input
                      type="number"
                      step="0.5"
                      mono
                      value={handicap()}
                      onInput={(e) => setHandicap(e.currentTarget.value)}
                      class="text-center py-1.5"
                    />
                  </div>
                </div>
                <Button
                  variant="gold"
                  size="lg"
                  fullWidth
                  loading={joining()}
                  onClick={() => handleJoin()}
                >
                  Join Live Match →
                </Button>
              </div>
            </Show>
          </Card>
        )}
      </Show>
    </PageShell>
  );
}
