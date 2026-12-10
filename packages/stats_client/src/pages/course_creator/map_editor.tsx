import {
  createEffect,
  on,
  onMount,
  onCleanup,
  createSignal,
  JSX,
  Show,
  Accessor,
} from 'solid-js';
import maplibregl from 'maplibre-gl';
import '@mapbox/mapbox-gl-draw/dist/mapbox-gl-draw.css';
import 'maplibre-gl/dist/maplibre-gl.css';
import { SATELLITE_STYLE } from './map_editor_utils';
import {
  MapDrawingManager,
  TooltipData,
  HoleMetadata,
} from './map_drawing_manager';
import {
  type DrawTool,
  type FeatureType,
  type HazardType,
  type HoleFeature,
  type MagicWandTarget,
  type MapMode,
} from './types';
import {
  MAGIC_WAND_PRESETS,
  type MagicWandPatch,
  fetchSatellitePatch,
  runMagicWandOnPatch,
} from './magic_wand';
import { smoothFreehandToGeoJSON } from './geometry_utils';
import {
  calculateTrajectoryDistance,
  formatYardage,
} from './trajectory_utils';

export interface MarkerSpec {
  lat: number;
  lng: number;
  label?: string;
  color?: string;
}

export interface MapEditorRef {
  saveCurrentState: () => Promise<void>;
  /**
   * Enter vertex-edit mode on an existing feature.
   * Uses MapboxDraw's `direct_select` so the user can drag existing
   * vertices or click midpoints to insert new ones.
   */
  editFeature: (featureId: string) => void;
  getMapCenter: () => [number, number] | null;
  flyTo: (center: [number, number], zoom?: number) => void;
}

export interface MapEditorProps {
  features: Accessor<GeoJSON.FeatureCollection>;
  trajectory: Accessor<HoleFeature<'trajectory'> | null>;
  /** Index of the tee box whose trajectory is being drawn. Stamped onto the
   *  new feature's properties.teeBoxIndex in onDrawCreate. */
  activeTeeDrawIndex?: Accessor<number>;

  markers: Accessor<MarkerSpec[]>;
  center: [number, number];
  zoom?: number;
  mode: Accessor<MapMode>;
  drawMode?: Accessor<DrawTool>;
  /** Active Magic Wand target when mode === 'magic_wand' */
  magicWandTarget?: Accessor<MagicWandTarget>;
  onMagicWandTargetChange?: (target: MagicWandTarget) => void;
  style?: any;
  onLocationPick?: (lat: number, lng: number) => void;

  courseId?: number;
  holeNumber?: number;

  getCurrentHoleMetadata?: () => HoleMetadata;
  onHoleStateRestore?: (
    features: GeoJSON.FeatureCollection,
    metadata: HoleMetadata,
  ) => void;

  ref?: (ref: MapEditorRef) => void;

  onFeatureCreate?: (
    type: FeatureType,
    geometry: GeoJSON.Geometry,
    properties?: any,
    options?: { keepMode?: boolean },
  ) => void;
  onFeatureUpdate?: (
    featureId: string,
    updates: { geometry?: GeoJSON.Geometry; properties?: any },
  ) => void;
  onFeatureDelete?: (featureId: string) => void;
  onEditModeEnter?: () => void;
  onEditModeExit?: () => void;
  onEscape?: () => void;
}

const FREEHAND_TOOLS = new Set<DrawTool>([
  'freehand_green',
  'freehand_fairway',
  'hazard_bunker_freehand',
  'hazard_oob_freehand',
]);

const DRAFT_FREEHAND_SRC = 'draft-freehand-src';
const DRAFT_WAND_SRC = 'draft-wand-src';
const DRAFT_WAND_SEEDS_SRC = 'draft-wand-seeds-src';

const WAND_TARGETS: Array<{ id: MagicWandTarget; icon: string; label: string; color: string }> = [
  { id: 'bunker', icon: '🏖', label: 'Bunker', color: '#f59e0b' },
  { id: 'water', icon: '🟡', label: 'Water', color: '#facc15' },
  { id: 'lateral_water', icon: '🔴', label: 'Lateral', color: '#ef4444' },
  { id: 'green', icon: '⛳', label: 'Green', color: '#10b981' },
  { id: 'fairway', icon: '🌿', label: 'Fairway', color: '#84cc16' },
];

export default function MapEditor(props: MapEditorProps): JSX.Element {
  let containerRef: HTMLDivElement | undefined;
  let tooltipRef: HTMLDivElement | undefined;

  // Pending metadata stamped onto features created via MapboxDraw
  let pendingFeatureType: FeatureType | null = null;
  let pendingHazardType: HazardType | null = null;
  let pendingPointKind: string | null = null;
  let pendingTrajTeeBoxIndex: number | null = null;

  // Signals for map and manager instances
  const [map, setMap] = createSignal<maplibregl.Map | null>(null);
  const [manager, setManager] = createSignal<MapDrawingManager | null>(null);

  // UI state
  const [tooltip, setTooltip] = createSignal<TooltipData | null>(null);

  // ── Freehand drawing state ───────────────────────────────────────────────
  let isFreehandDrawing = false;
  let freehandCoords: [number, number][] = [];

  // ── Magic Wand state ─────────────────────────────────────────────────────
  const [wandTargetLocal, setWandTargetLocal] = createSignal<MagicWandTarget>('bunker');
  const wandTarget = () => props.magicWandTarget?.() ?? wandTargetLocal();
  const setWandTarget = (t: MagicWandTarget) => {
    setWandTargetLocal(t);
    props.onMagicWandTargetChange?.(t);
    setWandTolerance(MAGIC_WAND_PRESETS[t].defaultTolerance);
  };

  const [wandTolerance, setWandTolerance] = createSignal<number>(
    MAGIC_WAND_PRESETS.bunker.defaultTolerance,
  );
  const [wandLoading, setWandLoading] = createSignal(false);
  const [wandError, setWandError] = createSignal<string | null>(null);
  const [wandSeeds, setWandSeeds] = createSignal<Array<[number, number]>>([]);
  const [wandDraftPoly, setWandDraftPoly] = createSignal<GeoJSON.Polygon | null>(null);
  const [wandAreaYds, setWandAreaYds] = createSignal<number | null>(null);
  let activePatch: MagicWandPatch | null = null;

  // Keep local tolerance synced when external target prop changes
  createEffect(
    on(
      () => props.magicWandTarget?.(),
      (t) => {
        if (t) {
          setWandTolerance(MAGIC_WAND_PRESETS[t].defaultTolerance);
        }
      },
      { defer: true },
    ),
  );

  // Clear wand draft when exiting magic_wand mode
  createEffect(() => {
    if (props.mode() !== 'magic_wand') {
      clearWandDraft();
    }
  });

  // Update cursor when entering magic_wand or freehand or pick_location
  createEffect(() => {
    const m = map();
    if (!m) return;
    const mode = props.mode();
    const dt = props.drawMode?.();
    if (mode === 'magic_wand') {
      m.getCanvas().style.cursor = 'crosshair';
    } else if (mode === 'pick_location') {
      m.getCanvas().style.cursor = 'crosshair';
    } else if (mode === 'draw' && dt && FREEHAND_TOOLS.has(dt)) {
      m.getCanvas().style.cursor = 'crosshair';
    } else if (mode === 'view') {
      m.getCanvas().style.cursor = '';
    }
  });

  // Fly to new hole center when holeNumber changes
  createEffect(
    on(
      () => props.holeNumber,
      () => {
        const m = map();
        const c = props.center;
        if (m && c && c[0] !== 0 && c[1] !== 0) {
          m.easeTo({ center: c, duration: 450 });
        }
      },
      { defer: true },
    ),
  );

  // Update map markers when props.markers change
  createEffect((prevMarkers: maplibregl.Marker[] | undefined) => {
    const markers = props.markers?.();
    const m = map();
    if (!m) return;

    prevMarkers?.forEach((pm) => pm.remove());

    const newMarkers: maplibregl.Marker[] = [];
    for (const mk of markers) {
      if (mk.lat == null || mk.lng == null || (mk.lat === 0 && mk.lng === 0)) continue;

      const el = document.createElement('div');
      el.className = 'prop-marker';
      el.style.width = '12px';
      el.style.height = '12px';
      el.style.borderRadius = '6px';
      el.style.background = mk.color || '#10b981';
      el.style.border = '2px solid rgba(0,0,0,0.6)';
      el.style.boxShadow = '0 0 6px rgba(0,0,0,0.5)';

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([mk.lng, mk.lat])
        .addTo(m);

      newMarkers.push(marker);
    }

    return newMarkers;
  });

  // Update trajectory when it changes
  createEffect(() => {
    const mgr = manager();
    if (mgr && props.trajectory?.()) {
      mgr.setTrajectory(props.trajectory()?.geometry as GeoJSON.LineString);
    } else if (mgr) {
      mgr.setTrajectory(null);
    }
  });

  // Update features when they change (when currentHole or features change)
  createEffect(() => {
    const mgr = manager();
    const features = props.features();

    if (mgr && features) {
      const drawInstance = mgr.getDrawInstance();
      if (drawInstance) {
        drawInstance.deleteAll();
        if (features.features.length > 0) {
          drawInstance.set(features);
        }
        drawInstance.changeMode('simple_select');
      }
    }
  });

  // Save undo snapshot whenever user transitions INTO draw, edit, or magic_wand
  createEffect(
    on(
      () => props.mode(),
      (mode, prevMode) => {
        if ((mode === 'draw' || mode === 'edit' || mode === 'magic_wand') && prevMode !== mode) {
          void manager()?.saveCurrentState();
        }
      },
      { defer: true },
    ),
  );

  // Sync MapboxDraw mode when mode / drawMode changes
  createEffect(() => {
    const mgr = manager();
    const drawInstance = mgr?.getDrawInstance();
    const drawMode = props.drawMode?.();
    if (!drawInstance || !mgr || !drawMode) return;

    const mode = props.mode();
    if (mode === 'draw') {
      pendingFeatureType = null;
      pendingHazardType = null;
      pendingPointKind = null;
      pendingTrajTeeBoxIndex = null;

      if (FREEHAND_TOOLS.has(drawMode)) {
        // Freehand is handled by custom pointer handlers on MapLibre
        mgr.changeMode('simple_select', { featureIds: [] });
        return;
      }

      if (drawMode === 'polygon') {
        pendingFeatureType = 'green';
        mgr.changeMode('draw_polygon');
      } else if (drawMode === 'fairway') {
        pendingFeatureType = 'fairway';
        mgr.changeMode('draw_polygon');
      } else if (drawMode === 'slope') {
        pendingFeatureType = 'slope';
        mgr.changeMode('draw_point');
      } else if (drawMode === 'layup') {
        pendingFeatureType = 'layup';
        pendingPointKind = 'layup';
        mgr.changeMode('draw_point');
      } else if (drawMode === 'drop_zone') {
        pendingFeatureType = 'layup';
        pendingPointKind = 'drop_zone';
        mgr.changeMode('draw_point');
      } else if (drawMode === 'trajectory') {
        pendingFeatureType = 'trajectory';
        pendingTrajTeeBoxIndex = props.activeTeeDrawIndex?.() ?? null;
        mgr.changeMode('draw_line_string');
      } else if (drawMode === 'hazard_water') {
        pendingFeatureType = 'hazard';
        pendingHazardType = 'water';
        mgr.changeMode('draw_polygon');
      } else if (drawMode === 'hazard_water_line') {
        pendingFeatureType = 'hazard';
        pendingHazardType = 'water';
        mgr.changeMode('draw_line_string');
      } else if (drawMode === 'hazard_lateral') {
        pendingFeatureType = 'hazard';
        pendingHazardType = 'lateral_water';
        mgr.changeMode('draw_line_string');
      } else if (drawMode === 'hazard_lateral_poly') {
        pendingFeatureType = 'hazard';
        pendingHazardType = 'lateral_water';
        mgr.changeMode('draw_polygon');
      } else if (drawMode === 'hazard_bunker') {
        pendingFeatureType = 'hazard';
        pendingHazardType = 'bunker';
        mgr.changeMode('draw_polygon');
      } else if (drawMode === 'hazard_oob') {
        pendingFeatureType = 'hazard';
        pendingHazardType = 'out_of_bounds';
        mgr.changeMode('draw_line_string');
      } else if (drawMode === 'hazard_trees') {
        pendingFeatureType = 'hazard';
        pendingHazardType = 'trees';
        mgr.changeMode('draw_polygon');
      }
    } else if (mode === 'edit') {
      const selected = mgr.getSelectedFeatures();
      if (selected.length > 0) {
        mgr.changeMode('direct_select', { featureId: selected[0].id });
      } else {
        mgr.changeMode('simple_select');
      }
    } else if (mode === 'view' || mode === 'magic_wand' || mode === 'pick_location') {
      mgr.changeMode('simple_select', { featureIds: [] });
    }
  });

  // ── Magic Wand Helpers ───────────────────────────────────────────────────

  function ensureDraftLayers(m: maplibregl.Map) {
    if (!m.getSource(DRAFT_FREEHAND_SRC)) {
      m.addSource(DRAFT_FREEHAND_SRC, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      m.addLayer({
        id: 'draft-freehand-fill',
        type: 'fill',
        source: DRAFT_FREEHAND_SRC,
        filter: ['==', '$type', 'Polygon'],
        paint: { 'fill-color': '#38bdf8', 'fill-opacity': 0.25 },
      });
      m.addLayer({
        id: 'draft-freehand-line',
        type: 'line',
        source: DRAFT_FREEHAND_SRC,
        paint: {
          'line-color': '#38bdf8',
          'line-width': 3,
          'line-dasharray': [2, 1],
        },
      });
    }

    if (!m.getSource(DRAFT_WAND_SRC)) {
      m.addSource(DRAFT_WAND_SRC, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      m.addLayer({
        id: 'draft-wand-fill',
        type: 'fill',
        source: DRAFT_WAND_SRC,
        paint: {
          'fill-color': ['coalesce', ['get', 'color'], '#f59e0b'],
          'fill-opacity': 0.4,
        },
      });
      m.addLayer({
        id: 'draft-wand-line',
        type: 'line',
        source: DRAFT_WAND_SRC,
        paint: {
          'line-color': '#ffffff',
          'line-width': 2.5,
          'line-dasharray': [3, 2],
        },
      });
    }

    if (!m.getSource(DRAFT_WAND_SEEDS_SRC)) {
      m.addSource(DRAFT_WAND_SEEDS_SRC, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      m.addLayer({
        id: 'draft-wand-seeds',
        type: 'circle',
        source: DRAFT_WAND_SEEDS_SRC,
        paint: {
          'circle-radius': 5,
          'circle-color': '#ffffff',
          'circle-stroke-width': 2,
          'circle-stroke-color': '#0f172a',
        },
      });
    }
  }

  function updateFreehandPreview(coords: [number, number][], closed: boolean) {
    const m = map();
    if (!m) return;
    const src = m.getSource(DRAFT_FREEHAND_SRC) as maplibregl.GeoJSONSource | undefined;
    if (!src) return;

    if (coords.length < 2) {
      src.setData({ type: 'FeatureCollection', features: [] });
      return;
    }

    const features: GeoJSON.Feature[] = [];
    if (closed && coords.length >= 3) {
      features.push({
        type: 'Feature',
        properties: {},
        geometry: { type: 'Polygon', coordinates: [[...coords, coords[0]]] },
      });
    } else {
      features.push({
        type: 'Feature',
        properties: {},
        geometry: { type: 'LineString', coordinates: coords },
      });
    }
    src.setData({ type: 'FeatureCollection', features });
  }

  function syncWandPreview() {
    const m = map();
    if (!m) return;
    const polySrc = m.getSource(DRAFT_WAND_SRC) as maplibregl.GeoJSONSource | undefined;
    const seedSrc = m.getSource(DRAFT_WAND_SEEDS_SRC) as maplibregl.GeoJSONSource | undefined;

    const poly = wandDraftPoly();
    const targetCfg = WAND_TARGETS.find((t) => t.id === wandTarget());
    if (polySrc) {
      polySrc.setData({
        type: 'FeatureCollection',
        features: poly
          ? [
              {
                type: 'Feature',
                properties: { color: targetCfg?.color ?? '#f59e0b' },
                geometry: poly,
              },
            ]
          : [],
      });
    }

    if (seedSrc) {
      seedSrc.setData({
        type: 'FeatureCollection',
        features: wandSeeds().map((c) => ({
          type: 'Feature',
          properties: {},
          geometry: { type: 'Point', coordinates: c },
        })),
      });
    }
  }

  createEffect(() => {
    void wandDraftPoly();
    void wandSeeds();
    void wandTarget();
    syncWandPreview();
  });

  function clearWandDraft() {
    setWandSeeds([]);
    setWandDraftPoly(null);
    setWandAreaYds(null);
    setWandError(null);
    activePatch = null;
  }

  function recomputeWandMask(
    seeds: Array<[number, number]>,
    tolerance: number,
    target: MagicWandTarget,
  ) {
    if (!activePatch || !seeds.length) return;
    const result = runMagicWandOnPatch(activePatch, seeds, tolerance, target);
    if (!result) {
      setWandDraftPoly(null);
      setWandAreaYds(null);
      setWandError('Region too small — try raising tolerance or clicking inside the feature.');
      return;
    }
    setWandError(null);
    setWandDraftPoly(result.polygon);
    setWandAreaYds(result.areaSqYds);
  }

  async function handleMagicWandClick(e: maplibregl.MapMouseEvent) {
    const coord: [number, number] = [e.lngLat.lng, e.lngLat.lat];
    const isAddSeed = e.originalEvent.shiftKey && activePatch !== null && wandSeeds().length > 0;
    const nextSeeds = isAddSeed ? [...wandSeeds(), coord] : [coord];

    setWandError(null);

    try {
      if (!isAddSeed || !activePatch) {
        setWandLoading(true);
        const m = map();
        const zoom = m ? Math.min(19, Math.max(18, Math.round(m.getZoom()))) : 19;
        activePatch = await fetchSatellitePatch(coord[0], coord[1], zoom);
      }
      setWandSeeds(nextSeeds);
      recomputeWandMask(nextSeeds, wandTolerance(), wandTarget());
    } catch (err) {
      console.error('[MagicWand] failed', err);
      setWandError('Could not read satellite imagery tiles for this area.');
    } finally {
      setWandLoading(false);
    }
  }

  function confirmWandDraft() {
    const poly = wandDraftPoly();
    if (!poly) return;

    const target = wandTarget();
    void manager()?.saveCurrentState();

    if (target === 'green') {
      props.onFeatureCreate?.('green', poly, { source: 'magic_wand' }, { keepMode: true });
    } else if (target === 'fairway') {
      props.onFeatureCreate?.('fairway', poly, { source: 'magic_wand' }, { keepMode: true });
    } else {
      props.onFeatureCreate?.(
        'hazard',
        poly,
        { hazardType: target, source: 'magic_wand' },
        { keepMode: true },
      );
    }

    clearWandDraft();
  }

  function finishFreehandStroke() {
    const dt = props.drawMode?.();
    if (!dt || !FREEHAND_TOOLS.has(dt)) return;

    const closed = dt !== 'hazard_oob_freehand';
    const raw = freehandCoords;
    freehandCoords = [];
    updateFreehandPreview([], closed);

    const geom = smoothFreehandToGeoJSON(raw, closed);
    if (!geom) return;

    void manager()?.saveCurrentState();

    if (dt === 'freehand_green') {
      props.onFeatureCreate?.('green', geom, { source: 'freehand' });
    } else if (dt === 'freehand_fairway') {
      props.onFeatureCreate?.('fairway', geom, { source: 'freehand' });
    } else if (dt === 'hazard_bunker_freehand') {
      props.onFeatureCreate?.('hazard', geom, {
        hazardType: 'bunker',
        source: 'freehand',
      });
    } else if (dt === 'hazard_oob_freehand') {
      props.onFeatureCreate?.('hazard', geom, {
        hazardType: 'out_of_bounds',
        source: 'freehand',
      });
    }
  }

  onMount(() => {
    if (!containerRef) return;

    const m = new maplibregl.Map({
      container: containerRef,
      style: props.style ?? (SATELLITE_STYLE as any),
      center: props.center ?? [-97.7431, 30.2672],
      zoom: props.zoom ?? 15,
      minZoom: 13,
      maxZoom: 20,
      pitchWithRotate: false,
      touchPitch: false,
      maxPitch: 0,
    });

    m.addControl(new maplibregl.NavigationControl(), 'top-right');

    m.on('load', () => {
      ensureDraftLayers(m);

      const mgr = new MapDrawingManager(m, {
        onDrawCreate: (feature) => {
          // Stamp metadata captured when draw tool was activated
          if (pendingFeatureType === 'hazard' && pendingHazardType) {
            feature.properties = {
              ...(feature.properties ?? {}),
              type: 'hazard',
              hazardType: pendingHazardType,
            };
          } else if (pendingFeatureType === 'fairway') {
            feature.properties = {
              ...(feature.properties ?? {}),
              type: 'fairway',
            };
          } else if (pendingFeatureType === 'layup') {
            feature.properties = {
              ...(feature.properties ?? {}),
              type: 'layup',
              kind: pendingPointKind ?? 'layup',
            };
          } else if (pendingFeatureType === 'slope') {
            feature.properties = {
              ...(feature.properties ?? {}),
              type: 'slope',
              intensity: 1.0,
            };
          } else if (
            pendingFeatureType === 'trajectory' &&
            feature.geometry.type === 'LineString'
          ) {
            const dist = calculateTrajectoryDistance(feature.geometry);
            feature.properties = {
              ...(feature.properties ?? {}),
              type: 'trajectory',
              teeBoxIndex: pendingTrajTeeBoxIndex ?? 0,
              distance: formatYardage(dist),
            };
          } else if (!feature.properties?.type) {
            feature.properties = {
              ...(feature.properties ?? {}),
              type: pendingFeatureType ?? 'green',
            };
          }

          pendingFeatureType = null;
          pendingHazardType = null;
          pendingPointKind = null;
          pendingTrajTeeBoxIndex = null;

          const type = (feature.properties?.type as FeatureType) || 'green';
          props.onFeatureCreate?.(type, feature.geometry, feature.properties);
        },
        onDrawUpdate: (feature) => {
          if (props.onFeatureUpdate && feature.id) {
            props.onFeatureUpdate(feature.id as string, {
              geometry: feature.geometry,
              properties: feature.properties,
            });
          }
        },
        onDrawDelete: (featureId) => {
          props.onFeatureDelete?.(featureId);
        },
        onSelectionChange: (features) => {
          if (features.length > 0) {
            void mgr.saveCurrentState();
            props.onEditModeEnter?.();
          } else {
            props.onEditModeExit?.();
          }
        },
        onTooltipChange: setTooltip,
        onCursorChange: (cursor) => {
          if (props.mode() === 'magic_wand' || props.mode() === 'pick_location') return;
          const dt = props.drawMode?.();
          if (props.mode() === 'draw' && dt && FREEHAND_TOOLS.has(dt)) return;
          m.getCanvas().style.cursor = cursor;
        },
        onLocationPick: props.onLocationPick,
        onEscape: () => {
          if (props.mode() === 'magic_wand') {
            if (wandDraftPoly()) {
              clearWandDraft();
              return;
            }
            clearWandDraft();
          }
          if (isFreehandDrawing) {
            isFreehandDrawing = false;
            freehandCoords = [];
            updateFreehandPreview([], true);
            m.dragPan.enable();
          }
          mgr.changeMode('simple_select');
          props.onEditModeExit?.();
          props.onEscape?.();
        },
        onEnter: () => {
          if (props.mode() === 'magic_wand' && wandDraftPoly()) {
            confirmWandDraft();
          }
        },
        onDelete: (featureId: string) => {
          props.onFeatureDelete?.(featureId);
        },
        getCurrentHoleMetadata: props.getCurrentHoleMetadata,
        onHoleStateRestore: props.onHoleStateRestore,
      });

      mgr.initialize(props.features());
      if (props.trajectory?.()) {
        mgr.setTrajectory(props.trajectory()?.geometry as GeoJSON.LineString);
      }
      if (props.courseId && props.holeNumber) {
        mgr.initializeUndoRedoStorage(props.courseId, props.holeNumber);
      }

      setManager(mgr);
      setMap(m);
    });

    // Map click handler
    m.on('click', (e) => {
      if (props.mode() === 'magic_wand') {
        void handleMagicWandClick(e);
        return;
      }
      const mgr = manager();
      if (mgr) {
        mgr.handleMapClick(e, props.mode());
      }
    });

    // Freehand pointer handlers (ONLY active when a freehand draw tool is selected)
    m.on('mousedown', (e) => {
      const dt = props.drawMode?.();
      if (props.mode() === 'draw' && dt && FREEHAND_TOOLS.has(dt)) {
        isFreehandDrawing = true;
        freehandCoords = [[e.lngLat.lng, e.lngLat.lat]];
        m.dragPan.disable();
      }
    });

    m.on('mousemove', (e) => {
      if (!isFreehandDrawing) return;
      const dt = props.drawMode?.();
      const closed = dt !== 'hazard_oob_freehand';
      const next: [number, number] = [e.lngLat.lng, e.lngLat.lat];
      const prev = freehandCoords[freehandCoords.length - 1];
      // Throttle closely packed points (~0.000004 deg ≈ 0.4m)
      if (
        !prev ||
        Math.hypot(next[0] - prev[0], next[1] - prev[1]) > 0.000004
      ) {
        freehandCoords.push(next);
        updateFreehandPreview(freehandCoords, closed);
      }
    });

    m.on('mouseup', () => {
      if (!isFreehandDrawing) return;
      isFreehandDrawing = false;
      m.dragPan.enable();
      finishFreehandStroke();
    });
  });

  onCleanup(() => {
    const m = map();
    const mgr = manager();
    mgr?.cleanup();
    m?.remove();
  });

  const mapEditorRef: MapEditorRef = {
    saveCurrentState: async () => {
      await manager()?.saveCurrentState();
    },

    editFeature: (featureId: string) => {
      const mgr = manager();
      const drawInstance = mgr?.getDrawInstance();
      if (!drawInstance) return;
      try {
        drawInstance.changeMode('simple_select', { featureIds: [featureId] });
        drawInstance.changeMode('direct_select', { featureId });
        props.onEditModeEnter?.();
      } catch (e) {
        console.warn('[MapEditor] editFeature failed', e);
      }
    },

    getMapCenter: () => {
      const m = map();
      if (!m) return null;
      const c = m.getCenter();
      return [c.lng, c.lat];
    },

    flyTo: (center: [number, number], zoom?: number) => {
      const m = map();
      if (!m) return;
      m.flyTo({ center, zoom: zoom ?? m.getZoom(), duration: 500 });
    },
  };

  createEffect(() => {
    if (props.ref) {
      props.ref(mapEditorRef);
    }
  });

  return (
    <div class="relative w-full h-full">
      <div ref={containerRef} class="w-full h-full" />

      {/* ── Freehand active banner ── */}
      <Show
        when={
          props.mode() === 'draw' &&
          props.drawMode?.() &&
          FREEHAND_TOOLS.has(props.drawMode()!)
        }
      >
        <div class="absolute top-3 left-1/2 -translate-x-1/2 z-30 bg-slate-900/95 backdrop-blur border border-sky-400/40 rounded-xl px-4 py-2 shadow-xl flex items-center gap-3">
          <span class="w-2.5 h-2.5 rounded-full bg-sky-400 animate-pulse" />
          <span class="text-xs font-bold text-white">
            Freehand Trace — Click and drag around the shape, release to finish
          </span>
          <button
            onClick={() => props.onEscape?.()}
            class="text-[11px] font-bold text-slate-400 hover:text-white px-2 py-0.5 rounded bg-slate-800"
          >
            Esc
          </button>
        </div>
      </Show>

      {/* ── Magic Wand HUD ── */}
      <Show when={props.mode() === 'magic_wand'}>
        <div class="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 bg-slate-900/95 backdrop-blur-md border border-amber-400/40 rounded-2xl p-3.5 shadow-2xl w-[520px] max-w-[92%] space-y-2.5">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="text-base">🪄</span>
              <div>
                <div class="text-xs font-black text-white">
                  Magic Wand Auto-Tracer
                </div>
                <div class="text-[10px] text-slate-400">
                  Click inside any bunker, pond, or green · Shift+Click to add shadowed areas
                </div>
              </div>
            </div>
            <button
              onClick={() => {
                clearWandDraft();
                props.onEscape?.();
              }}
              class="text-xs font-bold text-slate-400 hover:text-white px-2 py-1 rounded-lg bg-slate-800"
            >
              Done
            </button>
          </div>

          {/* Target selector pills */}
          <div class="flex items-center gap-1.5 flex-wrap">
            {WAND_TARGETS.map((t) => (
              <button
                onClick={() => {
                  setWandTarget(t.id);
                  if (wandSeeds().length > 0) {
                    recomputeWandMask(
                      wandSeeds(),
                      MAGIC_WAND_PRESETS[t.id].defaultTolerance,
                      t.id,
                    );
                  }
                }}
                class={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 border transition-all ${
                  wandTarget() === t.id
                    ? 'bg-amber-500/20 border-amber-400 text-white'
                    : 'bg-slate-800 border-white/10 text-slate-400 hover:text-white'
                }`}
              >
                <span>{t.icon}</span>
                <span>{t.label}</span>
              </button>
            ))}
          </div>

          {/* Tolerance slider + actions */}
          <div class="flex items-center gap-3">
            <label class="text-[10px] font-bold uppercase tracking-wider text-slate-400 whitespace-nowrap">
              Tolerance: <span class="text-amber-400 font-mono">{wandTolerance()}</span>
            </label>
            <input
              type="range"
              min={5}
              max={42}
              step={1}
              value={wandTolerance()}
              onInput={(e) => {
                const val = parseInt(e.currentTarget.value, 10);
                setWandTolerance(val);
                if (wandSeeds().length > 0) {
                  recomputeWandMask(wandSeeds(), val, wandTarget());
                }
              }}
              class="flex-1 accent-amber-400 h-1.5 bg-slate-700 rounded-lg cursor-pointer"
            />
            <Show when={wandAreaYds() !== null}>
              <span class="text-[11px] font-mono font-bold text-emerald-400 whitespace-nowrap">
                ~{wandAreaYds()} yd²
              </span>
            </Show>
          </div>

          <Show when={wandLoading()}>
            <div class="text-[11px] text-amber-300 font-medium animate-pulse">
              Reading satellite imagery…
            </div>
          </Show>

          <Show when={wandError()}>
            <div class="text-[11px] text-red-400">{wandError()}</div>
          </Show>

          <Show when={wandDraftPoly()}>
            <div class="flex items-center justify-end gap-2 pt-1 border-t border-white/10">
              <span class="text-[10px] text-slate-400 mr-auto">
                {wandSeeds().length} seed{wandSeeds().length > 1 ? 's' : ''} · Adjust slider or Shift+Click to expand
              </span>
              <button
                onClick={clearWandDraft}
                class="px-3 py-1.5 rounded-lg text-xs font-bold bg-slate-800 text-slate-300 hover:bg-slate-700"
              >
                Clear
              </button>
              <button
                onClick={confirmWandDraft}
                class="px-4 py-1.5 rounded-lg text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-white shadow-lg"
              >
                Save Feature (Enter)
              </button>
            </div>
          </Show>
        </div>
      </Show>

      {/* ── Hover tooltip ── */}
      <Show when={tooltip()}>
        <div
          ref={tooltipRef}
          class="absolute z-50 bg-slate-900 text-white text-xs px-2 py-1 rounded shadow-lg border border-slate-700 pointer-events-none whitespace-nowrap"
          style={{
            left: `${tooltip()!.x}px`,
            top: `${tooltip()!.y}px`,
            transform: 'translateX(-50%)',
          }}
        >
          {tooltip()!.text}
        </div>
      </Show>
    </div>
  );
}
