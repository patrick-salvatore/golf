/**
 * LOCAL LAYER - Clubs Store
 *
 * Local-first: write locally, then push to server. notSynced:true until
 * the server confirms.
 */

import { db, type Club, type ClubDefinition } from '../db';
import { clubsApi, type ServerClub } from '../server';
import { isOnline, generateTempId } from './utils';
import type { LocalClub } from './types';

export const ClubsLocalStore = {
  async getAll(): Promise<LocalClub[]> {
    return db.clubs.toArray();
  },

  async getById(id: number): Promise<LocalClub | null> {
    return (await db.clubs.get(id)) ?? null;
  },

  /** Replace local clubs with server-returned list (marks all as synced) */
  async setFromServer(clubs: ServerClub[]): Promise<void> {
    await db.transaction('rw', db.clubs, async () => {
      await db.clubs.clear();
      if (clubs.length > 0) {
        await db.clubs.bulkAdd(
          clubs.map((c) => ({
            serverId: c.id,
            name: c.name,
            type: c.type,
            clubDefinitionId: c.club_definition_id,
            notSynced: false,
          } as Club)),
        );
      }
    });
  },

  async createBag(clubDefinitionIds: number[]): Promise<LocalClub[]> {
    const definitions = await db.club_definitions.bulkGet(clubDefinitionIds);

    const tempClubs: Club[] = definitions
      .filter((d): d is ClubDefinition => d !== undefined)
      .map((def, idx) => ({
        id: generateTempId() - idx,
        name: def.name,
        type: def.type,
        clubDefinitionId: def.id!,
        notSynced: true,
      }));

    await db.transaction('rw', db.clubs, async () => {
      await db.clubs.clear();
      await db.clubs.bulkAdd(tempClubs);
    });

    if (isOnline()) {
      try {
        const serverClubs = await clubsApi.createBag(clubDefinitionIds);
        await this.setFromServer(serverClubs);
        return this.getAll();
      } catch (err) {
        console.error('[ClubsLocalStore] createBag server push failed', err);
      }
    }
    return tempClubs;
  },

  async updateBag(clubDefinitionIds: number[]): Promise<LocalClub[]> {
    const definitions = await db.club_definitions.bulkGet(clubDefinitionIds);

    const tempClubs: Club[] = definitions
      .filter((d): d is ClubDefinition => d !== undefined)
      .map((def, idx) => ({
        id: generateTempId() - idx,
        name: def.name,
        type: def.type,
        // def.id is always set here — these definitions were fetched by known IDs
        clubDefinitionId: def.id!,
        notSynced: true,
      }));

    await db.transaction('rw', db.clubs, async () => {
      await db.clubs.clear();
      await db.clubs.bulkAdd(tempClubs);
    });

    if (isOnline()) {
      try {
        const serverClubs = await clubsApi.updateBag(clubDefinitionIds);
        await this.setFromServer(serverClubs);
        return this.getAll();
      } catch (err) {
        console.error('[ClubsLocalStore] updateBag server push failed', err);
      }
    }
    return tempClubs;
  },

  async fetchFromServer(): Promise<LocalClub[]> {
    if (!isOnline()) return this.getAll();

    try {
      const serverClubs = await clubsApi.getBag();
      await this.setFromServer(serverClubs);
    } catch (err) {
      console.error('[ClubsLocalStore] fetchFromServer failed', err);
    }
    return this.getAll();
  },

  async setClubDefinitions(definitions: ClubDefinition[]): Promise<void> {
    await db.club_definitions.bulkPut(definitions);
  },

  async getClubDefinitions(): Promise<ClubDefinition[]> {
    const local = await db.club_definitions.toArray();
    if (!local.length) {
      const definitions = await clubsApi.getClubDefinitions();
      await this.setClubDefinitions(definitions);
      return definitions;
    }
    return local;
  },

  async getClubDefinitionsFromServer(): Promise<ClubDefinition[]> {
    const definitions = await clubsApi.getClubDefinitions();
    await this.setClubDefinitions(definitions);
    return definitions;
  },
};
