import { createSignal, For, onMount, Show } from 'solid-js';
import * as betsApi from '~/api/bets';
import type { BetSeriesRecord } from '~/bets/bets_db';
import { evaluateMatch, formatAmount } from '~/bets/engine';
import { BetsStore } from '~/bets/bets_store';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Input,
  LeaderboardRow,
  PageHeader,
  PageShell,
  SectionHeader,
} from '~/components/ui';

export default function SeriesList() {
  const [seriesList, setSeriesList] = createSignal<BetSeriesRecord[]>([]);
  const [loading, setLoading] = createSignal(true);
  const [newName, setNewName] = createSignal('');
  const [creating, setCreating] = createSignal(false);

  const load = async () => {
    try {
      const list = await betsApi.listSeries();
      setSeriesList(list);
    } catch {
      setSeriesList([]);
    } finally {
      setLoading(false);
    }
  };

  onMount(load);

  const handleCreate = async (e: Event) => {
    e.preventDefault();
    if (!newName().trim()) return;
    setCreating(true);
    try {
      await betsApi.createSeries({ name: newName().trim(), carryover_enabled: true });
      setNewName('');
      await load();
    } finally {
      setCreating(false);
    }
  };

  const aggregateSeries = (s: BetSeriesRecord) => {
    const byName: Record<string, number> = {};
    for (const m of s.matches || []) {
      const res = evaluateMatch(m);
      for (const p of m.players) {
        const key = p.username ? `@${p.username}` : p.displayName;
        byName[key] =
          Math.round(((byName[key] || 0) + (res.combined.netByPlayer[p.id] || 0)) * 100) / 100;
      }
    }
    return Object.entries(byName).sort((a, b) => b[1] - a[1]);
  };

  return (
    <PageShell>
      <PageHeader
        backHref="/bets"
        eyebrow="Multi-Round Tabs"
        title="Series & Golf Trips"
        subtitle="Cumulative running tallies across extended & linked matches"
      />

      <Card padding="md">
        <form onSubmit={handleCreate} class="flex gap-2">
          <div class="flex-1">
            <Input
              value={newName()}
              onInput={(e) => setNewName(e.currentTarget.value)}
              placeholder="New series (e.g. Scottsdale Trip 2026)"
            />
          </div>
          <Button type="submit" variant="gold" loading={creating()} disabled={!newName().trim()}>
            Create
          </Button>
        </form>
      </Card>

      <Show when={!loading() && seriesList().length === 0}>
        <EmptyState
          emoji="🏆"
          title="No Series Yet"
          subtitle="Tap “Run It Back” after any round to automatically track a running multi-round Series tab!"
        />
      </Show>

      <For each={seriesList()}>
        {(s) => {
          const standings = () => aggregateSeries(s);
          return (
            <Card tone="gold" padding="lg" class="space-y-4">
              <div class="flex items-start justify-between gap-2">
                <div>
                  <h2 class="font-display text-lg font-extrabold text-ch-ink">{s.name}</h2>
                  <p class="text-xs text-ch-muted mt-0.5">
                    {s.matches.length} round{s.matches.length === 1 ? '' : 's'} ·{' '}
                    {s.carryoverEnabled ? 'Carryover Tab ON' : 'Independent Rounds'}
                  </p>
                </div>
                <div class="flex items-center gap-2 shrink-0">
                  <Badge tone="gold" size="xs">{s.status.toUpperCase()}</Badge>
                  <ButtonLink href={`/bets/new?seriesId=${s.id}`} variant="turf" size="xs">
                    + Add Match
                  </ButtonLink>
                </div>
              </div>

              <Show when={standings().length > 0}>
                <div class="space-y-2">
                  <For each={standings()}>
                    {([name, amt], idx) => (
                      <LeaderboardRow
                        rank={idx() + 1}
                        name={name}
                        valueText={formatAmount(amt, s.stakeSymbol)}
                        numericValue={amt}
                      />
                    )}
                  </For>
                </div>
              </Show>

              <Show when={s.matches.length > 0}>
                <div class="pt-3 border-t border-ch-border space-y-2">
                  <SectionHeader title="Matches in Series" />
                  <For each={s.matches}>
                    {(m) => (
                      <Card
                        tone="inset"
                        padding="sm"
                        interactive
                        onClick={async () => {
                          const stored = await BetsStore.upsertFromServer(m);
                          window.location.href =
                            m.status === 'completed'
                              ? `/bets/${stored.id}/summary`
                              : `/bets/${stored.id}`;
                        }}
                        class="flex items-center justify-between text-xs"
                      >
                        <span class="font-display font-bold text-ch-ink">{m.name}</span>
                        <span class="text-ch-gold font-bold">
                          {m.courseName ? `${m.courseName} →` : 'Open →'}
                        </span>
                      </Card>
                    )}
                  </For>
                </div>
              </Show>
            </Card>
          );
        }}
      </For>
    </PageShell>
  );
}
