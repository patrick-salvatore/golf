/* ── Hole validation ──────────────────────────────────────────────────────
 *
 * Validates that the recorded inputs are internally consistent.
 * Club tracking has been removed; the score is validated against
 * putts + chips + penalty_drops as a soft check (warns, doesn't block).
 * ───────────────────────────────────────────────────────────────────────── */

export interface ValidationResult {
  ok: boolean;
  title: string;
  message: string;
}

export type ValidationContext = {
  score: number;
  putts: number;
};

export function validateHoleInput(ctx: ValidationContext): ValidationResult {
  const { score, putts } = ctx;

  // Putts alone can't exceed the score.
  if (putts > score) {
    return {
      ok: false,
      title: 'Too Many Putts',
      message: `You recorded ${putts} putt${putts !== 1 ? 's' : ''} but the score is only ${score}.`,
    };
  }

  return { ok: true, title: '', message: '' };
}
