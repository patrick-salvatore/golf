import Dexie, { type EntityTable } from 'dexie';
import {
  type HoleElevationData,
  type UnifiedHoleFeatures,
} from '~/pages/course_creator/types';

/* ─────────────────────────────────────────────
   Base Entity
────────────────────────────────────────────── */
type BaseEntity = {
  id?: number;       // Local Dexie auto-increment ID
  serverId?: number; // Server-assigned ID — used for PUT /entity/:serverId
  notSynced?: boolean; // true = has local changes not yet pushed to server
};

/* ─────────────────────────────────────────────
   Domain Types — Stats DB
────────────────────────────────────────────── */
export type User = BaseEntity & {
  username: string;
  displayName?: string | null;
  handicapIndex?: number | null;
  display_name?: string | null;
  handicap_index?: number | null;
};

export type Club = BaseEntity & {
  name: string;
  type: string;
  clubDefinitionId: number;
};

export type ClubDefinition = {
  id?: number;
  name: string;
  type: string;
  category: string;
  default_selected: boolean;
};

export type Round = BaseEntity & {
  courseId: number;
  date: string;
  totalScore: number;
  courseName: string;
  createdAt?: string;
  endedAt?: string;
  active: boolean;
};

export type GIRStatus = 'hit' | 'long' | 'short' | 'left' | 'right';
export type FairwayStatus = 'hit' | 'left' | 'right';

export type ShotStartLie = 'tee' | 'fairway' | 'rough' | 'bunker' | 'penalty' | 'green' | 'recovery';
export type ShotEndLie = 'fairway' | 'rough' | 'bunker' | 'penalty' | 'green' | 'holed' | 'recovery';
export type MissDirection = 'left' | 'right';

export type Shot = BaseEntity & {
  holeId: number;
  roundId: number;
  shotNumber: number;
  clubDefinitionId?: number;
  startDistanceYards: number;
  startLie: ShotStartLie;
  endDistanceYards?: number;
  endDistanceFeet?: number;
  endLie: ShotEndLie;
  missDirection?: MissDirection;
};

export type Hole = BaseEntity & {
  roundId: number;
  holeNumber: number;
  par: number;
  score: number;
  putts: number;
  chips: number;
  penaltyDrops: number;
  fairwayStatus?: FairwayStatus;
  girStatus?: GIRStatus;
  fairwayBunker: boolean;
  greensideBunker: boolean;
  proximityToHole?: number;
};

/**
 * Tracks which one-time data migrations have been applied for this user.
 * Keyed by a unique string identifier so each migration runs exactly once.
 */
export type Migration = {
  key: string;       // e.g. 'normalise_hole_club_ids_v1'
  appliedAt: string; // ISO timestamp
};

/* ─────────────────────────────────────────────
   Domain Types — Course DB (live in course_db.ts)
   Defined here so they can be imported without
   pulling in the courseDb Dexie instance.
────────────────────────────────────────────── */
export type Course = BaseEntity & {
  name: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
  status: 'draft' | 'published';
};

export type TeeBox = {
  id?: number;
  name: string;
  color: string;
  yardage: number;
  par?: number;
  handicap?: number;
  lat: number;
  lng: number;
};

export type HoleDefinition = BaseEntity & {
  courseId: number;
  holeNumber: number;
  par: number;
  handicap: number;

  lat?: number;
  lng?: number;
  front_lat?: number;
  front_lng?: number;
  back_lat?: number;
  back_lng?: number;

  features?: UnifiedHoleFeatures;
  notes?: string;
  elevation?: HoleElevationData;

  // DEPRECATED: Legacy fields kept for read compatibility
  hazards?: any;
  geo_features?: any;
  trajectory?: GeoJSON.LineString | null;
  tee_boxes?: TeeBox[];
};

export type UndoRedoStackItem = {
  id?: number;
  courseId: number;
  holeNumber: number;
  stackType: 'undo' | 'redo';
  state: GeoJSON.FeatureCollection;
  holeMetadata: {
    lat?: number;
    lng?: number;
    front_lat?: number;
    front_lng?: number;
    back_lat?: number;
    back_lng?: number;
    tee_boxes?: Array<{
      name: string;
      color: string;
      yardage: number;
      lat: number;
      lng: number;
    }>;
    par?: number;
    handicap?: number;
  };
  timestamp: number;
  sequenceIndex: number;
};

/* ─────────────────────────────────────────────
   GolfStatsDB Dexie Instance
   (rounds, holes, clubs — NO course tables)
────────────────────────────────────────────── */

const db = new Dexie('GolfStatsDB') as Dexie & {
  users: EntityTable<User, 'id'>;
  clubs: EntityTable<Club, 'id'>;
  club_definitions: EntityTable<ClubDefinition, 'id'>;
  rounds: EntityTable<Round, 'id'>;
  holes: EntityTable<Hole, 'id'>;
  shots: EntityTable<Shot, 'id'>;
  migrations: EntityTable<Migration, 'key'>;
};

/* ─────────────────────────────────────────────
   Schema Versions
────────────────────────────────────────────── */

db.version(1).stores({
  users: '++id, username, serverId, notSynced',
  clubs: '++id, serverId, name, type, notSynced',
  club_definitions: '++id, name, type, category, default_selected',
  courses: '++id, serverId, name, status, notSynced',
  hole_definitions:
    '++id, courseId, holeNumber, [courseId+holeNumber], serverId, notSynced',
  rounds: '++id, courseId, serverId, date, notSynced, active',
  holes:
    '++id, roundId, holeNumber, &[roundId+holeNumber], serverId, notSynced',
});

// v2: adds the migrations table.
db.version(2).stores({
  migrations: 'key',
});

// v3: courses, hole_definitions, and undoRedoStacks move to GolfCourseDB.
// Passing null removes the object store from IndexedDB on upgrade.
db.version(3).stores({
  courses: null,
  hole_definitions: null,
  undoRedoStacks: null, // was never properly registered; cleaned up here
});

// v4: add shots table for shot-by-shot tracking and full Strokes Gained computation.
db.version(4).stores({
  shots:
    '++id, holeId, roundId, [holeId+shotNumber], notSynced',
});

export { db };
