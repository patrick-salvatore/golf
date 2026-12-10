import type { GameConfig, GameType, JunkType } from './types';

export interface GameCatalogItem {
  type: GameType;
  name: string;
  shortName: string;
  category: 'match' | 'pot' | 'rotating' | 'team' | 'points' | 'side';
  wave: 1 | 2;
  minPlayers: number;
  maxPlayers: number;
  requiresTeams?: boolean;
  supportsPress: boolean;
  supportsDouble: boolean;
  supportsHammer: boolean;
  tagline: string;
  howToPlay: string;
  scoringBreakdown?: Array<{ label: string; detail: string }>;
  proTip: string;
  defaultConfig: GameConfig;
}

export const GAME_CATALOG: GameCatalogItem[] = [
  {
    type: 'nassau',
    name: 'Nassau',
    shortName: 'Nassau',
    category: 'match',
    wave: 1,
    minPlayers: 2,
    maxPlayers: 4,
    supportsPress: true,
    supportsDouble: true,
    supportsHammer: true,
    tagline: '3 bets in 1: Front 9, Back 9 & Overall 18 (e.g. 10-10-20 or Per Hole).',
    howToPlay:
      'The king of golf bets. Play three separate matches in a single round — Front 9, Back 9, and Overall 18 — with customizable stakes (such as $10 Front, $10 Back, $20 Overall) or Per-Hole payouts. Trailing side can press or auto-press.',
    proTip: 'Play 10-10-20 with Auto-Press at 2 Down for classic weekend Nassau drama.',
    defaultConfig: {
      stake: 10,
      frontStake: 10,
      backStake: 10,
      overallStake: 20,
      matchPayoutMode: 'flat',
      scoringMode: 'net',
      nassauFormat: 'match',
      autoPressAt: 2,
      maxPresses: 3,
      allowLastHolePress: true,
    },
  },
  {
    type: 'match_play',
    name: 'Match Play',
    shortName: 'Match Play',
    category: 'match',
    wave: 1,
    minPlayers: 2,
    maxPlayers: 4,
    supportsPress: true,
    supportsDouble: true,
    supportsHammer: true,
    tagline: 'Head-to-head or 2v2 duel — set a Total Match stake ($50) or Per Hole ($5/hole).',
    howToPlay:
      'Win holes, not total strokes. Lowest score on a hole wins it; ties halve. Play for a flat Total Match amount (e.g., $50 to the match winner) or Per Hole won (e.g., $5 per hole up). Tracks dormie, presses, hammers, and early close-outs.',
    proTip: 'Use Total Match for a classic $50 duel, or Per Hole when you want every single hole to pay.',
    defaultConfig: {
      stake: 50,
      scoringMode: 'net',
      matchPayoutMode: 'flat',
      autoPressAt: 2,
      maxPresses: 3,
      allowLastHolePress: true,
    },
  },
  {
    type: 'skins',
    name: 'Skins',
    shortName: 'Skins',
    category: 'pot',
    wave: 1,
    minPlayers: 2,
    maxPlayers: 12,
    supportsPress: false,
    supportsDouble: true,
    supportsHammer: true,
    tagline: 'Outright low score takes the skin; ties carry over.',
    howToPlay:
      'Every hole is worth 1 skin. Win a hole outright to collect the skin from every other player. Ties carry into the next hole, building monster pots! Optional validation requires par or better to collect a carried pot.',
    proTip: 'Stack Net Skins on top of any foursome format so one great hole pays everyone out.',
    defaultConfig: {
      stake: 2,
      scoringMode: 'net',
      carryovers: true,
      validateCarryover: false,
      backNineDouble: false,
    },
  },
  {
    type: 'wolf',
    name: 'Wolf',
    shortName: 'Wolf',
    category: 'rotating',
    wave: 1,
    minPlayers: 3,
    maxPlayers: 5,
    supportsPress: false,
    supportsDouble: true,
    supportsHammer: true,
    tagline: 'Rotating Wolf picks a partner — or goes Lone (2x) / Blind Wolf (3x).',
    howToPlay:
      'A rotating Wolf tees off first and watches each player hit. Right after a drive, the Wolf can claim that player as a partner (2v2) — or pass on everyone and go Lone Wolf (1v3). Declare Blind Wolf before anyone tees off for maximum stakes. Best net ball per side wins the hole.',
    scoringBreakdown: [
      {
        label: '🤝 Partner (2v2 · 1×)',
        detail: 'Winning pair earns +1 pt (+1× stake) each; losing pair pays −1 pt each.',
      },
      {
        label: '🐺 Lone Wolf (1v3 · 2×)',
        detail: 'Wolf wins +2 pts from each opponent (+6 pts total in a 4-some). If the pack wins, each defender gets +2 pts from the Wolf (−6 pts).',
      },
      {
        label: '🔥 Blind Wolf (1v3 · 3×)',
        detail: 'Called before any tee shot. Wolf wins +3 pts from each opponent (+9 pts total), or pays +3 pts to each defender (−9 pts) if beaten.',
      },
      {
        label: '⚖️ Ties & Comeback',
        detail: 'Halved holes push (0 pts). On holes 17 & 18, the player in last place automatically becomes the Wolf.',
      },
    ],
    proTip: 'Going Blind Wolf on a reachable Par 5 is the ultimate momentum swing.',
    defaultConfig: {
      stake: 2,
      scoringMode: 'net',
      wolfComebackHoles: true,
      loneWolfMultiplier: 2,
      blindWolfMultiplier: 3,
    },
  },
  {
    type: 'vegas',
    name: 'Las Vegas (Daytona)',
    shortName: 'Vegas',
    category: 'team',
    wave: 1,
    minPlayers: 4,
    maxPlayers: 4,
    requiresTeams: true,
    supportsPress: false,
    supportsDouble: true,
    supportsHammer: true,
    tagline: 'Combine team scores into a 2-digit number (4 & 5 = 45).',
    howToPlay:
      '2v2 teams combine their hole scores low-digit-first (4 and 5 = 45) and pay the point spread each hole. Birdie Flip reverses the opponents’ digits (45 becomes 54) for wild 15–25 point swings!',
    proTip: 'Keep the per-point stake small ($0.50–$1) when Birdie Flip is ON — swings escalate fast!',
    defaultConfig: {
      stake: 1,
      scoringMode: 'net',
      teamMode: true,
      birdieFlip: true,
      eagleDoubleFlip: true,
      capAtNine: false,
    },
  },
  {
    type: 'sixes',
    name: 'Sixes (Hollywood)',
    shortName: 'Sixes',
    category: 'team',
    wave: 1,
    minPlayers: 4,
    maxPlayers: 4,
    supportsPress: true,
    supportsDouble: true,
    supportsHammer: true,
    tagline: '3 six-hole 2v2 matches — everyone partners with everyone.',
    howToPlay:
      'Holes 1–6: P1&P2 vs P3&P4. Holes 7–12: P1&P3 vs P2&P4. Holes 13–18: P1&P4 vs P2&P3. Each 6-hole pod is its own best-ball match or High-Low points contest.',
    proTip: 'Best foursome game when you do not want fixed teams all day.',
    defaultConfig: {
      stake: 5,
      scoringMode: 'net',
      sixesScoring: 'match',
      autoPressAt: 2,
    },
  },
  {
    type: 'best_ball',
    name: 'Best Ball (Four-Ball)',
    shortName: 'Best Ball',
    category: 'team',
    wave: 1,
    minPlayers: 4,
    maxPlayers: 8,
    requiresTeams: true,
    supportsPress: true,
    supportsDouble: true,
    supportsHammer: true,
    tagline: 'Team counts its lowest score on every hole.',
    howToPlay:
      'Each golfer plays their own ball and the lowest net score on each team counts for the hole. Settled as a match or low team total.',
    proTip: 'Great for pairing a high handicapper with a low handicapper.',
    defaultConfig: {
      stake: 10,
      scoringMode: 'net',
      teamMode: true,
      autoPressAt: 2,
    },
  },
  {
    type: 'high_low',
    name: 'High-Low',
    shortName: 'High-Low',
    category: 'team',
    wave: 1,
    minPlayers: 4,
    maxPlayers: 4,
    requiresTeams: true,
    supportsPress: false,
    supportsDouble: true,
    supportsHammer: true,
    tagline: '2 points per hole: 1 for Low Ball, 1 for Low Total (High Ball).',
    howToPlay:
      '2v2 format awarding 1 point to the team with the single lowest ball on the hole and 1 point to the team with the better second ball (or lower combined score). Keeps both partners in every hole.',
    proTip: 'Even if your partner makes birdie, you still have to avoid a blow-up to win the High point.',
    defaultConfig: {
      stake: 2,
      scoringMode: 'net',
      teamMode: true,
    },
  },
  {
    type: 'nines',
    name: 'Nines (5-3-1)',
    shortName: 'Nines',
    category: 'points',
    wave: 1,
    minPlayers: 3,
    maxPlayers: 3,
    supportsPress: false,
    supportsDouble: true,
    supportsHammer: false,
    tagline: 'The classic 3-player game — 9 points split every hole.',
    howToPlay:
      '9 points are awarded on every hole: 5 for low score, 3 for second, 1 for third. Two-way tie for first splits 4-4-1; two-way tie for second splits 5-2-2; three-way tie is 3-3-3. Settle point differentials at 18.',
    proTip: 'The undisputed best game when someone cancels and you have a threesome.',
    defaultConfig: {
      stake: 1,
      scoringMode: 'net',
    },
  },
  {
    type: 'split_sixes',
    name: 'Split Sixes (4-2-0)',
    shortName: 'Split Sixes',
    category: 'points',
    wave: 1,
    minPlayers: 3,
    maxPlayers: 3,
    supportsPress: false,
    supportsDouble: true,
    supportsHammer: false,
    tagline: '3-player points game: 4 for 1st, 2 for 2nd, 0 for 3rd.',
    howToPlay:
      'Six points up for grabs on every hole among 3 golfers (4-2-0). Ties split cleanly (3-3-0 for low tie, 4-1-1 for second tie, 2-2-2 for three-way tie).',
    proTip: 'Higher variance than Nines since finishing third scores zero.',
    defaultConfig: {
      stake: 1,
      scoringMode: 'net',
    },
  },
  {
    type: 'stableford',
    name: 'Stableford',
    shortName: 'Stableford',
    category: 'points',
    wave: 1,
    minPlayers: 2,
    maxPlayers: 12,
    supportsPress: false,
    supportsDouble: true,
    supportsHammer: false,
    tagline: 'Points per hole: Bogey 1, Par 2, Birdie 3, Eagle 4.',
    howToPlay:
      'Rewards good holes without letting one snowman ruin your round. Double bogey or worse = 0, Bogey = 1, Par = 2, Birdie = 3, Eagle = 4, Albatross = 5. Settle pairwise point differences.',
    proTip: 'Ideal for mixed-handicap groups who want fast pace of play.',
    defaultConfig: {
      stake: 1,
      scoringMode: 'net',
    },
  },
  {
    type: 'modified_stableford',
    name: 'Modified Stableford',
    shortName: 'Mod Stableford',
    category: 'points',
    wave: 1,
    minPlayers: 2,
    maxPlayers: 12,
    supportsPress: false,
    supportsDouble: true,
    supportsHammer: false,
    tagline: 'Aggressive scoring: Birdie +2, Eagle +5, Bogey -1, Double -3.',
    howToPlay:
      'Attack pins! Albatross +8, Eagle +5, Birdie +2, Par 0, Bogey -1, Double or worse -3. Pairwise point spreads settle at the end of the round.',
    proTip: 'Encourages going for Par 5s in two since Eagles pay +5.',
    defaultConfig: {
      stake: 1,
      scoringMode: 'net',
    },
  },
  {
    type: 'quota',
    name: 'Quota (Chicago)',
    shortName: 'Quota',
    category: 'points',
    wave: 1,
    minPlayers: 2,
    maxPlayers: 12,
    supportsPress: false,
    supportsDouble: true,
    supportsHammer: false,
    tagline: 'Beat your personal target (36 − Handicap) using gross points.',
    howToPlay:
      'Each player gets a Quota of 36 minus their handicap (scaled for 9 holes). Earn gross points: Bogey 1, Par 2, Birdie 4, Eagle 8. Players settle based on how far above/below Quota they finish.',
    proTip: 'Naturally handicaps a big group without tracking stroke-index pops on every hole.',
    defaultConfig: {
      stake: 1,
      scoringMode: 'gross',
    },
  },
  {
    type: 'stroke_play',
    name: 'Stroke Play',
    shortName: 'Stroke Play',
    category: 'match',
    wave: 1,
    minPlayers: 2,
    maxPlayers: 12,
    supportsPress: false,
    supportsDouble: true,
    supportsHammer: false,
    tagline: 'Classic low total score wins — per-stroke or flat pot.',
    howToPlay:
      'Every shot counts from tee 1 to green 18. Settle pairwise per stroke of difference or award a flat pot to the lowest total.',
    proTip: 'Pair Stroke Play with Skins or Junk so blow-up holes don’t kill the fun.',
    defaultConfig: {
      stake: 1,
      scoringMode: 'net',
      strokePayoutMode: 'per_stroke',
    },
  },
  {
    type: 'banker',
    name: 'Banker',
    shortName: 'Banker',
    category: 'rotating',
    wave: 2,
    minPlayers: 3,
    maxPlayers: 6,
    supportsPress: true,
    supportsDouble: true,
    supportsHammer: true,
    tagline: 'One player banks the hole against everyone else individually.',
    howToPlay:
      'Rotating Banker tees off last. Each challenger sets their wager (min–max) against the Banker. Challengers can press after their tee shot; Banker can press the whole table back! Optional Par-3 auto-double.',
    proTip: 'High adrenaline! The Banker has maximum leverage — and maximum exposure.',
    defaultConfig: {
      stake: 2,
      scoringMode: 'net',
      minBet: 1,
      maxBet: 10,
      parThreeDouble: true,
    },
  },
  {
    type: 'scotch',
    name: '6-Point Scotch (Umbriago)',
    shortName: 'Scotch',
    category: 'team',
    wave: 2,
    minPlayers: 4,
    maxPlayers: 4,
    requiresTeams: true,
    supportsPress: false,
    supportsDouble: true,
    supportsHammer: true,
    tagline: '6 pts/hole (Low Ball, Low Total, Birdie, Prox) + Umbrella 2x!',
    howToPlay:
      '2v2 points per hole: Low Individual (2), Low Team Total (2), Birdie (1), Closest to Pin (1). Sweep all available points for an Umbrella/Blitz (doubles to 12 pts)! Roll/Hammer doubles any hole live.',
    proTip: 'The ultimate competitive foursome game for avid bettors.',
    defaultConfig: {
      stake: 1,
      scoringMode: 'net',
      teamMode: true,
    },
  },
  {
    type: 'defender',
    name: 'Defender',
    shortName: 'Defender',
    category: 'rotating',
    wave: 2,
    minPlayers: 3,
    maxPlayers: 4,
    supportsPress: false,
    supportsDouble: true,
    supportsHammer: true,
    tagline: 'One Defender holds the fort against the rest of the group.',
    howToPlay:
      'The Defender rotates every hole and plays solo against the best ball of the remaining players. Win outright for big points, tie to hold serve, or lose to pay the attackers.',
    proTip: 'Faster than Wolf since there is no partner picking on the tee box.',
    defaultConfig: {
      stake: 2,
      scoringMode: 'net',
    },
  },
  {
    type: 'acey_deucey',
    name: 'Acey-Deucey',
    shortName: 'Acey-Deucey',
    category: 'pot',
    wave: 2,
    minPlayers: 3,
    maxPlayers: 8,
    supportsPress: false,
    supportsDouble: true,
    supportsHammer: false,
    tagline: 'Low score collects 1x; worst score pays double!',
    howToPlay:
      'On every hole, the outright low score wins 1 unit from each player — AND the outright highest score pays an extra penalty unit to everyone else. Avoid the big number at all costs!',
    proTip: 'Makes fighting for bogey over double bogey feel like the Masters.',
    defaultConfig: {
      stake: 2,
      scoringMode: 'net',
    },
  },
  // ── Stackable Side Games ─────────────────────────────────────────────────
  {
    type: 'snake',
    name: 'Snake (3-Putt)',
    shortName: 'Snake 🐍',
    category: 'side',
    wave: 1,
    minPlayers: 2,
    maxPlayers: 12,
    supportsPress: false,
    supportsDouble: false,
    supportsHammer: false,
    tagline: '3-putt hot potato — last holder after 18 pays everyone!',
    howToPlay:
      'First player to 3-putt takes the Snake. Every new 3-putt passes it along. Whoever holds the Snake after the final green pays the group! Choose Flat, Escalating (+1 per 3-putt), or Doubling.',
    proTip: 'Escalating Snake turns a routine 4-footer on #18 into pure comedy.',
    defaultConfig: {
      stake: 5,
      snakeMode: 'escalating',
    },
  },
  {
    type: 'rabbit',
    name: 'Rabbit',
    shortName: 'Rabbit 🐇',
    category: 'side',
    wave: 1,
    minPlayers: 2,
    maxPlayers: 8,
    supportsPress: false,
    supportsDouble: false,
    supportsHammer: false,
    tagline: 'Win a hole to catch the Rabbit; hold it after 9 & 18 to win.',
    howToPlay:
      'Separate Front 9 and Back 9 pots. Win a hole outright to grab the Rabbit. If someone else wins a hole outright (or ties if loose mode), the Rabbit changes hands. Holder after 9 and 18 collects!',
    proTip: 'Even if you are 5 down in Nassau, winning #18 steals the entire Back-9 Rabbit.',
    defaultConfig: {
      stake: 5,
      scoringMode: 'net',
    },
  },
  {
    type: 'bingo_bango_bongo',
    name: 'Bingo Bango Bongo',
    shortName: 'BBB',
    category: 'side',
    wave: 1,
    minPlayers: 2,
    maxPlayers: 6,
    supportsPress: false,
    supportsDouble: true,
    supportsHammer: false,
    tagline: '3 points/hole: First on green, Closest once all on, First in hole.',
    howToPlay:
      'Total strokes do not matter! Award Bingo (first on the green), Bango (closest to pin once everyone is on), and Bongo (first ball in the cup). Amazing equalizer across wide skill gaps.',
    proTip: 'Play strict farthest-from-the-hole order so short hitters get first crack at Bingo.',
    defaultConfig: {
      stake: 1,
    },
  },
  {
    type: 'junk',
    name: 'Junk / Dots (Trash)',
    shortName: 'Junk / Dots',
    category: 'side',
    wave: 1,
    minPlayers: 2,
    maxPlayers: 12,
    supportsPress: false,
    supportsDouble: false,
    supportsHammer: false,
    tagline: 'Side points for Birdies, Greenies, Sandies, Barkies & more.',
    howToPlay:
      'Stack achievement dots onto any round. Birdies & Eagles auto-trigger from scores; tap Greenies, Sandies, Chippies, Barkies, Polies, or Penalties on each hole. Settles pairwise at 18.',
    proTip: 'Start with Birdie, Eagle, Greenie, Sandy, and Barkie for maximum fun without clutter.',
    defaultConfig: {
      stake: 1,
      junkMustMakePar: true,
      junkTypes: ['birdie', 'eagle', 'greenie', 'sandy', 'chippie', 'barkie'],
    },
  },
];

export const GAME_CATALOG_MAP: Record<GameType, GameCatalogItem> = GAME_CATALOG.reduce(
  (acc, item) => {
    acc[item.type] = item;
    return acc;
  },
  {} as Record<GameType, GameCatalogItem>,
);

export interface JunkDefinition {
  type: JunkType;
  label: string;
  emoji: string;
  defaultValue: number;
  mode: 'auto' | 'exclusive' | 'anyone';
  requiresPar?: boolean;
  par3Only?: boolean;
  description: string;
}

export const JUNK_DEFINITIONS: JunkDefinition[] = [
  { type: 'birdie', label: 'Birdie', emoji: '🐦', defaultValue: 1, mode: 'auto', description: 'Score 1 under par (auto-detected)' },
  { type: 'eagle', label: 'Eagle', emoji: '🦅', defaultValue: 2, mode: 'auto', description: 'Score 2+ under par (auto-detected)' },
  { type: 'greenie', label: 'Greenie', emoji: '🟢', defaultValue: 1, mode: 'exclusive', requiresPar: true, par3Only: true, description: 'Closest on a Par 3 & make par or better' },
  { type: 'prox', label: 'Prox (CTP)', emoji: '🎯', defaultValue: 1, mode: 'exclusive', description: 'Closest approach shot on the hole' },
  { type: 'long_drive', label: 'Long Drive', emoji: '🚀', defaultValue: 1, mode: 'exclusive', description: 'Longest drive in the fairway' },
  { type: 'sandy', label: 'Sandy', emoji: '🏖️', defaultValue: 1, mode: 'anyone', requiresPar: true, description: 'Up-and-down from a bunker for par or better' },
  { type: 'chippie', label: 'Chippie', emoji: '⚡', defaultValue: 1, mode: 'anyone', description: 'Hole out a chip/pitch from off the green' },
  { type: 'barkie', label: 'Barkie', emoji: '🌲', defaultValue: 1, mode: 'anyone', requiresPar: true, description: 'Hit a tree and still make par or better' },
  { type: 'polie', label: 'Polie', emoji: '🚩', defaultValue: 1, mode: 'anyone', description: 'Sink a putt longer than the flagstick' },
  { type: 'arnie', label: 'Arnie', emoji: '👑', defaultValue: 1, mode: 'anyone', requiresPar: true, description: 'Make par without ever touching the fairway' },
  { type: 'three_putt', label: '3-Putt', emoji: '😬', defaultValue: -1, mode: 'auto', description: 'Three-putt penalty (auto-detected when putts entered)' },
  { type: 'double_plus', label: 'Double+', emoji: '💀', defaultValue: -1, mode: 'auto', description: 'Double bogey or worse (auto-detected)' },
  { type: 'water_ob', label: 'Water / OB', emoji: '🌊', defaultValue: -1, mode: 'anyone', description: 'Splash into water or OB penalty' },
];

export interface MatchPreset {
  id: string;
  name: string;
  emoji: string;
  subtitle: string;
  recommendedPlayers: string;
  games: Array<{ gameType: GameType; name: string; config: GameConfig }>;
}

export const MATCH_PRESETS: MatchPreset[] = [
  {
    id: 'classic-nassau',
    name: 'Classic 10-10-20 Nassau + Junk',
    emoji: '🏆',
    subtitle: '$10 Front · $10 Back · $20 Overall with 2-down Auto-Press + Dots',
    recommendedPlayers: '2 or 4 players',
    games: [
      {
        gameType: 'nassau',
        name: 'Nassau',
        config: {
          stake: 10,
          frontStake: 10,
          backStake: 10,
          overallStake: 20,
          matchPayoutMode: 'flat',
          scoringMode: 'net',
          nassauFormat: 'match',
          autoPressAt: 2,
          maxPresses: 3,
          allowLastHolePress: true,
        },
      },
      { gameType: 'junk', name: 'Junk / Dots', config: { stake: 1, junkMustMakePar: true, junkTypes: ['birdie', 'eagle', 'greenie', 'sandy', 'barkie'] } },
    ],
  },
  {
    id: 'wolf-snake',
    name: 'Foursome Wolf + Snake',
    emoji: '🐺',
    subtitle: 'Rotating Wolf (Lone 2x / Blind 3x) + Escalating 3-Putt Snake',
    recommendedPlayers: '4 players',
    games: [
      { gameType: 'wolf', name: 'Wolf', config: { stake: 2, scoringMode: 'net', wolfComebackHoles: true, loneWolfMultiplier: 2, blindWolfMultiplier: 3 } },
      { gameType: 'snake', name: 'Snake 🐍', config: { stake: 5, snakeMode: 'escalating' } },
    ],
  },
  {
    id: 'saturday-skins',
    name: 'Saturday Skins + Greenies',
    emoji: '🔥',
    subtitle: 'Net Carryover Skins + Par-3 Greenies & Birdie Dots',
    recommendedPlayers: '2–8 players',
    games: [
      { gameType: 'skins', name: 'Skins', config: { stake: 2, scoringMode: 'net', carryovers: true, backNineDouble: true } },
      { gameType: 'junk', name: 'Greenies & Dots', config: { stake: 1, junkMustMakePar: true, junkTypes: ['birdie', 'eagle', 'greenie', 'sandy'] } },
    ],
  },
  {
    id: 'vegas-hammer',
    name: 'High-Roller Vegas + Hammer',
    emoji: '🎰',
    subtitle: '2v2 Las Vegas with Birdie Flip + Rabbit side pot',
    recommendedPlayers: '4 players (2v2)',
    games: [
      { gameType: 'vegas', name: 'Las Vegas', config: { stake: 1, scoringMode: 'net', teamMode: true, birdieFlip: true, eagleDoubleFlip: true } },
      { gameType: 'rabbit', name: 'Rabbit 🐇', config: { stake: 5, scoringMode: 'net' } },
    ],
  },
  {
    id: 'threesome-nines',
    name: 'Threesome Nines + Snake',
    emoji: '🎯',
    subtitle: '5-3-1 points every hole + 3-putt Snake pressure',
    recommendedPlayers: '3 players',
    games: [
      { gameType: 'nines', name: 'Nines (5-3-1)', config: { stake: 1, scoringMode: 'net' } },
      { gameType: 'snake', name: 'Snake 🐍', config: { stake: 5, snakeMode: 'escalating' } },
    ],
  },
  {
    id: 'sixes-round-robin',
    name: 'Sixes Round Robin + Junk',
    emoji: '🔄',
    subtitle: 'Rotate partners every 6 holes + Junk Dots',
    recommendedPlayers: '4 players',
    games: [
      { gameType: 'sixes', name: 'Sixes', config: { stake: 5, scoringMode: 'net', sixesScoring: 'match', autoPressAt: 2 } },
      { gameType: 'junk', name: 'Junk / Dots', config: { stake: 1, junkMustMakePar: true, junkTypes: ['birdie', 'eagle', 'greenie', 'sandy', 'chippie'] } },
    ],
  },
];

export const STAKE_UNITS = [
  { unit: 'dollars', symbol: '$', label: 'Dollars ($)' },
  { unit: 'points', symbol: 'pts', label: 'Points (pts)' },
  { unit: 'drinks', symbol: '🍺', label: 'Drinks (🍺)' },
  { unit: 'balls', symbol: '⛳', label: 'Golf Balls (⛳)' },
  { unit: 'custom', symbol: 'u', label: 'Custom Units' },
] as const;

export function formatAmount(amount: number, symbol: string): string {
  const abs = Math.abs(Math.round(amount * 100) / 100);
  const formatted = Number.isInteger(abs) ? abs.toString() : abs.toFixed(2);
  const sign = amount < -0.004 ? '-' : amount > 0.004 ? '+' : '';
  if (symbol === '$') return `${sign}$${formatted}`;
  return `${sign}${formatted} ${symbol}`;
}

export function formatUnsignedAmount(amount: number, symbol: string): string {
  const abs = Math.abs(Math.round(amount * 100) / 100);
  const formatted = Number.isInteger(abs) ? abs.toString() : abs.toFixed(2);
  if (symbol === '$') return `$${formatted}`;
  return `${formatted} ${symbol}`;
}
