/**
 * LOCAL LAYER - Type Definitions
 * 
 * Local-first type definitions with sync metadata.
 */

import type { Round, Hole, Shot, Club, Course, HoleDefinition, User } from '../db';

export type LocalRound = Round & {
  holes: LocalHole[];
  courseName: string;
};

export type LocalHole = Hole & {
  shots?: LocalShot[];
};

export type LocalShot = Shot;

export type LocalClub = Club;

export type LocalCourse = Course & {
  holeDefinitions: Partial<HoleDefinition>[];
};

export type LocalUser = User;
