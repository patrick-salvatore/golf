/**
 * REACTIVE LAYER - Queries
 *
 * SolidJS reactive queries that auto-update when IndexedDB changes.
 * These are the ONLY data primitives UI components should consume.
 */

import { createDexieArrayQuery, createDexieSignalQuery } from '../solid-dexie';
import { db } from '../db';
import { courseDb } from '../course_db';
import type { LocalRound, LocalCourse, LocalClub } from '../local';

/* ── Rounds ──────────────────────────────────────────────────── */

export const useRounds = {
  /** All rounds with holes, newest first */
  all: () =>
    createDexieArrayQuery(async () => {
      const rounds = await db.rounds.orderBy('date').reverse().toArray();
      return Promise.all(
        rounds.map(async (r) => {
          if (!r.id) return r as LocalRound;
          const holes = await db.holes.where('roundId').equals(r.id).toArray();
          return { ...r, holes } as LocalRound;
        }),
      );
    }),

  /** Active rounds (active: true) */
  active: () =>
    createDexieArrayQuery(async () => {
      const rounds = await db.rounds.where('active').equals(1).toArray();
      return Promise.all(
        rounds.map(async (r) => {
          if (!r.id) return r as LocalRound;
          const holes = await db.holes.where('roundId').equals(r.id).toArray();
          return { ...r, holes } as LocalRound;
        }),
      );
    }),

  /** Single round by local ID */
  byId: (id: number) =>
    createDexieArrayQuery(async () => {
      const round = await db.rounds.get(id);
      if (!round) return [];
      const holes = await db.holes.where('roundId').equals(id).toArray();
      return [{ ...round, holes } as LocalRound];
    }),

  count: () => createDexieSignalQuery(() => db.rounds.count()),

  /** Count of rounds that haven't synced to server yet */
  unsyncedCount: () =>
    createDexieSignalQuery(() => db.rounds.where('notSynced').equals(1).count()),
};

/* ── Clubs ───────────────────────────────────────────────────── */

export const useClubs = {
  all: () =>
    createDexieArrayQuery(() => db.clubs.toArray() as Promise<LocalClub[]>).sort((a,b) => a.clubDefinitionId - b.clubDefinitionId),

  byId: (id: number) =>
    createDexieSignalQuery(async () => (await db.clubs.get(id)) as LocalClub | undefined),

  count: () => createDexieSignalQuery(() => db.clubs.count()),
};

/* ── Courses (reads from GolfCourseDB) ──────────────────────── */

export const useCourses = {
  all: () =>
    createDexieArrayQuery(
      async () => (await courseDb.courses.toArray()) as LocalCourse[],
    ),

  byId: (id: number) =>
    createDexieArrayQuery(async () => {
      const course = await courseDb.courses.get(id);
      if (!course) return [];
      const holeDefinitions = await courseDb.hole_definitions
        .where('courseId')
        .equals(id)
        .toArray();
      return [{ ...course, holeDefinitions } as LocalCourse];
    }),

  count: () => createDexieSignalQuery(() => courseDb.courses.count()),
};
