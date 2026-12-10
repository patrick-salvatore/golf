/**
 * LOCAL LAYER - Bootstrap Sync
 *
 * syncPending() scans all entities with notSynced:true and pushes them to
 * the server. Called on app mount after network is confirmed available.
 *
 * Order:
 *   1. Rounds (includes holes via payload)
 *   2. Clubs
 *   3. Courses
 */

import { db } from '../db';
import { courseDb } from '../course_db';
import { isOnline } from './utils';
import { RoundsLocalStore } from './rounds';
import { ClubsLocalStore } from './clubs';
import { coursesApi, clubsApi } from '../server';
import type { HoleDefinition } from '../db';
import { BetsStore } from '~/bets/bets_store';

export async function syncPending(): Promise<void> {
  if (!isOnline()) {
    console.log('[syncPending] Offline — skipping');
    return;
  }

  console.log('[syncPending] Pushing unsynced entities...');

  // ── Rounds ────────────────────────────────────────────────────
  const unsyncedRounds = await db.rounds
    .where('notSynced')
    .equals(1) // IndexedDB stores booleans as 0/1
    .toArray();

  for (const round of unsyncedRounds) {
    if (round.id) {
      await RoundsLocalStore._pushToServer(round.id);
    }
  }

  // ── Clubs ─────────────────────────────────────────────────────
  const unsyncedClubs = await db.clubs.where('notSynced').equals(1).toArray();
  if (unsyncedClubs.length > 0) {
    const clubDefIds = unsyncedClubs
      .filter((c) => c.clubDefinitionId)
      .map((c) => c.clubDefinitionId!);
    if (clubDefIds.length > 0) {
      try {
        const serverClubs = await clubsApi.updateBag(clubDefIds);
        await ClubsLocalStore.setFromServer(serverClubs);
      } catch (err) {
        console.warn('[syncPending] Club sync failed', err);
      }
    }
  }

  // ── Courses (reads/writes to GolfCourseDB) ────────────────────
  const unsyncedCourses = await courseDb.courses.where('notSynced').equals(1).toArray();
  for (const course of unsyncedCourses) {
    if (!course.id) continue;
    try {
      const holeDefs: HoleDefinition[] = await courseDb.hole_definitions
        .where('courseId')
        .equals(course.id)
        .toArray();

      const payload = {
        name: course.name, city: course.city, state: course.state,
        lat: course.lat, lng: course.lng,
        hole_definitions: holeDefs.map((hd) => ({
          hole_number: hd.holeNumber, par: hd.par,
          yardage: (hd as any).yardage, handicap: hd.handicap,
          lat: hd.lat, lng: hd.lng,
          hazards: hd.hazards, geo_features: hd.geo_features,
        })),
      };

      if (course.serverId) {
        await coursesApi.updateCourse(course.serverId, payload);
        await courseDb.courses.update(course.id, { notSynced: false });
      } else {
        const serverCourse = await coursesApi.createCourse(payload);
        await courseDb.courses.update(course.id, {
          serverId: serverCourse.id,
          notSynced: false,
        });
      }
    } catch (err) {
      console.warn(`[syncPending] Course ${course.id} sync failed`, err);
    }
  }

  // ── Money Games / Bets (GolfBetsDB) ───────────────────────────
  try {
    await BetsStore.syncPendingMatches();
  } catch (err) {
    console.warn('[syncPending] Bets sync failed', err);
  }

  console.log('[syncPending] Done');
}
