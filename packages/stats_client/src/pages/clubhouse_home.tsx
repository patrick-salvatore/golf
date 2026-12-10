import { createSignal, onMount, Show } from 'solid-js';
import { A, useNavigate } from '@solidjs/router';
import { useAuth } from '~/context/auth_provider';
import { useAppContext } from '~/context/app_provider';
import { BetsStore } from '~/bets/bets_store';
import type { StoredBetMatch } from '~/bets/bets_db';
import {
  Badge,
  Button,
  Card,
  HeroTile,
  Input,
  PageShell,
  PlayerAvatar,
  SectionHeader,
} from '~/components/ui';

export default function ClubhouseHome() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { activeRound, pastRounds } = useAppContext();

  const [matches, setMatches] = createSignal<StoredBetMatch[]>([]);
  const [joinCode, setJoinCode] = createSignal('');

  onMount(async () => {
    const local = await BetsStore.listLocal();
    setMatches(local);
    const synced = await BetsStore.fetchAllFromServer();
    setMatches(synced);
  });

  const activeMatch = () => matches().find((m) => m.status === 'active' && !m.archivedAt);
  const completedMatchesCount = () => matches().filter((m) => m.status === 'completed' && !m.archivedAt).length;

  const displayName = () =>
    user()?.display_name || user()?.displayName || user()?.username || 'Golfer';

  const handicapLabel = () => {
    const h = user()?.handicap_index ?? user()?.handicapIndex;
    return h !== undefined && h !== null ? `HCP ${h}` : 'Set HCP';
  };

  const handleQuickJoin = (e: Event) => {
    e.preventDefault();
    const code = joinCode().trim().toUpperCase();
    if (!code) return;
    navigate(`/bets/join/${code}`);
  };

  return (
    <PageShell>
      {/* Player Clubhouse Banner */}
      <header class="flex items-center justify-between gap-3">
        <div class="flex items-center gap-3 min-w-0">
          <PlayerAvatar name={displayName()} size="lg" badge="⛳" />
          <div class="min-w-0">
            <div class="text-[11px] font-black uppercase tracking-widest text-ch-gold">
              Clubhouse Hub
            </div>
            <h1 class="font-display text-2xl sm:text-3xl font-extrabold text-ch-ink tracking-tight truncate">
              Hey, {displayName()}
            </h1>
          </div>
        </div>
        <A href="/settings">
          <Badge tone="gold" size="md" mono>
            {handicapLabel()}
          </Badge>
        </A>
      </header>

      {/* Live On-Course Activity */}
      <Show when={activeMatch() || activeRound()}>
        <div class="space-y-3">
          <SectionHeader title="On the Course Right Now" tone="gold" />
          <Show when={activeMatch()}>
            {(m) => (
              <HeroTile
                href={`/bets/${m().id}`}
                tone="gold"
                pulse
                eyebrow={`Live Money Match · Code ${m().joinCode}`}
                title={m().name}
                subtitle={`${m().courseName ? `${m().courseName} · ` : ''}${m().players.length} players · ${m().games.length} game${m().games.length === 1 ? '' : 's'}`}
                rightSlot={
                  <span class="px-3 py-1.5 rounded-xl bg-ch-gold text-ch-gold-ink font-display font-extrabold text-xs border border-ch-gold-deep border-b-[3px]">
                    Resume →
                  </span>
                }
              />
            )}
          </Show>

          <Show when={activeRound()}>
            {(r) => (
              <HeroTile
                href={`/stats/track/${r().id}?mode=playing`}
                tone="turf"
                pulse
                eyebrow="Active Stats Round"
                title={r().courseName}
                subtitle="Tap to continue tracking hole-by-hole stats"
                rightSlot={
                  <span class="px-3 py-1.5 rounded-xl bg-ch-turf text-ch-turf-ink font-display font-extrabold text-xs border border-ch-turf-deep border-b-[3px]">
                    Track →
                  </span>
                }
              />
            )}
          </Show>
        </div>
      </Show>

      {/* Main Sub-App Launcher */}
      <div class="space-y-3.5">
        <SectionHeader title="Your Golf Suite" />

        <HeroTile
          href="/bets"
          tone="gold"
          eyebrow="🎲 On-Course Action"
          title="Money Games"
          subtitle="Nassau, Wolf, Skins, Vegas, Presses, Hammers & throw-in Side Bets. Friendly tally only."
          icon="🏆"
          footer={
            <div class="flex flex-wrap items-center gap-1.5">
              <Badge tone="gold" size="xs">22+ Formats</Badge>
              <Badge tone="coral" size="xs">Press &amp; 2x Hammer</Badge>
              <Badge tone="azalea" size="xs">Side Bets Underneath</Badge>
              <Show when={completedMatchesCount() > 0}>
                <Badge tone="muted" size="xs">{completedMatchesCount()} played</Badge>
              </Show>
            </div>
          }
        />

        <HeroTile
          href="/stats"
          tone="turf"
          eyebrow="📊 Performance & Analytics"
          title="Golf Stats"
          subtitle="Track every hole, Strokes Gained, club bag distances, and compare rounds."
          icon="⛳"
          footer={
            <div class="flex items-center justify-between text-xs">
              <span class="font-bold text-ch-muted">
                {pastRounds().length} logged round{pastRounds().length === 1 ? '' : 's'}
              </span>
              <Badge tone="turf" size="xs">Syncs with Money Games</Badge>
            </div>
          }
        />
      </div>

      {/* Quick Join Room */}
      <Card padding="md" class="space-y-3">
        <div class="flex items-center justify-between gap-2">
          <span class="text-xs font-black uppercase tracking-wider text-ch-muted">
            Join a Buddy’s Match
          </span>
          <A href="/bets/guide" class="text-xs font-bold text-ch-gold hover:underline">
            📖 Rules Playbook →
          </A>
        </div>
        <form onSubmit={handleQuickJoin} class="flex gap-2">
          <div class="flex-1">
            <Input
              maxLength={6}
              mono
              value={joinCode()}
              onInput={(e) =>
                setJoinCode(e.currentTarget.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
              }
              placeholder="CODE (e.g. X7K9P2)"
              class="uppercase text-center"
            />
          </div>
          <Button type="submit" variant="gold" size="md" disabled={joinCode().trim().length < 4}>
            Join
          </Button>
        </form>
      </Card>
    </PageShell>
  );
}
