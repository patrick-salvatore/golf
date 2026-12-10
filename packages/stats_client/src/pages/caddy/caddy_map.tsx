/**
 * CaddyMap — read-only satellite map for the GPS caddy view.
 *
 * Renders (from bottom to top):
 *   satellite tiles · trajectory line + yard labels · green polygon
 *   slope heatmap · tee-box markers · pin markers (F/C/B)
 *   GPS accuracy ring · GPS dot · tap-target crosshair
 *
 * All state that drives the HUD (distances, tap distance) is lifted to the
 * parent caddy.tsx via callbacks — the map is pure presentation.
 */

import { createEffect, createSignal, onCleanup, onMount } from 'solid-js';
import maplibregl from 'maplibre-gl';
import * as turf from '@turf/turf';
import 'maplibre-gl/dist/maplibre-gl.css';

import type { HoleDefinition } from '~/lib/db';
import { SATELLITE_STYLE } from '~/pages/course_creator/map_editor_utils';
import {
  getDistanceMarkers,
  isValidTrajectory,
  getTrajectoryForTee,
  hazardDistanceLabels,
} from '~/pages/course_creator/trajectory_utils';
import { MapScrubber } from '~/components/map_scrubber';
import type { HoleFeature } from '~/pages/course_creator/types';

// ── Source / layer IDs ────────────────────────────────────────────────────────

const SRC = {
  trajectory: 'caddy-trajectory',
  distMarkers: 'caddy-dist-markers',
  fairways: 'caddy-fairways',
  greens: 'caddy-greens',
  slopes: 'caddy-slopes',
  gpsAccuracy: 'caddy-gps-accuracy',
  hazardWater: 'caddy-hazard-water',
  hazardLateral: 'caddy-hazard-lateral',
  hazardBunker: 'caddy-hazard-bunker',
  hazardOob: 'caddy-hazard-oob',
  hazardTrees: 'caddy-hazard-trees',
  layups: 'caddy-layups',
  hazardLabels: 'caddy-hazard-labels',
} as const;

const LYR = {
  fairwaysFill: 'caddy-fairways-fill',
  fairwaysLine: 'caddy-fairways-line',
  trajectoryLine: 'caddy-trajectory-line',
  distLabels: 'caddy-dist-labels',
  greensFill: 'caddy-greens-fill',
  greensLine: 'caddy-greens-line',
  slopeHeat: 'caddy-slope-heat',
  gpsAccuracy: 'caddy-gps-accuracy-fill',
  hazardWaterFill: 'caddy-hazard-water-fill',
  hazardWaterLine: 'caddy-hazard-water-line',
  hazardLateralFill: 'caddy-hazard-lateral-fill',
  hazardLateralLine: 'caddy-hazard-lateral-line',
  hazardBunkerFill: 'caddy-hazard-bunker-fill',
  hazardBunkerLine: 'caddy-hazard-bunker-line',
  hazardOobLine: 'caddy-hazard-oob-line',
  hazardTreesFill: 'caddy-hazard-trees-fill',
  hazardTreesLine: 'caddy-hazard-trees-line',
  layupDots: 'caddy-layup-dots',
  layupLabels: 'caddy-layup-labels',
  hazardLabelDots: 'caddy-hazard-label-dots',
  hazardLabelText: 'caddy-hazard-label-text',
} as const;

// ── Props ─────────────────────────────────────────────────────────────────────

export interface CaddyMapProps {
  holeDef: HoleDefinition | null;
  userLat: number | null;
  userLng: number | null;
  userAccuracy: number | null;
  tapMode: boolean;
  onTapDistance: (yards: number) => void;
  /** Fired on every scrubber drag frame with from/to distances in yards. */
  onScrubberMove?: (distFrom: number | null, distTo: number | null) => void;
  /** Show/hide front-center-back pin markers. Defaults to true. */
  showGreen?: boolean;
  /** Show/hide hazard polygons and distance labels. Defaults to true. */
  showHazards?: boolean;
  /** Which tee box index to resolve the trajectory for. Defaults to 0. */
  selectedTeeIndex?: number;
}

// ── Component ─────────────────────────────────────────────────────────────────

export const CaddyMap = (props: CaddyMapProps) => {
  let container: HTMLDivElement | undefined;

  // Mutable map state (not reactive — managed imperatively)
  let map: maplibregl.Map | null = null;
  let gpsMarker: maplibregl.Marker | null = null;
  let tapMarker: maplibregl.Marker | null = null;
  let scrubber: MapScrubber | null = null;
  let scrubberFlagCoord: [number, number] | null = null;
  let pinMarkers: maplibregl.Marker[] = [];
  let teeMarkers: maplibregl.Marker[] = [];
  let tapHandler: ((e: maplibregl.MapMouseEvent) => void) | null = null;
  let gpsIncluded = false; // tracks whether the current hole's fit included GPS
  // Current hole's hazards — kept in sync so the GPS effect can reference them
  let currentHazards: HoleFeature<'hazard'>[] = [];
  // Trajectory for the current hole — used to compute hazard "past" detection
  let currentTraj: GeoJSON.LineString | null = null;
  // Per-hazard far-edge location (km along currentTraj from the tee).
  // Precomputed at hole-load time so scrubber callbacks stay cheap.
  let hazardFarLocations: Map<HoleFeature<'hazard'>, number> = new Map();

  // Reactive signal so other effects can wait for the map to be ready
  const [mapReady, setMapReady] = createSignal(false);

  // ── Map initialisation ────────────────────────────────────────────────────
  // Deferred one animation frame so the browser has resolved flex layout
  // before MapLibre reads container.offsetHeight (which would be 0 otherwise).

  onMount(() => {
    requestAnimationFrame(() => {
      if (!container || map) return;

      map = new maplibregl.Map({
        container,
        style: SATELLITE_STYLE as any,
        center: [-82.0226, 33.5021], // Augusta default until hole loaded
        zoom: 15,
        attributionControl: false,
        pitchWithRotate: false,
      });

      map.addControl(new maplibregl.AttributionControl({ compact: true }));

      map.on('load', () => {
        // Resize once more after style loads to correct any sub-pixel rounding
        // that occurred between init and the first tile paint.
        map!.resize();
        initSources();
        setMapReady(true);
      });
    });
  });

  // ── Add all sources and layers (once, after style loads) ───────────────────

  const initSources = () => {
    if (!map) return;
    const empty: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: [],
    };

    // Sources
    for (const id of Object.values(SRC)) {
      map.addSource(id, { type: 'geojson', data: empty });
    }

    // Fairways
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
      paint: { 'line-color': '#a3e635', 'line-width': 1.5, 'line-opacity': 0.6 },
    });

    // Trajectory dashed line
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

    // Yard labels along trajectory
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
        'text-ignore-placement': false,
      },
      paint: {
        'text-color': '#fef9c3',
        'text-halo-color': '#1a1a1a',
        'text-halo-width': 1.5,
      },
    });

    // Green polygon fill
    map.addLayer({
      id: LYR.greensFill,
      type: 'fill',
      source: SRC.greens,
      paint: {
        'fill-color': '#22c55e',
        'fill-opacity': 0.35,
      },
    });

    // Green polygon outline
    map.addLayer({
      id: LYR.greensLine,
      type: 'line',
      source: SRC.greens,
      paint: {
        'line-color': '#86efac',
        'line-width': 2,
        'line-opacity': 0.9,
      },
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

    // GPS accuracy ring (fill of a turf.circle polygon)
    map.addLayer({
      id: LYR.gpsAccuracy,
      type: 'fill',
      source: SRC.gpsAccuracy,
      paint: {
        'fill-color': '#3b82f6',
        'fill-opacity': 0.12,
      },
    });

    // ── Hazard layers ──────────────────────────────────────────────────────────

    // Water hazard (yellow penalty) — blue fill + yellow outline/line
    map.addLayer({
      id: LYR.hazardWaterFill,
      type: 'fill',
      source: SRC.hazardWater,
      filter: ['==', '$type', 'Polygon'],
      paint: { 'fill-color': '#3b82f6', 'fill-opacity': 0.25 },
    });
    map.addLayer({
      id: LYR.hazardWaterLine,
      type: 'line',
      source: SRC.hazardWater,
      paint: { 'line-color': '#facc15', 'line-width': 2 },
    });

    // Lateral penalty area (red) — red fill + solid red line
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

    // Bunker — sand/amber fill + outline
    map.addLayer({
      id: LYR.hazardBunkerFill,
      type: 'fill',
      source: SRC.hazardBunker,
      paint: { 'fill-color': '#f59e0b', 'fill-opacity': 0.35 },
    });
    map.addLayer({
      id: LYR.hazardBunkerLine,
      type: 'line',
      source: SRC.hazardBunker,
      paint: { 'line-color': '#fbbf24', 'line-width': 1.5 },
    });

    // Out of Bounds — white dashed line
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

    // Trees / trouble area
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
      paint: { 'line-color': '#34d399', 'line-width': 1.5, 'line-dasharray': [3, 2] },
    });

    // Layup targets & drop zones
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

    // Hazard distance labels — updated on every GPS tick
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
          '#60a5fa',
          'bunker',
          '#fbbf24',
          'out_of_bounds',
          '#f87171',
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
          '#93c5fd',
          'bunker',
          '#fde68a',
          'out_of_bounds',
          '#fca5a5',
          '#f1f5f9',
        ] as any,
        'text-halo-color': 'rgba(0,0,0,0.85)',
        'text-halo-width': 1.5,
      },
    });
  };

  // ── Hazard visibility ────────────────────────────────────────────────────

  /**
   * Returns the subset of currentHazards the scrubber has NOT yet passed.
   * A hazard is "past" when the scrubber's along-trajectory location ≥ the
   * hazard's far-edge along-trajectory location.
   */
  function getVisibleHazards(scrubberPos: [number, number]): HoleFeature<'hazard'>[] {
    if (!currentTraj || currentTraj.coordinates.length < 2) return currentHazards;
    const line = turf.lineString(currentTraj.coordinates);
    const scrubberLoc = turf.nearestPointOnLine(line, turf.point(scrubberPos)).properties.location ?? 0;
    return currentHazards.filter(h => scrubberLoc < (hazardFarLocations.get(h) ?? Infinity));
  }

  /**
   * Rebuild hazard polygon + label sources so only hazards the scrubber
   * hasn't cleared yet are rendered.
   */
  function updateHazardSources(scrubberPos: [number, number]) {
    const visible = getVisibleHazards(scrubberPos);
    const toFC = (feats: HoleFeature<'hazard'>[]): GeoJSON.FeatureCollection => ({
      type: 'FeatureCollection',
      features: feats.map(h => ({ type: 'Feature' as const, geometry: h.geometry, properties: { ...h.properties } })),
    });
    setSource(SRC.hazardWater,   toFC(visible.filter(h => h.properties?.hazardType === 'water')));
    setSource(SRC.hazardLateral, toFC(visible.filter(h => h.properties?.hazardType === 'lateral_water')));
    setSource(SRC.hazardBunker,  toFC(visible.filter(h => h.properties?.hazardType === 'bunker')));
    setSource(SRC.hazardOob,     toFC(visible.filter(h => h.properties?.hazardType === 'out_of_bounds')));
    setSource(SRC.hazardTrees,   toFC(visible.filter(h => h.properties?.hazardType === 'trees')));
    setSource(SRC.hazardLabels,  hazardDistanceLabels(scrubberPos[0], scrubberPos[1], visible));
  }

  // ── Reload hole data whenever holeDef changes ───────────────────────────────

  createEffect(() => {
    if (!mapReady()) return;
    const hd = props.holeDef; // reactive dependency

    clearMarkersOf('pin');
    clearMarkersOf('tee');
    gpsIncluded = false;

    const empty: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: [],
    };

    // Trajectory — resolve for the active tee index, then fall back to legacy field
    const teeIdx = props.selectedTeeIndex ?? 0;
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
        type: 'Feature' as const,
        geometry: traj as GeoJSON.Geometry,
        properties: {},
      });

      const markers = getDistanceMarkers(traj as GeoJSON.LineString, 50);
      setSource(SRC.distMarkers, {
        type: 'FeatureCollection' as const,
        features: markers.map((m) => ({
          type: 'Feature' as const,
          geometry: { type: 'Point' as const, coordinates: m.point },
          properties: { label: `${m.distance}` },
        })),
      });
    } else {
      setSource(SRC.trajectory, empty);
      setSource(SRC.distMarkers, empty);
    }

    // Fairways
    const fairways = hd?.features?.fairways ?? [];
    setSource(SRC.fairways, {
      type: 'FeatureCollection',
      features: fairways.map((fw) => ({
        type: 'Feature' as const,
        geometry: fw.geometry,
        properties: { type: 'fairway' },
      })),
    });

    // Green polygon — prefer features.greens, fall back to geo_features
    const greens = hd?.features?.greens ?? [];
    if (greens.length > 0) {
      setSource(SRC.greens, {
        type: 'FeatureCollection' as const,
        features: greens.map((g) => ({
          type: 'Feature' as const,
          geometry: g.geometry,
          properties: { type: 'green' },
        })),
      });
    } else if (hd?.geo_features) {
      // Legacy geo_features — filter to just green polygons
      const legacy = hd.geo_features as GeoJSON.FeatureCollection;
      const greenFeats = (legacy.features ?? []).filter(
        (f: any) => f.properties?.type === 'green',
      );
      setSource(SRC.greens, {
        type: 'FeatureCollection' as const,
        features: greenFeats,
      });
    } else {
      setSource(SRC.greens, empty);
    }

    // Slope features → heatmap
    const slopes = hd?.features?.slopes ?? [];
    if (slopes.length > 0) {
      setSource(SRC.slopes, {
        type: 'FeatureCollection' as const,
        features: slopes.map((s) => ({
          type: 'Feature' as const,
          geometry: s.geometry,
          properties: { ...s.properties, type: 'slope' },
        })),
      });
    } else {
      setSource(SRC.slopes, empty);
    }

    // Hazards — split by subtype into their own sources
    const hazards = hd?.features?.hazards ?? [];
    const toFC = (feats: typeof hazards): GeoJSON.FeatureCollection => ({
      type: 'FeatureCollection',
      features: feats.map((h) => ({
        type: 'Feature' as const,
        geometry: h.geometry,
        properties: { ...h.properties },
      })),
    });

    setSource(
      SRC.hazardWater,
      toFC(hazards.filter((h) => h.properties?.hazardType === 'water')),
    );
    setSource(
      SRC.hazardLateral,
      toFC(hazards.filter((h) => h.properties?.hazardType === 'lateral_water')),
    );
    setSource(
      SRC.hazardBunker,
      toFC(hazards.filter((h) => h.properties?.hazardType === 'bunker')),
    );
    setSource(
      SRC.hazardOob,
      toFC(hazards.filter((h) => h.properties?.hazardType === 'out_of_bounds')),
    );
    setSource(
      SRC.hazardTrees,
      toFC(hazards.filter((h) => h.properties?.hazardType === 'trees')),
    );

    // Layup targets & drop zones
    const layups = hd?.features?.layups ?? [];
    setSource(SRC.layups, {
      type: 'FeatureCollection',
      features: layups.map((l) => ({
        type: 'Feature' as const,
        geometry: l.geometry,
        properties: {
          kind: l.properties?.kind ?? 'layup',
          label:
            l.properties?.name ||
            (l.properties?.kind === 'drop_zone' ? 'DZ' : 'Layup'),
        },
      })),
    });

    // Keep hazards and trajectory in sync; precompute far-edge locations
    currentHazards = hazards;
    currentTraj = (traj && isValidTrajectory(traj)) ? (traj as GeoJSON.LineString) : null;
    hazardFarLocations = new Map();
    if (currentTraj && currentTraj.coordinates.length >= 2) {
      const line = turf.lineString(currentTraj.coordinates);
      for (const h of hazards) {
        const geom = h.geometry as GeoJSON.Polygon | GeoJSON.LineString | GeoJSON.MultiPolygon;
        let coords: number[][] = [];
        if (geom.type === 'Polygon') coords = geom.coordinates[0];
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
    setSource(SRC.hazardLabels, { type: 'FeatureCollection', features: [] });

    // Tee box markers — prefer legacy tee_boxes (has lat/lng), then features.teeBoxes
    const legacyTees = hd?.tee_boxes ?? [];
    if (legacyTees.length > 0) {
      for (const tb of legacyTees) {
        if (tb.lat && tb.lng)
          addTeeMarker(tb.lng, tb.lat, tb.color, tb.yardage);
      }
    } else {
      const featTees = hd?.features?.teeBoxes ?? [];
      for (const tb of featTees) {
        const coords = (tb.geometry as GeoJSON.Point).coordinates;
        if (coords?.length === 2) {
          addTeeMarker(
            coords[0],
            coords[1],
            tb.properties?.color ?? 'white',
            tb.properties?.yardage ?? 0,
          );
        }
      }
    }

    // ── Scrubber ─────────────────────────────────────────────────────────────
    // Remove any existing scrubber for this hole, then create a fresh one.
    scrubber?.remove();
    scrubber = null;
    scrubberFlagCoord = hd?.lat && hd?.lng ? [hd.lng, hd.lat] : null;

    if (map && scrubberFlagCoord) {
      const fromCoord = resolveScrubberFrom(hd, props);
      let initPos: [number, number] = scrubberFlagCoord;
      if (fromCoord) {
        const mp = turf.midpoint(
          turf.point(fromCoord),
          turf.point(scrubberFlagCoord),
        );
        initPos = mp.geometry.coordinates as [number, number];
      }

      scrubber = new MapScrubber(map, initPos, ({ position, distFrom, distTo }) => {
        updateHazardSources(position);
        props.onScrubberMove?.(distFrom, distTo);
      });
      scrubber.setAnchors(fromCoord, scrubberFlagCoord);
    }

    fitToHole();
  });

  // ── GPS updates ────────────────────────────────────────────────────────────

  createEffect(() => {
    if (!mapReady()) return;
    const lat = props.userLat;
    const lng = props.userLng;
    const accuracy = props.userAccuracy;
    if (lat === null || lng === null) return;

    // Pulsing dot
    if (!gpsMarker) {
      gpsMarker = new maplibregl.Marker({
        element: mkGpsDot(),
        anchor: 'center',
      })
        .setLngLat([lng, lat])
        .addTo(map!);
    } else {
      gpsMarker.setLngLat([lng, lat]);
    }

    // Accuracy ring (turf circle polygon)
    const radiusKm = Math.max(accuracy ?? 10, 5) / 1000;
    const circle = turf.circle([lng, lat], radiusKm, {
      steps: 64,
      units: 'kilometers',
    });
    setSource(SRC.gpsAccuracy, circle);

    // Hazard near/far distance labels relative to current GPS position
    if (currentHazards.length > 0) {
      setSource(
        SRC.hazardLabels,
        hazardDistanceLabels(lng, lat, currentHazards),
      );
    }

    // Update scrubber from-anchor to live GPS position and refresh hazard visibility
    if (scrubber && scrubberFlagCoord) {
      scrubber.setAnchors([lng, lat], scrubberFlagCoord);
      updateHazardSources(scrubber.getPosition());
    }

    // Re-fit on the first GPS fix per hole so GPS + green are both in view.
    // Subsequent GPS ticks don't re-fit (avoids constant map jumps).
    if (!gpsIncluded && props.holeDef?.lat) {
      fitToHole();
      gpsIncluded = true;
    }
  });

  // ── Pin marker visibility (green toggle) ──────────────────────────────────
  // Runs when holeDef OR showGreen changes — clears then conditionally re-adds.

  createEffect(() => {
    if (!mapReady()) return;
    const hd = props.holeDef; // reactive dep
    const show = props.showGreen ?? true; // reactive dep

    clearMarkersOf('pin');

    if (show && hd?.lat && hd?.lng) {
      addPinMarker('center', hd.lng, hd.lat);
      if (hd.front_lat && hd.front_lng)
        addPinMarker('front', hd.front_lng, hd.front_lat);
      if (hd.back_lat && hd.back_lng)
        addPinMarker('back', hd.back_lng, hd.back_lat);
    }
  });

  // ── Hazard layer visibility (hazard toggle) ────────────────────────────────

  createEffect(() => {
    if (!mapReady()) return;
    const show = props.showHazards ?? true; // reactive dep
    const vis = show ? 'visible' : 'none';

    const hazardLayers = [
      LYR.hazardWaterFill,
      LYR.hazardWaterLine,
      LYR.hazardLateralFill,
      LYR.hazardLateralLine,
      LYR.hazardBunkerFill,
      LYR.hazardBunkerLine,
      LYR.hazardOobLine,
      LYR.hazardTreesFill,
      LYR.hazardTreesLine,
      LYR.hazardLabelDots,
      LYR.hazardLabelText,
    ];
    for (const lyr of hazardLayers) {
      if (map?.getLayer(lyr)) map!.setLayoutProperty(lyr, 'visibility', vis);
    }
  });

  // ── Tap mode ───────────────────────────────────────────────────────────────

  createEffect(() => {
    if (!mapReady()) return;
    const tapping = props.tapMode; // reactive dep

    // Remove stale handler
    if (tapHandler) {
      map!.off('click', tapHandler);
      tapHandler = null;
    }

    if (tapping) {
      map!.getCanvas().style.cursor = 'crosshair';
      tapHandler = (e: maplibregl.MapMouseEvent) => {
        const { lat, lng } = e.lngLat;

        // Place / move crosshair marker
        if (!tapMarker) {
          tapMarker = new maplibregl.Marker({
            element: mkTapCrosshair(),
            anchor: 'center',
          })
            .setLngLat([lng, lat])
            .addTo(map!);
        } else {
          tapMarker.setLngLat([lng, lat]);
        }

        // Distance from GPS (or from pin center as fallback)
        const uLat = props.userLat;
        const uLng = props.userLng;
        const from =
          uLat !== null && uLng !== null
            ? turf.point([uLng, uLat])
            : props.holeDef?.lat && props.holeDef.lng
              ? turf.point([props.holeDef.lng, props.holeDef.lat])
              : null;

        if (from) {
          const yards = Math.round(
            turf.distance(from, turf.point([lng, lat]), { units: 'yards' }),
          );
          props.onTapDistance(yards);
        }
      };
      map!.on('click', tapHandler);
    } else {
      map!.getCanvas().style.cursor = '';
      tapMarker?.remove();
      tapMarker = null;
    }
  });

  // ── Cleanup ────────────────────────────────────────────────────────────────

  onCleanup(() => {
    if (tapHandler && map) map.off('click', tapHandler);
    clearMarkersOf('pin');
    clearMarkersOf('tee');
    gpsMarker?.remove();
    tapMarker?.remove();
    scrubber?.remove();
    scrubber = null;
    map?.remove();
    map = null;
  });

  // ── Helpers ────────────────────────────────────────────────────────────────

  function setSource(
    id: string,
    data: GeoJSON.GeoJSON | GeoJSON.Feature | GeoJSON.FeatureCollection,
  ) {
    if (!map) return;
    const src = map.getSource(id) as maplibregl.GeoJSONSource | undefined;
    src?.setData(data as GeoJSON.GeoJSON);
  }

  function fitToHole() {
    if (!map) return;
    const hd = props.holeDef;
    if (!hd?.lat || !hd?.lng) return;

    const bounds = new maplibregl.LngLatBounds();
    // All three flag positions
    bounds.extend([hd.lng, hd.lat]);
    if (hd.front_lat && hd.front_lng)
      bounds.extend([hd.front_lng, hd.front_lat]);
    if (hd.back_lat && hd.back_lng) bounds.extend([hd.back_lng, hd.back_lat]);

    const teeIdxFit = props.selectedTeeIndex ?? 0;
    const teeTrajFit = hd.features
      ? getTrajectoryForTee(hd.features, teeIdxFit)
      : null;
    const traj =
      (teeTrajFit?.geometry as GeoJSON.LineString | undefined) ??
      (hd.features?.trajectories?.[0]?.geometry as
        | GeoJSON.LineString
        | undefined) ??
      hd.trajectory;
    if (traj && isValidTrajectory(traj)) {
      for (const c of (traj as GeoJSON.LineString).coordinates) {
        bounds.extend(c as [number, number]);
      }
    }

    for (const tb of hd.tee_boxes ?? []) {
      if (tb.lat && tb.lng) bounds.extend([tb.lng, tb.lat]);
    }

    if (props.userLat !== null && props.userLng !== null) {
      bounds.extend([props.userLng!, props.userLat!]);
    }

    map.fitBounds(bounds, { padding: 70, maxZoom: 19, duration: 600 });
  }

  function clearMarkersOf(kind: 'pin' | 'tee') {
    if (kind === 'pin') {
      pinMarkers.forEach((m) => m.remove());
      pinMarkers = [];
    } else {
      teeMarkers.forEach((m) => m.remove());
      teeMarkers = [];
    }
  }

  function addPinMarker(
    type: 'front' | 'center' | 'back',
    lng: number,
    lat: number,
  ) {
    if (!map) return;
    const el = mkPinEl(type);
    pinMarkers.push(
      new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([lng, lat])
        .addTo(map),
    );
  }

  function addTeeMarker(
    lng: number,
    lat: number,
    color: string,
    yardage: number,
  ) {
    if (!map) return;
    const el = mkTeeEl(color, yardage);
    teeMarkers.push(
      new maplibregl.Marker({ element: el, anchor: 'center' })
        .setLngLat([lng, lat])
        .addTo(map),
    );
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  // w-full h-full fills the flex-1 parent directly without needing a
  // positioned ancestor — MapLibre reads offsetHeight reliably from this.
  return <div class="w-full h-full" ref={container} />;
};

// ── Scrubber helpers ──────────────────────────────────────────────────────────

/**
 * Resolve the scrubber's "from" anchor:
 *   1. Live GPS position (if available via props)
 *   2. Selected tee box
 *   3. First trajectory coordinate
 *   4. null
 */
function resolveScrubberFrom(
  hd: HoleDefinition | null,
  props: CaddyMapProps,
): [number, number] | null {
  // 1. GPS
  if (props.userLat !== null && props.userLng !== null) {
    return [props.userLng, props.userLat];
  }
  if (!hd) return null;

  // 2. Tee box
  const teeIdx = props.selectedTeeIndex ?? 0;
  const tees = hd.tee_boxes ?? [];
  const tb = tees[teeIdx] ?? tees[0];
  if (tb?.lat && tb?.lng) return [tb.lng, tb.lat];

  // 3. Trajectory start
  const traj =
    (hd.features?.trajectories?.[0]?.geometry as
      | GeoJSON.LineString
      | undefined) ?? hd.trajectory;
  if (traj?.coordinates?.length) return traj.coordinates[0] as [number, number];

  return null;
}

// ── DOM element factories ─────────────────────────────────────────────────────

function mkGpsDot(): HTMLElement {
  const wrap = document.createElement('div');
  wrap.style.cssText =
    'position:relative;width:22px;height:22px;display:flex;align-items:center;justify-content:center;';

  const ring = document.createElement('div');
  ring.style.cssText =
    'position:absolute;width:22px;height:22px;border-radius:50%;' +
    'background:rgba(59,130,246,0.35);animation:gps-pulse 2s ease-out infinite;';

  const dot = document.createElement('div');
  dot.style.cssText =
    'width:13px;height:13px;border-radius:50%;background:#3b82f6;' +
    'border:2.5px solid #fff;box-shadow:0 0 8px rgba(59,130,246,0.9);' +
    'position:relative;z-index:1;';

  wrap.appendChild(ring);
  wrap.appendChild(dot);
  return wrap;
}

function mkPinEl(type: 'front' | 'center' | 'back'): HTMLElement {
  const cfg = {
    front: { bg: '#ef4444', text: 'F', size: 18, textColor: '#fff' },
    center: { bg: '#fff', text: '⛳', size: 24, textColor: '#000' },
    back: { bg: '#3b82f6', text: 'B', size: 18, textColor: '#fff' },
  }[type];

  const el = document.createElement('div');
  el.style.cssText =
    `width:${cfg.size}px;height:${cfg.size}px;border-radius:50%;` +
    `background:${cfg.bg};border:2px solid rgba(255,255,255,0.9);` +
    `display:flex;align-items:center;justify-content:center;` +
    `font-size:${type === 'center' ? 13 : 9}px;font-weight:700;` +
    `color:${cfg.textColor};box-shadow:0 2px 6px rgba(0,0,0,0.55);`;
  el.textContent = cfg.text;
  return el;
}

const TEE_COLORS: Record<string, [string, string]> = {
  // [background, text]
  white: ['#ffffff', '#111'],
  yellow: ['#eab308', '#111'],
  blue: ['#3b82f6', '#fff'],
  red: ['#ef4444', '#fff'],
  gold: ['#f59e0b', '#111'],
  black: ['#1f2937', '#fff'],
  green: ['#22c55e', '#111'],
  silver: ['#94a3b8', '#111'],
};

function mkTeeEl(color: string, yardage: number): HTMLElement {
  const [bg, fg] = TEE_COLORS[color?.toLowerCase()] ?? ['#fff', '#111'];
  const el = document.createElement('div');
  el.style.cssText =
    `background:${bg};border:2px solid rgba(255,255,255,0.85);border-radius:4px;` +
    `padding:2px 5px;font-size:10px;font-weight:700;color:${fg};` +
    `box-shadow:0 2px 6px rgba(0,0,0,0.5);white-space:nowrap;text-align:center;`;
  el.textContent = yardage ? `${yardage}` : '◆';
  return el;
}

function mkTapCrosshair(): HTMLElement {
  const el = document.createElement('div');
  el.style.cssText = 'width:28px;height:28px;';
  el.innerHTML =
    `<svg width="28" height="28" viewBox="0 0 28 28" fill="none">` +
    `<circle cx="14" cy="14" r="11" stroke="#f59e0b" stroke-width="2" fill="rgba(245,158,11,0.18)"/>` +
    `<line x1="14" y1="1" x2="14" y2="27" stroke="#f59e0b" stroke-width="1.5"/>` +
    `<line x1="1" y1="14" x2="27" y2="14" stroke="#f59e0b" stroke-width="1.5"/>` +
    `</svg>`;
  return el;
}
