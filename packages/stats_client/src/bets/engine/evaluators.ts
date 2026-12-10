import {
  computeEffectiveHandicaps,
  defaultHoleMeta,
  netScoreForHole,
} from './handicap';
import { JUNK_DEFINITIONS } from './catalog';
import type {
  BetEvent,
  BetGame,
  BetMatch,
  BetPlayer,
  BetSideBet,
  GameEvaluation,
  HoleMeta,
  HoleScoreEntry,
  JunkType,
  SegmentStatus,
  SideBetEvaluation,
} from './types';

export interface ParsedMatchEvents {
  holeScores: Record<number, Record<number, HoleScoreEntry>>;
  presses: Array<{
    gameId: number;
    segmentKey: string; // 'front' | 'back' | 'overall' | 'main' | 'seg1' | 'seg2' | 'seg3'
    startHole: number;
    actorPlayerId?: number | null;
    isAirPress?: boolean;
    stake?: number;
  }>;
  doubles: Array<{
    gameId: number;
    startHole: number;
    segmentKey?: string;
    factor: number; // default 2
  }>;
  hammers: Record<
    string,
    {
      gameId: number;
      holeNumber: number;
      multiplier: number;
      foldedBySide?: string | null; // playerId string or teamId
      thrownByPlayerId: number;
      pending?: boolean;
      proposedMultiplier?: number;
      clientEventId?: string;
    }
  >;
  wolfPicks: Record<
    string,
    {
      gameId: number;
      holeNumber: number;
      wolfPlayerId: number;
      mode: 'partner' | 'lone' | 'blind' | 'pig';
      partnerPlayerId?: number | null;
    }
  >;
  bankerBets: Record<
    string,
    {
      gameId: number;
      holeNumber: number;
      bankerPlayerId: number;
      wagers: Record<number, number>; // playerId -> wager amount
      bankerPressed?: boolean;
    }
  >;
  junkAwards: Array<{
    holeNumber: number;
    playerId: number;
    junkType: JunkType;
    removed?: boolean;
  }>;
  bbbAwards: Record<
    number,
    { bingo?: number | null; bango?: number | null; bongo?: number | null }
  >;
  scotchProx: Record<number, number | null>; // holeNumber -> playerId
}

export function parseMatchEvents(events: BetEvent[]): ParsedMatchEvents {
  const parsed: ParsedMatchEvents = {
    holeScores: {},
    presses: [],
    doubles: [],
    hammers: {},
    wolfPicks: {},
    bankerBets: {},
    junkAwards: [],
    bbbAwards: {},
    scotchProx: {},
  };

  for (const ev of events) {
    const p = ev.payload || {};
    switch (ev.eventType) {
      case 'hole_score': {
        const hole = ev.holeNumber ?? p.holeNumber;
        if (!hole) break;
        if (!parsed.holeScores[hole]) parsed.holeScores[hole] = {};
        const scoresObj = p.scores || {};
        for (const [pidStr, entry] of Object.entries(scoresObj)) {
          const pid = Number(pidStr);
          const e = entry as Partial<HoleScoreEntry> | null;
          if (!e || e.gross === undefined || e.gross === null || Number.isNaN(Number(e.gross))) {
            delete parsed.holeScores[hole][pid];
          } else {
            parsed.holeScores[hole][pid] = {
              gross: Number(e.gross),
              putts: e.putts !== undefined && e.putts !== null ? Number(e.putts) : undefined,
              greensideBunker: Boolean(e.greensideBunker),
              penaltyDrops: e.penaltyDrops !== undefined ? Number(e.penaltyDrops) : undefined,
            };
          }
        }
        break;
      }

      case 'press': {
        parsed.presses.push({
          gameId: Number(p.gameId),
          segmentKey: String(p.segmentKey || 'main'),
          startHole: Number(p.startHole || ev.holeNumber || 1),
          actorPlayerId: ev.actorPlayerId,
          isAirPress: Boolean(p.isAirPress),
          stake: p.stake !== undefined ? Number(p.stake) : undefined,
        });
        break;
      }

      case 'double': {
        parsed.doubles.push({
          gameId: Number(p.gameId),
          startHole: Number(p.startHole || ev.holeNumber || 1),
          segmentKey: p.segmentKey,
          factor: Number(p.factor || 2),
        });
        break;
      }

      case 'hammer_throw': {
        const gameId = Number(p.gameId);
        const holeNumber = Number(p.holeNumber || ev.holeNumber || 1);
        const key = `${gameId}:${holeNumber}`;
        const existing = parsed.hammers[key];
        const currentMult = existing ? existing.multiplier : 1;
        const proposed = Number(p.proposedMultiplier || currentMult * 2);
        parsed.hammers[key] = {
          gameId,
          holeNumber,
          multiplier: currentMult,
          thrownByPlayerId: Number(ev.actorPlayerId || p.thrownByPlayerId),
          pending: true,
          proposedMultiplier: proposed,
          clientEventId: ev.clientEventId,
        };
        break;
      }

      case 'hammer_response': {
        const gameId = Number(p.gameId);
        const holeNumber = Number(p.holeNumber || ev.holeNumber || 1);
        const key = `${gameId}:${holeNumber}`;
        const existing = parsed.hammers[key] || {
          gameId,
          holeNumber,
          multiplier: 1,
          thrownByPlayerId: 0,
        };
        if (p.accepted) {
          existing.multiplier = existing.proposedMultiplier || existing.multiplier * 2;
          existing.pending = false;
          existing.proposedMultiplier = undefined;
        } else {
          // Folded — hole is conceded at existing.multiplier
          existing.pending = false;
          existing.foldedBySide = String(p.foldedBySide || ev.actorPlayerId || '');
        }
        parsed.hammers[key] = existing;
        break;
      }

      case 'wolf_pick': {
        const gameId = Number(p.gameId);
        const holeNumber = Number(p.holeNumber || ev.holeNumber || 1);
        parsed.wolfPicks[`${gameId}:${holeNumber}`] = {
          gameId,
          holeNumber,
          wolfPlayerId: Number(p.wolfPlayerId),
          mode: p.mode || 'partner',
          partnerPlayerId: p.partnerPlayerId ? Number(p.partnerPlayerId) : null,
        };
        break;
      }

      case 'banker_bet': {
        const gameId = Number(p.gameId);
        const holeNumber = Number(p.holeNumber || ev.holeNumber || 1);
        parsed.bankerBets[`${gameId}:${holeNumber}`] = {
          gameId,
          holeNumber,
          bankerPlayerId: Number(p.bankerPlayerId),
          wagers: p.wagers || {},
          bankerPressed: Boolean(p.bankerPressed),
        };
        break;
      }

      case 'junk_award': {
        const holeNumber = Number(p.holeNumber || ev.holeNumber || 1);
        parsed.junkAwards.push({
          holeNumber,
          playerId: Number(p.playerId),
          junkType: p.junkType as JunkType,
          removed: Boolean(p.removed),
        });
        break;
      }

      case 'bbb_award': {
        const holeNumber = Number(p.holeNumber || ev.holeNumber || 1);
        if (!parsed.bbbAwards[holeNumber]) parsed.bbbAwards[holeNumber] = {};
        if (p.bingo !== undefined) parsed.bbbAwards[holeNumber].bingo = p.bingo ? Number(p.bingo) : null;
        if (p.bango !== undefined) parsed.bbbAwards[holeNumber].bango = p.bango ? Number(p.bango) : null;
        if (p.bongo !== undefined) parsed.bbbAwards[holeNumber].bongo = p.bongo ? Number(p.bongo) : null;
        break;
      }

      case 'scotch_award': {
        const holeNumber = Number(p.holeNumber || ev.holeNumber || 1);
        parsed.scotchProx[holeNumber] = p.proxPlayerId ? Number(p.proxPlayerId) : null;
        break;
      }
    }
  }

  return parsed;
}

// ── Shared Helpers ──────────────────────────────────────────────────────────

function initNet(players: BetPlayer[]): Record<number, number> {
  const net: Record<number, number> = {};
  for (const p of players) net[p.id] = 0;
  return net;
}

function addHoleSwing(
  swings: Record<number, Record<number, number>>,
  hole: number,
  playerId: number,
  delta: number,
) {
  if (!delta) return;
  if (!swings[hole]) swings[hole] = {};
  swings[hole][playerId] = round2((swings[hole][playerId] || 0) + delta);
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function getDoubleMultiplier(
  parsed: ParsedMatchEvents,
  gameId: number,
  holeNumber: number,
  maxCap: number = 8,
  segmentKey?: string,
): number {
  let mult = 1;
  for (const d of parsed.doubles) {
    if (d.gameId !== gameId) continue;
    if (segmentKey && d.segmentKey && d.segmentKey !== segmentKey) continue;
    if (holeNumber >= d.startHole) {
      mult *= d.factor;
    }
  }
  const hammer = parsed.hammers[`${gameId}:${holeNumber}`];
  if (hammer && hammer.multiplier > 1) {
    mult *= hammer.multiplier;
  }
  return Math.min(mult, maxCap);
}

function getEffectiveHoleScore(
  parsed: ParsedMatchEvents,
  holeNumber: number,
  playerId: number,
  effHcp: Record<number, number>,
  holeMeta: HoleMeta[],
): number | null {
  const entry = parsed.holeScores[holeNumber]?.[playerId];
  if (!entry || entry.gross === undefined || entry.gross === null) return null;
  return netScoreForHole(entry.gross, effHcp[playerId] || 0, holeNumber, holeMeta);
}

function getPar(holeNumber: number, holeMeta: HoleMeta[]): number {
  return holeMeta.find((h) => h.holeNumber === holeNumber)?.par ?? 4;
}

function settlePairwise(
  pointsByPlayer: Record<number, number>,
  players: BetPlayer[],
  unitValue: number,
): Record<number, number> {
  const net = initNet(players);
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const p1 = players[i];
      const p2 = players[j];
      const diff = ((pointsByPlayer[p1.id] || 0) - (pointsByPlayer[p2.id] || 0)) * unitValue;
      net[p1.id] = round2(net[p1.id] + diff);
      net[p2.id] = round2(net[p2.id] - diff);
    }
  }
  return net;
}

interface SideGroup {
  key: string;
  label: string;
  playerIds: number[];
}

function resolveTwoSides(players: BetPlayer[], teamMode?: boolean): [SideGroup, SideGroup] | null {
  if (players.length < 2) return null;
  const teamA = players.filter((p) => p.teamId === 'A');
  const teamB = players.filter((p) => p.teamId === 'B');
  if (teamMode || (teamA.length > 0 && teamB.length > 0 && players.length > 2)) {
    const sideA = teamA.length > 0 ? teamA : players.slice(0, Math.ceil(players.length / 2));
    const sideB = teamB.length > 0 ? teamB : players.slice(Math.ceil(players.length / 2));
    if (sideA.length === 0 || sideB.length === 0) return null;
    return [
      { key: 'A', label: sideA.map((p) => p.displayName).join(' & '), playerIds: sideA.map((p) => p.id) },
      { key: 'B', label: sideB.map((p) => p.displayName).join(' & '), playerIds: sideB.map((p) => p.id) },
    ];
  }
  return [
    { key: String(players[0].id), label: players[0].displayName, playerIds: [players[0].id] },
    { key: String(players[1].id), label: players[1].displayName, playerIds: [players[1].id] },
  ];
}

function sideHoleWinner(
  sideA: SideGroup,
  sideB: SideGroup,
  holeNumber: number,
  parsed: ParsedMatchEvents,
  effHcp: Record<number, number>,
  holeMeta: HoleMeta[],
  gameId: number,
): 'A' | 'B' | 'tie' | null {
  // Check hammer fold first!
  const hammer = parsed.hammers[`${gameId}:${holeNumber}`];
  if (hammer?.foldedBySide) {
    if (hammer.foldedBySide === sideA.key || sideA.playerIds.map(String).includes(hammer.foldedBySide)) {
      return 'B';
    }
    if (hammer.foldedBySide === sideB.key || sideB.playerIds.map(String).includes(hammer.foldedBySide)) {
      return 'A';
    }
  }

  const aScores = sideA.playerIds
    .map((id) => getEffectiveHoleScore(parsed, holeNumber, id, effHcp, holeMeta))
    .filter((v): v is number => v !== null);
  const bScores = sideB.playerIds
    .map((id) => getEffectiveHoleScore(parsed, holeNumber, id, effHcp, holeMeta))
    .filter((v): v is number => v !== null);

  if (aScores.length === 0 || bScores.length === 0) return null;
  const bestA = Math.min(...aScores);
  const bestB = Math.min(...bScores);
  if (bestA < bestB) return 'A';
  if (bestB < bestA) return 'B';
  return 'tie';
}

/**
 * Evaluates a match-play segment (e.g., Front 9, Back 9, Overall, Sixes pod, or a Press),
 * including optional auto-press spawning and manual presses!
 */
function evaluateMatchSegmentWithPresses(params: {
  label: string;
  segmentKey: string;
  startHole: number;
  endHole: number;
  stake: number;
  sideA: SideGroup;
  sideB: SideGroup;
  game: BetGame;
  parsed: ParsedMatchEvents;
  effHcp: Record<number, number>;
  holeMeta: HoleMeta[];
  maxDoubleCap: number;
  enableAutoPress: boolean;
  isPress?: boolean;
  isAutoPress?: boolean;
  depth?: number;
}): { segments: SegmentStatus[]; netByPlayer: Record<number, number> } {
  const {
    label,
    segmentKey,
    startHole,
    endHole,
    stake,
    sideA,
    sideB,
    game,
    parsed,
    effHcp,
    holeMeta,
    maxDoubleCap,
    enableAutoPress,
    isPress = false,
    isAutoPress = false,
    depth = 0,
  } = params;

  const totalHoles = endHole - startHole + 1;
  const isPerHole = game.config.matchPayoutMode === 'per_hole';
  let scoreA = 0; // positive = sideA up, negative = sideB up
  let weightedHoleDiffA = 0; // used in per_hole mode (respects per-hole doubles & hammers!)
  let holesPlayed = 0;
  let isClosedOut = false;
  let closeOutHole: number | undefined;
  let closeOutMargin = 0;

  const autoPressAt = game.config.autoPressAt ?? 0;
  const maxPresses = game.config.maxPresses ?? 3;
  const allowLastHolePress = game.config.allowLastHolePress ?? true;
  const spawnedAutoPressHoles: number[] = [];

  let segmentMultiplier = 1;
  for (const d of parsed.doubles) {
    if (d.gameId !== game.id) continue;
    if (d.segmentKey && d.segmentKey !== segmentKey) continue;
    if (d.startHole >= startHole && d.startHole <= endHole) {
      segmentMultiplier = Math.min(segmentMultiplier * d.factor, maxDoubleCap);
    }
  }

  for (let h = startHole; h <= endHole; h++) {
    const winner = sideHoleWinner(sideA, sideB, h, parsed, effHcp, holeMeta, game.id);
    if (winner === null) continue;
    holesPlayed++;
    const holeMult = getDoubleMultiplier(parsed, game.id, h, maxDoubleCap, segmentKey);
    if (winner === 'A') {
      scoreA++;
      weightedHoleDiffA += holeMult;
    } else if (winner === 'B') {
      scoreA--;
      weightedHoleDiffA -= holeMult;
    }

    const remaining = endHole - h;
    if (!isPerHole && !isClosedOut && Math.abs(scoreA) > remaining) {
      isClosedOut = true;
      closeOutHole = h;
      closeOutMargin = Math.abs(scoreA);
    }

    // Auto-press check when trailing side hits autoPressAt (e.g. 2 down)
    if (
      enableAutoPress &&
      autoPressAt > 0 &&
      depth < maxPresses &&
      Math.abs(scoreA) === autoPressAt &&
      spawnedAutoPressHoles.length === 0
    ) {
      const nextHole = h + 1;
      const canStartNext = allowLastHolePress ? nextHole <= endHole : nextHole < endHole;
      if (canStartNext) {
        spawnedAutoPressHoles.push(nextHole);
      }
    }
  }

  const holesRemaining = Math.max(0, totalHoles - holesPlayed);
  const margin = isClosedOut ? closeOutMargin : Math.abs(scoreA);
  const isDormie = !isPerHole && !isClosedOut && holesRemaining > 0 && margin === holesRemaining && margin > 0;

  let leadingSide: string | null = null;
  let trailingSide: string | null = null;
  let statusText = 'AS';

  if (holesPlayed === 0) {
    statusText = 'Not Started';
  } else if (scoreA === 0) {
    statusText = holesRemaining === 0 ? 'Halved (Push)' : `AS thru ${holesPlayed}`;
  } else {
    const leader = scoreA > 0 ? sideA : sideB;
    const trailer = scoreA > 0 ? sideB : sideA;
    leadingSide = leader.key;
    trailingSide = trailer.key;

    if (isClosedOut && closeOutHole !== undefined) {
      const remAtClose = endHole - closeOutHole;
      statusText =
        remAtClose > 0
          ? `${leader.label} wins ${closeOutMargin}&${remAtClose}`
          : `${leader.label} wins ${closeOutMargin} UP`;
    } else if (holesRemaining === 0) {
      statusText = `${leader.label} wins ${margin} UP`;
    } else {
      statusText = `${leader.label} ${margin} UP${isDormie ? ' (Dormie)' : ''}`;
    }
  }

  const effectiveStake = isPerHole
    ? round2(Math.abs(weightedHoleDiffA) * stake)
    : round2(stake * segmentMultiplier);
  const netByPlayer: Record<number, number> = {};
  for (const id of [...sideA.playerIds, ...sideB.playerIds]) netByPlayer[id] = 0;

  // Award payout: in per_hole mode, pay weighted hole spread * stake; in flat mode, pay flat total stake
  const winningDirection = isPerHole ? weightedHoleDiffA : scoreA;
  if (winningDirection !== 0 && holesPlayed > 0 && effectiveStake > 0) {
    const winners = winningDirection > 0 ? sideA.playerIds : sideB.playerIds;
    const losers = winningDirection > 0 ? sideB.playerIds : sideA.playerIds;
    const totalPot = round2(effectiveStake * losers.length);
    const perWinner = round2(totalPot / winners.length);
    for (const w of winners) netByPlayer[w] = round2((netByPlayer[w] || 0) + perWinner);
    for (const l of losers) netByPlayer[l] = round2((netByPlayer[l] || 0) - effectiveStake);
  }

  const nextUnscoredHole = startHole + holesPlayed;
  const canPress =
    !isClosedOut &&
    holesRemaining > (allowLastHolePress ? 0 : 1) &&
    margin >= 1 &&
    depth < maxPresses &&
    nextUnscoredHole <= endHole;

  const thisSegment: SegmentStatus = {
    label,
    startHole,
    endHole,
    statusText,
    leadingSide,
    trailingSide,
    margin,
    holesPlayed,
    holesRemaining,
    isClosedOut,
    closeOutHole,
    isDormie,
    isPress,
    isAutoPress,
    stake: effectiveStake,
    multiplier: segmentMultiplier,
    canPress,
  };

  const segments: SegmentStatus[] = [thisSegment];

  // Evaluate nested auto-presses
  for (const apStart of spawnedAutoPressHoles) {
    const child = evaluateMatchSegmentWithPresses({
      label: `Auto-Press (${apStart}–${endHole})`,
      segmentKey,
      startHole: apStart,
      endHole,
      stake,
      sideA,
      sideB,
      game,
      parsed,
      effHcp,
      holeMeta,
      maxDoubleCap,
      enableAutoPress: true,
      isPress: true,
      isAutoPress: true,
      depth: depth + 1,
    });
    segments.push(...child.segments);
    for (const [pid, amt] of Object.entries(child.netByPlayer)) {
      netByPlayer[Number(pid)] = round2((netByPlayer[Number(pid)] || 0) + amt);
    }
  }

  // Evaluate manual presses attached to this root segment (depth === 0)
  if (depth === 0) {
    const manualPresses = parsed.presses.filter(
      (pr) => pr.gameId === game.id && pr.segmentKey === segmentKey,
    );
    manualPresses.forEach((pr, idx) => {
      const pEnd = pr.isAirPress ? pr.startHole : endHole;
      const pLabel = pr.isAirPress
        ? `Air Press #${idx + 1} (Hole ${pr.startHole})`
        : `Press #${idx + 1} (${pr.startHole}–${pEnd})`;
      const child = evaluateMatchSegmentWithPresses({
        label: pLabel,
        segmentKey: `${segmentKey}:manual:${idx}`,
        startHole: pr.startHole,
        endHole: pEnd,
        stake: pr.stake ?? stake,
        sideA,
        sideB,
        game,
        parsed,
        effHcp,
        holeMeta,
        maxDoubleCap,
        enableAutoPress: false,
        isPress: true,
        isAutoPress: false,
        depth: depth + 1,
      });
      segments.push(...child.segments);
      for (const [pid, amt] of Object.entries(child.netByPlayer)) {
        netByPlayer[Number(pid)] = round2((netByPlayer[Number(pid)] || 0) + amt);
      }
    });
  }

  return { segments, netByPlayer };
}

// ── Individual Game Evaluators ──────────────────────────────────────────────

export function evaluateGame(
  game: BetGame,
  match: BetMatch,
  parsed: ParsedMatchEvents,
): GameEvaluation {
  if (match.status === 'voided' || game.voidedAt) {
    const net = initNet(match.players);
    const reason = game.voidReason || match.voidReason;
    return {
      gameId: game.id,
      gameType: game.gameType,
      name: game.name,
      isSideBet: game.isSideBet,
      parentGameId: game.parentGameId,
      statusBadge: '🚫 Voided ($0)',
      details: [reason ? `Voided: ${reason}` : 'Slate cleared — $0 for everyone'],
      segments: [],
      netByPlayer: net,
      holeSwings: {},
      extra: { voided: true, voidReason: reason },
    };
  }

  const holeMeta = match.holeMeta.length > 0 ? match.holeMeta : defaultHoleMeta(match.holesCount);
  const participants =
    game.participantIds.length > 0
      ? match.players.filter((p) => game.participantIds.includes(p.id))
      : match.players;
  const scoringMode = game.config.scoringMode ?? 'net';
  const effHcp = computeEffectiveHandicaps(participants, scoringMode, match.settings);
  const maxCap = match.settings.maxDoubleMultiplier ?? 8;
  const startHole = Math.max(1, game.startHole || 1);
  const endHole = Math.min(match.holesCount, game.endHole || match.holesCount);
  const stake = Number(game.config.stake ?? 1);
  const holeSwings: Record<number, Record<number, number>> = {};

  switch (game.gameType) {
    case 'nassau': {
      const sides = resolveTwoSides(participants, game.config.teamMode);
      const net = initNet(match.players);
      if (!sides) {
        return emptyEval(game, net, 'Need 2 sides');
      }
      const [sideA, sideB] = sides;
      const frontStake = game.config.frontStake ?? stake;
      const backStake = game.config.backStake ?? stake;
      const overallStake = game.config.overallStake ?? stake;

      const allSegments: SegmentStatus[] = [];
      const addResult = (res: { segments: SegmentStatus[]; netByPlayer: Record<number, number> }) => {
        allSegments.push(...res.segments);
        for (const [pid, amt] of Object.entries(res.netByPlayer)) {
          net[Number(pid)] = round2((net[Number(pid)] || 0) + amt);
        }
      };

      const frontEnd = Math.min(9, endHole);
      if (startHole <= frontEnd) {
        addResult(
          evaluateMatchSegmentWithPresses({
            label: 'Front 9',
            segmentKey: 'front',
            startHole,
            endHole: frontEnd,
            stake: frontStake,
            sideA,
            sideB,
            game,
            parsed,
            effHcp,
            holeMeta,
            maxDoubleCap: maxCap,
            enableAutoPress: true,
          }),
        );
      }
      if (endHole >= 10) {
        addResult(
          evaluateMatchSegmentWithPresses({
            label: 'Back 9',
            segmentKey: 'back',
            startHole: Math.max(10, startHole),
            endHole: Math.min(18, endHole),
            stake: backStake,
            sideA,
            sideB,
            game,
            parsed,
            effHcp,
            holeMeta,
            maxDoubleCap: maxCap,
            enableAutoPress: true,
          }),
        );
      }
      if (endHole >= 10 && startHole <= 9) {
        addResult(
          evaluateMatchSegmentWithPresses({
            label: 'Overall 18',
            segmentKey: 'overall',
            startHole,
            endHole: Math.min(18, endHole),
            stake: overallStake,
            sideA,
            sideB,
            game,
            parsed,
            effHcp,
            holeMeta,
            maxDoubleCap: maxCap,
            enableAutoPress: false,
          }),
        );
      }

      const pressCount = allSegments.filter((s) => s.isPress).length;
      const badge = `${allSegments[0]?.statusText || 'AS'}${pressCount > 0 ? ` · ${pressCount} Press${pressCount > 1 ? 'es' : ''}` : ''}`;
      return {
        gameId: game.id,
        gameType: game.gameType,
        name: game.name,
        isSideBet: game.isSideBet,
        parentGameId: game.parentGameId,
        statusBadge: badge,
        details: allSegments.map((s) => `${s.label}: ${s.statusText}`),
        segments: allSegments,
        netByPlayer: net,
        holeSwings,
      };
    }

    case 'match_play':
    case 'best_ball': {
      const sides = resolveTwoSides(participants, game.gameType === 'best_ball' || game.config.teamMode);
      const net = initNet(match.players);
      if (!sides) return emptyEval(game, net, 'Need 2 sides');
      const [sideA, sideB] = sides;
      const res = evaluateMatchSegmentWithPresses({
        label: game.name,
        segmentKey: 'main',
        startHole,
        endHole,
        stake,
        sideA,
        sideB,
        game,
        parsed,
        effHcp,
        holeMeta,
        maxDoubleCap: maxCap,
        enableAutoPress: true,
      });
      for (const [pid, amt] of Object.entries(res.netByPlayer)) {
        net[Number(pid)] = amt;
      }
      const rootSeg = res.segments[0];
      const extra: Record<string, any> = {};
      if (rootSeg?.isClosedOut && rootSeg.closeOutHole && rootSeg.closeOutHole < endHole) {
        extra.closeOutSuggestion = {
          gameId: game.id,
          gameName: game.name,
          closedOutHole: rootSeg.closeOutHole,
          remainingStartHole: rootSeg.closeOutHole + 1,
          remainingEndHole: endHole,
          winnerLabel: rootSeg.statusText,
        };
      }
      return {
        gameId: game.id,
        gameType: game.gameType,
        name: game.name,
        isSideBet: game.isSideBet,
        parentGameId: game.parentGameId,
        statusBadge: rootSeg?.statusText || 'AS',
        details: res.segments.map((s) => `${s.label}: ${s.statusText}`),
        segments: res.segments,
        netByPlayer: net,
        holeSwings,
        extra,
      };
    }

    case 'skins': {
      const net = initNet(match.players);
      const carryovers = game.config.carryovers !== false;
      const validate = Boolean(game.config.validateCarryover);
      const backNineDouble = Boolean(game.config.backNineDouble);
      let potSkins = 0;
      const skinsWonByPlayer: Record<number, number> = {};
      const details: string[] = [];

      for (let h = startHole; h <= endHole; h++) {
        const scores = participants
          .map((p) => ({
            player: p,
            score: getEffectiveHoleScore(parsed, h, p.id, effHcp, holeMeta),
          }))
          .filter((x): x is { player: BetPlayer; score: number } => x.score !== null);

        if (scores.length < 2) continue;

        const holeWeight = (backNineDouble && h >= 10 ? 2 : 1) * getDoubleMultiplier(parsed, game.id, h, maxCap);
        potSkins += holeWeight;

        const minScore = Math.min(...scores.map((s) => s.score));
        const winners = scores.filter((s) => s.score === minScore);
        const par = getPar(h, holeMeta);

        if (winners.length === 1) {
          const winner = winners[0];
          const isValid = !validate || potSkins <= holeWeight || winner.score <= par;
          if (isValid) {
            const winSkins = potSkins;
            const grossWin = parsed.holeScores[h]?.[winner.player.id]?.gross ?? winner.score;
            const isEagle = grossWin <= par - 2;
            const isBirdie = grossWin === par - 1;
            const skinRate =
              isEagle && game.config.eagleStake !== undefined
                ? game.config.eagleStake
                : isBirdie && game.config.birdieStake !== undefined
                  ? game.config.birdieStake
                  : stake;

            skinsWonByPlayer[winner.player.id] = (skinsWonByPlayer[winner.player.id] || 0) + winSkins;
            const winAmountPerOther = round2(winSkins * skinRate);
            for (const p of participants) {
              if (p.id === winner.player.id) {
                const gain = round2(winAmountPerOther * (participants.length - 1));
                net[p.id] = round2(net[p.id] + gain);
                addHoleSwing(holeSwings, h, p.id, gain);
              } else {
                net[p.id] = round2(net[p.id] - winAmountPerOther);
                addHoleSwing(holeSwings, h, p.id, -winAmountPerOther);
              }
            }
            const tag = isEagle ? ' 🦅 Eagle' : isBirdie ? ' 🐦 Birdie' : '';
            details.push(
              `#${h}: ${winner.player.displayName} wins ${winSkins} skin${winSkins > 1 ? 's' : ''}${tag} (${minScore} @ ${match.stakeSymbol}${skinRate})`,
            );
            potSkins = 0;
          } else if (!carryovers) {
            potSkins = 0;
          }
        } else if (!carryovers) {
          potSkins = 0;
        }
      }

      const totalSkins = Object.values(skinsWonByPlayer).reduce((a, b) => a + b, 0);
      const badge =
        potSkins > 0
          ? `${potSkins} Carried 🔥 · ${totalSkins} Won`
          : `${totalSkins} Skin${totalSkins === 1 ? '' : 's'} Won`;

      return {
        gameId: game.id,
        gameType: game.gameType,
        name: game.name,
        isSideBet: game.isSideBet,
        parentGameId: game.parentGameId,
        statusBadge: badge,
        details,
        segments: [],
        netByPlayer: net,
        holeSwings,
        extra: { carriedSkins: potSkins, skinsWonByPlayer },
      };
    }

    case 'wolf': {
      const net = initNet(match.players);
      const n = participants.length;
      if (n < 3) return emptyEval(game, net, 'Need 3–5 players');
      const details: string[] = [];
      const pointsByPlayer: Record<number, number> = {};
      for (const p of participants) pointsByPlayer[p.id] = 0;
      const loneMult = game.config.loneWolfMultiplier ?? 2;
      const blindMult = game.config.blindWolfMultiplier ?? 3;
      const comeback = game.config.wolfComebackHoles !== false;
      const wolfOrderByHole: Record<number, number> = {};

      for (let h = startHole; h <= endHole; h++) {
        let wolfPlayer: BetPlayer;
        if (comeback && (h === 17 || h === 18)) {
          // Last-place player becomes Wolf on 17 & 18
          const sorted = [...participants].sort((a, b) => (net[a.id] || 0) - (net[b.id] || 0));
          wolfPlayer = sorted[0];
        } else {
          wolfPlayer = participants[(h - 1) % n];
        }
        wolfOrderByHole[h] = wolfPlayer.id;

        const scores = participants
          .map((p) => ({
            player: p,
            score: getEffectiveHoleScore(parsed, h, p.id, effHcp, holeMeta),
          }))
          .filter((x): x is { player: BetPlayer; score: number } => x.score !== null);

        if (scores.length < n) continue;

        const pick = parsed.wolfPicks[`${game.id}:${h}`];
        const mode = pick?.mode || 'lone';
        const partnerId = mode === 'partner' || mode === 'pig' ? pick?.partnerPlayerId : null;
        const holeMult = getDoubleMultiplier(parsed, game.id, h, maxCap);

        let sideAIds: number[];
        let sideBIds: number[];
        let mult = 1;

        if (mode === 'partner' && partnerId && partnerId !== wolfPlayer.id) {
          sideAIds = [wolfPlayer.id, partnerId];
          sideBIds = participants.filter((p) => !sideAIds.includes(p.id)).map((p) => p.id);
          mult = 1;
        } else if (mode === 'pig' && partnerId && partnerId !== wolfPlayer.id) {
          // Partner rejected Wolf ("Pig") -> partner goes solo at 2x!
          sideAIds = [partnerId];
          sideBIds = participants.filter((p) => p.id !== partnerId).map((p) => p.id);
          mult = loneMult;
        } else {
          sideAIds = [wolfPlayer.id];
          sideBIds = participants.filter((p) => p.id !== wolfPlayer.id).map((p) => p.id);
          mult = mode === 'blind' ? blindMult : loneMult;
        }

        const bestA = Math.min(...scores.filter((s) => sideAIds.includes(s.player.id)).map((s) => s.score));
        const bestB = Math.min(...scores.filter((s) => sideBIds.includes(s.player.id)).map((s) => s.score));

        if (bestA === bestB) {
          details.push(`#${h}: Wolf (${wolfPlayer.displayName}, ${mode}) Halved`);
          continue;
        }

        const aWon = bestA < bestB;
        const winners = aWon ? sideAIds : sideBIds;
        const losers = aWon ? sideBIds : sideAIds;
        const unitPayout = round2(stake * mult * holeMult);

        // Zero-sum symmetric payouts:
        // - 2v2 Partner: each loser pays 1x, each winner gets 1x
        // - 1v3 Solo (Lone/Blind/Pig): solo player wins mult*stake from EACH defender,
        //   or pays mult*stake to EACH defender if beaten!
        if (winners.length === 1) {
          const soloId = winners[0];
          const totalGain = round2(unitPayout * losers.length);
          net[soloId] = round2(net[soloId] + totalGain);
          pointsByPlayer[soloId] = (pointsByPlayer[soloId] || 0) + mult * losers.length;
          addHoleSwing(holeSwings, h, soloId, totalGain);
          for (const l of losers) {
            net[l] = round2(net[l] - unitPayout);
            addHoleSwing(holeSwings, h, l, -unitPayout);
          }
        } else if (losers.length === 1) {
          const soloId = losers[0];
          const totalLoss = round2(unitPayout * winners.length);
          net[soloId] = round2(net[soloId] - totalLoss);
          addHoleSwing(holeSwings, h, soloId, -totalLoss);
          for (const w of winners) {
            net[w] = round2(net[w] + unitPayout);
            pointsByPlayer[w] = (pointsByPlayer[w] || 0) + mult;
            addHoleSwing(holeSwings, h, w, unitPayout);
          }
        } else {
          const totalPool = round2(unitPayout * losers.length);
          const eachWinner = round2(totalPool / winners.length);
          for (const w of winners) {
            net[w] = round2(net[w] + eachWinner);
            pointsByPlayer[w] = (pointsByPlayer[w] || 0) + mult;
            addHoleSwing(holeSwings, h, w, eachWinner);
          }
          for (const l of losers) {
            net[l] = round2(net[l] - unitPayout);
            addHoleSwing(holeSwings, h, l, -unitPayout);
          }
        }

        const winnerNames = winners
          .map((id) => participants.find((p) => p.id === id)?.displayName)
          .join(' & ');
        details.push(`#${h}: ${winnerNames} won (${mode.toUpperCase()} ${mult * holeMult}x)`);
      }

      const leader = [...participants].sort((a, b) => (net[b.id] || 0) - (net[a.id] || 0))[0];
      return {
        gameId: game.id,
        gameType: game.gameType,
        name: game.name,
        isSideBet: game.isSideBet,
        parentGameId: game.parentGameId,
        statusBadge: leader ? `Leader: ${leader.displayName}` : 'Active',
        details,
        segments: [],
        netByPlayer: net,
        holeSwings,
        extra: { wolfOrderByHole, pointsByPlayer },
      };
    }

    case 'vegas': {
      const net = initNet(match.players);
      const sides = resolveTwoSides(participants, true);
      if (!sides || sides[0].playerIds.length < 2 || sides[1].playerIds.length < 2) {
        return emptyEval(game, net, 'Need 2v2 teams');
      }
      const [sideA, sideB] = sides;
      const birdieFlip = game.config.birdieFlip !== false;
      const eagleDoubleFlip = game.config.eagleDoubleFlip !== false;
      const capAtNine = Boolean(game.config.capAtNine);
      const details: string[] = [];
      let totalDiffA = 0;

      const makeVegasNum = (s1: number, s2: number, flip: boolean): number => {
        const a = capAtNine ? Math.min(9, s1) : s1;
        const b = capAtNine ? Math.min(9, s2) : s2;
        const low = Math.min(a, b);
        const high = Math.max(a, b);
        // Classic 10+ rule: if either score >= 10, higher goes first (e.g. 10 & 4 = 104)
        if (high >= 10 || flip) {
          return Number(`${high}${low}`);
        }
        return Number(`${low}${high}`);
      };

      for (let h = startHole; h <= endHole; h++) {
        const aScores = sideA.playerIds
          .slice(0, 2)
          .map((id) => getEffectiveHoleScore(parsed, h, id, effHcp, holeMeta));
        const bScores = sideB.playerIds
          .slice(0, 2)
          .map((id) => getEffectiveHoleScore(parsed, h, id, effHcp, holeMeta));
        if (aScores.some((s) => s === null) || bScores.some((s) => s === null)) continue;

        const par = getPar(h, holeMeta);
        const a1 = aScores[0]!, a2 = aScores[1]!;
        const b1 = bScores[0]!, b2 = bScores[1]!;

        const aBirdie = a1 <= par - 1 || a2 <= par - 1;
        const bBirdie = b1 <= par - 1 || b2 <= par - 1;
        const aEagle = a1 <= par - 2 || a2 <= par - 2;
        const bEagle = b1 <= par - 2 || b2 <= par - 2;

        const flipB = birdieFlip && aBirdie && !bBirdie;
        const flipA = birdieFlip && bBirdie && !aBirdie;

        const numA = makeVegasNum(a1, a2, flipA);
        const numB = makeVegasNum(b1, b2, flipB);
        let mult = getDoubleMultiplier(parsed, game.id, h, maxCap);
        if (eagleDoubleFlip && ((aEagle && !bEagle) || (bEagle && !aEagle))) {
          mult *= 2;
        }

        const pointDiffA = (numB - numA) * mult; // positive means Team A wins points
        totalDiffA += pointDiffA;
        const holeAmountPerPlayer = round2(pointDiffA * stake);

        for (const id of sideA.playerIds) {
          net[id] = round2(net[id] + holeAmountPerPlayer);
          addHoleSwing(holeSwings, h, id, holeAmountPerPlayer);
        }
        for (const id of sideB.playerIds) {
          net[id] = round2(net[id] - holeAmountPerPlayer);
          addHoleSwing(holeSwings, h, id, -holeAmountPerPlayer);
        }

        details.push(
          `#${h}: ${numA} vs ${numB}${flipA || flipB ? ' (FLIP!)' : ''} → ${
            pointDiffA > 0
              ? `${sideA.label} +${pointDiffA}`
              : pointDiffA < 0
                ? `${sideB.label} +${Math.abs(pointDiffA)}`
                : 'Push'
          }`,
        );
      }

      const badge =
        totalDiffA === 0
          ? 'Tied (0 pts)'
          : totalDiffA > 0
            ? `${sideA.label} +${totalDiffA} pts`
            : `${sideB.label} +${Math.abs(totalDiffA)} pts`;

      return {
        gameId: game.id,
        gameType: game.gameType,
        name: game.name,
        isSideBet: game.isSideBet,
        parentGameId: game.parentGameId,
        statusBadge: badge,
        details,
        segments: [],
        netByPlayer: net,
        holeSwings,
      };
    }

    case 'sixes': {
      const net = initNet(match.players);
      if (participants.length < 4) return emptyEval(game, net, 'Need 4 players');
      const [p1, p2, p3, p4] = participants;
      const pods: Array<{ label: string; key: string; start: number; end: number; a: BetPlayer[]; b: BetPlayer[] }> = [
        { label: 'Holes 1–6', key: 'seg1', start: 1, end: 6, a: [p1, p2], b: [p3, p4] },
        { label: 'Holes 7–12', key: 'seg2', start: 7, end: 12, a: [p1, p3], b: [p2, p4] },
        { label: 'Holes 13–18', key: 'seg3', start: 13, end: 18, a: [p1, p4], b: [p2, p3] },
      ];
      const segments: SegmentStatus[] = [];
      for (const pod of pods) {
        if (pod.start > endHole || pod.end < startHole) continue;
        const sideA: SideGroup = {
          key: `${pod.key}:A`,
          label: `${pod.a[0].displayName} & ${pod.a[1].displayName}`,
          playerIds: pod.a.map((p) => p.id),
        };
        const sideB: SideGroup = {
          key: `${pod.key}:B`,
          label: `${pod.b[0].displayName} & ${pod.b[1].displayName}`,
          playerIds: pod.b.map((p) => p.id),
        };
        const res = evaluateMatchSegmentWithPresses({
          label: pod.label,
          segmentKey: pod.key,
          startHole: Math.max(pod.start, startHole),
          endHole: Math.min(pod.end, endHole),
          stake,
          sideA,
          sideB,
          game,
          parsed,
          effHcp,
          holeMeta,
          maxDoubleCap: maxCap,
          enableAutoPress: true,
        });
        segments.push(...res.segments);
        for (const [pid, amt] of Object.entries(res.netByPlayer)) {
          net[Number(pid)] = round2((net[Number(pid)] || 0) + amt);
        }
      }
      return {
        gameId: game.id,
        gameType: game.gameType,
        name: game.name,
        isSideBet: game.isSideBet,
        parentGameId: game.parentGameId,
        statusBadge: `${segments.filter((s) => !s.isPress && s.holesPlayed > 0).length}/3 Pods Active`,
        details: segments.map((s) => `${s.label}: ${s.statusText}`),
        segments,
        netByPlayer: net,
        holeSwings,
      };
    }

    case 'high_low': {
      const net = initNet(match.players);
      const sides = resolveTwoSides(participants, true);
      if (!sides || sides[0].playerIds.length < 2 || sides[1].playerIds.length < 2) {
        return emptyEval(game, net, 'Need 2v2 teams');
      }
      const [sideA, sideB] = sides;
      let ptsA = 0;
      let ptsB = 0;
      const details: string[] = [];

      for (let h = startHole; h <= endHole; h++) {
        const aScores = sideA.playerIds.slice(0, 2).map((id) => getEffectiveHoleScore(parsed, h, id, effHcp, holeMeta));
        const bScores = sideB.playerIds.slice(0, 2).map((id) => getEffectiveHoleScore(parsed, h, id, effHcp, holeMeta));
        if (aScores.some((s) => s === null) || bScores.some((s) => s === null)) continue;

        const mult = getDoubleMultiplier(parsed, game.id, h, maxCap);
        const lowA = Math.min(aScores[0]!, aScores[1]!);
        const lowB = Math.min(bScores[0]!, bScores[1]!);
        const totA = aScores[0]! + aScores[1]!;
        const totB = bScores[0]! + bScores[1]!;

        let holeA = 0;
        let holeB = 0;
        if (lowA < lowB) holeA += 1 * mult;
        else if (lowB < lowA) holeB += 1 * mult;
        if (totA < totB) holeA += 1 * mult;
        else if (totB < totA) holeB += 1 * mult;

        ptsA += holeA;
        ptsB += holeB;
        const diffAmt = round2((holeA - holeB) * stake);
        for (const id of sideA.playerIds) {
          net[id] = round2(net[id] + diffAmt);
          addHoleSwing(holeSwings, h, id, diffAmt);
        }
        for (const id of sideB.playerIds) {
          net[id] = round2(net[id] - diffAmt);
          addHoleSwing(holeSwings, h, id, -diffAmt);
        }
        if (holeA !== holeB) {
          details.push(`#${h}: ${sideA.label} ${holeA} – ${holeB} ${sideB.label}`);
        }
      }

      return {
        gameId: game.id,
        gameType: game.gameType,
        name: game.name,
        isSideBet: game.isSideBet,
        parentGameId: game.parentGameId,
        statusBadge: `${ptsA} – ${ptsB}`,
        details,
        segments: [],
        netByPlayer: net,
        holeSwings,
      };
    }

    case 'nines':
    case 'split_sixes': {
      const net = initNet(match.players);
      if (participants.length !== 3) return emptyEval(game, net, 'Requires exactly 3 players');
      const isNines = game.gameType === 'nines';
      const pts: Record<number, number> = {};
      for (const p of participants) pts[p.id] = 0;
      const details: string[] = [];

      for (let h = startHole; h <= endHole; h++) {
        const scores = participants
          .map((p) => ({ player: p, score: getEffectiveHoleScore(parsed, h, p.id, effHcp, holeMeta) }))
          .filter((x): x is { player: BetPlayer; score: number } => x.score !== null);
        if (scores.length !== 3) continue;

        scores.sort((a, b) => a.score - b.score);
        const mult = getDoubleMultiplier(parsed, game.id, h, maxCap);
        const [s0, s1, s2] = scores;
        let award: [number, number, number];
        if (s0.score === s1.score && s1.score === s2.score) {
          award = isNines ? [3, 3, 3] : [2, 2, 2];
        } else if (s0.score === s1.score) {
          award = isNines ? [4, 4, 1] : [3, 3, 0];
        } else if (s1.score === s2.score) {
          award = isNines ? [5, 2, 2] : [4, 1, 1];
        } else {
          award = isNines ? [5, 3, 1] : [4, 2, 0];
        }

        const holePts: Record<number, number> = {};
        scores.forEach((s, idx) => {
          const gained = award[idx] * mult;
          pts[s.player.id] += gained;
          holePts[s.player.id] = gained;
        });

        const holeNet = settlePairwise(holePts, participants, stake);
        for (const p of participants) {
          net[p.id] = round2(net[p.id] + (holeNet[p.id] || 0));
          addHoleSwing(holeSwings, h, p.id, holeNet[p.id] || 0);
        }
        details.push(
          `#${h}: ${scores.map((s, i) => `${s.player.displayName} ${award[i] * mult}`).join(' · ')}`,
        );
      }

      const leader = [...participants].sort((a, b) => pts[b.id] - pts[a.id])[0];
      return {
        gameId: game.id,
        gameType: game.gameType,
        name: game.name,
        isSideBet: game.isSideBet,
        parentGameId: game.parentGameId,
        statusBadge: leader ? `${leader.displayName} (${pts[leader.id]} pts)` : 'Active',
        details,
        segments: [],
        netByPlayer: net,
        holeSwings,
        extra: { pointsByPlayer: pts },
      };
    }

    case 'stableford':
    case 'modified_stableford':
    case 'quota': {
      const net = initNet(match.players);
      const pts: Record<number, number> = {};
      const quotas: Record<number, number> = {};
      const scale = (endHole - startHole + 1) / 18;
      for (const p of participants) {
        pts[p.id] = 0;
        quotas[p.id] = round2((36 - (p.handicap || 0)) * scale);
      }

      for (let h = startHole; h <= endHole; h++) {
        const par = getPar(h, holeMeta);
        const mult = getDoubleMultiplier(parsed, game.id, h, maxCap);
        for (const p of participants) {
          const raw =
            game.gameType === 'quota'
              ? parsed.holeScores[h]?.[p.id]?.gross ?? null
              : getEffectiveHoleScore(parsed, h, p.id, effHcp, holeMeta);
          if (raw === null) continue;
          const diff = raw - par;
          let holePt = 0;
          if (game.gameType === 'stableford') {
            if (diff <= -3) holePt = 5;
            else if (diff === -2) holePt = 4;
            else if (diff === -1) holePt = 3;
            else if (diff === 0) holePt = 2;
            else if (diff === 1) holePt = 1;
            else holePt = 0;
          } else if (game.gameType === 'modified_stableford') {
            if (diff <= -3) holePt = 8;
            else if (diff === -2) holePt = 5;
            else if (diff === -1) holePt = 2;
            else if (diff === 0) holePt = 0;
            else if (diff === 1) holePt = -1;
            else holePt = -3;
          } else {
            // Quota (Chicago)
            if (diff <= -2) holePt = 8;
            else if (diff === -1) holePt = 4;
            else if (diff === 0) holePt = 2;
            else if (diff === 1) holePt = 1;
            else holePt = 0;
          }
          pts[p.id] += holePt * mult;
        }
      }

      const comparison: Record<number, number> = {};
      for (const p of participants) {
        comparison[p.id] = game.gameType === 'quota' ? round2(pts[p.id] - quotas[p.id]) : pts[p.id];
      }

      const settled = settlePairwise(comparison, participants, stake);
      for (const p of participants) net[p.id] = settled[p.id] || 0;

      const leader = [...participants].sort((a, b) => comparison[b.id] - comparison[a.id])[0];
      return {
        gameId: game.id,
        gameType: game.gameType,
        name: game.name,
        isSideBet: game.isSideBet,
        parentGameId: game.parentGameId,
        statusBadge: leader
          ? game.gameType === 'quota'
            ? `${leader.displayName} (${comparison[leader.id] >= 0 ? '+' : ''}${comparison[leader.id]} vs Q)`
            : `${leader.displayName} (${pts[leader.id]} pts)`
          : 'Active',
        details: participants.map((p) =>
          game.gameType === 'quota'
            ? `${p.displayName}: ${pts[p.id]} pts (Quota ${quotas[p.id]}, ${comparison[p.id] >= 0 ? '+' : ''}${comparison[p.id]})`
            : `${p.displayName}: ${pts[p.id]} pts`,
        ),
        segments: [],
        netByPlayer: net,
        holeSwings,
        extra: { pointsByPlayer: pts, quotas },
      };
    }

    case 'stroke_play': {
      const net = initNet(match.players);
      const totals: Record<number, number> = {};
      const counts: Record<number, number> = {};
      for (const p of participants) {
        totals[p.id] = 0;
        counts[p.id] = 0;
      }

      for (let h = startHole; h <= endHole; h++) {
        for (const p of participants) {
          const s = getEffectiveHoleScore(parsed, h, p.id, effHcp, holeMeta);
          if (s !== null) {
            totals[p.id] += s;
            counts[p.id]++;
          }
        }
      }

      const activePlayers = participants.filter((p) => counts[p.id] > 0);
      if (activePlayers.length >= 2) {
        if (game.config.strokePayoutMode === 'pot') {
          const minTot = Math.min(...activePlayers.map((p) => totals[p.id]));
          const winners = activePlayers.filter((p) => totals[p.id] === minTot);
          const losers = activePlayers.filter((p) => totals[p.id] > minTot);
          if (losers.length > 0) {
            const totalPool = round2(losers.length * stake);
            const eachWinner = round2(totalPool / winners.length);
            for (const w of winners) net[w.id] = eachWinner;
            for (const l of losers) net[l.id] = -stake;
          }
        } else {
          // Per stroke difference (negate so lower score wins)
          const inv: Record<number, number> = {};
          for (const p of activePlayers) inv[p.id] = -totals[p.id];
          const settled = settlePairwise(inv, activePlayers, stake);
          for (const p of activePlayers) net[p.id] = settled[p.id] || 0;
        }
      }

      const leader = [...activePlayers].sort((a, b) => totals[a.id] - totals[b.id])[0];
      return {
        gameId: game.id,
        gameType: game.gameType,
        name: game.name,
        isSideBet: game.isSideBet,
        parentGameId: game.parentGameId,
        statusBadge: leader ? `${leader.displayName} (${totals[leader.id]})` : 'Not Started',
        details: activePlayers.map((p) => `${p.displayName}: ${totals[p.id]} (${counts[p.id]} holes)`),
        segments: [],
        netByPlayer: net,
        holeSwings,
      };
    }

    case 'banker': {
      const net = initNet(match.players);
      const n = participants.length;
      if (n < 3) return emptyEval(game, net, 'Need 3+ players');
      const details: string[] = [];
      let currentBankerIdx = 0;

      for (let h = startHole; h <= endHole; h++) {
        const betInfo = parsed.bankerBets[`${game.id}:${h}`];
        const banker =
          participants.find((p) => p.id === betInfo?.bankerPlayerId) ||
          participants[currentBankerIdx % n];
        const bankerScore = getEffectiveHoleScore(parsed, h, banker.id, effHcp, holeMeta);
        if (bankerScore === null) continue;

        const par = getPar(h, holeMeta);
        const par3Mult = game.config.parThreeDouble && par === 3 ? 2 : 1;
        const bankerPressMult = betInfo?.bankerPressed ? 2 : 1;
        const mult = par3Mult * bankerPressMult * getDoubleMultiplier(parsed, game.id, h, maxCap);

        let lowestScore = bankerScore;
        let lowestId = banker.id;

        for (const p of participants) {
          if (p.id === banker.id) continue;
          const s = getEffectiveHoleScore(parsed, h, p.id, effHcp, holeMeta);
          if (s === null) continue;
          if (s < lowestScore) {
            lowestScore = s;
            lowestId = p.id;
          }
          const wager = Number(betInfo?.wagers?.[p.id] ?? stake) * mult;
          if (s < bankerScore) {
            net[p.id] = round2(net[p.id] + wager);
            net[banker.id] = round2(net[banker.id] - wager);
            addHoleSwing(holeSwings, h, p.id, wager);
            addHoleSwing(holeSwings, h, banker.id, -wager);
          } else if (bankerScore < s) {
            net[banker.id] = round2(net[banker.id] + wager);
            net[p.id] = round2(net[p.id] - wager);
            addHoleSwing(holeSwings, h, banker.id, wager);
            addHoleSwing(holeSwings, h, p.id, -wager);
          }
        }
        details.push(`#${h}: Banker ${banker.displayName} (${mult}x)`);
        const nextIdx = participants.findIndex((p) => p.id === lowestId);
        currentBankerIdx = nextIdx >= 0 ? nextIdx : (currentBankerIdx + 1) % n;
      }

      const leader = [...participants].sort((a, b) => net[b.id] - net[a.id])[0];
      return {
        gameId: game.id,
        gameType: game.gameType,
        name: game.name,
        isSideBet: game.isSideBet,
        parentGameId: game.parentGameId,
        statusBadge: leader ? `Leader: ${leader.displayName}` : 'Active',
        details,
        segments: [],
        netByPlayer: net,
        holeSwings,
      };
    }

    case 'scotch': {
      const net = initNet(match.players);
      const sides = resolveTwoSides(participants, true);
      if (!sides || sides[0].playerIds.length < 2 || sides[1].playerIds.length < 2) {
        return emptyEval(game, net, 'Need 2v2 teams');
      }
      const [sideA, sideB] = sides;
      let totalA = 0;
      let totalB = 0;
      const details: string[] = [];

      for (let h = startHole; h <= endHole; h++) {
        const aScores = sideA.playerIds.slice(0, 2).map((id) => getEffectiveHoleScore(parsed, h, id, effHcp, holeMeta));
        const bScores = sideB.playerIds.slice(0, 2).map((id) => getEffectiveHoleScore(parsed, h, id, effHcp, holeMeta));
        if (aScores.some((s) => s === null) || bScores.some((s) => s === null)) continue;

        const par = getPar(h, holeMeta);
        let ptsA = 0;
        let ptsB = 0;

        // Low individual (2 pts)
        const lowA = Math.min(aScores[0]!, aScores[1]!);
        const lowB = Math.min(bScores[0]!, bScores[1]!);
        if (lowA < lowB) ptsA += 2;
        else if (lowB < lowA) ptsB += 2;

        // Low team total (2 pts)
        const sumA = aScores[0]! + aScores[1]!;
        const sumB = bScores[0]! + bScores[1]!;
        if (sumA < sumB) ptsA += 2;
        else if (sumB < sumA) ptsB += 2;

        // Birdie (1 pt)
        const aBirdie = aScores[0]! <= par - 1 || aScores[1]! <= par - 1;
        const bBirdie = bScores[0]! <= par - 1 || bScores[1]! <= par - 1;
        if (aBirdie && !bBirdie) ptsA += 1;
        else if (bBirdie && !aBirdie) ptsB += 1;

        // Prox (1 pt)
        const proxId = parsed.scotchProx[h];
        if (proxId) {
          if (sideA.playerIds.includes(proxId)) ptsA += 1;
          else if (sideB.playerIds.includes(proxId)) ptsB += 1;
        }

        // Umbrella / Blitz: sweep all points on hole (at least 5+ with 0 for opponent) doubles!
        let mult = getDoubleMultiplier(parsed, game.id, h, maxCap);
        const isBlitz = (ptsA >= 5 && ptsB === 0) || (ptsB >= 5 && ptsA === 0);
        if (isBlitz) mult *= 2;

        ptsA *= mult;
        ptsB *= mult;
        totalA += ptsA;
        totalB += ptsB;

        const diffAmt = round2((ptsA - ptsB) * stake);
        for (const id of sideA.playerIds) {
          net[id] = round2(net[id] + diffAmt);
          addHoleSwing(holeSwings, h, id, diffAmt);
        }
        for (const id of sideB.playerIds) {
          net[id] = round2(net[id] - diffAmt);
          addHoleSwing(holeSwings, h, id, -diffAmt);
        }
        details.push(`#${h}: ${ptsA}–${ptsB}${isBlitz ? ' ☂️ BLITZ!' : ''}`);
      }

      return {
        gameId: game.id,
        gameType: game.gameType,
        name: game.name,
        isSideBet: game.isSideBet,
        parentGameId: game.parentGameId,
        statusBadge: `${totalA} – ${totalB} pts`,
        details,
        segments: [],
        netByPlayer: net,
        holeSwings,
      };
    }

    case 'defender': {
      const net = initNet(match.players);
      const n = participants.length;
      if (n < 3) return emptyEval(game, net, 'Need 3–4 players');
      const details: string[] = [];

      for (let h = startHole; h <= endHole; h++) {
        const defender = participants[(h - 1) % n];
        const attackers = participants.filter((p) => p.id !== defender.id);
        const defScore = getEffectiveHoleScore(parsed, h, defender.id, effHcp, holeMeta);
        const attScores = attackers
          .map((p) => getEffectiveHoleScore(parsed, h, p.id, effHcp, holeMeta))
          .filter((v): v is number => v !== null);
        if (defScore === null || attScores.length < attackers.length) continue;

        const bestAtt = Math.min(...attScores);
        const mult = getDoubleMultiplier(parsed, game.id, h, maxCap);
        const unit = round2(stake * mult);

        if (defScore < bestAtt) {
          // Defender wins 2x from each attacker
          const winPer = round2(unit * 2);
          net[defender.id] = round2(net[defender.id] + winPer * attackers.length);
          addHoleSwing(holeSwings, h, defender.id, winPer * attackers.length);
          for (const a of attackers) {
            net[a.id] = round2(net[a.id] - winPer);
            addHoleSwing(holeSwings, h, a.id, -winPer);
          }
          details.push(`#${h}: Defender ${defender.displayName} held & won!`);
        } else if (defScore > bestAtt) {
          // Attackers beat Defender (1x each)
          net[defender.id] = round2(net[defender.id] - unit * attackers.length);
          addHoleSwing(holeSwings, h, defender.id, -unit * attackers.length);
          for (const a of attackers) {
            net[a.id] = round2(net[a.id] + unit);
            addHoleSwing(holeSwings, h, a.id, unit);
          }
          details.push(`#${h}: Pack beat Defender ${defender.displayName}`);
        }
      }

      const leader = [...participants].sort((a, b) => net[b.id] - net[a.id])[0];
      return {
        gameId: game.id,
        gameType: game.gameType,
        name: game.name,
        isSideBet: game.isSideBet,
        parentGameId: game.parentGameId,
        statusBadge: leader ? `Leader: ${leader.displayName}` : 'Active',
        details,
        segments: [],
        netByPlayer: net,
        holeSwings,
      };
    }

    case 'acey_deucey': {
      const net = initNet(match.players);
      const n = participants.length;
      if (n < 3) return emptyEval(game, net, 'Need 3+ players');
      const details: string[] = [];

      for (let h = startHole; h <= endHole; h++) {
        const scores = participants
          .map((p) => ({ player: p, score: getEffectiveHoleScore(parsed, h, p.id, effHcp, holeMeta) }))
          .filter((x): x is { player: BetPlayer; score: number } => x.score !== null);
        if (scores.length < n) continue;

        const mult = getDoubleMultiplier(parsed, game.id, h, maxCap);
        const unit = round2(stake * mult);
        const minS = Math.min(...scores.map((s) => s.score));
        const maxS = Math.max(...scores.map((s) => s.score));
        const lows = scores.filter((s) => s.score === minS);
        const highs = scores.filter((s) => s.score === maxS);

        if (lows.length === 1) {
          const w = lows[0].player;
          net[w.id] = round2(net[w.id] + unit * (n - 1));
          addHoleSwing(holeSwings, h, w.id, unit * (n - 1));
          for (const p of participants) {
            if (p.id !== w.id) {
              net[p.id] = round2(net[p.id] - unit);
              addHoleSwing(holeSwings, h, p.id, -unit);
            }
          }
          details.push(`#${h}: ${w.displayName} Acey (+${unit * (n - 1)})`);
        }
        if (highs.length === 1 && minS !== maxS) {
          const l = highs[0].player;
          const pen = round2(unit * 2);
          net[l.id] = round2(net[l.id] - pen * (n - 1));
          addHoleSwing(holeSwings, h, l.id, -pen * (n - 1));
          for (const p of participants) {
            if (p.id !== l.id) {
              net[p.id] = round2(net[p.id] + pen);
              addHoleSwing(holeSwings, h, p.id, pen);
            }
          }
          details.push(`#${h}: ${l.displayName} Deucey (-${pen * (n - 1)})`);
        }
      }

      const leader = [...participants].sort((a, b) => net[b.id] - net[a.id])[0];
      return {
        gameId: game.id,
        gameType: game.gameType,
        name: game.name,
        isSideBet: game.isSideBet,
        parentGameId: game.parentGameId,
        statusBadge: leader ? `Leader: ${leader.displayName}` : 'Active',
        details,
        segments: [],
        netByPlayer: net,
        holeSwings,
      };
    }

    case 'snake': {
      const net = initNet(match.players);
      const mode = game.config.snakeMode || 'escalating';
      let holderId: number | null = null;
      let threePuttCount = 0;
      const details: string[] = [];

      for (let h = startHole; h <= endHole; h++) {
        const holeScores = parsed.holeScores[h];
        if (!holeScores) continue;
        for (const p of participants) {
          const entry = holeScores[p.id];
          if (entry?.putts !== undefined && entry.putts >= 3) {
            holderId = p.id;
            threePuttCount++;
            details.push(`#${h}: 🐍 ${p.displayName} 3-putted (count: ${threePuttCount})`);
          }
        }
      }

      let penaltyPerOther = 0;
      if (holderId !== null && threePuttCount > 0) {
        if (mode === 'flat') penaltyPerOther = stake;
        else if (mode === 'doubling') penaltyPerOther = stake * Math.pow(2, Math.min(threePuttCount - 1, 5));
        else penaltyPerOther = stake * threePuttCount;

        for (const p of participants) {
          if (p.id === holderId) {
            net[p.id] = round2(-penaltyPerOther * (participants.length - 1));
          } else {
            net[p.id] = round2(penaltyPerOther);
          }
        }
      }

      const holder = participants.find((p) => p.id === holderId);
      return {
        gameId: game.id,
        gameType: game.gameType,
        name: game.name,
        isSideBet: true,
        parentGameId: game.parentGameId,
        statusBadge: holder ? `🐍 Held by ${holder.displayName} (${penaltyPerOther}ea)` : '🐍 No 3-Putts Yet',
        details,
        segments: [],
        netByPlayer: net,
        holeSwings,
        extra: { snakeHolderId: holderId, threePuttCount, penaltyPerOther },
      };
    }

    case 'rabbit': {
      const net = initNet(match.players);
      const details: string[] = [];
      const evalNine = (label: string, sHole: number, eHole: number): number | null => {
        let holder: number | null = null;
        for (let h = sHole; h <= eHole; h++) {
          const scores = participants
            .map((p) => ({ player: p, score: getEffectiveHoleScore(parsed, h, p.id, effHcp, holeMeta) }))
            .filter((x): x is { player: BetPlayer; score: number } => x.score !== null);
          if (scores.length < 2) continue;
          const minS = Math.min(...scores.map((s) => s.score));
          const winners = scores.filter((s) => s.score === minS);
          if (winners.length === 1) {
            holder = winners[0].player.id;
            details.push(`#${h}: 🐇 ${winners[0].player.displayName} caught the ${label} Rabbit`);
          }
        }
        if (holder !== null) {
          for (const p of participants) {
            if (p.id === holder) net[p.id] = round2(net[p.id] + stake * (participants.length - 1));
            else net[p.id] = round2(net[p.id] - stake);
          }
        }
        return holder;
      };

      const frontHolder = startHole <= 9 ? evalNine('Front', startHole, Math.min(9, endHole)) : null;
      const backHolder = endHole >= 10 ? evalNine('Back', Math.max(10, startHole), Math.min(18, endHole)) : null;
      const currentHolderId = backHolder ?? frontHolder;
      const holderName = participants.find((p) => p.id === currentHolderId)?.displayName;

      return {
        gameId: game.id,
        gameType: game.gameType,
        name: game.name,
        isSideBet: true,
        parentGameId: game.parentGameId,
        statusBadge: holderName ? `🐇 Held by ${holderName}` : '🐇 Loose',
        details,
        segments: [],
        netByPlayer: net,
        holeSwings,
        extra: { frontHolder, backHolder, rabbitHolderId: currentHolderId },
      };
    }

    case 'bingo_bango_bongo': {
      const net = initNet(match.players);
      const pts: Record<number, number> = {};
      for (const p of participants) pts[p.id] = 0;

      for (let h = startHole; h <= endHole; h++) {
        const bbb = parsed.bbbAwards[h];
        if (!bbb) continue;
        const mult = getDoubleMultiplier(parsed, game.id, h, maxCap);
        if (bbb.bingo && pts[bbb.bingo] !== undefined) pts[bbb.bingo] += 1 * mult;
        if (bbb.bango && pts[bbb.bango] !== undefined) pts[bbb.bango] += 1 * mult;
        if (bbb.bongo && pts[bbb.bongo] !== undefined) pts[bbb.bongo] += 1 * mult;
      }

      const settled = settlePairwise(pts, participants, stake);
      for (const p of participants) net[p.id] = settled[p.id] || 0;
      const leader = [...participants].sort((a, b) => pts[b.id] - pts[a.id])[0];

      return {
        gameId: game.id,
        gameType: game.gameType,
        name: game.name,
        isSideBet: true,
        parentGameId: game.parentGameId,
        statusBadge: leader ? `${leader.displayName} (${pts[leader.id]} pts)` : 'Active',
        details: participants.map((p) => `${p.displayName}: ${pts[p.id]} BBB pts`),
        segments: [],
        netByPlayer: net,
        holeSwings,
        extra: { pointsByPlayer: pts },
      };
    }

    case 'junk': {
      const net = initNet(match.players);
      const activeTypes = new Set<JunkType>(
        game.config.junkTypes && game.config.junkTypes.length > 0
          ? game.config.junkTypes
          : ['birdie', 'eagle', 'greenie', 'sandy', 'chippie', 'barkie'],
      );
      const mustMakePar = game.config.junkMustMakePar !== false;
      const dots: Record<number, number> = {};
      const dollarValue: Record<number, number> = {};
      for (const p of participants) {
        dots[p.id] = 0;
        dollarValue[p.id] = 0;
      }
      const details: string[] = [];

      const getVal = (jt: JunkType): number => {
        if (game.config.junkValues?.[jt] !== undefined) return game.config.junkValues[jt]!;
        return JUNK_DEFINITIONS.find((d) => d.type === jt)?.defaultValue ?? 1;
      };

      // 1. Auto-detected dots from gross scores & putts
      for (let h = startHole; h <= endHole; h++) {
        const par = getPar(h, holeMeta);
        for (const p of participants) {
          const entry = parsed.holeScores[h]?.[p.id];
          if (!entry) continue;
          const diff = entry.gross - par;
          if (diff <= -2 && activeTypes.has('eagle')) {
            const v = getVal('eagle');
            const amt = game.config.eagleStake !== undefined ? game.config.eagleStake : round2(v * stake);
            dots[p.id] += v;
            dollarValue[p.id] = round2(dollarValue[p.id] + amt);
            details.push(`#${h}: 🦅 ${p.displayName} Eagle (${match.stakeSymbol}${amt})`);
          } else if (diff === -1 && activeTypes.has('birdie')) {
            const v = getVal('birdie');
            const amt = game.config.birdieStake !== undefined ? game.config.birdieStake : round2(v * stake);
            dots[p.id] += v;
            dollarValue[p.id] = round2(dollarValue[p.id] + amt);
            details.push(`#${h}: 🐦 ${p.displayName} Birdie (${match.stakeSymbol}${amt})`);
          } else if (diff >= 2 && activeTypes.has('double_plus')) {
            const v = getVal('double_plus');
            dots[p.id] += v;
            dollarValue[p.id] = round2(dollarValue[p.id] + v * stake);
          }
          if (entry.putts !== undefined && entry.putts >= 3 && activeTypes.has('three_putt')) {
            const v = getVal('three_putt');
            dots[p.id] += v;
            dollarValue[p.id] = round2(dollarValue[p.id] + v * stake);
          }
        }
      }

      // 2. Manual junk awards (respect toggle on/off via latest event for hole+player+type)
      const manualMap = new Map<string, { holeNumber: number; playerId: number; junkType: JunkType }>();
      for (const aw of parsed.junkAwards) {
        if (aw.holeNumber < startHole || aw.holeNumber > endHole) continue;
        if (!activeTypes.has(aw.junkType)) continue;
        const key = `${aw.holeNumber}:${aw.playerId}:${aw.junkType}`;
        if (aw.removed) manualMap.delete(key);
        else manualMap.set(key, aw);
      }

      for (const aw of manualMap.values()) {
        if (dots[aw.playerId] === undefined) continue;
        const def = JUNK_DEFINITIONS.find((d) => d.type === aw.junkType);
        if (mustMakePar && def?.requiresPar) {
          const entry = parsed.holeScores[aw.holeNumber]?.[aw.playerId];
          const par = getPar(aw.holeNumber, holeMeta);
          if (entry && entry.gross > par) continue; // Failed to make par -> greenie/sandy washed!
        }
        const v = getVal(aw.junkType);
        const amt = round2(v * stake);
        dots[aw.playerId] += v;
        dollarValue[aw.playerId] = round2(dollarValue[aw.playerId] + amt);
        const player = participants.find((p) => p.id === aw.playerId);
        details.push(
          `#${aw.holeNumber}: ${def?.emoji || '🎯'} ${player?.displayName} ${def?.label || aw.junkType} (${amt >= 0 ? '+' : '-'}${match.stakeSymbol}${Math.abs(amt)})`,
        );
      }

      const settled = settlePairwise(dollarValue, participants, 1);
      for (const p of participants) net[p.id] = settled[p.id] || 0;
      const leader = [...participants].sort((a, b) => dollarValue[b.id] - dollarValue[a.id])[0];

      return {
        gameId: game.id,
        gameType: game.gameType,
        name: game.name,
        isSideBet: true,
        parentGameId: game.parentGameId,
        statusBadge: leader ? `🎯 ${leader.displayName} (${dots[leader.id]} dots)` : 'Active',
        details,
        segments: [],
        netByPlayer: net,
        holeSwings,
        extra: { dotsByPlayer: dots, dollarValueByPlayer: dollarValue },
      };
    }
  }
}

function emptyEval(game: BetGame, net: Record<number, number>, badge: string): GameEvaluation {
  return {
    gameId: game.id,
    gameType: game.gameType,
    name: game.name,
    isSideBet: game.isSideBet,
    parentGameId: game.parentGameId,
    statusBadge: badge,
    details: [],
    segments: [],
    netByPlayer: net,
    holeSwings: {},
  };
}

// ── Throw-In Side Bets Underneath the Main Bet ──────────────────────────────

export function evaluateSideBets(
  match: BetMatch,
  parsed: ParsedMatchEvents,
): SideBetEvaluation[] {
  const holeMeta = match.holeMeta.length > 0 ? match.holeMeta : defaultHoleMeta(match.holesCount);
  const effHcp = computeEffectiveHandicaps(match.players, 'net', match.settings);

  return match.sideBets.map((sb) => evaluateSingleSideBet(sb, match, parsed, effHcp, holeMeta));
}

function evaluateSingleSideBet(
  sb: BetSideBet,
  match: BetMatch,
  parsed: ParsedMatchEvents,
  effHcp: Record<number, number>,
  holeMeta: HoleMeta[],
): SideBetEvaluation {
  const net = initNet(match.players);
  const holeLabel = sb.holeNumber
    ? `Hole #${sb.holeNumber}`
    : sb.startHole && sb.endHole
      ? `Holes ${sb.startHole}–${sb.endHole}`
      : 'Round';

  if (match.status === 'voided' || sb.status === 'cancelled' || sb.status === 'pushed') {
    const isVoided = match.status === 'voided' || sb.status === 'cancelled';
    return {
      sideBetId: sb.id,
      title: sb.title,
      kind: sb.kind,
      status: match.status === 'voided' ? 'cancelled' : sb.status,
      holeLabel,
      resolvedByAuto: false,
      winnerPlayerIds: [],
      summaryText: sb.status === 'pushed' && !isVoided ? 'Push (No payout)' : 'Voided ($0)',
      netByPlayer: net,
    };
  }

  const acceptedTakers = sb.takers.filter((t) => t.status === 'accepted');
  const participantIds = Array.from(
    new Set([sb.proposerPlayerId, ...acceptedTakers.map((t) => t.playerId)]),
  ).filter((id) => match.players.some((p) => p.id === id));

  let status: BetSideBet['status'] = sb.status;
  let winnerIds = [...(sb.winnerPlayerIds || [])];
  let resolvedByAuto = false;

  // Auto-resolve rules from scorecard!
  if (status === 'active' && sb.autoResolveRule && participantIds.length >= 2) {
    if (sb.autoResolveRule === 'hole_low' && sb.holeNumber) {
      const scores = participantIds
        .map((id) => ({ id, score: getEffectiveHoleScore(parsed, sb.holeNumber!, id, effHcp, holeMeta) }))
        .filter((x): x is { id: number; score: number } => x.score !== null);
      if (scores.length === participantIds.length) {
        const minS = Math.min(...scores.map((s) => s.score));
        const winners = scores.filter((s) => s.score === minS);
        if (winners.length === participantIds.length) {
          status = 'pushed';
        } else {
          status = 'resolved';
          winnerIds = winners.map((w) => w.id);
        }
        resolvedByAuto = true;
      }
    } else if (sb.autoResolveRule === 'stretch_low' && sb.startHole && sb.endHole) {
      const totals: Array<{ id: number; total: number; complete: boolean }> = participantIds.map((id) => {
        let total = 0;
        let count = 0;
        for (let h = sb.startHole!; h <= sb.endHole!; h++) {
          const s = getEffectiveHoleScore(parsed, h, id, effHcp, holeMeta);
          if (s !== null) {
            total += s;
            count++;
          }
        }
        return { id, total, complete: count === sb.endHole! - sb.startHole! + 1 };
      });
      if (totals.every((t) => t.complete)) {
        const minT = Math.min(...totals.map((t) => t.total));
        const winners = totals.filter((t) => t.total === minT);
        if (winners.length === participantIds.length) {
          status = 'pushed';
        } else {
          status = 'resolved';
          winnerIds = winners.map((w) => w.id);
        }
        resolvedByAuto = true;
      }
    } else if (sb.autoResolveRule === 'next_birdie') {
      const sHole = sb.startHole || sb.holeNumber || 1;
      const eHole = sb.endHole || match.holesCount;
      for (let h = sHole; h <= eHole; h++) {
        const par = getPar(h, holeMeta);
        const birdieIds = participantIds.filter((id) => {
          const entry = parsed.holeScores[h]?.[id];
          return entry && entry.gross <= par - 1;
        });
        if (birdieIds.length > 0) {
          status = 'resolved';
          winnerIds = birdieIds;
          resolvedByAuto = true;
          break;
        }
      }
    }
  }

  const mult = Math.max(1, sb.multiplier || 1);
  const oddsRatio = (sb.oddsNum || 1) / Math.max(1, sb.oddsDen || 1);

  if (status === 'resolved' && winnerIds.length > 0) {
    const isPropStyle = sb.kind === 'prop' || sb.kind === 'custom';
    if (isPropStyle && acceptedTakers.length > 0) {
      // Proposer vs each accepted taker with asymmetric odds (oddsNum:oddsDen)
      // If proposer wins: each taker pays proposer (stake * mult)
      // If taker wins: proposer pays each taker (stake * mult * oddsNum / oddsDen)
      const proposerWon = winnerIds.includes(sb.proposerPlayerId);
      for (const taker of acceptedTakers) {
        const baseStake = (taker.stake ?? sb.stake) * mult;
        if (proposerWon) {
          const amt = round2(baseStake);
          net[sb.proposerPlayerId] = round2((net[sb.proposerPlayerId] || 0) + amt);
          net[taker.playerId] = round2((net[taker.playerId] || 0) - amt);
        } else {
          const amt = round2(baseStake * oddsRatio);
          net[taker.playerId] = round2((net[taker.playerId] || 0) + amt);
          net[sb.proposerPlayerId] = round2((net[sb.proposerPlayerId] || 0) - amt);
        }
      }
    } else {
      // Pool contest (CTP, Long Drive, Hole Low, Stretch Low, Next Birdie)
      const losers = participantIds.filter((id) => !winnerIds.includes(id));
      if (losers.length > 0) {
        const unit = round2(sb.stake * mult);
        const totalPool = round2(losers.length * unit);
        const eachWinner = round2(totalPool / winnerIds.length);
        for (const w of winnerIds) net[w] = round2((net[w] || 0) + eachWinner);
        for (const l of losers) net[l] = round2((net[l] || 0) - unit);
      }
    }
  }

  const winnerNames = winnerIds
    .map((id) => match.players.find((p) => p.id === id)?.displayName || `#${id}`)
    .join(' & ');

  let summaryText = 'Active';
  if (status === 'proposed') summaryText = 'Waiting for takers';
  else if (status === 'pushed') summaryText = 'Push';
  else if (status === 'resolved') {
    summaryText = `Won by ${winnerNames}${resolvedByAuto ? ' (Auto)' : ''}`;
  }

  return {
    sideBetId: sb.id,
    title: sb.title,
    kind: sb.kind,
    status,
    holeLabel,
    resolvedByAuto,
    winnerPlayerIds: winnerIds,
    summaryText,
    netByPlayer: net,
  };
}
