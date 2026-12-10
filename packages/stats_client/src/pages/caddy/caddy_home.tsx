import { createResource, For, Show } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import { CoursesLocalStore } from '~/lib/local';
import {
  Badge,
  ButtonLink,
  Card,
  EmptyState,
  PageHeader,
  PageShell,
} from '~/components/ui';

const IS_PROD = import.meta.env.PROD;

function hasGpsData(course: any): boolean {
  return (course.holeDefinitions ?? []).some((h: any) => h.lat && h.lng);
}

function holeCount(course: any): number {
  return (course.holeDefinitions ?? []).length;
}

function gpsHoleCount(course: any): number {
  return (course.holeDefinitions ?? []).filter((h: any) => h.lat && h.lng).length;
}

export default function CaddyHome() {
  const navigate = useNavigate();

  const [courses] = createResource(async () => {
    const all = await CoursesLocalStore.getAll();
    const full = await Promise.all(all.map((c) => CoursesLocalStore.getById(c.id!)));
    return full.filter(Boolean).sort((a, b) => {
      const aGps = hasGpsData(a);
      const bGps = hasGpsData(b);
      if (aGps !== bGps) return aGps ? -1 : 1;
      return (a!.name ?? '').localeCompare(b!.name ?? '');
    });
  });

  return (
    <PageShell>
      <PageHeader
        backHref="/"
        eyebrow="📍 Live Distances"
        eyebrowTone="sky"
        title="GPS Caddy"
        subtitle="Pick a mapped course for live front, middle & back yardages"
      />

      <Show when={courses.loading}>
        <div class="space-y-3">
          {[1, 2, 3].map(() => (
            <div class="h-20 bg-ch-surface rounded-2xl animate-pulse border border-ch-border" />
          ))}
        </div>
      </Show>

      <Show when={!courses.loading && (courses() ?? []).length === 0}>
        <EmptyState
          emoji="📍"
          title="No mapped courses yet"
          subtitle="Build a course in the Course Builder to unlock live GPS yardages."
          action={
            <Show when={!IS_PROD}>
              <ButtonLink href="/courses/new" variant="sky" size="sm">
                Build a Course →
              </ButtonLink>
            </Show>
          }
        />
      </Show>

      <Show when={!courses.loading && (courses() ?? []).length > 0}>
        <div class="space-y-3">
          <For each={courses()}>
            {(course) => {
              const ready = hasGpsData(course);
              const total = holeCount(course);
              const gps = gpsHoleCount(course);

              return (
                <Card
                  tone={ready ? 'sky' : 'inset'}
                  interactive={ready}
                  padding="md"
                  onClick={() => ready && navigate(`/caddy/${course!.id}`)}
                  class={`flex items-center justify-between gap-3 ${!ready ? 'opacity-60' : ''}`}
                >
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2 flex-wrap">
                      <span class="font-display font-extrabold text-base text-ch-ink truncate">
                        {course!.name}
                      </span>
                      <Show when={course!.status === 'published'}>
                        <Badge tone="turf" size="xs">PUBLISHED</Badge>
                      </Show>
                    </div>
                    <div class="text-xs text-ch-muted mt-0.5">
                      {course!.city}
                      {course!.state ? `, ${course!.state}` : ''}
                    </div>
                    <div class="flex items-center gap-2 mt-2">
                      <Badge tone="muted" size="xs" mono>
                        {total} {total === 1 ? 'hole' : 'holes'}
                      </Badge>
                      <Badge tone={ready ? 'turf' : 'gold'} size="xs">
                        {ready ? '📍 GPS Ready' : `${gps}/${total} GPS`}
                      </Badge>
                    </div>
                  </div>
                  <div
                    class={`w-10 h-10 rounded-xl flex items-center justify-center text-lg shrink-0 ${
                      ready ? 'bg-ch-sky/20 text-ch-sky' : 'bg-ch-raised text-ch-subtle'
                    }`}
                  >
                    {ready ? '→' : '⚠️'}
                  </div>
                </Card>
              );
            }}
          </For>
        </div>

        <Show when={!IS_PROD}>
          <div class="pt-4 flex justify-center">
            <ButtonLink href="/courses" variant="surface" size="sm">
              🗺️ Manage / Build Courses
            </ButtonLink>
          </div>
        </Show>
      </Show>
    </PageShell>
  );
}
