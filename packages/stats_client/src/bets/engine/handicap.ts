import type { BetPlayer, HoleMeta, MatchSettings, ScoringMode } from './types';

/**
 * Computes effective course handicaps for a subset of players given
 * handicap allowance (1.0, 0.9, 0.8) and optional "play off the low man".
 */
export function computeEffectiveHandicaps(
  players: BetPlayer[],
  scoringMode: ScoringMode = 'net',
  settings: MatchSettings = {},
): Record<number, number> {
  const result: Record<number, number> = {};
  if (scoringMode === 'gross') {
    for (const p of players) result[p.id] = 0;
    return result;
  }

  const allowance = settings.handicapAllowance ?? 1.0;
  const adjusted = players.map((p) => ({
    id: p.id,
    hcp: Math.round((p.handicap || 0) * allowance),
  }));

  const minHcp =
    settings.offLowMan && adjusted.length > 0
      ? Math.min(...adjusted.map((a) => a.hcp))
      : 0;

  for (const a of adjusted) {
    result[a.id] = a.hcp - minHcp;
  }
  return result;
}

/**
 * Returns how many strokes a player receives (positive) or gives back (negative,
 * for plus handicaps) on a given hole based on the hole's stroke index (1..18).
 */
export function strokesOnHole(
  effectiveHandicap: number,
  holeNumber: number,
  holeMeta: HoleMeta[],
): number {
  if (!effectiveHandicap) return 0;

  const meta = holeMeta.find((h) => h.holeNumber === holeNumber);
  const strokeIndex = meta?.handicap && meta.handicap >= 1 && meta.handicap <= 18
    ? meta.handicap
    : ((holeNumber - 1) % 18) + 1;

  if (effectiveHandicap > 0) {
    const fullCycles = Math.floor(effectiveHandicap / 18);
    const remainder = effectiveHandicap % 18;
    return fullCycles + (strokeIndex <= remainder ? 1 : 0);
  } else {
    // Plus handicap (e.g. -2 gives a stroke back on the easiest holes: SI 18, 17)
    const absHcp = Math.abs(effectiveHandicap);
    const fullCycles = Math.floor(absHcp / 18);
    const remainder = absHcp % 18;
    const givesBack = fullCycles + (19 - strokeIndex <= remainder ? 1 : 0);
    return -givesBack;
  }
}

export function netScoreForHole(
  gross: number,
  effectiveHandicap: number,
  holeNumber: number,
  holeMeta: HoleMeta[],
): number {
  return gross - strokesOnHole(effectiveHandicap, holeNumber, holeMeta);
}

export function defaultHoleMeta(holesCount: number = 18): HoleMeta[] {
  const defaultPars = [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 4, 3, 5, 4, 4, 3, 4, 5];
  const defaultSI = [7, 11, 15, 3, 1, 9, 17, 5, 13, 8, 12, 16, 4, 2, 10, 18, 6, 14];
  const count = Math.max(1, holesCount);
  const res: HoleMeta[] = [];
  for (let i = 1; i <= count; i++) {
    const idx = (i - 1) % 18;
    res.push({
      holeNumber: i,
      par: defaultPars[idx],
      handicap: defaultSI[idx],
    });
  }
  return res;
}

/**
 * Neutral freeform hole metadata for matches without a pre-mapped course:
 * every hole starts at Par 4 so players tap Par 3 / 4 / 5 live on each tee.
 */
export function freeformHoleMeta(holesCount: number = 18): HoleMeta[] {
  const count = Math.max(1, holesCount);
  const res: HoleMeta[] = [];
  for (let i = 1; i <= count; i++) {
    res.push({
      holeNumber: i,
      par: 4,
      handicap: ((i - 1) % 18) + 1,
    });
  }
  return res;
}
