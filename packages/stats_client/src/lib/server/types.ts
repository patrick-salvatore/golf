/**
 * SERVER LAYER - Type Definitions
 * 
 * Pure type definitions for server API contracts.
 * No business logic, no database operations.
 */

export type ServerRound = {
  id: number;
  course_id: number;
  course_name: string;
  date: string;
  holes: ServerHole[];
  total_score: number;
  created_at?: string;
  ended_at?: string;
};

export type ServerShot = {
  id?: number;
  shot_number: number;
  club_definition_id?: number;
  start_distance_yards: number;
  start_lie: string;
  end_distance_yards?: number;
  end_distance_feet?: number;
  end_lie: string;
  miss_direction?: string;
};

export type ServerHole = {
  id?: number;
  hole_number: number;
  par: number;
  score: number;
  putts: number;
  chips?: number;
  penalty_drops?: number;
  fairway_status?: 'hit' | 'left' | 'right';
  gir_status?: 'hit' | 'long' | 'short' | 'left' | 'right';
  fairway_bunker: boolean;
  greenside_bunker: boolean;
  proximity_to_hole?: number;
  shots?: ServerShot[];
};

export type ServerClub = {
  id: number;
  name: string;
  type: string;
  club_definition_id?: number;
};

export type ServerTeeBox = {
  name: string;
  color: string;
  yardage: number;
  lat?: number;
  lng?: number;
};

export type ServerHoleDefinition = {
  /** Only present when the hole came from the DB (legacy); omitted in file format. */
  id?: number;
  course_id?: number;
  hole_number: number;
  par: number;
  handicap: number;
  lat?: number;
  lng?: number;
  front_lat?: number;
  front_lng?: number;
  back_lat?: number;
  back_lng?: number;
  trajectory?: unknown;
  geo_features?: unknown;
  hazards?: unknown;
  features?: unknown;
  notes?: string;
  elevation?: unknown;
  tee_boxes?: ServerTeeBox[];
};

export type ServerCourse = {
  id: number;
  name: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
  status?: 'draft' | 'published';
  uuid?: string;
  /**
   * Public URL to the holes JSON file.
   * Present and non-null only for published courses — the client can fetch
   * this URL directly (no auth required).
   * Null for draft courses; use GET /api/courses/:id/holes instead.
   */
  hole_definitions_url?: string | null;
  /**
   * Hole definitions may be inlined in the course response for convenience.
   * When `hole_definitions_url` is present the client can also fetch them
   * directly from that URL.
   */
  hole_definitions?: ServerHoleDefinition[];
};

export type ServerUser = {
  id: number;
  username: string;
  display_name?: string | null;
  handicap_index?: number | null;
};
