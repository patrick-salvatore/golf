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
  club_ids?: number[];
};

export type ServerClub = {
  id: number;
  name: string;
  type: string;
  club_definition_id?: number;
};

export type ServerCourse = {
  id: number;
  name: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
  status?: 'draft' | 'published';
  hole_definitions?: ServerHoleDefinition[];
};

export type ServerHoleDefinition = {
  id: number;
  course_id: number;
  hole_number: number;
  par: number;
  yardage?: number;
  handicap: number;
  lat?: number;
  lng?: number;
  front_lat?: number;
  front_lng?: number;
  back_lat?: number;
  back_lng?: number;
  hazards?: unknown;
  geo_features?: unknown;
  tee_boxes?: unknown;
};

export type ServerUser = {
  id: number;
  username: string;
};
