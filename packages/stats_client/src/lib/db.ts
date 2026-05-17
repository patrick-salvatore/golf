import Dexie, { type EntityTable } from 'dexie';
import { UnifiedHoleFeatures } from '~/pages/course_creator/types';

/* ─────────────────────────────────────────────
   Base Entity
────────────────────────────────────────────── */
type BaseEntity = {
  id?: number; // Local Dexie auto-increment ID
  serverId?: number; // Server-assigned ID — used for PUT /entity/:serverId
  notSynced?: boolean; // true = has local changes not yet pushed to server
};

/* ─────────────────────────────────────────────
   Domain Types
────────────────────────────────────────────── */
export type User = BaseEntity & {
  username: string;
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

  // DEPRECATED: Legacy fields
  hazards?: any;
  geo_features?: any;
  trajectory?: GeoJSON.LineString | null;
  tee_boxes?: TeeBox[];
};

export type Round = BaseEntity & {
  courseId: number;
  date: string;
  totalScore: number;
  courseName: string;
  createdAt?: string;
  endedAt?: string;
  active: boolean; // true while round is in progress
};

export type GIRStatus = 'hit' | 'long' | 'short' | 'left' | 'right';
export type FairwayStatus = 'hit' | 'left' | 'right';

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

/**
 * Tracks which one-time data migrations have been applied for this user.
 * Keyed by a unique string identifier so each migration runs exactly once.
 */
export type Migration = {
  key: string;       // e.g. 'normalise_hole_club_ids_v1'
  appliedAt: string; // ISO timestamp
};

/* ─────────────────────────────────────────────
   Dexie Instance
────────────────────────────────────────────── */

const db = new Dexie('GolfStatsDB') as Dexie & {
  users: EntityTable<User, 'id'>;
  clubs: EntityTable<Club, 'id'>;
  club_definitions: EntityTable<ClubDefinition, 'id'>;

  courses: EntityTable<Course, 'id'>;
  hole_definitions: EntityTable<HoleDefinition, 'id'>;

  rounds: EntityTable<Round, 'id'>;
  holes: EntityTable<Hole, 'id'>;

  undoRedoStacks: EntityTable<UndoRedoStackItem, 'id'>;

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
  // &[roundId+holeNumber] = unique compound index
  holes:
    '++id, roundId, holeNumber, &[roundId+holeNumber], serverId, notSynced',
});

// v2: adds the migrations table for tracking one-time data migrations.
// Only new/changed tables need to be declared — all v1 tables carry forward.
db.version(2).stores({
  migrations: 'key',  // string primary key, not auto-increment
});

export { db };
