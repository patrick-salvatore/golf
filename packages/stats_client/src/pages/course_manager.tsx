import { createSignal, createEffect, Show, For } from 'solid-js';
import { useNavigate } from '@solidjs/router';
import * as courseApi from '~/api/courses';
import { courseDb } from '~/lib/course_db';
import { showAlert, showConfirm } from '~/lib/dialog';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  EmptyState,
  PageHeader,
  PageShell,
  SectionHeader,
} from '~/components/ui';

type Course = {
  id: number;
  name: string;
  city: string;
  state: string;
  status: 'draft' | 'published';
};

export default function CourseManager() {
  const navigate = useNavigate();
  const [courses, setCourses] = createSignal<Course[]>([]);
  const [loading, setLoading] = createSignal(true);

  createEffect(async () => {
    try {
      const data = await courseApi.getMyCourses();
      setCourses(data as Course[]);
    } catch (e) {
      console.error('Failed to load courses', e);
    } finally {
      setLoading(false);
    }
  });

  const drafts = () => courses().filter((c) => c.status === 'draft');
  const published = () => courses().filter((c) => c.status === 'published');

  const handleDeleteCourse = (course: Course, event: Event) => {
    event.stopPropagation();

    showConfirm(`Delete "${course.name}"? This cannot be undone.`, {
      title: 'Delete Course',
      confirmLabel: 'Delete',
      destructive: true,
      onConfirm: async () => {
        try {
          await courseDb.courses.where('id').equals(course.id).delete();
          await courseDb.hole_definitions.where('courseId').equals(course.id).delete();
          await courseApi.deleteCourse(course.id);
          setCourses(courses().filter((c) => c.id !== course.id));
        } catch (error) {
          console.error('Failed to delete course:', error);
          showAlert('Failed to delete course. Please try again.', {
            title: 'Error',
            variant: 'error',
          });
        }
      },
    });
  };

  return (
    <PageShell>
      <PageHeader
        backHref="/"
        eyebrow="🗺️ Course Studio"
        eyebrowTone="sky"
        title="Course Manager"
        subtitle="Build & publish course maps, pars, and stroke indexes for Clubhouse."
      />

      <ButtonLink href="/courses/new" variant="turf" size="lg" fullWidth>
        + Create New Course
      </ButtonLink>

      <Show
        when={!loading()}
        fallback={
          <div class="text-center py-10 text-ch-muted font-display font-bold animate-pulse">
            Loading courses...
          </div>
        }
      >
        <div class="space-y-6">
          <section class="space-y-3">
            <SectionHeader title={`Drafts (${drafts().length})`} tone="gold" />
            <Show
              when={drafts().length > 0}
              fallback={<EmptyState emoji="✏️" title="No drafts in progress" />}
            >
              <div class="space-y-2.5">
                <For each={drafts()}>
                  {(course) => (
                    <Card
                      tone="gold"
                      interactive
                      padding="md"
                      onClick={() => navigate(`/courses/${course.id}/edit`)}
                      class="flex items-center justify-between gap-3"
                    >
                      <div class="min-w-0">
                        <h3 class="font-display font-extrabold text-base text-ch-ink truncate">
                          {course.name || 'Untitled Course'}
                        </h3>
                        <p class="text-xs text-ch-muted">
                          {course.city}, {course.state}
                        </p>
                      </div>
                      <div class="flex items-center gap-2 shrink-0">
                        <Badge tone="gold" size="xs">Continue →</Badge>
                        <Button
                          variant="ghost"
                          size="xs"
                          class="text-ch-coral"
                          onClick={(e) => handleDeleteCourse(course, e)}
                        >
                          ✕
                        </Button>
                      </div>
                    </Card>
                  )}
                </For>
              </div>
            </Show>
          </section>

          <section class="space-y-3">
            <SectionHeader title={`Published (${published().length})`} tone="turf" />
            <Show
              when={published().length > 0}
              fallback={<EmptyState emoji="⛳" title="No published courses yet" />}
            >
              <div class="space-y-2.5">
                <For each={published()}>
                  {(course) => (
                    <Card
                      tone="turf"
                      interactive
                      padding="md"
                      onClick={() => navigate(`/courses/${course.id}/edit`)}
                      class="flex items-center justify-between gap-3"
                    >
                      <div class="min-w-0">
                        <div class="flex items-center gap-2">
                          <h3 class="font-display font-extrabold text-base text-ch-ink truncate">
                            {course.name}
                          </h3>
                          <Badge tone="turf" size="xs">LIVE</Badge>
                        </div>
                        <p class="text-xs text-ch-muted">
                          {course.city}, {course.state}
                        </p>
                      </div>
                      <div class="flex items-center gap-2 shrink-0">
                        <Badge tone="surface" size="xs">Edit</Badge>
                        <Button
                          variant="ghost"
                          size="xs"
                          class="text-ch-coral"
                          onClick={(e) => handleDeleteCourse(course, e)}
                        >
                          ✕
                        </Button>
                      </div>
                    </Card>
                  )}
                </For>
              </div>
            </Show>
          </section>
        </div>
      </Show>
    </PageShell>
  );
}
