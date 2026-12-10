import { A } from '@solidjs/router';
import { createSignal, For, onMount, Show, type Component, type Accessor, type Setter } from 'solid-js';
import { trackingMode } from '~/lib/tracking_mode';
import { CoursesLocalStore, type LocalCourse } from '~/lib/local';
import {
  extractCourseTees,
  STANDARD_TEES,
  type CourseTeeOption,
} from '~/lib/course_tees';
import {
  Badge,
  Button,
  Card,
  Input,
  PageHeader,
  PageShell,
  Select,
} from '~/components/ui';

type Course = LocalCourse;

interface RoundSetupProps {
  courseName: Accessor<string>;
  setCourseName: Setter<string>;
  onStart: (course?: Course) => void;
}

export const RoundSetup: Component<RoundSetupProps> = (props) => {
  const [courses, setCourses] = createSignal<LocalCourse[]>([]);
  const [selectedCourse, setSelectedCourse] = createSignal<LocalCourse | null>(null);
  const [availableTees, setAvailableTees] = createSignal<CourseTeeOption[]>([]);
  const [selectedTee, setSelectedTee] = createSignal<CourseTeeOption | null>(null);
  const [freeformTee, setFreeformTee] = createSignal<string>('White');

  onMount(async () => {
    try {
      const local = await CoursesLocalStore.getAll();
      setCourses(local);
      CoursesLocalStore.search('')
        .then((synced) => {
          if (synced.length > 0) setCourses(synced);
        })
        .catch(() => {});
    } catch {
      // offline
    }
  });

  const handleSelectCourse = async (courseIdStr: string) => {
    if (!courseIdStr) {
      setSelectedCourse(null);
      setAvailableTees([]);
      setSelectedTee(null);
      return;
    }
    const found = courses().find(
      (c) => String(c.serverId ?? c.id) === courseIdStr,
    );
    if (!found) return;
    props.setCourseName(found.name);

    let hydrated = found.id ? await CoursesLocalStore.getById(found.id) : found;
    if ((!hydrated?.holeDefinitions || hydrated.holeDefinitions.length === 0) && found.serverId) {
      try {
        hydrated = await CoursesLocalStore.fetchById(found.serverId);
      } catch {
        // offline
      }
    }
    const finalCourse = hydrated ?? found;
    setSelectedCourse(finalCourse);
    const tees = extractCourseTees(finalCourse, 18);
    setAvailableTees(tees);
    setSelectedTee(tees[0] ?? null);
  };

  const handleStart = () => {
    const c = selectedCourse();
    const tee = selectedTee();
    if (c && tee && tee.holes.length > 0) {
      // Apply the selected tee's par & stroke index onto holeDefinitions
      const existingDefs = c.holeDefinitions ?? [];
      const teeAdjustedHoles = tee.holes.map((hm) => {
        const orig = existingDefs.find((d) => d.holeNumber === hm.holeNumber);
        return {
          ...orig,
          holeNumber: hm.holeNumber,
          par: hm.par,
          handicap: hm.handicap,
        };
      });
      props.onStart({ ...c, holeDefinitions: teeAdjustedHoles });
      return;
    }
    props.onStart(c ?? undefined);
  };

  return (
    <PageShell size="sm">
      <PageHeader
        backHref="/stats"
        eyebrow="Golf Stats"
        eyebrowTone="turf"
        title="New Round"
        subtitle="Pick a course & tees or enter a freeform course"
      />

      <Card tone="turf" padding="lg" class="space-y-4">
        <div class="text-center space-y-1">
          <div class="w-14 h-14 mx-auto rounded-2xl bg-ch-turf/15 border border-ch-turf/35 flex items-center justify-center text-2xl">
            ⛳
          </div>
          <h2 class="font-display text-xl font-extrabold text-ch-ink">
            Where are we playing?
          </h2>
        </div>

        <Show when={courses().length > 0}>
          <Select
            label="Saved Course (auto-populates Par & Stroke Index)"
            value={String(selectedCourse()?.serverId ?? selectedCourse()?.id ?? '')}
            onChange={(e) => handleSelectCourse(e.currentTarget.value)}
          >
            <option value="">Freeform / Manual course name</option>
            <For each={courses()}>
              {(c) => (
                <option value={String(c.serverId ?? c.id)}>
                  {c.name} {c.city ? `(${c.city})` : ''}
                </option>
              )}
            </For>
          </Select>
        </Show>

        <Input
          label="Course Name"
          type="text"
          placeholder="e.g. Augusta National"
          value={props.courseName()}
          onInput={(e) => {
            props.setCourseName(e.currentTarget.value);
            if (selectedCourse() && e.currentTarget.value !== selectedCourse()!.name) {
              setSelectedCourse(null);
              setAvailableTees([]);
              setSelectedTee(null);
            }
          }}
        />

        {/* Tee Selector */}
        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <label class="block text-xs font-bold text-ch-muted">
              {availableTees().length > 0
                ? 'Select Tees (auto-fills Par & SI)'
                : 'Select Tees'}
            </label>
            <Show when={selectedTee()}>
              {(t) => (
                <Badge tone="turf" size="xs" mono>
                  Par {t().totalPar} · {t().holesCount}H
                </Badge>
              )}
            </Show>
          </div>

          <Show
            when={availableTees().length > 0}
            fallback={
              <div class="flex flex-wrap gap-1.5">
                <For each={STANDARD_TEES}>
                  {(t) => {
                    const active = () => freeformTee() === t.name;
                    return (
                      <button
                        type="button"
                        onClick={() => setFreeformTee(t.name)}
                        class={`ch-btn-3d inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-display font-extrabold border-[1.5px] transition-all cursor-pointer ${
                          active()
                            ? 'bg-ch-turf/15 border-ch-turf text-ch-ink'
                            : 'bg-ch-inset border-ch-border text-ch-muted hover:text-ch-ink'
                        }`}
                      >
                        <span
                          class="w-3 h-3 rounded-full border border-black/30 shrink-0"
                          style={{ 'background-color': t.swatchHex }}
                        />
                        <span>{t.name}</span>
                      </button>
                    );
                  }}
                </For>
              </div>
            }
          >
            <div class="grid grid-cols-2 gap-2">
              <For each={availableTees()}>
                {(tee) => {
                  const active = () => selectedTee()?.id === tee.id;
                  return (
                    <button
                      type="button"
                      onClick={() => setSelectedTee(tee)}
                      class={`ch-btn-3d p-2.5 rounded-2xl border-[1.5px] text-left transition-all cursor-pointer ${
                        active()
                          ? 'bg-ch-turf/15 border-ch-turf shadow-sm'
                          : 'bg-ch-inset border-ch-border hover:border-ch-border-strong'
                      }`}
                    >
                      <div class="flex items-center gap-2">
                        <span
                          class="w-3.5 h-3.5 rounded-full border border-black/30 shrink-0"
                          style={{ 'background-color': tee.swatchHex }}
                        />
                        <span class="font-display font-extrabold text-xs text-ch-ink truncate">
                          {tee.name}
                        </span>
                      </div>
                      <div class="text-[11px] font-score text-ch-muted mt-1">
                        Par {tee.totalPar}
                        {tee.totalYardage > 0 ? ` · ${tee.totalYardage.toLocaleString()} yds` : ''}
                      </div>
                    </button>
                  );
                }}
              </For>
            </div>
          </Show>
        </div>

        <Button
          variant="turf"
          size="lg"
          fullWidth
          disabled={!props.courseName()}
          onClick={handleStart}
        >
          ⛳ Tee Off
        </Button>

        <div class="pt-2 border-t border-ch-border flex items-center justify-center gap-2 text-xs">
          <span class="text-ch-muted">Tracking Mode:</span>
          <Badge tone={trackingMode() === 'advanced' ? 'violet' : 'turf'} size="xs">
            {trackingMode() === 'advanced' ? 'Advanced (Shot-by-Shot)' : 'Legacy'}
          </Badge>
          <A href="/settings/tracking" class="text-ch-gold font-bold hover:underline">
            Change
          </A>
        </div>
      </Card>
    </PageShell>
  );
};
