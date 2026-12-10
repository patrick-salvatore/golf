/**
 * OpenStreetMap (Overpass API) Golf Course Auto-Importer
 *
 * Queries OSM for all `golf=*` and water features around a course coordinate,
 * converts them to GeoJSON via `osmtogeojson`, and spatially assigns greens,
 * fairways, bunkers, water hazards, lateral penalty areas, tee boxes, and
 * hole centerlines to holes 1–18.
 */

import osmtogeojson from 'osmtogeojson';
import * as turf from '@turf/turf';
import {
  createEmptyFeatures,
  createFeature,
} from './feature_utils';
import {
  classifyBunkerType,
  computeAutoGreenPins,
} from './geometry_utils';
import {
  calculateTrajectoryDistance,
  formatYardage,
} from './trajectory_utils';
import type { UnifiedHoleFeatures } from './types';
import type { TeeBox } from '~/lib/db';

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

export interface OsmCourseDataset {
  courseName?: string;
  holes: GeoJSON.Feature<GeoJSON.LineString>[];
  greens: GeoJSON.Feature<GeoJSON.Polygon>[];
  fairways: GeoJSON.Feature<GeoJSON.Polygon>[];
  bunkers: GeoJSON.Feature<GeoJSON.Polygon>[];
  waterHazards: GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.LineString>[];
  lateralHazards: GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.LineString>[];
  tees: GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.Point>[];
  pins: GeoJSON.Feature<GeoJSON.Point>[];
}

export interface OsmImportOptions {
  includeGreens: boolean;
  includeFairways: boolean;
  includeBunkers: boolean;
  includeWater: boolean;
  includeTrajectories: boolean;
  includeTees: boolean;
  autoComputePins: boolean;
  mode: 'merge' | 'replace';
}

export interface ImportedHolePatch {
  holeNumber: number;
  par?: number;
  handicap?: number;
  lat?: number;
  lng?: number;
  front_lat?: number;
  front_lng?: number;
  back_lat?: number;
  back_lng?: number;
  tee_boxes?: TeeBox[];
  features: UnifiedHoleFeatures;
}

/**
 * Build an Overpass QL query fetching all golf features around (lat, lng).
 */
export function buildOverpassGolfQuery(
  lat: number,
  lng: number,
  radiusMeters: number = 1100,
): string {
  return `[out:json][timeout:25];
(
  way["leisure"="golf_course"](around:${radiusMeters},${lat},${lng});
  relation["leisure"="golf_course"](around:${radiusMeters},${lat},${lng});
  way["golf"](around:${radiusMeters},${lat},${lng});
  node["golf"](around:${radiusMeters},${lat},${lng});
  relation["golf"](around:${radiusMeters},${lat},${lng});
  way["natural"="water"](around:${radiusMeters},${lat},${lng});
  relation["natural"="water"](around:${radiusMeters},${lat},${lng});
);
out body;
>;
out skel qt;`;
}

/**
 * Fetch and classify OSM golf features near (lat, lng), trying Overpass mirrors if busy.
 */
export async function fetchOsmGolfCourse(
  lat: number,
  lng: number,
  radiusMeters: number = 1100,
): Promise<OsmCourseDataset> {
  const query = buildOverpassGolfQuery(lat, lng, radiusMeters);
  let rawOsm: any = null;
  let lastError: unknown = null;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 28000);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        lastError = new Error(`Overpass HTTP ${res.status}`);
        continue;
      }
      rawOsm = await res.json();
      break;
    } catch (err) {
      lastError = err;
    }
  }

  if (!rawOsm) {
    throw new Error(
      `Failed to fetch OpenStreetMap data: ${
        lastError instanceof Error ? lastError.message : 'All Overpass servers busy'
      }`,
    );
  }

  const fc = osmtogeojson(rawOsm) as GeoJSON.FeatureCollection;
  return parseOsmGeoJSON(fc);
}

/**
 * Split a raw osmtogeojson FeatureCollection into typed golf layers.
 */
export function parseOsmGeoJSON(fc: GeoJSON.FeatureCollection): OsmCourseDataset {
  const dataset: OsmCourseDataset = {
    holes: [],
    greens: [],
    fairways: [],
    bunkers: [],
    waterHazards: [],
    lateralHazards: [],
    tees: [],
    pins: [],
  };

  for (const f of fc.features) {
    const props = (f.properties ?? {}) as Record<string, any>;
    const golf = props.golf as string | undefined;

    if (props.leisure === 'golf_course' && props.name && !dataset.courseName) {
      dataset.courseName = props.name;
    }

    // Flatten MultiPolygon into individual Polygon features for clean editing
    const polys = extractPolygons(f);

    if (golf === 'hole' && f.geometry.type === 'LineString') {
      dataset.holes.push(f as GeoJSON.Feature<GeoJSON.LineString>);
    } else if (golf === 'green') {
      dataset.greens.push(...polys);
    } else if (golf === 'fairway') {
      dataset.fairways.push(...polys);
    } else if (golf === 'bunker') {
      dataset.bunkers.push(...polys);
    } else if (golf === 'lateral_water_hazard') {
      if (polys.length) dataset.lateralHazards.push(...polys);
      else if (f.geometry.type === 'LineString')
        dataset.lateralHazards.push(f as GeoJSON.Feature<GeoJSON.LineString>);
    } else if (golf === 'water_hazard' || props.natural === 'water') {
      if (polys.length) dataset.waterHazards.push(...polys);
      else if (f.geometry.type === 'LineString')
        dataset.waterHazards.push(f as GeoJSON.Feature<GeoJSON.LineString>);
    } else if (golf === 'tee') {
      if (polys.length) dataset.tees.push(...polys);
      else if (f.geometry.type === 'Point')
        dataset.tees.push(f as GeoJSON.Feature<GeoJSON.Point>);
    } else if (golf === 'pin' && f.geometry.type === 'Point') {
      dataset.pins.push(f as GeoJSON.Feature<GeoJSON.Point>);
    }
  }

  return dataset;
}

function extractPolygons(
  f: GeoJSON.Feature,
): GeoJSON.Feature<GeoJSON.Polygon>[] {
  if (f.geometry.type === 'Polygon') {
    return [f as GeoJSON.Feature<GeoJSON.Polygon>];
  }
  if (f.geometry.type === 'MultiPolygon') {
    return f.geometry.coordinates.map((coords) => ({
      type: 'Feature',
      properties: { ...(f.properties ?? {}) },
      geometry: { type: 'Polygon', coordinates: coords },
    }));
  }
  return [];
}

function simplifyGeom<T extends GeoJSON.Geometry>(geom: T): T {
  try {
    const simplified = turf.simplify(
      { type: 'Feature', properties: {}, geometry: geom } as any,
      { tolerance: 0.000005, highQuality: true },
    );
    return simplified.geometry as T;
  } catch {
    return geom;
  }
}

function featureCentroid(f: GeoJSON.Feature): [number, number] {
  try {
    return turf.centerOfMass(f as any).geometry.coordinates as [number, number];
  } catch {
    return turf.centroid(f as any).geometry.coordinates as [number, number];
  }
}

/**
 * Assign OSM course features to holes 1–18 using `golf=hole` centerlines.
 * Returns a map of holeNumber -> ImportedHolePatch.
 */
export function buildHolePatchesFromOsm(
  dataset: OsmCourseDataset,
  options: OsmImportOptions,
): Map<number, ImportedHolePatch> {
  const patches = new Map<number, ImportedHolePatch>();

  // Parse hole spines (deduplicate by ref 1..18)
  const holeSpines: Array<{
    holeNumber: number;
    line: GeoJSON.LineString;
    par?: number;
    handicap?: number;
  }> = [];

  const seenHoleNums = new Set<number>();
  for (const h of dataset.holes) {
    const refRaw = h.properties?.ref;
    const holeNum = parseInt(String(refRaw ?? ''), 10);
    if (!Number.isFinite(holeNum) || holeNum < 1 || holeNum > 18) continue;
    if (seenHoleNums.has(holeNum)) continue;
    seenHoleNums.add(holeNum);

    const parNum = parseInt(String(h.properties?.par ?? ''), 10);
    const hdcpNum = parseInt(String(h.properties?.handicap ?? ''), 10);

    holeSpines.push({
      holeNumber: holeNum,
      line: h.geometry,
      par: parNum >= 3 && parNum <= 6 ? parNum : undefined,
      handicap: hdcpNum >= 1 && hdcpNum <= 18 ? hdcpNum : undefined,
    });
  }

  // Initialize patches for every detected hole spine
  for (const spine of holeSpines) {
    const features = createEmptyFeatures();
    const coords = spine.line.coordinates as [number, number][];
    const startCoord = coords[0];
    const endCoord = coords[coords.length - 1];

    const patch: ImportedHolePatch = {
      holeNumber: spine.holeNumber,
      par: spine.par,
      handicap: spine.handicap,
      lat: endCoord?.[1],
      lng: endCoord?.[0],
      features,
    };

    if (options.includeTrajectories && coords.length >= 2) {
      const dist = calculateTrajectoryDistance(spine.line);
      features.trajectories.push(
        createFeature('trajectory', spine.line, {
          teeBoxIndex: 0,
          teeBoxColor: '#ffffff',
          distance: formatYardage(dist),
          source: 'osm',
        }),
      );
      if (options.includeTees && startCoord) {
        patch.tee_boxes = [
          {
            name: 'Default',
            color: '#ffffff',
            yardage: dist,
            lat: startCoord[1],
            lng: startCoord[0],
          },
        ];
      }
    }

    patches.set(spine.holeNumber, patch);
  }

  if (!holeSpines.length) {
    return patches;
  }

  // Helper: find closest hole spine within maxDistYds
  const findNearestHole = (
    coord: [number, number],
    maxDistYds: number,
  ): number | null => {
    const pt = turf.point(coord);
    let bestHole: number | null = null;
    let bestDist = Infinity;
    for (const s of holeSpines) {
      const snapped = turf.nearestPointOnLine(turf.lineString(s.line.coordinates), pt);
      const d = turf.distance(pt, snapped, { units: 'yards' });
      if (d < bestDist && d <= maxDistYds) {
        bestDist = d;
        bestHole = s.holeNumber;
      }
    }
    return bestHole;
  };

  // Helper: find hole whose ENDPOINT (green) is closest
  const findHoleByGreenEnd = (
    coord: [number, number],
    maxDistYds: number,
  ): number | null => {
    const pt = turf.point(coord);
    let bestHole: number | null = null;
    let bestDist = Infinity;
    for (const s of holeSpines) {
      const end = s.line.coordinates[s.line.coordinates.length - 1] as [number, number];
      const d = turf.distance(pt, turf.point(end), { units: 'yards' });
      if (d < bestDist && d <= maxDistYds) {
        bestDist = d;
        bestHole = s.holeNumber;
      }
    }
    return bestHole;
  };

  // 1. Assign Greens (match to closest hole endpoint within 45 yds)
  if (options.includeGreens) {
    for (const g of dataset.greens) {
      const center = featureCentroid(g);
      const holeNum = findHoleByGreenEnd(center, 45);
      if (!holeNum) continue;
      const patch = patches.get(holeNum)!;
      const cleanPoly = simplifyGeom(g.geometry);
      patch.features.greens.push(
        createFeature('green', cleanPoly, { source: 'osm' }),
      );

      // Compute Front / Middle / Back pins automatically from approach bearing
      if (options.autoComputePins) {
        const spine = holeSpines.find((s) => s.holeNumber === holeNum)!;
        const coords = spine.line.coordinates;
        const prev = coords[Math.max(0, coords.length - 2)] as [number, number];
        const end = coords[coords.length - 1] as [number, number];
        const bearing = turf.bearing(turf.point(prev), turf.point(end));
        const pins = computeAutoGreenPins(cleanPoly, bearing);
        if (pins) {
          patch.front_lng = pins.front[0];
          patch.front_lat = pins.front[1];
          patch.lng = pins.middle[0];
          patch.lat = pins.middle[1];
          patch.back_lng = pins.back[0];
          patch.back_lat = pins.back[1];
        }
      }
    }
  }

  // 2. Assign Fairways (closest hole spine within 65 yds)
  if (options.includeFairways) {
    for (const fw of dataset.fairways) {
      const center = featureCentroid(fw);
      const holeNum = findNearestHole(center, 65);
      if (!holeNum) continue;
      const patch = patches.get(holeNum)!;
      patch.features.fairways.push(
        createFeature('fairway', simplifyGeom(fw.geometry), { source: 'osm' }),
      );
    }
  }

  // 3. Assign Bunkers (closest hole spine within 70 yds; auto-classify greenside vs fairway)
  if (options.includeBunkers) {
    for (const b of dataset.bunkers) {
      const center = featureCentroid(b);
      const holeNum = findNearestHole(center, 70);
      if (!holeNum) continue;
      const patch = patches.get(holeNum)!;
      const cleanGeom = simplifyGeom(b.geometry);
      const pinCoord: [number, number] | null =
        patch.lng && patch.lat ? [patch.lng, patch.lat] : null;
      const bunkerType = classifyBunkerType(
        cleanGeom,
        patch.features.greens,
        pinCoord,
      );
      patch.features.hazards.push(
        createFeature('hazard', cleanGeom, {
          hazardType: 'bunker',
          bunkerType,
          source: 'osm',
        }),
      );
    }
  }

  // 4. Assign Water & Lateral Hazards (within 85 yds of any hole spine; a pond can affect multiple holes!)
  if (options.includeWater) {
    const assignWaterFeature = (
      feat: GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.LineString>,
      hazardType: 'water' | 'lateral_water',
    ) => {
      const geom = simplifyGeom(feat.geometry);
      for (const s of holeSpines) {
        try {
          const line = turf.lineString(s.line.coordinates);
          const center = featureCentroid(feat);
          const snapped = turf.nearestPointOnLine(line, turf.point(center));
          const dist = turf.distance(turf.point(center), snapped, { units: 'yards' });
          if (dist <= 90) {
            const patch = patches.get(s.holeNumber)!;
            patch.features.hazards.push(
              createFeature('hazard', geom, {
                hazardType,
                name: feat.properties?.name || undefined,
                source: 'osm',
              }),
            );
          }
        } catch {
          // skip
        }
      }
    };

    for (const w of dataset.waterHazards) assignWaterFeature(w, 'water');
    for (const lw of dataset.lateralHazards) assignWaterFeature(lw, 'lateral_water');
  }

  // 5. Assign OSM Pins if explicit `golf=pin` exists and auto pins weren't computed
  for (const pin of dataset.pins) {
    const refRaw = pin.properties?.ref;
    const holeNum = parseInt(String(refRaw ?? ''), 10);
    const targetHole =
      holeNum >= 1 && holeNum <= 18
        ? holeNum
        : findHoleByGreenEnd(pin.geometry.coordinates as [number, number], 25);
    if (!targetHole) continue;
    const patch = patches.get(targetHole);
    if (patch && (!patch.lat || !patch.lng)) {
      patch.lng = pin.geometry.coordinates[0];
      patch.lat = pin.geometry.coordinates[1];
    }
  }

  return patches;
}

/**
 * Fallback importer for a single hole when OSM has bunkers/greens/fairways
 * mapped on a course, even if `golf=hole` centerlines are missing.
 * Pulls all OSM features within `radiusYds` of `centerCoord`.
 */
export function buildSingleHoleFeaturesFromArea(
  dataset: OsmCourseDataset,
  centerCoord: [number, number],
  radiusYds: number,
  options: OsmImportOptions,
): UnifiedHoleFeatures {
  const result = createEmptyFeatures();
  const refPt = turf.point(centerCoord);

  const withinRadius = (f: GeoJSON.Feature) => {
    const c = featureCentroid(f);
    return turf.distance(refPt, turf.point(c), { units: 'yards' }) <= radiusYds;
  };

  if (options.includeGreens) {
    for (const g of dataset.greens.filter(withinRadius)) {
      result.greens.push(
        createFeature('green', simplifyGeom(g.geometry), { source: 'osm' }),
      );
    }
  }
  if (options.includeFairways) {
    for (const fw of dataset.fairways.filter(withinRadius)) {
      result.fairways.push(
        createFeature('fairway', simplifyGeom(fw.geometry), { source: 'osm' }),
      );
    }
  }
  if (options.includeBunkers) {
    for (const b of dataset.bunkers.filter(withinRadius)) {
      const cleanGeom = simplifyGeom(b.geometry);
      const bunkerType = classifyBunkerType(cleanGeom, result.greens, null);
      result.hazards.push(
        createFeature('hazard', cleanGeom, {
          hazardType: 'bunker',
          bunkerType,
          source: 'osm',
        }),
      );
    }
  }
  if (options.includeWater) {
    for (const w of dataset.waterHazards.filter(withinRadius)) {
      result.hazards.push(
        createFeature('hazard', simplifyGeom(w.geometry), {
          hazardType: 'water',
          name: w.properties?.name || undefined,
          source: 'osm',
        }),
      );
    }
    for (const lw of dataset.lateralHazards.filter(withinRadius)) {
      result.hazards.push(
        createFeature('hazard', simplifyGeom(lw.geometry), {
          hazardType: 'lateral_water',
          name: lw.properties?.name || undefined,
          source: 'osm',
        }),
      );
    }
  }

  return result;
}
