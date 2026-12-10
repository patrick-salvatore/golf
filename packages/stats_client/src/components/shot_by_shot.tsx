/**
 * ShotByShot — shot-by-shot tracking workflow for the HoleInputForm.
 *
 * Replaces the old FairwayInput / ApproachInput / RecoveryInput / ChipsInput /
 * PuttInput sections with a single sequential shot entry UI.
 *
 * Each shot records: club, starting distance/lie, ending distance/lie.
 * From this data the server derives all aggregate stats (putts, chips,
 * fairway status, GIR, proximity) and computes all 4 SG categories.
 */

import {
  For,
  Show,
  createSignal,
  createMemo,
  Accessor,
} from 'solid-js';
import type { Club, ShotStartLie, ShotEndLie, MissDirection } from '~/lib/db';

// ── Types ──────────────────────────────────────────────────────────────────

export interface ShotData {
  shotNumber: number;
  clubDefinitionId?: number;
  startDistanceYards: number;
  startLie: ShotStartLie;
  endDistanceYards?: number;
  endDistanceFeet?: number;
  endLie: ShotEndLie;
  missDirection?: MissDirection;
}

interface ShotByShotProps {
  shots: Accessor<ShotData[]>;
  setShots: (shots: ShotData[]) => void;
  par: Accessor<number>;
  score: Accessor<number>;
  clubs: Club[];
}

// ── Label helpers ──────────────────────────────────────────────────────────

const LIE_LABELS: Record<string, string> = {
  tee: 'Tee',
  fairway: 'Fairway',
  rough: 'Rough',
  bunker: 'Bunker',
  penalty: 'Penalty',
  green: 'Green',
  recovery: 'Recovery',
  holed: 'Holed',
};

const LIE_COLORS: Record<string, string> = {
  tee: 'text-sky-400',
  fairway: 'text-emerald-400',
  rough: 'text-amber-400',
  bunker: 'text-yellow-300',
  penalty: 'text-red-400',
  green: 'text-teal-400',
  recovery: 'text-orange-400',
  holed: 'text-emerald-500',
};

function lieLabel(lie: string): string {
  return LIE_LABELS[lie] ?? lie;
}

function lieColor(lie: string): string {
  return LIE_COLORS[lie] ?? 'text-slate-300';
}

function formatDistance(shot: ShotData): string {
  if (shot.endLie === 'holed') return 'Holed';
  if (shot.endLie === 'green' && shot.endDistanceFeet != null)
    return `${shot.endDistanceFeet}ft`;
  if (shot.endDistanceYards != null) return `${shot.endDistanceYards}yd`;
  return '';
}

// ── ShotEditor — inline editor for adding / editing a single shot ──────────

interface ShotEditorProps {
  shot: Partial<ShotData>;
  shotNumber: number;
  prevShot?: ShotData;
  par: number;
  clubs: Club[];
  onSave: (shot: ShotData) => void;
  onCancel: () => void;
}

function ShotEditor(props: ShotEditorProps) {
  // Initialise from existing shot or smart defaults from prev shot
  const initStartLie = (): ShotStartLie => {
    if (props.shot.startLie) return props.shot.startLie;
    if (props.prevShot) {
      const prevEnd = props.prevShot.endLie;
      if (prevEnd === 'holed') return 'green';
      return prevEnd as ShotStartLie;
    }
    return props.shotNumber === 1 ? 'tee' : 'fairway';
  };

  const initStartDist = (): number => {
    if (props.shot.startDistanceYards != null) return props.shot.startDistanceYards;
    if (props.prevShot) {
      return props.prevShot.endDistanceYards ?? props.prevShot.endDistanceFeet ?? 20;
    }
    return 0;
  };

  const [clubDefId, setClubDefId] = createSignal<number | undefined>(props.shot.clubDefinitionId);
  const [startLie, setStartLie] = createSignal<ShotStartLie>(initStartLie());
  const [startDist, setStartDist] = createSignal<number>(initStartDist());
  const [endLie, setEndLie] = createSignal<ShotEndLie>(
    props.shot.endLie ?? ('fairway' as ShotEndLie),
  );
  const [endDistYards, setEndDistYards] = createSignal<number>(
    props.shot.endDistanceYards ?? 100,
  );
  const [endDistFeet, setEndDistFeet] = createSignal<number>(
    props.shot.endDistanceFeet ?? 20,
  );
  const [missDir, setMissDir] = createSignal<MissDirection | undefined>(
    props.shot.missDirection,
  );

  const isOnGreen = createMemo(() => endLie() === 'green');
  const isHoled = createMemo(() => endLie() === 'holed');
  const showMissDir = createMemo(
    () =>
      props.par > 3 &&
      props.shotNumber === 1 &&
      endLie() !== 'fairway' &&
      endLie() !== 'holed',
  );

  const startLies: ShotStartLie[] = ['tee', 'fairway', 'rough', 'bunker', 'penalty', 'green', 'recovery'];
  const endLies: ShotEndLie[] = ['fairway', 'rough', 'bunker', 'green', 'holed', 'penalty', 'recovery'];

  const handleSave = () => {
    const shot: ShotData = {
      shotNumber: props.shotNumber,
      clubDefinitionId: clubDefId(),
      startDistanceYards: startDist(),
      startLie: startLie(),
      endLie: endLie(),
    };

    if (endLie() === 'green') {
      shot.endDistanceFeet = endDistFeet();
    } else if (endLie() !== 'holed') {
      shot.endDistanceYards = endDistYards();
    }

    if (showMissDir() && missDir()) {
      shot.missDirection = missDir();
    }

    props.onSave(shot);
  };

  return (
    <div class="bg-slate-800 rounded-2xl border border-white/10 p-4 space-y-4">
      <div class="flex items-center justify-between">
        <span class="text-xs font-bold text-slate-400 uppercase tracking-wider">
          Shot {props.shotNumber}
        </span>
        <button
          onClick={props.onCancel}
          class="text-slate-500 hover:text-white text-xs py-1 px-2 rounded-lg hover:bg-slate-700 transition-colors"
        >
          Cancel
        </button>
      </div>

      {/* Club selector */}
      <div>
        <div class="text-[11px] text-slate-400 font-bold uppercase tracking-wider mb-2">
          Club (optional)
        </div>
        <div class="overflow-x-auto pb-1 -mx-1 scrollbar-hide">
          <div class="flex gap-2 px-1 min-w-min">
            <button
              onClick={() => setClubDefId(undefined)}
              class={`flex-shrink-0 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                clubDefId() === undefined
                  ? 'bg-slate-600 border-slate-500 text-white'
                  : 'bg-slate-900 border-white/5 text-slate-500 hover:text-white'
              }`}
            >
              None
            </button>
            <For each={props.clubs.slice().sort((a, b) => (a.clubDefinitionId ?? 0) - (b.clubDefinitionId ?? 0))}>
              {(club) => (
                <button
                  onClick={() =>
                    setClubDefId(
                      clubDefId() === club.clubDefinitionId ? undefined : club.clubDefinitionId,
                    )
                  }
                  class={`flex-shrink-0 px-3 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                    clubDefId() === club.clubDefinitionId
                      ? 'bg-emerald-500 border-emerald-400 text-white'
                      : 'bg-slate-900 border-white/5 text-slate-400 hover:text-white hover:border-white/20'
                  }`}
                >
                  {club.name}
                </button>
              )}
            </For>
          </div>
        </div>
      </div>

      {/* Start lie */}
      <div>
        <div class="text-[11px] text-slate-400 font-bold uppercase tracking-wider mb-2">
          Start — Where is the ball?
        </div>
        <div class="flex flex-wrap gap-2">
          <For each={startLies}>
            {(lie) => (
              <button
                onClick={() => setStartLie(lie)}
                class={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                  startLie() === lie
                    ? 'bg-emerald-500 border-emerald-400 text-white'
                    : 'bg-slate-900 border-white/5 text-slate-400 hover:text-white'
                }`}
              >
                {lieLabel(lie)}
              </button>
            )}
          </For>
        </div>
      </div>

      {/* Start distance */}
      <Show when={startLie() !== 'green'}>
        <div>
          <div class="text-[11px] text-slate-400 font-bold uppercase tracking-wider mb-2">
            Distance to hole
          </div>
          <DistanceInput
            value={startDist()}
            onChange={setStartDist}
            unit="yds"
            min={0}
            max={600}
            step={1}
            quickSteps={[5, 10, 25]}
          />
        </div>
      </Show>

      <Show when={startLie() === 'green'}>
        <div>
          <div class="text-[11px] text-slate-400 font-bold uppercase tracking-wider mb-2">
            Distance to hole
          </div>
          <DistanceInput
            value={startDist()}
            onChange={setStartDist}
            unit="ft"
            min={1}
            max={100}
            step={1}
            quickSteps={[3, 5, 10]}
          />
        </div>
      </Show>

      {/* End lie */}
      <div>
        <div class="text-[11px] text-slate-400 font-bold uppercase tracking-wider mb-2">
          Result — Where did it go?
        </div>
        <div class="flex flex-wrap gap-2">
          <For each={endLies}>
            {(lie) => (
              <button
                onClick={() => setEndLie(lie)}
                class={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                  endLie() === lie
                    ? 'bg-emerald-500 border-emerald-400 text-white'
                    : 'bg-slate-900 border-white/5 text-slate-400 hover:text-white'
                }`}
              >
                {lieLabel(lie)}
              </button>
            )}
          </For>
        </div>
      </div>

      {/* End distance (yards) — for non-green, non-holed results */}
      <Show when={!isOnGreen() && !isHoled()}>
        <div>
          <div class="text-[11px] text-slate-400 font-bold uppercase tracking-wider mb-2">
            Distance remaining
          </div>
          <DistanceInput
            value={endDistYards()}
            onChange={setEndDistYards}
            unit="yds"
            min={0}
            max={600}
            step={1}
            quickSteps={[5, 10, 25]}
          />
        </div>
      </Show>

      {/* End distance (feet) — for green results */}
      <Show when={isOnGreen()}>
        <div>
          <div class="text-[11px] text-slate-400 font-bold uppercase tracking-wider mb-2">
            Proximity to hole
          </div>
          <DistanceInput
            value={endDistFeet()}
            onChange={setEndDistFeet}
            unit="ft"
            min={1}
            max={100}
            step={1}
            quickSteps={[3, 5, 10]}
          />
        </div>
      </Show>

      {/* Miss direction for tee shots */}
      <Show when={showMissDir()}>
        <div>
          <div class="text-[11px] text-slate-400 font-bold uppercase tracking-wider mb-2">
            Miss Direction
          </div>
          <div class="flex gap-2">
            {(['left', 'right'] as MissDirection[]).map((dir) => (
              <button
                onClick={() => setMissDir(missDir() === dir ? undefined : dir)}
                class={`flex-1 py-2 rounded-xl border text-sm font-bold transition-all ${
                  missDir() === dir
                    ? 'bg-amber-500 border-amber-400 text-white'
                    : 'bg-slate-900 border-white/5 text-slate-400 hover:text-white'
                }`}
              >
                {dir === 'left' ? '← Left' : 'Right →'}
              </button>
            ))}
          </div>
        </div>
      </Show>

      {/* Save button */}
      <button
        onClick={handleSave}
        class="w-full bg-emerald-500 hover:bg-emerald-400 text-white py-3 rounded-xl font-bold text-sm active:scale-[0.98] transition-all"
      >
        Save Shot {props.shotNumber}
      </button>
    </div>
  );
}

// ── DistanceInput — numeric stepper with quick-tap increments ─────────────

interface DistanceInputProps {
  value: number;
  onChange: (v: number) => void;
  unit: string;
  min: number;
  max: number;
  step: number;
  quickSteps: number[];
}

function DistanceInput(props: DistanceInputProps) {
  const clamp = (v: number) => Math.max(props.min, Math.min(props.max, v));

  return (
    <div class="space-y-2">
      <div class="flex items-center gap-2">
        <button
          onClick={() => props.onChange(clamp(props.value - 1))}
          class="w-10 h-10 flex items-center justify-center rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-bold text-lg active:scale-95 transition-all"
        >
          −
        </button>
        <input
          type="number"
          value={props.value}
          min={props.min}
          max={props.max}
          onInput={(e) => {
            const v = parseInt((e.target as HTMLInputElement).value, 10);
            if (!isNaN(v)) props.onChange(clamp(v));
          }}
          class="flex-1 text-center text-xl font-bold text-white bg-slate-900 border border-white/10 rounded-xl py-2 focus:outline-none focus:border-emerald-500"
        />
        <span class="text-sm text-slate-400 w-8">{props.unit}</span>
        <button
          onClick={() => props.onChange(clamp(props.value + 1))}
          class="w-10 h-10 flex items-center justify-center rounded-xl bg-slate-700 hover:bg-slate-600 text-white font-bold text-lg active:scale-95 transition-all"
        >
          +
        </button>
      </div>
      <div class="flex gap-2 justify-center">
        {props.quickSteps.map((step) => (
          <button
            onClick={() => props.onChange(clamp(props.value + step))}
            class="text-[11px] text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 border border-white/5 px-2 py-1 rounded-lg transition-colors"
          >
            +{step}
          </button>
        ))}
        {props.quickSteps.map((step) => (
          <button
            onClick={() => props.onChange(clamp(props.value - step))}
            class="text-[11px] text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 border border-white/5 px-2 py-1 rounded-lg transition-colors"
          >
            -{step}
          </button>
        ))}
      </div>
    </div>
  );
}

// ── ShotRow — compact summary of a saved shot ─────────────────────────────

function ShotRow(props: {
  shot: ShotData;
  clubs: Club[];
  onEdit: () => void;
  onDelete: () => void;
}) {
  const club = createMemo(() =>
    props.clubs.find((c) => c.clubDefinitionId === props.shot.clubDefinitionId),
  );

  const distFrom = createMemo(() => {
    if (props.shot.startLie === 'green') {
      return `${props.shot.startDistanceYards ?? props.shot.endDistanceFeet ?? '?'}ft`;
    }
    return `${props.shot.startDistanceYards}yd`;
  });

  return (
    <div class="flex items-center gap-3 bg-slate-800/60 border border-white/5 rounded-xl px-3 py-2.5">
      <div class="w-6 h-6 rounded-full bg-slate-700 flex items-center justify-center text-[11px] font-bold text-slate-300 flex-shrink-0">
        {props.shot.shotNumber}
      </div>

      <div class="flex-1 min-w-0">
        <div class="flex items-center gap-2 flex-wrap">
          <Show when={club()}>
            <span class="text-xs font-bold text-emerald-400">{club()!.name}</span>
            <span class="text-slate-600 text-xs">·</span>
          </Show>
          <span class={`text-xs font-medium ${lieColor(props.shot.startLie)}`}>
            {lieLabel(props.shot.startLie)}
          </span>
          <span class="text-xs text-slate-500">{distFrom()}</span>
          <span class="text-slate-600 text-xs">→</span>
          <span class={`text-xs font-medium ${lieColor(props.shot.endLie)}`}>
            {lieLabel(props.shot.endLie)}
          </span>
          <Show when={formatDistance(props.shot)}>
            <span class="text-xs text-slate-500">{formatDistance(props.shot)}</span>
          </Show>
          <Show when={props.shot.missDirection}>
            <span class="text-xs text-amber-400">
              {props.shot.missDirection === 'left' ? '← L' : 'R →'}
            </span>
          </Show>
        </div>
      </div>

      <div class="flex gap-1 flex-shrink-0">
        <button
          onClick={props.onEdit}
          class="w-7 h-7 flex items-center justify-center rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-400 hover:text-white transition-colors"
        >
          <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
              d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
          </svg>
        </button>
        <button
          onClick={props.onDelete}
          class="w-7 h-7 flex items-center justify-center rounded-lg bg-slate-700 hover:bg-red-500/20 text-slate-400 hover:text-red-400 transition-colors"
        >
          <svg class="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2"
              d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
    </div>
  );
}

// ── Main ShotByShot component ─────────────────────────────────────────────

export function ShotByShot(props: ShotByShotProps) {
  // Which shot is being added/edited: null = none, -1 = adding new
  const [editingIdx, setEditingIdx] = createSignal<number | null>(null);

  const shotCount = createMemo(() => props.shots().length);
  const expectedShots = createMemo(() => props.score());

  const validation = createMemo(() => {
    const count = shotCount();
    const expected = expectedShots();
    if (count === 0) return null;
    if (count === expected) return { ok: true, message: `${count} shots match score` };
    if (count < expected)
      return {
        ok: false,
        message: `${count} shots entered, need ${expected - count} more`,
      };
    return {
      ok: false,
      message: `${count} shots entered, ${count - expected} too many`,
    };
  });

  const handleSaveShot = (shot: ShotData) => {
    const idx = editingIdx();
    const current = props.shots();

    if (idx === null) return;

    if (idx === -1) {
      // Adding new shot
      props.setShots([...current, { ...shot, shotNumber: current.length + 1 }]);
    } else {
      // Editing existing shot
      const updated = current.map((s, i) => (i === idx ? { ...shot, shotNumber: i + 1 } : s));
      props.setShots(updated);
    }

    setEditingIdx(null);
  };

  const handleDelete = (idx: number) => {
    const updated = props
      .shots()
      .filter((_, i) => i !== idx)
      .map((s, i) => ({ ...s, shotNumber: i + 1 }));
    props.setShots(updated);
  };

  const addingNew = createMemo(() => editingIdx() === -1);
  const editingShotIdx = createMemo(() => {
    const idx = editingIdx();
    return idx !== null && idx >= 0 ? idx : null;
  });

  return (
    <div class="space-y-3">
      {/* Header */}
      <div class="flex items-center justify-between">
        <h3 class="text-sm font-bold text-white">Shots</h3>
        <div class="flex items-center gap-2">
          <Show when={validation()}>
            <span
              class={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                validation()!.ok
                  ? 'text-emerald-400 bg-emerald-500/10'
                  : 'text-amber-400 bg-amber-500/10'
              }`}
            >
              {validation()!.message}
            </span>
          </Show>
          <Show when={shotCount() === 0}>
            <span class="text-[11px] text-slate-500">
              Enter shots in order to track SG
            </span>
          </Show>
        </div>
      </div>

      {/* Shot list */}
      <For each={props.shots()}>
        {(shot, i) => (
          <Show
            when={editingShotIdx() === i()}
            fallback={
              <ShotRow
                shot={shot}
                clubs={props.clubs}
                onEdit={() => setEditingIdx(i())}
                onDelete={() => handleDelete(i())}
              />
            }
          >
            <ShotEditor
              shot={shot}
              shotNumber={shot.shotNumber}
              prevShot={i() > 0 ? props.shots()[i() - 1] : undefined}
              par={props.par()}
              clubs={props.clubs}
              onSave={handleSaveShot}
              onCancel={() => setEditingIdx(null)}
            />
          </Show>
        )}
      </For>

      {/* Add new shot editor */}
      <Show when={addingNew()}>
        <ShotEditor
          shot={{}}
          shotNumber={shotCount() + 1}
          prevShot={shotCount() > 0 ? props.shots()[shotCount() - 1] : undefined}
          par={props.par()}
          clubs={props.clubs}
          onSave={handleSaveShot}
          onCancel={() => setEditingIdx(null)}
        />
      </Show>

      {/* Add Shot button */}
      <Show when={!addingNew() && editingShotIdx() === null}>
        <button
          onClick={() => setEditingIdx(-1)}
          class="w-full flex items-center justify-center gap-2 py-3 rounded-xl border border-dashed border-white/20 text-slate-400 hover:text-white hover:border-white/40 hover:bg-white/[0.02] transition-all text-sm font-medium active:scale-[0.99]"
        >
          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
          </svg>
          Add Shot {shotCount() + 1}
        </button>
      </Show>
    </div>
  );
}
