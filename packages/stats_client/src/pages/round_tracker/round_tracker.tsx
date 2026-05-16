import { Show, onMount, createSignal } from 'solid-js';
import { createStore, produce } from 'solid-js/store';
import { useNavigate, useParams, useSearchParams } from '@solidjs/router';
import { useAppContext } from '~/context/app_provider';

import {
  type LocalHole,
  type LocalClub,
  type LocalCourse,
  type LocalRound,
} from '~/lib/reactive';
import { RoundsLocalStore, HolesLocalStore, CoursesLocalStore } from '~/lib/local';
import type { FairwayStatus, GIRStatus, HoleDefinition } from '~/lib/db';
import { showAlert, showConfirm } from '~/lib/dialog';

/* ── Hole validation ──────────────────────────────────────────────────────
 *
 * Every stroke on a hole must be accounted for:
 *   score = club_swings + chips + putts + penalty_drops
 *
 * We only run the club check when at least one club is selected
 * (if no clubs are tracked we don't want to nag). Penalty drops are
 * always checked because they directly add to the score.
 * ───────────────────────────────────────────────────────────────────────── */
interface ValidationResult {
  ok: boolean;
  title: string;
  message: string;
}

function validateHoleInput(
  score: number,
  putts: number,
  chips: number,
  penaltyDrops: number,
  clubSequenceLength: number,
): ValidationResult {
  const hasClubs = clubSequenceLength > 0;
  const hasPenalty = penaltyDrops > 0;

  if (!hasClubs && !hasPenalty) {
    return { ok: true, title: '', message: '' };
  }

  const expected = clubSequenceLength + chips + putts + penaltyDrops;

  if (expected === score) {
    return { ok: true, title: '', message: '' };
  }

  const parts: string[] = [];
  if (clubSequenceLength > 0) parts.push(`${clubSequenceLength} club swing${clubSequenceLength !== 1 ? 's' : ''}`);
  if (chips > 0) parts.push(`${chips} chip${chips !== 1 ? 's' : ''}`);
  if (putts > 0) parts.push(`${putts} putt${putts !== 1 ? 's' : ''}`);
  if (penaltyDrops > 0) parts.push(`${penaltyDrops} penalty drop${penaltyDrops !== 1 ? 's' : ''}`);

  const breakdown = parts.join(' + ');
  const diff = score - expected;
  const direction = diff > 0 ? `${diff} more than` : `${Math.abs(diff)} fewer than`;

  const title = penaltyDrops > 0 && clubSequenceLength === 0
    ? 'Penalty Drop Not Accounted For'
    : 'Score Mismatch';

  const message =
    `Your score is ${score}, but ${breakdown} = ${expected} — that's ${direction} expected.\n\n` +
    (penaltyDrops > 0
      ? `You recorded ${penaltyDrops} penalty drop${penaltyDrops !== 1 ? 's' : ''}. Make sure the score reflects the extra stroke${penaltyDrops !== 1 ? 's' : ''}.`
      : `Check that your club sequence, chips, and putts all add up to your score.`);

  return { ok: false, title, message };
}

import { RoundSetup } from '~/components/round_setup';
import { RoundSummary } from '~/components/round_summary';
import { HoleDetailView } from '~/components/hole_detail_view';
import { HoleInputForm } from './hole_input_form';
import { Scorecard } from './scorecard';

/* -------------------------
   Local UI types (internal)
   ------------------------- */

type HoleUI = Omit<LocalHole, 'notSynced'>;

type ViewMode = 'playing' | 'view' | 'edit';
type TrackerStep = 'setup' | 'playing' | 'summary' | 'viewing' | 'edit' | 'scorecard';

interface TrackerState {
  step: TrackerStep;
  loading: boolean;
  viewingHoleNum: number | null;
  editingHoleNum: number | null;
  inputViewMode: 'score' | 'map';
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
  clubCounts: Record<number, number>; // clubId -> count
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
  clubCounts: {},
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
  const { clubs, mutations } = useAppContext();

  const [tracker, setTracker] = createStore<TrackerState>({
    step: 'setup',
    loading: true,
    viewingHoleNum: null,
    editingHoleNum: null,
    inputViewMode: 'score',
  });

  const [round, setRound] = createStore<RoundState>({
    id: null,
    data: null,
    courseName: '',
    holeDefinitions: [],
    holes: [],
    currentHoleNum: 1,
  });

  const [holeInput, setHoleInput] =
    createStore<HoleInputState>(defaultHoleInput);

  const isRoundSynced = () =>!round.data?.active  &&round.data?.notSynced === false && !!round.data?.serverId;
  const [saving, setSaving] = createSignal(false);

  const buildHoleDataObj = (holeNum: number): Omit<LocalHole, 'id'> => {
    // Convert club counts object to array (repeat club IDs by count)
    const clubIds: number[] = [];
    Object.entries(holeInput.clubCounts).forEach(([clubIdStr, count]) => {
      const clubId = parseInt(clubIdStr, 10);
      for (let i = 0; i < count; i++) {
        clubIds.push(clubId);
      }
    });

    return {
      roundId: round.id as number,
      holeNumber: holeNum,
      par: holeInput.par,
      score: holeInput.score,
      putts: holeInput.putts,
      chips: holeInput.chips,
      penaltyDrops: holeInput.penaltyDrops,
      fairwayStatus: holeInput.fairwayStatus ?? undefined,
      girStatus: holeInput.girStatus ?? undefined,
      fairwayBunker: holeInput.fairwayBunker,
      greensideBunker: holeInput.greensideBunker,
      proximityToHole:
        holeInput.girStatus === 'hit' ? holeInput.proximity : undefined,
      clubIds,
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
      fairwayStatus: 'hit',
      girStatus: 'hit',
      proximity: 20,
      fairwayBunker: false,
      greensideBunker: false,
      clubCounts: {},
    });

    setTracker('inputViewMode', def?.lat && def?.lng ? 'map' : 'score');
  };

  const loadHoleForEditing = (holeNum: number) => {
    const hole = round.holes.find((h) => h.holeNumber === holeNum);
    console.log(round.holes)
    if (!hole) {
      resetHoleInput(holeNum);
      return;
    }

    // Convert clubIds array to club counts object
    const clubCounts: Record<number, number> = {};
    if (hole.clubIds?.length) {
      hole.clubIds.forEach((clubId) => {
        clubCounts[clubId] = (clubCounts[clubId] || 0) + 1;
      });
    }

    setHoleInput({
      par: hole.par,
      score: hole.score,
      putts: hole.putts,
      chips: hole.chips,
      fairwayStatus: hole.fairwayStatus ?? null,
      girStatus: hole.girStatus ?? null,
      proximity: hole.proximityToHole ?? 20,
      fairwayBunker: hole.fairwayBunker,
      greensideBunker: hole.greensideBunker,
      clubCounts,
    });

    setTracker('inputViewMode', 'score');
  };

  const refreshHolesFromDb = async (roundId: number) => {
    const dbHoles = await HolesLocalStore.getForRound(roundId);
    // map DB holes (LocalHole) to UI HoleUI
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
      clubIds: h.clubIds ?? [],
    }));
    // ensure sorted
    holesUI.sort((a, b) => a.holeNumber - b.holeNumber);

    setRound('holes', holesUI);
  };

  const findFirstIncompleteHole = (
    existingHoles: HoleUI[],
    totalHoles: number = 18,
  ): number => {
    // Create a set of completed hole numbers
    const completedHoles = new Set(existingHoles.map((h) => h.holeNumber));

    // Find the first hole (1-totalHoles) that isn't completed
    for (let i = 1; i <= totalHoles; i++) {
      if (!completedHoles.has(i)) {
        return i;
      }
    }

    // All holes complete, return totalHoles + 1 (round finished)
    return totalHoles + 1;
  };

  const startRound = async (course?: LocalCourse) => {
    const name = course?.name || round.courseName;
    if (!name) return;

    try {
      const now = new Date().toISOString();

      // courseId should use serverId if available, else local id
      let courseId = course?.serverId ?? course?.id;
      let holeDefs: Partial<HoleDefinition>[] = [];

      if (courseId) {
        try {
          // fetch normalized course (CoursesLocalStore.fetchById accepts serverId)
          const full = await CoursesLocalStore.fetchById(courseId);
          if (full) {
            // prefer serverId for canonical linkage; keep hole definitions
            courseId = full.serverId ?? full.id;
            holeDefs = full.holeDefinitions ?? [];
          }
        } catch (e) {
          console.error('Failed to fetch full course details', e);
        }
      }

      // create the minimal LocalRound payload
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

      // Note: No need to refetch - reactive query will update automatically!

      // ensure we set round state to the created local round
      await refreshHolesFromDb(newRound.id!);

      setRound({
        id: newRound.id!,
        data: newRound,
        courseName: name,
        holeDefinitions: holeDefs,
        holes: [], // we've just refreshed DB; may be empty
        currentHoleNum: 1,
      });

      navigate(`/track/${newRound.id}?mode=playing`);
      resetHoleInput(1);
      setTracker('step', 'playing');
    } catch (e) {
      console.error('Failed to start round', e);
    }
  };

  const doSaveHole = async (holeNum: number) => {
    if (!round.id) return;
    const holePayload = buildHoleDataObj(holeNum);

    await HolesLocalStore.addOrUpdate(round.id, holePayload);
    await refreshHolesFromDb(round.id);

    const dbHoles = round.holes;
    const totalScore = dbHoles.reduce((acc, h) => acc + (h.score ?? 0), 0);
    await RoundsLocalStore.update(round.id, { totalScore });

    if (holeNum === 18) {
      setSearchParams({ mode: undefined, hole: undefined });
      setTracker('step', 'summary');
    } else {
      const nextHole = holeNum + 1;
      setRound('currentHoleNum', nextHole);
      loadHoleForEditing(nextHole);
    }
  };

  const saveHole = async () => {
    if (!round.id) return;

    const holeNum = round.currentHoleNum;
    const clubSeqLen = Object.values(holeInput.clubCounts).reduce((a, b) => a + b, 0);
    const validation = validateHoleInput(
      holeInput.score,
      holeInput.putts,
      holeInput.chips,
      holeInput.penaltyDrops,
      clubSeqLen,
    );

    if (!validation.ok) {
      showConfirm(validation.message, {
        title: validation.title,
        confirmLabel: 'Save Anyway',
        cancelLabel: 'Fix Score',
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

  const doSaveEditedHole = async (holeNum: number) => {
    if (!round.id) return;
    const holePayload = buildHoleDataObj(holeNum);
    await HolesLocalStore.addOrUpdate(round.id, holePayload);
    await refreshHolesFromDb(round.id);
    const totalScore = round.holes.reduce((acc, h) => acc + (h.score ?? 0), 0);
    await RoundsLocalStore.update(round.id, { totalScore });
    setTracker({ editingHoleNum: null, step: 'summary' });
    setSearchParams({ mode: undefined, hole: undefined });
  };

  const saveEditedHole = async () => {
    if (!round.id || !tracker.editingHoleNum) return;

    const holeNum = tracker.editingHoleNum;
    const clubSeqLen = Object.values(holeInput.clubCounts).reduce((a, b) => a + b, 0);
    const validation = validateHoleInput(
      holeInput.score,
      holeInput.putts,
      holeInput.chips,
      holeInput.penaltyDrops,
      clubSeqLen,
    );

    if (!validation.ok) {
      showConfirm(validation.message, {
        title: validation.title,
        confirmLabel: 'Save Anyway',
        cancelLabel: 'Fix Score',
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

  const prevHole = () => {
    if (round.currentHoleNum <= 1) return;

    const prevHoleNum = round.currentHoleNum - 1;
    setRound('currentHoleNum', prevHoleNum);
    loadHoleForEditing(prevHoleNum);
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

  const handleEdit = () => {
    if (!round.id) return;
    setRound('currentHoleNum', 1);
    loadHoleForEditing(1);
    setTracker({ editingHoleNum: 1, step: 'edit' });
    setSearchParams({ mode: 'edit', hole: '1' });
  };

  const handleEditHole = (holeNum: number) => {
    if (!round.id) return;
    setRound('currentHoleNum', holeNum);
    loadHoleForEditing(holeNum);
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

  const addClubToHole = (club: LocalClub) => {
    if (!club.id) return;

    setHoleInput(
      produce((s) => {
        const currentCount = s.clubCounts[club.id!] || 0;
        if (currentCount > 0) {
          // Club already selected, increment count
          s.clubCounts[club.id!] = currentCount + 1;
        } else {
          // First time selecting this club
          s.clubCounts[club.id!] = 1;
        }
      }),
    );
  };

  const removeClubFromHole = (clubId: number) => {
    setHoleInput(
      produce((s) => {
        const currentCount = s.clubCounts[clubId] || 0;
        if (currentCount > 1) {
          // Decrement count
          s.clubCounts[clubId] = currentCount - 1;
        } else {
          // Remove completely
          delete s.clubCounts[clubId];
        }
      }),
    );
  };

  const saveAsCourse = async () => {
    if (!round.id || round.holes.length === 0) return;

    const courseName = prompt(
      'Save this course for future rounds?\n\nCourse name:',
      round.courseName,
    );
    if (!courseName) return;

    try {
      // Create course with hole definitions from the round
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
          handicap: h.holeNumber, // Default handicap
        })),
      });

      if (newCourse?.id) {
        // Save hole definitions
        for (const hole of round.holes) {
          await CoursesLocalStore.upsertHole(newCourse.id, hole.holeNumber, {
            holeNumber: hole.holeNumber,
            par: hole.par,
            handicap: hole.holeNumber,
          });
        }

        showAlert(`Course "${courseName}" saved! You can now select it for future rounds.`, {
          title: 'Course Saved',
          variant: 'success',
        });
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

      // Load course hole definitions (normalized)
      let holeDefs: Partial<HoleDefinition>[] = [];
      if (roundData.courseId) {
        try {
          // fetchById expects serverId; support both serverId/local id
          const courseServerId = roundData.courseId;
          const fullCourse = await CoursesLocalStore.fetchById(courseServerId);
          holeDefs = fullCourse?.holeDefinitions ?? [];
        } catch (e) {
          console.warn('Could not load course definitions', e);
        }
      }

      // Load existing holes (authoritative)
      await refreshHolesFromDb(rid);
      const existingHoles = round.holes; // updated by refreshHolesFromDb

      setRound({
        id: rid,
        data: roundData,
        courseName: roundData.courseName,
        holeDefinitions: holeDefs,
        holes: existingHoles,
        currentHoleNum: 1,
      });

      // Determine initial step
      const roundEnded = !!roundData.endedAt;
      const numHoles = holeDefs.length || 18;

      if (mode === 'edit' && holeStr) {
        // Editing a specific hole
        const holeNum = parseInt(holeStr, 10);
        if (!isNaN(holeNum) && holeNum >= 1 && holeNum <= 18) {
          setRound('currentHoleNum', holeNum);
          loadHoleForEditing(holeNum);
          setTracker({ editingHoleNum: holeNum, step: 'edit', loading: false });
        } else {
          setTracker({ step: 'summary', loading: false });
        }
      } else if (mode === 'view' && holeStr) {
        // Viewing a specific hole
        const holeNum = parseInt(holeStr, 10);
        if (!isNaN(holeNum)) {
          setTracker({
            viewingHoleNum: holeNum,
            step: 'viewing',
            loading: false,
          });
        } else {
          setTracker({ step: 'summary', loading: false });
        }
      } else if (roundEnded) {
        // Round is finished or synced, show summary
        setTracker({ step: 'summary', loading: false });
      } else {
        // Active round - always find first incomplete hole and go to playing mode
        const nextHole = findFirstIncompleteHole(existingHoles, numHoles);

        if (nextHole > numHoles) {
          // All holes complete, show summary
          setTracker({ step: 'summary', loading: false });
        } else {
          // Go to playing mode at first incomplete hole.
          // loadHoleForEditing falls back to resetHoleInput when
          // no saved data exists, so this is safe for new holes too.
          setRound('currentHoleNum', nextHole);
          loadHoleForEditing(nextHole);
          setTracker({ step: 'playing', loading: false });

          // Ensure URL reflects playing mode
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
    showConfirm('This will mark the round as complete and sync it to the server.', {
      title: 'End Round',
      confirmLabel: 'End Round',
      destructive: true,
      onConfirm: async () => {
        await mutations.rounds.endRound.mutate(round.id!);
        navigate('/');
      },
    });
  };

  const handleOpenScorecard = () => {
    setTracker('step', 'scorecard');
  };

  // From scorecard: tapping a hole navigates to it for input or editing
  const handleScorecardHoleClick = (holeNum: number) => {
    setRound('currentHoleNum', holeNum);
    const hasScore = round.holes.some((h) => h.holeNumber === holeNum);
    if (hasScore) {
      loadHoleForEditing(holeNum);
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
            holeInput={holeInput}
            addClubToHole={addClubToHole}
            removeClubFromHole={removeClubFromHole}
            setHoleInput={setHoleInput}
            clubs={clubs ?? []}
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
            clubs={clubs() ?? []}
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
                clubs={clubs() ?? []}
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
