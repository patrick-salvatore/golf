import { formatAmount, formatUnsignedAmount } from './catalog';
import {
  evaluateGame,
  evaluateSideBets,
  parseMatchEvents,
  round2,
} from './evaluators';
import type {
  AwardBadge,
  BetMatch,
  BetPlayer,
  LedgerSummary,
  MatchEvaluationResult,
  Transfer,
} from './types';

/**
 * Greedy minimum-transfer debt simplification.
 * Guarantees total transfers are minimized while exactly settling every player's net balance.
 */
export function simplifyDebts(netByPlayer: Record<number, number>): Transfer[] {
  const debtors: Array<{ id: number; amount: number }> = [];
  const creditors: Array<{ id: number; amount: number }> = [];

  for (const [idStr, raw] of Object.entries(netByPlayer)) {
    const amt = round2(raw);
    const id = Number(idStr);
    if (amt < -0.005) debtors.push({ id, amount: Math.abs(amt) });
    else if (amt > 0.005) creditors.push({ id, amount: amt });
  }

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const transfers: Transfer[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const pay = round2(Math.min(d.amount, c.amount));
    if (pay >= 0.01) {
      transfers.push({ fromPlayerId: d.id, toPlayerId: c.id, amount: pay });
    }
    d.amount = round2(d.amount - pay);
    c.amount = round2(c.amount - pay);
    if (d.amount < 0.01) i++;
    if (c.amount < 0.01) j++;
  }

  return transfers;
}

function buildLedger(
  players: BetPlayer[],
  netByPlayer: Record<number, number>,
): LedgerSummary {
  const normalized: Record<number, number> = {};
  for (const p of players) {
    normalized[p.id] = round2(netByPlayer[p.id] || 0);
  }
  return {
    netByPlayer: normalized,
    transfers: simplifyDebts(normalized),
  };
}

export function evaluateMatch(match: BetMatch): MatchEvaluationResult {
  const parsed = parseMatchEvents(match.events || []);

  const holesCompleted = Object.keys(parsed.holeScores).filter((h) => {
    const row = parsed.holeScores[Number(h)];
    return row && Object.keys(row).length > 0;
  }).length;

  const gameEvaluations = match.games.map((g) => evaluateGame(g, match, parsed));
  const sideBetEvaluations = evaluateSideBets(match, parsed);

  const mainNet: Record<number, number> = {};
  const sideNet: Record<number, number> = {};
  const combinedNet: Record<number, number> = {};

  for (const p of match.players) {
    mainNet[p.id] = 0;
    sideNet[p.id] = 0;
    combinedNet[p.id] = 0;
  }

  for (const ge of gameEvaluations) {
    for (const p of match.players) {
      const amt = ge.netByPlayer[p.id] || 0;
      if (ge.isSideBet) sideNet[p.id] = round2(sideNet[p.id] + amt);
      else mainNet[p.id] = round2(mainNet[p.id] + amt);
      combinedNet[p.id] = round2(combinedNet[p.id] + amt);
    }
  }

  for (const sbe of sideBetEvaluations) {
    for (const p of match.players) {
      const amt = sbe.netByPlayer[p.id] || 0;
      sideNet[p.id] = round2(sideNet[p.id] + amt);
      combinedNet[p.id] = round2(combinedNet[p.id] + amt);
    }
  }

  const combined = buildLedger(match.players, combinedNet);
  const mainOnly = buildLedger(match.players, mainNet);
  const sideOnly = buildLedger(match.players, sideNet);

  // Check active pending hammer
  let activeHammer: MatchEvaluationResult['activeHammer'] = null;
  for (const h of Object.values(parsed.hammers)) {
    if (h.pending && h.proposedMultiplier) {
      activeHammer = {
        gameId: h.gameId,
        holeNumber: h.holeNumber,
        thrownByPlayerId: h.thrownByPlayerId,
        currentMultiplier: h.multiplier,
        proposedMultiplier: h.proposedMultiplier,
        clientEventId: h.clientEventId || '',
      };
      break;
    }
  }

  // Check early close-out prompt (e.g. Match Play closed out early and no Bye match added yet)
  let closeOutPrompt: MatchEvaluationResult['closeOutPrompt'] = null;
  for (const ge of gameEvaluations) {
    const sug = ge.extra?.closeOutSuggestion;
    if (sug) {
      const alreadyHasBye = match.games.some(
        (g) => g.isSideBet && g.parentGameId === ge.gameId && g.startHole === sug.remainingStartHole,
      );
      if (!alreadyHasBye) {
        closeOutPrompt = sug;
        break;
      }
    }
  }

  // Build Live Drama Feed
  const playerName = (id?: number | null) =>
    match.players.find((p) => p.id === id)?.displayName || 'Player';

  const dramaFeed: MatchEvaluationResult['dramaFeed'] = [];
  for (const ev of match.events || []) {
    const p = ev.payload || {};
    if (ev.eventType === 'press') {
      dramaFeed.push({
        id: ev.clientEventId,
        holeNumber: ev.holeNumber,
        icon: '⚡',
        text: `${playerName(ev.actorPlayerId)} called a ${p.isAirPress ? 'Air Press' : 'Press'} on Hole #${ev.holeNumber || p.startHole}!`,
        timestamp: ev.insertedAt,
      });
    } else if (ev.eventType === 'double') {
      dramaFeed.push({
        id: ev.clientEventId,
        holeNumber: ev.holeNumber,
        icon: '🔥',
        text: `${playerName(ev.actorPlayerId)} Doubled Down (${p.factor || 2}x) from Hole #${p.startHole || ev.holeNumber}!`,
        timestamp: ev.insertedAt,
      });
    } else if (ev.eventType === 'hammer_throw') {
      dramaFeed.push({
        id: ev.clientEventId,
        holeNumber: ev.holeNumber,
        icon: '🔨',
        text: `${playerName(ev.actorPlayerId)} threw the HAMMER (${p.proposedMultiplier || 2}x) on Hole #${ev.holeNumber}!`,
        timestamp: ev.insertedAt,
      });
    } else if (ev.eventType === 'hammer_response') {
      dramaFeed.push({
        id: ev.clientEventId,
        holeNumber: ev.holeNumber,
        icon: p.accepted ? '💪' : '🏳️',
        text: p.accepted
          ? `${playerName(ev.actorPlayerId)} ACCEPTED the Hammer on #${ev.holeNumber}!`
          : `${playerName(ev.actorPlayerId)} FOLDED to the Hammer on #${ev.holeNumber}!`,
        timestamp: ev.insertedAt,
      });
    } else if (ev.eventType === 'wolf_pick') {
      const modeText =
        p.mode === 'blind'
          ? 'went BLIND WOLF (3x)!'
          : p.mode === 'lone'
            ? 'went LONE WOLF (2x)!'
            : p.mode === 'pig'
              ? 'got PIGGED!'
              : `picked ${playerName(p.partnerPlayerId)} as partner`;
      dramaFeed.push({
        id: ev.clientEventId,
        holeNumber: ev.holeNumber,
        icon: '🐺',
        text: `${playerName(p.wolfPlayerId)} ${modeText} on #${ev.holeNumber}`,
        timestamp: ev.insertedAt,
      });
    } else if (ev.eventType === 'match_extend') {
      dramaFeed.push({
        id: ev.clientEventId,
        holeNumber: ev.holeNumber,
        icon: '➕',
        text: `Match extended (${p.extension_type || 'extra holes'})!`,
        timestamp: ev.insertedAt,
      });
    }
  }

  for (const sb of match.sideBets || []) {
    dramaFeed.push({
      id: `sb-${sb.id}`,
      holeNumber: sb.holeNumber ?? sb.startHole,
      icon: '🎲',
      text: `${playerName(sb.proposerPlayerId)} threw side bet: "${sb.title}" (${formatUnsignedAmount(sb.stake, match.stakeSymbol)}${sb.oddsNum !== 1 || sb.oddsDen !== 1 ? ` @ ${sb.oddsNum}:${sb.oddsDen}` : ''})`,
      timestamp: sb.insertedAt,
    });
  }

  // Superlative Awards
  const awards: AwardBadge[] = [];
  const sortedByNet = [...match.players].sort(
    (a, b) => (combined.netByPlayer[b.id] || 0) - (combined.netByPlayer[a.id] || 0),
  );
  if (sortedByNet.length > 0 && (combined.netByPlayer[sortedByNet[0].id] || 0) > 0) {
    const w = sortedByNet[0];
    awards.push({
      id: 'big-winner',
      emoji: '🏆',
      title: 'Big Winner',
      playerId: w.id,
      playerName: w.displayName,
      subtitle: formatAmount(combined.netByPlayer[w.id], match.stakeSymbol),
    });
  }

  // Side Hustler (best on side bets underneath main bet)
  const sortedBySide = [...match.players].sort(
    (a, b) => (sideOnly.netByPlayer[b.id] || 0) - (sideOnly.netByPlayer[a.id] || 0),
  );
  if (sortedBySide.length > 0 && (sideOnly.netByPlayer[sortedBySide[0].id] || 0) > 0) {
    const sh = sortedBySide[0];
    awards.push({
      id: 'side-hustler',
      emoji: '🎲',
      title: 'Side Hustler',
      playerId: sh.id,
      playerName: sh.displayName,
      subtitle: `${formatAmount(sideOnly.netByPlayer[sh.id], match.stakeSymbol)} in side action`,
    });
  }

  // Snake Victim
  const snakeEval = gameEvaluations.find((g) => g.gameType === 'snake');
  if (snakeEval?.extra?.snakeHolderId) {
    const victim = match.players.find((p) => p.id === snakeEval.extra!.snakeHolderId);
    if (victim) {
      awards.push({
        id: 'snake-victim',
        emoji: '🐍',
        title: 'Snake Victim',
        playerId: victim.id,
        playerName: victim.displayName,
        subtitle: `Held the Snake (${snakeEval.extra.threePuttCount} group 3-putts)`,
      });
    }
  }

  // Junk Collector
  const junkEval = gameEvaluations.find((g) => g.gameType === 'junk');
  if (junkEval?.extra?.dotsByPlayer) {
    const dotsMap = junkEval.extra.dotsByPlayer as Record<number, number>;
    const topJunk = [...match.players].sort((a, b) => (dotsMap[b.id] || 0) - (dotsMap[a.id] || 0))[0];
    if (topJunk && (dotsMap[topJunk.id] || 0) > 0) {
      awards.push({
        id: 'junk-collector',
        emoji: '🎯',
        title: 'Junk Collector',
        playerId: topJunk.id,
        playerName: topJunk.displayName,
        subtitle: `${dotsMap[topJunk.id]} dots earned`,
      });
    }
  }

  // Press King
  const pressCounts: Record<number, number> = {};
  for (const ev of match.events || []) {
    if ((ev.eventType === 'press' || ev.eventType === 'double' || ev.eventType === 'hammer_throw') && ev.actorPlayerId) {
      pressCounts[ev.actorPlayerId] = (pressCounts[ev.actorPlayerId] || 0) + 1;
    }
  }
  const topPresser = [...match.players].sort((a, b) => (pressCounts[b.id] || 0) - (pressCounts[a.id] || 0))[0];
  if (topPresser && (pressCounts[topPresser.id] || 0) > 0) {
    awards.push({
      id: 'press-king',
      emoji: '🔥',
      title: 'Action Junkie',
      playerId: topPresser.id,
      playerName: topPresser.displayName,
      subtitle: `${pressCounts[topPresser.id]} press/double/hammer calls`,
    });
  }

  return {
    holesCompleted,
    holeScores: parsed.holeScores,
    gameEvaluations,
    sideBetEvaluations,
    combined,
    mainOnly,
    sideOnly,
    awards,
    dramaFeed: dramaFeed.reverse(),
    activeHammer,
    closeOutPrompt,
  };
}

export function formatShareableSummary(
  match: BetMatch,
  result: MatchEvaluationResult,
): string {
  const sym = match.stakeSymbol;
  const lines: string[] = [
    `⛳ CLUBHOUSE TALLY — ${match.name}`,
    match.courseName
      ? `📍 ${match.courseName} (${result.holesCompleted}/${match.holesCount} holes)`
      : `⛳ ${result.holesCompleted}/${match.holesCount} holes`,
    '',
    '📊 NET STANDINGS:',
  ];

  const sorted = [...match.players].sort(
    (a, b) => (result.combined.netByPlayer[b.id] || 0) - (result.combined.netByPlayer[a.id] || 0),
  );
  for (const p of sorted) {
    const amt = result.combined.netByPlayer[p.id] || 0;
    lines.push(`  • ${p.displayName}: ${formatAmount(amt, sym)}`);
  }

  if (result.combined.transfers.length > 0) {
    lines.push('', '🤝 SETTLE UP (Friendly Tally):');
    for (const t of result.combined.transfers) {
      const from = match.players.find((p) => p.id === t.fromPlayerId)?.displayName || 'Player';
      const to = match.players.find((p) => p.id === t.toPlayerId)?.displayName || 'Player';
      lines.push(`  → ${from} owes ${to}: ${formatUnsignedAmount(t.amount, sym)}`);
    }
  } else {
    lines.push('', '🤝 All Square — Nobody owes anything!');
  }

  if (result.awards.length > 0) {
    lines.push('', '🏅 AWARDS:');
    for (const a of result.awards) {
      lines.push(`  ${a.emoji} ${a.title}: ${a.playerName} (${a.subtitle})`);
    }
  }

  return lines.join('\n');
}
