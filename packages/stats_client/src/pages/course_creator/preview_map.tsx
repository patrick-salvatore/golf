/**
 * PreviewMap — read-only satellite map for Course Preview mode.
 *
 * Features:
 *   - Map oriented so tee → green reads bottom-to-top (turf bearing)
 *   - All hole features rendered (trajectory, green, hazards, slopes)
 *   - Tee box markers (selected one highlighted)
 *   - Front / center / back pin markers with yardage labels
 *   - Freely draggable scrubber (MapScrubber) measuring:
 *       from: selected tee box → scrubber dot
 *       to:   scrubber dot → middle flag
 *   - Landing arc centred on scrubber, perpendicular to tee→dot bearing
 *     (arc length = arcSizeYards, radius = arcSizeYards / π so the
 *      semicircle's arc length equals the chosen value)
 */

import { Show, createEffect, createSignal, onCleanup, onMount } from 'solid-js';
import maplibregl from 'maplibre-gl';
import * as turf from '@turf/turf';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { HoleDefinition, TeeBox } from '~/lib/db';
import { SATELLITE_STYLE } from './map_editor_utils';
import {
  isValidTrajectory,
  getDistanceMarkers,
  getTrajectoryForTee,
  hazardDistanceLabels,
} from './trajectory_utils';
import {
  computeDynamicGreenDistances,
  computeFairwayWidthAtPoint,
} from './geometry_utils';
import { TERRARIUM_DEM_SOURCE } from './elevation_utils';
import type { HoleFeature } from './types';
import { MapScrubber } from '~/components/map_scrubber';

// ── Source / layer IDs ────────────────────────────────────────────────────────

const SRC = {
  trajectory:    'prev-trajectory',
  distMarkers:   'prev-dist-markers',
  fairways:      'prev-fairways',
  fairwayWidth:  'prev-fairway-width',
  greens:        'prev-greens',
  slopes:        'prev-slopes',
  hazardWater:   'prev-hazard-water',
  hazardLateral: 'prev-hazard-lateral',
  hazardBunker:  'prev-hazard-bunker',
  hazardOob:     'prev-hazard-oob',
  hazardTrees:   'prev-hazard-trees',
  layups:        'prev-layups',
  arc:           'prev-arc',
  hazardLabels:  'prev-hazard-labels',
  shotPath:      'prev-shot-path',
} as const;

const LYR = {
  fairwaysFill:      'prev-fairways-fill',
  fairwaysLine:      'prev-fairways-line',
  fairwayWidthLine:  'prev-fairway-width-line',
  trajectoryLine:    'prev-trajectory-line',
  distLabels:        'prev-dist-labels',
  greensFill:        'prev-greens-fill',
  greensLine:        'prev-greens-line',
  slopeHeat:         'prev-slope-heat',
  hazardWaterFill:   'prev-hazard-water-fill',
  hazardWaterLine:   'prev-hazard-water-line',
  hazardLateralFill: 'prev-hazard-lateral-fill',
  hazardLateralLine: 'prev-hazard-lateral-line',
  hazardBunkerFill:  'prev-hazard-bunker-fill',
  hazardBunkerLine:  'prev-hazard-bunker-line',
  hazardOobLine:     'prev-hazard-oob-line',
  hazardTreesFill:   'prev-hazard-trees-fill',
  hazardTreesLine:   'prev-hazard-trees-line',
  layupDots:         'prev-layup-dots',
  layupLabels:       'prev-layup-labels',
  arcLine:           'prev-arc-line',
  hazardLabelDots:   'prev-hazard-label-dots',
  hazardLabelText:   'prev-hazard-label-text',
  shotPathLine:      'prev-shot-path-line',
} as const;

// ── Props ─────────────────────────────────────────────────────────────────────

export interface PreviewMapProps {
  holeDef:          HoleDefinition | null;
  selectedTeeIndex: number;
  arcSizeYards:     number;
  is3D?:            boolean;
  onScrubberMove:   (distFromTee: number | null, distToFlag: number | null) => void;
  onFairwayWidth?:  (widthYds: number | null) => void;

  // ── Shot viewer ────────────────────────────────────────────────────────────
  /** Confirmed landing zones in the shot chain (in order). */
  shotAnchors?:  [number, number][];
  /** When true, the next map tap places a new anchor. */
  placingShot?:  boolean;
  /** Fired when the user taps the map while placingShot is true. */
  onShotPlaced?: (coord: [number, number]) => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function getActiveTee(
  hd: HoleDefinition,
  idx: number,
): [number, number] | null {
  const tees = hd.tee_boxes ?? [];
  const tb = tees[idx] ?? tees[0];
  if (tb?.lat && tb?.lng) return [tb.lng, tb.lat];
  // Fall back to this tee's trajectory start, then first trajectory, then legacy
  const teeTraj = hd.features ? getTrajectoryForTee(hd.features, idx) : null;
  const traj =
    (teeTraj?.geometry as GeoJSON.LineString | undefined) ??
    (hd.features?.trajectories?.[0]?.geometry as
      | GeoJSON.LineString
      | undefined) ??
    hd.trajectory;
  if (traj?.coordinates?.length) return traj.coordinates[0] as [number, number];
  return null;
}

function toFC(features: GeoJSON.Feature[]): GeoJSON.FeatureCollection {
  return { type: 'FeatureCollection', features };
}

// ── Component ─────────────────────────────────────────────────────────────────

export const PreviewMap = (props: PreviewMapProps) => {
  let container: HTMLDivElement | undefined;

  let map: maplibregl.Map | null = null;
  let scrubber: MapScrubber | null = null;
  let pinMarkers: maplibregl.Marker[] = [];
  let teeMarkers: maplibregl.Marker[] = [];
  let anchorMarkers: maplibregl.Marker[] = [];
  // Current hole's hazards — kept in sync with the hole data effect so the
  // scrubber callback (which fires outside that effect) can reference them.
  let currentHazards: HoleFeature<'hazard'>[] = [];
  let currentFairways: HoleFeature<'fairway'>[] = [];
  let currentGreenPoly: GeoJSON.Polygon | null = null;
  // Current hole's trajectory — used to align the arc to the fairway tangent.
  let currentTraj: GeoJSON.LineString | null = null;
  // Per-hazard far-edge location along the trajectory (km from tee).
  // Precomputed at hole-load time; used by the shot viewer to hide past hazards.
  let hazardFarLocations: Map<HoleFeature<'hazard'>, number> = new Map();

  const [mapReady, setMapReady] = createSignal(false);

  // Pin yardages — driven by the hole data effect (angle-aware when green polygon exists)
  const [frontYds, setFrontYds] = createSignal<number | null>(null);
  const [centerYds, setCenterYds] = createSignal<number | null>(null);
  const [backYds, setBackYds] = createSignal<number | null>(null);
  const [greenDepthYds, setGreenDepthYds] = createSignal<number | null>(null);

  // ── Init ──────────────────────────────────────────────────────────────────

  onMount(() => {
    requestAnimationFrame(() => {
      if (!container || map) return;

      map = new maplibregl.Map({
        container,
        style: SATELLITE_STYLE as any,
        center: [-82.0226, 33.5021],
        zoom: 16,
        attributionControl: false,
        pitchWithRotate: true,
        maxPitch: 65,
      });

      map.addControl(new maplibregl.AttributionControl({ compact: true }));

      map.on('load', () => {
        map!.resize();
        initSources();
        setMapReady(true);
      });

      // Shot viewer: intercept map clicks when placing a new anchor
      map.on('click', (e) => {
        if (props.placingShot) {
          props.onShotPlaced?.([e.lngLat.lng, e.lngLat.lat]);
        }
      });
    });
  });

  // ── Sources + layers ──────────────────────────────────────────────────────

  const initSources = () => {
    if (!map) return;
    const empty: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: [],
    };

    for (const id of Object.values(SRC)) {
      map.addSource(id, { type: 'geojson', data: empty });
    }

    // Terrarium DEM source for optional 3D terrain flyover
    if (!map.getSource('terrarium-dem')) {
      map.addSource('terrarium-dem', TERRARIUM_DEM_SOURCE as any);
    }

    // Fairways (bottom-most vector layer)
    map.addLayer({
      id: LYR.fairwaysFill,
      type: 'fill',
      source: SRC.fairways,
      paint: { 'fill-color': '#84cc16', 'fill-opacity': 0.16 },
    });
    map.addLayer({
      id: LYR.fairwaysLine,
      type: 'line',
      source: SRC.fairways,
      paint: { 'line-color': '#a3e635', 'line-width': 1.5, 'line-opacity': 0.65 },
    });
    map.addLayer({
      id: LYR.fairwayWidthLine,
      type: 'line',
      source: SRC.fairwayWidth,
      paint: {
        'line-color': '#bef264',
        'line-width': 2.5,
        'line-dasharray': [2, 2],
      },
    });

    // Trajectory
    map.addLayer({
      id: LYR.trajectoryLine,
      type: 'line',
      source: SRC.trajectory,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#f59e0b',
        'line-width': 2.5,
        'line-dasharray': [3, 2],
        'line-opacity': 0.9,
      },
    });
    map.addLayer({
      id: LYR.distLabels,
      type: 'symbol',
      source: SRC.distMarkers,
      layout: {
        'text-field': ['get', 'label'],
        'text-font': ['Open Sans Regular'],
        'text-size': 11,
        'text-offset': [0, -1.4],
        'text-anchor': 'bottom',
        'text-allow-overlap': false,
      },
      paint: {
        'text-color': '#fef9c3',
        'text-halo-color': '#1a1a1a',
        'text-halo-width': 1.5,
      },
    });

    // Green
    map.addLayer({
      id: LYR.greensFill,
      type: 'fill',
      source: SRC.greens,
      paint: { 'fill-color': '#22c55e', 'fill-opacity': 0.35 },
    });
    map.addLayer({
      id: LYR.greensLine,
      type: 'line',
      source: SRC.greens,
      paint: { 'line-color': '#86efac', 'line-width': 2 },
    });

    // Slope heatmap
    map.addLayer({
      id: LYR.slopeHeat,
      type: 'heatmap',
      source: SRC.slopes,
      maxzoom: 24,
      paint: {
        'heatmap-weight': 1,
        'heatmap-intensity': [
          'interpolate',
          ['linear'],
          ['zoom'],
          15,
          1,
          20,
          3,
        ],
        'heatmap-color': [
          'interpolate',
          ['linear'],
          ['heatmap-density'],
          0,
          'rgba(33,102,172,0)',
          0.3,
          'rgba(103,169,207,0.4)',
          0.6,
          'rgba(253,219,199,0.6)',
          0.8,
          'rgba(239,138,98,0.7)',
          1,
          'rgba(178,24,43,0.8)',
        ],
        'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 15, 10, 20, 30],
        'heatmap-opacity': 0.75,
      },
    } as any);

    // Hazards
    map.addLayer({
      id: LYR.hazardWaterFill,
      type: 'fill',
      source: SRC.hazardWater,
      filter: ['==', '$type', 'Polygon'],
      paint: { 'fill-color': '#3b82f6', 'fill-opacity': 0.28 },
    });
    map.addLayer({
      id: LYR.hazardWaterLine,
      type: 'line',
      source: SRC.hazardWater,
      paint: { 'line-color': '#facc15', 'line-width': 2 },
    });
    map.addLayer({
      id: LYR.hazardLateralFill,
      type: 'fill',
      source: SRC.hazardLateral,
      filter: ['==', '$type', 'Polygon'],
      paint: { 'fill-color': '#ef4444', 'fill-opacity': 0.22 },
    });
    map.addLayer({
      id: LYR.hazardLateralLine,
      type: 'line',
      source: SRC.hazardLateral,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ef4444', 'line-width': 2.5 },
    });
    map.addLayer({
      id: LYR.hazardBunkerFill,
      type: 'fill',
      source: SRC.hazardBunker,
      paint: { 'fill-color': '#f59e0b', 'fill-opacity': 0.36 },
    });
    map.addLayer({
      id: LYR.hazardBunkerLine,
      type: 'line',
      source: SRC.hazardBunker,
      paint: { 'line-color': '#fbbf24', 'line-width': 1.5 },
    });
    map.addLayer({
      id: LYR.hazardOobLine,
      type: 'line',
      source: SRC.hazardOob,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#ffffff',
        'line-width': 2.5,
        'line-dasharray': [5, 3],
      },
    });
    map.addLayer({
      id: LYR.hazardTreesFill,
      type: 'fill',
      source: SRC.hazardTrees,
      filter: ['==', '$type', 'Polygon'],
      paint: { 'fill-color': '#065f46', 'fill-opacity': 0.35 },
    });
    map.addLayer({
      id: LYR.hazardTreesLine,
      type: 'line',
      source: SRC.hazardTrees,
      paint: {
        'line-color': '#34d399',
        'line-width': 1.5,
        'line-dasharray': [3, 2],
      },
    });

    // Layup targets & Drop Zones
    map.addLayer({
      id: LYR.layupDots,
      type: 'circle',
      source: SRC.layups,
      paint: {
        'circle-radius': 6,
        'circle-color': [
          'case',
          ['==', ['get', 'kind'], 'drop_zone'],
          '#a855f7',
          '#06b6d4',
        ],
        'circle-stroke-width': 2,
        'circle-stroke-color': '#ffffff',
      },
    });
    map.addLayer({
      id: LYR.layupLabels,
      type: 'symbol',
      source: SRC.layups,
      layout: {
        'text-field': ['get', 'label'],
        'text-font': ['Open Sans Regular'],
        'text-size': 10,
        'text-offset': [0, -1.5],
        'text-anchor': 'bottom',
      },
      paint: {
        'text-color': '#e0f2fe',
        'text-halo-color': 'rgba(0,0,0,0.85)',
        'text-halo-width': 1.5,
      },
    });

    // Landing arc — white, slightly opaque, dashed
    map.addLayer({
      id: LYR.arcLine,
      type: 'line',
      source: SRC.arc,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: {
        'line-color': '#ffffff',
        'line-width': 2.5,
        'line-opacity': 0.85,
        'line-dasharray': [4, 2],
      },
    });

    // Shot path — white solid line connecting the shot chain
    map.addLayer({
      id: LYR.shotPathLine,
      type: 'line',
      source: SRC.shotPath,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#ffffff', 'line-width': 2, 'line-opacity': 0.7 },
    });

    // Hazard distance labels — dots + text, updated live as scrubber moves
    map.addLayer({
      id: LYR.hazardLabelDots,
      type: 'circle',
      source: SRC.hazardLabels,
      paint: {
        'circle-radius': 4,
        'circle-color': [
          'match',
          ['get', 'hazardType'],
          'water',
          '#facc15',
          'lateral_water',
          '#ef4444',
          'bunker',
          '#fbbf24',
          'out_of_bounds',
          '#ffffff',
          'trees',
          '#34d399',
          '#d1d5db',
        ] as any,
        'circle-stroke-width': 1.5,
        'circle-stroke-color': 'rgba(0,0,0,0.7)',
      },
    });
    map.addLayer({
      id: LYR.hazardLabelText,
      type: 'symbol',
      source: SRC.hazardLabels,
      layout: {
        'text-field': ['get', 'label'],
        'text-font': ['Open Sans Regular'],
        'text-size': 11,
        'text-offset': [0, -1.4],
        'text-anchor': 'bottom',
        'text-allow-overlap': true,
        'text-ignore-placement': true,
      },
      paint: {
        'text-color': [
          'match',
          ['get', 'hazardType'],
          'water',
          '#fef08a',
          'lateral_water',
          '#fca5a5',
          'bunker',
          '#fde68a',
          'out_of_bounds',
          '#ffffff',
          'trees',
          '#6ee7b7',
          '#f1f5f9',
        ] as any,
        'text-halo-color': 'rgba(0,0,0,0.85)',
        'text-halo-width': 1.5,
      },
    });
  };

  // ── Load hole data ────────────────────────────────────────────────────────

  createEffect(() => {
    if (!mapReady()) return;
    const hd = props.holeDef;
    const teeIdx = props.selectedTeeIndex;

    clearMarkers();

    const empty: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: [],
    };

    // Trajectory — resolve for the active tee, fall back to first trajectory or legacy
    const teeTrajFeature = hd?.features
      ? getTrajectoryForTee(hd.features, teeIdx)
      : null;
    const traj =
      (teeTrajFeature?.geometry as GeoJSON.LineString | undefined) ??
      (hd?.features?.trajectories?.[0]?.geometry as
        | GeoJSON.LineString
        | undefined) ??
      hd?.trajectory ??
      null;

    if (traj && isValidTrajectory(traj)) {
      setSource(SRC.trajectory, {
        type: 'Feature',
        geometry: traj as GeoJSON.Geometry,
        properties: {},
      });
      const markers = getDistanceMarkers(traj as GeoJSON.LineString, 50);
      setSource(
        SRC.distMarkers,
        toFC(
          markers.map((m) => ({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: m.point },
            properties: { label: `${m.distance}` },
          })),
        ),
      );
    } else {
      setSource(SRC.trajectory, empty);
      setSource(SRC.distMarkers, empty);
    }

    // Fairways
    const fairways = hd?.features?.fairways ?? [];
    currentFairways = fairways;
    setSource(
      SRC.fairways,
      toFC(
        fairways.map((fw) => ({
          type: 'Feature',
          geometry: fw.geometry,
          properties: {},
        })),
      ),
    );
    setSource(SRC.fairwayWidth, empty);

    // Green
    const greens = hd?.features?.greens ?? [];
    currentGreenPoly =
      greens[0]?.geometry?.type === 'Polygon'
        ? (greens[0].geometry as GeoJSON.Polygon)
        : null;
    setSource(
      SRC.greens,
      toFC(
        greens.length > 0
          ? greens.map((g) => ({
              type: 'Feature',
              geometry: g.geometry,
              properties: {},
            }))
          : hd?.geo_features
            ? (
                (hd.geo_features as GeoJSON.FeatureCollection).features ?? []
              ).filter((f: any) => f.properties?.type === 'green')
            : [],
      ),
    );

    // Slopes
    const slopes = hd?.features?.slopes ?? [];
    setSource(
      SRC.slopes,
      toFC(
        slopes.map((s) => ({
          type: 'Feature',
          geometry: s.geometry,
          properties: { ...s.properties },
        })),
      ),
    );

    // Hazards
    // Keep trajectory in sync for the arc-bearing helper
    currentTraj = (traj && isValidTrajectory(traj)) ? (traj as GeoJSON.LineString) : null;

    const hazards = hd?.features?.hazards ?? [];
    currentHazards = hazards; // keep in sync for scrubber callback

    // Precompute each hazard's far-edge location along the trajectory so the
    // shot viewer can cheaply filter them out when anchors advance past them.
    hazardFarLocations = new Map();
    if (currentTraj && currentTraj.coordinates.length >= 2) {
      const line = turf.lineString(currentTraj.coordinates);
      for (const h of hazards) {
        const geom = h.geometry as GeoJSON.Polygon | GeoJSON.LineString | GeoJSON.MultiPolygon;
        let coords: number[][] = [];
        if (geom.type === 'Polygon')      coords = geom.coordinates[0];
        else if (geom.type === 'LineString') coords = geom.coordinates;
        else if (geom.type === 'MultiPolygon') coords = geom.coordinates.flat(2);
        let maxLoc = 0;
        for (const c of coords) {
          const snap = turf.nearestPointOnLine(line, turf.point(c as [number, number]));
          maxLoc = Math.max(maxLoc, snap.properties.location ?? 0);
        }
        hazardFarLocations.set(h, maxLoc);
      }
    }
    setSource(
      SRC.hazardWater,
      toFC(
        hazards
          .filter((h) => h.properties?.hazardType === 'water')
          .map((h) => ({
            type: 'Feature',
            geometry: h.geometry,
            properties: {},
          })),
      ),
    );
    setSource(
      SRC.hazardLateral,
      toFC(
        hazards
          .filter((h) => h.properties?.hazardType === 'lateral_water')
          .map((h) => ({
            type: 'Feature',
            geometry: h.geometry,
            properties: {},
          })),
      ),
    );
    setSource(
      SRC.hazardBunker,
      toFC(
        hazards
          .filter((h) => h.properties?.hazardType === 'bunker')
          .map((h) => ({
            type: 'Feature',
            geometry: h.geometry,
            properties: {},
          })),
      ),
    );
    setSource(
      SRC.hazardOob,
      toFC(
        hazards
          .filter((h) => h.properties?.hazardType === 'out_of_bounds')
          .map((h) => ({
            type: 'Feature',
            geometry: h.geometry,
            properties: {},
          })),
      ),
    );
    setSource(
      SRC.hazardTrees,
      toFC(
        hazards
          .filter((h) => h.properties?.hazardType === 'trees')
          .map((h) => ({
            type: 'Feature',
            geometry: h.geometry,
            properties: {},
          })),
      ),
    );

    // Layup targets & drop zones
    const layups = hd?.features?.layups ?? [];
    const pinCoordForLayup: [number, number] | null =
      hd?.lat && hd?.lng ? [hd.lng, hd.lat] : null;
    setSource(
      SRC.layups,
      toFC(
        layups.map((l) => {
          const coords = (l.geometry as GeoJSON.Point).coordinates as [number, number];
          const toPin =
            pinCoordForLayup && coords
              ? Math.round(
                  turf.distance(turf.point(coords), turf.point(pinCoordForLayup), {
                    units: 'yards',
                  }),
                )
              : null;
          const isDz = l.properties?.kind === 'drop_zone';
          const base = l.properties?.name || (isDz ? 'DZ' : 'Layup');
          return {
            type: 'Feature',
            geometry: l.geometry,
            properties: {
              kind: l.properties?.kind ?? 'layup',
              label: toPin !== null ? `${base} (${toPin} to pin)` : base,
            },
          };
        }),
      ),
    );
    // Clear stale hazard labels until scrubber fires its first move event
    setSource(SRC.hazardLabels, { type: 'FeatureCollection', features: [] });

    // Pin markers — dynamic angle-aware yardages when green polygon exists
    if (hd?.lat && hd?.lng) {
      const teeCoord = getActiveTee(hd, teeIdx);
      const dyn =
        teeCoord && currentGreenPoly
          ? computeDynamicGreenDistances(teeCoord, currentGreenPoly, [hd.lng, hd.lat])
          : null;

      if (dyn) {
        setFrontYds(dyn.frontYds);
        setCenterYds(dyn.centerYds);
        setBackYds(dyn.backYds);
        setGreenDepthYds(dyn.depthYds);
      } else {
        const pinYards = (coord: [number, number]) =>
          teeCoord
            ? Math.round(
                turf.distance(turf.point(teeCoord), turf.point(coord), {
                  units: 'yards',
                }),
              )
            : null;
        setCenterYds(pinYards([hd.lng, hd.lat]));
        setFrontYds(
          hd.front_lat && hd.front_lng
            ? pinYards([hd.front_lng, hd.front_lat])
            : null,
        );
        setBackYds(
          hd.back_lat && hd.back_lng
            ? pinYards([hd.back_lng, hd.back_lat])
            : null,
        );
        setGreenDepthYds(
          hd.front_lat && hd.front_lng && hd.back_lat && hd.back_lng
            ? Math.round(
                turf.distance(
                  turf.point([hd.front_lng, hd.front_lat]),
                  turf.point([hd.back_lng, hd.back_lat]),
                  { units: 'yards' },
                ),
              )
            : null,
        );
      }

      addPin('center', hd.lng, hd.lat);
      if (hd.front_lat && hd.front_lng) addPin('front', hd.front_lng, hd.front_lat);
      if (hd.back_lat && hd.back_lng) addPin('back', hd.back_lng, hd.back_lat);
    } else {
      setFrontYds(null);
      setCenterYds(null);
      setBackYds(null);
      setGreenDepthYds(null);
    }

    // Tee box markers
    const tees = hd?.tee_boxes ?? [];
    tees.forEach((tb, i) => {
      if (tb.lat && tb.lng) addTee(tb, i, i === teeIdx);
    });

    // Scrubber — freely draggable, anchored tee → middle flag
    placeScrubber(hd, teeIdx);

    // Orient map: tee → green bearing
    orientMap(hd, teeIdx, traj as GeoJSON.LineString | null);
  });

  // Re-render tee marker highlights when selected tee changes
  createEffect(() => {
    if (!mapReady()) return;
    const teeIdx = props.selectedTeeIndex;
    teeMarkers.forEach((m) => m.remove());
    teeMarkers = [];
    const hd = props.holeDef;
    const tees = hd?.tee_boxes ?? [];
    tees.forEach((tb, i) => {
      if (tb.lat && tb.lng) addTee(tb, i, i === teeIdx);
    });
  });

  // ── Shot viewer helpers ───────────────────────────────────────────────────

  /**
   * Rebuild hazard polygon sources so only hazards whose far edge lies BEYOND
   * `anchorPos` along the trajectory are shown.  Pass `null` to restore all.
   */
  const applyHazardFilter = (anchorPos: [number, number] | null) => {
    let visible = currentHazards;
    if (anchorPos && currentTraj && currentTraj.coordinates.length >= 2) {
      const line = turf.lineString(currentTraj.coordinates);
      const anchorLoc = turf.nearestPointOnLine(line, turf.point(anchorPos)).properties.location ?? 0;
      visible = currentHazards.filter(h => anchorLoc < (hazardFarLocations.get(h) ?? Infinity));
    }

    setSource(SRC.hazardWater,   toFC(visible.filter(h => h.properties?.hazardType === 'water').map(h => ({ type: 'Feature' as const, geometry: h.geometry, properties: {} }))));
    setSource(SRC.hazardLateral, toFC(visible.filter(h => h.properties?.hazardType === 'lateral_water').map(h => ({ type: 'Feature' as const, geometry: h.geometry, properties: {} }))));
    setSource(SRC.hazardBunker,  toFC(visible.filter(h => h.properties?.hazardType === 'bunker').map(h => ({ type: 'Feature' as const, geometry: h.geometry, properties: {} }))));
    setSource(SRC.hazardOob,     toFC(visible.filter(h => h.properties?.hazardType === 'out_of_bounds').map(h => ({ type: 'Feature' as const, geometry: h.geometry, properties: {} }))));
    setSource(SRC.hazardTrees,   toFC(visible.filter(h => h.properties?.hazardType === 'trees').map(h => ({ type: 'Feature' as const, geometry: h.geometry, properties: {} }))));
  };

  // ── 3D Terrain toggle ─────────────────────────────────────────────────────
  createEffect(() => {
    if (!mapReady() || !map) return;
    const enabled = Boolean(props.is3D);
    try {
      if (enabled) {
        map.setTerrain({ source: 'terrarium-dem', exaggeration: 1.5 });
        map.easeTo({ pitch: 52, duration: 500 });
      } else {
        map.setTerrain(null as any);
        map.easeTo({ pitch: 0, duration: 400 });
      }
    } catch {
      // ignore if terrain not yet loaded
    }
  });

  // ── Shot viewer effects ───────────────────────────────────────────────────

  // Rebuild anchor markers, shot path, scrubber from-anchor, and hazard
  // visibility whenever the shot chain changes.
  createEffect(() => {
    if (!mapReady()) return;
    const anchors = props.shotAnchors ?? [];
    const hd      = props.holeDef;
    const teeIdx  = props.selectedTeeIndex;

    // Rebuild anchor markers
    anchorMarkers.forEach((m) => m.remove());
    anchorMarkers = [];
    anchors.forEach((coord, idx) => {
      const el = document.createElement('div');
      el.style.cssText =
        'width:22px;height:22px;border-radius:50%;background:#f59e0b;' +
        'border:2.5px solid #fff;display:flex;align-items:center;justify-content:center;' +
        'font-size:10px;font-weight:900;color:#000;box-shadow:0 2px 6px rgba(0,0,0,0.55);';
      el.textContent = `${idx + 1}`;
      anchorMarkers.push(
        new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat(coord)
          .addTo(map!),
      );
    });

    // Rebuild shot path line: tee → anchor1 → anchor2 → …
    const teeCoord = hd ? getActiveTee(hd, teeIdx) : null;
    const pathCoords = [teeCoord, ...anchors].filter(Boolean) as [number, number][];
    if (pathCoords.length >= 2) {
      setSource(SRC.shotPath, {
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: pathCoords },
        properties: {},
      });
    } else {
      setSource(SRC.shotPath, { type: 'FeatureCollection', features: [] });
    }

    // Re-anchor the scrubber from the last confirmed landing zone (or tee)
    const fromCoord = anchors.length > 0 ? anchors[anchors.length - 1] : teeCoord;
    const flagCoord: [number, number] | null =
      hd?.lat && hd?.lng ? [hd.lng, hd.lat] : null;
    if (scrubber) {
      scrubber.setAnchors(fromCoord, flagCoord);
      // Recompute pin yardages from the new fromCoord
      if (hd?.lat && hd?.lng && fromCoord) {
        const pinYards = (coord: [number, number]) =>
          Math.round(turf.distance(turf.point(fromCoord), turf.point(coord), { units: 'yards' }));
        setCenterYds(pinYards([hd.lng, hd.lat]));
        if (hd.front_lat && hd.front_lng) setFrontYds(pinYards([hd.front_lng, hd.front_lat]));
        if (hd.back_lat  && hd.back_lng)  setBackYds (pinYards([hd.back_lng,  hd.back_lat ]));
      }
      // Redraw arc from new fromCoord
      drawArc(scrubber.getPosition(), fromCoord, currentTraj);
    }

    // Filter out hazards that the last anchor has already passed
    const lastAnchor = anchors.length > 0 ? anchors[anchors.length - 1] : null;
    applyHazardFilter(lastAnchor);
  });

  // Redraw arc when arcSize prop changes (scrubber position is unchanged)
  createEffect(() => {
    if (!mapReady() || !scrubber) return;
    void props.arcSizeYards; // reactive dep
    const hd = props.holeDef;
    const teeCoord = hd ? getActiveTee(hd, props.selectedTeeIndex) : null;
    drawArc(scrubber.getPosition(), teeCoord, currentTraj);
  });

  // ── Scrubber ──────────────────────────────────────────────────────────────

  const placeScrubber = (hd: HoleDefinition | null, teeIdx: number) => {
    scrubber?.remove();
    scrubber = null;
    if (!map || !hd) return;

    const teeCoord  = getActiveTee(hd, teeIdx);
    const flagCoord: [number, number] | null =
      hd.lat && hd.lng ? [hd.lng, hd.lat] : null;

    // If shot anchors exist, measure from the last one instead of the tee
    const anchors   = props.shotAnchors ?? [];
    const fromCoordOverride = anchors.length > 0 ? anchors[anchors.length - 1] : null;

    // Place initially at midpoint between tee and flag (straight line)
    let initPos: [number, number] | null = null;
    if (teeCoord && flagCoord) {
      const mp = turf.midpoint(turf.point(teeCoord), turf.point(flagCoord));
      initPos = mp.geometry.coordinates as [number, number];
    } else if (flagCoord) {
      initPos = flagCoord;
    } else if (teeCoord) {
      initPos = teeCoord;
    } else {
      return; // not enough data to place a scrubber
    }

    const activeFromCoord = fromCoordOverride ?? teeCoord;

    scrubber = new MapScrubber(
      map!,
      initPos,
      ({ position, distFrom, distTo }) => {
        const bearing = drawArc(position, activeFromCoord, currentTraj);
        setSource(
          SRC.hazardLabels,
          hazardDistanceLabels(position[0], position[1], currentHazards),
        );
        // Live fairway width at scrubber position
        const fwRes = computeFairwayWidthAtPoint(position, bearing, currentFairways);
        setSource(
          SRC.fairwayWidth,
          fwRes
            ? { type: 'Feature', geometry: fwRes.transect, properties: {} }
            : { type: 'FeatureCollection', features: [] },
        );
        props.onFairwayWidth?.(fwRes?.widthYds ?? null);
        // Dynamic angle-aware F/C/B from scrubber position if green polygon exists
        if (currentGreenPoly && flagCoord) {
          const dyn = computeDynamicGreenDistances(position, currentGreenPoly, flagCoord);
          if (dyn) {
            setFrontYds(dyn.frontYds);
            setCenterYds(dyn.centerYds);
            setBackYds(dyn.backYds);
            setGreenDepthYds(dyn.depthYds);
          }
        }
        props.onScrubberMove(distFrom, distTo);
      },
    );

    // Set anchors — triggers an initial compute + label paint
    scrubber.setAnchors(activeFromCoord, flagCoord);

    // Draw initial arc and hazard labels at starting position
    const initBearing = drawArc(initPos, activeFromCoord, currentTraj);
    const initFw = computeFairwayWidthAtPoint(initPos, initBearing, currentFairways);
    setSource(
      SRC.fairwayWidth,
      initFw
        ? { type: 'Feature', geometry: initFw.transect, properties: {} }
        : { type: 'FeatureCollection', features: [] },
    );
    props.onFairwayWidth?.(initFw?.widthYds ?? null);
    setSource(
      SRC.hazardLabels,
      hazardDistanceLabels(initPos[0], initPos[1], currentHazards),
    );
  };

  // ── Landing arc ───────────────────────────────────────────────────────────

  /**
   * Draw the landing arc centred on `scrubberPos`.
   *
   * Bearing is derived from the trajectory tangent at the nearest point on the
   * line to the scrubber — so the arc always aligns with the fairway direction.
   * Falls back to tee→scrubber straight bearing when no trajectory is available.
   */
  const drawArc = (
    scrubberPos: [number, number],
    fromCoord: [number, number] | null,
    trajectory: GeoJSON.LineString | null,
  ): number => {
    if (!map) return 0;

    const radius = props.arcSizeYards / Math.PI;

    let bearing = 0;
    if (trajectory && trajectory.coordinates.length >= 2) {
      // Project scrubber onto the trajectory and read the local tangent bearing.
      const line    = turf.lineString(trajectory.coordinates);
      const snapped = turf.nearestPointOnLine(line, turf.point(scrubberPos));
      const idx     = snapped.properties.index ?? 0;
      const coords  = trajectory.coordinates;
      const A = coords[idx]           as [number, number];
      const B = (coords[idx + 1] ?? coords[idx]) as [number, number];
      bearing = turf.bearing(turf.point(A), turf.point(B));
    } else if (fromCoord) {
      bearing = turf.bearing(turf.point(fromCoord), turf.point(scrubberPos));
    }

    try {
      const left = turf.destination(turf.point(scrubberPos), radius, bearing - 90, { units: 'yards' });
      const right = turf.destination(turf.point(scrubberPos), radius, bearing + 90, { units: 'yards' });
      const mid   = turf.destination(turf.point(scrubberPos), radius * 0.25, bearing, { units: 'yards' });

      const curved = turf.bezierSpline(
        turf.lineString([
          left.geometry.coordinates,
          mid.geometry.coordinates,
          right.geometry.coordinates,
        ]),
      );
      setSource(SRC.arc, curved);
    } catch {
      // ignore degenerate inputs
    }
    return bearing;
  };

  // ── Map orientation ───────────────────────────────────────────────────────

  const orientMap = (
    hd: HoleDefinition | null,
    teeIdx: number,
    traj: GeoJSON.LineString | null,
  ) => {
    if (!map || !hd) return;

    const tee = getActiveTee(hd, teeIdx);
    const middle =
      hd.lat && hd.lng ? ([hd.lng, hd.lat] as [number, number]) : null;

    if (!tee || !middle) {
      if (hd.lat && hd.lng) map.flyTo({ center: [hd.lng, hd.lat], zoom: 16 });
      return;
    }

    // Bearing: tee → middle flag so the hole reads bottom-to-top
    const bearing = turf.bearing(turf.point(tee), turf.point(middle));

    const bounds = new maplibregl.LngLatBounds();

    // Always include the active tee and all three flag positions
    bounds.extend(tee);
    bounds.extend(middle);
    if (hd.front_lat && hd.front_lng)
      bounds.extend([hd.front_lng, hd.front_lat]);
    if (hd.back_lat && hd.back_lng) bounds.extend([hd.back_lng, hd.back_lat]);

    // Include trajectory coordinates
    if (traj && isValidTrajectory(traj)) {
      for (const c of (traj as GeoJSON.LineString).coordinates) {
        bounds.extend(c as [number, number]);
      }
    }

    // Include all tee boxes so switching tees doesn't leave markers off-screen
    for (const tb of hd.tee_boxes ?? []) {
      if (tb.lat && tb.lng) bounds.extend([tb.lng, tb.lat]);
    }

    map.fitBounds(bounds, { bearing, padding: 80, maxZoom: 18, duration: 700 });
  };

  // ── Markers ───────────────────────────────────────────────────────────────

  const clearMarkers = () => {
    pinMarkers.forEach((m) => m.remove());
    pinMarkers = [];
    teeMarkers.forEach((m) => m.remove());
    teeMarkers = [];
    anchorMarkers.forEach((m) => m.remove());
    anchorMarkers = [];
    scrubber?.remove();
    scrubber = null;
    currentHazards = [];
    currentTraj = null;
    hazardFarLocations = new Map();
    if (map) {
      setSource(SRC.arc,      { type: 'FeatureCollection', features: [] });
      setSource(SRC.hazardLabels, { type: 'FeatureCollection', features: [] });
      setSource(SRC.shotPath, { type: 'FeatureCollection', features: [] });
    }
  };

  const addPin = (
    type: 'front' | 'center' | 'back',
    lng: number,
    lat: number,
  ) => {
    if (!map) return;
    const cfg = {
      front: { bg: '#ef4444', text: 'F', size: 18, fg: '#fff' },
      center: { bg: '#fff', text: '⛳', size: 24, fg: '#000' },
      back: { bg: '#3b82f6', text: 'B', size: 18, fg: '#fff' },
    }[type];

    const circle = document.createElement('div');
    circle.style.cssText =
      `width:${cfg.size}px;height:${cfg.size}px;border-radius:50%;background:${cfg.bg};` +
      `border:2px solid rgba(255,255,255,0.9);display:flex;align-items:center;justify-content:center;` +
      `font-size:${type === 'center' ? 13 : 9}px;font-weight:700;color:${cfg.fg};` +
      `box-shadow:0 2px 6px rgba(0,0,0,0.55);`;
    circle.textContent = cfg.text;

    pinMarkers.push(
      new maplibregl.Marker({ element: circle, anchor: 'center' })
        .setLngLat([lng, lat])
        .addTo(map!),
    );
  };

  const addTee = (tb: TeeBox, _idx: number, selected: boolean) => {
    if (!map) return;
    const colorMap: Record<string, [string, string]> = {
      white: ['#ffffff', '#111'],
      yellow: ['#eab308', '#111'],
      blue: ['#3b82f6', '#fff'],
      red: ['#ef4444', '#fff'],
      gold: ['#f59e0b', '#111'],
      black: ['#1f2937', '#fff'],
      green: ['#22c55e', '#111'],
      silver: ['#94a3b8', '#111'],
    };
    const [bg, fg] = colorMap[tb.color?.toLowerCase()] ?? ['#fff', '#111'];
    const el = document.createElement('div');
    el.style.cssText =
      `background:${bg};border:${selected ? '3px solid white' : '2px solid rgba(255,255,255,0.7)'};` +
      `border-radius:4px;padding:2px 6px;font-size:${selected ? 11 : 10}px;font-weight:700;` +
      `color:${fg};box-shadow:0 2px 8px rgba(0,0,0,${selected ? '0.7' : '0.4'});` +
      `white-space:nowrap;text-align:center;` +
      `${selected ? 'outline:2px solid rgba(255,255,255,0.5);outline-offset:2px;' : ''}`;
    el.textContent = tb.yardage ? `${tb.yardage}` : '●';
    teeMarkers.push(
      new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([tb.lng, tb.lat])
        .addTo(map!),
    );
  };

  // ── DOM helpers ───────────────────────────────────────────────────────────

  const setSource = (id: string, data: GeoJSON.GeoJSON | GeoJSON.Feature) => {
    const src = map?.getSource(id) as maplibregl.GeoJSONSource | undefined;
    src?.setData(data as GeoJSON.GeoJSON);
  };

  // ── Cleanup ───────────────────────────────────────────────────────────────

  onCleanup(() => {
    clearMarkers();
    map?.remove();
    map = null;
  });

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div class="relative w-full h-full">
      <div class="w-full h-full" ref={container} />

      {/* ── Pin distance legend — upper-right ── */}
      <Show when={centerYds() !== null}>
        <div class="absolute top-2 right-2 z-10 bg-slate-900/85 backdrop-blur-sm rounded-lg border border-white/10 px-3 py-2 flex flex-col gap-1.5 shadow-lg pointer-events-none">
          <Show when={frontYds() !== null}>
            <div class="flex items-center gap-2">
              <div class="w-2.5 h-2.5 rounded-full bg-red-500 border border-white/40 flex-shrink-0" />
              <span class="text-[9px] font-bold uppercase tracking-wider text-slate-400 w-9">
                Front
              </span>
              <span class="text-[11px] font-black font-mono text-white leading-none">
                {frontYds()}{' '}
                <span class="text-[8px] font-normal text-slate-500">yds</span>
              </span>
            </div>
          </Show>
          <div class="flex items-center gap-2">
            <div class="w-2.5 h-2.5 rounded-full bg-white border border-slate-400 flex-shrink-0" />
            <span class="text-[9px] font-bold uppercase tracking-wider text-slate-400 w-9">
              Mid
            </span>
            <span class="text-[11px] font-black font-mono text-white leading-none">
              {centerYds()}{' '}
              <span class="text-[8px] font-normal text-slate-500">yds</span>
            </span>
          </div>
          <Show when={backYds() !== null}>
            <div class="flex items-center gap-2">
              <div class="w-2.5 h-2.5 rounded-full bg-blue-500 border border-white/40 flex-shrink-0" />
              <span class="text-[9px] font-bold uppercase tracking-wider text-slate-400 w-9">
                Back
              </span>
              <span class="text-[11px] font-black font-mono text-white leading-none">
                {backYds()}{' '}
                <span class="text-[8px] font-normal text-slate-500">yds</span>
              </span>
            </div>
          </Show>
          <Show when={greenDepthYds() !== null && greenDepthYds()! > 0}>
            <div class="pt-1 mt-0.5 border-t border-white/10 flex items-center justify-between text-[9px] text-slate-400">
              <span>Depth</span>
              <span class="font-mono font-bold text-emerald-400">
                {greenDepthYds()} yds
              </span>
            </div>
          </Show>
        </div>
      </Show>
    </div>
  );
};
