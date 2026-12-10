/**
 * Tracking Mode — global user preference for hole stat entry.
 *
 * 'legacy'   — the default quick-entry form (fairway / GIR / chips / putts).
 *              Supports SG:Putting via proximity_to_hole.
 *
 * 'advanced' — shot-by-shot entry with club, distance, and lie per stroke.
 *              Unlocks all 4 Strokes Gained categories (OTT, APP, ARG, Putting)
 *              and per-club usage stats.
 *
 * The preference is persisted to localStorage so it survives page reloads.
 * A round inherits the mode active when it was started and does not change
 * mid-round even if the global preference is later updated.
 */

import { createSignal } from 'solid-js';

export type TrackingMode = 'legacy' | 'advanced';

const STORAGE_KEY = 'golf-tracking-mode';

function readStored(): TrackingMode {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === 'legacy' || v === 'advanced') return v;
  } catch {
    // localStorage may be unavailable in some environments
  }
  return 'legacy';
}

const [trackingMode, _setTrackingMode] = createSignal<TrackingMode>(readStored());

export { trackingMode };

export function setTrackingMode(mode: TrackingMode) {
  try {
    localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // ignore
  }
  _setTrackingMode(mode);
}
