// trajectory_utils.ts

import * as turf from '@turf/turf';
import type { HoleFeature, HazardType, UnifiedHoleFeatures } from './types';
import type { TeeBox } from '~/lib/db';

/**
 * Resolve the trajectory for a specific tee box index.
 * Every trajectory is now explicitly bound to one tee box via
 * properties.teeBoxIndex — there is no shared/default trajectory.
 *
 * Returns null when this tee box has no trajectory drawn yet.
 */
export function getTrajectoryForTee(
  features: UnifiedHoleFeatures | null | undefined,
  teeIndex: number,
): HoleFeature<'trajectory'> | null {
  if (!features) return null;
  return (
    features.trajectories.find(
      (t) => t.properties?.teeBoxIndex === teeIndex,
    ) ?? null
  );
}

/**
 * Calculate the total distance of a trajectory line in yards
 */
export function calculateTrajectoryDistance(
  trajectory: GeoJSON.LineString,
): number {
  if (!trajectory || trajectory.coordinates.length < 2) return 0;
  const line = turf.lineString(trajectory.coordinates);
  return Math.round(turf.length(line, { units: 'yards' }));
}

/**
 * Calculate distance from a tee box to green center along the trajectory
 */
export function calculateTeeToGreenDistance(
  teeBoxCoord: [number, number],
  greenCoord: [number, number],
  trajectory: GeoJSON.LineString | null | undefined,
): number {
  if (
    !trajectory ||
    !trajectory.coordinates ||
    trajectory.coordinates.length < 2
  ) {
    // Fallback to straight line distance
    const from = turf.point(teeBoxCoord);
    const to = turf.point(greenCoord);
    return Math.round(turf.distance(from, to, { units: 'yards' }));
  }

  const trajectoryLine = turf.lineString(trajectory.coordinates);
  const teePoint = turf.point(teeBoxCoord);
  const greenPoint = turf.point(greenCoord);

  // Find the closest point on trajectory to tee box
  const teeOnLine = turf.nearestPointOnLine(trajectoryLine, teePoint);

  // Find the closest point on trajectory to green
  const greenOnLine = turf.nearestPointOnLine(trajectoryLine, greenPoint);

  // Slice the trajectory between these two points
  const slicedLine = turf.lineSlice(teeOnLine, greenOnLine, trajectoryLine);

  // Calculate the distance along the trajectory
  return Math.round(turf.length(slicedLine, { units: 'yards' }));
}

/**
 * Snap a point to the nearest point on a trajectory line
 */
export function snapToTrajectory(
  point: [number, number],
  trajectory: GeoJSON.LineString,
): [number, number] {
  if (!trajectory || trajectory.coordinates.length < 2) return point;

  const trajectoryLine = turf.lineString(trajectory.coordinates);
  const inputPoint = turf.point(point);
  const snapped = turf.nearestPointOnLine(trajectoryLine, inputPoint);

  return snapped.geometry.coordinates as [number, number];
}

/**
 * Create trajectory line styles for MapLibre GL
 */
export const TRAJECTORY_STYLES = {
  drawing: {
    'line-color': '#3B82F6',
    'line-width': 3,
    'line-dasharray': [2, 2],
    'line-opacity': 0.8,
  },
  viewing: {
    'line-color': [
      'case',
      ['boolean', ['feature-state', 'hover'], false],
      '#60A5FA',
      '#3B82F6',
    ],
    'line-width': [
      'case',
      ['boolean', ['feature-state', 'hover'], false],
      4,
      2,
    ],
    'line-dasharray': [3, 2],
    'line-opacity': 0.8,
  },
  editing: {
    'line-color': '#EF4444',
    'line-width': 3,
    'line-dasharray': [2, 2],
    'line-opacity': 0.8,
  },
};

/**
 * Format distance for display
 */
export function formatYardage(yards: number): string {
  return `${yards} yds`;
}

/**
 * Validate trajectory data
 */
export function isValidTrajectory(trajectory: any): boolean {
  return (
    trajectory &&
    trajectory.type === 'LineString' &&
    Array.isArray(trajectory.coordinates) &&
    trajectory.coordinates.length >= 2 &&
    trajectory.coordinates.every(
      (coord: any) =>
        Array.isArray(coord) &&
        coord.length === 2 &&
        typeof coord[0] === 'number' &&
        typeof coord[1] === 'number',
    )
  );
}

/**
 * Create a GeoJSON LineString from coordinates
 */
export function createLineString(
  coordinates: [number, number][],
): GeoJSON.LineString {
  return {
    type: 'LineString',
    coordinates: coordinates,
  };
}

/**
 * Get intermediate points along a trajectory for distance markers
 */
export function getDistanceMarkers(
  trajectory: GeoJSON.LineString,
  interval: number = 100, // yards
): Array<{ point: [number, number]; distance: number }> {
  if (!trajectory || trajectory.coordinates.length < 2) return [];

  const markers: Array<{ point: [number, number]; distance: number }> = [];
  const line = turf.lineString(trajectory.coordinates);
  const totalDistance = turf.length(line, { units: 'yards' });

  for (
    let distance = interval;
    distance < totalDistance;
    distance += interval
  ) {
    const point = turf.along(line, distance, { units: 'yards' });
    markers.push({
      point: point.geometry.coordinates as [number, number],
      distance: Math.round(distance),
    });
  }

  return markers;
}

/**
 * Distance (yards) from a GPS position to the nearest edge of the closest
 * hazard of a given subtype.
 *
 * - Polygon hazards: nearest point on the polygon's boundary ring
 * - LineString hazards: nearest point on the line
 *
 * Returns null when no hazards of that type exist on the hole.
 */
export function nearestHazardDistance(
  userLat: number,
  userLng: number,
  hazards: HoleFeature<'hazard'>[],
  hazardType: HazardType,
): number | null {
  const filtered = hazards.filter(
    (h) => h.properties?.hazardType === hazardType,
  );
  if (!filtered.length) return null;

  const userPoint = turf.point([userLng, userLat]);
  let minDist = Infinity;

  for (const hazard of filtered) {
    const geom = hazard.geometry;
    try {
      let dist: number;
      if (geom.type === 'Polygon') {
        // Convert polygon boundary to a LineString so nearestPointOnLine works
        const boundary = turf.polygonToLine(geom as GeoJSON.Polygon) as GeoJSON.Feature<GeoJSON.LineString | GeoJSON.MultiLineString>;
        const nearest = turf.nearestPointOnLine(boundary as any, userPoint);
        dist = turf.distance(userPoint, nearest, { units: 'yards' });
      } else if (geom.type === 'LineString') {
        const nearest = turf.nearestPointOnLine(
          geom as GeoJSON.LineString,
          userPoint,
        );
        dist = turf.distance(userPoint, nearest, { units: 'yards' });
      } else {
        continue;
      }
      if (dist < minDist) minDist = dist;
    } catch {
      // malformed geometry — skip this feature
    }
  }

  return minDist === Infinity ? null : Math.round(minDist);
}

/**
 * For each hazard on the hole compute the nearest and furthest boundary
 * points from a reference coordinate (scrubber in preview, GPS in caddy).
 *
 * Returns a GeoJSON FeatureCollection of Point features with properties:
 *   label       – e.g. "45 yds"
 *   yards       – numeric distance
 *   hazardType  – "water" | "bunker" | "out_of_bounds"
 *   kind        – "near" | "far"
 *
 * - Polygon hazards: nearest uses nearestPointOnLine on the boundary ring;
 *   furthest is the vertex with maximum distance.
 * - LineString hazards: same approach directly on the line.
 * - Near and far are only both emitted when the two points are > 3 yds apart
 *   (avoids duplicate labels on small hazards).
 */
export function hazardDistanceLabels(
  refLng: number,
  refLat: number,
  hazards: HoleFeature<'hazard'>[],
): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  const refPoint = turf.point([refLng, refLat]);

  for (const hazard of hazards) {
    const hazardType = (hazard.properties?.hazardType ?? 'water') as HazardType;
    const geom = hazard.geometry;

    try {
      let coords: number[][];
      let lineGeom: GeoJSON.LineString | GeoJSON.MultiLineString;

      if (geom.type === 'Polygon') {
        coords = (geom as GeoJSON.Polygon).coordinates[0];
        // polygonToLine returns a Feature<LineString | MultiLineString>
        const converted = turf.polygonToLine(geom as GeoJSON.Polygon) as
          GeoJSON.Feature<GeoJSON.LineString | GeoJSON.MultiLineString>;
        lineGeom = converted.geometry;
      } else if (geom.type === 'LineString') {
        coords = (geom as GeoJSON.LineString).coordinates;
        lineGeom = geom as GeoJSON.LineString;
      } else {
        continue;
      }

      if (!coords.length) continue;

      // ── Nearest: sub-vertex precision via nearestPointOnLine ──────────────
      const nearPt  = turf.nearestPointOnLine(lineGeom as any, refPoint);
      const nearCoord = nearPt.geometry.coordinates as [number, number];
      const nearYards = Math.round(turf.distance(refPoint, nearPt, { units: 'yards' }));

      // ── Furthest: max distance among all boundary vertices ────────────────
      let farDist  = -Infinity;
      let farCoord: [number, number] = coords[0] as [number, number];
      for (const c of coords) {
        const d = turf.distance(refPoint, turf.point(c), { units: 'yards' });
        if (d > farDist) { farDist = d; farCoord = c as [number, number]; }
      }
      const farYards = Math.round(farDist);

      const labelPrefix = hazard.properties?.name
        ? `${hazard.properties.name} `
        : '';

      // Near label
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: nearCoord },
        properties: {
          label: `${labelPrefix}${nearYards} yds`,
          yards: nearYards,
          hazardType,
          kind: 'near',
        },
      });

      // Far label — only when meaningfully separated from near
      const separation = turf.distance(
        turf.point(nearCoord), turf.point(farCoord), { units: 'yards' },
      );
      if (separation > 3) {
        features.push({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: farCoord },
          properties: {
            label: `${labelPrefix}${farYards} yds`,
            yards: farYards,
            hazardType,
            kind: 'far',
          },
        });
      }
    } catch {
      // Malformed geometry — skip this hazard
    }
  }

  return { type: 'FeatureCollection', features };
}

/**
 * Distance (yards) from a GPS position to the nearest tee box on the hole.
 * Returns null when no tee boxes have GPS coordinates.
 */
export function nearestTeeDistance(
  userLat: number,
  userLng: number,
  teeBoxes: TeeBox[],
): number | null {
  const boxes = teeBoxes.filter((tb) => tb.lat && tb.lng);
  if (!boxes.length) return null;

  const userPoint = turf.point([userLng, userLat]);
  let minDist = Infinity;

  for (const tb of boxes) {
    const dist = turf.distance(
      userPoint,
      turf.point([tb.lng, tb.lat]),
      { units: 'yards' },
    );
    if (dist < minDist) minDist = dist;
  }

  return minDist === Infinity ? null : Math.round(minDist);
}
