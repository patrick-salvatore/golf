import { FeatureType, HoleFeature, UnifiedHoleFeatures } from './types';

/**
 * Generate a stable UUID-based ID for a feature
 * Format: {type}_{uuid}
 */
export const generateFeatureId = (type: FeatureType): string => {
  return `${type}_${crypto.randomUUID()}`;
};

/**
 * Parse a feature ID to extract type and UUID.
 * Handles multi-word types containing underscores (e.g. `tee_box_<uuid>`).
 */
export const parseFeatureId = (id: string): { type: FeatureType; uuid: string } => {
  const lastIdx = id.lastIndexOf('_');
  if (lastIdx === -1) {
    return { type: id as FeatureType, uuid: '' };
  }
  return {
    type: id.slice(0, lastIdx) as FeatureType,
    uuid: id.slice(lastIdx + 1),
  };
};

/**
 * Create a new feature with stable ID and timestamps
 */
export const createFeature = <T extends FeatureType>(
  type: T,
  geometry: GeoJSON.Geometry,
  properties: Record<string, any> = {}
): HoleFeature<T> => {
  const now = new Date().toISOString();
  return {
    id: generateFeatureId(type),
    type,
    geometry,
    properties: { ...properties, type },
    createdAt: now,
    updatedAt: now,
  };
};

/**
 * Update an existing feature with new timestamp
 */
export const updateFeature = <T extends FeatureType>(
  feature: HoleFeature<T>,
  updates: Partial<Omit<HoleFeature<T>, 'id' | 'type' | 'createdAt'>>
): HoleFeature<T> => {
  return {
    ...feature,
    ...updates,
    updatedAt: new Date().toISOString(),
  };
};

/**
 * Create an empty unified features structure
 */
export const createEmptyFeatures = (): UnifiedHoleFeatures => ({
  greens:       [],
  fairways:     [],
  trajectories: [],
  teeBoxes:     [],
  slopes:       [],
  hazards:      [],
  layups:       [],
});

/**
 * Normalize partial/legacy UnifiedHoleFeatures so every collection array exists
 */
export const normalizeUnifiedFeatures = (
  features?: Partial<UnifiedHoleFeatures> | null,
): UnifiedHoleFeatures => ({
  greens:       Array.isArray(features?.greens)       ? features!.greens       : [],
  fairways:     Array.isArray(features?.fairways)     ? features!.fairways     : [],
  trajectories: Array.isArray(features?.trajectories) ? features!.trajectories : [],
  teeBoxes:     Array.isArray(features?.teeBoxes)     ? features!.teeBoxes     : [],
  slopes:       Array.isArray(features?.slopes)       ? features!.slopes       : [],
  hazards:      Array.isArray(features?.hazards)      ? features!.hazards      : [],
  layups:       Array.isArray(features?.layups)       ? features!.layups       : [],
});

/**
 * Get all features as a flat array for map rendering
 */
export const getAllFeatures = (features: UnifiedHoleFeatures): HoleFeature[] => [
  ...(features.fairways ?? []),
  ...(features.greens ?? []),
  ...(features.trajectories ?? []),
  ...(features.teeBoxes ?? []),
  ...(features.slopes ?? []),
  ...(features.hazards ?? []),
  ...(features.layups ?? []),
];

/**
 * Convert unified features to GeoJSON FeatureCollection for map rendering
 */
export const featuresToGeoJSON = (features: UnifiedHoleFeatures): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: getAllFeatures(features).map((feature) => ({
    type: 'Feature',
    id: feature.id,
    properties: feature.properties,
    geometry: feature.geometry,
  })) as GeoJSON.Feature[],
});

/**
 * Find a feature by ID within unified features
 */
export const findFeatureById = (features: UnifiedHoleFeatures, id: string): HoleFeature | null => {
  const { type } = parseFeatureId(id);

  switch (type) {
    case 'green':
      return (features.greens ?? []).find((f) => f.id === id) ?? null;
    case 'fairway':
      return (features.fairways ?? []).find((f) => f.id === id) ?? null;
    case 'trajectory':
      return (features.trajectories ?? []).find((f) => f.id === id) ?? null;
    case 'tee_box':
      return (features.teeBoxes ?? []).find((f) => f.id === id) ?? null;
    case 'slope':
      return (features.slopes ?? []).find((f) => f.id === id) ?? null;
    case 'hazard':
      return (features.hazards ?? []).find((f) => f.id === id) ?? null;
    case 'layup':
      return (features.layups ?? []).find((f) => f.id === id) ?? null;
    default:
      return null;
  }
};

/**
 * Get the collection name for a feature type
 */
export const getCollectionName = (type: FeatureType): keyof UnifiedHoleFeatures => {
  switch (type) {
    case 'green':      return 'greens';
    case 'fairway':    return 'fairways';
    case 'trajectory': return 'trajectories';
    case 'tee_box':    return 'teeBoxes';
    case 'slope':      return 'slopes';
    case 'hazard':     return 'hazards';
    case 'layup':      return 'layups';
  }
};

/**
 * Convert a GeoJSON FeatureCollection (e.g. from draw.getAll() or the undo
 * stack) back into a UnifiedHoleFeatures object suitable for the store.
 * Features whose type cannot be determined are silently skipped.
 */
export const geoJSONToUnifiedFeatures = (
  fc: GeoJSON.FeatureCollection,
): UnifiedHoleFeatures => {
  const result = createEmptyFeatures();
  const now = new Date().toISOString();

  for (const f of fc.features) {
    const type = f.properties?.type as FeatureType | undefined;
    if (!type) continue;

    let collectionName: keyof UnifiedHoleFeatures;
    try {
      collectionName = getCollectionName(type);
    } catch {
      continue; // unknown type — skip
    }

    const collection = result[collectionName];
    if (!Array.isArray(collection)) continue;

    (collection as HoleFeature[]).push({
      id: (f.id as string) ?? generateFeatureId(type),
      type,
      geometry: f.geometry as any,
      properties: { ...(f.properties ?? {}) },
      createdAt: (f.properties?.createdAt as string | undefined) ?? now,
      updatedAt: (f.properties?.updatedAt as string | undefined) ?? now,
    });
  }

  return result;
};

/**
 * Validate that a feature has the required structure
 */
export const validateFeature = (feature: any): feature is HoleFeature =>
  feature &&
  typeof feature.id === 'string' &&
  typeof feature.type === 'string' &&
  feature.geometry &&
  feature.properties &&
  typeof feature.createdAt === 'string' &&
  typeof feature.updatedAt === 'string';
