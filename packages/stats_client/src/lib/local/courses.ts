/**
 * LOCAL LAYER - Courses Store
 *
 * Local-first: write locally with notSynced:true, push to server immediately
 * if online. notSynced:true records are retried by syncPending() on bootstrap.
 */

import { db, type Course, type HoleDefinition } from '../db';
import { coursesApi, type ServerCourse } from '../server';
import { isOnline } from './utils';
import { createEmptyFeatures } from '~/pages/course_creator/feature_utils';
import type { LocalCourse } from './types';

export const CoursesLocalStore = {
  async getAll(): Promise<LocalCourse[]> {
    const courses = await db.courses.toArray();
    return courses as unknown as LocalCourse[];
  },

  async getById(id: number): Promise<LocalCourse | null> {
    const c = await db.courses.get(id);
    if (!c) return null;

    const holeDefinitions = await db.hole_definitions
      .where('courseId')
      .equals(id)
      .toArray();

    const migratedHoles = await Promise.all(
      holeDefinitions.map(async (hole) => {
        if (!hole.features) {
          const emptyFeatures = createEmptyFeatures();
          await db.hole_definitions.update(hole.id!, { features: emptyFeatures });
          return { ...hole, features: emptyFeatures };
        }
        return hole;
      }),
    );

    return { ...c, holeDefinitions: migratedHoles } as LocalCourse;
  },

  async getByServerId(serverId: number): Promise<LocalCourse | null> {
    const c = await db.courses.where('serverId').equals(serverId).first();
    return c ? (c as LocalCourse) : null;
  },

  async search(query: string): Promise<LocalCourse[]> {
    if (isOnline()) {
      try {
        const serverCourses = await coursesApi.searchCourses(query);

        await db.transaction('rw', [db.courses, db.hole_definitions], async () => {
          for (const sc of serverCourses) {
            const existing = await db.courses.where('serverId').equals(sc.id).first();
            if (!existing) {
              const cid = await db.courses.add({
                serverId: sc.id,
                name: sc.name,
                city: sc.city,
                state: sc.state,
                lat: sc.lat,
                lng: sc.lng,
                status: 'published',
                notSynced: false,
              } as Course);
              if (sc.hole_definitions?.length) {
                await db.hole_definitions.bulkAdd(
                  sc.hole_definitions.map((hd) => ({
                    serverId: hd.id,
                    courseId: cid as number,
                    holeNumber: hd.hole_number,
                    par: hd.par,
                    handicap: hd.handicap,
                    yardage: hd.yardage,
                    lat: hd.lat, lng: hd.lng,
                    front_lat: hd.front_lat, front_lng: hd.front_lng,
                    back_lat: hd.back_lat, back_lng: hd.back_lng,
                    hazards: hd.hazards, geo_features: hd.geo_features,
                    notSynced: false,
                  } as HoleDefinition)),
                );
              }
            } else if (!existing.notSynced) {
              await db.courses.update(existing.id!, {
                name: sc.name, city: sc.city, state: sc.state,
                lat: sc.lat, lng: sc.lng,
              });
            }
          }
        });

        return serverCourses.map((sc) => ({
          serverId: sc.id,
          name: sc.name, city: sc.city, state: sc.state,
          lat: sc.lat, lng: sc.lng,
          status: 'published',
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
    const existing = await db.hole_definitions
      .where('[courseId+holeNumber]')
      .equals([courseId, holeNumber])
      .first();

    if (existing) {
      await db.hole_definitions.update(existing.id!, {
        ...existing, ...data, notSynced: true,
      });
    } else {
      await db.hole_definitions.add({
        courseId, holeNumber,
        par: data.par ?? 0,
        handicap: data.handicap ?? 0,
        yardage: (data as any).yardage ?? 0,
        lat: data.lat, lng: data.lng,
        front_lat: data.front_lat, front_lng: data.front_lng,
        back_lat: data.back_lat, back_lng: data.back_lng,
        hazards: data.hazards, geo_features: data.geo_features,
        notSynced: true,
      } as HoleDefinition);
    }

    await db.courses.update(courseId, { notSynced: true });
  },

  async publish(courseId: number): Promise<void> {
    const course = await db.courses.get(courseId);
    if (!course) throw new Error('Course not found');
    if (!isOnline()) throw new Error('Must be online to publish course');

    const holeDefs = await db.hole_definitions
      .where('courseId').equals(courseId).toArray();

    const serverCourse = await coursesApi.createCourse({
      name: course.name, city: course.city, state: course.state,
      lat: course.lat, lng: course.lng,
      status: 'published',
      hole_definitions: holeDefs.map((hd) => ({
        hole_number: hd.holeNumber, par: hd.par,
        yardage: (hd as any).yardage, handicap: hd.handicap,
        lat: hd.lat, lng: hd.lng,
        front_lat: hd.front_lat, front_lng: hd.front_lng,
        back_lat: hd.back_lat, back_lng: hd.back_lng,
      })),
    });

    await db.transaction('rw', [db.courses, db.hole_definitions], async () => {
      await db.hole_definitions.where('courseId').equals(courseId).delete();
      await db.courses.delete(courseId);
    });

    await this.fetchById(serverCourse.id);
  },

  async create(
    course: Omit<LocalCourse, 'id' | 'serverId' | 'notSynced'>,
  ): Promise<LocalCourse> {
    const id = await db.courses.add({ ...course, notSynced: true } as Course);

    if (isOnline()) {
      try {
        const holeDefs = await db.hole_definitions
          .where('courseId').equals(id as number).toArray();

        const serverCourse = await coursesApi.createCourse({
          name: course.name, city: course.city, state: course.state,
          lat: course.lat, lng: course.lng,
          hole_definitions: holeDefs.map((hd) => ({
            hole_number: hd.holeNumber, par: hd.par,
            yardage: (hd as any).yardage, handicap: hd.handicap,
            lat: hd.lat, lng: hd.lng,
            hazards: hd.hazards, geo_features: hd.geo_features,
          })),
        });

        await db.courses.update(id as number, {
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

  async fetchById(serverId: number): Promise<LocalCourse | null> {
    const serverCourse: ServerCourse = await coursesApi.getCourse(serverId);
    const existing = await this.getByServerId(serverId);

    await db.transaction('rw', [db.courses, db.hole_definitions], async () => {
      let localCourseId: number;

      if (existing?.id) {
        localCourseId = existing.id;
        await db.courses.put({
          id: localCourseId,
          serverId: serverCourse.id,
          name: serverCourse.name, city: serverCourse.city,
          state: serverCourse.state, lat: serverCourse.lat, lng: serverCourse.lng,
          status: 'published', notSynced: false,
        } as Course);
        await db.hole_definitions.where('courseId').equals(localCourseId).delete();
      } else {
        localCourseId = (await db.courses.add({
          serverId: serverCourse.id,
          name: serverCourse.name, city: serverCourse.city,
          state: serverCourse.state, lat: serverCourse.lat, lng: serverCourse.lng,
          status: 'published', notSynced: false,
        } as Course)) as number;
      }

      if (serverCourse.hole_definitions?.length) {
        await db.hole_definitions.bulkAdd(
          serverCourse.hole_definitions.map((hd) => ({
            serverId: hd.id, courseId: localCourseId,
            holeNumber: hd.hole_number, par: hd.par,
            yardage: hd.yardage, handicap: hd.handicap,
            lat: hd.lat, lng: hd.lng,
            front_lat: hd.front_lat, front_lng: hd.front_lng,
            back_lat: hd.back_lat, back_lng: hd.back_lng,
            hazards: hd.hazards, geo_features: hd.geo_features,
            notSynced: false,
          } as HoleDefinition)),
        );
      }
    });

    return this.getByServerId(serverId);
  },

  async localUpdateCourse(course: LocalCourse): Promise<void> {
    await db.courses.upsert(course.id, { ...course, notSynced: true });
  },
};
