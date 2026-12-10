import Dexie, { type EntityTable } from 'dexie';
import type { BetMatch } from './engine/types';

export type StoredBetMatch = BetMatch & {
  id?: number;
  updatedAt?: string;
};

export interface BetSeriesRecord {
  id: number;
  name: string;
  description?: string | null;
  status: 'active' | 'completed';
  carryoverEnabled: boolean;
  stakeUnit: string;
  stakeSymbol: string;
  matches: BetMatch[];
  insertedAt?: string;
}

const betsDb = new Dexie('GolfBetsDB') as Dexie & {
  matches: EntityTable<StoredBetMatch, 'id'>;
};

betsDb.version(1).stores({
  matches: '++id, serverId, joinCode, status, seriesId, notSynced, updatedAt',
});

export { betsDb };
