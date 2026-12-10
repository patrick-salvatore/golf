import { describe, expect, it } from 'vitest';
import {
  computeEffectiveHandicaps,
  defaultHoleMeta,
  evaluateMatch,
  simplifyDebts,
  strokesOnHole,
  type BetMatch,
  type BetPlayer,
} from '../index';

function makePlayers(count: number, handicaps: number[] = []): BetPlayer[] {
  const names = ['Pat', 'Mike', 'Dave', 'Chris', 'Alex'];
  return Array.from({ length: count }, (_, i) => ({
    id: i + 1,
    displayName: names[i] || `P${i + 1}`,
    handicap: handicaps[i] ?? 0,
    teamId: count === 4 ? (i < 2 ? 'A' : 'B') : null,
    seatOrder: i,
  }));
}

function makeBaseMatch(overrides: Partial<BetMatch> = {}): BetMatch {
  return {
    id: 1,
    joinCode: 'ABC123',
    name: 'Test Match',
    courseName: 'Clubhouse Links',
    holesCount: 18,
    status: 'active',
    stakeUnit: 'dollars',
    stakeSymbol: '$',
    holeMeta: defaultHoleMeta(18),
    settings: { handicapAllowance: 1.0, offLowMan: false, maxDoubleMultiplier: 8 },
    players: makePlayers(2),
    games: [],
    sideBets: [],
    events: [],
    ...overrides,
  };
}

function scoreEvent(holeNumber: number, scores: Record<number, { gross: number; putts?: number }>) {
  return {
    clientEventId: `score-${holeNumber}-${Math.random()}`,
    holeNumber,
    eventType: 'hole_score' as const,
    payload: { scores },
  };
}

function assertZeroSum(net: Record<number, number>) {
  const total = Object.values(net).reduce((a, b) => a + b, 0);
  expect(Math.abs(total)).toBeLessThan(0.02);
}

describe('Handicap allocation', () => {
  it('allocates strokes across stroke indexes including >18 and plus handicaps', () => {
    const meta = defaultHoleMeta(18);
    // Hole 5 has stroke index 1; Hole 16 has stroke index 18
    expect(strokesOnHole(10, 5, meta)).toBe(1);
    expect(strokesOnHole(10, 16, meta)).toBe(0);
    expect(strokesOnHole(20, 5, meta)).toBe(2); // SI 1 gets 2 strokes for a 20 hcp
    expect(strokesOnHole(-2, 16, meta)).toBe(-1); // Plus 2 gives back on SI 18
  });

  it('supports off-the-low-man and allowance percentage', () => {
    const players = makePlayers(2, [10, 20]);
    const eff = computeEffectiveHandicaps(players, 'net', {
      handicapAllowance: 0.8,
      offLowMan: true,
    });
    expect(eff[1]).toBe(0);
    expect(eff[2]).toBe(8);
  });
});

describe('Nassau + Auto-Press + Manual Press + Double Down', () => {
  it('auto-presses at 2 down and settles front/back/overall + presses zero-sum', () => {
    const match = makeBaseMatch({
      players: makePlayers(2, [0, 0]),
      games: [
        {
          id: 10,
          gameType: 'nassau',
          name: 'Nassau',
          isSideBet: false,
          participantIds: [1, 2],
          startHole: 1,
          endHole: 18,
          config: { stake: 5, scoringMode: 'gross', autoPressAt: 2, maxPresses: 3 },
        },
      ],
      events: [
        // P1 wins holes 1 & 2 -> P1 is 2 UP -> Auto-Press starts on hole 3!
        scoreEvent(1, { 1: { gross: 3 }, 2: { gross: 4 } }),
        scoreEvent(2, { 1: { gross: 3 }, 2: { gross: 4 } }),
        // P2 wins holes 3 & 4 -> Front is now AS, Auto-Press (3-9) has P2 2 UP!
        scoreEvent(3, { 1: { gross: 5 }, 2: { gross: 4 } }),
        scoreEvent(4, { 1: { gross: 5 }, 2: { gross: 4 } }),
      ],
    });

    const res = evaluateMatch(match);
    const nassau = res.gameEvaluations[0];
    // Should have Front 9, Auto-Press (3-9) triggered on hole 2, Auto-Press (5-9) triggered on hole 4, Back 9, Overall 18
    const frontPresses = nassau.segments.filter((s) => s.isAutoPress);
    expect(frontPresses.length).toBeGreaterThanOrEqual(1);
    expect(frontPresses[0].startHole).toBe(3);
    // Front is AS (0), Overall is AS (0), Auto-Press (3-9) has P2 winning $5
    expect(res.combined.netByPlayer[2]).toBe(5);
    expect(res.combined.netByPlayer[1]).toBe(-5);
    assertZeroSum(res.combined.netByPlayer);
  });
  it('supports 10-10-20 Nassau (Front/Back/Overall split) and Per-Hole Nassau', () => {
    const events = [
      // P1 wins Front 9 (2 holes up on #1-#2), P2 wins Back 9 (1 hole up on #10), P1 wins Overall (1 UP)
      scoreEvent(1, { 1: { gross: 3 }, 2: { gross: 4 } }),
      scoreEvent(2, { 1: { gross: 3 }, 2: { gross: 4 } }),
      scoreEvent(10, { 1: { gross: 5 }, 2: { gross: 4 } }),
    ];

    const splitNassau = makeBaseMatch({
      players: makePlayers(2, [0, 0]),
      games: [
        {
          id: 11,
          gameType: 'nassau',
          name: '10-10-20 Nassau',
          isSideBet: false,
          participantIds: [1, 2],
          startHole: 1,
          endHole: 18,
          config: {
            stake: 10,
            frontStake: 10,
            backStake: 10,
            overallStake: 20,
            matchPayoutMode: 'flat',
            scoringMode: 'gross',
            autoPressAt: 0,
          },
        },
      ],
      events,
    });

    const splitRes = evaluateMatch(splitNassau);
    // Front: P1 +10, Back: P2 +10 (-10 for P1), Overall: P1 +20 => Net P1 = +20, P2 = -20
    expect(splitRes.combined.netByPlayer[1]).toBe(20);
    expect(splitRes.combined.netByPlayer[2]).toBe(-20);
    assertZeroSum(splitRes.combined.netByPlayer);

    const perHoleNassau = makeBaseMatch({
      players: makePlayers(2, [0, 0]),
      games: [
        {
          id: 12,
          gameType: 'nassau',
          name: 'Per-Hole Nassau',
          isSideBet: false,
          participantIds: [1, 2],
          startHole: 1,
          endHole: 18,
          config: {
            stake: 5,
            frontStake: 5,
            backStake: 5,
            overallStake: 10,
            matchPayoutMode: 'per_hole',
            scoringMode: 'gross',
            autoPressAt: 0,
          },
        },
      ],
      events,
    });

    const perHoleRes = evaluateMatch(perHoleNassau);
    // Front: P1 2 UP * $5 = +10; Back: P2 1 UP * $5 = -5; Overall: P1 1 UP * $10 = +10 => Net P1 = +15
    expect(perHoleRes.combined.netByPlayer[1]).toBe(15);
    expect(perHoleRes.combined.netByPlayer[2]).toBe(-15);
    assertZeroSum(perHoleRes.combined.netByPlayer);
  });
});

describe('Match Play close-out & Hammer fold', () => {
  it('detects early close-out and suggests Bye Match on remaining holes', () => {
    const events = [];
    for (let h = 1; h <= 6; h++) {
      events.push(scoreEvent(h, { 1: { gross: 3 }, 2: { gross: 5 } }));
    }
    const match = makeBaseMatch({
      holesCount: 9,
      holeMeta: defaultHoleMeta(9),
      players: makePlayers(2),
      games: [
        {
          id: 20,
          gameType: 'match_play',
          name: '9-Hole Match',
          isSideBet: false,
          participantIds: [1, 2],
          startHole: 1,
          endHole: 9,
          config: { stake: 10, scoringMode: 'gross', autoPressAt: 0 },
        },
      ],
      events,
    });

    const res = evaluateMatch(match);
    // After 5 holes P1 is 5 UP with 4 to play -> closed out on hole 5 (5&4)!
    expect(res.closeOutPrompt).toBeTruthy();
    expect(res.closeOutPrompt?.closedOutHole).toBe(5);
    expect(res.closeOutPrompt?.remainingStartHole).toBe(6);
    expect(res.combined.netByPlayer[1]).toBe(10);
    assertZeroSum(res.combined.netByPlayer);
  });

  it('supports both Total Match ($50 flat) and Per Hole ($5/hole + 2x Hammer) in Match Play', () => {
    const flatMatch = makeBaseMatch({
      holesCount: 9,
      players: makePlayers(2),
      games: [
        {
          id: 22,
          gameType: 'match_play',
          name: '$50 Total Match',
          isSideBet: false,
          participantIds: [1, 2],
          startHole: 1,
          endHole: 9,
          config: { stake: 50, scoringMode: 'gross', matchPayoutMode: 'flat', autoPressAt: 0 },
        },
      ],
      events: [
        scoreEvent(1, { 1: { gross: 3 }, 2: { gross: 4 } }),
        scoreEvent(2, { 1: { gross: 3 }, 2: { gross: 4 } }),
        scoreEvent(3, { 1: { gross: 3 }, 2: { gross: 4 } }),
      ],
    });

    const flatRes = evaluateMatch(flatMatch);
    expect(flatRes.combined.netByPlayer[1]).toBe(50);
    expect(flatRes.combined.netByPlayer[2]).toBe(-50);

    const perHoleMatch = makeBaseMatch({
      holesCount: 9,
      players: makePlayers(2),
      games: [
        {
          id: 23,
          gameType: 'match_play',
          name: '$5/Hole Match',
          isSideBet: false,
          participantIds: [1, 2],
          startHole: 1,
          endHole: 9,
          config: { stake: 5, scoringMode: 'gross', matchPayoutMode: 'per_hole', autoPressAt: 0 },
        },
      ],
      events: [
        scoreEvent(1, { 1: { gross: 3 }, 2: { gross: 4 } }), // +1 * $5 = $5
        scoreEvent(2, { 1: { gross: 3 }, 2: { gross: 4 } }), // +1 * $5 = $5
        {
          clientEventId: 'hm-throw-3',
          holeNumber: 3,
          eventType: 'hammer_throw',
          actorPlayerId: 1,
          payload: { gameId: 23, holeNumber: 3, proposedMultiplier: 2 },
        },
        {
          clientEventId: 'hm-acc-3',
          holeNumber: 3,
          eventType: 'hammer_response',
          actorPlayerId: 2,
          payload: { gameId: 23, holeNumber: 3, accepted: true },
        },
        scoreEvent(3, { 1: { gross: 3 }, 2: { gross: 4 } }), // +2 * $5 = $10 (Hammer accepted!)
      ],
    });

    const perHoleRes = evaluateMatch(perHoleMatch);
    expect(perHoleRes.combined.netByPlayer[1]).toBe(20);
    expect(perHoleRes.combined.netByPlayer[2]).toBe(-20);
    assertZeroSum(perHoleRes.combined.netByPlayer);
  });

  it('handles Hammer throw and fold conceding the hole', () => {
    const match = makeBaseMatch({
      holesCount: 9,
      players: makePlayers(2),
      games: [
        {
          id: 21,
          gameType: 'match_play',
          name: 'Hammer Match',
          isSideBet: false,
          participantIds: [1, 2],
          startHole: 1,
          endHole: 9,
          config: { stake: 10, scoringMode: 'gross', autoPressAt: 0 },
        },
      ],
      events: [
        {
          clientEventId: 'h1',
          holeNumber: 1,
          eventType: 'hammer_throw',
          actorPlayerId: 1,
          payload: { gameId: 21, holeNumber: 1, proposedMultiplier: 2 },
        },
        {
          clientEventId: 'h2',
          holeNumber: 1,
          eventType: 'hammer_response',
          actorPlayerId: 2,
          payload: { gameId: 21, holeNumber: 1, accepted: false, foldedBySide: '2' },
        },
      ],
    });

    const res = evaluateMatch(match);
    expect(res.activeHammer).toBeNull();
    expect(res.combined.netByPlayer[1]).toBe(10);
    expect(res.combined.netByPlayer[2]).toBe(-10);
  });
});

describe('Skins, Wolf, Vegas, Nines, Snake, Junk', () => {
  it('carries over tied skins and awards full pot on outright win', () => {
    const match = makeBaseMatch({
      players: makePlayers(3),
      games: [
        {
          id: 30,
          gameType: 'skins',
          name: 'Skins',
          isSideBet: false,
          participantIds: [1, 2, 3],
          startHole: 1,
          endHole: 18,
          config: { stake: 2, scoringMode: 'gross', carryovers: true },
        },
      ],
      events: [
        scoreEvent(1, { 1: { gross: 4 }, 2: { gross: 4 }, 3: { gross: 5 } }), // tie -> carry 1
        scoreEvent(2, { 1: { gross: 3 }, 2: { gross: 4 }, 3: { gross: 4 } }), // P1 wins 2 skins!
      ],
    });

    const res = evaluateMatch(match);
    // 2 skins * $2 = $4 from each of 2 others => P1 gets +$8
    expect(res.combined.netByPlayer[1]).toBe(8);
    expect(res.combined.netByPlayer[2]).toBe(-4);
    expect(res.combined.netByPlayer[3]).toBe(-4);
    assertZeroSum(res.combined.netByPlayer);
  });

  it('evaluates Blind Wolf (3x) zero-sum', () => {
    const match = makeBaseMatch({
      players: makePlayers(4),
      games: [
        {
          id: 40,
          gameType: 'wolf',
          name: 'Wolf',
          isSideBet: false,
          participantIds: [1, 2, 3, 4],
          startHole: 1,
          endHole: 18,
          config: { stake: 2, scoringMode: 'gross', blindWolfMultiplier: 3 },
        },
      ],
      events: [
        {
          clientEventId: 'w1',
          holeNumber: 1,
          eventType: 'wolf_pick',
          actorPlayerId: 1,
          payload: { gameId: 40, holeNumber: 1, wolfPlayerId: 1, mode: 'blind' },
        },
        scoreEvent(1, { 1: { gross: 3 }, 2: { gross: 4 }, 3: { gross: 4 }, 4: { gross: 5 } }),
      ],
    });

    const res = evaluateMatch(match);
    // Blind wolf 3x * $2 = $6 from each of 3 opponents => +$18 for P1
    expect(res.combined.netByPlayer[1]).toBe(18);
    expect(res.combined.netByPlayer[2]).toBe(-6);
    assertZeroSum(res.combined.netByPlayer);
  });

  it('applies Birdie Flip in Las Vegas (45 -> 54)', () => {
    const match = makeBaseMatch({
      players: makePlayers(4),
      games: [
        {
          id: 50,
          gameType: 'vegas',
          name: 'Vegas',
          isSideBet: false,
          participantIds: [1, 2, 3, 4],
          startHole: 1,
          endHole: 18,
          config: { stake: 1, scoringMode: 'gross', teamMode: true, birdieFlip: true },
        },
      ],
      events: [
        // Hole 1 is par 4. Team A (1,2) shoots 3 & 5 = 35 (has birdie!). Team B (3,4) shoots 4 & 5 = 45 -> flipped to 54!
        // Spread = 54 - 35 = 19 points -> +19 each for Team A, -19 each for Team B
        scoreEvent(1, { 1: { gross: 3 }, 2: { gross: 5 }, 3: { gross: 4 }, 4: { gross: 5 } }),
      ],
    });

    const res = evaluateMatch(match);
    expect(res.combined.netByPlayer[1]).toBe(19);
    expect(res.combined.netByPlayer[2]).toBe(19);
    expect(res.combined.netByPlayer[3]).toBe(-19);
    expect(res.combined.netByPlayer[4]).toBe(-19);
    assertZeroSum(res.combined.netByPlayer);
  });

  it('applies custom Birdie and Eagle dollar denominations in Skins and Junk', () => {
    const match = makeBaseMatch({
      players: makePlayers(3),
      games: [
        {
          id: 70,
          gameType: 'skins',
          name: 'Skins w/ Birdie & Eagle Payouts',
          isSideBet: false,
          participantIds: [1, 2, 3],
          startHole: 1,
          endHole: 18,
          config: { stake: 2, birdieStake: 5, eagleStake: 10, scoringMode: 'gross', carryovers: true },
        },
        {
          id: 71,
          gameType: 'junk',
          name: 'Junk w/ Birdie & Eagle Payouts',
          isSideBet: true,
          participantIds: [1, 2, 3],
          startHole: 1,
          endHole: 18,
          config: {
            stake: 1,
            birdieStake: 5,
            eagleStake: 10,
            junkTypes: ['birdie', 'eagle', 'sandy'],
          },
        },
      ],
      events: [
        // Hole 1 (Par 4): P1 shoots Birdie (3) -> wins Skin at $5/each (+$10) AND Junk Birdie ($5 vs each = +$10)
        scoreEvent(1, { 1: { gross: 3 }, 2: { gross: 4 }, 3: { gross: 4 } }),
        // Hole 4 (Par 5): P2 shoots Eagle (3) -> wins Skin at $10/each (+$20) AND Junk Eagle ($10 vs each = +$20)
        scoreEvent(4, { 1: { gross: 5 }, 2: { gross: 3 }, 3: { gross: 5 } }),
        // P3 makes a Sandy on Hole 4 (+$1 vs each = +$2)
        {
          clientEventId: 'sandy-4',
          holeNumber: 4,
          eventType: 'junk_award',
          actorPlayerId: 3,
          payload: { holeNumber: 4, playerId: 3, junkType: 'sandy' },
        },
      ],
    });

    const res = evaluateMatch(match);
    const skins = res.gameEvaluations.find((g) => g.gameType === 'skins')!;
    const junk = res.gameEvaluations.find((g) => g.gameType === 'junk')!;

    // Skins: P1 (+10 - 10 = 0), P2 (-5 + 20 = +15), P3 (-5 - 10 = -15)
    expect(skins.netByPlayer[1]).toBe(0);
    expect(skins.netByPlayer[2]).toBe(15);
    expect(skins.netByPlayer[3]).toBe(-15);
    assertZeroSum(skins.netByPlayer);

    // Junk pairwise on dollar totals [P1: $5, P2: $10, P3: $1]:
    // P1: (5-10) + (5-1) = -1; P2: (10-5) + (10-1) = +14; P3: (1-5) + (1-10) = -13
    expect(junk.netByPlayer[1]).toBe(-1);
    expect(junk.netByPlayer[2]).toBe(14);
    expect(junk.netByPlayer[3]).toBe(-13);
    assertZeroSum(junk.netByPlayer);
  });

  it('evaluates Escalating Snake and Junk with Greenie must-make-par', () => {
    const match = makeBaseMatch({
      players: makePlayers(3),
      games: [
        {
          id: 60,
          gameType: 'snake',
          name: 'Snake',
          isSideBet: true,
          participantIds: [1, 2, 3],
          startHole: 1,
          endHole: 18,
          config: { stake: 5, snakeMode: 'escalating' },
        },
        {
          id: 61,
          gameType: 'junk',
          name: 'Junk',
          isSideBet: true,
          participantIds: [1, 2, 3],
          startHole: 1,
          endHole: 18,
          config: { stake: 1, junkMustMakePar: true, junkTypes: ['birdie', 'greenie'] },
        },
      ],
      events: [
        scoreEvent(1, {
          1: { gross: 3, putts: 1 }, // birdie (+1 dot)
          2: { gross: 5, putts: 3 }, // 3-putt #1 -> Snake moves to P2
          3: { gross: 4, putts: 2 },
        }),
        scoreEvent(3, {
          // Hole 3 is Par 3
          1: { gross: 4, putts: 3 }, // bogey + 3-putt #2 -> Snake moves to P1 (escalating = 2 * $5 = $10 each!), Greenie washed because bogey!
          2: { gross: 3, putts: 2 },
          3: { gross: 3, putts: 2 },
        }),
        {
          clientEventId: 'j1',
          holeNumber: 3,
          eventType: 'junk_award',
          actorPlayerId: 1,
          payload: { holeNumber: 3, playerId: 1, junkType: 'greenie' },
        },
      ],
    });

    const res = evaluateMatch(match);
    const snake = res.gameEvaluations.find((g) => g.gameType === 'snake')!;
    const junk = res.gameEvaluations.find((g) => g.gameType === 'junk')!;
    expect(snake.extra?.snakeHolderId).toBe(1);
    expect(snake.netByPlayer[1]).toBe(-20); // $10 to P2 and $10 to P3
    // P1 only gets birdie dot (+1), greenie on #3 was washed due to bogey!
    expect(junk.extra?.dotsByPlayer[1]).toBe(1);
    assertZeroSum(res.combined.netByPlayer);
  });
});

describe('Throw-In Side Bets Underneath the Main Bet & Debt Simplification', () => {
  it('separates Main Only vs Side Only ledgers, supports asymmetric odds & auto-resolving Next Birdie', () => {
    const match = makeBaseMatch({
      players: makePlayers(4),
      games: [
        // Main bet: 4-man Skins
        {
          id: 100,
          gameType: 'skins',
          name: 'Main Skins',
          isSideBet: false,
          participantIds: [1, 2, 3, 4],
          startHole: 1,
          endHole: 18,
          config: { stake: 2, scoringMode: 'gross', carryovers: true },
        },
        // Underlying sub-match: 1v1 Match Play between P1 & P3 underneath Main Skins!
        {
          id: 101,
          gameType: 'match_play',
          name: 'Pat vs Dave 1v1 Side Match',
          isSideBet: true,
          parentGameId: 100,
          participantIds: [1, 3],
          startHole: 1,
          endHole: 9,
          config: { stake: 5, scoringMode: 'gross', autoPressAt: 0 },
        },
      ],
      sideBets: [
        // Instant Prop with 3:1 odds and 2x double down!
        {
          id: 201,
          parentGameId: 100,
          holeNumber: 1,
          kind: 'prop',
          title: 'Dave sinks 20-footer',
          proposerPlayerId: 1,
          takers: [{ playerId: 3, side: 'against', status: 'accepted' }],
          stake: 5,
          oddsNum: 3,
          oddsDen: 1,
          multiplier: 2, // doubled! 5 * 2 * (3/1) = 30 paid by proposer if taker wins!
          status: 'resolved',
          winnerPlayerIds: [3],
        },
        // Auto-resolving Next Birdie contest!
        {
          id: 202,
          parentGameId: 100,
          startHole: 1,
          endHole: 18,
          kind: 'next_birdie',
          title: 'First Birdie of the Day',
          proposerPlayerId: 1,
          takers: [
            { playerId: 2, side: 'against', status: 'accepted' },
            { playerId: 4, side: 'against', status: 'accepted' },
          ],
          stake: 5,
          oddsNum: 1,
          oddsDen: 1,
          multiplier: 1,
          autoResolveRule: 'next_birdie',
          status: 'active',
          winnerPlayerIds: [],
        },
      ],
      events: [
        // Hole 1 (Par 4): P2 makes birdie (3)! Wins Main Skin (+$6) AND auto-wins First Birdie (+$10 from P1 & P4)!
        // P1 shoots 4, P3 shoots 5 -> P1 leads 1v1 Side Match (+$5 vs P3).
        scoreEvent(1, { 1: { gross: 4 }, 2: { gross: 3 }, 3: { gross: 5 }, 4: { gross: 4 } }),
      ],
    });

    const res = evaluateMatch(match);

    // Main Only: P2 won 1 skin ($2 from 3 others = +$6)
    expect(res.mainOnly.netByPlayer[2]).toBe(6);
    expect(res.mainOnly.netByPlayer[1]).toBe(-2);
    assertZeroSum(res.mainOnly.netByPlayer);

    // Side Only:
    // - Sub-match 1v1: P1 +5, P3 -5
    // - Prop (3:1 @ 2x): P3 won +30, P1 -30
    // - Next Birdie (auto-resolved!): P2 won +10, P1 -5, P4 -5
    const nextBirdieEval = res.sideBetEvaluations.find((s) => s.sideBetId === 202)!;
    expect(nextBirdieEval.status).toBe('resolved');
    expect(nextBirdieEval.resolvedByAuto).toBe(true);
    expect(nextBirdieEval.winnerPlayerIds).toEqual([2]);

    expect(res.sideOnly.netByPlayer[1]).toBe(-30); // +5 - 30 - 5
    expect(res.sideOnly.netByPlayer[2]).toBe(10);
    expect(res.sideOnly.netByPlayer[3]).toBe(25); // -5 + 30
    expect(res.sideOnly.netByPlayer[4]).toBe(-5);
    assertZeroSum(res.sideOnly.netByPlayer);

    // Combined zero-sum and minimized transfers!
    assertZeroSum(res.combined.netByPlayer);
    expect(res.combined.transfers.length).toBeLessThanOrEqual(3);
  });

  it('re-evaluates Birdies, Eagles, Skins payouts & Stableford dynamically when hole par changes', () => {
    // Player 1 shoots 4 on Hole 1, Player 2 shoots 5 on Hole 1
    const baseEvents = [scoreEvent(1, { 1: { gross: 4 }, 2: { gross: 5 } })];
    const baseGames = [
      {
        id: 80,
        gameType: 'skins' as const,
        name: 'Skins',
        isSideBet: false,
        participantIds: [1, 2],
        startHole: 1,
        endHole: 18,
        config: { stake: 2, birdieStake: 5, scoringMode: 'gross' as const, carryovers: true },
      },
      {
        id: 81,
        gameType: 'junk' as const,
        name: 'Junk',
        isSideBet: true,
        participantIds: [1, 2],
        startHole: 1,
        endHole: 18,
        config: { stake: 1, birdieStake: 5, junkTypes: ['birdie' as const] },
      },
    ];

    // When Hole 1 is Par 4: P1's 4 is Par -> regular $2 skin, 0 birdie junk
    const par4Match = makeBaseMatch({
      players: makePlayers(2),
      holeMeta: [{ holeNumber: 1, par: 4, handicap: 1 }],
      games: baseGames,
      events: baseEvents,
    });
    const resPar4 = evaluateMatch(par4Match);
    expect(resPar4.mainOnly.netByPlayer[1]).toBe(2);
    expect(resPar4.sideOnly.netByPlayer[1]).toBe(0);

    // Dynamically change Hole 1 to Par 5: P1's 4 is now a Birdie -> $5 birdie skin + $5 birdie junk!
    const par5Match = {
      ...par4Match,
      holeMeta: [{ holeNumber: 1, par: 5, handicap: 1 }],
    };
    const resPar5 = evaluateMatch(par5Match);
    expect(resPar5.mainOnly.netByPlayer[1]).toBe(5);
    expect(resPar5.sideOnly.netByPlayer[1]).toBe(5);
    assertZeroSum(resPar5.combined.netByPlayer);
  });

  it('clears the slate ($0) when a single game or whole match is voided', () => {
    const events = [scoreEvent(1, { 1: { gross: 3 }, 2: { gross: 5 } })];
    const match = makeBaseMatch({
      players: makePlayers(2),
      games: [
        {
          id: 90,
          gameType: 'match_play',
          name: 'Main Match',
          isSideBet: false,
          participantIds: [1, 2],
          startHole: 1,
          endHole: 18,
          config: { stake: 50, scoringMode: 'gross', matchPayoutMode: 'flat', autoPressAt: 0 },
        },
        {
          id: 91,
          gameType: 'skins',
          name: 'Voided Skins',
          isSideBet: false,
          participantIds: [1, 2],
          startHole: 1,
          endHole: 18,
          config: { stake: 10, scoringMode: 'gross', carryovers: true },
          voidedAt: '2026-12-09T12:00:00Z',
          voidReason: 'Wrong stakes',
        },
      ],
      events,
    });

    // Single voided game pays $0 while Main Match still counts ($50)
    const partialRes = evaluateMatch(match);
    expect(partialRes.combined.netByPlayer[1]).toBe(50);
    expect(partialRes.combined.netByPlayer[2]).toBe(-50);
    const voidedSkins = partialRes.gameEvaluations.find((g) => g.gameId === 91)!;
    expect(voidedSkins.statusBadge).toContain('Voided');
    expect(voidedSkins.netByPlayer[1]).toBe(0);

    // Voiding the entire match wipes ALL games to $0 for everyone!
    const voidedMatch = { ...match, status: 'voided' as const, voidReason: 'Rainout' };
    const voidedRes = evaluateMatch(voidedMatch);
    expect(voidedRes.combined.netByPlayer[1]).toBe(0);
    expect(voidedRes.combined.netByPlayer[2]).toBe(0);
  });

  it('minimizes debt transfers accurately', () => {
    const transfers = simplifyDebts({ 1: -15, 2: -5, 3: 12, 4: 8 });
    expect(transfers).toEqual([
      { fromPlayerId: 1, toPlayerId: 3, amount: 12 },
      { fromPlayerId: 1, toPlayerId: 4, amount: 3 },
      { fromPlayerId: 2, toPlayerId: 4, amount: 5 },
    ]);
  });
});
