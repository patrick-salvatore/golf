/**
 * PreviewPanel — right sidebar for Course Preview mode.
 *
 * Shows:
 *   - Hole info (par, yardage from selected tee)
 *   - Hole navigation (prev / dots / next)
 *   - Tee box selector
 *   - Live distances from/to the draggable scrubber
 *   - Landing arc size selector (61 / 71 / 85 yds)
 */

import { For, Index, Show } from 'solid-js';
import * as turf from '@turf/turf';
import type { HoleDefinition } from '~/lib/db';
import { SCRUBBER_ARC_WIDTH, ScrubberArcWidth } from './types';

export interface PreviewPanelProps {
  // Hole
  holeDef: HoleDefinition | null;
  courseName: string;
  holeNum: number;
  totalHoles: number;
  onPrevHole: () => void;
  onNextHole: () => void;
  onHoleSelect: (n: number) => void;

  // Tee selection
  selectedTeeIndex: number;
  onTeeChange: (idx: number) => void;

  // Scrubber distances (driven by PreviewMap callbacks)
  distFromTee: number | null;
  distToFlag: number | null;
  fairwayWidth?: number | null;

  // 3D Terrain
  is3D?: boolean;
  onToggle3D?: () => void;

  // Arc
  arcSize: ScrubberArcWidth;
  onArcSizeChange: (size: ScrubberArcWidth) => void;

  // Shot viewer
  shotViewerActive:    boolean;
  onToggleShotViewer:  () => void;
  shotAnchors:         [number, number][];
  placingShot:         boolean;
  onPlanNextShot:      () => void;
  onCancelPlacing:     () => void;
  onClearShots:        () => void;
}

const TEE_COLORS: Record<string, string> = {
  white: 'bg-white border-slate-300 text-slate-900',
  yellow: 'bg-yellow-400 border-yellow-500 text-slate-900',
  blue: 'bg-blue-500 border-blue-400 text-white',
  red: 'bg-red-500 border-red-400 text-white',
  gold: 'bg-amber-400 border-amber-500 text-slate-900',
  black: 'bg-slate-900 border-slate-600 text-white',
  green: 'bg-emerald-500 border-emerald-400 text-white',
  silver: 'bg-slate-400 border-slate-300 text-white',
};

export const PreviewPanel = (props: PreviewPanelProps) => {
  const tees = () => props.holeDef?.tee_boxes ?? [];
  const activeTee = () => tees()[props.selectedTeeIndex] ?? tees()[0] ?? null;
  const holeYardage = () => activeTee()?.yardage ?? null;

  return (
    <div class="w-80 bg-slate-900 border-l border-slate-800 flex flex-col z-10 shadow-xl overflow-y-auto">
      {/* ── Hole info ── */}
      <div class="px-5 pt-5 pb-4 border-b border-slate-800">
        <div class="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">
          {props.courseName}
        </div>
        <div class="flex items-baseline gap-3">
          <span class="text-3xl font-black text-white">
            Hole {props.holeNum}
          </span>
          <span class="text-slate-400 text-sm font-bold">
            Par {props.holeDef?.par ?? '—'}
          </span>
          <Show when={holeYardage()}>
            <span class="text-emerald-400 text-sm font-bold ml-auto">
              {holeYardage()} yds
            </span>
          </Show>
        </div>

        {/* Elevation / Plays Like badge + 3D toggle */}
        <div class="mt-2.5 flex items-center gap-2 flex-wrap">
          <Show when={props.holeDef?.elevation?.deltaFeet !== undefined}>
            {(() => {
              const elev = props.holeDef!.elevation!;
              const deltaFt = elev.deltaFeet ?? 0;
              const playsLike = elev.playsLikeDeltaYds ?? 0;
              const uphill = deltaFt >= 0;
              return (
                <div class="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 border border-white/10 text-[11px] font-bold">
                  <span class={uphill ? 'text-amber-400' : 'text-sky-400'}>
                    {uphill ? '▲' : '▼'} {Math.abs(deltaFt)} ft
                  </span>
                  <span class="text-slate-500">·</span>
                  <span class="text-slate-200 font-mono">
                    Plays {playsLike >= 0 ? `+${playsLike}` : playsLike} yds
                  </span>
                </div>
              );
            })()}
          </Show>
          <Show when={props.onToggle3D}>
            <button
              onClick={props.onToggle3D}
              class={`ml-auto px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                props.is3D
                  ? 'bg-sky-500/20 border-sky-400 text-sky-300'
                  : 'bg-slate-800 border-white/10 text-slate-400 hover:text-white'
              }`}
            >
              {props.is3D ? '⛰️ 3D On' : '⛰️ 3D View'}
            </button>
          </Show>
        </div>

        <Show when={props.holeDef?.notes}>
          <div class="mt-2.5 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2.5 py-2 text-[11px] text-amber-200/90 leading-snug">
            <span class="font-bold text-amber-400">Caddie Note: </span>
            {props.holeDef!.notes}
          </div>
        </Show>
      </div>

      {/* ── Hole navigation ── */}
      <div class="px-4 py-3 border-b border-slate-800">
        <div class="flex items-center gap-2">
          <button
            onClick={props.onPrevHole}
            disabled={props.holeNum <= 1}
            class="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-30 transition-colors flex-shrink-0"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              class="h-4 w-4"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path
                fill-rule="evenodd"
                d="M12.707 5.293a1 1 0 010 1.414L9.414 10l3.293 3.293a1 1 0 01-1.414 1.414l-4-4a1 1 0 010-1.414l4-4a1 1 0 011.414 0z"
                clip-rule="evenodd"
              />
            </svg>
          </button>

          <div class="flex-1 flex items-center gap-1 overflow-x-auto scrollbar-hide justify-center">
            <For
              each={Array.from({ length: props.totalHoles }, (_, i) => i + 1)}
            >
              {(n) => (
                <button
                  onClick={() => props.onHoleSelect(n)}
                  class={`w-5 h-5 rounded-full text-[10px] font-bold flex-shrink-0 transition-all flex items-center justify-center ${
                    n === props.holeNum
                      ? 'bg-emerald-500 text-white scale-110'
                      : 'text-slate-600 hover:text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {n}
                </button>
              )}
            </For>
          </div>

          <button
            onClick={props.onNextHole}
            disabled={props.holeNum >= props.totalHoles}
            class="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-30 transition-colors flex-shrink-0"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              class="h-4 w-4"
              viewBox="0 0 20 20"
              fill="currentColor"
            >
              <path
                fill-rule="evenodd"
                d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z"
                clip-rule="evenodd"
              />
            </svg>
          </button>
        </div>
      </div>

      {/* ── Tee box selector ── */}
      <Show when={tees().length > 0}>
        <div class="px-5 py-4 border-b border-slate-800">
          <h3 class="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-3">
            Playing From
          </h3>
          <div class="space-y-1.5">
            <For each={tees()}>
              {(tb, i) => {
                const colorClass =
                  TEE_COLORS[tb.color?.toLowerCase()] ??
                  'bg-slate-700 border-slate-600 text-white';
                const isSelected = () => i() === props.selectedTeeIndex;
                return (
                  <button
                    onClick={() => props.onTeeChange(i())}
                    class={`w-full flex items-center gap-3 px-3 py-2 rounded-xl border transition-all ${
                      isSelected()
                        ? 'ring-2 ring-emerald-500 ring-offset-2 ring-offset-slate-900 bg-slate-800 border-white/20'
                        : 'bg-slate-800/50 border-white/5 hover:bg-slate-800 hover:border-white/10'
                    }`}
                  >
                    <div
                      class={`w-4 h-4 rounded-sm border flex-shrink-0 ${colorClass}`}
                    />
                    <span class="text-sm font-semibold text-white capitalize flex-1 text-left">
                      {tb.name || tb.color || `Tee ${i() + 1}`}
                    </span>
                    <Show when={tb.yardage}>
                      <span class="text-xs font-mono text-slate-400">
                        {tb.yardage} yds
                      </span>
                    </Show>
                    <Show when={isSelected()}>
                      <div class="w-2 h-2 rounded-full bg-emerald-400" />
                    </Show>
                  </button>
                );
              }}
            </For>
          </div>
        </div>
      </Show>

      {/* ── Scrubber distances ── */}
      <div class="px-5 py-4 border-b border-slate-800">
        <h3 class="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-3">
          Drag Marker on Map
        </h3>
        <div class="grid grid-cols-2 gap-3">
          <div class="bg-slate-800 rounded-xl p-3 text-center border border-white/5">
            <div class="text-[9px] font-bold text-slate-500 uppercase tracking-widest mb-1">
              From Tee
            </div>
            <div class="text-2xl font-black font-mono text-amber-400">
              {props.distFromTee ?? '—'}
            </div>
            <div class="text-[9px] text-slate-600 uppercase tracking-wide">
              yds
            </div>
          </div>
          <div class="bg-slate-800 rounded-xl p-3 text-center border border-white/5">
            <div class="text-[9px] font-bold text-slate-500 uppercase tracking-widest mb-1">
              To Flag
            </div>
            <div class="text-2xl font-black font-mono text-emerald-400">
              {props.distToFlag ?? '—'}
            </div>
            <div class="text-[9px] text-slate-600 uppercase tracking-wide">
              yds
            </div>
          </div>
        </div>
        <Show when={props.distFromTee !== null && props.distToFlag !== null}>
          <div class="mt-2 flex items-center justify-center gap-3 text-[10px] text-slate-500">
            <span>Total: {(props.distFromTee ?? 0) + (props.distToFlag ?? 0)} yds</span>
            <Show when={props.fairwayWidth}>
              <span class="text-lime-400 font-bold">
                Fairway Width: {props.fairwayWidth} yds
              </span>
            </Show>
          </div>
        </Show>
      </div>

      {/* ── Shot viewer ── */}
      <div class="px-5 py-4 border-b border-slate-800">
        <div class="flex items-center justify-between mb-3">
          <h3 class="text-[10px] font-bold text-slate-500 uppercase tracking-widest">
            Shot Viewer
          </h3>
          <button
            onClick={props.onToggleShotViewer}
            class={`text-xs px-2.5 py-1 rounded-lg font-bold border transition-all ${
              props.shotViewerActive
                ? 'bg-amber-500/20 border-amber-500/40 text-amber-400'
                : 'bg-slate-800 border-white/10 text-slate-400 hover:text-white hover:bg-slate-700'
            }`}
          >
            {props.shotViewerActive ? 'On' : 'Off'}
          </button>
        </div>

        <Show when={props.shotViewerActive}>
          {/* Shot chain distances */}
          <Show when={props.shotAnchors.length > 0}>
            <div class="space-y-1 mb-3">
              <Index each={props.shotAnchors}>
                {(anchor, idx) => {
                  const prevCoord = () =>
                    idx === 0
                      ? (props.holeDef
                          ? (() => {
                              const tees = props.holeDef!.tee_boxes ?? [];
                              const tb   = tees[props.selectedTeeIndex] ?? tees[0];
                              return tb?.lat && tb?.lng
                                ? ([tb.lng, tb.lat] as [number, number])
                                : null;
                            })()
                          : null)
                      : props.shotAnchors[idx - 1];
                  const dist = () => {
                    const from = prevCoord();
                    if (!from) return null;
                    return Math.round(
                      turf.distance(turf.point(from), turf.point(anchor()), { units: 'yards' }),
                    );
                  };
                  return (
                    <div class="flex items-center gap-2 bg-slate-800 rounded-lg px-3 py-1.5">
                      <div class="w-4 h-4 rounded-full bg-amber-500 border border-white/30 flex items-center justify-center text-[8px] font-black text-black flex-shrink-0">
                        {idx + 1}
                      </div>
                      <span class="text-[10px] text-slate-500 flex-1">
                        {idx === 0 ? 'Tee' : `Shot ${idx}`} → Landing {idx + 1}
                      </span>
                      <span class="text-xs font-black font-mono text-amber-400">
                        {dist() ?? '—'} <span class="text-[8px] font-normal text-slate-500">yds</span>
                      </span>
                    </div>
                  );
                }}
              </Index>
            </div>
          </Show>

          {/* Controls */}
          <Show when={props.placingShot}>
            <div class="bg-amber-500/10 border border-amber-500/30 rounded-xl px-3 py-2.5 mb-2">
              <p class="text-[11px] text-amber-400 font-bold mb-1">Tap the map to place your landing zone</p>
              <button
                onClick={props.onCancelPlacing}
                class="text-[10px] text-slate-500 hover:text-slate-300 transition-colors"
              >
                Cancel
              </button>
            </div>
          </Show>

          <Show when={!props.placingShot}>
            <button
              onClick={props.onPlanNextShot}
              class="w-full py-2 rounded-xl text-sm font-bold border border-amber-500/30 bg-amber-500/10 text-amber-400 hover:bg-amber-500/20 transition-all mb-2"
            >
              + Plan next shot
            </button>
          </Show>

          <Show when={props.shotAnchors.length > 0}>
            <button
              onClick={props.onClearShots}
              class="w-full py-1.5 rounded-lg text-xs font-bold border border-white/5 bg-slate-800/60 text-slate-500 hover:text-slate-300 transition-colors"
            >
              Clear all shots
            </button>
          </Show>
        </Show>
      </div>

      {/* ── Arc size ── */}
      <div class="px-5 py-4">
        <h3 class="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">
          Landing Arc Width
        </h3>
        <p class="text-[10px] text-slate-600 mb-3">
          Perpendicular spread at scrubber position (shot direction arc)
        </p>
        <div class="flex gap-2">
          {(SCRUBBER_ARC_WIDTH).map((size) => (
            <button
              onClick={() => props.onArcSizeChange(size)}
              class={`flex-1 py-2.5 rounded-xl text-sm font-bold border transition-all ${
                props.arcSize === size
                  ? 'bg-white text-slate-900 border-white shadow-lg'
                  : 'bg-slate-800 text-slate-400 border-white/10 hover:bg-slate-700 hover:text-white'
              }`}
            >
              {size}
              <span class="text-[9px] font-normal block">yds</span>
            </button>
          ))}
        </div>
      </div>

      {/* ── Tip ── */}
      <div class="px-5 pb-5 mt-auto">
        <div class="bg-slate-800/50 rounded-xl p-3 border border-white/5">
          <p class="text-[10px] text-slate-500 leading-relaxed">
            Drag the marker anywhere on the map. Left label shows carry from the
            tee; right label shows remaining distance to the flag. The arc shows{' '}
            <strong class="text-slate-400">{props.arcSize} yds</strong> of
            lateral spread.
          </p>
        </div>
      </div>
    </div>
  );
};
