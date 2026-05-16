/**
 * LOCAL LAYER - Holes Store
 *
 * Holes are always written locally. They sync as part of their parent round
 * (the rounds server endpoint accepts the full holes array on create/update).
 *
 * The holes table has a UNIQUE compound index on [roundId+holeNumber].
 * addOrUpdate always resolves to exactly one row per (round, hole) pair.
 *
 * ID STABILITY: existing records are always updated via db.holes.update(id, changes)
 * — never via put() — so the primary key never changes across saves.
 */

import { db, type Hole } from '../db';
import type { LocalHole } from './types';

export const HolesLocalStore = {
  async getForRound(roundId: number): Promise<LocalHole[]> {
    return db.holes.where('roundId').equals(roundId).sortBy('holeNumber');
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
      const changes: Partial<Hole> = {
        par: hole.par,
        score: hole.score,
        putts: hole.putts,
        chips: hole.chips,
        penaltyDrops: hole.penaltyDrops,
        fairwayStatus: hole.fairwayStatus,
        girStatus: hole.girStatus,
        fairwayBunker: hole.fairwayBunker,
        greensideBunker: hole.greensideBunker,
        proximityToHole: hole.proximityToHole,
        clubIds: hole.clubIds ? [...hole.clubIds] : [],
        notSynced: true,
      };
      await db.holes.update(existing.id!, changes);
      return { ...existing, ...changes } as LocalHole;
    }

    // No existing row — insert fresh.
    const newHole: Hole = { ...hole, roundId, notSynced: true };
    const id = await db.holes.add(newHole);
    return { ...newHole, id };
  },

  async saveAll(roundId: number, holes: Omit<LocalHole, 'id'>[]): Promise<void> {
    await db.transaction('rw', db.holes, async () => {
      // Upsert each hole by its holeNumber to preserve IDs.
      for (const hole of holes) {
        const existing = await db.holes
          .where('[roundId+holeNumber]')
          .equals([roundId, hole.holeNumber])
          .first();

        if (existing) {
          await db.holes.update(existing.id!, {
            ...hole,
            roundId,
            clubIds: hole.clubIds ? [...hole.clubIds] : [],
            notSynced: true,
          });
        } else {
          await db.holes.add({ ...hole, roundId, notSynced: true } as Hole);
        }
      }

      // Remove holes that are no longer in the list.
      const incomingNumbers = new Set(holes.map((h) => h.holeNumber));
      const existing = await db.holes.where('roundId').equals(roundId).toArray();
      const toDelete = existing
        .filter((h) => !incomingNumbers.has(h.holeNumber))
        .map((h) => h.id!);
      if (toDelete.length) await db.holes.bulkDelete(toDelete);
    });
  },

  async delete(id: number): Promise<void> {
    await db.holes.delete(id);
  },
};
