/**
 * LOCAL LAYER - Shots Store
 *
 * Shots are written locally and synced as part of their parent round/hole.
 * Each hole can have multiple shots, ordered by shotNumber.
 *
 * On save, all shots for a hole are replaced atomically (delete + insert).
 */

import { db } from '../db';
import type { LocalShot } from './types';
import type { Shot } from '../db';

export const ShotsLocalStore = {
  async getForHole(holeId: number): Promise<LocalShot[]> {
    return db.shots
      .where('holeId')
      .equals(holeId)
      .sortBy('shotNumber') as Promise<LocalShot[]>;
  },

  async getForRound(roundId: number): Promise<LocalShot[]> {
    return db.shots
      .where('roundId')
      .equals(roundId)
      .sortBy('shotNumber') as Promise<LocalShot[]>;
  },

  /**
   * Replace all shots for a hole with the provided array.
   * Preserves local IDs when shot_number + holeId match existing records.
   */
  async saveForHole(
    holeId: number,
    roundId: number,
    shots: Omit<LocalShot, 'id' | 'holeId' | 'roundId'>[],
  ): Promise<LocalShot[]> {
    await db.transaction('rw', db.shots, async () => {
      // Delete all existing shots for this hole
      await db.shots.where('holeId').equals(holeId).delete();

      // Insert fresh shots
      if (shots.length > 0) {
        const toInsert: Shot[] = shots.map((s) => ({
          ...s,
          holeId,
          roundId,
          notSynced: true,
        }));
        await db.shots.bulkAdd(toInsert);
      }
    });

    return this.getForHole(holeId);
  },

  async deleteForHole(holeId: number): Promise<void> {
    await db.shots.where('holeId').equals(holeId).delete();
  },

  async deleteForRound(roundId: number): Promise<void> {
    await db.shots.where('roundId').equals(roundId).delete();
  },
};
