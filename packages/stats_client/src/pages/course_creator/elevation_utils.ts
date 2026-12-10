/**
 * Elevation & "Plays Like" Utilities using free AWS Mapzen Terrarium DEM Tiles.
 *
 * Terrarium encoding: elevation (meters) = (R * 256 + G + B / 256) - 32768
 * Tiles are CORS-enabled, require no API key, and also power MapLibre GL v5
 * native 3D terrain (`map.setTerrain({ source: 'terrarium-dem' })`).
 */

import * as turf from '@turf/turf';
import { lngLatToWorldPixel } from './magic_wand';
import type { HoleElevationData } from './types';

export const TERRARIUM_TILE_URL =
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';

export const TERRARIUM_DEM_SOURCE = {
  type: 'raster-dem' as const,
  tiles: [TERRARIUM_TILE_URL],
  tileSize: 256,
  encoding: 'terrarium' as const,
  maxzoom: 15,
};

const DEM_ZOOM = 14;
const TILE_SIZE = 256;
const demCache = new Map<string, Uint8ClampedArray>();

export function decodeTerrariumRgb(r: number, g: number, b: number): number {
  return r * 256 + g + b / 256 - 32768;
}

/**
 * Standard golf elevation adjustment: ~1 yard per 3 feet of elevation change.
 * Positive = uphill (plays longer), negative = downhill (plays shorter).
 */
export function elevationDeltaFeetToPlaysLikeYards(deltaFeet: number): number {
  return Math.round(deltaFeet / 3);
}

async function loadDemTilePixels(
  z: number,
  x: number,
  y: number,
): Promise<Uint8ClampedArray> {
  const key = `${z}/${x}/${y}`;
  const cached = demCache.get(key);
  if (cached) return cached;

  const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.crossOrigin = 'anonymous';
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = url;
  });

  const canvas = document.createElement('canvas');
  canvas.width = TILE_SIZE;
  canvas.height = TILE_SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D unavailable');
  ctx.drawImage(img, 0, 0, TILE_SIZE, TILE_SIZE);
  const pixels = ctx.getImageData(0, 0, TILE_SIZE, TILE_SIZE).data;

  if (demCache.size > 32) {
    const oldest = demCache.keys().next().value;
    if (oldest) demCache.delete(oldest);
  }
  demCache.set(key, pixels);
  return pixels;
}

/**
 * Sample ground elevation (in meters) at a given (lng, lat).
 */
export async function sampleElevationMeters(
  lng: number,
  lat: number,
): Promise<number> {
  const wp = lngLatToWorldPixel(lng, lat, DEM_ZOOM);
  const tx = Math.floor(wp.x / TILE_SIZE);
  const ty = Math.floor(wp.y / TILE_SIZE);
  const px = Math.min(TILE_SIZE - 1, Math.max(0, Math.floor(wp.x - tx * TILE_SIZE)));
  const py = Math.min(TILE_SIZE - 1, Math.max(0, Math.floor(wp.y - ty * TILE_SIZE)));

  const pixels = await loadDemTilePixels(DEM_ZOOM, tx, ty);
  const off = (py * TILE_SIZE + px) * 4;
  return decodeTerrariumRgb(pixels[off], pixels[off + 1], pixels[off + 2]);
}

/**
 * Compute full elevation data (tee, green, delta feet, plays-like delta, and
 * 10-point profile along the hole) for a hole.
 */
export async function computeHoleElevation(
  teeCoord: [number, number],
  greenCoord: [number, number],
  trajectory?: GeoJSON.LineString | null,
): Promise<HoleElevationData> {
  const line =
    trajectory && trajectory.coordinates.length >= 2
      ? turf.lineString(trajectory.coordinates)
      : turf.lineString([teeCoord, greenCoord]);

  const totalYds = turf.length(line, { units: 'yards' });
  const samples = 10;
  const profile: Array<{ distYds: number; elevMeters: number }> = [];

  for (let i = 0; i <= samples; i++) {
    const distYds = (totalYds * i) / samples;
    const pt =
      i === 0
        ? teeCoord
        : i === samples
          ? greenCoord
          : (turf.along(line, distYds, { units: 'yards' }).geometry
              .coordinates as [number, number]);
    const elevMeters = await sampleElevationMeters(pt[0], pt[1]);
    profile.push({
      distYds: Math.round(distYds),
      elevMeters: Math.round(elevMeters * 10) / 10,
    });
  }

  const teeMeters = profile[0].elevMeters;
  const greenMeters = profile[profile.length - 1].elevMeters;
  const deltaFeet = Math.round((greenMeters - teeMeters) * 3.28084);
  const playsLikeDeltaYds = elevationDeltaFeetToPlaysLikeYards(deltaFeet);

  return {
    teeMeters,
    greenMeters,
    deltaFeet,
    playsLikeDeltaYds,
    profile,
  };
}
