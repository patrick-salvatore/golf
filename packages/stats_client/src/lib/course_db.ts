/**
 * GolfCourseDB — separate Dexie instance for course-creator and caddy data.
 *
 * Intentionally kept apart from GolfStatsDB (rounds, holes, clubs) so the
 * course-editor can be extended, wiped, or versioned independently of the
 * stats tracking data.
 *
 * Tables:
 *   courses           — course metadata (name, location, status)
 *   hole_definitions  — per-hole GPS coords, par, trajectory, green polygon, etc.
 *   undoRedoStacks    — course-editor undo / redo history (never synced to server)
 */

import Dexie, { type EntityTable } from 'dexie';
import type { Course, HoleDefinition, UndoRedoStackItem } from './db';

const courseDb = new Dexie('GolfCourseDB') as Dexie & {
  courses: EntityTable<Course, 'id'>;
  hole_definitions: EntityTable<HoleDefinition, 'id'>;
  undoRedoStacks: EntityTable<UndoRedoStackItem, 'id'>;
};

courseDb.version(1).stores({
  courses: '++id, serverId, name, status, notSynced',
  hole_definitions:
    '++id, courseId, holeNumber, [courseId+holeNumber], serverId, notSynced',
  undoRedoStacks:
    '++id, courseId, holeNumber, stackType, [courseId+holeNumber+stackType], sequenceIndex',
});

export { courseDb };
