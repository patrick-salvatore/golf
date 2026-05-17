/* ── Hole validation ──────────────────────────────────────────────────────
 *
 * Stroke accounting formula:
 *   score = non_putter_swings + chips + effective_putts + penalty_drops
 *
 * Putter normalization:
 *   - If NO putter is in the club sequence: use the putts field as-is.
 *   - If a putter IS in the sequence:
 *       effectivePutts = max(putterCountInSequence, putts)
 *     This prevents double-counting (the putter strokes in the sequence
 *     ARE the putting strokes — taking the greater of the two covers cases
 *     where one counter was accidentally left lower than the other).
 * ───────────────────────────────────────────────────────────────────────── */

export interface ValidationResult {
  ok: boolean;
  title: string;
  message: string;
  /** Normalized putts value after reconciliation (caller may update UI) */
  normalizedPutts: number;
}

export type ValidationContext = {
  score: number;
  putts: number;
  chips: number;
  penaltyDrops: number;
  /** Total clubs in the sequence including putters */
  clubSequenceLength: number;
  /** How many of those clubs are putter-type */
  putterCountInSequence: number;
};

export function validateHoleInput(ctx: ValidationContext): ValidationResult {
  const { score, putts, chips, penaltyDrops, clubSequenceLength, putterCountInSequence } = ctx;

  // Require at least one club.
  if (clubSequenceLength === 0) {
    return {
      ok: false,
      title: 'No Clubs Selected',
      message:
        'Select the clubs you used on this hole before saving.\n\nTap a club in the Club Sequence section to add it.',
      normalizedPutts: putts,
    };
  }

  // Normalize putts: if a putter is in the sequence, take the greater value.
  const effectivePutts =
    putterCountInSequence > 0 ? Math.max(putterCountInSequence, putts) : putts;

  // Non-putter swings (driver, irons, wedges, chips from the club sequence).
  const nonPutterSwings = clubSequenceLength - putterCountInSequence;

  const expected = nonPutterSwings + chips + effectivePutts + penaltyDrops;

  if (expected === score) {
    return { ok: true, title: '', message: '', normalizedPutts: effectivePutts };
  }

  // Build a human-readable breakdown for the mismatch message.
  const parts: string[] = [];
  if (nonPutterSwings > 0)
    parts.push(`${nonPutterSwings} club swing${nonPutterSwings !== 1 ? 's' : ''}`);
  if (chips > 0)
    parts.push(`${chips} chip${chips !== 1 ? 's' : ''}`);
  if (effectivePutts > 0)
    parts.push(`${effectivePutts} putt${effectivePutts !== 1 ? 's' : ''}`);
  if (penaltyDrops > 0)
    parts.push(`${penaltyDrops} penalty drop${penaltyDrops !== 1 ? 's' : ''}`);

  const breakdown = parts.join(' + ');
  const diff = score - expected;
  const direction =
    diff > 0 ? `${diff} more than` : `${Math.abs(diff)} fewer than`;

  const normNote =
    putterCountInSequence > 0 && effectivePutts !== putts
      ? ` (putts normalized to ${effectivePutts} — your sequence shows ${putterCountInSequence} putter stroke${putterCountInSequence !== 1 ? 's' : ''} but putts was set to ${putts})`
      : '';

  const message =
    `Your score is ${score}, but ${breakdown}${normNote} = ${expected} — that's ${direction} expected.\n\n` +
    (penaltyDrops > 0
      ? `You recorded ${penaltyDrops} penalty drop${penaltyDrops !== 1 ? 's' : ''}. Make sure the score reflects the extra stroke${penaltyDrops !== 1 ? 's' : ''}.`
      : `Check that your club sequence, chips, and putts all add up to your score.`);

  return { ok: false, title: 'Score Mismatch', message, normalizedPutts: effectivePutts };
}
