import { For, Show } from 'solid-js';
import { A, useNavigate } from '@solidjs/router';
import { useAppContext } from '~/context/app_provider';
import { Trash2 } from '~/components/ui/icons';
import { showConfirm } from '~/lib/dialog';
import {
  Badge,
  Card,
  EmptyState,
  HeroTile,
  PageHeader,
  PageShell,
  SectionHeader,
} from '~/components/ui';

function formatDate(dateStr: string): string {
  try {
    return new Date(dateStr).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

export default function Home() {
  const navigate = useNavigate();
  const { pastRounds, activeRound, mutations } = useAppContext();

  const handleEndRound = (e: Event, roundId: number) => {
    e.preventDefault();
    e.stopPropagation();

    showConfirm('This will mark the round as complete and sync it to the server.', {
      title: 'End Round',
      confirmLabel: 'End Round',
      destructive: true,
      onConfirm: async () => {
        await mutations.rounds.endRound.mutate(roundId);
      },
    });
  };

  return (
    <PageShell>
      <PageHeader
        centered
        eyebrow="📊 Performance Tracker"
        eyebrowTone="turf"
        title="Golf Stats"
        subtitle="Track every hole, Strokes Gained, and watch your handicap drop."
      />

      {/* Primary Action Tiles */}
      <div class="space-y-3">
        <Show
          when={activeRound()}
          fallback={
            <HeroTile
              href="/stats/track"
              tone="turf"
              eyebrow="Tee Off"
              title="New Round"
              subtitle="Start logging scores, putts, fairways & Strokes Gained"
              icon="+"
            />
          }
        >
          {(ar) => (
            <HeroTile
              href={`/stats/track/${ar().id}?mode=playing`}
              tone="gold"
              pulse
              eyebrow="In Progress"
              title={ar().courseName}
              subtitle="Tap to resume tracking your round"
              rightSlot={
                <div class="flex items-center gap-2">
                  <span class="px-3 py-1.5 rounded-xl bg-ch-gold text-ch-gold-ink font-display font-extrabold text-xs border border-ch-gold-deep border-b-[3px]">
                    Resume →
                  </span>
                  <button
                    type="button"
                    onClick={(e) => handleEndRound(e, ar().id!)}
                    class="w-9 h-9 rounded-xl bg-ch-coral/20 hover:bg-ch-coral text-ch-coral hover:text-ch-coral-ink border border-ch-coral/40 flex items-center justify-center transition-colors"
                    title="End Round"
                  >
                    <Trash2 class="w-4 h-4" />
                  </button>
                </div>
              }
            />
          )}
        </Show>

        <HeroTile
          href="/stats/analytics"
          tone="sky"
          eyebrow="Trends & Strokes Gained"
          title="Analytics Dashboard"
          subtitle="Deep dive into scoring averages, GIR, putting & round comparisons"
          icon="📈"
        />

        <div class="grid grid-cols-2 gap-3">
          <A href="/stats/bag" class="block">
            <Card tone="turf" padding="sm" interactive class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-xl bg-ch-turf/15 border border-ch-turf/30 flex items-center justify-center text-xl">
                🏌️
              </div>
              <div>
                <div class="font-display font-extrabold text-sm text-ch-ink">My Bag</div>
                <div class="text-[11px] text-ch-muted">Edit clubs</div>
              </div>
            </Card>
          </A>

          <A href="/bets" class="block">
            <Card tone="gold" padding="sm" interactive class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-xl bg-ch-gold/15 border border-ch-gold/30 flex items-center justify-center text-xl">
                🎲
              </div>
              <div>
                <div class="font-display font-extrabold text-sm text-ch-ink">Money Games</div>
                <div class="text-[11px] text-ch-muted">Link &amp; bet</div>
              </div>
            </Card>
          </A>
        </div>
      </div>

      {/* Recent Rounds */}
      <section class="space-y-3">
        <SectionHeader
          title="Recent Rounds"
          tone="turf"
          rightSlot={
            <A href="/stats/history" class="text-xs font-bold text-ch-turf hover:underline">
              View All →
            </A>
          }
        />

        <Show
          when={pastRounds().length > 0}
          fallback={
            <EmptyState
              emoji="⛳"
              title="No rounds played yet"
              subtitle="Tee it up and track your first round to unlock analytics and Strokes Gained."
            />
          }
        >
          <div class="space-y-2.5">
            <For each={pastRounds().slice(0, 5)}>
              {(round) => (
                <Card
                  interactive
                  padding="md"
                  onClick={() => navigate(`/stats/track/${round.id}`)}
                  class="flex items-center justify-between gap-3"
                >
                  <div class="min-w-0">
                    <h3 class="font-display font-extrabold text-base text-ch-ink truncate">
                      {round.courseName}
                    </h3>
                    <div class="flex items-center gap-2 mt-1">
                      <Badge tone="muted" size="xs">
                        {formatDate(round.date)}
                      </Badge>
                      <Show when={round.notSynced}>
                        <Badge tone="gold" size="xs">Unsynced</Badge>
                      </Show>
                    </div>
                  </div>
                  <div class="text-right shrink-0">
                    <div class="font-score text-3xl font-extrabold text-ch-ink leading-none">
                      {round.totalScore}
                    </div>
                    <div class="text-[10px] font-black uppercase tracking-wider text-ch-muted mt-1">
                      Score
                    </div>
                  </div>
                </Card>
              )}
            </For>
          </div>
        </Show>
      </section>
    </PageShell>
  );
}
