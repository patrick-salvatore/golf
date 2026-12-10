/**
 * LOCAL LAYER - Rounds Store
 *
 * Local-first: every write goes to IndexedDB first, then attempts a server push.
 * If the push fails (offline or error), notSynced is left as true and will be
 * retried by syncPending() on next bootstrap.
 *
 * Create → POST /rounds (server assigns ID, we store it as serverId)
 * Update → PUT  /rounds/:serverId  (always update the same server record)
 */

import { db, type Round, type Hole, type Shot } from '../db';
import { roundsApi, type ServerRound } from '../server';
import { isOnline } from './utils';
import type { LocalRound } from './types';

/* ── helpers ──────────────────────────────────────────────────── */

async function roundWithHoles(r: Round): Promise<LocalRound> {
  if (!r.id) return r as LocalRound;
  const holes = await db.holes.where('roundId').equals(r.id).toArray();
  // Attach shots to each hole
  const holesWithShots = await Promise.all(
    holes.map(async (h) => {
      if (!h.id) return h;
      const shots = await db.shots.where('holeId').equals(h.id).sortBy('shotNumber');
      return { ...h, shots };
    }),
  );
  return { ...r, holes: holesWithShots } as LocalRound;
}

function buildServerPayload(round: LocalRound) {
  const holes = (round.holes ?? []).map((h) => {
    const holePayload: Record<string, unknown> = {
      hole_number: h.holeNumber,
      par: h.par,
      score: h.score,
      putts: h.putts,
      chips: h.chips ?? 0,
      penalty_drops: h.penaltyDrops ?? 0,
      fairway_status: h.fairwayStatus,
      gir_status: h.girStatus,
      fairway_bunker: h.fairwayBunker,
      greenside_bunker: h.greensideBunker,
      proximity_to_hole: h.proximityToHole,
    };

    // Include shots if present
    if (h.shots && h.shots.length > 0) {
      holePayload.shots = h.shots.map((s) => ({
        shot_number: s.shotNumber,
        club_definition_id: s.clubDefinitionId ?? null,
        start_distance_yards: s.startDistanceYards,
        start_lie: s.startLie,
        end_distance_yards: s.endDistanceYards ?? null,
        end_distance_feet: s.endDistanceFeet ?? null,
        end_lie: s.endLie,
        miss_direction: s.missDirection ?? null,
      }));
    }

    return holePayload;
  });

  return {
    course_id: round.courseId || null,
    course_name: round.courseName,
    date: round.date,
    total_score: round.totalScore,
    created_at: round.createdAt,
    ended_at: round.endedAt,
    active: round.active,
    holes,
  };
}

/* ── store ────────────────────────────────────────────────────── */

export const RoundsLocalStore = {
  /* ── reads ───────────────────────────────────────────────── */

  async getAll(): Promise<LocalRound[]> {
    const rounds = await db.rounds.orderBy('date').reverse().toArray();
    return Promise.all(rounds.map(roundWithHoles));
  },

  async getById(id: number): Promise<LocalRound | null> {
    const round = await db.rounds.get(id);
    if (!round) {
      return null;
    }
    return roundWithHoles(round);
  },

  /* ── create ──────────────────────────────────────────────── */

  async create(
    round: Omit<LocalRound, 'id' | 'notSynced'>,
  ): Promise<LocalRound> {
    const now = new Date().toISOString();
    const newRound: Round = {
      ...round,
      notSynced: true,
      createdAt: round.createdAt ?? now,
      active: true,
    };

    const id = await db.rounds.add(newRound);
    if (!id) throw new Error('Failed to insert round into local DB');

    // Persist any holes passed in
    if (round.holes?.length) {
      const holesToAdd: Hole[] = round.holes.map((h) => ({
        ...h,
        roundId: id as number,
        notSynced: true,
      }));
      await db.holes.bulkAdd(holesToAdd);
    }

    const created = await this.getById(id as number);
    if (!created) throw new Error('Round disappeared after insert');

    // Fire-and-forget push — failure just leaves notSynced:true
    this._pushToServer(id as number).catch(() => {});

    return created;
  },

  /* ── update ──────────────────────────────────────────────── */

  async update(
    id: number,
    changes: Partial<LocalRound>,
  ): Promise<LocalRound | null> {
    const existing = await db.rounds.get(id);
    if (!existing) return null;

    await db.rounds.update(id, { ...changes, notSynced: true });
    const updated = await this.getById(id);

    // Fire-and-forget push
    this._pushToServer(id).catch(() => {});

    return updated;
  },

  async updateP(
    id: number,
    changes: Partial<LocalRound>,
  ): Promise<LocalRound | null> {
    const existing = await db.rounds.get(id);
    if (!existing) return null;

    await db.rounds.update(id, { ...changes, notSynced: true });
    const updated = await this.getById(id);

    await this._pushToServer(id).catch(() => {});

    return updated;
  },

  /* ── complete round ─────────────────────────────────────── */

  /**
   * Mark a round as complete: sets active:false + endedAt + totalScore locally,
   * then AWAITS the server push so the caller gets back the final state
   * (notSynced:false + serverId when online, notSynced:true when offline).
   *
   * Use this instead of update() for the "finish round" action so the UI can
   * immediately reflect the synced state without a separate refresh.
   */
  async completeRound(
    id: number,
    totalScore: number,
  ): Promise<LocalRound | null> {
    const existing = await db.rounds.get(id);
    if (!existing) return null;

    const endedAt = new Date().toISOString();

    await db.rounds.update(id, {
      totalScore,
      endedAt,
      active: false,
      notSynced: true,
    });

    // Await push — updates notSynced:false + serverId in DB on success.
    await this._pushToServer(id);

    // Return the final state so the caller can refresh round.data.
    return this.getById(id);
  },

  /* ── delete ──────────────────────────────────────────────── */

  async delete(id: number): Promise<void> {
    const existing = await db.rounds.get(id);
    if (!existing) return;

    if (existing.serverId && isOnline()) {
      try {
        await roundsApi.deleteRound(existing.serverId);
      } catch (err) {
        console.error(
          '[RoundsLocalStore] Failed to delete on server, removing locally anyway',
          err,
        );
      }
    }

    await db.transaction('rw', [db.rounds, db.holes], async () => {
      await db.holes.where('roundId').equals(id).delete();
      await db.rounds.delete(id);
    });
  },

  /* ── server push ─────────────────────────────────────────── */

  /**
   * Push a single round to the server.
   * - If the round has a serverId  → PUT  (update existing)
   * - If not                       → POST (create new, store returned serverId)
   * On success: notSynced → false
   */
  async _pushToServer(id: number): Promise<void> {
    if (!isOnline()) return;

    const round = await this.getById(id);
    if (!round) return;

    const payload = buildServerPayload(round);

    try {
      let serverRound: ServerRound;

      if (round.serverId) {
        // Round already exists on server — update it
        console.log(
          `[RoundsLocalStore] PUT /rounds/${round.serverId}`,
          payload,
        );
        serverRound = await roundsApi.updateRound(round.serverId, payload);
      } else {
        // New round — create on server
        console.log('[RoundsLocalStore] POST /rounds', payload);
        serverRound = await roundsApi.createRound(payload);
      }

      await db.rounds.update(id, {
        serverId: serverRound.id,
        notSynced: false,
      });

      console.log(
        `[RoundsLocalStore] Synced round ${id} → server id ${serverRound.id}`,
      );
    } catch (err) {
      console.warn(
        `[RoundsLocalStore] Push failed for round ${id}, will retry on next sync`,
        err,
      );
      // notSynced stays true — syncPending() will retry
    }
  },

  /* ── bootstrap fetch ─────────────────────────────────────── */

  /**
   * Pull all rounds from server, merging into local DB.
   * Records with notSynced:true are skipped (local wins).
   */
  async fetchFromServer(): Promise<LocalRound[]> {
    if (!isOnline()) {
      console.log('[RoundsLocalStore] Offline — skipping fetch');
      return this.getAll();
    }

    try {
      const serverRounds: ServerRound[] = await roundsApi.getRounds();

      await db.transaction('rw', [db.rounds, db.holes, db.shots], async () => {
        for (const sr of serverRounds) {
          const existing = await db.rounds
            .where('serverId')
            .equals(sr.id)
            .first();

          if (existing) {
            // Don't overwrite a record the user has modified locally
            if (existing.notSynced) continue;

            await db.rounds.update(existing.id!, {
              courseId: sr.course_id,
              courseName: sr.course_name,
              totalScore: sr.total_score,
              date: sr.date,
              createdAt: sr.created_at,
              endedAt: sr.ended_at,
              active: !sr.ended_at,
              notSynced: false,
            });

            // Upsert holes by holeNumber to preserve local IDs instead of
            // delete+re-insert which assigns new auto-increment IDs every sync.
            if (sr.holes?.length) {
              for (const h of sr.holes) {
                const existingHole = await db.holes
                  .where('[roundId+holeNumber]')
                  .equals([existing.id!, h.hole_number])
                  .first();

                const holeData = {
                  roundId: existing.id!,
                  holeNumber: h.hole_number,
                  par: h.par,
                  score: h.score,
                  putts: h.putts,
                  chips: h.chips ?? 0,
                  penaltyDrops: h.penalty_drops ?? 0,
                  fairwayStatus: h.fairway_status,
                  girStatus: h.gir_status,
                  fairwayBunker: h.fairway_bunker,
                  greensideBunker: h.greenside_bunker,
                  proximityToHole: h.proximity_to_hole,
                  notSynced: false,
                };

                let holeLocalId: number;
                if (existingHole) {
                  await db.holes.update(existingHole.id!, holeData);
                  holeLocalId = existingHole.id!;
                } else {
                  holeLocalId = (await db.holes.add(holeData as Hole)) as number;
                }

                // Sync shots for this hole if the server returned them
                if (h.shots && h.shots.length > 0) {
                  await db.shots.where('holeId').equals(holeLocalId).delete();
                  await db.shots.bulkAdd(
                    h.shots.map(
                      (s) =>
                        ({
                          holeId: holeLocalId,
                          roundId: existing.id!,
                          shotNumber: s.shot_number,
                          clubDefinitionId: s.club_definition_id ?? undefined,
                          startDistanceYards: s.start_distance_yards,
                          startLie: s.start_lie,
                          endDistanceYards: s.end_distance_yards ?? undefined,
                          endDistanceFeet: s.end_distance_feet ?? undefined,
                          endLie: s.end_lie,
                          missDirection: s.miss_direction ?? undefined,
                          notSynced: false,
                        }) as Shot,
                    ),
                  );
                }
              }

              // Remove holes that no longer exist on the server.
              const serverNums = new Set(sr.holes.map((h) => h.hole_number));
              const localHoles = await db.holes
                .where('roundId')
                .equals(existing.id!)
                .toArray();
              const stale = localHoles
                .filter((h) => !serverNums.has(h.holeNumber))
                .map((h) => h.id!);
              if (stale.length) {
                // Also delete shots for stale holes
                for (const hId of stale) {
                  await db.shots.where('holeId').equals(hId).delete();
                }
                await db.holes.bulkDelete(stale);
              }
            }
          } else {
            const rid = await db.rounds.add({
              serverId: sr.id,
              courseId: sr.course_id ?? 0,
              courseName: sr.course_name,
              date: sr.date,
              totalScore: sr.total_score,
              createdAt: sr.created_at,
              endedAt: sr.ended_at,
              active: !sr.ended_at,
              notSynced: false,
            } as Round);

            if (sr.holes?.length) {
              for (const h of sr.holes) {
                const holeLocalId = (await db.holes.add({
                  roundId: rid as number,
                  holeNumber: h.hole_number,
                  par: h.par,
                  score: h.score,
                  putts: h.putts,
                  chips: 0,
                  penaltyDrops: 0,
                  fairwayStatus: h.fairway_status,
                  girStatus: h.gir_status,
                  fairwayBunker: h.fairway_bunker,
                  greensideBunker: h.greenside_bunker,
                  proximityToHole: h.proximity_to_hole,
                  notSynced: false,
                } as Hole)) as number;

                if (h.shots && h.shots.length > 0) {
                  await db.shots.bulkAdd(
                    h.shots.map(
                      (s) =>
                        ({
                          holeId: holeLocalId,
                          roundId: rid as number,
                          shotNumber: s.shot_number,
                          clubDefinitionId: s.club_definition_id ?? undefined,
                          startDistanceYards: s.start_distance_yards,
                          startLie: s.start_lie,
                          endDistanceYards: s.end_distance_yards ?? undefined,
                          endDistanceFeet: s.end_distance_feet ?? undefined,
                          endLie: s.end_lie,
                          missDirection: s.miss_direction ?? undefined,
                          notSynced: false,
                        }) as Shot,
                    ),
                  );
                }
              }
            }
          }
        }
      });
    } catch (err) {
      console.error('[RoundsLocalStore] fetchFromServer failed', err);
    }

    return this.getAll();
  },
};
