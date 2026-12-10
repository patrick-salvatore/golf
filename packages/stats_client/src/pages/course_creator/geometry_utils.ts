import * as turf from '@turf/turf';
import type { BunkerSubType, HoleFeature, UnifiedHoleFeatures } from './types';

export interface AutoGreenPinsResult {
  front: [number, number];
  middle: [number, number];
  back: [number, number];
  depthYds: number;
  widthYds: number;
}

export interface DynamicGreenDistances {
  frontYds: number;
  centerYds: number;
  backYds: number;
  depthYds: number;
  frontCoord: [number, number];
  centerCoord: [number, number];
  backCoord: [number, number];
}

export interface FairwayWidthResult {
  widthYds: number;
  transect: GeoJSON.LineString;
}

/**
 * Given a green polygon and an approach bearing (degrees, tee -> green),
 * compute Front, Middle (centroid), Back pin coordinates plus depth & width in yards.
 */
export function computeAutoGreenPins(
  greenPolygon: GeoJSON.Polygon,
  approachBearingDeg: number = 0,
): AutoGreenPinsResult | null {
  try {
    const polyFeat = turf.polygon(greenPolygon.coordinates);
    const centerPt = turf.centerOfMass(polyFeat);
    const center = centerPt.geometry.coordinates as [number, number];

    const boundary = turf.polygonToLine(polyFeat) as GeoJSON.Feature<
      GeoJSON.LineString | GeoJSON.MultiLineString
    >;

    // Cast a long transect through the green center along approach bearing (back - front)
    const backFar = turf.destination(centerPt, 120, approachBearingDeg, {
      units: 'yards',
    });
    const frontFar = turf.destination(
      centerPt,
      120,
      (approachBearingDeg + 180) % 360,
      { units: 'yards' },
    );
    const depthLine = turf.lineString([
      frontFar.geometry.coordinates,
      backFar.geometry.coordinates,
    ]);

    const hits = turf.lineIntersect(depthLine, boundary as any);

    let front: [number, number] = center;
    let back: [number, number] = center;

    if (hits.features.length >= 2) {
      // Order hits by distance from frontFar (nearest = front edge, farthest = back edge)
      const ordered = hits.features
        .map((f) => ({
          coord: f.geometry.coordinates as [number, number],
          dist: turf.distance(frontFar, f, { units: 'yards' }),
        }))
        .sort((a, b) => a.dist - b.dist);

      const rawFront = ordered[0].coord;
      const rawBack = ordered[ordered.length - 1].coord;

      // Inset pins slightly (1.5 yds) if green is deep enough so markers sit cleanly on the surface
      const rawDepth = turf.distance(turf.point(rawFront), turf.point(rawBack), {
        units: 'yards',
      });
      const inset = rawDepth > 10 ? 1.5 : 0;
      if (inset > 0) {
        const bFrontToBack = turf.bearing(turf.point(rawFront), turf.point(rawBack));
        front = turf.destination(turf.point(rawFront), inset, bFrontToBack, {
          units: 'yards',
        }).geometry.coordinates as [number, number];
        back = turf.destination(
          turf.point(rawBack),
          inset,
          (bFrontToBack + 180) % 360,
          { units: 'yards' },
        ).geometry.coordinates as [number, number];
      } else {
        front = rawFront;
        back = rawBack;
      }
    } else {
      // Fallback: project vertices onto approach bearing
      const coords = greenPolygon.coordinates[0] ?? [];
      if (coords.length < 3) return null;
      let minProj = Infinity;
      let maxProj = -Infinity;
      const rad = (approachBearingDeg * Math.PI) / 180;
      const sinB = Math.sin(rad);
      const cosB = Math.cos(rad);
      for (const c of coords) {
        const dx = c[0] - center[0];
        const dy = c[1] - center[1];
        const proj = dx * sinB + dy * cosB;
        if (proj < minProj) {
          minProj = proj;
          front = c as [number, number];
        }
        if (proj > maxProj) {
          maxProj = proj;
          back = c as [number, number];
        }
      }
    }

    const depthYds = Math.round(
      turf.distance(turf.point(front), turf.point(back), { units: 'yards' }),
    );

    // Measure perpendicular width through center
    const perpBearing = (approachBearingDeg + 90) % 360;
    const leftFar = turf.destination(centerPt, 120, perpBearing, {
      units: 'yards',
    });
    const rightFar = turf.destination(centerPt, 120, (perpBearing + 180) % 360, {
      units: 'yards',
    });
    const widthLine = turf.lineString([
      leftFar.geometry.coordinates,
      rightFar.geometry.coordinates,
    ]);
    const widthHits = turf.lineIntersect(widthLine, boundary as any);
    let widthYds = depthYds;
    if (widthHits.features.length >= 2) {
      const orderedW = widthHits.features
        .map((f) => ({
          coord: f.geometry.coordinates as [number, number],
          dist: turf.distance(leftFar, f, { units: 'yards' }),
        }))
        .sort((a, b) => a.dist - b.dist);
      widthYds = Math.round(
        turf.distance(
          turf.point(orderedW[0].coord),
          turf.point(orderedW[orderedW.length - 1].coord),
          { units: 'yards' },
        ),
      );
    }

    return { front, middle: center, back, depthYds, widthYds };
  } catch {
    return null;
  }
}

/**
 * Compute dynamic angle-aware Front, Center, and Back distances (in yards)
 * from a reference position (live GPS or scrubber) to a green polygon.
 */
export function computeDynamicGreenDistances(
  fromCoord: [number, number],
  greenPolygon: GeoJSON.Polygon,
  explicitCenter?: [number, number] | null,
): DynamicGreenDistances | null {
  try {
    const polyFeat = turf.polygon(greenPolygon.coordinates);
    const centerCoord =
      explicitCenter ??
      (turf.centerOfMass(polyFeat).geometry.coordinates as [number, number]);

    const fromPt = turf.point(fromCoord);
    const centerPt = turf.point(centerCoord);
    const bearing = turf.bearing(fromPt, centerPt);
    const centerYds = Math.round(
      turf.distance(fromPt, centerPt, { units: 'yards' }),
    );

    const boundary = turf.polygonToLine(polyFeat) as GeoJSON.Feature<
      GeoJSON.LineString | GeoJSON.MultiLineString
    >;

    const rayStart = turf.destination(centerPt, 120, (bearing + 180) % 360, {
      units: 'yards',
    });
    const rayEnd = turf.destination(centerPt, 120, bearing, { units: 'yards' });
    const ray = turf.lineString([
      rayStart.geometry.coordinates,
      rayEnd.geometry.coordinates,
    ]);

    const hits = turf.lineIntersect(ray, boundary as any);
    if (hits.features.length < 2) {
      return {
        frontYds: centerYds,
        centerYds,
        backYds: centerYds,
        depthYds: 0,
        frontCoord: centerCoord,
        centerCoord,
        backCoord: centerCoord,
      };
    }

    const ordered = hits.features
      .map((f) => ({
        coord: f.geometry.coordinates as [number, number],
        distFromPlayer: turf.distance(fromPt, f, { units: 'yards' }),
      }))
      .sort((a, b) => a.distFromPlayer - b.distFromPlayer);

    const frontHit = ordered[0];
    const backHit = ordered[ordered.length - 1];
    const depthYds = Math.round(
      turf.distance(turf.point(frontHit.coord), turf.point(backHit.coord), {
        units: 'yards',
      }),
    );

    return {
      frontYds: Math.round(frontHit.distFromPlayer),
      centerYds,
      backYds: Math.round(backHit.distFromPlayer),
      depthYds,
      frontCoord: frontHit.coord,
      centerCoord,
      backCoord: backHit.coord,
    };
  } catch {
    return null;
  }
}

/**
 * Measure fairway corridor width (yards) perpendicular to `bearingDeg` at `pointCoord`.
 */
export function computeFairwayWidthAtPoint(
  pointCoord: [number, number],
  bearingDeg: number,
  fairways: HoleFeature<'fairway'>[],
): FairwayWidthResult | null {
  if (!fairways.length) return null;

  const pt = turf.point(pointCoord);
  const leftFar = turf.destination(pt, 100, bearingDeg - 90, { units: 'yards' });
  const rightFar = turf.destination(pt, 100, bearingDeg + 90, { units: 'yards' });
  const transectLine = turf.lineString([
    leftFar.geometry.coordinates,
    rightFar.geometry.coordinates,
  ]);

  let best: FairwayWidthResult | null = null;

  for (const fw of fairways) {
    if (fw.geometry.type !== 'Polygon') continue;
    try {
      const poly = turf.polygon(fw.geometry.coordinates);
      const boundary = turf.polygonToLine(poly) as GeoJSON.Feature<
        GeoJSON.LineString | GeoJSON.MultiLineString
      >;
      const hits = turf.lineIntersect(transectLine, boundary as any);
      if (hits.features.length < 2) continue;

      const ordered = hits.features
        .map((f) => ({
          coord: f.geometry.coordinates as [number, number],
          dist: turf.distance(leftFar, f, { units: 'yards' }),
        }))
        .sort((a, b) => a.dist - b.dist);

      // Find the segment containing or closest to pointCoord
      const ptDistFromLeft = turf.distance(leftFar, pt, { units: 'yards' });
      let leftEdge = ordered[0].coord;
      let rightEdge = ordered[ordered.length - 1].coord;

      // Pair up consecutive crossings (in-out intervals)
      for (let i = 0; i + 1 < ordered.length; i += 2) {
        if (
          ptDistFromLeft >= ordered[i].dist - 5 &&
          ptDistFromLeft <= ordered[i + 1].dist + 5
        ) {
          leftEdge = ordered[i].coord;
          rightEdge = ordered[i + 1].coord;
          break;
        }
      }

      const widthYds = Math.round(
        turf.distance(turf.point(leftEdge), turf.point(rightEdge), {
          units: 'yards',
        }),
      );
      if (widthYds > 2 && (!best || widthYds > best.widthYds)) {
        best = {
          widthYds,
          transect: {
            type: 'LineString',
            coordinates: [leftEdge, rightEdge],
          },
        };
      }
    } catch {
      // skip invalid polygon
    }
  }

  return best;
}

/**
 * Auto-classify a bunker as 'greenside' (within 35 yds of any green polygon) or 'fairway'.
 */
export function classifyBunkerType(
  bunkerGeom: GeoJSON.Geometry,
  greens: HoleFeature<'green'>[],
  pinCoord?: [number, number] | null,
): BunkerSubType {
  try {
    const bunkerCenter = turf.centerOfMass(bunkerGeom as any);
    for (const g of greens) {
      if (g.geometry.type !== 'Polygon') continue;
      const boundary = turf.polygonToLine(
        turf.polygon(g.geometry.coordinates),
      ) as any;
      const nearest = turf.nearestPointOnLine(boundary, bunkerCenter);
      const dist = turf.distance(bunkerCenter, nearest, { units: 'yards' });
      if (dist <= 35) return 'greenside';
    }
    if (pinCoord && pinCoord[0] && pinCoord[1]) {
      const dist = turf.distance(bunkerCenter, turf.point(pinCoord), {
        units: 'yards',
      });
      if (dist <= 45) return 'greenside';
    }
  } catch {
    // default to fairway
  }
  return 'fairway';
}

/**
 * Convert a LineString (e.g., creek centerline or penalty edge) into a buffered Polygon.
 */
export function bufferLineToPolygon(
  lineGeom: GeoJSON.LineString,
  widthYards: number,
): GeoJSON.Polygon | null {
  try {
    const halfWidthKm = (Math.max(1, widthYards) / 2) * 0.0009144;
    const buffered = turf.buffer(turf.lineString(lineGeom.coordinates), halfWidthKm, {
      units: 'kilometers',
      steps: 12,
    });
    if (!buffered) return null;
    const geom = buffered.geometry;
    if (geom.type === 'Polygon') {
      return geom;
    }
    if (geom.type === 'MultiPolygon' && geom.coordinates.length > 0) {
      return { type: 'Polygon', coordinates: geom.coordinates[0] };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Chaikin corner-cutting algorithm for smoothing freehand / pixel-traced coordinates.
 */
export function chaikinSmooth(
  coords: [number, number][],
  iterations: number = 2,
  closed: boolean = true,
): [number, number][] {
  if (coords.length < 3) return coords;

  let pts = [...coords];
  // Remove duplicate closing point if closed
  if (
    closed &&
    pts.length > 2 &&
    pts[0][0] === pts[pts.length - 1][0] &&
    pts[0][1] === pts[pts.length - 1][1]
  ) {
    pts = pts.slice(0, -1);
  }

  for (let iter = 0; iter < iterations; iter++) {
    const next: [number, number][] = [];
    const n = pts.length;
    if (closed) {
      for (let i = 0; i < n; i++) {
        const p0 = pts[i];
        const p1 = pts[(i + 1) % n];
        next.push([0.75 * p0[0] + 0.25 * p1[0], 0.75 * p0[1] + 0.25 * p1[1]]);
        next.push([0.25 * p0[0] + 0.75 * p1[0], 0.25 * p0[1] + 0.75 * p1[1]]);
      }
    } else {
      next.push(pts[0]);
      for (let i = 0; i < n - 1; i++) {
        const p0 = pts[i];
        const p1 = pts[i + 1];
        next.push([0.75 * p0[0] + 0.25 * p1[0], 0.75 * p0[1] + 0.25 * p1[1]]);
        next.push([0.25 * p0[0] + 0.75 * p1[0], 0.25 * p0[1] + 0.75 * p1[1]]);
      }
      next.push(pts[n - 1]);
    }
    pts = next;
  }

  if (closed && pts.length > 0) {
    pts.push([...pts[0]]);
  }
  return pts;
}

/**
 * Smooth and simplify a raw freehand stroke into a crisp GeoJSON Polygon or LineString.
 */
export function smoothFreehandToGeoJSON(
  rawCoords: [number, number][],
  closed: boolean,
  simplifyToleranceDeg: number = 0.000008, // ~0.8m at mid-latitudes
): GeoJSON.Polygon | GeoJSON.LineString | null {
  if (rawCoords.length < (closed ? 3 : 2)) return null;

  const smoothed = chaikinSmooth(rawCoords, 2, closed);

  try {
    if (closed) {
      const poly = turf.polygon([smoothed]);
      const simplified = turf.simplify(poly, {
        tolerance: simplifyToleranceDeg,
        highQuality: true,
      });
      const ring = simplified.geometry.coordinates[0];
      if (!ring || ring.length < 4) return poly.geometry;
      return simplified.geometry;
    } else {
      const line = turf.lineString(smoothed);
      const simplified = turf.simplify(line, {
        tolerance: simplifyToleranceDeg,
        highQuality: true,
      });
      if (simplified.geometry.coordinates.length < 2) return line.geometry;
      return simplified.geometry;
    }
  } catch {
    return closed
      ? { type: 'Polygon', coordinates: [smoothed] }
      : { type: 'LineString', coordinates: smoothed };
  }
}

/**
 * Detect the lie of a coordinate against hole polygons (green, bunker, penalty, fairway, rough).
 */
export function detectLieAtPoint(
  coord: [number, number],
  features?: UnifiedHoleFeatures | null,
): 'green' | 'bunker' | 'penalty' | 'fairway' | 'rough' {
  if (!features) return 'rough';
  const pt = turf.point(coord);

  const insideAny = (list: HoleFeature[]) =>
    list.some((f) => {
      if (f.geometry.type !== 'Polygon') return false;
      try {
        return turf.booleanPointInPolygon(pt, f.geometry);
      } catch {
        return false;
      }
    });

  if (insideAny(features.greens ?? [])) return 'green';

  const hazards = features.hazards ?? [];
  if (
    insideAny(hazards.filter((h) => h.properties?.hazardType === 'bunker'))
  ) {
    return 'bunker';
  }
  if (
    insideAny(
      hazards.filter(
        (h) =>
          h.properties?.hazardType === 'water' ||
          h.properties?.hazardType === 'lateral_water',
      ),
    )
  ) {
    return 'penalty';
  }
  if (insideAny(features.fairways ?? [])) return 'fairway';
  return 'rough';
}
