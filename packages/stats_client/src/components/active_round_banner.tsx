import { Show } from 'solid-js';
import { useLocation } from '@solidjs/router';
import { useAppContext } from '~/context/app_provider';
import { ButtonLink, Card, LivePill } from '~/components/ui';

export default function ActiveRoundBanner() {
  const { activeRound } = useAppContext();
  const location = useLocation();

  return (
    <Show when={activeRound() && location.pathname === '/stats'}>
      <div class="fixed top-16 left-4 right-4 z-40 animate-ch-pop">
        <Card tone="turf" padding="md" class="max-w-md mx-auto flex items-center justify-between gap-3 shadow-2xl">
          <div class="min-w-0">
            <LivePill label="Active Round" tone="turf" />
            <div class="font-display font-extrabold text-ch-ink text-base truncate mt-1">
              {activeRound()!.courseName}
            </div>
            <div class="text-ch-muted text-xs">{activeRound()!.date}</div>
          </div>
          <ButtonLink href={`/stats/track/${activeRound()!.id}?mode=playing`} variant="turf" size="sm">
            Resume →
          </ButtonLink>
        </Card>
      </div>
    </Show>
  );
}
