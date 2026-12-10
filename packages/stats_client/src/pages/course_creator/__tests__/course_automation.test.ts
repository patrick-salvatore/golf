import { describe, it, expect } from 'vitest';
import {
  computeAutoGreenPins,
  computeDynamicGreenDistances,
  computeFairwayWidthAtPoint,
  classifyBunkerType,
  bufferLineToPolygon,
  chaikinSmooth,
  smoothFreehandToGeoJSON,
  detectLieAtPoint,
} from '../geometry_utils';
import {
  rgbToLab,
  floodFillLabMask,
  morphCloseMask,
  traceMaskContour,
  lngLatToWorldPixel,
  worldPixelToLngLat,
} from '../magic_wand';
import {
  parseOsmGeoJSON,
  buildHolePatchesFromOsm,
  buildSingleHoleFeaturesFromArea,
  type OsmImportOptions,
} from '../osm_import';
import {
  decodeTerrariumRgb,
  elevationDeltaFeetToPlaysLikeYards,
} from '../elevation_utils';
import {
  createEmptyFeatures,
  createFeature,
  parseFeatureId,
} from '../feature_utils';

// Simple ~30 yd x 20 yd rectangular green centered near Augusta National
const SAMPLE_GREEN: GeoJSON.Polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [-82.0227, 33.5020],
      [-82.0225, 33.5020],
      [-82.0225, 33.5023],
      [-82.0227, 33.5023],
      [-82.0227, 33.5020],
    ],
  ],
};

// Fairway running south -> north leading up to the green
const SAMPLE_FAIRWAY: GeoJSON.Polygon = {
  type: 'Polygon',
  coordinates: [
    [
      [-82.0228, 33.4995],
      [-82.0224, 33.4995],
      [-82.0224, 33.5018],
      [-82.0228, 33.5018],
      [-82.0228, 33.4995],
    ],
  ],
};

describe('feature_utils', () => {
  it('parses multi-word feature IDs containing underscores (tee_box)', () => {
    const parsed = parseFeatureId('tee_box_1234-5678');
    expect(parsed.type).toBe('tee_box');
    expect(parsed.uuid).toBe('1234-5678');
  });

  it('creates empty features with fairways and layups collections', () => {
    const f = createEmptyFeatures();
    expect(f.fairways).toEqual([]);
    expect(f.layups).toEqual([]);
    expect(f.greens).toEqual([]);
    expect(f.hazards).toEqual([]);
  });
});

describe('geometry_utils', () => {
  it('computes auto Front / Middle / Back pins and green depth/width', () => {
    const res = computeAutoGreenPins(SAMPLE_GREEN, 0); // approaching due north
    expect(res).not.toBeNull();
    expect(res!.front[1]).toBeLessThan(res!.middle[1]);
    expect(res!.back[1]).toBeGreaterThan(res!.middle[1]);
    expect(res!.depthYds).toBeGreaterThan(25);
    expect(res!.depthYds).toBeLessThan(45);
    expect(res!.widthYds).toBeGreaterThan(15);
    expect(res!.widthYds).toBeLessThan(30);
  });

  it('computes dynamic angle-aware Front/Center/Back distances from player coord', () => {
    const playerSouth: [number, number] = [-82.0226, 33.5010];
    const dyn = computeDynamicGreenDistances(playerSouth, SAMPLE_GREEN);
    expect(dyn).not.toBeNull();
    expect(dyn!.frontYds).toBeLessThan(dyn!.centerYds);
    expect(dyn!.centerYds).toBeLessThan(dyn!.backYds);
    expect(dyn!.depthYds).toBeGreaterThan(25);
  });

  it('computes fairway width at a point along the fairway', () => {
    const fwFeature = createFeature('fairway', SAMPLE_FAIRWAY);
    const widthRes = computeFairwayWidthAtPoint(
      [-82.0226, 33.5005],
      0, // heading north
      [fwFeature],
    );
    expect(widthRes).not.toBeNull();
    expect(widthRes!.widthYds).toBeGreaterThan(30);
    expect(widthRes!.widthYds).toBeLessThan(55);
    expect(widthRes!.transect.coordinates).toHaveLength(2);
  });

  it('classifies bunkers as greenside vs fairway based on distance to green', () => {
    const greenFeature = createFeature('green', SAMPLE_GREEN);
    const greensideBunker: GeoJSON.Polygon = {
      type: 'Polygon',
      coordinates: [
        [
          [-82.02245, 33.50205],
          [-82.02235, 33.50205],
          [-82.02235, 33.50215],
          [-82.02245, 33.50215],
          [-82.02245, 33.50205],
        ],
      ],
    };
    const fairwayBunker: GeoJSON.Polygon = {
      type: 'Polygon',
      coordinates: [
        [
          [-82.02245, 33.5000],
          [-82.02235, 33.5000],
          [-82.02235, 33.5001],
          [-82.02245, 33.5001],
          [-82.02245, 33.5000],
        ],
      ],
    };
    expect(classifyBunkerType(greensideBunker, [greenFeature])).toBe('greenside');
    expect(classifyBunkerType(fairwayBunker, [greenFeature])).toBe('fairway');
  });

  it('buffers a creek line into a valid polygon', () => {
    const creek: GeoJSON.LineString = {
      type: 'LineString',
      coordinates: [
        [-82.0230, 33.5010],
        [-82.0222, 33.5010],
      ],
    };
    const poly = bufferLineToPolygon(creek, 8);
    expect(poly).not.toBeNull();
    expect(poly!.type).toBe('Polygon');
    expect(poly!.coordinates[0].length).toBeGreaterThan(4);
  });

  it('smooths freehand strokes into clean GeoJSON', () => {
    const raw: [number, number][] = [
      [-82.0227, 33.5020],
      [-82.0226, 33.5020],
      [-82.0225, 33.5020],
      [-82.0225, 33.5022],
      [-82.0227, 33.5022],
    ];
    const smoothed = chaikinSmooth(raw, 2, true);
    expect(smoothed.length).toBeGreaterThan(raw.length);
    expect(smoothed[0]).toEqual(smoothed[smoothed.length - 1]);

    const poly = smoothFreehandToGeoJSON(raw, true);
    expect(poly?.type).toBe('Polygon');
  });

  it('detects lie at point against hole polygons', () => {
    const features = createEmptyFeatures();
    features.greens.push(createFeature('green', SAMPLE_GREEN));
    features.fairways.push(createFeature('fairway', SAMPLE_FAIRWAY));
    expect(detectLieAtPoint([-82.0226, 33.50215], features)).toBe('green');
    expect(detectLieAtPoint([-82.0226, 33.5005], features)).toBe('fairway');
    expect(detectLieAtPoint([-82.0240, 33.5005], features)).toBe('rough');
  });
});

describe('magic_wand', () => {
  it('round-trips lng/lat <-> Web Mercator world pixels accurately', () => {
    const lng = -82.0226;
    const lat = 33.5021;
    const wp = lngLatToWorldPixel(lng, lat, 19);
    const [lng2, lat2] = worldPixelToLngLat(wp.x, wp.y, 19);
    expect(Math.abs(lng2 - lng)).toBeLessThan(1e-6);
    expect(Math.abs(lat2 - lat)).toBeLessThan(1e-6);
  });

  it('separates bright sand pixels from dark green grass in CIELAB and traces a clean contour', () => {
    // Synthesize a 40x40 RGBA image: dark green grass background + bright sand square [12..28, 12..28]
    const w = 40;
    const h = 40;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const off = (y * w + x) * 4;
        const isSand = x >= 12 && x <= 28 && y >= 12 && y <= 28;
        if (isSand) {
          rgba[off] = 235;
          rgba[off + 1] = 220;
          rgba[off + 2] = 185;
          rgba[off + 3] = 255;
        } else {
          rgba[off] = 45;
          rgba[off + 1] = 110;
          rgba[off + 2] = 45;
          rgba[off + 3] = 255;
        }
      }
    }

    const [sandL] = rgbToLab(235, 220, 185);
    const [grassL] = rgbToLab(45, 110, 45);
    expect(sandL).toBeGreaterThan(grassL + 30);

    const filled = floodFillLabMask(rgba, w, h, [{ x: 20, y: 20 }], 18, 30);
    // 17x17 = 289 sand pixels
    expect(filled.pixelCount).toBe(289);
    expect(filled.minX).toBe(12);
    expect(filled.maxX).toBe(28);

    const closed = morphCloseMask(filled.mask, w, h);
    const contour = traceMaskContour(closed, w, h);
    expect(contour.length).toBeGreaterThan(30);
  });
});

describe('osm_import', () => {
  it('parses OSM golf features and assigns them to holes with auto-pins', () => {
    const mockFc: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { golf: 'hole', ref: '1', par: '4', handicap: '5' },
          geometry: {
            type: 'LineString',
            coordinates: [
              [-82.0226, 33.4990],
              [-82.0226, 33.50215],
            ],
          },
        },
        {
          type: 'Feature',
          properties: { golf: 'green' },
          geometry: SAMPLE_GREEN,
        },
        {
          type: 'Feature',
          properties: { golf: 'fairway' },
          geometry: SAMPLE_FAIRWAY,
        },
        {
          type: 'Feature',
          properties: { golf: 'bunker' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [-82.02245, 33.50205],
                [-82.02235, 33.50205],
                [-82.02235, 33.50215],
                [-82.02245, 33.50215],
                [-82.02245, 33.50205],
              ],
            ],
          },
        },
        {
          type: 'Feature',
          properties: { golf: 'lateral_water_hazard', name: 'Rae Creek' },
          geometry: {
            type: 'LineString',
            coordinates: [
              [-82.0230, 33.5015],
              [-82.0222, 33.5015],
            ],
          },
        },
      ],
    };

    const dataset = parseOsmGeoJSON(mockFc);
    expect(dataset.holes).toHaveLength(1);
    expect(dataset.greens).toHaveLength(1);
    expect(dataset.fairways).toHaveLength(1);
    expect(dataset.bunkers).toHaveLength(1);
    expect(dataset.lateralHazards).toHaveLength(1);

    const opts: OsmImportOptions = {
      includeGreens: true,
      includeFairways: true,
      includeBunkers: true,
      includeWater: true,
      includeTrajectories: true,
      includeTees: true,
      autoComputePins: true,
      mode: 'merge',
    };

    const patches = buildHolePatchesFromOsm(dataset, opts);
    const hole1 = patches.get(1);
    expect(hole1).toBeDefined();
    expect(hole1!.par).toBe(4);
    expect(hole1!.handicap).toBe(5);
    expect(hole1!.features.greens).toHaveLength(1);
    expect(hole1!.features.fairways).toHaveLength(1);
    expect(hole1!.features.trajectories).toHaveLength(1);
    expect(hole1!.features.hazards).toHaveLength(2);
    expect(hole1!.front_lat).toBeDefined();
    expect(hole1!.back_lat).toBeDefined();
    expect(hole1!.front_lat!).toBeLessThan(hole1!.back_lat!);

    const bunker = hole1!.features.hazards.find(
      (h) => h.properties.hazardType === 'bunker',
    );
    expect(bunker?.properties.bunkerType).toBe('greenside');

    // Area fallback importer
    const areaFeatures = buildSingleHoleFeaturesFromArea(
      dataset,
      [-82.0226, 33.5010],
      250,
      opts,
    );
    expect(areaFeatures.greens).toHaveLength(1);
    expect(areaFeatures.fairways).toHaveLength(1);
  });
});

describe('elevation_utils', () => {
  it('decodes Terrarium RGB tiles and converts delta feet to plays-like yards', () => {
    // Sea level: R=128, G=0, B=0 -> 128*256 - 32768 = 0m
    expect(decodeTerrariumRgb(128, 0, 0)).toBe(0);
    // 100m above sea level: R=128, G=100, B=0 -> 100m
    expect(decodeTerrariumRgb(128, 100, 0)).toBe(100);
    // +15 ft uphill -> +5 yds plays like
    expect(elevationDeltaFeetToPlaysLikeYards(15)).toBe(5);
    // -18 ft downhill -> -6 yds plays like
    expect(elevationDeltaFeetToPlaysLikeYards(-18)).toBe(-6);
  });
});
