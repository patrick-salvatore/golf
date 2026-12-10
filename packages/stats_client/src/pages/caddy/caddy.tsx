/**
 * Caddy — full-screen GPS hole companion.
 *
 * Layout (mobile-first, edge-to-edge):
 *   ┌─────────────────────────────┐
 *   │  top overlay (hole + GPS)   │
 *   │                             │
 *   │        CaddyMap             │  ← fills remaining height
 *   │                             │
 *   ├─────────────────────────────┤
 *   │   hole navigation strip     │
 *   ├─────────────────────────────┤
 *   │   distance HUD              │
 *   └─────────────────────────────┘
 */

import {
  createEffect,
  createMemo,
  createResource,
  createSignal,
  For,
  onMount,
  Show,
} from 'solid-js';
import { A, useParams } from '@solidjs/router';
import * as turf from '@turf/turf';

import { CoursesLocalStore } from '~/lib/local';
import type { HoleDefinition } from '~/lib/db';
import { useGps, type GpsStatus } from '~/hooks/use_gps';
import { CaddyMap } from './caddy_map';
import { GpsPermissionPrompt } from '~/components/gps_permission_prompt';
import {
  nearestHazardDistance,
  nearestTeeDistance,
} from '~/pages/course_creator/trajectory_utils';
import { computeDynamicGreenDistances } from '~/pages/course_creator/geometry_utils';

// ── Helpers ───────────────────────────────────────────────────────────────────

function distColor(yards: number | null): string {
  if (yards === null) return 'text-slate-400';
  if (yards < 100) return 'text-red-400';
  if (yards < 175) return 'text-amber-400';
  return 'text-emerald-400';
}

function calcDist(
  fromLat: number | null,
  fromLng: number | null,
  toLat?: number | null,
  toLng?: number | null,
): number | null {
  if (!fromLat || !fromLng || !toLat || !toLng) return null;
  return Math.round(
    turf.distance(
      turf.point([fromLng, fromLat]),
      turf.point([toLng, toLat]),
      { units: 'yards' },
    ),
  );
}

const GPS_STATUS_LABEL: Record<GpsStatus, { dot: string; label: string }> = {
  idle:        { dot: 'bg-slate-500',             label: 'GPS off' },
  acquiring:   { dot: 'bg-amber-400 animate-ping', label: 'Acquiring…' },
  active:      { dot: 'bg-emerald-400',           label: 'GPS active' },
  denied:      { dot: 'bg-red-500',               label: 'Permission denied' },
  unavailable: { dot: 'bg-red-500',               label: 'Unavailable' },
};

const LAST_HOLE_KEY = 'caddy_last_hole';

// ── Component ─────────────────────────────────────────────────────────────────

export default function Caddy() {
  const params = useParams<{ courseId: string }>();
  const gps = useGps();

  // Load course with all hole definitions
  const [course] = createResource(() => params.courseId, async (id) => {
    return CoursesLocalStore.getById(Number(id));
  });

  // Current hole number (1-based), restored from localStorage
  const [holeNum, setHoleNum] = createSignal(1);

  // Tap-for-distance mode
  const [tapMode, setTapMode] = createSignal(false);
  const [tapDist, setTapDist] = createSignal<number | null>(null);

  // Permission prompt — dismissed lets the user keep using the map without GPS.
  const [promptDismissed, setPromptDismissed] = createSignal(false);
  const showPermissionPrompt = createMemo(
    () =>
      !promptDismissed() &&
      (gps.status() === 'denied' || gps.status() === 'unavailable'),
  );

  // Scrubber distances (updated live as the scrubber is dragged on the map)
  const [scrubberFrom, setScrubberFrom] = createSignal<number | null>(null);
  const [scrubberTo,   setScrubberTo]   = createSignal<number | null>(null);

  // Map layer visibility toggles
  const [showGreen,   setShowGreen]   = createSignal(true);   // on by default
  const [showHazards, setShowHazards] = createSignal(true);

  const handleGpsRetry = () => {
    setPromptDismissed(false);
    gps.start();
  };

  onMount(() => {
    // Restore last viewed hole for this course
    try {
      const stored = localStorage.getItem(LAST_HOLE_KEY);
      if (stored) {
        const { courseId, hole } = JSON.parse(stored);
        if (String(courseId) === params.courseId && hole >= 1 && hole <= 18) {
          setHoleNum(hole);
        }
      }
    } catch { /* ignore */ }

    gps.start();
  });

  // Persist hole selection
  createEffect(() => {
    try {
      localStorage.setItem(
        LAST_HOLE_KEY,
        JSON.stringify({ courseId: params.courseId, hole: holeNum() }),
      );
    } catch { /* ignore */ }
  });

  // Reset tap dist when exiting tap mode
  createEffect(() => {
    if (!tapMode()) setTapDist(null);
  });

  // Sorted hole definitions
  const holeDefs = createMemo((): HoleDefinition[] => {
    const defs = (course()?.holeDefinitions ?? []) as HoleDefinition[];
    return [...defs].sort((a, b) => (a.holeNumber ?? 0) - (b.holeNumber ?? 0));
  });

  const totalHoles = createMemo(() => holeDefs().length || 18);

  const currentHole = createMemo((): HoleDefinition | null => {
    return holeDefs().find((h) => h.holeNumber === holeNum()) ?? null;
  });

  // Distances from GPS to front / center / back (angle-aware when green polygon exists)
  const userLat = createMemo(() => gps.coords()?.lat ?? null);
  const userLng = createMemo(() => gps.coords()?.lng ?? null);

  const dynamicGreen = createMemo(() => {
    const lat = userLat();
    const lng = userLng();
    const hd = currentHole();
    if (!lat || !lng || !hd) return null;
    const greenPoly = hd.features?.greens?.[0]?.geometry;
    if (!greenPoly || greenPoly.type !== 'Polygon') return null;
    const center: [number, number] | null =
      hd.lat && hd.lng ? [hd.lng, hd.lat] : null;
    return computeDynamicGreenDistances([lng, lat], greenPoly, center);
  });

  const distCenter = createMemo(() =>
    dynamicGreen()?.centerYds ??
    calcDist(userLat(), userLng(), currentHole()?.lat, currentHole()?.lng),
  );
  const distFront = createMemo(() =>
    dynamicGreen()?.frontYds ??
    calcDist(userLat(), userLng(), currentHole()?.front_lat, currentHole()?.front_lng),
  );
  const distBack = createMemo(() =>
    dynamicGreen()?.backYds ??
    calcDist(userLat(), userLng(), currentHole()?.back_lat, currentHole()?.back_lng),
  );
  const greenDepth = createMemo(() => dynamicGreen()?.depthYds ?? null);

  // Hazard distances (nearest edge of each type from GPS)
  const hazards = createMemo(() => currentHole()?.features?.hazards ?? []);
  const hasHazards = createMemo(() => hazards().length > 0);

  const distWater = createMemo(() => {
    const lat = userLat(); const lng = userLng();
    if (!lat || !lng) return null;
    const w = nearestHazardDistance(lat, lng, hazards(), 'water');
    const lw = nearestHazardDistance(lat, lng, hazards(), 'lateral_water');
    if (w !== null && lw !== null) return Math.min(w, lw);
    return w ?? lw;
  });
  const distBunker = createMemo(() => {
    const lat = userLat(); const lng = userLng();
    if (!lat || !lng) return null;
    return nearestHazardDistance(lat, lng, hazards(), 'bunker');
  });
  const distOob = createMemo(() => {
    const lat = userLat(); const lng = userLng();
    if (!lat || !lng) return null;
    return nearestHazardDistance(lat, lng, hazards(), 'out_of_bounds');
  });

  // Distance from GPS to nearest tee box (shown in header info line)
  const distTee = createMemo(() => {
    const lat = userLat(); const lng = userLng();
    if (!lat || !lng) return null;
    const tees = currentHole()?.tee_boxes ?? [];
    return nearestTeeDistance(lat, lng, tees);
  });

  // Has at least one water / bunker / oob feature on this hole
  const hasWater = createMemo(() =>
    hazards().some(
      (h) =>
        h.properties?.hazardType === 'water' ||
        h.properties?.hazardType === 'lateral_water',
    ),
  );
  const hasBunker = createMemo(() => hazards().some((h) => h.properties?.hazardType === 'bunker'));
  const hasOob    = createMemo(() => hazards().some((h) => h.properties?.hazardType === 'out_of_bounds'));

  // Yardage from first tee box (for header display)
  const holeYardage = createMemo(() => {
    const tees = currentHole()?.tee_boxes ?? [];
    if (tees.length > 0) return tees[0].yardage;
    // Compute straight-line tee-to-pin from trajectory start
    const traj = currentHole()?.features?.trajectories?.[0]?.geometry as GeoJSON.LineString | undefined;
    if (traj?.coordinates?.length && currentHole()?.lat && currentHole()?.lng) {
      const start = traj.coordinates[0] as [number, number];
      return Math.round(
        turf.distance(
          turf.point(start),
          turf.point([currentHole()!.lng!, currentHole()!.lat!]),
          { units: 'yards' },
        ),
      );
    }
    return null;
  });

  const gpsInfo = createMemo(() => GPS_STATUS_LABEL[gps.status()]);

  // Navigation
  const prevHole = () => setHoleNum((n) => Math.max(1, n - 1));
  const nextHole = () => setHoleNum((n) => Math.min(totalHoles(), n + 1));

  const handleTapDistance = (yards: number) => setTapDist(yards);
  const handleScrubberMove = (distFrom: number | null, distTo: number | null) => {
    setScrubberFrom(distFrom);
    setScrubberTo(distTo);
  };

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    <div class="flex flex-col h-screen bg-slate-950 overflow-hidden">

      {/* ── Top overlay ── */}
      <div class="absolute top-0 inset-x-0 z-20 pointer-events-none">
        <div class="flex items-start justify-between px-4 pt-safe pt-3 pb-3 bg-gradient-to-b from-slate-950/90 to-transparent">
          {/* Back + course/hole info */}
          <div class="flex items-center gap-3 pointer-events-auto">
            <A
              href="/caddy"
              class="w-9 h-9 rounded-full bg-slate-800/80 backdrop-blur flex items-center justify-center text-slate-300 hover:text-white border border-white/10"
            >
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                <path fill-rule="evenodd" d="M9.707 16.707a1 1 0 01-1.414 0l-6-6a1 1 0 010-1.414l6-6a1 1 0 011.414 1.414L5.414 9H17a1 1 0 110 2H5.414l4.293 4.293a1 1 0 010 1.414z" clip-rule="evenodd"/>
              </svg>
            </A>
            <div>
              <div class="text-white font-bold leading-tight text-sm">
                {course()?.name ?? '…'}
              </div>
              <div class="text-slate-400 text-xs leading-tight">
                Hole {holeNum()} · Par {currentHole()?.par ?? '—'}
                <Show when={holeYardage()}>
                  {' '}· {holeYardage()} yds
                </Show>
                <Show when={distTee() !== null}>
                  {' '}·{' '}
                  <span class="text-violet-400">Tee {distTee()} yds</span>
                </Show>
              </div>
            </div>
          </div>

          {/* GPS status */}
          <button
            onClick={() => {
              if (gps.status() === 'denied' || gps.status() === 'unavailable') {
                setPromptDismissed(false);
              }
            }}
            class={`flex items-center gap-1.5 bg-slate-900/70 backdrop-blur px-3 py-1.5 rounded-full border pointer-events-auto transition-colors ${
              gps.status() === 'denied' || gps.status() === 'unavailable'
                ? 'border-red-500/40 hover:border-red-500/70 cursor-pointer'
                : 'border-white/10 cursor-default'
            }`}
          >
            <div class={`w-2 h-2 rounded-full flex-shrink-0 ${gpsInfo().dot}`} />
            <span class="text-xs text-slate-300 font-medium">{gpsInfo().label}</span>
            <Show when={gps.status() === 'denied' || gps.status() === 'unavailable'}>
              <svg xmlns="http://www.w3.org/2000/svg" class="h-3 w-3 text-red-400 ml-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2.5">
                <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
              </svg>
            </Show>
          </button>
        </div>
      </div>

      {/* ── Map (fills all space between top and bottom panels) ── */}
      {/* min-h-0 prevents flex children from overflowing their allocated space */}
      <div class="flex-1 relative min-h-0">
        <Show
          when={!course.loading}
          fallback={
            <div class="absolute inset-0 flex items-center justify-center bg-slate-950">
              <div class="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
            </div>
          }
        >
          <CaddyMap
            holeDef={currentHole()}
            userLat={userLat()}
            userLng={userLng()}
            userAccuracy={gps.coords()?.accuracy ?? null}
            tapMode={tapMode()}
            onTapDistance={handleTapDistance}
            onScrubberMove={handleScrubberMove}
            showGreen={showGreen()}
            showHazards={showHazards()}
          />
        </Show>

        {/* ── Pin distance legend — upper-right ── */}
        <Show when={showGreen() && (distFront() !== null || distCenter() !== null || distBack() !== null)}>
          <div class="absolute top-2 right-2 z-10 bg-slate-900/85 backdrop-blur-sm rounded-lg border border-white/10 px-3 py-2 flex flex-col gap-1.5 shadow-lg pointer-events-none">
            <Show when={distFront() !== null}>
              <div class="flex items-center gap-2">
                <div class="w-2.5 h-2.5 rounded-full bg-red-500 border border-white/40 flex-shrink-0" />
                <span class="text-[9px] font-bold uppercase tracking-wider text-slate-400 w-9">Front</span>
                <span class={`text-[11px] font-black font-mono leading-none ${distColor(distFront())}`}>{distFront()} <span class="text-[8px] font-normal text-slate-500">yds</span></span>
              </div>
            </Show>
            <Show when={distCenter() !== null}>
              <div class="flex items-center gap-2">
                <div class="w-2.5 h-2.5 rounded-full bg-white border border-slate-400 flex-shrink-0" />
                <span class="text-[9px] font-bold uppercase tracking-wider text-slate-400 w-9">Mid</span>
                <span class={`text-[11px] font-black font-mono leading-none ${distColor(distCenter())}`}>{distCenter()} <span class="text-[8px] font-normal text-slate-500">yds</span></span>
              </div>
            </Show>
            <Show when={distBack() !== null}>
              <div class="flex items-center gap-2">
                <div class="w-2.5 h-2.5 rounded-full bg-blue-500 border border-white/40 flex-shrink-0" />
                <span class="text-[9px] font-bold uppercase tracking-wider text-slate-400 w-9">Back</span>
                <span class={`text-[11px] font-black font-mono leading-none ${distColor(distBack())}`}>{distBack()} <span class="text-[8px] font-normal text-slate-500">yds</span></span>
              </div>
            </Show>
            <Show when={greenDepth() !== null && greenDepth()! > 0}>
              <div class="pt-1 border-t border-white/10 flex items-center justify-between text-[9px] text-slate-400">
                <span>Depth</span>
                <span class="font-mono font-bold text-emerald-400">{greenDepth()} yds</span>
              </div>
            </Show>
            <Show when={currentHole()?.elevation?.playsLikeDeltaYds !== undefined}>
              <div class="pt-1 border-t border-white/10 flex items-center justify-between text-[9px] text-slate-400">
                <span>Elev</span>
                <span class="font-mono font-bold text-amber-300">
                  {currentHole()!.elevation!.playsLikeDeltaYds! >= 0
                    ? `+${currentHole()!.elevation!.playsLikeDeltaYds}`
                    : currentHole()!.elevation!.playsLikeDeltaYds}{' '}
                  yds
                </span>
              </div>
            </Show>
          </div>
        </Show>

        {/* Hole Caddie Note pill — lower-left */}
        <Show when={currentHole()?.notes}>
          <div class="absolute bottom-2 left-2 right-2 z-10 bg-slate-900/85 backdrop-blur-sm border border-amber-500/25 rounded-lg px-3 py-1.5 text-[11px] text-amber-200/90 shadow-lg pointer-events-none truncate">
            <span class="font-bold text-amber-400">Note: </span>
            {currentHole()!.notes}
          </div>
        </Show>

        {/* GPS permission prompt — full-screen overlay */}
        <Show when={showPermissionPrompt()}>
          <GpsPermissionPrompt
            status={gps.status()}
            error={gps.error()}
            onRetry={handleGpsRetry}
            onDismiss={() => setPromptDismissed(true)}
          />
        </Show>

        {/* Tap mode banner */}
        <Show when={tapMode()}>
          <div class="absolute top-16 inset-x-4 z-20 flex items-center justify-between bg-amber-500/95 backdrop-blur text-slate-900 rounded-xl px-4 py-2.5 shadow-lg">
            <div class="flex items-center gap-2">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                <path fill-rule="evenodd" d="M6.672 1.911a1 1 0 10-1.932.518l.259.966a1 1 0 001.932-.518l-.26-.966zM2.429 4.74a1 1 0 10-.517 1.932l.966.259a1 1 0 00.517-1.932l-.966-.26zm8.814-.569a1 1 0 00-1.415-1.414l-.707.707a1 1 0 101.415 1.415l.707-.708zm-7.071 7.072l.707-.707A1 1 0 003.465 9.12l-.708.707a1 1 0 001.415 1.415zm3.2-5.171a1 1 0 00-1.3 1.3l4 10a1 1 0 001.823.075l1.38-2.759 3.018 3.02a1 1 0 001.414-1.415l-3.019-3.02 2.76-1.379a1 1 0 00-.076-1.822l-10-4z" clip-rule="evenodd"/>
              </svg>
              <span class="font-bold text-sm">
                {tapDist() !== null ? `${tapDist()} yds` : 'Tap map to measure distance'}
              </span>
            </div>
            <button
              onClick={() => setTapMode(false)}
              class="text-slate-900/60 hover:text-slate-900 text-xs font-bold"
            >
              Done
            </button>
          </div>
        </Show>
      </div>

      {/* ── Bottom panel ── */}
      <div class="flex-shrink-0 bg-slate-900/95 backdrop-blur-md border-t border-white/10 pb-safe">

        {/* Hole navigation strip */}
        <div class="flex items-center justify-between px-4 py-2.5 border-b border-white/5">
          <button
            onClick={prevHole}
            disabled={holeNum() <= 1}
            class="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-30 transition-colors"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
              <path fill-rule="evenodd" d="M12.707 5.293a1 1 0 010 1.414L9.414 10l3.293 3.293a1 1 0 01-1.414 1.414l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 0z" clip-rule="evenodd"/>
            </svg>
          </button>

          <div class="flex items-center gap-1 overflow-x-auto scrollbar-hide px-1">
            <For each={Array.from({ length: totalHoles() }, (_, i) => i + 1)}>
              {(n) => (
                <button
                  onClick={() => setHoleNum(n)}
                  class={`w-6 h-6 rounded-full text-[11px] font-bold transition-all flex-shrink-0 flex items-center justify-center ${
                    n === holeNum()
                      ? 'bg-emerald-500 text-white scale-110'
                      : 'text-slate-500 hover:text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {n}
                </button>
              )}
            </For>
          </div>

          <button
            onClick={nextHole}
            disabled={holeNum() >= totalHoles()}
            class="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-30 transition-colors"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
              <path fill-rule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clip-rule="evenodd"/>
            </svg>
          </button>
        </div>

        {/* Hazard distances — only rendered when this hole has hazard data */}
        <Show when={hasHazards()}>
          <div class="flex items-center gap-2 px-4 py-2 border-t border-white/5">
            <Show when={hasWater()}>
              <div class={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold font-mono flex-1 justify-center ${
                distWater() !== null && distWater()! < 30
                  ? 'bg-blue-500/20 border-blue-500/40 text-blue-300'
                  : 'bg-slate-800/80 border-white/10 text-slate-300'
              }`}>
                <span>💧</span>
                <span>{distWater() ?? '—'}</span>
                <span class="text-[9px] font-normal text-slate-500">yds</span>
              </div>
            </Show>

            <Show when={hasBunker()}>
              <div class={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold font-mono flex-1 justify-center ${
                distBunker() !== null && distBunker()! < 30
                  ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                  : 'bg-slate-800/80 border-white/10 text-slate-300'
              }`}>
                <span>🏖</span>
                <span>{distBunker() ?? '—'}</span>
                <span class="text-[9px] font-normal text-slate-500">yds</span>
              </div>
            </Show>

            <Show when={hasOob()}>
              <div class={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold font-mono flex-1 justify-center ${
                distOob() !== null && distOob()! < 30
                  ? 'bg-red-500/20 border-red-500/50 text-red-300'
                  : 'bg-slate-800/80 border-white/10 text-slate-300'
              }`}>
                <span>🚩</span>
                <span>{distOob() ?? '—'}</span>
                <span class="text-[9px] font-normal text-slate-500">yds</span>
              </div>
            </Show>
          </div>
        </Show>

        {/* Scrubber readout — always shown when the flag is set */}
        <Show when={scrubberFrom() !== null || scrubberTo() !== null}>
          <div class="flex items-center gap-2 px-4 py-2 border-t border-white/5">
            <div class="flex-1 flex items-center justify-center gap-1.5 bg-slate-800/60 rounded-lg px-3 py-1.5 border border-amber-500/20">
              <span class="text-[9px] font-bold uppercase tracking-widest text-amber-500/80">From</span>
              <span class="font-mono font-black text-amber-400 text-base leading-none">
                {scrubberFrom() ?? '—'}
              </span>
              <span class="text-[9px] text-slate-600">yds</span>
            </div>
            {/* Ruler icon between the two readings */}
            <div class="text-slate-600 text-xs select-none">⇔</div>
            <div class="flex-1 flex items-center justify-center gap-1.5 bg-slate-800/60 rounded-lg px-3 py-1.5 border border-emerald-500/20">
              <span class="text-[9px] font-bold uppercase tracking-widest text-emerald-500/80">To Flag</span>
              <span class="font-mono font-black text-emerald-400 text-base leading-none">
                {scrubberTo() ?? '—'}
              </span>
              <span class="text-[9px] text-slate-600">yds</span>
            </div>
          </div>
        </Show>

        {/* Map layer toggles + tap mode */}
        <div class="flex items-center gap-2 px-4 py-2 border-t border-white/5">
          <button
            onClick={() => setShowGreen((v) => !v)}
            class={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg border text-xs font-bold transition-all ${
              showGreen()
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                : 'bg-slate-800/60 border-white/8 text-slate-500 hover:text-slate-300'
            }`}
          >
            <span>⛳</span>
            <span>Green</span>
          </button>
          <button
            onClick={() => setShowHazards((v) => !v)}
            class={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg border text-xs font-bold transition-all ${
              showHazards()
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-400'
                : 'bg-slate-800/60 border-white/8 text-slate-500 hover:text-slate-300'
            }`}
          >
            <span>⚠️</span>
            <span>Hazards</span>
          </button>
          <button
            onClick={() => setTapMode((m) => !m)}
            class={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg border text-xs font-bold transition-all ${
              tapMode()
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-400'
                : 'bg-slate-800/60 border-white/8 text-slate-500 hover:text-slate-300'
            }`}
            title="Tap for distance"
          >
            <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" viewBox="0 0 20 20" fill="currentColor">
              <path fill-rule="evenodd" d="M6.672 1.911a1 1 0 10-1.932.518l.259.966a1 1 0 001.932-.518l-.26-.966zM2.429 4.74a1 1 0 10-.517 1.932l.966.259a1 1 0 00.517-1.932l-.966-.26zm8.814-.569a1 1 0 00-1.415-1.414l-.707.707a1 1 0 101.415 1.415l.707-.708zm-7.071 7.072l.707-.707A1 1 0 003.465 9.12l-.708.707a1 1 0 001.415 1.415zm3.2-5.171a1 1 0 00-1.3 1.3l4 10a1 1 0 001.823.075l1.38-2.759 3.018 3.02a1 1 0 001.414-1.415l-3.019-3.02 2.76-1.379a1 1 0 00-.076-1.822l-10-4z" clip-rule="evenodd"/>
            </svg>
            <span>Tap</span>
          </button>
        </div>
      </div>
    </div>
  );
}
