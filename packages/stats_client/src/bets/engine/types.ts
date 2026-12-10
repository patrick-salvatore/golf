export type GameType =
  | 'nassau'
  | 'match_play'
  | 'skins'
  | 'wolf'
  | 'vegas'
  | 'sixes'
  | 'best_ball'
  | 'high_low'
  | 'nines'
  | 'split_sixes'
  | 'stableford'
  | 'modified_stableford'
  | 'quota'
  | 'stroke_play'
  | 'banker'
  | 'scotch'
  | 'defender'
  | 'acey_deucey'
  | 'snake'
  | 'rabbit'
  | 'bingo_bango_bongo'
  | 'junk';

export type ScoringMode = 'gross' | 'net';

export type StakeUnit = 'dollars' | 'points' | 'drinks' | 'balls' | 'custom';

export type JunkType =
  | 'birdie'
  | 'eagle'
  | 'greenie'
  | 'prox'
  | 'long_drive'
  | 'sandy'
  | 'chippie'
  | 'barkie'
  | 'polie'
  | 'arnie'
  | 'three_putt'
  | 'double_plus'
  | 'water_ob';

export type SideBetKind =
  | 'prop'
  | 'ctp'
  | 'long_drive'
  | 'hole_low'
  | 'stretch_low'
  | 'next_birdie'
  | 'custom';

export interface HoleMeta {
  holeNumber: number;
  par: number;
  handicap: number; // Stroke index 1..18
  yardage?: number;
}

export interface MatchSettings {
  handicapAllowance?: number; // 1.0, 0.9, 0.8
  offLowMan?: boolean;
  maxDoubleMultiplier?: number; // e.g. 4 or 8
  maxPressesPerSegment?: number; // e.g. 3
  allowLastHolePress?: boolean;
  teeName?: string | null;
  teeColor?: string | null;
}

export interface BetPlayer {
  id: number;
  userId?: number | null;
  username?: string | null;
  guestName?: string | null;
  displayName: string;
  handicap: number;
  teamId?: string | null; // 'A' | 'B' | null
  seatOrder: number;
  linkedRoundId?: number | null;
}

export interface GameConfig {
  stake: number;
  scoringMode?: ScoringMode;
  teamMode?: boolean;
  // Nassau / Match Play
  nassauFormat?: 'match' | 'stroke';
  matchPayoutMode?: 'flat' | 'per_hole';
  frontStake?: number;
  backStake?: number;
  overallStake?: number;
  autoPressAt?: number; // e.g. 2 (down) -> 0/undefined means manual only
  maxPresses?: number;
  allowLastHolePress?: boolean;
  doubleOrNothing?: boolean;
  // Skins & Junk custom Birdie / Eagle dollar denominations
  carryovers?: boolean;
  validateCarryover?: boolean;
  backNineDouble?: boolean;
  birdieStake?: number;
  eagleStake?: number;
  // Wolf
  wolfComebackHoles?: boolean; // last place is wolf on 17 & 18
  loneWolfMultiplier?: number; // default 2
  blindWolfMultiplier?: number; // default 3
  // Vegas
  birdieFlip?: boolean;
  eagleDoubleFlip?: boolean;
  capAtNine?: boolean;
  // Sixes
  sixesScoring?: 'match' | 'stroke' | 'high_low';
  // Stroke play
  strokePayoutMode?: 'per_stroke' | 'pot';
  // Banker
  minBet?: number;
  maxBet?: number;
  parThreeDouble?: boolean;
  // Snake
  snakeMode?: 'flat' | 'escalating' | 'doubling';
  // Junk
  junkTypes?: JunkType[];
  junkMustMakePar?: boolean;
  junkValues?: Partial<Record<JunkType, number>>;
}

export interface BetGame {
  id: number;
  gameType: GameType;
  name: string;
  isSideBet: boolean;
  parentGameId?: number | null;
  participantIds: number[];
  startHole: number;
  endHole: number;
  config: GameConfig;
  voidedAt?: string | null;
  voidReason?: string | null;
}

export interface SideBetTaker {
  playerId: number;
  side: 'for' | 'against';
  stake?: number; // optional custom stake override
  status: 'pending' | 'accepted' | 'declined' | 'countered';
  counterStake?: number;
  counterOddsNum?: number;
  counterOddsDen?: number;
}

export interface BetSideBet {
  id: number;
  parentGameId?: number | null;
  holeNumber?: number | null;
  startHole?: number | null;
  endHole?: number | null;
  kind: SideBetKind;
  title: string;
  proposerPlayerId: number;
  takers: SideBetTaker[];
  stake: number;
  oddsNum: number; // e.g. 2 in 2:1 means proposer pays 2x if taker wins, or winner gets oddsNum/oddsDen
  oddsDen: number;
  multiplier: number; // supports Double Down / Hammer on side bets!
  autoResolveRule?: 'hole_low' | 'stretch_low' | 'next_birdie' | null;
  status: 'proposed' | 'active' | 'resolved' | 'pushed' | 'cancelled';
  winnerPlayerIds: number[];
  notes?: string | null;
  insertedAt?: string;
}

export type BetEventType =
  | 'hole_score'
  | 'press'
  | 'double'
  | 'hammer_throw'
  | 'hammer_response'
  | 'wolf_pick'
  | 'banker_bet'
  | 'junk_award'
  | 'bbb_award'
  | 'scotch_award'
  | 'match_extend';

export interface BetEvent {
  id?: number;
  clientEventId: string;
  holeNumber?: number | null;
  eventType: BetEventType;
  actorPlayerId?: number | null;
  payload: Record<string, any>;
  insertedAt?: string;
}

export interface BetMatch {
  id?: number;
  serverId?: number;
  joinCode?: string | null;
  name: string;
  courseId?: number | null;
  courseName?: string | null;
  holesCount: number;
  status: 'setup' | 'active' | 'completed' | 'voided';
  stakeUnit: StakeUnit;
  stakeSymbol: string;
  seriesId?: number | null;
  seriesName?: string | null;
  parentMatchId?: number | null;
  extensionType?: string | null;
  createdByUserId?: number | null;
  createdByUsername?: string | null;
  createdByDisplayName?: string | null;
  holeMeta: HoleMeta[];
  settings: MatchSettings;
  startedAt?: string | null;
  endedAt?: string | null;
  archivedAt?: string | null;
  voidReason?: string | null;
  insertedAt?: string | null;
  players: BetPlayer[];
  games: BetGame[];
  sideBets: BetSideBet[];
  events: BetEvent[];
  notSynced?: boolean;
}

export interface HoleScoreEntry {
  gross: number;
  putts?: number;
  greensideBunker?: boolean;
  penaltyDrops?: number;
}

export interface SegmentStatus {
  label: string; // e.g. "Front 9", "Back 9", "Overall", "Press #1 (Holes 5–9)"
  startHole: number;
  endHole: number;
  statusText: string; // e.g. "Team A 2 UP", "AS", "Team B wins 3&2"
  leadingSide?: string | null; // player id string or teamId
  margin: number;
  holesPlayed: number;
  holesRemaining: number;
  isClosedOut: boolean;
  closeOutHole?: number;
  isDormie: boolean;
  isPress?: boolean;
  isAutoPress?: boolean;
  stake: number;
  multiplier: number;
  canPress?: boolean;
  trailingSide?: string | null;
}

export interface GameEvaluation {
  gameId: number;
  gameType: GameType;
  name: string;
  isSideBet: boolean;
  parentGameId?: number | null;
  statusBadge: string;
  details: string[];
  segments: SegmentStatus[];
  netByPlayer: Record<number, number>;
  holeSwings: Record<number, Record<number, number>>; // hole -> playerId -> delta
  extra?: Record<string, any>; // e.g. snakeHolderId, carriedSkins, rabbitHolderId, closeOutSuggestion
}

export interface SideBetEvaluation {
  sideBetId: number;
  title: string;
  kind: SideBetKind;
  status: BetSideBet['status'];
  holeLabel: string;
  resolvedByAuto: boolean;
  winnerPlayerIds: number[];
  summaryText: string;
  netByPlayer: Record<number, number>;
}

export interface Transfer {
  fromPlayerId: number;
  toPlayerId: number;
  amount: number;
}

export interface AwardBadge {
  id: string;
  emoji: string;
  title: string;
  playerId: number;
  playerName: string;
  subtitle: string;
}

export interface LedgerSummary {
  netByPlayer: Record<number, number>;
  transfers: Transfer[];
}

export interface MatchEvaluationResult {
  holesCompleted: number;
  holeScores: Record<number, Record<number, HoleScoreEntry>>; // holeNumber -> playerId -> score
  gameEvaluations: GameEvaluation[];
  sideBetEvaluations: SideBetEvaluation[];
  combined: LedgerSummary;
  mainOnly: LedgerSummary;
  sideOnly: LedgerSummary;
  awards: AwardBadge[];
  dramaFeed: Array<{
    id: string;
    holeNumber?: number | null;
    icon: string;
    text: string;
    timestamp?: string;
  }>;
  activeHammer?: {
    gameId: number;
    holeNumber: number;
    thrownByPlayerId: number;
    currentMultiplier: number;
    proposedMultiplier: number;
    clientEventId: string;
  } | null;
  closeOutPrompt?: {
    gameId: number;
    gameName: string;
    closedOutHole: number;
    remainingStartHole: number;
    remainingEndHole: number;
    winnerLabel: string;
  } | null;
}
