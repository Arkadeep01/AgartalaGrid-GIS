export type AmenityCategory = 'transit' | 'healthcare' | 'schools' | 'parks';

export type LayerKey = 'agartala_boundary' | AmenityCategory;

export type MetricKey =
  | 'walkability_score'
  | 'transit_access_score'
  | 'healthcare_access_score'
  | 'schools_access_score'
  | 'parks_access_score'
  | 'transit_walk_min'
  | 'healthcare_walk_min'
  | 'schools_walk_min'
  | 'parks_walk_min';

export type BasemapMode = 'civic_canvas' | 'carto_positron' | 'osm_standard';

export interface AmenityPoint {
  id: string;
  name: string;
  category: AmenityCategory;
  lng: number;
  lat: number;
  locality: string;
}

export interface H3BlockBase {
  h3_index: string;
  h3_res: 9;
  centroid: [number, number]; // [lng, lat] EPSG:4326
  boundary: Array<[number, number]>; // [[lng, lat], ...] EPSG:4326
  locality: string | null;
  localityDistM: number | null;
  zone: string | null;
  centroid_snap_m: number;
  // Sorted ascending pedestrian network distances (m) to amenities in each category
  networkDistancesM: Record<AmenityCategory, number[]>;
  // Nearest amenity name per category (from backend; null if unavailable)
  nearestName?: Record<AmenityCategory, string | null>;
}

export interface CategoryMetrics {
  count: number;
  walk_m: number | null;
  walk_min: number | null;
  score: number;
  nearest_name: string | null;
}

export interface H3BlockEvaluated extends H3BlockBase {
  walkability_score: number;
  transit_access_score: number;
  healthcare_access_score: number;
  schools_access_score: number;
  parks_access_score: number;
  transit_walk_min: number | null;
  healthcare_walk_min: number | null;
  schools_walk_min: number | null;
  parks_walk_min: number | null;
  categories: Record<AmenityCategory, CategoryMetrics>;
  hasUnreachableCategory: boolean;
  isZeroReachability: boolean;
  exceedsSnapWarning: boolean;
}

export interface WalkabilityParams {
  maxWalkM: number;
  walkSpeedMps: number;
  highAccessCutoff: number;
  snapWarningM: number;
  hideHighSnapBlocks: boolean;
}

export interface KpiSummary {
  totalBlocks: number;
  visibleBlocks: number;
  meanWalkabilityScore: number;
  highAccessCount: number;
  highAccessSharePct: number;
  zeroOrLowCount: number;
  zeroWalkabilityCount: number;
  partialUnreachableCount: number;
  medianCoreWalkMin: number | null;
  snapWarningCount: number;
}

// ---------- API response types ----------

export interface ApiGeometry {
  type: string;
  coordinates: unknown;
}

export interface ApiFeatureProperties {
  [key: string]: unknown;
}

export interface ApiFeature {
  type: 'Feature';
  geometry: ApiGeometry | null;
  properties: ApiFeatureProperties;
}

export interface ApiBoundary {
  type: 'FeatureCollection';
  features: ApiFeature[];
}

export interface ApiH3Block {
  h3_index: string;
  centroid_lon: number | null;
  centroid_lat: number | null;
  centroid_snap_m: number | null;
  walkability_score: number | null;
  transit_count: number | null;
  healthcare_count: number | null;
  schools_count: number | null;
  parks_count: number | null;
  transit_walk_m: number | null;
  transit_walk_min: number | null;
  transit_access_score: number | null;
  healthcare_walk_m: number | null;
  healthcare_walk_min: number | null;
  healthcare_access_score: number | null;
  schools_walk_m: number | null;
  schools_walk_min: number | null;
  schools_access_score: number | null;
  parks_walk_m: number | null;
  parks_walk_min: number | null;
  parks_access_score: number | null;
  nearest_name: Record<string, string | null> | null;
  locality: string | null;
  locality_dist_m: number | null;
  zone: string | null;
}

// ---------- API -> domain adapters ----------

const CATEGORY_COUNT_COL: Record<AmenityCategory, string> = {
  transit: 'transit_count',
  healthcare: 'healthcare_count',
  schools: 'schools_count',
  parks: 'parks_count',
};

const CATEGORY_WALK_M_COL: Record<AmenityCategory, string> = {
  transit: 'transit_walk_m',
  healthcare: 'healthcare_walk_m',
  schools: 'schools_walk_m',
  parks: 'parks_walk_m',
};

const CATEGORY_WALK_MIN_COL: Record<AmenityCategory, string> = {
  transit: 'transit_walk_min',
  healthcare: 'healthcare_walk_min',
  schools: 'schools_walk_min',
  parks: 'parks_walk_min',
};

export function adaptH3Block(api: ApiH3Block): H3BlockBase {
  const nearest = api.nearest_name ?? {};
  return {
    h3_index: api.h3_index,
    h3_res: 9,
    centroid: [
      api.centroid_lon ?? 0,
      api.centroid_lat ?? 0,
    ],
    boundary: [],
    locality: api.locality ?? null,
    localityDistM: api.locality_dist_m ?? null,
    zone: api.zone ?? null,
    centroid_snap_m: api.centroid_snap_m ?? 0,
    networkDistancesM: {
      transit: api.transit_walk_m !== null ? [api.transit_walk_m] : [],
      healthcare: api.healthcare_walk_m !== null ? [api.healthcare_walk_m] : [],
      schools: api.schools_walk_m !== null ? [api.schools_walk_m] : [],
      parks: api.parks_walk_m !== null ? [api.parks_walk_m] : [],
    },
    nearestName: {
      transit: nearest.transit ?? null,
      healthcare: nearest.healthcare ?? null,
      schools: nearest.schools ?? null,
      parks: nearest.parks ?? null,
    },
  };
}

