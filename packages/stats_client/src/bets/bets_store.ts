import { betsDb, type StoredBetMatch } from './bets_db';
import * as betsApi from '~/api/bets';
import type { CreateMatchPayload } from '~/api/bets';
import type { BetEvent, BetMatch, BetSideBet } from './engine/types';
import { isOnline } from '~/lib/local/utils';
import { db } from '~/lib/db';

function generateLocalCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function generateClientEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function mergeEvents(existing: BetEvent[], incoming: BetEvent[]): BetEvent[] {
  const map = new Map<string, BetEvent>();
  for (const e of existing) map.set(e.clientEventId, e);
  for (const e of incoming) map.set(e.clientEventId, e);
  return Array.from(map.values());
}

export const BetsStore = {
  async listLocal(): Promise<StoredBetMatch[]> {
    const all = await betsDb.matches.toArray();
    return all.sort((a, b) => {
      const ta = new Date(a.updatedAt || a.startedAt || 0).getTime();
      const tb = new Date(b.updatedAt || b.startedAt || 0).getTime();
      return tb - ta;
    });
  },

  async getByLocalOrServerId(id: number): Promise<StoredBetMatch | null> {
    const byLocal = await betsDb.matches.get(id);
    if (byLocal) return byLocal;
    const byServer = await betsDb.matches.where('serverId').equals(id).first();
    return byServer ?? null;
  },

  async upsertFromServer(serverMatch: BetMatch): Promise<StoredBetMatch> {
    const existing = serverMatch.serverId
      ? await betsDb.matches.where('serverId').equals(serverMatch.serverId).first()
      : serverMatch.joinCode
        ? await betsDb.matches.where('joinCode').equals(serverMatch.joinCode).first()
        : undefined;

    const now = new Date().toISOString();
    if (existing?.id) {
      const mergedEvents = mergeEvents(existing.events || [], serverMatch.events || []);
      const updated: StoredBetMatch = {
        ...serverMatch,
        id: existing.id,
        events: mergedEvents,
        notSynced: existing.notSynced && mergedEvents.length > (serverMatch.events || []).length,
        updatedAt: now,
      };
      await betsDb.matches.put(updated);
      return updated;
    }

    const toInsert: StoredBetMatch = {
      ...serverMatch,
      notSynced: false,
      updatedAt: now,
    };
    const newId = await betsDb.matches.add(toInsert);
    return { ...toInsert, id: newId };
  },

  async fetchAllFromServer(includeArchived = false): Promise<StoredBetMatch[]> {
    if (!isOnline()) return this.listLocal();
    try {
      const serverMatches = await betsApi.listMatches(includeArchived ? 'all' : 'exclude');
      const serverIds = new Set(
        serverMatches.map((sm) => sm.serverId).filter((id): id is number => id !== undefined),
      );

      for (const sm of serverMatches) {
        await this.upsertFromServer(sm);
      }

      // Prune stale locally cached matches that were deleted on the server
      const localAll = await betsDb.matches.toArray();
      for (const local of localAll) {
        if (!local.id || !local.serverId || local.notSynced) continue;
        // When fetching non-archived only, don't prune locally cached archived matches
        if (!includeArchived && (local.archivedAt || local.status === 'voided')) continue;
        if (!serverIds.has(local.serverId)) {
          await betsDb.matches.delete(local.id);
        }
      }
    } catch (e) {
      console.warn('[BetsStore] fetchAllFromServer failed, using local cache', e);
    }
    return this.listLocal();
  },

  async refreshMatch(match: StoredBetMatch): Promise<StoredBetMatch> {
    if (!isOnline() || !match.serverId) return match;
    try {
      const fresh = await betsApi.getMatch(match.serverId);
      return await this.upsertFromServer(fresh);
    } catch {
      return match;
    }
  },

  async createMatch(payload: CreateMatchPayload): Promise<StoredBetMatch> {
    if (isOnline()) {
      try {
        const created = await betsApi.createMatch(payload);
        return await this.upsertFromServer(created);
      } catch (err) {
        console.warn('[BetsStore] Online create failed, saving offline:', err);
      }
    }

    // Offline creation fallback
    const localPlayers = payload.players.map((p, idx) => ({
      id: idx + 1,
      userId: p.user_id ?? null,
      guestName: p.guest_name ?? null,
      displayName: p.display_name,
      handicap: p.handicap,
      teamId: p.team_id ?? null,
      seatOrder: p.seat_order ?? idx,
      linkedRoundId: p.linked_round_id ?? null,
    }));
    const tempMap = new Map<string, number>();
    payload.players.forEach((p, idx) => tempMap.set(p.temp_id, idx + 1));

    const localGames = payload.games.map((g, idx) => ({
      id: idx + 1,
      gameType: g.game_type as any,
      name: g.name,
      isSideBet: Boolean(g.is_side_bet),
      parentGameId: null,
      participantIds:
        g.participant_ids && g.participant_ids.length > 0
          ? g.participant_ids.map((tid) => tempMap.get(tid) ?? Number(tid)).filter(Boolean)
          : localPlayers.map((p) => p.id),
      startHole: g.start_hole ?? 1,
      endHole: g.end_hole ?? payload.holes_count,
      config: g.config as any,
    }));

    const now = new Date().toISOString();
    const localMatch: StoredBetMatch = {
      joinCode: generateLocalCode(),
      name: payload.name,
      courseId: payload.course_id ?? null,
      courseName: payload.course_name ?? null,
      holesCount: payload.holes_count,
      status: 'active',
      stakeUnit: payload.stake_unit as any,
      stakeSymbol: payload.stake_symbol,
      seriesId: payload.series_id ?? null,
      holeMeta: payload.hole_meta,
      settings: payload.settings,
      startedAt: now,
      updatedAt: now,
      players: localPlayers,
      games: localGames,
      sideBets: [],
      events: [],
      notSynced: true,
    };

    const id = await betsDb.matches.add(localMatch);
    return { ...localMatch, id };
  },

  async appendEvents(matchId: number, newEvents: BetEvent[]): Promise<StoredBetMatch | null> {
    const match = await this.getByLocalOrServerId(matchId);
    if (!match || !match.id) return null;

    const merged = mergeEvents(match.events || [], newEvents);
    const updated: StoredBetMatch = {
      ...match,
      events: merged,
      notSynced: true,
      updatedAt: new Date().toISOString(),
    };
    await betsDb.matches.put(updated);

    if (isOnline() && updated.serverId) {
      try {
        await betsApi.recordEvents(updated.serverId, newEvents);
        await betsDb.matches.update(updated.id!, { notSynced: false });
        updated.notSynced = false;
      } catch (e) {
        console.warn('[BetsStore] Event push deferred (offline/error):', e);
      }
    }
    return updated;
  },

  async mergeRemoteEvents(matchId: number, remoteEvents: BetEvent[]): Promise<StoredBetMatch | null> {
    const match = await this.getByLocalOrServerId(matchId);
    if (!match || !match.id) return null;
    const merged = mergeEvents(match.events || [], remoteEvents);
    const updated: StoredBetMatch = {
      ...match,
      events: merged,
      updatedAt: new Date().toISOString(),
    };
    await betsDb.matches.put(updated);
    return updated;
  },

  async addSideBet(matchId: number, attrs: Record<string, any>): Promise<StoredBetMatch | null> {
    const match = await this.getByLocalOrServerId(matchId);
    if (!match || !match.id) return null;

    if (isOnline() && match.serverId) {
      try {
        const sb = await betsApi.createSideBet(match.serverId, attrs);
        return await this.upsertSideBetLocally(match.id, sb);
      } catch (e) {
        console.warn('[BetsStore] Side bet online create failed, saving locally:', e);
      }
    }

    const localSb: BetSideBet = {
      id: Date.now(),
      parentGameId: attrs.parent_game_id ?? null,
      holeNumber: attrs.hole_number ?? null,
      startHole: attrs.start_hole ?? null,
      endHole: attrs.end_hole ?? null,
      kind: attrs.kind || 'prop',
      title: attrs.title || 'Side Bet',
      proposerPlayerId: attrs.proposer_player_id,
      takers: attrs.takers || [],
      stake: Number(attrs.stake ?? 1),
      oddsNum: Number(attrs.odds_num ?? 1),
      oddsDen: Number(attrs.odds_den ?? 1),
      multiplier: Number(attrs.multiplier ?? 1),
      autoResolveRule: attrs.auto_resolve_rule ?? null,
      status: attrs.status || 'active',
      winnerPlayerIds: attrs.winner_player_ids || [],
      notes: attrs.notes ?? null,
      insertedAt: new Date().toISOString(),
    };
    return await this.upsertSideBetLocally(match.id, localSb, true);
  },

  async updateSideBet(
    matchId: number,
    sideBetId: number,
    attrs: Record<string, any>,
  ): Promise<StoredBetMatch | null> {
    const match = await this.getByLocalOrServerId(matchId);
    if (!match || !match.id) return null;

    if (isOnline() && match.serverId) {
      try {
        const sb = await betsApi.updateSideBet(match.serverId, sideBetId, attrs);
        return await this.upsertSideBetLocally(match.id, sb);
      } catch (e) {
        console.warn('[BetsStore] Side bet online update failed, applying locally:', e);
      }
    }

    const existing = match.sideBets.find((s) => s.id === sideBetId);
    if (!existing) return match;
    const patched: BetSideBet = {
      ...existing,
      status: attrs.status ?? existing.status,
      stake: attrs.stake !== undefined ? Number(attrs.stake) : existing.stake,
      oddsNum: attrs.odds_num !== undefined ? Number(attrs.odds_num) : existing.oddsNum,
      oddsDen: attrs.odds_den !== undefined ? Number(attrs.odds_den) : existing.oddsDen,
      multiplier: attrs.multiplier !== undefined ? Number(attrs.multiplier) : existing.multiplier,
      takers: attrs.takers ?? existing.takers,
      winnerPlayerIds: attrs.winner_player_ids ?? existing.winnerPlayerIds,
    };
    return await this.upsertSideBetLocally(match.id, patched, true);
  },

  async upsertSideBetLocally(
    localMatchId: number,
    sb: BetSideBet,
    markUnsynced = false,
  ): Promise<StoredBetMatch | null> {
    const match = await betsDb.matches.get(localMatchId);
    if (!match) return null;
    const idx = match.sideBets.findIndex((s) => s.id === sb.id);
    const nextSideBets =
      idx >= 0
        ? match.sideBets.map((s, i) => (i === idx ? sb : s))
        : [...match.sideBets, sb];

    const updated: StoredBetMatch = {
      ...match,
      sideBets: nextSideBets,
      notSynced: markUnsynced ? true : match.notSynced,
      updatedAt: new Date().toISOString(),
    };
    await betsDb.matches.put(updated);
    return updated;
  },

  async addSubGame(
    matchId: number,
    gamePayload: Parameters<typeof betsApi.addMatchGame>[1],
  ): Promise<StoredBetMatch | null> {
    const match = await this.getByLocalOrServerId(matchId);
    if (!match || !match.id) return null;

    if (isOnline() && match.serverId) {
      try {
        const refreshed = await betsApi.addMatchGame(match.serverId, gamePayload);
        return await this.upsertFromServer(refreshed);
      } catch (e) {
        console.warn('[BetsStore] addSubGame online failed, saving locally:', e);
      }
    }

    const newGame = {
      id: Date.now(),
      gameType: gamePayload.game_type as any,
      name: gamePayload.name,
      isSideBet: gamePayload.is_side_bet,
      parentGameId: gamePayload.parent_game_id ?? null,
      participantIds: gamePayload.participant_ids,
      startHole: gamePayload.start_hole,
      endHole: gamePayload.end_hole,
      config: gamePayload.config as any,
    };

    const updated: StoredBetMatch = {
      ...match,
      games: [...match.games, newGame],
      notSynced: true,
      updatedAt: new Date().toISOString(),
    };
    await betsDb.matches.put(updated);
    return updated;
  },

  async completeMatch(matchId: number): Promise<StoredBetMatch | null> {
    const match = await this.getByLocalOrServerId(matchId);
    if (!match || !match.id) return null;
    const now = new Date().toISOString();
    const updated: StoredBetMatch = {
      ...match,
      status: 'completed',
      joinCode: null,
      endedAt: now,
      updatedAt: now,
    };
    await betsDb.matches.put(updated);

    if (isOnline() && match.serverId) {
      try {
        const serverUpdated = await betsApi.updateMatch(match.serverId, { status: 'completed' });
        return await this.upsertFromServer(serverUpdated);
      } catch (e) {
        console.warn('[BetsStore] completeMatch online failed:', e);
      }
    }
    return updated;
  },

  async extendMatch(matchId: number, attrs: Record<string, any>): Promise<StoredBetMatch | null> {
    const match = await this.getByLocalOrServerId(matchId);
    if (!match || !match.id) return null;

    if (isOnline() && match.serverId) {
      const serverResult = await betsApi.extendMatch(match.serverId, attrs);
      return await this.upsertFromServer(serverResult);
    }

    // Offline fallback for playoff / back_nine
    if (attrs.extension_type === 'playoff') {
      const extra = Number(attrs.extra_holes || 1);
      const nextCount = match.holesCount + extra;
      const nextMeta = [...match.holeMeta];
      for (let h = match.holesCount + 1; h <= nextCount; h++) {
        const tmpl = match.holeMeta[(h - 1) % Math.max(1, match.holeMeta.length)] || { par: 4, handicap: h };
        nextMeta.push({ holeNumber: h, par: tmpl.par, handicap: tmpl.handicap });
      }
      const updated: StoredBetMatch = {
        ...match,
        holesCount: nextCount,
        status: 'active',
        holeMeta: nextMeta,
        notSynced: true,
        updatedAt: new Date().toISOString(),
      };
      await betsDb.matches.put(updated);
      return updated;
    }

    return match;
  },

  async voidMatch(match: StoredBetMatch, reason?: string): Promise<StoredBetMatch | null> {
    if (!match.id) return null;
    if (match.status === 'completed') {
      throw new Error('Completed matches are permanently locked and cannot be voided.');
    }
    const now = new Date().toISOString();
    const cleanReason = reason?.trim() || null;

    if (isOnline() && match.serverId) {
      const serverUpdated = await betsApi.voidMatch(match.serverId, cleanReason ?? undefined);
      return await this.upsertFromServer(serverUpdated);
    }

    const updated: StoredBetMatch = {
      ...match,
      status: 'voided',
      archivedAt: now,
      voidReason: cleanReason,
      joinCode: null,
      games: match.games.map((g) => ({
        ...g,
        voidedAt: g.voidedAt || now,
        voidReason: g.voidReason || cleanReason,
      })),
      sideBets: match.sideBets.map((sb) => ({ ...sb, status: 'cancelled' })),
      updatedAt: now,
    };
    await betsDb.matches.put(updated);
    return updated;
  },

  async voidGame(
    matchId: number,
    gameId: number,
    reason?: string,
  ): Promise<StoredBetMatch | null> {
    const match = await this.getByLocalOrServerId(matchId);
    if (!match || !match.id) return null;
    if (match.status === 'completed' || match.status === 'voided') {
      throw new Error('Completed or voided matches cannot be modified.');
    }
    const now = new Date().toISOString();
    const cleanReason = reason?.trim() || null;

    if (isOnline() && match.serverId) {
      const serverUpdated = await betsApi.voidGame(
        match.serverId,
        gameId,
        cleanReason ?? undefined,
      );
      return await this.upsertFromServer(serverUpdated);
    }

    const updated: StoredBetMatch = {
      ...match,
      games: match.games.map((g) =>
        g.id === gameId ? { ...g, voidedAt: now, voidReason: cleanReason } : g,
      ),
      updatedAt: now,
    };
    await betsDb.matches.put(updated);
    return updated;
  },

  async deleteLocalOrServer(match: StoredBetMatch): Promise<void> {
    if (match.id) await betsDb.matches.delete(match.id);
    if (isOnline() && match.serverId) {
      try {
        await betsApi.deleteMatch(match.serverId);
      } catch {
        // ignore if already gone
      }
    }
  },

  async updateHoleMeta(
    matchId: number,
    holeNumber: number,
    patch: { par?: number; handicap?: number },
  ): Promise<StoredBetMatch | null> {
    const match = await this.getByLocalOrServerId(matchId);
    if (!match || !match.id) return null;

    const existingList =
      match.holeMeta && match.holeMeta.length > 0
        ? [...match.holeMeta]
        : Array.from({ length: match.holesCount }, (_, i) => ({
            holeNumber: i + 1,
            par: 4,
            handicap: (i % 18) + 1,
          }));

    const idx = existingList.findIndex((h) => h.holeNumber === holeNumber);
    if (idx >= 0) {
      existingList[idx] = {
        ...existingList[idx],
        par: patch.par !== undefined ? patch.par : existingList[idx].par,
        handicap: patch.handicap !== undefined ? patch.handicap : existingList[idx].handicap,
      };
    } else {
      existingList.push({
        holeNumber,
        par: patch.par ?? 4,
        handicap: patch.handicap ?? (((holeNumber - 1) % 18) + 1),
      });
      existingList.sort((a, b) => a.holeNumber - b.holeNumber);
    }

    const updated: StoredBetMatch = {
      ...match,
      holeMeta: existingList,
      notSynced: true,
      updatedAt: new Date().toISOString(),
    };
    await betsDb.matches.put(updated);

    if (isOnline() && updated.serverId) {
      try {
        const refreshed = await betsApi.updateMatch(updated.serverId, {
          hole_meta: existingList,
        });
        return await this.upsertFromServer(refreshed);
      } catch (e) {
        console.warn('[BetsStore] updateHoleMeta push deferred (offline/error):', e);
      }
    }
    return updated;
  },

  async syncPendingMatches(): Promise<void> {
    if (!isOnline()) return;
    const all = await betsDb.matches.toArray();
    for (const m of all) {
      if (!m.notSynced) continue;
      try {
        if (m.serverId) {
          if (m.holeMeta && m.holeMeta.length > 0) {
            await betsApi.updateMatch(m.serverId, { hole_meta: m.holeMeta });
          }
          if (m.events && m.events.length > 0) {
            await betsApi.recordEvents(m.serverId, m.events);
          }
          await betsDb.matches.update(m.id!, { notSynced: false });
        }
      } catch (e) {
        console.warn(`[BetsStore] syncPending failed for match ${m.id}`, e);
      }
    }
  },

  /**
   * Optional Stats Round Link: Pulls already-recorded holes from a user's active Stats round
   * directly into the Money Match for that player (gross score, putts, bunkers, penalties, AND par).
   */
  async pullStatsRoundIntoMatch(
    matchId: number,
    playerId: number,
    localStatsRoundId: number,
  ): Promise<StoredBetMatch | null> {
    const holes = await db.holes.where('roundId').equals(localStatsRoundId).toArray();
    if (!holes || holes.length === 0) return await this.getByLocalOrServerId(matchId);

    // Sync any per-hole pars from the Stats round into the Money Match's holeMeta
    for (const h of holes) {
      if (h.par && h.par >= 3 && h.par <= 6) {
        await this.updateHoleMeta(matchId, h.holeNumber, { par: h.par });
      }
    }

    const events: BetEvent[] = holes.map((h) => ({
      clientEventId: `stats-sync-${localStatsRoundId}-p${playerId}-h${h.holeNumber}-${h.score}-${h.putts}`,
      holeNumber: h.holeNumber,
      eventType: 'hole_score',
      actorPlayerId: playerId,
      payload: {
        scores: {
          [playerId]: {
            gross: h.score,
            putts: h.putts,
            greensideBunker: Boolean(h.greensideBunker),
            penaltyDrops: h.penaltyDrops ?? 0,
          },
        },
      },
    }));

    return await this.appendEvents(matchId, events);
  },
};
