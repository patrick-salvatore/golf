/* ── Hole validation ──────────────────────────────────────────────────────
 *
 * Every stroke on a hole must be accounted for:
 *   score = club_swings + chips + putts + penalty_drops
 *
 * We only run the club check when at least one club is selected
 * (if no clubs are tracked we don't want to nag). Penalty drops are
 * always checked because they directly add to the score.
 * ───────────────────────────────────────────────────────────────────────── */
interface ValidationResult {
  ok: boolean;
  title: string;
  message: string;
}

type ValidationContext = {
  score: number;
  putts: number;
  chips: number;
  penaltyDrops: number;
  clubSequenceLength: number;
};

export function validateHoleInput(ctx: ValidationContext): ValidationResult {
  const { score, putts, chips, penaltyDrops, clubSequenceLength } = ctx;

  // Require at least one club to be selected before saving.
  if (clubSequenceLength === 0) {
    return {
      ok: false,
      title: 'No Clubs Selected',
      message:
        'Select the clubs you used on this hole before saving.\n\nTap a club in the Club Sequence section to add it.',
    };
  }

  // Check that all strokes are accounted for:
  //   score = club swings + chips + putts + penalty drops
  const expected = clubSequenceLength + chips + putts + penaltyDrops;
  if (expected === score) {
    return { ok: true, title: '', message: '' };
  }

  const parts: string[] = [
    `${clubSequenceLength} club swing${clubSequenceLength !== 1 ? 's' : ''}`,
  ];
  if (chips > 0) parts.push(`${chips} chip${chips !== 1 ? 's' : ''}`);
  if (putts > 0) parts.push(`${putts} putt${putts !== 1 ? 's' : ''}`);
  if (penaltyDrops > 0)
    parts.push(`${penaltyDrops} penalty drop${penaltyDrops !== 1 ? 's' : ''}`);

  const breakdown = parts.join(' + ');
  const diff = score - expected;
  const direction =
    diff > 0 ? `${diff} more than` : `${Math.abs(diff)} fewer than`;

  const message =
    `Your score is ${score}, but ${breakdown} = ${expected} — that's ${direction} expected.\n\n` +
    (penaltyDrops > 0
      ? `You recorded ${penaltyDrops} penalty drop${penaltyDrops !== 1 ? 's' : ''}. Make sure the score reflects the extra stroke${penaltyDrops !== 1 ? 's' : ''}.`
      : `Check that your club sequence, chips, and putts all add up to your score.`);

  return { ok: false, title: 'Score Mismatch', message };
}
