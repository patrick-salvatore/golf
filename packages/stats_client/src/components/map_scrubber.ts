/**
 * MapScrubber — freely draggable distance ruler for MapLibre maps.
 *
 * Layout (vertical, centered on the coordinate):
 *
 *        [ from: X yds ]
 *               ●
 *        [ to:   Y yds ]
 *
 * The dot sits exactly at the map coordinate (anchor:'center'). Both
 * labels are absolutely positioned above and below the dot. Values are
 * mutated via direct DOM writes on every drag frame — no signal overhead.
 *
 * Usage:
 *   const s = new MapScrubber(map, [lng, lat], ({ distFrom, distTo }) => …);
 *   s.setAnchors(fromCoord, toCoord);   // call after creating or on GPS update
 *   s.setPosition([lng, lat]);          // reposition programmatically
 *   s.remove();                         // cleanup
 */

import maplibregl from 'maplibre-gl';
import * as turf from '@turf/turf';

// ── Types ──────────────────────────────────────────────────────────────────────

export interface ScrubberMoveEvent {
  position: [number, number];
  /** Yards from the `from` anchor to the scrubber dot. null when no from-anchor. */
  distFrom: number | null;
  /** Yards from the scrubber dot to the `to` anchor. null when no to-anchor. */
  distTo: number | null;
}

// ── Class ──────────────────────────────────────────────────────────────────────

export class MapScrubber {
  private readonly marker: maplibregl.Marker;
  private readonly fromLabel: HTMLElement;
  private readonly toLabel: HTMLElement;
  private fromCoord: [number, number] | null = null;
  private toCoord: [number, number] | null = null;
  private readonly onMoveCb: (evt: ScrubberMoveEvent) => void;

  constructor(
    map: maplibregl.Map,
    initialPos: [number, number],
    onMove: (evt: ScrubberMoveEvent) => void,
  ) {
    this.onMoveCb = onMove;

    const parts = mkScrubberEl();
    this.fromLabel = parts.fromLabel;
    this.toLabel   = parts.toLabel;

    this.marker = new maplibregl.Marker({
      element:   parts.el,
      anchor:    'center',
      draggable: true,
    })
      .setLngLat(initialPos)
      .addTo(map);

    // Update labels + emit on every drag frame
    this.marker.on('drag', () => {
      const { lng, lat } = this.marker.getLngLat();
      this.compute([lng, lat]);
    });
  }

  /**
   * Set (or replace) the from/to anchor coordinates and recompute label values.
   * Call this after construction and whenever the GPS position changes.
   */
  setAnchors(from: [number, number] | null, to: [number, number] | null): void {
    this.fromCoord = from;
    this.toCoord   = to;
    const { lng, lat } = this.marker.getLngLat();
    this.compute([lng, lat]);
  }

  /** Move the scrubber dot to a new position and recompute distances. */
  setPosition(pos: [number, number]): void {
    this.marker.setLngLat(pos);
    this.compute(pos);
  }

  /** Returns the scrubber's current map coordinate. */
  getPosition(): [number, number] {
    const { lng, lat } = this.marker.getLngLat();
    return [lng, lat];
  }

  /** Remove the marker from the map. */
  remove(): void {
    this.marker.remove();
  }

  // ── Private ─────────────────────────────────────────────────────────────────

  private compute(pos: [number, number]): void {
    const distFrom = this.fromCoord
      ? Math.round(
          turf.distance(turf.point(this.fromCoord), turf.point(pos), { units: 'yards' }),
        )
      : null;

    const distTo = this.toCoord
      ? Math.round(
          turf.distance(turf.point(pos), turf.point(this.toCoord), { units: 'yards' }),
        )
      : null;

    // Direct DOM mutation — avoids any reactive-signal overhead on every frame
    this.fromLabel.textContent = distFrom !== null ? `${distFrom} yds` : '—';
    this.toLabel.textContent   = distTo   !== null ? `${distTo} yds`   : '—';

    this.onMoveCb({ position: pos, distFrom, distTo });
  }
}

// ── DOM factory ────────────────────────────────────────────────────────────────

interface ScrubberParts {
  el: HTMLElement;
  fromLabel: HTMLElement;
  toLabel: HTMLElement;
}

function mkScrubberEl(): ScrubberParts {
  const DOT_SIZE = 22;    // px — diameter of draggable dot (touch-friendly)
  const GAP      = 8;     // px — space between dot edge and label edge

  // The dot IS the marker element passed to MapLibre.
  // anchor:'center' puts its centre exactly on the coordinate.
  // pointer-events must be auto (the default) so MapLibre's draggable
  // handler fires on press — if it were 'none' the event would fall through
  // to the map canvas and trigger a pan instead of a drag.
  const dot = document.createElement('div');
  dot.style.cssText =
    `position:relative;` +
    `width:${DOT_SIZE}px;height:${DOT_SIZE}px;border-radius:50%;` +
    'background:#f8fafc;border:3px solid #0f172a;' +
    'box-shadow:0 0 0 2px rgba(255,255,255,0.55),0 3px 10px rgba(0,0,0,0.65);' +
    'cursor:grab;user-select:none;touch-action:none;' +
    'flex-shrink:0;';

  // ── Shared label style ─────────────────────────────────────────────────────
  // Labels are absolutely positioned relative to the dot.
  // left:50% + translateX(-50%) centres them horizontally on the dot.
  // pointer-events:none so they never intercept drag/click events.
  const PILL_BASE =
    'position:absolute;left:50%;transform:translateX(-50%);' +
    'background:rgba(10,18,36,0.90);backdrop-filter:blur(6px);color:#f1f5f9;' +
    'font-size:11px;font-weight:700;font-family:ui-monospace,monospace;' +
    'padding:2px 8px;border-radius:6px;white-space:nowrap;' +
    'box-shadow:0 2px 8px rgba(0,0,0,0.55);pointer-events:none;';

  // ── From label — sits ABOVE the dot ───────────────────────────────────────
  const fromLabel = document.createElement('div');
  fromLabel.style.cssText =
    PILL_BASE +
    `bottom:calc(100% + ${GAP}px);` +
    'border:1px solid rgba(251,191,36,0.35);';   // amber tint — "from" side
  fromLabel.textContent = '—';

  // ── To label — sits BELOW the dot ─────────────────────────────────────────
  const toLabel = document.createElement('div');
  toLabel.style.cssText =
    PILL_BASE +
    `top:calc(100% + ${GAP}px);` +
    'border:1px solid rgba(52,211,153,0.35);';   // emerald tint — "to" side
  toLabel.textContent = '—';

  dot.appendChild(fromLabel);
  dot.appendChild(toLabel);

  return { el: dot, fromLabel, toLabel };
}
