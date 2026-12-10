/**
 * Client-Side Satellite "Magic Wand" Auto-Tracer
 *
 * Traces high-contrast golf course features (sand bunkers, water ponds, greens,
 * fairways) with a single click directly on Esri World Imagery tiles:
 *   1. Fetches a 3×3 XYZ tile patch around the click (LRU-cached, CORS-enabled)
 *   2. Converts RGB → perceptually uniform CIELAB color space
 *   3. Runs fast typed-array 4-connected flood-fill with ΔE color tolerance
 *      (supports multi-seed clicks to include shadowed parts of bunkers)
 *   4. Applies 3×3 morphological closing to fill tiny speckle holes
 *   5. Extracts the outer contour via Moore-Neighbor tracing
 *   6. Smooths & simplifies into a clean GeoJSON Polygon
 */

import * as turf from '@turf/turf';
import { chaikinSmooth } from './geometry_utils';
import type { MagicWandTarget } from './types';

// ── Target presets ───────────────────────────────────────────────────────────

export interface MagicWandPreset {
  label: string;
  defaultTolerance: number; // CIELAB delta-E (4..45)
  maxRadiusPx: number;      // Guard against flooding entire tile
  simplifyDeg: number;      // Douglas-Peucker tolerance
}

export const MAGIC_WAND_PRESETS: Record<MagicWandTarget, MagicWandPreset> = {
  bunker: {
    label: 'Bunker',
    defaultTolerance: 18,
    maxRadiusPx: 140,
    simplifyDeg: 0.000005,
  },
  water: {
    label: 'Water (Yellow)',
    defaultTolerance: 16,
    maxRadiusPx: 260,
    simplifyDeg: 0.000008,
  },
  lateral_water: {
    label: 'Lateral (Red)',
    defaultTolerance: 16,
    maxRadiusPx: 260,
    simplifyDeg: 0.000008,
  },
  green: {
    label: 'Green',
    defaultTolerance: 11,
    maxRadiusPx: 170,
    simplifyDeg: 0.000006,
  },
  fairway: {
    label: 'Fairway',
    defaultTolerance: 12,
    maxRadiusPx: 300,
    simplifyDeg: 0.00001,
  },
};

// ── Web Mercator tile math ───────────────────────────────────────────────────

const TILE_SIZE = 256;

export function lngLatToWorldPixel(
  lng: number,
  lat: number,
  zoom: number,
): { x: number; y: number } {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const x = ((lng + 180) / 360) * scale;
  const sinLat = Math.sin((lat * Math.PI) / 180);
  const y =
    (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

export function worldPixelToLngLat(
  x: number,
  y: number,
  zoom: number,
): [number, number] {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return [lng, lat];
}

// ── Color conversion: sRGB -> CIELAB ─────────────────────────────────────────

export function rgbToLab(r: number, g: number, b: number): [number, number, number] {
  // sRGB [0..255] -> linear RGB
  let sr = r / 255;
  let sg = g / 255;
  let sb = b / 255;

  sr = sr > 0.04045 ? Math.pow((sr + 0.055) / 1.055, 2.4) : sr / 12.92;
  sg = sg > 0.04045 ? Math.pow((sg + 0.055) / 1.055, 2.4) : sg / 12.92;
  sb = sb > 0.04045 ? Math.pow((sb + 0.055) / 1.055, 2.4) : sb / 12.92;

  // Linear RGB -> XYZ (D65)
  let x = (sr * 0.4124564 + sg * 0.3575761 + sb * 0.1804375) / 0.95047;
  let y = (sr * 0.2126729 + sg * 0.7151522 + sb * 0.0721750) / 1.0;
  let z = (sr * 0.0193339 + sg * 0.1191920 + sb * 0.9503041) / 1.08883;

  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = f(x);
  y = f(y);
  z = f(z);

  const L = 116 * y - 16;
  const a = 500 * (x - y);
  const bLab = 200 * (y - z);
  return [L, a, bLab];
}

// ── Pure pixel segmentation (unit-testable in Node) ──────────────────────────

export interface FloodFillResult {
  mask: Uint8Array;
  pixelCount: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * Run CIELAB delta-E 4-connected flood fill from one or more seed pixel coordinates.
 */
export function floodFillLabMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  seeds: Array<{ x: number; y: number }>,
  tolerance: number,
  maxRadiusPx: number = 200,
): FloodFillResult {
  const mask = new Uint8Array(width * height);
  if (!seeds.length) {
    return { mask, pixelCount: 0, minX: 0, minY: 0, maxX: 0, maxY: 0 };
  }

  // Compute robust seed LAB reference colors (3×3 neighborhood mean around each seed)
  const seedLabs: Array<[number, number, number]> = seeds.map(({ x, y }) => {
    let rSum = 0;
    let gSum = 0;
    let bSum = 0;
    let cnt = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = Math.min(width - 1, Math.max(0, Math.round(x) + dx));
        const ny = Math.min(height - 1, Math.max(0, Math.round(y) + dy));
        const off = (ny * width + nx) * 4;
        rSum += rgba[off];
        gSum += rgba[off + 1];
        bSum += rgba[off + 2];
        cnt++;
      }
    }
    return rgbToLab(rSum / cnt, gSum / cnt, bSum / cnt);
  });

  const tolSq = tolerance * tolerance;
  const maxRadSq = maxRadiusPx * maxRadiusPx;
  const visited = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;

  let pixelCount = 0;
  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;

  const anchorX = Math.round(seeds[0].x);
  const anchorY = Math.round(seeds[0].y);

  for (const s of seeds) {
    const sx = Math.min(width - 1, Math.max(0, Math.round(s.x)));
    const sy = Math.min(height - 1, Math.max(0, Math.round(s.y)));
    const idx = sy * width + sx;
    if (!visited[idx]) {
      visited[idx] = 1;
      mask[idx] = 1;
      queue[tail++] = idx;
    }
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;

    pixelCount++;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;

    // 4-connected neighbors
    const neighbors = [
      x > 0 ? idx - 1 : -1,
      x < width - 1 ? idx + 1 : -1,
      y > 0 ? idx - width : -1,
      y < height - 1 ? idx + width : -1,
    ];

    for (let i = 0; i < 4; i++) {
      const nIdx = neighbors[i];
      if (nIdx < 0 || visited[nIdx]) continue;

      const nx = nIdx % width;
      const ny = (nIdx - nx) / width;
      const rx = nx - anchorX;
      const ry = ny - anchorY;
      if (rx * rx + ry * ry > maxRadSq) continue;

      visited[nIdx] = 1;

      const off = nIdx * 4;
      const [L, a, b] = rgbToLab(rgba[off], rgba[off + 1], rgba[off + 2]);

      // Match if within tolerance of ANY seed color
      let matched = false;
      for (let s = 0; s < seedLabs.length; s++) {
        const dL = L - seedLabs[s][0];
        const da = a - seedLabs[s][1];
        const db = b - seedLabs[s][2];
        // Slight down-weight on L* so light/shadow gradients in bunkers stay connected
        const distSq = dL * dL * 0.65 + da * da + db * db;
        if (distSq <= tolSq) {
          matched = true;
          break;
        }
      }

      if (matched) {
        mask[nIdx] = 1;
        queue[tail++] = nIdx;
      }
    }
  }

  return { mask, pixelCount, minX, minY, maxX, maxY };
}

/**
 * 3×3 morphological closing (dilate then erode) to smooth jagged edges and close speckles.
 */
export function morphCloseMask(
  mask: Uint8Array,
  width: number,
  height: number,
): Uint8Array {
  const dilated = new Uint8Array(width * height);
  const closed = new Uint8Array(width * height);

  // Dilate
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      if (
        mask[idx] ||
        mask[idx - 1] ||
        mask[idx + 1] ||
        mask[idx - width] ||
        mask[idx + width] ||
        mask[idx - width - 1] ||
        mask[idx - width + 1] ||
        mask[idx + width - 1] ||
        mask[idx + width + 1]
      ) {
        dilated[idx] = 1;
      }
    }
  }

  // Erode
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      if (
        dilated[idx] &&
        dilated[idx - 1] &&
        dilated[idx + 1] &&
        dilated[idx - width] &&
        dilated[idx + width] &&
        dilated[idx - width - 1] &&
        dilated[idx - width + 1] &&
        dilated[idx + width - 1] &&
        dilated[idx + width + 1]
      ) {
        closed[idx] = 1;
      }
    }
  }

  return closed;
}

/**
 * Trace outer contour of a binary mask using Moore-Neighbor boundary tracing.
 * Returns pixel coordinates [x, y][].
 */
export function traceMaskContour(
  mask: Uint8Array,
  width: number,
  height: number,
): Array<[number, number]> {
  // Find topmost, leftmost foreground pixel
  let startX = -1;
  let startY = -1;
  outer: for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      if (mask[y * width + x] === 1) {
        startX = x;
        startY = y;
        break outer;
      }
    }
  }

  if (startX === -1) return [];

  // Clockwise Moore neighborhood offsets: W, NW, N, NE, E, SE, S, SW
  const dx = [-1, -1, 0, 1, 1, 1, 0, -1];
  const dy = [0, -1, -1, -1, 0, 1, 1, 1];

  const contour: Array<[number, number]> = [[startX, startY]];
  let cx = startX;
  let cy = startY;
  // Came from West (since start is leftmost in its row)
  let backtrackDir = 0;

  const maxSteps = width * height * 2;
  for (let step = 0; step < maxSteps; step++) {
    let found = false;
    // Scan clockwise starting from backtrackDir + 1
    for (let i = 1; i <= 8; i++) {
      const dir = (backtrackDir + i) % 8;
      const nx = cx + dx[dir];
      const ny = cy + dy[dir];
      if (
        nx >= 0 &&
        nx < width &&
        ny >= 0 &&
        ny < height &&
        mask[ny * width + nx] === 1
      ) {
        cx = nx;
        cy = ny;
        // Opposite direction of entry
        backtrackDir = (dir + 4) % 8;
        if (cx === startX && cy === startY && contour.length > 2) {
          return contour;
        }
        contour.push([cx, cy]);
        found = true;
        break;
      }
    }
    if (!found) break;
  }

  return contour;
}

// ── Tile Patch Cache + Browser Runner ────────────────────────────────────────

const tileCache = new Map<string, HTMLImageElement>();
const MAX_TILE_CACHE = 48;

function loadEsriTile(z: number, x: number, y: number): Promise<HTMLImageElement> {
  const key = `${z}/${x}/${y}`;
  const cached = tileCache.get(key);
  if (cached) return Promise.resolve(cached);

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (tileCache.size >= MAX_TILE_CACHE) {
        const firstKey = tileCache.keys().next().value;
        if (firstKey) tileCache.delete(firstKey);
      }
      tileCache.set(key, img);
      resolve(img);
    };
    img.onerror = (err) => reject(err);
    img.src = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
  });
}

export interface MagicWandPatch {
  zoom: number;
  originWorldX: number;
  originWorldY: number;
  width: number;
  height: number;
  rgba: Uint8ClampedArray;
}

/**
 * Load a 3×3 Esri satellite tile patch (768×768 px) centered on the tile containing (lng, lat).
 */
export async function fetchSatellitePatch(
  lng: number,
  lat: number,
  zoom: number = 19,
): Promise<MagicWandPatch> {
  const clampedZoom = Math.min(19, Math.max(17, Math.round(zoom)));
  const wp = lngLatToWorldPixel(lng, lat, clampedZoom);
  const centerTileX = Math.floor(wp.x / TILE_SIZE);
  const centerTileY = Math.floor(wp.y / TILE_SIZE);

  const startTileX = centerTileX - 1;
  const startTileY = centerTileY - 1;
  const width = TILE_SIZE * 3;
  const height = TILE_SIZE * 3;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  const jobs: Array<Promise<void>> = [];
  for (let dy = 0; dy < 3; dy++) {
    for (let dx = 0; dx < 3; dx++) {
      const tx = startTileX + dx;
      const ty = startTileY + dy;
      jobs.push(
        loadEsriTile(clampedZoom, tx, ty)
          .then((img) => {
            ctx.drawImage(img, dx * TILE_SIZE, dy * TILE_SIZE, TILE_SIZE, TILE_SIZE);
          })
          .catch(() => {
            // Leave missing tile blank
          }),
      );
    }
  }

  await Promise.all(jobs);
  const imageData = ctx.getImageData(0, 0, width, height);

  return {
    zoom: clampedZoom,
    originWorldX: startTileX * TILE_SIZE,
    originWorldY: startTileY * TILE_SIZE,
    width,
    height,
    rgba: imageData.data,
  };
}

export interface MagicWandTraceOutput {
  polygon: GeoJSON.Polygon;
  areaSqYds: number;
  pixelCount: number;
}

/**
 * Run Magic Wand segmentation on a loaded patch using geographic seed points.
 */
export function runMagicWandOnPatch(
  patch: MagicWandPatch,
  seedCoords: Array<[number, number]>,
  tolerance: number,
  target: MagicWandTarget,
): MagicWandTraceOutput | null {
  const preset = MAGIC_WAND_PRESETS[target];

  const pixelSeeds = seedCoords.map(([lng, lat]) => {
    const wp = lngLatToWorldPixel(lng, lat, patch.zoom);
    return {
      x: wp.x - patch.originWorldX,
      y: wp.y - patch.originWorldY,
    };
  });

  const filled = floodFillLabMask(
    patch.rgba,
    patch.width,
    patch.height,
    pixelSeeds,
    tolerance,
    preset.maxRadiusPx,
  );

  if (filled.pixelCount < 12) return null;

  const closedMask = morphCloseMask(filled.mask, patch.width, patch.height);
  const rawContour = traceMaskContour(closedMask, patch.width, patch.height);
  if (rawContour.length < 4) return null;

  // Subsample dense pixel contours before smoothing (every 2nd point if very dense)
  const stride = rawContour.length > 80 ? 2 : 1;
  const geoCoords: Array<[number, number]> = [];
  for (let i = 0; i < rawContour.length; i += stride) {
    const [px, py] = rawContour[i];
    geoCoords.push(
      worldPixelToLngLat(
        patch.originWorldX + px + 0.5,
        patch.originWorldY + py + 0.5,
        patch.zoom,
      ),
    );
  }

  if (geoCoords.length < 3) return null;

  const smoothed = chaikinSmooth(geoCoords, 2, true);
  try {
    const poly = turf.polygon([smoothed]);
    const simplified = turf.simplify(poly, {
      tolerance: preset.simplifyDeg,
      highQuality: true,
    });
    const finalPoly =
      simplified.geometry.coordinates[0]?.length >= 4
        ? simplified.geometry
        : poly.geometry;

    const areaSqM = turf.area(finalPoly);
    const areaSqYds = Math.round(areaSqM * 1.19599);

    return {
      polygon: finalPoly,
      areaSqYds,
      pixelCount: filled.pixelCount,
    };
  } catch {
    return null;
  }
}
