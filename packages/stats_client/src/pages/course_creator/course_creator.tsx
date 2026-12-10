import { unwrap } from 'solid-js/store';
import {
  For,
  onMount,
  createMemo,
  createEffect,
  createSignal,
  Switch,
  Match,
  Show,
} from 'solid-js';
import { useNavigate, useParams } from '@solidjs/router';
import * as turf from '@turf/turf';
import { CoursesLocalStore, type LocalCourse } from '~/lib/local';
import { showAlert, showConfirm } from '~/lib/dialog';
import MapEditor, { MapEditorRef } from './map_editor';
import { PreviewMap } from './preview_map';
import { PreviewPanel } from './preview_panel';
import { CourseOverviewMap } from './overview_map';
import { OsmImportModal } from './osm_import_modal';
import type { ImportedHolePatch } from './osm_import';
import {
  type BunkerSubType,
  type DrawTool,
  type FeatureType,
  type HazardType,
  type MagicWandTarget,
  type UnifiedHoleFeatures,
} from './types';
import { HoleMetadata } from './map_drawing_manager';
import {
  calculateTeeToGreenDistance,
  calculateTrajectoryDistance,
  formatYardage,
  getTrajectoryForTee,
} from './trajectory_utils';
import {
  bufferLineToPolygon,
  classifyBunkerType,
  computeAutoGreenPins,
} from './geometry_utils';
import { computeHoleElevation } from './elevation_utils';
import {
  createFeature,
  updateFeature,
  createEmptyFeatures,
  normalizeUnifiedFeatures,
  featuresToGeoJSON,
  parseFeatureId,
  getCollectionName,
  geoJSONToUnifiedFeatures,
} from './feature_utils';
import {
  courseCreatorState,
  courseCreatorActions,
  type Hole,
} from './course_creator_store';

const DEFAULT_HOLES: Hole[] = Array.from({ length: 18 }, (_, i) => ({
  holeNumber: i + 1,
  par: 4,
  handicap: i + 1,
  lat: 0,
  lng: 0,
  features: createEmptyFeatures(),
}));

const ensureHoles = (c: LocalCourse): LocalCourse => {
  const existing = c.holeDefinitions || [];
  const merged = DEFAULT_HOLES.map((def) => {
    const found = existing.find((h: any) => h.holeNumber === def.holeNumber);
    if (found) {
      const features = normalizeUnifiedFeatures((found as any).features);
      return { ...found, features };
    }
    return {
      ...def,
      courseId: c.id,
    };
  });
  return { ...c, holeDefinitions: merged };
};

const HAZARD_CONFIG: Record<
  HazardType,
  { icon: string; label: string; badge: string }
> = {
  water: {
    icon: '🟡',
    label: 'Yellow Water',
    badge: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/30',
  },
  lateral_water: {
    icon: '🔴',
    label: 'Red Lateral',
    badge: 'bg-red-500/20 text-red-300 border-red-500/30',
  },
  bunker: {
    icon: '🏖',
    label: 'Bunker',
    badge: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
  },
  out_of_bounds: {
    icon: '⬜',
    label: 'OOB',
    badge: 'bg-white/15 text-white border-white/30',
  },
  trees: {
    icon: '🌲',
    label: 'Trees',
    badge: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
  },
};

export default function CourseCreator() {
  const navigate = useNavigate();
  const params = useParams();

  const [mapEditorRef, setMapEditorRef] = createSignal<MapEditorRef | null>(null);

  // ── Tee-box add state ────────────────────────────────────────────────────
  const [isAddingTee, setIsAddingTee] = createSignal(false);
  const [showTeeTypePicker, setShowTeeTypePicker] = createSignal(false);

  // ── View modes: editor | preview | overview ──────────────────────────────
  const [activeTeeDrawIndex, setActiveTeeDrawIndex] = createSignal(0);
  const [isPreview, setIsPreview] = createSignal(false);
  const [isOverview, setIsOverview] = createSignal(false);
  const [showOsmModal, setShowOsmModal] = createSignal(false);
  const [fetchingElev, setFetchingElev] = createSignal(false);

  // ── Magic Wand state ─────────────────────────────────────────────────────
  const [wandTarget, setWandTarget] = createSignal<MagicWandTarget>('bunker');

  // ── Preview mode state ───────────────────────────────────────────────────
  const [selectedTeeIndex, setSelectedTeeIndex] = createSignal(0);
  const [arcSize, setArcSize] = createSignal<61 | 71 | 85>(71);
  const [distFromTee, setDistFromTee] = createSignal<number | null>(null);
  const [distToFlag, setDistToFlag] = createSignal<number | null>(null);
  const [fairwayWidth, setFairwayWidth] = createSignal<number | null>(null);
  const [is3DPreview, setIs3DPreview] = createSignal(false);

  // ── Shot viewer ──────────────────────────────────────────────────────────
  const [shotViewerActive, setShotViewerActive] = createSignal(false);
  const [shotAnchors, setShotAnchors] = createSignal<[number, number][]>([]);
  const [placingShot, setPlacingShot] = createSignal(false);

  const togglePreview = () => {
    setIsOverview(false);
    setIsPreview((v) => !v);
    setDistFromTee(null);
    setDistToFlag(null);
    setFairwayWidth(null);
    setSelectedTeeIndex(0);
    setShotViewerActive(false);
    setShotAnchors([]);
    setPlacingShot(false);
  };

  const toggleOverview = () => {
    setIsPreview(false);
    setIsOverview((v) => !v);
  };

  onMount(async () => {
    if (params.id) {
      courseCreatorActions.setLoading(true);
      try {
        const id = parseInt(params.id);
        const data = await CoursesLocalStore.getById(id);

        if (data) {
          courseCreatorActions.setCourse(ensureHoles(data));
          return;
        }

        try {
          const serverCourse = await CoursesLocalStore.fetchById(id);
          if (serverCourse) {
            courseCreatorActions.setCourse(ensureHoles(serverCourse));
          }
        } catch (e) {
          console.error('Failed to fetch course', e);
          if (!data) navigate('/courses/new');
        }
      } catch (e) {
        console.error('Failed to load course', e);
        navigate('/courses/new');
      } finally {
        courseCreatorActions.setLoading(false);
      }
    } else {
      navigate('/courses/new');
    }
  });

  const currentHole = createMemo((): Hole | undefined => {
    const hole = courseCreatorState.course?.holeDefinitions.find(
      (h) => h.holeNumber === courseCreatorState.selectedHoleNum,
    );
    if (!hole) return undefined;
    const features = normalizeUnifiedFeatures((hole as any).features);
    return { ...hole, features } as Hole;
  });

  const pickCtx = createMemo(() => courseCreatorState.pickContext ?? null);

  // Course-level summary stats for the left panel
  const courseSummary = createMemo(() => {
    const holes = courseCreatorState.course?.holeDefinitions ?? [];
    let totalPar = 0;
    let greens = 0;
    let fairways = 0;
    let bunkers = 0;
    let water = 0;
    let mappedHoles = 0;

    for (const h of holes) {
      totalPar += h.par || 0;
      const f = normalizeUnifiedFeatures((h as any).features);
      greens += f.greens.length;
      fairways += f.fairways.length;
      bunkers += f.hazards.filter((hz) => hz.properties?.hazardType === 'bunker').length;
      water += f.hazards.filter(
        (hz) =>
          hz.properties?.hazardType === 'water' ||
          hz.properties?.hazardType === 'lateral_water',
      ).length;
      if ((h.lat && h.lng) || f.greens.length > 0 || f.trajectories.length > 0) {
        mappedHoles++;
      }
    }
    return { totalPar, greens, fairways, bunkers, water, mappedHoles };
  });

  const getHoleCompletion = (h: any): 'complete' | 'partial' | 'empty' => {
    const f = normalizeUnifiedFeatures(h.features);
    const hasPin = Boolean(h.lat && h.lng);
    const hasGreen = f.greens.length > 0;
    const hasTeeOrTraj =
      (h.tee_boxes ?? []).some((t: any) => t.lat && t.lng) ||
      f.trajectories.length > 0;
    if (hasPin && hasGreen && hasTeeOrTraj) return 'complete';
    if (
      hasPin ||
      hasGreen ||
      hasTeeOrTraj ||
      f.hazards.length > 0 ||
      f.fairways.length > 0
    ) {
      return 'partial';
    }
    return 'empty';
  };

  // Unique tee-type (name + color) combos found across ALL holes in this course
  const existingTeeTypes = createMemo(() => {
    const holes = courseCreatorState.course?.holeDefinitions ?? [];
    const seen = new Map<string, { name: string; color: string }>();
    for (const hole of holes) {
      for (const tb of hole.tee_boxes ?? []) {
        if (!tb.name?.trim()) continue;
        const key = `${tb.name.trim().toLowerCase()}::${tb.color.toLowerCase()}`;
        if (!seen.has(key)) seen.set(key, { name: tb.name.trim(), color: tb.color });
      }
    }
    return [...seen.values()];
  });

  const mapMarkers = createMemo(() => {
    const hole = currentHole();
    if (!courseCreatorState.course || !hole) return [];

    const markers = [];
    if (
      courseCreatorState.mapMode === 'view' ||
      courseCreatorState.mapMode === 'magic_wand'
    ) {
      if (!isAddingTee()) {
        markers.push(
          ...(hole.tee_boxes || [])
            .filter((t) => t.lat && t.lng)
            .map((t) => ({ lat: t.lat, lng: t.lng, color: t.color })),
        );
      }
      if (hole.lat && hole.lng) {
        markers.push({ lat: hole.lat, lng: hole.lng, color: '#ffffff' });
      }
      if (hole.front_lat && hole.front_lng) {
        markers.push({ lat: hole.front_lat, lng: hole.front_lng, color: '#ef4444' });
      }
      if (hole.back_lat && hole.back_lng) {
        markers.push({ lat: hole.back_lat, lng: hole.back_lng, color: '#3b82f6' });
      }
    }
    return markers;
  });

  const mapEditorFeatures = createMemo((): GeoJSON.FeatureCollection => {
    const hole = currentHole();
    if (!hole?.features) {
      return { type: 'FeatureCollection', features: [] };
    }
    return featuresToGeoJSON(hole.features);
  });

  const currentTrajectory = createMemo(() => {
    const hole = currentHole();
    if (!hole?.features) return null;
    if (
      courseCreatorState.mapMode === 'view' ||
      courseCreatorState.mapMode === 'magic_wand'
    ) {
      return getTrajectoryForTee(hole.features, activeTeeDrawIndex());
    }
    return null;
  });

  const cloneFeatures = (f?: UnifiedHoleFeatures): UnifiedHoleFeatures => {
    const norm = normalizeUnifiedFeatures(f);
    return {
      greens: [...norm.greens],
      fairways: [...norm.fairways],
      trajectories: [...norm.trajectories],
      teeBoxes: [...norm.teeBoxes],
      slopes: [...norm.slopes],
      hazards: [...norm.hazards],
      layups: [...norm.layups],
    };
  };

  // Sync trajectory start/end when a tee or middle pin is moved
  const handleLocationPick = (lat: number, lng: number) => {
    const context = pickCtx();
    if (!context) return;

    const current = currentHole();
    if (!current) return;

    if (context.type === 'tee_box') {
      const currentTeeBoxes = current.tee_boxes || [];
      const idx = context.index;
      const updatedTeeBoxes = [...currentTeeBoxes];
      updatedTeeBoxes[idx] = { ...(updatedTeeBoxes[idx] || {}), lat, lng };

      // Auto-sync this tee's trajectory start point if one exists
      const updatedFeatures = cloneFeatures(current.features);
      const trajIdx = updatedFeatures.trajectories.findIndex(
        (t) => t.properties?.teeBoxIndex === idx,
      );
      if (trajIdx !== -1) {
        const traj = updatedFeatures.trajectories[trajIdx];
        const coords = [...((traj.geometry as GeoJSON.LineString).coordinates || [])];
        if (coords.length >= 2) {
          coords[0] = [lng, lat];
          const newGeom: GeoJSON.LineString = { type: 'LineString', coordinates: coords };
          const dist = calculateTrajectoryDistance(newGeom);
          updatedFeatures.trajectories[trajIdx] = updateFeature(traj, {
            geometry: newGeom,
            properties: { ...traj.properties, distance: formatYardage(dist) },
          });
          if (!updatedTeeBoxes[idx].yardage) {
            updatedTeeBoxes[idx] = { ...updatedTeeBoxes[idx], yardage: dist };
          }
        }
      }

      updateHoleWithUndoSave(courseCreatorState.selectedHoleNum, {
        tee_boxes: updatedTeeBoxes,
        features: updatedFeatures,
      });
      setIsAddingTee(false);
    } else if (context.type === 'pin') {
      if (context.position === 'middle') {
        // Also snap all trajectory endpoints to the updated middle pin
        const updatedFeatures = cloneFeatures(current.features);
        updatedFeatures.trajectories = updatedFeatures.trajectories.map((traj) => {
          const coords = [...((traj.geometry as GeoJSON.LineString).coordinates || [])];
          if (coords.length >= 2) {
            coords[coords.length - 1] = [lng, lat];
            const newGeom: GeoJSON.LineString = { type: 'LineString', coordinates: coords };
            return updateFeature(traj, {
              geometry: newGeom,
              properties: {
                ...traj.properties,
                distance: formatYardage(calculateTrajectoryDistance(newGeom)),
              },
            });
          }
          return traj;
        });

        updateHoleWithUndoSave(courseCreatorState.selectedHoleNum, {
          lat,
          lng,
          features: updatedFeatures,
        });
      } else if (context.position === 'front') {
        updateHoleWithUndoSave(courseCreatorState.selectedHoleNum, {
          front_lat: lat,
          front_lng: lng,
        });
      } else if (context.position === 'back') {
        updateHoleWithUndoSave(courseCreatorState.selectedHoleNum, {
          back_lat: lat,
          back_lng: lng,
        });
      }
    }

    courseCreatorActions.setPickContext(null);
    courseCreatorActions.setMapMode('view');
  };

  const getCurrentHoleMetadata = (): HoleMetadata => {
    const hole = currentHole();
    if (!hole) return {};
    return {
      lat: hole.lat,
      lng: hole.lng,
      front_lat: hole.front_lat,
      front_lng: hole.front_lng,
      back_lat: hole.back_lat,
      back_lng: hole.back_lng,
      tee_boxes: unwrap(hole.tee_boxes),
      par: hole.par,
      handicap: hole.handicap,
    };
  };

  const handleHoleStateRestore = async (
    features: GeoJSON.FeatureCollection,
    metadata: HoleMetadata,
  ) => {
    const restoredFeatures = geoJSONToUnifiedFeatures(features);
    await courseCreatorActions.updateHole(courseCreatorState.selectedHoleNum, {
      features: restoredFeatures,
      ...metadata,
    });
  };

  const updateHoleWithUndoSave = async (
    holeNum: number,
    data: Partial<Hole>,
  ) => {
    const hasNonFeatureChanges = Object.keys(data).some(
      (key) => key !== 'features',
    );
    if (hasNonFeatureChanges && mapEditorRef()) {
      await mapEditorRef()!.saveCurrentState();
    }
    await courseCreatorActions.updateHole(holeNum, data);
  };

  const createHoleFeature = (
    holeNum: number,
    type: FeatureType,
    geometry: GeoJSON.Geometry,
    properties: any = {},
  ) => {
    const hole = currentHole();
    if (!hole || !hole.features) return null;

    // Auto-classify newly created bunkers as greenside vs fairway
    const enrichedProps = { ...properties };
    if (type === 'hazard' && enrichedProps.hazardType === 'bunker' && !enrichedProps.bunkerType) {
      const pinCoord: [number, number] | null =
        hole.lat && hole.lng ? [hole.lng, hole.lat] : null;
      enrichedProps.bunkerType = classifyBunkerType(
        geometry,
        hole.features.greens ?? [],
        pinCoord,
      );
    }

    const feature = createFeature(type, geometry, enrichedProps);
    const updatedFeatures = cloneFeatures(hole.features);
    const collectionName = getCollectionName(type) as keyof UnifiedHoleFeatures;
    if (Array.isArray(updatedFeatures[collectionName])) {
      (updatedFeatures[collectionName] as any[]).push(feature);
    }

    courseCreatorActions.updateHole(holeNum, { features: updatedFeatures });
    return feature;
  };

  const deleteHoleFeature = (holeNum: number, featureId: string) => {
    const hole = currentHole();
    if (!hole || !hole.features) return;

    const { type } = parseFeatureId(featureId);
    const updatedFeatures = cloneFeatures(hole.features);
    const collectionName = getCollectionName(type) as keyof UnifiedHoleFeatures;
    const collection = updatedFeatures[collectionName];
    if (Array.isArray(collection)) {
      (updatedFeatures[collectionName] as any) = collection.filter(
        (f) => f.id !== featureId,
      );
    }
    courseCreatorActions.updateHole(holeNum, { features: updatedFeatures });
  };

  const handleFeatureCreate = async (
    type: FeatureType,
    geometry: GeoJSON.Geometry,
    properties: any = {},
    options?: { keepMode?: boolean },
  ) => {
    createHoleFeature(
      courseCreatorState.selectedHoleNum,
      type,
      geometry,
      properties,
    );
    if (!options?.keepMode) {
      courseCreatorActions.setMapMode('view');
    }
  };

  const handleFeatureUpdate = async (
    featureId: string,
    updates: { geometry?: GeoJSON.Geometry; properties?: any },
  ) => {
    const hole = currentHole();
    if (!hole || !hole.features) return;

    const { type } = parseFeatureId(featureId);
    const updatedFeatures = cloneFeatures(hole.features);
    const collectionName = getCollectionName(type) as keyof UnifiedHoleFeatures;
    const collection = updatedFeatures[collectionName];
    if (Array.isArray(collection)) {
      const index = collection.findIndex((f) => f.id === featureId);
      if (index !== -1) {
        collection[index] = updateFeature(collection[index], updates);
      }
    }

    courseCreatorActions.updateHole(courseCreatorState.selectedHoleNum, {
      features: updatedFeatures,
    });
  };

  const handleFeatureDelete = (featureId: string) => {
    deleteHoleFeature(courseCreatorState.selectedHoleNum, featureId);
  };

  // ── Auto-Pin Front / Middle / Back from Green Polygon ───────────────────
  const handleAutoComputePins = async () => {
    const hole = currentHole();
    const green = hole?.features?.greens?.[0];
    if (!hole || !green || green.geometry.type !== 'Polygon') {
      showAlert('Draw or import a green polygon first to auto-compute pins.', {
        title: 'No Green Polygon',
        variant: 'warning',
      });
      return;
    }

    // Determine approach bearing from trajectory or tee -> green centroid
    let bearing = 0;
    const traj = hole.features?.trajectories?.[0]?.geometry as
      | GeoJSON.LineString
      | undefined;
    if (traj && traj.coordinates.length >= 2) {
      const prev = traj.coordinates[traj.coordinates.length - 2] as [number, number];
      const end = traj.coordinates[traj.coordinates.length - 1] as [number, number];
      bearing = turf.bearing(turf.point(prev), turf.point(end));
    } else {
      const firstTee = (hole.tee_boxes ?? []).find((tb) => tb.lat && tb.lng);
      if (firstTee) {
        const center = turf.centerOfMass(green.geometry as any).geometry
          .coordinates as [number, number];
        bearing = turf.bearing(
          turf.point([firstTee.lng, firstTee.lat]),
          turf.point(center),
        );
      }
    }

    const result = computeAutoGreenPins(green.geometry as GeoJSON.Polygon, bearing);
    if (!result) return;

    await updateHoleWithUndoSave(courseCreatorState.selectedHoleNum, {
      front_lng: result.front[0],
      front_lat: result.front[1],
      lng: result.middle[0],
      lat: result.middle[1],
      back_lng: result.back[0],
      back_lat: result.back[1],
    });
  };

  // ── Fetch Elevation (single hole or all mapped holes) ───────────────────
  const fetchElevationForHole = async (hole: Hole) => {
    const firstTee = (hole.tee_boxes ?? []).find((t) => t.lat && t.lng);
    const traj = hole.features?.trajectories?.[0]?.geometry as
      | GeoJSON.LineString
      | undefined;
    const teeCoord: [number, number] | null = firstTee
      ? [firstTee.lng, firstTee.lat]
      : traj?.coordinates?.[0]
        ? (traj.coordinates[0] as [number, number])
        : null;
    const greenCoord: [number, number] | null =
      hole.lat && hole.lng
        ? [hole.lng, hole.lat]
        : traj?.coordinates?.length
          ? (traj.coordinates[traj.coordinates.length - 1] as [number, number])
          : null;

    if (!teeCoord || !greenCoord) return false;

    const elevation = await computeHoleElevation(teeCoord, greenCoord, traj);
    await courseCreatorActions.updateHole(hole.holeNumber, { elevation });
    return true;
  };

  const handleFetchCurrentElevation = async () => {
    const hole = currentHole();
    if (!hole) return;
    setFetchingElev(true);
    try {
      const ok = await fetchElevationForHole(hole);
      if (!ok) {
        showAlert(
          'Place a tee box (or trajectory) and middle pin first to calculate elevation.',
          { title: 'Missing Tee or Pin', variant: 'warning' },
        );
      }
    } catch (e) {
      console.error('Elevation fetch failed', e);
      showAlert('Failed to fetch elevation tiles. Please try again.', {
        title: 'Elevation Error',
        variant: 'error',
      });
    } finally {
      setFetchingElev(false);
    }
  };

  const handleFetchAllElevations = async () => {
    const holes = courseCreatorState.course?.holeDefinitions ?? [];
    setFetchingElev(true);
    let updated = 0;
    try {
      for (const h of holes) {
        const ok = await fetchElevationForHole(h as Hole);
        if (ok) updated++;
      }
      if (updated === 0) {
        showAlert('No holes have both a tee and pin set yet.', {
          title: 'Nothing to Compute',
          variant: 'warning',
        });
      }
    } finally {
      setFetchingElev(false);
    }
  };

  // ── OSM Import Handlers ─────────────────────────────────────────────────
  const handleApplyOsmCoursePatches = async (
    patches: Map<number, ImportedHolePatch>,
    mode: 'merge' | 'replace',
  ) => {
    const holes = courseCreatorState.course?.holeDefinitions ?? [];
    for (const [holeNum, patch] of patches.entries()) {
      const existing = holes.find((h) => h.holeNumber === holeNum);
      const base =
        mode === 'replace'
          ? createEmptyFeatures()
          : cloneFeatures((existing as any)?.features);

      const merged: UnifiedHoleFeatures = {
        greens: [...base.greens, ...patch.features.greens],
        fairways: [...base.fairways, ...patch.features.fairways],
        trajectories: [...base.trajectories, ...patch.features.trajectories],
        teeBoxes: [...base.teeBoxes, ...patch.features.teeBoxes],
        slopes: [...base.slopes, ...patch.features.slopes],
        hazards: [...base.hazards, ...patch.features.hazards],
        layups: [...base.layups, ...patch.features.layups],
      };

      const updateData: Partial<Hole> = {
        features: merged,
      };
      if (patch.par) updateData.par = patch.par;
      if (patch.handicap) updateData.handicap = patch.handicap;
      if (patch.lat && patch.lng) {
        updateData.lat = patch.lat;
        updateData.lng = patch.lng;
      }
      if (patch.front_lat && patch.front_lng) {
        updateData.front_lat = patch.front_lat;
        updateData.front_lng = patch.front_lng;
      }
      if (patch.back_lat && patch.back_lng) {
        updateData.back_lat = patch.back_lat;
        updateData.back_lng = patch.back_lng;
      }
      if (patch.tee_boxes?.length && (mode === 'replace' || !(existing?.tee_boxes?.length))) {
        updateData.tee_boxes = patch.tee_boxes;
      }

      await courseCreatorActions.updateHole(holeNum, updateData);
    }

    // Pan to current hole if it got imported
    const cur = currentHole();
    if (cur?.lat && cur?.lng) {
      mapEditorRef()?.flyTo([cur.lng, cur.lat], 16.5);
    }
  };

  const handleApplyOsmSingleHole = async (
    holeNum: number,
    imported: UnifiedHoleFeatures,
    mode: 'merge' | 'replace',
  ) => {
    const hole = currentHole();
    const base =
      mode === 'replace' ? createEmptyFeatures() : cloneFeatures(hole?.features);
    const merged: UnifiedHoleFeatures = {
      greens: [...base.greens, ...imported.greens],
      fairways: [...base.fairways, ...imported.fairways],
      trajectories: [...base.trajectories, ...imported.trajectories],
      teeBoxes: [...base.teeBoxes, ...imported.teeBoxes],
      slopes: [...base.slopes, ...imported.slopes],
      hazards: [...base.hazards, ...imported.hazards],
      layups: [...base.layups, ...imported.layups],
    };
    await updateHoleWithUndoSave(holeNum, { features: merged });
  };

  // ── Convert Line Hazard (e.g. Creek) into Buffered Polygon ──────────────
  const handleConvertLineToPolygon = async (featureId: string) => {
    const hole = currentHole();
    const hazard = hole?.features?.hazards?.find((h) => h.id === featureId);
    if (!hazard || hazard.geometry.type !== 'LineString') return;

    const rawWidth = window.prompt(
      'Enter corridor width in yards (e.g. 6 for a creek, 12 for a wide channel):',
      '8',
    );
    if (!rawWidth) return;
    const widthYds = parseFloat(rawWidth);
    if (!Number.isFinite(widthYds) || widthYds <= 0) return;

    const poly = bufferLineToPolygon(hazard.geometry, widthYds);
    if (!poly) return;

    await mapEditorRef()?.saveCurrentState();
    await handleFeatureUpdate(featureId, {
      geometry: poly,
      properties: { ...hazard.properties, bufferedWidthYds: widthYds },
    });
  };

  const activateDrawTool = (tool: DrawTool) => {
    if (
      courseCreatorState.mapMode === 'draw' &&
      courseCreatorState.drawTool === tool
    ) {
      courseCreatorActions.setMapMode('view');
      courseCreatorActions.setDrawTool('polygon');
    } else {
      courseCreatorActions.setMapMode('draw');
      courseCreatorActions.setDrawTool(tool);
    }
  };

  const activateMagicWand = (target: MagicWandTarget) => {
    if (
      courseCreatorState.mapMode === 'magic_wand' &&
      wandTarget() === target
    ) {
      courseCreatorActions.setMapMode('view');
    } else {
      setWandTarget(target);
      courseCreatorActions.setMapMode('magic_wand');
    }
  };

  const handlePublish = () => {
    const _course = courseCreatorState.course;
    if (!_course?.id) return;
    showConfirm('Finish and publish this course? This cannot be undone.', {
      title: 'Publish Course',
      confirmLabel: 'Publish',
      onConfirm: async () => {
        try {
          courseCreatorActions.setLoading(true);
          await CoursesLocalStore.publish(_course.id!);
          navigate('/');
        } catch (e) {
          console.error(e);
          showAlert('Failed to publish course. Please try again.', {
            title: 'Publish Failed',
            variant: 'error',
          });
        } finally {
          courseCreatorActions.setLoading(false);
        }
      },
    });
  };

  const handleEscape = () => {
    courseCreatorActions.setPickContext(null);
    courseCreatorActions.setMapMode('view');
    courseCreatorActions.setDrawTool('polygon');
    setIsAddingTee(false);
    setShowTeeTypePicker(false);
  };

  createEffect(() => {
    const error = courseCreatorState.updateError;
    if (error) {
      const timeout = setTimeout(() => {
        if (courseCreatorState.updateError?.timestamp === error.timestamp) {
          courseCreatorActions.clearUpdateError();
        }
      }, 30000);
      return () => clearTimeout(timeout);
    }
  });

  return (
    <div class="h-screen w-screen bg-golf-dark text-white flex flex-col overflow-hidden">
      <Switch>
        <Match when={courseCreatorState.loading}>
          <div class="absolute inset-0 bg-black/50 z-50 flex items-center justify-center">
            Loading...
          </div>
        </Match>

        <Match when={!courseCreatorState.loading && courseCreatorState.course}>
          <header class="h-14 bg-slate-900 border-b border-slate-800 flex items-center justify-between px-4 z-20 gap-2">
            <div class="flex items-center gap-3 min-w-0">
              <div class="bg-emerald-500/10 text-emerald-500 px-2 py-1 rounded text-xs font-bold uppercase flex-shrink-0">
                Draft
              </div>
              <h1 class="font-bold text-white truncate">
                {courseCreatorState.course!.name}
              </h1>
            </div>

            <div class="flex items-center gap-2 flex-shrink-0">
              <button
                onClick={() => setShowOsmModal(true)}
                class="px-3 py-2 rounded-lg font-bold text-xs bg-indigo-600/20 hover:bg-indigo-600/35 text-indigo-300 border border-indigo-500/30 transition-all flex items-center gap-1.5"
                title="Auto-import greens, bunkers, fairways, and holes from OpenStreetMap"
              >
                <span>🗺️</span>
                <span>Auto-Import OSM</span>
              </button>

              <button
                onClick={toggleOverview}
                class={`px-3 py-2 rounded-lg font-bold text-xs transition-all flex items-center gap-1.5 border ${
                  isOverview()
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-white/10'
                }`}
              >
                <span>🧭</span>
                <span>{isOverview() ? 'Exit Overview' : '18-Hole Map'}</span>
              </button>

              <button
                onClick={togglePreview}
                class={`px-3.5 py-2 rounded-lg font-bold text-xs transition-all flex items-center gap-1.5 ${
                  isPreview()
                    ? 'bg-amber-500 hover:bg-amber-400 text-white'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-white/10'
                }`}
              >
                <span>{isPreview() ? '✕' : '▶'}</span>
                <span>{isPreview() ? 'Exit Preview' : 'Preview'}</span>
              </button>

              <button
                onClick={handlePublish}
                class="bg-emerald-500 hover:bg-emerald-400 text-white px-4 py-2 rounded-lg font-bold text-xs transition-colors"
              >
                Finish & Publish
              </button>
            </div>
          </header>

          {/* Error Banner */}
          <Show when={courseCreatorState.updateError}>
            {(error) => (
              <div class="bg-red-500/10 border-b border-red-500/20 p-4 flex items-center justify-between">
                <div class="flex items-start gap-3">
                  <div>
                    <h3 class="text-red-400 font-bold text-sm">
                      Failed to Update Hole {error().holeNum}
                    </h3>
                    <p class="text-red-300 text-sm mt-1">{error().error}</p>
                  </div>
                </div>
                <div class="flex items-center gap-2">
                  <button
                    onClick={courseCreatorActions.retryHoleUpdate}
                    class="bg-red-500 hover:bg-red-400 text-white px-3 py-1.5 rounded-lg text-xs font-bold transition-colors"
                  >
                    Retry
                  </button>
                  <button
                    onClick={courseCreatorActions.clearUpdateError}
                    class="text-red-400 hover:text-red-300 p-1 rounded transition-colors"
                  >
                    ✕
                  </button>
                </div>
              </div>
            )}
          </Show>

          <div class="flex-1 flex overflow-hidden">
            {/* ── Left Sidebar: Hole Grid + Course Summary ── */}
            <div class="w-72 bg-slate-900 border-r border-slate-800 flex flex-col z-10 shadow-xl">
              <div class="p-4 flex justify-between items-start border-b border-slate-800">
                <div>
                  <h2 class="text-2xl font-black text-white mb-0.5">
                    Hole {courseCreatorState.selectedHoleNum}
                  </h2>
                  <span class="text-slate-500 text-xs">
                    Par {currentHole()?.par ?? 4} · Hdcp {currentHole()?.handicap ?? '—'}
                  </span>
                </div>
                <div class="text-right">
                  <div class="text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                    Mapped
                  </div>
                  <div class="text-sm font-black text-emerald-400 font-mono">
                    {courseSummary().mappedHoles}/18
                  </div>
                </div>
              </div>

              <div class="p-4 grid grid-cols-6 gap-2">
                <For each={courseCreatorState.course!.holeDefinitions}>
                  {(hole) => {
                    const status = () => getHoleCompletion(hole);
                    return (
                      <button
                        onClick={() => {
                          courseCreatorActions.setSelectedHoleNum(
                            hole.holeNumber ?? hole.handicap ?? 1,
                          );
                          courseCreatorActions.setMapMode('view');
                          if (isOverview()) setIsOverview(false);
                        }}
                        class={`relative aspect-square rounded-lg font-bold text-sm flex items-center justify-center transition-all ${
                          courseCreatorState.selectedHoleNum === hole.holeNumber
                            ? 'bg-emerald-500 text-white ring-2 ring-emerald-300 ring-offset-2 ring-offset-slate-900'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white'
                        }`}
                      >
                        {hole.holeNumber}
                        <span
                          class={`absolute bottom-1 right-1 w-1.5 h-1.5 rounded-full ${
                            status() === 'complete'
                              ? 'bg-emerald-300'
                              : status() === 'partial'
                                ? 'bg-amber-400'
                                : 'bg-slate-600'
                          }`}
                        />
                      </button>
                    );
                  }}
                </For>
              </div>

              {/* Course Summary & Batch Automation */}
              <div class="mt-auto p-4 border-t border-slate-800 space-y-3">
                <div class="bg-slate-800/60 border border-white/5 rounded-xl p-3 space-y-2">
                  <div class="flex items-center justify-between text-xs">
                    <span class="text-slate-400 font-bold uppercase text-[10px] tracking-wider">
                      Course Summary
                    </span>
                    <span class="font-mono font-bold text-white">
                      Par {courseSummary().totalPar}
                    </span>
                  </div>
                  <div class="grid grid-cols-2 gap-1.5 text-[11px]">
                    <div class="flex justify-between bg-slate-900/60 rounded px-2 py-1">
                      <span class="text-slate-400">Greens</span>
                      <span class="font-mono font-bold text-emerald-400">
                        {courseSummary().greens}
                      </span>
                    </div>
                    <div class="flex justify-between bg-slate-900/60 rounded px-2 py-1">
                      <span class="text-slate-400">Fairways</span>
                      <span class="font-mono font-bold text-lime-400">
                        {courseSummary().fairways}
                      </span>
                    </div>
                    <div class="flex justify-between bg-slate-900/60 rounded px-2 py-1">
                      <span class="text-slate-400">Bunkers</span>
                      <span class="font-mono font-bold text-amber-400">
                        {courseSummary().bunkers}
                      </span>
                    </div>
                    <div class="flex justify-between bg-slate-900/60 rounded px-2 py-1">
                      <span class="text-slate-400">Water</span>
                      <span class="font-mono font-bold text-blue-400">
                        {courseSummary().water}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  onClick={handleFetchAllElevations}
                  disabled={fetchingElev()}
                  class="w-full py-2 px-3 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-sky-300 border border-sky-500/20 transition-all disabled:opacity-50"
                >
                  {fetchingElev()
                    ? '⏳ Sampling DEM Elevation…'
                    : '⛰️ Auto-Fetch All Hole Elevations'}
                </button>
              </div>
            </div>

            {/* ── Center Map Area ── */}
            <Show when={isOverview()}>
              <div class="flex-1 relative bg-black">
                <CourseOverviewMap
                  courseLat={courseCreatorState.course!.lat}
                  courseLng={courseCreatorState.course!.lng}
                  holes={courseCreatorState.course!.holeDefinitions as any}
                  selectedHoleNum={courseCreatorState.selectedHoleNum}
                  onSelectHole={(n) => {
                    courseCreatorActions.setSelectedHoleNum(n);
                    setIsOverview(false);
                  }}
                />
              </div>
            </Show>

            <Show when={!isPreview() && !isOverview()}>
              <div class="flex-1 relative bg-black">
                <MapEditor
                  zoom={16}
                  ref={(ref) => {
                    setMapEditorRef(ref);
                  }}
                  center={
                    currentHole()?.lat && currentHole()?.lng
                      ? [currentHole()!.lng!, currentHole()!.lat!]
                      : [
                          courseCreatorState.course!.lng,
                          courseCreatorState.course!.lat,
                        ]
                  }
                  mode={() => courseCreatorState.mapMode}
                  drawMode={() => courseCreatorState.drawTool}
                  magicWandTarget={wandTarget}
                  onMagicWandTargetChange={setWandTarget}
                  activeTeeDrawIndex={activeTeeDrawIndex}
                  trajectory={currentTrajectory}
                  markers={mapMarkers}
                  features={mapEditorFeatures}
                  courseId={courseCreatorState.course!.id}
                  holeNumber={courseCreatorState.selectedHoleNum}
                  getCurrentHoleMetadata={getCurrentHoleMetadata}
                  onHoleStateRestore={handleHoleStateRestore}
                  onLocationPick={handleLocationPick}
                  onFeatureCreate={handleFeatureCreate}
                  onFeatureUpdate={handleFeatureUpdate}
                  onFeatureDelete={handleFeatureDelete}
                  onEditModeExit={() => {}}
                  onEditModeEnter={() => {}}
                  onEscape={handleEscape}
                />
              </div>
            </Show>

            <Show when={isPreview()}>
              <div class="flex-1 relative bg-black">
                <PreviewMap
                  holeDef={currentHole() as any}
                  selectedTeeIndex={selectedTeeIndex()}
                  arcSizeYards={arcSize()}
                  is3D={is3DPreview()}
                  onScrubberMove={(from, to) => {
                    setDistFromTee(from);
                    setDistToFlag(to);
                  }}
                  onFairwayWidth={setFairwayWidth}
                  shotAnchors={shotAnchors()}
                  placingShot={placingShot()}
                  onShotPlaced={(coord) => {
                    setShotAnchors((prev) => [...prev, coord]);
                    setPlacingShot(false);
                  }}
                />
              </div>
            </Show>

            {/* ── Preview panel ── */}
            <Show when={isPreview()}>
              <PreviewPanel
                holeDef={currentHole() as any}
                courseName={courseCreatorState.course!.name}
                holeNum={courseCreatorState.selectedHoleNum}
                totalHoles={courseCreatorState.course!.holeDefinitions.length}
                onPrevHole={() =>
                  courseCreatorActions.setSelectedHoleNum(
                    Math.max(1, courseCreatorState.selectedHoleNum - 1),
                  )
                }
                onNextHole={() =>
                  courseCreatorActions.setSelectedHoleNum(
                    Math.min(
                      courseCreatorState.course!.holeDefinitions.length,
                      courseCreatorState.selectedHoleNum + 1,
                    ),
                  )
                }
                onHoleSelect={(n) => courseCreatorActions.setSelectedHoleNum(n)}
                selectedTeeIndex={selectedTeeIndex()}
                onTeeChange={setSelectedTeeIndex}
                distFromTee={distFromTee()}
                distToFlag={distToFlag()}
                fairwayWidth={fairwayWidth()}
                is3D={is3DPreview()}
                onToggle3D={() => setIs3DPreview((v) => !v)}
                arcSize={arcSize()}
                onArcSizeChange={setArcSize}
                shotViewerActive={shotViewerActive()}
                onToggleShotViewer={() => {
                  setShotViewerActive((v) => !v);
                  setShotAnchors([]);
                  setPlacingShot(false);
                }}
                shotAnchors={shotAnchors()}
                placingShot={placingShot()}
                onPlanNextShot={() => setPlacingShot(true)}
                onCancelPlacing={() => setPlacingShot(false)}
                onClearShots={() => {
                  setShotAnchors([]);
                  setPlacingShot(false);
                }}
              />
            </Show>

            {/* ── Editing Right Sidebar ── */}
            <Show when={!isPreview()}>
              <div class="w-88 max-w-[360px] min-w-[330px] bg-slate-900 border-l border-slate-800 flex flex-col z-10 shadow-xl">
                <div class="flex-1 p-5 space-y-5 overflow-y-auto">
                  {/* ── Quick Auto-Trace Hero Card ── */}
                  <div class="bg-gradient-to-br from-amber-500/15 to-emerald-500/10 border border-amber-500/30 rounded-xl p-3 space-y-2">
                    <div class="flex items-center justify-between">
                      <span class="text-xs font-black text-white flex items-center gap-1.5">
                        <span>🪄</span>
                        <span>Magic Wand Auto-Trace</span>
                      </span>
                      <span class="text-[10px] font-bold text-amber-300 uppercase">
                        1-Click
                      </span>
                    </div>
                    <p class="text-[10px] text-slate-400 leading-snug">
                      Click inside any bunker, pond, or green on the satellite map to trace it automatically.
                    </p>
                    <div class="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'bunker' as const, label: '🏖 Bunker' },
                          { id: 'water' as const, label: '🟡 Water' },
                          { id: 'green' as const, label: '⛳ Green' },
                        ] as const
                      ).map((t) => {
                        const active = () =>
                          courseCreatorState.mapMode === 'magic_wand' &&
                          wandTarget() === t.id;
                        return (
                          <button
                            onClick={() => activateMagicWand(t.id)}
                            class={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition-all ${
                              active()
                                ? 'bg-amber-500 text-slate-950 border-amber-300 shadow-lg'
                                : 'bg-slate-900/80 text-slate-200 border-white/10 hover:border-amber-400/50'
                            }`}
                          >
                            {t.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* ── Par / Handicap + Elevation ── */}
                  <div class="space-y-3">
                    <div class="grid grid-cols-2 gap-3">
                      <div>
                        <label class="label text-xs">Par</label>
                        <input
                          type="number"
                          class="input-field w-full"
                          min={3}
                          max={6}
                          value={currentHole()?.par}
                          onInput={async (e) => {
                            const val = parseInt(e.currentTarget.value, 10);
                            if (Number.isFinite(val)) {
                              await updateHoleWithUndoSave(
                                courseCreatorState.selectedHoleNum,
                                { par: val },
                              );
                            }
                          }}
                        />
                      </div>
                      <div>
                        <label class="label text-xs">Handicap</label>
                        <input
                          type="number"
                          class="input-field w-full"
                          min={1}
                          max={18}
                          value={currentHole()?.handicap}
                          onInput={async (e) => {
                            const val = parseInt(e.currentTarget.value, 10);
                            if (Number.isFinite(val)) {
                              await updateHoleWithUndoSave(
                                courseCreatorState.selectedHoleNum,
                                { handicap: val },
                              );
                            }
                          }}
                        />
                      </div>
                    </div>

                    {/* Elevation strip */}
                    <div class="flex items-center justify-between bg-slate-800/60 border border-white/5 rounded-lg px-3 py-2">
                      <div class="text-xs">
                        <span class="text-slate-400 font-semibold">Elevation: </span>
                        <Show
                          when={currentHole()?.elevation?.deltaFeet !== undefined}
                          fallback={<span class="text-slate-500">Not fetched</span>}
                        >
                          {(() => {
                            const el = currentHole()!.elevation!;
                            const up = (el.deltaFeet ?? 0) >= 0;
                            return (
                              <span class="font-mono font-bold text-white">
                                <span class={up ? 'text-amber-400' : 'text-sky-400'}>
                                  {up ? '▲' : '▼'} {Math.abs(el.deltaFeet ?? 0)} ft
                                </span>{' '}
                                <span class="text-[10px] text-slate-400">
                                  ({(el.playsLikeDeltaYds ?? 0) >= 0 ? '+' : ''}
                                  {el.playsLikeDeltaYds ?? 0} yds)
                                </span>
                              </span>
                            );
                          })()}
                        </Show>
                      </div>
                      <button
                        onClick={handleFetchCurrentElevation}
                        disabled={fetchingElev()}
                        class="text-[11px] font-bold text-sky-400 hover:text-sky-300 disabled:opacity-40"
                      >
                        {fetchingElev() ? '…' : '⛰️ Fetch'}
                      </button>
                    </div>
                  </div>

                  {/* ── Green Positions + Auto-Pin ── */}
                  <div class="space-y-2.5 pt-3 border-t border-slate-800">
                    <div class="flex items-center justify-between">
                      <h3 class="font-bold text-slate-400 text-xs uppercase tracking-wider">
                        Green Positions
                      </h3>
                      <Show when={(currentHole()?.features?.greens?.length ?? 0) > 0}>
                        <button
                          onClick={handleAutoComputePins}
                          class="text-[11px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25 font-bold"
                          title="Auto-calculate Front, Middle, and Back pins from green polygon + approach angle"
                        >
                          ✨ Auto-Pin
                        </button>
                      </Show>
                    </div>

                    <div class="grid grid-cols-3 gap-2">
                      {(
                        [
                          {
                            pos: 'front' as const,
                            label: 'Front',
                            has: () => Boolean(currentHole()?.front_lat),
                            dot: 'bg-red-500',
                            border: 'border-red-500/50 text-red-400',
                            ring: 'ring-red-500',
                          },
                          {
                            pos: 'middle' as const,
                            label: 'Middle',
                            has: () => Boolean(currentHole()?.lat),
                            dot: 'bg-white',
                            border: 'border-white/50 text-white',
                            ring: 'ring-white',
                          },
                          {
                            pos: 'back' as const,
                            label: 'Back',
                            has: () => Boolean(currentHole()?.back_lat),
                            dot: 'bg-blue-500',
                            border: 'border-blue-500/50 text-blue-400',
                            ring: 'ring-blue-500',
                          },
                        ] as const
                      ).map((p) => (
                        <button
                          onClick={() => {
                            courseCreatorActions.setPickContext({
                              type: 'pin',
                              position: p.pos,
                            });
                            courseCreatorActions.setMapMode('pick_location');
                          }}
                          class={`p-2 rounded-lg border text-center transition-all ${
                            p.has()
                              ? `bg-slate-800 ${p.border}`
                              : 'bg-slate-800 border-slate-700 text-slate-500 hover:border-slate-600'
                          } ${
                            pickCtx()?.type === 'pin' &&
                            (pickCtx() as any).position === p.pos
                              ? `ring-2 ${p.ring}`
                              : ''
                          }`}
                        >
                          <div class="text-[10px] uppercase font-bold mb-1">
                            {p.label}
                          </div>
                          <div
                            class={`w-3 h-3 rounded-full ${p.dot} mx-auto mb-1 ${p.has() ? '' : 'opacity-20'}`}
                          />
                          <span class="text-[10px]">
                            {p.has() ? 'Set' : 'Empty'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* ── Tee Boxes & Trajectories ── */}
                  <div class="space-y-2.5 pt-3 border-t border-slate-800">
                    <div class="flex items-center justify-between">
                      <h3 class="font-bold text-slate-400 text-xs uppercase tracking-wider">
                        Tee Boxes & Trajectories
                      </h3>
                      <button
                        onClick={() => setShowTeeTypePicker((v) => !v)}
                        class={`text-xs px-2 py-1 rounded font-bold transition-colors ${
                          showTeeTypePicker()
                            ? 'bg-emerald-500/30 text-emerald-400'
                            : 'bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/20'
                        }`}
                      >
                        + Add
                      </button>
                    </div>

                    <Show when={showTeeTypePicker()}>
                      <div class="bg-slate-950 border border-slate-700 rounded-lg overflow-hidden">
                        <Show when={existingTeeTypes().length > 0}>
                          <div class="px-2 pt-2 pb-1">
                            <p class="text-[10px] font-bold uppercase tracking-wider text-slate-500 px-1 mb-1">
                              Reuse from this course
                            </p>
                            <For each={existingTeeTypes()}>
                              {(type) => (
                                <button
                                  onClick={async () => {
                                    await updateHoleWithUndoSave(
                                      courseCreatorState.selectedHoleNum,
                                      {
                                        tee_boxes: [
                                          ...(currentHole()?.tee_boxes || []),
                                          {
                                            name: type.name,
                                            color: type.color,
                                            yardage: 0,
                                            lat: 0,
                                            lng: 0,
                                          },
                                        ],
                                      },
                                    );
                                    setShowTeeTypePicker(false);
                                    setIsAddingTee(true);
                                  }}
                                  class="w-full flex items-center gap-2.5 px-2 py-1.5 rounded hover:bg-slate-800 transition-colors text-left"
                                >
                                  <span
                                    class="w-3 h-3 rounded-full flex-shrink-0 border border-white/20"
                                    style={{ background: type.color }}
                                  />
                                  <span class="text-sm font-medium text-slate-200">
                                    {type.name}
                                  </span>
                                </button>
                              )}
                            </For>
                          </div>
                          <div class="border-t border-slate-700/60 mx-2" />
                        </Show>

                        <div class="p-2">
                          <button
                            onClick={async () => {
                              await updateHoleWithUndoSave(
                                courseCreatorState.selectedHoleNum,
                                {
                                  tee_boxes: [
                                    ...(currentHole()?.tee_boxes || []),
                                    {
                                      name: '',
                                      color: '#ffffff',
                                      yardage: 0,
                                      lat: 0,
                                      lng: 0,
                                    },
                                  ],
                                },
                              );
                              setShowTeeTypePicker(false);
                              setIsAddingTee(true);
                            }}
                            class="w-full flex items-center gap-2.5 px-2 py-1.5 rounded hover:bg-slate-800 transition-colors text-left"
                          >
                            <span class="w-3 h-3 rounded-full flex-shrink-0 border border-dashed border-slate-500" />
                            <span class="text-sm font-medium text-slate-400">
                              New tee box
                            </span>
                          </button>
                        </div>
                      </div>
                    </Show>

                    <div class="space-y-2">
                      <For each={currentHole()?.tee_boxes || []}>
                        {(teeBox, i) => (
                          <div class="bg-slate-800 p-2.5 rounded-lg border border-slate-700 space-y-2">
                            <div class="flex gap-2">
                              <input
                                type="color"
                                class="w-7 h-7 rounded cursor-pointer bg-transparent"
                                value={teeBox.color}
                                onChange={async (e) => {
                                  const boxes = [...(currentHole()?.tee_boxes || [])];
                                  boxes[i()] = {
                                    ...(boxes[i()] || {}),
                                    color: e.currentTarget.value,
                                  };
                                  await updateHoleWithUndoSave(
                                    courseCreatorState.selectedHoleNum,
                                    { tee_boxes: boxes },
                                  );
                                }}
                              />
                              <input
                                class="input-field flex-1 text-xs py-1"
                                placeholder="Name (e.g. Blue)"
                                value={teeBox.name}
                                onChange={async (e) => {
                                  const boxes = [...(currentHole()?.tee_boxes || [])];
                                  boxes[i()] = {
                                    ...(boxes[i()] || {}),
                                    name: e.currentTarget.value,
                                  };
                                  await updateHoleWithUndoSave(
                                    courseCreatorState.selectedHoleNum,
                                    { tee_boxes: boxes },
                                  );
                                }}
                              />
                              <button
                                onClick={async () => {
                                  const boxes = [...(currentHole()?.tee_boxes || [])];
                                  const removed = boxes[i()];
                                  boxes.splice(i(), 1);
                                  await updateHoleWithUndoSave(
                                    courseCreatorState.selectedHoleNum,
                                    { tee_boxes: boxes },
                                  );
                                  if (!removed?.lat && !removed?.lng) {
                                    setIsAddingTee(false);
                                  }
                                }}
                                class="text-slate-500 hover:text-red-400 px-1"
                              >
                                ✕
                              </button>
                            </div>

                            <div class="flex items-center gap-2">
                              <div class="flex items-center gap-1">
                                <input
                                  class="input-field w-16 text-xs py-1"
                                  placeholder="Yds"
                                  value={teeBox.yardage}
                                  onChange={async (e) => {
                                    const raw = e.currentTarget.value.trim();
                                    if (!/^\d+$/.test(raw)) return;
                                    const boxes = [...(currentHole()?.tee_boxes || [])];
                                    boxes[i()] = {
                                      ...(boxes[i()] || {}),
                                      yardage: parseInt(raw, 10),
                                    };
                                    await courseCreatorActions.updateHole(
                                      courseCreatorState.selectedHoleNum,
                                      { tee_boxes: boxes },
                                    );
                                  }}
                                />
                                {(() => {
                                  const hole = currentHole();
                                  const teeTraj = hole?.features
                                    ? getTrajectoryForTee(hole.features, i())
                                    : null;
                                  if (
                                    teeTraj &&
                                    teeBox.lat &&
                                    teeBox.lng &&
                                    hole?.lat &&
                                    hole?.lng
                                  ) {
                                    return (
                                      <span class="text-[10px] text-blue-400 font-mono">
                                        (
                                        {calculateTeeToGreenDistance(
                                          [teeBox.lng, teeBox.lat],
                                          [hole.lng, hole.lat],
                                          teeTraj.geometry as GeoJSON.LineString,
                                        )}
                                        y)
                                      </span>
                                    );
                                  }
                                  return null;
                                })()}
                              </div>

                              <button
                                onClick={() => {
                                  courseCreatorActions.setPickContext({
                                    type: 'tee_box',
                                    index: i(),
                                  });
                                  courseCreatorActions.setMapMode('pick_location');
                                }}
                                class={`flex-1 text-[11px] font-bold py-1.5 rounded transition-colors ${
                                  pickCtx()?.type === 'tee_box' &&
                                  (pickCtx() as any).index === i()
                                    ? 'bg-blue-500 text-white animate-pulse'
                                    : teeBox.lat
                                      ? 'bg-slate-700 text-emerald-400'
                                      : 'bg-slate-700 text-slate-400 hover:bg-slate-600'
                                }`}
                              >
                                {pickCtx()?.type === 'tee_box' &&
                                (pickCtx() as any).index === i()
                                  ? 'Click Map…'
                                  : teeBox.lat && teeBox.lng
                                    ? 'Reposition'
                                    : 'Place on Map'}
                              </button>
                            </div>

                            {/* Per-tee trajectory */}
                            {(() => {
                              const tIdx = i();
                              const hole = currentHole();
                              const teeTraj = hole?.features
                                ? getTrajectoryForTee(hole.features, tIdx)
                                : null;

                              if (teeTraj) {
                                return (
                                  <div class="flex gap-1">
                                    <button
                                      onClick={() => {
                                        setActiveTeeDrawIndex(tIdx);
                                        courseCreatorActions.setMapMode('edit');
                                        mapEditorRef()?.editFeature(teeTraj.id);
                                      }}
                                      class="flex-1 text-[11px] font-bold py-1 rounded bg-blue-600/20 text-blue-400 hover:bg-blue-600/30"
                                    >
                                      ✎ Edit Trajectory
                                    </button>
                                    <button
                                      onClick={() =>
                                        showConfirm("Delete this tee's trajectory?", {
                                          title: 'Delete Trajectory',
                                          confirmLabel: 'Delete',
                                          destructive: true,
                                          onConfirm: async () => {
                                            await mapEditorRef()?.saveCurrentState();
                                            deleteHoleFeature(
                                              courseCreatorState.selectedHoleNum,
                                              teeTraj.id,
                                            );
                                            if (activeTeeDrawIndex() === tIdx) {
                                              courseCreatorActions.setMapMode('view');
                                            }
                                          },
                                        })
                                      }
                                      class="px-2 py-1 text-[11px] rounded bg-red-500/10 text-red-400 hover:bg-red-500/20"
                                    >
                                      🗑
                                    </button>
                                  </div>
                                );
                              }

                              return (
                                <button
                                  onClick={async () => {
                                    const hole = currentHole();
                                    const tb = hole?.tee_boxes?.[tIdx];
                                    if (!tb?.lat || !tb?.lng) {
                                      showAlert(
                                        'Place this tee box on the map first before drawing its trajectory.',
                                        { title: 'Tee not placed', variant: 'warning' },
                                      );
                                      return;
                                    }
                                    if (!hole?.lat || !hole?.lng) {
                                      showAlert(
                                        'Set the middle pin position on the green first.',
                                        { title: 'Pin not placed', variant: 'warning' },
                                      );
                                      return;
                                    }

                                    await mapEditorRef()?.saveCurrentState();

                                    const lineGeom: GeoJSON.LineString = {
                                      type: 'LineString',
                                      coordinates: [
                                        [tb.lng, tb.lat],
                                        [hole.lng!, hole.lat!],
                                      ],
                                    };
                                    const dist = calculateTrajectoryDistance(lineGeom);

                                    const feature = createHoleFeature(
                                      courseCreatorState.selectedHoleNum,
                                      'trajectory',
                                      lineGeom,
                                      {
                                        teeBoxIndex: tIdx,
                                        distance: formatYardage(dist),
                                      },
                                    );
                                    if (!feature) return;

                                    // Auto-populate tee yardage if empty
                                    if (!tb.yardage) {
                                      const boxes = [...(hole.tee_boxes ?? [])];
                                      boxes[tIdx] = { ...tb, yardage: dist };
                                      await courseCreatorActions.updateHole(
                                        courseCreatorState.selectedHoleNum,
                                        { tee_boxes: boxes },
                                      );
                                    }

                                    setActiveTeeDrawIndex(tIdx);
                                    courseCreatorActions.setMapMode('edit');
                                    setTimeout(() => {
                                      mapEditorRef()?.editFeature(feature.id);
                                    }, 0);
                                  }}
                                  class="w-full text-[11px] font-bold py-1.5 rounded bg-slate-700 text-slate-300 hover:bg-blue-700/50 hover:text-blue-200"
                                >
                                  + Auto-Create Trajectory
                                </button>
                              );
                            })()}
                          </div>
                        )}
                      </For>
                    </div>
                  </div>

                  {/* ── Course Surfaces: Green & Fairway ── */}
                  <div class="space-y-2.5 pt-3 border-t border-slate-800">
                    <h3 class="font-bold text-slate-400 text-xs uppercase tracking-wider">
                      Surfaces (Green & Fairway)
                    </h3>

                    {/* Green row */}
                    <div class="bg-slate-800/70 rounded-xl p-2.5 border border-white/5 space-y-2">
                      <div class="flex items-center justify-between">
                        <span class="text-xs font-bold text-emerald-400">
                          ⛳ Putting Green
                        </span>
                        <span class="text-[10px] font-mono text-slate-400">
                          {currentHole()?.features?.greens?.length ?? 0} mapped
                        </span>
                      </div>
                      <div class="grid grid-cols-3 gap-1.5">
                        <button
                          onClick={() => {
                            const existingGreen = currentHole()?.features?.greens?.[0];
                            if (existingGreen) {
                              courseCreatorActions.setMapMode('edit');
                              mapEditorRef()?.editFeature(existingGreen.id);
                            } else {
                              activateDrawTool('polygon');
                            }
                          }}
                          class={`py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                            courseCreatorState.mapMode === 'draw' &&
                            courseCreatorState.drawTool === 'polygon'
                              ? 'bg-emerald-500 text-white'
                              : 'bg-slate-700 hover:bg-slate-600 text-slate-200'
                          }`}
                        >
                          {currentHole()?.features?.greens?.length ? '✎ Edit' : '⬠ Poly'}
                        </button>
                        <button
                          onClick={() => activateDrawTool('freehand_green')}
                          class={`py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                            courseCreatorState.mapMode === 'draw' &&
                            courseCreatorState.drawTool === 'freehand_green'
                              ? 'bg-sky-500 text-white'
                              : 'bg-slate-700 hover:bg-slate-600 text-slate-200'
                          }`}
                        >
                          ✏️ Freehand
                        </button>
                        <button
                          onClick={() => activateMagicWand('green')}
                          class={`py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                            courseCreatorState.mapMode === 'magic_wand' &&
                            wandTarget() === 'green'
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-slate-700 hover:bg-slate-600 text-amber-300'
                          }`}
                        >
                          🪄 Wand
                        </button>
                      </div>
                    </div>

                    {/* Fairway row */}
                    <div class="bg-slate-800/70 rounded-xl p-2.5 border border-white/5 space-y-2">
                      <div class="flex items-center justify-between">
                        <span class="text-xs font-bold text-lime-400">
                          🌿 Fairway
                        </span>
                        <span class="text-[10px] font-mono text-slate-400">
                          {currentHole()?.features?.fairways?.length ?? 0} mapped
                        </span>
                      </div>
                      <div class="grid grid-cols-3 gap-1.5">
                        <button
                          onClick={() => activateDrawTool('fairway')}
                          class={`py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                            courseCreatorState.mapMode === 'draw' &&
                            courseCreatorState.drawTool === 'fairway'
                              ? 'bg-lime-500 text-slate-950'
                              : 'bg-slate-700 hover:bg-slate-600 text-slate-200'
                          }`}
                        >
                          ⬠ Poly
                        </button>
                        <button
                          onClick={() => activateDrawTool('freehand_fairway')}
                          class={`py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                            courseCreatorState.mapMode === 'draw' &&
                            courseCreatorState.drawTool === 'freehand_fairway'
                              ? 'bg-sky-500 text-white'
                              : 'bg-slate-700 hover:bg-slate-600 text-slate-200'
                          }`}
                        >
                          ✏️ Freehand
                        </button>
                        <button
                          onClick={() => activateMagicWand('fairway')}
                          class={`py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                            courseCreatorState.mapMode === 'magic_wand' &&
                            wandTarget() === 'fairway'
                              ? 'bg-amber-500 text-slate-950'
                              : 'bg-slate-700 hover:bg-slate-600 text-amber-300'
                          }`}
                        >
                          🪄 Wand
                        </button>
                      </div>

                      <Show when={(currentHole()?.features?.fairways?.length ?? 0) > 0}>
                        <div class="space-y-1 pt-1">
                          <For each={currentHole()?.features?.fairways ?? []}>
                            {(fw, idx) => (
                              <div class="flex items-center gap-2 bg-slate-900/60 rounded-lg px-2.5 py-1.5 text-[11px]">
                                <span class="text-lime-400 font-bold flex-1">
                                  Fairway #{idx() + 1}
                                </span>
                                <button
                                  onClick={() => {
                                    courseCreatorActions.setMapMode('edit');
                                    mapEditorRef()?.editFeature(fw.id);
                                  }}
                                  class="text-slate-400 hover:text-white px-1"
                                  title="Edit fairway"
                                >
                                  ✎
                                </button>
                                <button
                                  onClick={() =>
                                    deleteHoleFeature(
                                      courseCreatorState.selectedHoleNum,
                                      fw.id,
                                    )
                                  }
                                  class="text-slate-500 hover:text-red-400 px-1"
                                  title="Delete fairway"
                                >
                                  ✕
                                </button>
                              </div>
                            )}
                          </For>
                        </div>
                      </Show>
                    </div>
                  </div>

                  {/* ── Hazards & Penalty Markings ── */}
                  <div class="space-y-2.5 pt-3 border-t border-slate-800">
                    <h3 class="font-bold text-slate-400 text-xs uppercase tracking-wider">
                      Hazards & Boundary Lines
                    </h3>

                    {/* Bunker tracing tools */}
                    <div class="bg-slate-800/70 rounded-xl p-2.5 border border-white/5 space-y-2">
                      <span class="text-xs font-bold text-amber-400 block">
                        🏖 Bunkers
                      </span>
                      <div class="grid grid-cols-3 gap-1.5">
                        <button
                          onClick={() => activateMagicWand('bunker')}
                          class={`py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                            courseCreatorState.mapMode === 'magic_wand' &&
                            wandTarget() === 'bunker'
                              ? 'bg-amber-500 text-slate-950 shadow'
                              : 'bg-slate-700 hover:bg-slate-600 text-amber-300'
                          }`}
                        >
                          🪄 Wand
                        </button>
                        <button
                          onClick={() => activateDrawTool('hazard_bunker_freehand')}
                          class={`py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                            courseCreatorState.mapMode === 'draw' &&
                            courseCreatorState.drawTool === 'hazard_bunker_freehand'
                              ? 'bg-sky-500 text-white'
                              : 'bg-slate-700 hover:bg-slate-600 text-slate-200'
                          }`}
                        >
                          ✏️ Freehand
                        </button>
                        <button
                          onClick={() => activateDrawTool('hazard_bunker')}
                          class={`py-1.5 rounded-lg text-[11px] font-bold transition-all ${
                            courseCreatorState.mapMode === 'draw' &&
                            courseCreatorState.drawTool === 'hazard_bunker'
                              ? 'bg-amber-600 text-white'
                              : 'bg-slate-700 hover:bg-slate-600 text-slate-200'
                          }`}
                        >
                          ⬠ Poly
                        </button>
                      </div>
                    </div>

                    {/* Penalty Lines & Areas (USGA Red / Yellow / OOB / Trees) */}
                    <div class="grid grid-cols-2 gap-1.5">
                      {(
                        [
                          {
                            tool: 'hazard_lateral' as const,
                            label: '🔴 Red Line',
                            activeClass: 'bg-red-600 text-white',
                          },
                          {
                            tool: 'hazard_lateral_poly' as const,
                            label: '🔴 Red Area',
                            activeClass: 'bg-red-600 text-white',
                          },
                          {
                            tool: 'hazard_water' as const,
                            label: '🟡 Water Area',
                            activeClass: 'bg-yellow-500 text-slate-950',
                          },
                          {
                            tool: 'hazard_water_line' as const,
                            label: '🟡 Creek Line',
                            activeClass: 'bg-yellow-500 text-slate-950',
                          },
                          {
                            tool: 'hazard_oob' as const,
                            label: '⬜ OOB Line',
                            activeClass: 'bg-white text-slate-950',
                          },
                          {
                            tool: 'hazard_oob_freehand' as const,
                            label: '⬜ OOB Sweep',
                            activeClass: 'bg-sky-500 text-white',
                          },
                          {
                            tool: 'hazard_trees' as const,
                            label: '🌲 Tree Line',
                            activeClass: 'bg-emerald-700 text-white',
                          },
                        ] as const
                      ).map(({ tool, label, activeClass }) => {
                        const isActive = () =>
                          courseCreatorState.mapMode === 'draw' &&
                          courseCreatorState.drawTool === tool;
                        return (
                          <button
                            onClick={() => activateDrawTool(tool)}
                            class={`py-2 px-2.5 rounded-lg text-[11px] font-bold transition-all text-left truncate ${
                              isActive()
                                ? activeClass
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-white/5'
                            }`}
                          >
                            {isActive() ? `${label}…` : label}
                          </button>
                        );
                      })}
                    </div>

                    {/* Saved hazards list */}
                    <Show when={(currentHole()?.features?.hazards?.length ?? 0) > 0}>
                      <div class="space-y-1.5 pt-1">
                        <For each={currentHole()?.features?.hazards ?? []}>
                          {(hazard) => {
                            const htype = (hazard.properties?.hazardType ??
                              'water') as HazardType;
                            const cfg = HAZARD_CONFIG[htype] ?? HAZARD_CONFIG.water;
                            const isLine = hazard.geometry.type === 'LineString';
                            const isBunker = htype === 'bunker';
                            const bunkerSub = (hazard.properties?.bunkerType ??
                              'fairway') as BunkerSubType;

                            return (
                              <div class="bg-slate-800/70 rounded-lg px-2.5 py-2 border border-white/5 space-y-1.5">
                                <div class="flex items-center gap-1.5">
                                  <span class="text-xs leading-none">{cfg.icon}</span>
                                  <span
                                    class={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${cfg.badge}`}
                                  >
                                    {cfg.label}
                                  </span>
                                  <Show when={isBunker}>
                                    <button
                                      onClick={() =>
                                        handleFeatureUpdate(hazard.id, {
                                          properties: {
                                            ...hazard.properties,
                                            bunkerType:
                                              bunkerSub === 'greenside'
                                                ? 'fairway'
                                                : 'greenside',
                                          },
                                        })
                                      }
                                      class="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-700 text-amber-200 hover:bg-slate-600 capitalize"
                                      title="Toggle Greenside vs Fairway bunker"
                                    >
                                      {bunkerSub}
                                    </button>
                                  </Show>
                                  <Show
                                    when={
                                      isLine &&
                                      (htype === 'water' || htype === 'lateral_water')
                                    }
                                  >
                                    <button
                                      onClick={() => handleConvertLineToPolygon(hazard.id)}
                                      class="text-[9px] font-bold px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 hover:bg-blue-500/30"
                                      title="Buffer this line into a corridor polygon"
                                    >
                                      → Poly
                                    </button>
                                  </Show>
                                  <div class="ml-auto flex items-center gap-1">
                                    <button
                                      onClick={() => {
                                        courseCreatorActions.setMapMode('edit');
                                        mapEditorRef()?.editFeature(hazard.id);
                                      }}
                                      class="w-5 h-5 flex items-center justify-center rounded text-slate-400 hover:text-white hover:bg-slate-700 text-[11px]"
                                      title="Edit vertices"
                                    >
                                      ✎
                                    </button>
                                    <button
                                      onClick={() =>
                                        showConfirm(`Delete this ${cfg.label}?`, {
                                          title: 'Delete Hazard',
                                          confirmLabel: 'Delete',
                                          destructive: true,
                                          onConfirm: async () => {
                                            await mapEditorRef()?.saveCurrentState();
                                            deleteHoleFeature(
                                              courseCreatorState.selectedHoleNum,
                                              hazard.id,
                                            );
                                          },
                                        })
                                      }
                                      class="w-5 h-5 flex items-center justify-center rounded text-slate-500 hover:text-red-400 hover:bg-red-500/10 text-xs"
                                      title="Delete hazard"
                                    >
                                      ✕
                                    </button>
                                  </div>
                                </div>

                                <input
                                  type="text"
                                  placeholder="Optional label (e.g. Creek, Left Trap)"
                                  value={hazard.properties?.name ?? ''}
                                  onChange={(e) =>
                                    handleFeatureUpdate(hazard.id, {
                                      properties: {
                                        ...hazard.properties,
                                        name: e.currentTarget.value.trim() || undefined,
                                      },
                                    })
                                  }
                                  class="w-full bg-slate-900/80 border border-white/5 rounded px-2 py-1 text-[11px] text-slate-200 placeholder-slate-600 focus:outline-none focus:border-slate-500"
                                />
                              </div>
                            );
                          }}
                        </For>
                      </div>
                    </Show>
                  </div>

                  {/* ── Strategic Targets & Caddie Notes ── */}
                  <div class="space-y-2.5 pt-3 border-t border-slate-800">
                    <h3 class="font-bold text-slate-400 text-xs uppercase tracking-wider">
                      Targets, Slopes & Notes
                    </h3>

                    <div class="grid grid-cols-3 gap-1.5">
                      <button
                        onClick={() => activateDrawTool('layup')}
                        class={`py-2 rounded-lg text-[11px] font-bold transition-all ${
                          courseCreatorState.mapMode === 'draw' &&
                          courseCreatorState.drawTool === 'layup'
                            ? 'bg-cyan-500 text-slate-950'
                            : 'bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-white/5'
                        }`}
                      >
                        🎯 Layup
                      </button>
                      <button
                        onClick={() => activateDrawTool('drop_zone')}
                        class={`py-2 rounded-lg text-[11px] font-bold transition-all ${
                          courseCreatorState.mapMode === 'draw' &&
                          courseCreatorState.drawTool === 'drop_zone'
                            ? 'bg-purple-500 text-white'
                            : 'bg-slate-800 hover:bg-slate-700 text-purple-300 border border-white/5'
                        }`}
                      >
                        🟣 Drop Zone
                      </button>
                      <button
                        onClick={() => activateDrawTool('slope')}
                        class={`py-2 rounded-lg text-[11px] font-bold transition-all ${
                          courseCreatorState.mapMode === 'draw' &&
                          courseCreatorState.drawTool === 'slope'
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-800 hover:bg-slate-700 text-amber-300 border border-white/5'
                        }`}
                      >
                        📐 Slope
                      </button>
                    </div>

                    {/* Saved Layups / Drop Zones */}
                    <Show when={(currentHole()?.features?.layups?.length ?? 0) > 0}>
                      <div class="space-y-1">
                        <For each={currentHole()?.features?.layups ?? []}>
                          {(layup) => {
                            const isDz = layup.properties?.kind === 'drop_zone';
                            return (
                              <div class="flex items-center gap-1.5 bg-slate-800/60 rounded-lg px-2 py-1.5 border border-white/5">
                                <span class="text-xs">{isDz ? '🟣' : '🎯'}</span>
                                <input
                                  type="text"
                                  placeholder={isDz ? 'Drop Zone' : 'e.g. 100 yd Layup'}
                                  value={layup.properties?.name ?? ''}
                                  onChange={(e) =>
                                    handleFeatureUpdate(layup.id, {
                                      properties: {
                                        ...layup.properties,
                                        name: e.currentTarget.value.trim() || undefined,
                                      },
                                    })
                                  }
                                  class="flex-1 bg-transparent text-[11px] text-slate-200 placeholder-slate-500 focus:outline-none"
                                />
                                <button
                                  onClick={() =>
                                    deleteHoleFeature(
                                      courseCreatorState.selectedHoleNum,
                                      layup.id,
                                    )
                                  }
                                  class="text-slate-500 hover:text-red-400 text-xs px-1"
                                >
                                  ✕
                                </button>
                              </div>
                            );
                          }}
                        </For>
                      </div>
                    </Show>

                    {/* Hole Caddie Note */}
                    <div>
                      <label class="block text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                        Hole Caddie Note
                      </label>
                      <textarea
                        rows={2}
                        placeholder="Strategy tip (e.g. Aim left center; don't miss long right)"
                        value={currentHole()?.notes ?? ''}
                        onChange={(e) =>
                          courseCreatorActions.updateHole(
                            courseCreatorState.selectedHoleNum,
                            { notes: e.currentTarget.value.trim() || undefined },
                          )
                        }
                        class="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-emerald-500 resize-none"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </Show>
          </div>

          {/* ── OSM Auto-Import Modal ── */}
          <Show when={showOsmModal()}>
            <OsmImportModal
              courseLat={courseCreatorState.course!.lat}
              courseLng={courseCreatorState.course!.lng}
              courseName={courseCreatorState.course!.name}
              selectedHoleNum={courseCreatorState.selectedHoleNum}
              mapCenter={mapEditorRef()?.getMapCenter() ?? null}
              onClose={() => setShowOsmModal(false)}
              onApplyCoursePatches={handleApplyOsmCoursePatches}
              onApplySingleHoleFeatures={handleApplyOsmSingleHole}
            />
          </Show>
        </Match>
      </Switch>
    </div>
  );
}
