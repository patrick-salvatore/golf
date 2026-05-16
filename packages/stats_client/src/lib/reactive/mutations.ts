/**
 * REACTIVE LAYER - Mutations
 *
 * Every mutation writes locally then pushes to server immediately.
 * The reactive queries auto-update the UI when IndexedDB changes.
 */

import { createDexieMutation, createOptimisticMutation } from '../solid-dexie';
import {
  RoundsLocalStore,
  HolesLocalStore,
  ClubsLocalStore,
  CoursesLocalStore,
  type LocalRound,
  type LocalHole,
  type LocalCourse,
} from '../local';
import type { HoleDefinition } from '../db';

/* ── Rounds ──────────────────────────────────────────────────── */

export function useRoundMutations() {
  const [createRound, createRoundState] = createDexieMutation(
    (round: Omit<LocalRound, 'id' | 'notSynced'>) => RoundsLocalStore.create(round),
  );

  const [updateRound, updateRoundState] = createDexieMutation(
    ({ id, changes }: { id: number; changes: Partial<LocalRound> }) =>
      RoundsLocalStore.update(id, changes),
  );

  const [deleteRound, deleteRoundState] = createOptimisticMutation(
    (id: number) => RoundsLocalStore.delete(id),
  );

  /** End a round: set endedAt + active:false, then push to server */
  const [endRound, endRoundState] = createDexieMutation(async (id: number) => {
    return RoundsLocalStore.update(id, {
      endedAt: new Date().toISOString(),
      active: false,
    });
  });

  return {
    createRound: { mutate: createRound, state: createRoundState },
    updateRound: { mutate: updateRound, state: updateRoundState },
    deleteRound: { mutate: deleteRound, state: deleteRoundState },
    endRound:    { mutate: endRound,    state: endRoundState    },
  };
}

/* ── Holes ───────────────────────────────────────────────────── */

export function useHoleMutations() {
  const [saveHole, saveHoleState] = createDexieMutation(
    ({ roundId, hole }: { roundId: number; hole: Omit<LocalHole, 'id'> }) =>
      HolesLocalStore.addOrUpdate(roundId, hole),
  );

  const [saveAllHoles, saveAllHolesState] = createDexieMutation(
    ({ roundId, holes }: { roundId: number; holes: Omit<LocalHole, 'id'>[] }) =>
      HolesLocalStore.saveAll(roundId, holes),
  );

  const [deleteHole, deleteHoleState] = createOptimisticMutation(
    (id: number) => HolesLocalStore.delete(id),
  );

  return {
    saveHole:     { mutate: saveHole,     state: saveHoleState     },
    saveAllHoles: { mutate: saveAllHoles, state: saveAllHolesState },
    deleteHole:   { mutate: deleteHole,   state: deleteHoleState   },
  };
}

/* ── Clubs ───────────────────────────────────────────────────── */

export function useClubMutations() {
  const [createBag, createBagState] = createDexieMutation(
    (ids: number[]) => ClubsLocalStore.createBag(ids),
  );

  const [updateBag, updateBagState] = createDexieMutation(
    (ids: number[]) => ClubsLocalStore.updateBag(ids),
  );

  const [fetchClubs, fetchClubsState] = createDexieMutation(
    () => ClubsLocalStore.fetchFromServer(),
  );

  return {
    createBag:  { mutate: createBag,  state: createBagState  },
    updateBag:  { mutate: updateBag,  state: updateBagState  },
    fetchClubs: { mutate: fetchClubs, state: fetchClubsState },
  };
}

/* ── Courses ─────────────────────────────────────────────────── */

export function useCourseMutations() {
  const [createCourse, createCourseState] = createDexieMutation(
    (course: Omit<LocalCourse, 'id' | 'serverId' | 'notSynced'>) =>
      CoursesLocalStore.create(course),
  );

  const [updateCourse, updateCourseState] = createDexieMutation(
    (course: LocalCourse) => CoursesLocalStore.localUpdateCourse(course),
  );

  const [upsertHole, upsertHoleState] = createDexieMutation(
    ({ courseId, holeNumber, data }: {
      courseId: number;
      holeNumber: number;
      data: Partial<HoleDefinition>;
    }) => CoursesLocalStore.upsertHole(courseId, holeNumber, data),
  );

  const [publishCourse, publishCourseState] = createDexieMutation(
    (courseId: number) => CoursesLocalStore.publish(courseId),
  );

  const [searchCourses, searchCoursesState] = createDexieMutation(
    (query: string) => CoursesLocalStore.search(query),
  );

  const [fetchCourse, fetchCourseState] = createDexieMutation(
    (serverId: number) => CoursesLocalStore.fetchById(serverId),
  );

  return {
    createCourse:  { mutate: createCourse,  state: createCourseState  },
    updateCourse:  { mutate: updateCourse,  state: updateCourseState  },
    upsertHole:    { mutate: upsertHole,    state: upsertHoleState    },
    publishCourse: { mutate: publishCourse, state: publishCourseState },
    searchCourses: { mutate: searchCourses, state: searchCoursesState },
    fetchCourse:   { mutate: fetchCourse,   state: fetchCourseState   },
  };
}

/* ── Combined ────────────────────────────────────────────────── */

export function useMutations() {
  return {
    rounds:  useRoundMutations(),
    holes:   useHoleMutations(),
    clubs:   useClubMutations(),
    courses: useCourseMutations(),
  };
}
