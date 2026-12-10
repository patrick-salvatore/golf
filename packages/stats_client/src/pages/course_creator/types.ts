export type MapMode = 'view' | 'pick_location' | 'draw' | 'edit' | 'magic_wand';

export type DrawTool =
  | 'polygon'
  | 'freehand_green'
  | 'fairway'
  | 'freehand_fairway'
  | 'slope'
  | 'trajectory'
  | 'hazard_water'
  | 'hazard_water_line'
  | 'hazard_lateral'
  | 'hazard_lateral_poly'
  | 'hazard_bunker'
  | 'hazard_bunker_freehand'
  | 'hazard_oob'
  | 'hazard_oob_freehand'
  | 'hazard_trees'
  | 'layup'
  | 'drop_zone';

/** Sub-classification stored in HoleFeature<'hazard'>.properties.hazardType */
export type HazardType =
  | 'water'           // Yellow penalty area (polygon or line)
  | 'lateral_water'   // Red lateral penalty area (line or polygon)
  | 'bunker'          // Sand bunker (polygon)
  | 'out_of_bounds'   // White OOB boundary (line or polygon)
  | 'trees';          // Tree line / trouble / no-go zone (polygon or line)

export type BunkerSubType = 'fairway' | 'greenside';

export type MagicWandTarget =
  | 'bunker'
  | 'water'
  | 'lateral_water'
  | 'green'
  | 'fairway';

// Core feature types for unified management
export type FeatureType =
  | 'green'
  | 'fairway'
  | 'trajectory'
  | 'tee_box'
  | 'slope'
  | 'hazard'
  | 'layup';

export interface HoleFeature<T extends FeatureType = FeatureType> {
  id: string; // UUID format: {type}_{uuid}
  type: T;
  geometry: GeoJSON.Geometry;
  properties: Record<string, any>;
  createdAt: string;
  updatedAt: string;
}

export interface HoleElevationData {
  teeMeters?: number;
  greenMeters?: number;
  /** Positive = uphill (green higher than tee), negative = downhill */
  deltaFeet?: number;
  /** Effective yardage adjustment (~1 yd per 3 ft elevation change) */
  playsLikeDeltaYds?: number;
  profile?: Array<{ distYds: number; elevMeters: number }>;
}

export interface UnifiedHoleFeatures {
  greens: HoleFeature<'green'>[];
  fairways: HoleFeature<'fairway'>[];
  /**
   * Per-tee trajectories. Every entry must have:
   *   properties.teeBoxIndex: number  — index into hole.tee_boxes[]
   *   properties.teeBoxColor: string  — display label
   * Use getTrajectoryForTee() from trajectory_utils to resolve.
   */
  trajectories: HoleFeature<'trajectory'>[];
  teeBoxes: HoleFeature<'tee_box'>[];
  slopes: HoleFeature<'slope'>[];
  hazards: HoleFeature<'hazard'>[];
  /** Strategic layup / dogleg aiming targets & drop zones */
  layups: HoleFeature<'layup'>[];
}

// Enhanced hole type for course creator
export interface EnhancedHole {
  holeNumber: number;
  par: number;
  handicap: number;

  // Pin positions (preserved for backward compatibility)
  lat?: number;
  lng?: number;
  front_lat?: number;
  front_lng?: number;
  back_lat?: number;
  back_lng?: number;

  // Caddie / strategy notes & elevation data
  notes?: string;
  elevation?: HoleElevationData;

  // NEW: Unified features with stable IDs
  features: UnifiedHoleFeatures;

  // DEPRECATED: Will be removed after migration
  geo_features?: any;
  trajectory?: any;
  tee_boxes?: any[];
}

export type ScrubberArcWidth = 61 | 71 | 85;

export const SCRUBBER_ARC_WIDTH = [61, 71, 85] as const;
