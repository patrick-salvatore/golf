/**
 * LOCAL LAYER - Type Definitions
 * 
 * Local-first type definitions with sync metadata.
 */

import type { Round, Hole, Club, Course, HoleDefinition, User } from '../db';

export type LocalRound = Round & {
  holes: LocalHole[];
  courseName: string;
};

export type LocalHole = Hole;

export type LocalClub = Club;

export type LocalCourse = Course & {
  holeDefinitions: Partial<HoleDefinition>[];
};

export type LocalUser = User;
