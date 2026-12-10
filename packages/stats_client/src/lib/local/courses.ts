/**
 * LOCAL LAYER - Courses Store
 *
 * Course metadata lives in GolfCourseDB (`courses` table).
 * Hole geometry is now stored as a JSON file on the server (or CDN).
 * The `hole_definitions` Dexie table acts as a local cache of the file content.
 *
 * Flow:
 *   fetchById(serverId)
 *     → GET /api/courses/:id  (gets metadata + hole_definitions_url)
 *     → fetch holes from URL (published) or API (draft)
 *     → parse + cache in Dexie hole_definitions table
 *
 *   upsertHole(courseId, holeNumber, data)
 *     → update Dexie immediately (editor responsiveness)
 *     → PUT /api/courses/:id/holes with FULL holes array (rewrites file)
 *
 *   publish(courseId)
 *     → PUT /api/courses/:id/holes  (writes file to server)
 *     → PUT /api/courses/:id        (status: 'published')
 *     → fetchById to re-hydrate from published URL
 */

import { courseDb } from '../course_db';
import { type Course, type HoleDefinition } from '../db';
import { coursesApi, type ServerCourse, type ServerHoleDefinition } from '../server';
import { isOnline } from './utils';
import {
  createEmptyFeatures,
  normalizeUnifiedFeatures,
} from '~/pages/course_creator/feature_utils';
import type { LocalCourse } from './types';

export const CoursesLocalStore = {
  async getAll(): Promise<LocalCourse[]> {
    return (await courseDb.courses.toArray()) as unknown as LocalCourse[];
  },

  async getById(id: number): Promise<LocalCourse | null> {
    const c = await courseDb.courses.get(id);
    if (!c) return null;

    const holeDefinitions = await courseDb.hole_definitions
      .where('courseId')
      .equals(id)
      .toArray();

    const migratedHoles = await Promise.all(
      holeDefinitions.map(async (hole) => {
        let features = hole.features;
        let changed = false;

        if (!features) {
          features = createEmptyFeatures();
          changed = true;
        }

        if ('trajectory' in features) {
          const legacyTraj = (features as any).trajectory as any;
          (features as any).trajectories = legacyTraj ? [legacyTraj] : [];
          if (legacyTraj && (features as any).trajectories[0]) {
            (features as any).trajectories[0].properties = {
              ...(legacyTraj.properties ?? {}),
              teeBoxIndex: 0,
              teeBoxColor: hole.tee_boxes?.[0]?.color ?? 'white',
            };
          }
          delete (features as any).trajectory;
          changed = true;
        }

        if (!('trajectories' in features)) {
          (features as any).trajectories = [];
          changed = true;
        }

        if (!Array.isArray((features as any).fairways)) {
          (features as any).fairways = [];
          changed = true;
        }

        if (!Array.isArray((features as any).layups)) {
          (features as any).layups = [];
          changed = true;
        }

        if (changed) {
          await courseDb.hole_definitions.update(hole.id!, { features });
        }
        return { ...hole, features };
      }),
    );

    return { ...c, holeDefinitions: migratedHoles } as LocalCourse;
  },

  async getByServerId(serverId: number): Promise<LocalCourse | null> {
    const c = await courseDb.courses.where('serverId').equals(serverId).first();
    return c ? (c as LocalCourse) : null;
  },

  async search(query: string): Promise<LocalCourse[]> {
    if (isOnline()) {
      try {
        const serverCourses = await coursesApi.searchCourses(query);

        await courseDb.transaction(
          'rw',
          [courseDb.courses, courseDb.hole_definitions],
          async () => {
            for (const sc of serverCourses) {
              const existing = await courseDb.courses
                .where('serverId')
                .equals(sc.id)
                .first();

              if (!existing) {
                const cid = await courseDb.courses.add({
                  serverId: sc.id,
                  name: sc.name, city: sc.city, state: sc.state,
                  lat: sc.lat, lng: sc.lng,
                  status: 'published',
                  notSynced: false,
                } as Course);

                // Fetch and cache holes for the newly-added course
                const holes = await _fetchHolesFromServer(sc);
                if (holes.length) {
                  await courseDb.hole_definitions.bulkAdd(
                    holes.map((hd) => _serverHoleToLocal(hd, cid as number)),
                  );
                }
              } else if (!existing.notSynced) {
                await courseDb.courses.update(existing.id!, {
                  name: sc.name, city: sc.city, state: sc.state,
                  lat: sc.lat, lng: sc.lng,
                });
              }
            }
          },
        );

        return serverCourses.map((sc) => ({
          serverId: sc.id,
          name: sc.name, city: sc.city, state: sc.state,
          lat: sc.lat, lng: sc.lng,
          status: 'published' as const,
          notSynced: false,
        } as LocalCourse));
      } catch (err) {
        console.error('[CoursesLocalStore] search failed', err);
      }
    }

    const all = await this.getAll();
    const q = query.toLowerCase();
    return all.filter(
      (c) => c.name.toLowerCase().includes(q) || c.city.toLowerCase().includes(q),
    );
  },

  async upsertHole(
    courseId: number,
    holeNumber: number,
    data: Partial<HoleDefinition>,
  ): Promise<void> {
    // 1. Update Dexie immediately (keeps the editor snappy)
    const existing = await courseDb.hole_definitions
      .where('[courseId+holeNumber]')
      .equals([courseId, holeNumber])
      .first();

    if (existing) {
      await courseDb.hole_definitions.update(existing.id!, {
        ...existing, ...data, notSynced: true,
      });
    } else {
      await courseDb.hole_definitions.add({
        courseId, holeNumber,
        par: data.par ?? 4,
        handicap: data.handicap ?? holeNumber,
        lat: data.lat, lng: data.lng,
        front_lat: data.front_lat, front_lng: data.front_lng,
        back_lat: data.back_lat, back_lng: data.back_lng,
        features: data.features ? normalizeUnifiedFeatures(data.features) : createEmptyFeatures(),
        tee_boxes: data.tee_boxes,
        notes: data.notes,
        elevation: data.elevation,
        hazards: data.hazards, geo_features: data.geo_features,
        notSynced: true,
      } as HoleDefinition);
    }

    await courseDb.courses.update(courseId, { notSynced: true });

    // 2. Fire-and-forget: push full holes file to server
    const course = await courseDb.courses.get(courseId);
    if (course?.serverId && isOnline()) {
      _pushHolesToServer(course.serverId, courseId).catch((err) =>
        console.warn('[CoursesLocalStore] upsertHole server push failed', err),
      );
    }
  },

  async publish(courseId: number): Promise<void> {
    const course = await courseDb.courses.get(courseId);
    if (!course) throw new Error('Course not found');
    if (!isOnline()) throw new Error('Must be online to publish course');

    // 1. If the course is new (no serverId), create it first
    let serverId = course.serverId;
    if (!serverId) {
      const serverCourse = await coursesApi.createCourse({
        name: course.name, city: course.city, state: course.state,
        lat: course.lat, lng: course.lng,
        status: 'draft',
      });
      serverId = serverCourse.id;
      await courseDb.courses.update(courseId, { serverId, notSynced: false });
    }

    // 2. Push all holes to the server (writes the file)
    await _pushHolesToServer(serverId, courseId);

    // 3. Flip status to published
    await coursesApi.publishCourse(serverId);

    // 4. Re-hydrate local cache from the server (gets the published file URL)
    await courseDb.transaction('rw', [courseDb.courses, courseDb.hole_definitions], async () => {
      await courseDb.hole_definitions.where('courseId').equals(courseId).delete();
      await courseDb.courses.delete(courseId);
    });

    await this.fetchById(serverId);
  },

  async create(
    course: Omit<LocalCourse, 'id' | 'serverId' | 'notSynced'>,
  ): Promise<LocalCourse> {
    const id = await courseDb.courses.add({ ...course, notSynced: true } as Course);

    if (isOnline()) {
      try {
        const serverCourse = await coursesApi.createCourse({
          name: course.name, city: course.city, state: course.state,
          lat: course.lat, lng: course.lng,
        });

        await courseDb.courses.update(id as number, {
          serverId: serverCourse.id,
          notSynced: false,
        });

        return {
          ...(course as LocalCourse),
          id: id as number,
          serverId: serverCourse.id,
          notSynced: false,
        };
      } catch (err) {
        console.error('[CoursesLocalStore] create server push failed', err);
      }
    }

    return { ...(course as LocalCourse), id: id as number, notSynced: true };
  },

  /**
   * Fetch a course from the server and cache it locally.
   * Holes are fetched from the `hole_definitions_url` (published) or
   * via the API (draft), then stored in Dexie.
   */
  async fetchById(serverId: number): Promise<LocalCourse | null> {
    const serverCourse = await coursesApi.getCourse(serverId);
    const existing = await this.getByServerId(serverId);

    await courseDb.transaction(
      'rw',
      [courseDb.courses, courseDb.hole_definitions],
      async () => {
        let localCourseId: number;

        if (existing?.id) {
          localCourseId = existing.id;
          await courseDb.courses.put({
            id: localCourseId,
            serverId: serverCourse.id,
            name: serverCourse.name, city: serverCourse.city,
            state: serverCourse.state, lat: serverCourse.lat, lng: serverCourse.lng,
            status: serverCourse.status ?? 'published',
            notSynced: false,
          } as Course);
          await courseDb.hole_definitions
            .where('courseId')
            .equals(localCourseId)
            .delete();
        } else {
          localCourseId = (await courseDb.courses.add({
            serverId: serverCourse.id,
            name: serverCourse.name, city: serverCourse.city,
            state: serverCourse.state, lat: serverCourse.lat, lng: serverCourse.lng,
            status: serverCourse.status ?? 'published',
            notSynced: false,
          } as Course)) as number;
        }

        const holes = await _fetchHolesFromServer(serverCourse);
        if (holes.length) {
          await courseDb.hole_definitions.bulkAdd(
            holes.map((hd) => _serverHoleToLocal(hd, localCourseId)),
          );
        }
      },
    );

    return this.getByServerId(serverId);
  },

  async localUpdateCourse(course: LocalCourse): Promise<void> {
    if (!course.id) return;
    await courseDb.courses.put({ ...course, notSynced: true } as Course);
  },
};

// ── Private helpers ────────────────────────────────────────────────────────

/**
 * Fetch hole definitions from the server.
 * For published courses with a direct file URL, fetch the URL directly.
 * For draft courses (or when the URL is absent), use the auth API endpoint.
 */
async function _fetchHolesFromServer(
  serverCourse: ServerCourse,
): Promise<ServerHoleDefinition[]> {
  // Prefer holes already inlined in the course response
  if (serverCourse.hole_definitions?.length) {
    return serverCourse.hole_definitions;
  }

  // Published course with a public file URL — fetch directly (no auth needed)
  if (serverCourse.hole_definitions_url) {
    try {
      const resp = await fetch(serverCourse.hole_definitions_url);
      if (resp.ok) {
        const json = await resp.json();
        return json.holes ?? [];
      }
    } catch (err) {
      console.warn('[CoursesLocalStore] direct file fetch failed, falling back to API', err);
    }
  }

  // Draft or fallback — use the authenticated API
  try {
    return await coursesApi.getCourseHoles(serverCourse.id);
  } catch (err) {
    console.error('[CoursesLocalStore] getCourseHoles failed', err);
    return [];
  }
}

/**
 * Convert a ServerHoleDefinition to a Dexie HoleDefinition row.
 */
function _serverHoleToLocal(hd: ServerHoleDefinition, localCourseId: number): HoleDefinition {
  return {
    courseId: localCourseId,
    holeNumber: hd.hole_number,
    par: hd.par,
    handicap: hd.handicap ?? 0,
    lat: hd.lat, lng: hd.lng,
    front_lat: hd.front_lat, front_lng: hd.front_lng,
    back_lat: hd.back_lat, back_lng: hd.back_lng,
    features: hd.features ? normalizeUnifiedFeatures(hd.features as any) : createEmptyFeatures(),
    tee_boxes: (hd.tee_boxes ?? []).map((tb) => ({
      name: tb.name,
      color: tb.color,
      yardage: tb.yardage,
      lat: tb.lat ?? 0,
      lng: tb.lng ?? 0,
    })),
    notes: hd.notes,
    elevation: hd.elevation as any,
    hazards: hd.hazards, geo_features: hd.geo_features,
    notSynced: false,
  } as HoleDefinition;
}

/**
 * Push all local hole definitions for a course to the server file.
 * Called by upsertHole (fire-and-forget) and publish (awaited).
 */
async function _pushHolesToServer(serverId: number, localCourseId: number): Promise<void> {
  const holeDefs = await courseDb.hole_definitions
    .where('courseId')
    .equals(localCourseId)
    .toArray();

  const holes: ServerHoleDefinition[] = holeDefs.map((hd) => ({
    hole_number: hd.holeNumber,
    par: hd.par,
    handicap: hd.handicap,
    lat: hd.lat, lng: hd.lng,
    front_lat: hd.front_lat, front_lng: hd.front_lng,
    back_lat: hd.back_lat, back_lng: hd.back_lng,
    trajectory: (hd as any).trajectory ?? null,
    geo_features: hd.geo_features,
    hazards: hd.hazards,
    features: hd.features ? normalizeUnifiedFeatures(hd.features) : createEmptyFeatures(),
    notes: hd.notes,
    elevation: hd.elevation,
    tee_boxes: (hd as any).tee_boxes ?? [],
  }));

  await coursesApi.updateCourseHoles(serverId, holes);
}
