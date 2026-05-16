/**
 * LOCAL LAYER - Holes Store
 *
 * Holes are always written locally. They sync as part of their parent round
 * (the rounds server endpoint accepts the full holes array on create/update).
 *
 * The holes table has a UNIQUE compound index on [roundId+holeNumber].
 * addOrUpdate always resolves to exactly one row per (round, hole) pair.
 */

import { db, type Hole } from '../db';
import type { LocalHole } from './types';

export const HolesLocalStore = {
  async getForRound(roundId: number): Promise<LocalHole[]> {
    return db.holes.where('roundId').equals(roundId).toArray();
  },

  async addOrUpdate(
    roundId: number,
    hole: Omit<LocalHole, 'id'>,
  ): Promise<LocalHole> {
    const existing = await db.holes
      .where('[roundId+holeNumber]')
      .equals([roundId, hole.holeNumber])
      .first();

    if (existing) {
      // Update in-place, preserving the primary key so the unique index is not
      // violated.
      const merged: Hole = { ...existing, ...hole, roundId, notSynced: true };
      await db.holes.put(merged);
      return merged;
    }

    // No existing row — insert fresh.
    const newHole: Hole = { ...hole, roundId, notSynced: true };
    const id = await db.holes.add(newHole);
    return { ...newHole, id };
  },

  async saveAll(roundId: number, holes: Omit<LocalHole, 'id'>[]): Promise<void> {
    await db.transaction('rw', db.holes, async () => {
      // Delete all existing holes for this round so re-inserting won't
      // violate the unique [roundId+holeNumber] constraint.
      await db.holes.where('roundId').equals(roundId).delete();
      if (holes.length > 0) {
        await db.holes.bulkAdd(
          holes.map((h) => ({ ...h, roundId, notSynced: true } as Hole)),
        );
      }
    });
  },

  async delete(id: number): Promise<void> {
    await db.holes.delete(id);
  },
};
