import { Show, onMount, createSignal } from 'solid-js';
import { createStore } from 'solid-js/store';
import { useNavigate, useParams, useSearchParams } from '@solidjs/router';
import { useAppContext } from '~/context/app_provider';

import {
  type LocalCourse,
  type LocalRound,
  type LocalHole,
} from '~/lib/reactive';
import {
  RoundsLocalStore,
  HolesLocalStore,
  ShotsLocalStore,
  CoursesLocalStore,
} from '~/lib/local';
import type { FairwayStatus, GIRStatus, HoleDefinition } from '~/lib/db';
import type { ShotData } from '~/components/shot_by_shot';
import { trackingMode, type TrackingMode } from '~/lib/tracking_mode';
import { showAlert, showConfirm } from '~/lib/dialog';

import { RoundSetup } from '~/components/round_setup';
import { RoundSummary, setStatsVersion } from '~/components/round_summary';
import { HoleDetailView } from '~/components/hole_detail_view';
import { HoleInputForm } from './hole_input_form';
import { Scorecard } from './scorecard';
import { validateHoleInput, validateAdvancedHoleInput } from './validation';
import { BetsStore, generateClientEventId } from '~/bets/bets_store';

type HoleUI = Omit<LocalHole, 'notSynced'>;

type ViewMode = 'playing' | 'view' | 'edit';
type TrackerStep =
  | 'setup'
  | 'playing'
  | 'summary'
  | 'viewing'
  | 'edit'
  | 'scorecard';

interface TrackerState {
  step: TrackerStep;
  loading: boolean;
  viewingHoleNum: number | null;
  editingHoleNum: number | null;
  inputViewMode: 'score' | 'map';
  /** Tracking mode locked at round start — does not change mid-round. */
  trackingMode: TrackingMode;
  userLat?: number;
  userLng?: number;
}

interface RoundState {
  id: number | null;
  data: LocalRound | null;
  courseName: string;
  holeDefinitions: Partial<HoleDefinition>[];
  holes: HoleUI[];
  currentHoleNum: number;
}

interface HoleInputState {
  par: number;
  score: number;
  putts: number;
  chips: number;
  penaltyDrops: number;
  fairwayStatus: FairwayStatus | null;
  girStatus: GIRStatus | null;
  proximity: number;
  fairwayBunker: boolean;
  greensideBunker: boolean;
  shots: ShotData[];
}

const defaultHoleInput: HoleInputState = {
  par: 4,
  score: 4,
  putts: 0,
  chips: 0,
  penaltyDrops: 0,
  fairwayStatus: 'hit',
  girStatus: 'hit',
  proximity: 20,
  fairwayBunker: false,
  greensideBunker: false,
  shots: [],
};

/* -------------------------
   Component
   ------------------------- */

export default function RoundTracker() {
  const navigate = useNavigate();
  const params = useParams<{ id?: string }>();
  const [searchParams, setSearchParams] = useSearchParams<{
    mode?: ViewMode;
    hole?: string;
  }>();
  const { mutations } = useAppContext();

  const [tracker, setTracker] = createStore<TrackerState>({
    step: 'setup',
    loading: true,
    viewingHoleNum: null,
    editingHoleNum: null,
    inputViewMode: 'score',
    trackingMode: 'legacy', // will be set on round start / load
  });

  const [round, setRound] = createStore<RoundState>({
    id: null,
    data: null,
    courseName: '',
    holeDefinitions: [],
    holes: [],
    currentHoleNum: 1,
  });

  const [saving, setSaving] = createSignal(false);
  const [holeInput, setHoleInput] =
    createStore<HoleInputState>(defaultHoleInput);

  const isRoundSynced = () =>
    !round.data?.active &&
    round.data?.notSynced === false &&
    !!round.data?.serverId;

  const buildHoleDataObj = (holeNum: number): Omit<LocalHole, 'id'> => {
    const isAdvanced = tracker.trackingMode === 'advanced';
    const shots = isAdvanced ? (holeInput.shots ?? []) : [];

    // In legacy mode, use the directly-entered aggregate fields.
    // In advanced mode, derive them from the shot data.
    let putts = holeInput.putts;
    let chips = holeInput.chips;
    let fairwayStatus = holeInput.fairwayStatus ?? undefined;
    let girStatus = holeInput.girStatus ?? undefined;
    let proximityToHole: number | undefined =
      holeInput.girStatus === 'hit' ? holeInput.proximity : undefined;
    let fairwayBunker = holeInput.fairwayBunker;
    let greensideBunker = holeInput.greensideBunker;

    if (isAdvanced && shots.length > 0) {
      putts = shots.filter((s) => s.startLie === 'green').length;
      chips = shots.filter(
        (s) =>
          s.startLie !== 'green' &&
          s.startLie !== 'tee' &&
          s.startDistanceYards <= 50,
      ).length;

      const shot1 = shots.find((s) => s.shotNumber === 1);
      if (shot1 && holeInput.par > 3) {
        if (shot1.endLie === 'fairway') fairwayStatus = 'hit';
        else if (shot1.missDirection === 'left') fairwayStatus = 'left';
        else if (shot1.missDirection === 'right') fairwayStatus = 'right';
        else fairwayStatus = undefined;
      }

      const greenShots = shots.filter((s) => s.endLie === 'green');
      const firstGreen = greenShots.sort((a, b) => a.shotNumber - b.shotNumber)[0];
      if (firstGreen) {
        const regulation = holeInput.par - 2;
        girStatus = firstGreen.shotNumber <= regulation ? 'hit' : undefined;
        proximityToHole = firstGreen.endDistanceFeet;
      } else {
        girStatus = undefined;
        proximityToHole = undefined;
      }

      fairwayBunker = shots.some(
        (s) => s.startLie === 'bunker' && s.startDistanceYards > 50,
      );
      greensideBunker = shots.some(
        (s) => s.startLie === 'bunker' && s.startDistanceYards <= 50,
      );
    }

    // Note: shots are NOT included here — they're written to the separate
    // `shots` Dexie table by ShotsLocalStore immediately after this call.
    // Including them here caused a DataCloneError because SolidJS reactive
    // proxies cannot be structured-cloned by IndexedDB.
    return {
      roundId: round.id as number,
      holeNumber: holeNum,
      par: holeInput.par,
      score: holeInput.score,
      putts,
      chips,
      penaltyDrops: holeInput.penaltyDrops,
      fairwayStatus,
      girStatus,
      fairwayBunker,
      greensideBunker,
      proximityToHole,
    } as Omit<LocalHole, 'id'>;
  };

  const resetHoleInput = (holeNum: number) => {
    const def = round.holeDefinitions.find((h) => h.holeNumber === holeNum);
    const parValue = def?.par ?? 4;

    setHoleInput({
      par: parValue,
      score: parValue,
      putts: 2,
      chips: 0,
      penaltyDrops: 0,
      fairwayStatus: 'hit',
      girStatus: 'hit',
      proximity: 20,
      fairwayBunker: false,
      greensideBunker: false,
      shots: [],
    });

    setTracker('inputViewMode', def?.lat && def?.lng ? 'map' : 'score');
  };

  const loadHoleForEditing = async (holeNum: number) => {
    const hole = round.holes.find((h) => h.holeNumber === holeNum);
    if (!hole) {
      resetHoleInput(holeNum);
      return;
    }

    // Load shots from IndexedDB for this hole
    let savedShots: ShotData[] = [];
    if (hole.id) {
      const dbShots = await ShotsLocalStore.getForHole(hole.id);
      savedShots = dbShots.map((s) => ({
        shotNumber: s.shotNumber,
        clubDefinitionId: s.clubDefinitionId,
        startDistanceYards: s.startDistanceYards,
        startLie: s.startLie,
        endDistanceYards: s.endDistanceYards,
        endDistanceFeet: s.endDistanceFeet,
        endLie: s.endLie,
        missDirection: s.missDirection,
      }));
    }

    setHoleInput({
      par: hole.par,
      score: hole.score,
      putts: hole.putts,
      chips: hole.chips,
      penaltyDrops: hole.penaltyDrops,
      fairwayStatus: hole.fairwayStatus ?? null,
      girStatus: hole.girStatus ?? null,
      proximity: hole.proximityToHole ?? 20,
      fairwayBunker: hole.fairwayBunker,
      greensideBunker: hole.greensideBunker,
      shots: savedShots,
    });

    setTracker('inputViewMode', 'score');
  };

  const refreshHolesFromDb = async (roundId: number) => {
    const dbHoles = await HolesLocalStore.getForRound(roundId);

    const holesUI: HoleUI[] = dbHoles.map((h) => ({
      id: h.id,
      roundId: h.roundId,
      holeNumber: h.holeNumber,
      par: h.par,
      score: h.score,
      putts: h.putts,
      chips: h.chips,
      penaltyDrops: h.penaltyDrops,
      fairwayStatus: h.fairwayStatus,
      girStatus: h.girStatus,
      fairwayBunker: h.fairwayBunker,
      greensideBunker: h.greensideBunker,
      proximityToHole: h.proximityToHole,
    }));
    holesUI.sort((a, b) => a.holeNumber - b.holeNumber);

    setRound('holes', holesUI);
  };

  const findFirstIncompleteHole = (
    existingHoles: HoleUI[],
    totalHoles: number = 18,
  ): number => {
    const completedHoles = new Set(existingHoles.map((h) => h.holeNumber));
    for (let i = 1; i <= totalHoles; i++) {
      if (!completedHoles.has(i)) return i;
    }
    return totalHoles + 1;
  };

  const startRound = async (course?: LocalCourse) => {
    const name = course?.name || round.courseName;
    if (!name) return;

    try {
      const now = new Date().toISOString();

      let courseId = course?.serverId ?? course?.id;
      let holeDefs: Partial<HoleDefinition>[] = course?.holeDefinitions ?? [];

      if (courseId && holeDefs.length === 0) {
        try {
          const full = await CoursesLocalStore.fetchById(courseId);
          if (full) {
            courseId = full.serverId ?? full.id;
            holeDefs = full.holeDefinitions ?? [];
          }
        } catch (e) {
          console.error('Failed to fetch full course details', e);
        }
      }

      const payload: Omit<LocalRound, 'id' | 'notSynced'> = {
        courseId: courseId ?? 0,
        date: now,
        totalScore: 0,
        courseName: name,
        createdAt: now,
        endedAt: undefined,
        active: true,
        holes: [],
      };

      const newRound = await RoundsLocalStore.create(payload);

      await refreshHolesFromDb(newRound.id!);

      setRound({
        id: newRound.id!,
        data: newRound,
        courseName: name,
        holeDefinitions: holeDefs,
        holes: [],
        currentHoleNum: 1,
      });

      // Snapshot the global tracking mode at round start — locked for the duration
      setTracker('trackingMode', trackingMode());
      navigate(`/stats/track/${newRound.id}?mode=playing`);
      resetHoleInput(1);
      setTracker('step', 'playing');
    } catch (e) {
      console.error('Failed to start round', e);
    }
  };

  const doSaveHole = async (holeNum: number) => {
    if (!round.id) return;

    const holePayload = buildHoleDataObj(holeNum);
    const savedHole = await HolesLocalStore.addOrUpdate(round.id, holePayload);

    // Mirror hole score & putts into any active Money Match linked to this Stats round
    try {
      const localMatches = await BetsStore.listLocal();
      const roundServerId = round.data?.serverId;
      for (const m of localMatches) {
        if (m.status !== 'active' || !m.id) continue;
        const linkedPlayer = m.players.find(
          (p) =>
            p.linkedRoundId &&
            (p.linkedRoundId === round.id || (roundServerId && p.linkedRoundId === roundServerId)),
        );
        if (linkedPlayer) {
          if (holePayload.par >= 3 && holePayload.par <= 6) {
            await BetsStore.updateHoleMeta(m.id, holeNum, { par: holePayload.par });
          }
          await BetsStore.appendEvents(m.id, [
            {
              clientEventId: generateClientEventId(),
              holeNumber: holeNum,
              eventType: 'hole_score',
              actorPlayerId: linkedPlayer.id,
              payload: {
                scores: {
                  [linkedPlayer.id]: {
                    gross: holePayload.score,
                    putts: holePayload.putts,
                    greensideBunker: Boolean(holePayload.greensideBunker),
                    penaltyDrops: holePayload.penaltyDrops ?? 0,
                  },
                },
              },
            },
          ]);
        }
      }
    } catch {
      // Non-blocking mirror
    }

    // Persist shots to IndexedDB
    // Only write shots in advanced mode
    if (tracker.trackingMode === 'advanced' && savedHole.id && holeInput.shots.length > 0) {
      await ShotsLocalStore.saveForHole(
        savedHole.id,
        round.id,
        holeInput.shots.map((s) => ({
          shotNumber: s.shotNumber,
          clubDefinitionId: s.clubDefinitionId,
          startDistanceYards: s.startDistanceYards,
          startLie: s.startLie,
          endDistanceYards: s.endDistanceYards,
          endDistanceFeet: s.endDistanceFeet,
          endLie: s.endLie,
          missDirection: s.missDirection,
        })),
      );
    }

    await refreshHolesFromDb(round.id);

    const totalScore = round.holes.reduce((acc, h) => acc + (h.score ?? 0), 0);
    await RoundsLocalStore.update(round.id, { totalScore });

    if (holeNum === 18) {
      setSearchParams({ mode: undefined, hole: undefined });
      setTracker('step', 'summary');
    } else {
      const nextHole = holeNum + 1;
      setRound('currentHoleNum', nextHole);
      await loadHoleForEditing(nextHole);
    }
  };

  const saveHole = async () => {
    if (!round.id) return;

    const holeNum = round.currentHoleNum;

    const validation =
      tracker.trackingMode === 'advanced'
        ? validateAdvancedHoleInput({
            score: holeInput.score,
            shotCount: holeInput.shots.length,
          })
        : validateHoleInput({
            score: holeInput.score,
            putts: holeInput.putts,
          });

    if (!validation.ok) {
      showConfirm(validation.message, {
        title: validation.title,
        confirmLabel: 'Save Anyway',
        cancelLabel: tracker.trackingMode === 'advanced' ? 'Fix Shots' : 'Fix Score',
        onConfirm: async () => {
          try {
            await doSaveHole(holeNum);
          } catch (e) {
            console.error('Failed to save hole', e);
          }
        },
      });
      return;
    }

    try {
      await doSaveHole(holeNum);
    } catch (e) {
      console.error('Failed to save hole', e);
    }
  };

  const persistHoleEdit = async (holeNum: number) => {
    if (!round.id) return;
    const holePayload = buildHoleDataObj(holeNum);
    const savedHole = await HolesLocalStore.addOrUpdate(round.id, holePayload);

    if (tracker.trackingMode === 'advanced' && savedHole.id && holeInput.shots.length > 0) {
      await ShotsLocalStore.saveForHole(
        savedHole.id,
        round.id,
        holeInput.shots.map((s) => ({
          shotNumber: s.shotNumber,
          clubDefinitionId: s.clubDefinitionId,
          startDistanceYards: s.startDistanceYards,
          startLie: s.startLie,
          endDistanceYards: s.endDistanceYards,
          endDistanceFeet: s.endDistanceFeet,
          endLie: s.endLie,
          missDirection: s.missDirection,
        })),
      );
    }

    await refreshHolesFromDb(round.id);
    const totalScore = round.holes.reduce((acc, h) => acc + (h.score ?? 0), 0);
    await RoundsLocalStore.updateP(round.id, { totalScore });
    setStatsVersion((v) => v + 1);
  };

  const doSaveEditedHole = async (holeNum: number) => {
    await persistHoleEdit(holeNum);
    setTracker({ editingHoleNum: null, step: 'summary' });
    setSearchParams({ mode: undefined, hole: undefined });
  };

  const editPrevHole = async () => {
    const holeNum = tracker.editingHoleNum;
    if (!holeNum || holeNum <= 1) return;
    await persistHoleEdit(holeNum);
    const prev = holeNum - 1;
    setRound('currentHoleNum', prev);
    await loadHoleForEditing(prev);
    setTracker({ editingHoleNum: prev });
    setSearchParams({ mode: 'edit', hole: String(prev) });
  };

  const editNextHole = async () => {
    const holeNum = tracker.editingHoleNum;
    if (!holeNum) return;
    const maxHole = round.holeDefinitions.length || 18;
    if (holeNum >= maxHole) return;
    await persistHoleEdit(holeNum);
    const next = holeNum + 1;
    setRound('currentHoleNum', next);
    await loadHoleForEditing(next);
    setTracker({ editingHoleNum: next });
    setSearchParams({ mode: 'edit', hole: String(next) });
  };

  const saveEditedHole = async () => {
    if (!round.id || !tracker.editingHoleNum) return;

    const holeNum = tracker.editingHoleNum;

    const validation =
      tracker.trackingMode === 'advanced'
        ? validateAdvancedHoleInput({
            score: holeInput.score,
            shotCount: holeInput.shots.length,
          })
        : validateHoleInput({
            score: holeInput.score,
            putts: holeInput.putts,
          });

    if (!validation.ok) {
      showConfirm(validation.message, {
        title: validation.title,
        confirmLabel: 'Save Anyway',
        cancelLabel: tracker.trackingMode === 'advanced' ? 'Fix Shots' : 'Fix Score',
        onConfirm: async () => {
          try {
            await doSaveEditedHole(holeNum);
          } catch (e) {
            console.error('Failed to save edited hole', e);
          }
        },
      });
      return;
    }

    try {
      await doSaveEditedHole(holeNum);
    } catch (e) {
      console.error('Failed to save edited hole', e);
    }
  };

  const prevHole = async () => {
    if (round.currentHoleNum <= 1) return;
    const prevHoleNum = round.currentHoleNum - 1;
    setRound('currentHoleNum', prevHoleNum);
    await loadHoleForEditing(prevHoleNum);
  };

  const finishRound = async () => {
    if (!round.id) return;
    setSaving(true);

    const totalScore = round.holes.reduce((acc, h) => acc + (h.score ?? 0), 0);

    try {
      const updated = await RoundsLocalStore.completeRound(round.id, totalScore);
      if (updated) setRound('data', updated);
    } catch (e) {
      console.error('Failed to finish round', e);
    } finally {
      setSaving(false);
    }
  };

  const handleHoleClick = (holeNum: number) => {
    setTracker({ viewingHoleNum: holeNum, step: 'viewing' });
    setSearchParams({ mode: 'view', hole: String(holeNum) });
  };

  const handleEdit = async () => {
    if (!round.id) return;
    setRound('currentHoleNum', 1);
    await loadHoleForEditing(1);
    setTracker({ editingHoleNum: 1, step: 'edit' });
    setSearchParams({ mode: 'edit', hole: '1' });
  };

  const handleEditHole = async (holeNum: number) => {
    if (!round.id) return;
    setRound('currentHoleNum', holeNum);
    await loadHoleForEditing(holeNum);
    setTracker({ editingHoleNum: holeNum, step: 'edit' });
    setSearchParams({ mode: 'edit', hole: String(holeNum) });
  };

  const handleBackFromViewing = () => {
    setTracker({ viewingHoleNum: null, step: 'summary' });
    setSearchParams({ mode: undefined, hole: undefined });
  };

  const handleNavigateHoleInView = (num: number) => {
    setTracker('viewingHoleNum', num);
    setSearchParams({ mode: 'view', hole: String(num) });
  };

  const handleCancelEdit = () => {
    setTracker({ editingHoleNum: null, step: 'summary' });
    setSearchParams({ mode: undefined, hole: undefined });
  };

  const saveAsCourse = async () => {
    if (!round.id || round.holes.length === 0) return;

    const courseName = prompt(
      'Save this course for future rounds?\n\nCourse name:',
      round.courseName,
    );
    if (!courseName) return;

    try {
      const newCourse = await CoursesLocalStore.create({
        name: courseName,
        city: '',
        state: '',
        lat: 0,
        lng: 0,
        status: 'draft',
        holeDefinitions: round.holes.map((h) => ({
          holeNumber: h.holeNumber,
          par: h.par,
          handicap: h.holeNumber,
        })),
      });

      if (newCourse?.id) {
        for (const hole of round.holes) {
          await CoursesLocalStore.upsertHole(newCourse.id, hole.holeNumber, {
            holeNumber: hole.holeNumber,
            par: hole.par,
            handicap: hole.holeNumber,
          });
        }

        showAlert(
          `Course "${courseName}" saved! You can now select it for future rounds.`,
          { title: 'Course Saved', variant: 'success' },
        );
      }
    } catch (e) {
      console.error('Failed to save course', e);
      showAlert('Failed to save course. Please try again.', {
        title: 'Error',
        variant: 'error',
      });
    }
  };

  onMount(async () => {
    const idStr = params.id;
    const mode = searchParams.mode;
    const holeStr = searchParams.hole;

    if (!idStr) {
      setTracker({ loading: false, step: 'setup' });
      return;
    }

    const rid = parseInt(idStr, 10);
    if (isNaN(rid)) {
      setTracker({ loading: false, step: 'setup' });
      return;
    }

    try {
      const roundData = await RoundsLocalStore.getById(rid);
      if (!roundData) {
        navigate('/track');
        return;
      }

      let holeDefs: Partial<HoleDefinition>[] = [];
      if (roundData.courseId) {
        try {
          const fullCourse = await CoursesLocalStore.fetchById(roundData.courseId);
          holeDefs = fullCourse?.holeDefinitions ?? [];
        } catch (e) {
          console.warn('Could not load course definitions', e);
        }
      }

      await refreshHolesFromDb(rid);
      const existingHoles = round.holes;

      setRound({
        id: rid,
        data: roundData,
        courseName: roundData.courseName,
        holeDefinitions: holeDefs,
        holes: existingHoles,
        currentHoleNum: 1,
      });

      // Auto-detect tracking mode: any existing hole with shots → advanced.
      // Otherwise fall back to the current global preference.
      const anyShots = await (async () => {
        for (const h of existingHoles) {
          if (h.id) {
            const shots = await ShotsLocalStore.getForHole(h.id);
            if (shots.length > 0) return true;
          }
        }
        return false;
      })();
      const resolvedMode: TrackingMode = anyShots ? 'advanced' : trackingMode();
      setTracker('trackingMode', resolvedMode);

      const roundEnded = !!roundData.endedAt;
      const numHoles = holeDefs.length || 18;

      if (mode === 'edit' && holeStr) {
        const holeNum = parseInt(holeStr, 10);
        if (!isNaN(holeNum) && holeNum >= 1 && holeNum <= 18) {
          setRound('currentHoleNum', holeNum);
          await loadHoleForEditing(holeNum);
          setTracker({ editingHoleNum: holeNum, step: 'edit', loading: false });
        } else {
          setTracker({ step: 'summary', loading: false });
        }
      } else if (mode === 'view' && holeStr) {
        const holeNum = parseInt(holeStr, 10);
        if (!isNaN(holeNum)) {
          setTracker({ viewingHoleNum: holeNum, step: 'viewing', loading: false });
        } else {
          setTracker({ step: 'summary', loading: false });
        }
      } else if (roundEnded) {
        setTracker({ step: 'summary', loading: false });
      } else {
        const nextHole = findFirstIncompleteHole(existingHoles, numHoles);

        if (nextHole > numHoles) {
          setTracker({ step: 'summary', loading: false });
        } else {
          setRound('currentHoleNum', nextHole);
          await loadHoleForEditing(nextHole);
          setTracker({ step: 'playing', loading: false });

          if (mode !== 'playing') {
            setSearchParams({ mode: 'playing' });
          }
        }
      }
    } catch (e) {
      console.error('Failed to load round', e);
      navigate('/track');
    }
  });

  const handleDelete = async () => {
    if (round.id) {
      await mutations.rounds.deleteRound.mutate(round.id!);
      navigate('/');
    }
  };

  const handleEndRound = () => {
    if (!round.id) return;
    showConfirm(
      'This will mark the round as complete and sync it to the server.',
      {
        title: 'End Round',
        confirmLabel: 'End Round',
        destructive: true,
        onConfirm: async () => {
          await mutations.rounds.endRound.mutate(round.id!);
          navigate('/');
        },
      },
    );
  };

  const handleOpenScorecard = () => {
    setTracker('step', 'scorecard');
  };

  const handleScorecardHoleClick = async (holeNum: number) => {
    setRound('currentHoleNum', holeNum);
    const hasScore = round.holes.some((h) => h.holeNumber === holeNum);
    if (hasScore) {
      await loadHoleForEditing(holeNum);
      setTracker({ editingHoleNum: holeNum, step: 'edit' });
      setSearchParams({ mode: 'edit', hole: String(holeNum) });
    } else {
      resetHoleInput(holeNum);
      setTracker({ step: 'playing' });
      setSearchParams({ mode: 'playing' });
    }
  };

  return (
    <div class="min-h-screen flex flex-col bg-golf-dark text-white">
      <Show when={!tracker.loading} fallback={null}>
        <Show when={tracker.step === 'setup'}>
          <RoundSetup
            courseName={() => round.courseName}
            setCourseName={(v) =>
              setRound(
                'courseName',
                typeof v === 'function' ? v(round.courseName) : v,
              )
            }
            onStart={startRound}
          />
        </Show>

        <Show when={tracker.step === 'playing' || tracker.step === 'edit'}>
          <HoleInputForm
            tracker={tracker}
            round={round}
            setTracker={setTracker}
            handleCancelEdit={handleCancelEdit}
            saveEditedHole={saveEditedHole}
            saveHole={saveHole}
            prevHole={prevHole}
            editPrevHole={editPrevHole}
            editNextHole={editNextHole}
            holeInput={holeInput}
            setHoleInput={setHoleInput}
            onEndRound={handleEndRound}
            onOpenScorecard={handleOpenScorecard}
          />
        </Show>

        <Show when={tracker.step === 'scorecard'}>
          <Scorecard
            courseName={round.courseName}
            holes={round.holes}
            currentHoleNum={round.currentHoleNum}
            totalHoles={round.holeDefinitions.length || 18}
            holeDefinitions={round.holeDefinitions}
            onHoleClick={handleScorecardHoleClick}
            onBack={() => setTracker('step', 'playing')}
          />
        </Show>

        <Show when={tracker.step === 'summary'}>
          <RoundSummary
            courseName={round.courseName}
            holes={round.holes}
            isSynced={isRoundSynced()}
            serverId={round.data?.serverId}
            onSave={finishRound}
            onDashboard={() => navigate('/')}
            loading={saving()}
            onHoleClick={handleHoleClick}
            onDelete={handleDelete}
            onEdit={handleEdit}
            onSaveAsCourse={saveAsCourse}
            showSaveAsCourse={!isRoundSynced() && round.data?.courseId === 0}
          />
        </Show>

        <Show when={tracker.step === 'viewing' && tracker.viewingHoleNum}>
          <Show
            when={round.holes.find(
              (h) => h.holeNumber === tracker.viewingHoleNum,
            )}
          >
            {(hole) => (
              <HoleDetailView
                holes={round.holes}
                hole={hole()}
                courseName={round.courseName}
                onBack={handleBackFromViewing}
                onNavigate={handleNavigateHoleInView}
                onEdit={() => handleEditHole(hole().holeNumber)}
              />
            )}
          </Show>
        </Show>
      </Show>
    </div>
  );
}
