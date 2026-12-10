/* ── Hole validation ──────────────────────────────────────────────────────
 *
 * Validates that the recorded inputs are internally consistent.
 * Two validators exist — one for each tracking mode.
 * Both are soft checks: they warn and offer "Save Anyway", never hard-block.
 * ───────────────────────────────────────────────────────────────────────── */

export interface ValidationResult {
  ok: boolean;
  title: string;
  message: string;
}

// ── Legacy mode ────────────────────────────────────────────────────────────

export type LegacyValidationContext = {
  score: number;
  putts: number;
};

export function validateHoleInput(ctx: LegacyValidationContext): ValidationResult {
  const { score, putts } = ctx;

  if (putts > score) {
    return {
      ok: false,
      title: 'Too Many Putts',
      message: `You recorded ${putts} putt${putts !== 1 ? 's' : ''} but the score is only ${score}.`,
    };
  }

  return { ok: true, title: '', message: '' };
}

// ── Advanced mode ──────────────────────────────────────────────────────────

export type AdvancedValidationContext = {
  score: number;
  shotCount: number;
};

export function validateAdvancedHoleInput(ctx: AdvancedValidationContext): ValidationResult {
  const { score, shotCount } = ctx;

  if (shotCount === 0) {
    return {
      ok: false,
      title: 'No Shots Entered',
      message:
        'No shots have been entered for this hole. ' +
        'Add shots to track Strokes Gained, or save anyway to skip shot tracking for this hole.',
    };
  }

  if (shotCount !== score) {
    const diff = shotCount - score;
    const diffStr =
      diff > 0
        ? `${diff} too many`
        : `${Math.abs(diff)} short`;
    return {
      ok: false,
      title: 'Shot Count Mismatch',
      message:
        `You entered ${shotCount} shot${shotCount !== 1 ? 's' : ''} but the score is ${score} — ` +
        `${diffStr}. Shots should equal your score for accurate SG calculations.`,
    };
  }

  return { ok: true, title: '', message: '' };
}
