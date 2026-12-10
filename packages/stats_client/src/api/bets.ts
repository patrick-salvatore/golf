import api from './client';
import type {
  BetEvent,
  BetGame,
  BetMatch,
  BetPlayer,
  BetSideBet,
  HoleMeta,
  MatchSettings,
} from '~/bets/engine/types';
import type { BetSeriesRecord } from '~/bets/bets_db';

// ── Mappers (snake_case server <-> camelCase engine) ────────────────────────

function mapPlayerFromServer(p: any): BetPlayer {
  return {
    id: p.id,
    userId: p.user_id ?? null,
    username: p.username ?? null,
    guestName: p.guest_name ?? null,
    displayName: p.display_name,
    handicap: Number(p.handicap ?? 0),
    teamId: p.team_id ?? null,
    seatOrder: p.seat_order ?? 0,
    linkedRoundId: p.linked_round_id ?? null,
  };
}

function mapGameFromServer(g: any): BetGame {
  return {
    id: g.id,
    gameType: g.game_type,
    name: g.name,
    isSideBet: Boolean(g.is_side_bet),
    parentGameId: g.parent_game_id ?? null,
    participantIds: Array.isArray(g.participant_ids) ? g.participant_ids : [],
    startHole: g.start_hole ?? 1,
    endHole: g.end_hole ?? 18,
    config: g.config || { stake: 1 },
    voidedAt: g.voided_at ?? null,
    voidReason: g.void_reason ?? null,
  };
}

export function mapSideBetFromServer(sb: any): BetSideBet {
  return {
    id: sb.id,
    parentGameId: sb.parent_game_id ?? null,
    holeNumber: sb.hole_number ?? null,
    startHole: sb.start_hole ?? null,
    endHole: sb.end_hole ?? null,
    kind: sb.kind || 'prop',
    title: sb.title,
    proposerPlayerId: sb.proposer_player_id,
    takers: Array.isArray(sb.takers) ? sb.takers : [],
    stake: Number(sb.stake ?? 1),
    oddsNum: Number(sb.odds_num ?? 1),
    oddsDen: Number(sb.odds_den ?? 1),
    multiplier: Number(sb.multiplier ?? 1),
    autoResolveRule: sb.auto_resolve_rule ?? null,
    status: sb.status || 'active',
    winnerPlayerIds: Array.isArray(sb.winner_player_ids) ? sb.winner_player_ids : [],
    notes: sb.notes ?? null,
    insertedAt: sb.inserted_at,
  };
}

export function mapEventFromServer(e: any): BetEvent {
  return {
    id: e.id,
    clientEventId: e.client_event_id,
    holeNumber: e.hole_number ?? null,
    eventType: e.event_type,
    actorPlayerId: e.actor_player_id ?? null,
    payload: e.payload || {},
    insertedAt: e.inserted_at,
  };
}

export function mapMatchFromServer(m: any): BetMatch {
  return {
    serverId: m.id,
    joinCode: m.join_code,
    name: m.name,
    courseId: m.course_id ?? null,
    courseName: m.course_name ?? null,
    holesCount: m.holes_count ?? 18,
    status: m.status || 'active',
    stakeUnit: m.stake_unit || 'dollars',
    stakeSymbol: m.stake_symbol || '$',
    seriesId: m.series_id ?? null,
    seriesName: m.series_name ?? null,
    parentMatchId: m.parent_match_id ?? null,
    extensionType: m.extension_type ?? null,
    createdByUserId: m.created_by_user_id ?? null,
    createdByUsername: m.created_by_username ?? null,
    createdByDisplayName: m.created_by_display_name ?? null,
    holeMeta: Array.isArray(m.hole_meta) ? m.hole_meta : [],
    settings: m.settings || {},
    startedAt: m.started_at ?? null,
    endedAt: m.ended_at ?? null,
    archivedAt: m.archived_at ?? null,
    voidReason: m.void_reason ?? null,
    insertedAt: m.inserted_at ?? null,
    players: Array.isArray(m.players) ? m.players.map(mapPlayerFromServer) : [],
    games: Array.isArray(m.games) ? m.games.map(mapGameFromServer) : [],
    sideBets: Array.isArray(m.side_bets) ? m.side_bets.map(mapSideBetFromServer) : [],
    events: Array.isArray(m.events) ? m.events.map(mapEventFromServer) : [],
    notSynced: false,
  };
}

// ── REST Endpoints ──────────────────────────────────────────────────────────

export async function listMatches(archived: 'exclude' | 'only' | 'all' = 'exclude'): Promise<BetMatch[]> {
  const res = await api.get('/bets/matches', {
    params: archived === 'exclude' ? undefined : { archived },
  });
  return (res.data.data || []).map(mapMatchFromServer);
}

export async function getMatch(serverId: number): Promise<BetMatch> {
  const res = await api.get(`/bets/matches/${serverId}`);
  return mapMatchFromServer(res.data.data);
}

export async function getMatchByCode(code: string): Promise<BetMatch> {
  const res = await api.get(`/bets/matches/code/${encodeURIComponent(code.trim().toUpperCase())}`);
  return mapMatchFromServer(res.data.data);
}

export interface CreateMatchPayload {
  name: string;
  course_id?: number | null;
  course_name?: string | null;
  holes_count: number;
  stake_unit: string;
  stake_symbol: string;
  series_id?: number | null;
  hole_meta: HoleMeta[];
  settings: MatchSettings;
  players: Array<{
    temp_id: string;
    user_id?: number | null;
    guest_name?: string | null;
    display_name: string;
    handicap: number;
    team_id?: string | null;
    seat_order: number;
    linked_round_id?: number | null;
  }>;
  games: Array<{
    game_type: string;
    name: string;
    is_side_bet?: boolean;
    participant_ids?: string[];
    start_hole?: number;
    end_hole?: number;
    config: Record<string, any>;
  }>;
}

export async function createMatch(payload: CreateMatchPayload): Promise<BetMatch> {
  const res = await api.post('/bets/matches', payload);
  return mapMatchFromServer(res.data.data);
}

export async function updateMatch(
  serverId: number,
  attrs: Record<string, any>,
): Promise<BetMatch> {
  const res = await api.put(`/bets/matches/${serverId}`, attrs);
  return mapMatchFromServer(res.data.data);
}

export async function deleteMatch(serverId: number): Promise<void> {
  await api.delete(`/bets/matches/${serverId}`);
}

export async function voidMatch(serverId: number, reason?: string): Promise<BetMatch> {
  const res = await api.post(`/bets/matches/${serverId}/void`, { reason: reason || null });
  return mapMatchFromServer(res.data.data);
}

export async function voidGame(
  serverId: number,
  gameId: number,
  reason?: string,
): Promise<BetMatch> {
  const res = await api.post(`/bets/matches/${serverId}/games/${gameId}/void`, {
    reason: reason || null,
  });
  return mapMatchFromServer(res.data.data);
}

export async function joinMatch(
  joinCode: string,
  opts?: { claim_player_id?: number; handicap?: number; team_id?: string | null },
): Promise<BetMatch> {
  const res = await api.post('/bets/matches/join', {
    join_code: joinCode.trim().toUpperCase(),
    ...opts,
  });
  return mapMatchFromServer(res.data.data);
}

export async function linkMatchRound(serverId: number, roundId: number | null): Promise<BetMatch> {
  const res = await api.put(`/bets/matches/${serverId}/link_round`, { round_id: roundId });
  return mapMatchFromServer(res.data.data);
}

export async function addMatchGame(
  serverId: number,
  game: {
    game_type: string;
    name: string;
    is_side_bet: boolean;
    parent_game_id?: number | null;
    participant_ids: number[];
    start_hole: number;
    end_hole: number;
    config: Record<string, any>;
  },
): Promise<BetMatch> {
  const res = await api.post(`/bets/matches/${serverId}/games`, game);
  return mapMatchFromServer(res.data.data);
}

export async function recordEvents(
  serverId: number,
  events: BetEvent[],
): Promise<BetEvent[]> {
  const res = await api.post(`/bets/matches/${serverId}/events`, {
    events: events.map((e) => ({
      client_event_id: e.clientEventId,
      hole_number: e.holeNumber,
      event_type: e.eventType,
      actor_player_id: e.actorPlayerId,
      payload: e.payload,
    })),
  });
  return (res.data.data || []).map(mapEventFromServer);
}

export async function createSideBet(
  serverId: number,
  attrs: Record<string, any>,
): Promise<BetSideBet> {
  const res = await api.post(`/bets/matches/${serverId}/side_bets`, attrs);
  return mapSideBetFromServer(res.data.data);
}

export async function updateSideBet(
  serverId: number,
  sideBetId: number,
  attrs: Record<string, any>,
): Promise<BetSideBet> {
  const res = await api.put(`/bets/matches/${serverId}/side_bets/${sideBetId}`, attrs);
  return mapSideBetFromServer(res.data.data);
}

export async function extendMatch(
  serverId: number,
  attrs: Record<string, any>,
): Promise<BetMatch> {
  const res = await api.post(`/bets/matches/${serverId}/extend`, attrs);
  return mapMatchFromServer(res.data.data);
}

export async function listSeries(): Promise<BetSeriesRecord[]> {
  const res = await api.get('/bets/series');
  return (res.data.data || []).map((s: any) => ({
    id: s.id,
    name: s.name,
    description: s.description,
    status: s.status || 'active',
    carryoverEnabled: Boolean(s.carryover_enabled),
    stakeUnit: s.stake_unit || 'dollars',
    stakeSymbol: s.stake_symbol || '$',
    insertedAt: s.inserted_at,
    matches: Array.isArray(s.matches) ? s.matches.map(mapMatchFromServer) : [],
  }));
}

export async function createSeries(attrs: {
  name: string;
  description?: string;
  stake_unit?: string;
  stake_symbol?: string;
  carryover_enabled?: boolean;
}): Promise<BetSeriesRecord> {
  const res = await api.post('/bets/series', attrs);
  const s = res.data.data;
  return {
    id: s.id,
    name: s.name,
    description: s.description,
    status: s.status || 'active',
    carryoverEnabled: Boolean(s.carryover_enabled),
    stakeUnit: s.stake_unit || 'dollars',
    stakeSymbol: s.stake_symbol || '$',
    insertedAt: s.inserted_at,
    matches: [],
  };
}
