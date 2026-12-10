import { createSignal, createMemo, For, Show } from 'solid-js';
import { A } from '@solidjs/router';
import { useAppContext } from '~/context/app_provider';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  PageHeader,
  PageShell,
} from '~/components/ui';

const ITEMS_PER_PAGE = 10;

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

export default function History() {
  const [page, setPage] = createSignal(1);
  const { pastRounds } = useAppContext();

  const allRounds = createMemo(() =>
    [...pastRounds()].sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    ),
  );

  const paginatedRounds = createMemo(() => {
    const offset = (page() - 1) * ITEMS_PER_PAGE;
    return allRounds().slice(offset, offset + ITEMS_PER_PAGE);
  });

  const totalPages = createMemo(() =>
    Math.ceil(allRounds().length / ITEMS_PER_PAGE),
  );

  return (
    <PageShell>
      <PageHeader
        backHref="/stats"
        eyebrow="Golf Stats"
        eyebrowTone="turf"
        title="Round History"
        subtitle={`${allRounds().length} logged round${allRounds().length === 1 ? '' : 's'}`}
      />

      <div class="space-y-3 min-h-[45vh]">
        <For each={paginatedRounds()}>
          {(round) => (
            <A href={`/stats/track/${round.id}`} class="block">
              <Card interactive padding="md" class="flex items-center justify-between gap-3">
                <div class="min-w-0">
                  <h3 class="font-display font-extrabold text-base text-ch-ink truncate">
                    {round.courseName}
                  </h3>
                  <div class="mt-1.5 flex items-center gap-2">
                    <Badge tone="muted" size="xs">{formatDate(round.date)}</Badge>
                    <Show when={round.notSynced}>
                      <Badge tone="gold" size="xs">Unsynced</Badge>
                    </Show>
                  </div>
                </div>
                <div class="text-right shrink-0">
                  <span class="font-score text-3xl font-extrabold text-ch-ink leading-none">
                    {round.totalScore}
                  </span>
                  <div class="text-[10px] font-black uppercase tracking-wider text-ch-muted mt-0.5">
                    Score
                  </div>
                </div>
              </Card>
            </A>
          )}
        </For>

        <Show when={paginatedRounds().length === 0}>
          <EmptyState
            emoji="⛳️"
            title="No round history yet"
            subtitle="Complete your first round in Golf Stats and it will appear right here."
          />
        </Show>
      </div>

      <Show when={totalPages() > 1}>
        <div class="flex justify-center items-center gap-4 pt-4 border-t border-ch-border">
          <Button
            variant="surface"
            size="sm"
            disabled={page() === 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            ← Prev
          </Button>
          <span class="font-score text-xs font-bold text-ch-muted">
            {page()} / {totalPages()}
          </span>
          <Button
            variant="surface"
            size="sm"
            disabled={page() >= totalPages()}
            onClick={() => setPage((p) => p + 1)}
          >
            Next →
          </Button>
        </div>
      </Show>
    </PageShell>
  );
}
