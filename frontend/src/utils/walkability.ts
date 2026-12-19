import type {
  AmenityCategory,
  CategoryMetrics,
  H3BlockBase,
  H3BlockEvaluated,
  KpiSummary,
  MetricKey,
  WalkabilityParams,
} from '../types/gis';

const CATEGORY_WEIGHTS: Record<AmenityCategory, number> = {
  transit: 0.3,
  healthcare: 0.25,
  schools: 0.25,
  parks: 0.2,
};

const CATEGORIES: AmenityCategory[] = ['transit', 'healthcare', 'schools', 'parks'];

export function evaluateCategory(
  distancesM: number[],
  maxWalkM: number,
  walkSpeedMps: number,
  nearestAmenityName: string | null
): CategoryMetrics {
  const safeMaxWalk = Math.max(100, maxWalkM);
  const safeSpeed = Math.max(0.3, walkSpeedMps);

  const reachable = distancesM.filter((d) => Number.isFinite(d) && d <= safeMaxWalk);
  const count = reachable.length;

  if (count === 0) {
    return {
      count: 0,
      walk_m: null,
      walk_min: null,
      score: 0,
      nearest_name: null,
    };
  }

  const nearestM = reachable[0];
  const walkMin = Math.round((nearestM / safeSpeed / 60) * 10) / 10;

  const proximityRatio = Math.max(0, 1 - nearestM / safeMaxWalk);
  const proximityScore = 75 * Math.pow(proximityRatio, 1.15);
  const choiceScore = 25 * Math.min(1, count / 3);
  const score = Math.round(Math.min(100, Math.max(0, proximityScore + choiceScore)) * 10) / 10;

  return {
    count,
    walk_m: Math.round(nearestM),
    walk_min: walkMin,
    score,
    nearest_name: nearestAmenityName,
  };
}

export function evaluateBlocks(
  blocks: H3BlockBase[],
  params: WalkabilityParams
): H3BlockEvaluated[] {
  return blocks.map((block) => {
    const categories = {} as Record<AmenityCategory, CategoryMetrics>;

    for (const cat of CATEGORIES) {
      const nearestName = block.nearestName?.[cat] ?? null;
      categories[cat] = evaluateCategory(
        block.networkDistancesM[cat],
        params.maxWalkM,
        params.walkSpeedMps,
        nearestName
      );
    }

    const composite =
      categories.transit.score * CATEGORY_WEIGHTS.transit +
      categories.healthcare.score * CATEGORY_WEIGHTS.healthcare +
      categories.schools.score * CATEGORY_WEIGHTS.schools +
      categories.parks.score * CATEGORY_WEIGHTS.parks;

    const walkability_score = Math.round(composite * 10) / 10;
    const hasUnreachableCategory = CATEGORIES.some((cat) => categories[cat].walk_min === null);
    const isZeroReachability = walkability_score === 0;
    const exceedsSnapWarning = block.centroid_snap_m > params.snapWarningM;

    return {
      ...block,
      walkability_score,
      transit_access_score: categories.transit.score,
      healthcare_access_score: categories.healthcare.score,
      schools_access_score: categories.schools.score,
      parks_access_score: categories.parks.score,
      transit_walk_min: categories.transit.walk_min,
      healthcare_walk_min: categories.healthcare.walk_min,
      schools_walk_min: categories.schools.walk_min,
      parks_walk_min: categories.parks.walk_min,
      categories,
      hasUnreachableCategory,
      isZeroReachability,
      exceedsSnapWarning,
    };
  });
}

export function computeMedian(values: number[]): number | null {
  const valid = values.filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (valid.length === 0) return null;
  const mid = Math.floor(valid.length / 2);
  if (valid.length % 2 === 1) {
    return Math.round(valid[mid] * 10) / 10;
  }
  return Math.round(((valid[mid - 1] + valid[mid]) / 2) * 10) / 10;
}

export function computeKpis(
  blocks: H3BlockEvaluated[],
  params: WalkabilityParams
): KpiSummary {
  const activeBlocks = params.hideHighSnapBlocks
    ? blocks.filter((b) => !b.exceedsSnapWarning)
    : blocks;

  const totalBlocks = blocks.length;
  const visibleBlocks = activeBlocks.length;
  const snapWarningCount = blocks.filter((b) => b.exceedsSnapWarning).length;

  if (activeBlocks.length === 0) {
    return {
      totalBlocks,
      visibleBlocks: 0,
      meanWalkabilityScore: 0,
      highAccessCount: 0,
      highAccessSharePct: 0,
      zeroOrLowCount: 0,
      zeroWalkabilityCount: 0,
      partialUnreachableCount: 0,
      medianCoreWalkMin: null,
      snapWarningCount,
    };
  }

  let sumScore = 0;
  let highAccessCount = 0;
  let zeroWalkabilityCount = 0;
  let zeroOrLowCount = 0;
  let partialUnreachableCount = 0;
  const allCoreWalkMins: number[] = [];

  for (const b of activeBlocks) {
    sumScore += b.walkability_score;
    if (b.walkability_score >= params.highAccessCutoff) {
      highAccessCount += 1;
    }
    if (b.isZeroReachability) {
      zeroWalkabilityCount += 1;
    }
    if (b.hasUnreachableCategory) {
      partialUnreachableCount += 1;
    }
    if (b.isZeroReachability || b.hasUnreachableCategory) {
      zeroOrLowCount += 1;
    }

    const mins = [
      b.transit_walk_min,
      b.healthcare_walk_min,
      b.schools_walk_min,
      b.parks_walk_min,
    ];
    for (const m of mins) {
      if (m !== null && Number.isFinite(m)) {
        allCoreWalkMins.push(m);
      }
    }
  }

  const meanWalkabilityScore = Math.round((sumScore / activeBlocks.length) * 10) / 10;
  const highAccessSharePct = Math.round((highAccessCount / activeBlocks.length) * 1000) / 10;
  const medianCoreWalkMin = computeMedian(allCoreWalkMins);

  return {
    totalBlocks,
    visibleBlocks,
    meanWalkabilityScore,
    highAccessCount,
    highAccessSharePct,
    zeroOrLowCount,
    zeroWalkabilityCount,
    partialUnreachableCount,
    medianCoreWalkMin,
    snapWarningCount,
  };
}

export function formatDistanceM(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val) || !Number.isFinite(val)) {
    return 'Unreachable';
  }
  return `${Math.round(val)} m`;
}

export function formatWalkMin(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val) || !Number.isFinite(val)) {
    return 'Unreachable';
  }
  return `${val.toFixed(1)} min`;
}

export function formatScore(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val) || !Number.isFinite(val)) {
    return '0.0';
  }
  return val.toFixed(1);
}

export function isTimeMetric(metric: MetricKey): boolean {
  return metric.endsWith('_walk_min');
}

export function getMetricValue(block: H3BlockEvaluated, metric: MetricKey): number | null {
  return block[metric];
}

export function getMetricLabel(metric: MetricKey): string {
  switch (metric) {
    case 'walkability_score':
      return 'Walkability Score (0–100)';
    case 'transit_access_score':
      return 'Transit Access Score';
    case 'healthcare_access_score':
      return 'Healthcare Access Score';
    case 'schools_access_score':
      return 'Schools Access Score';
    case 'parks_access_score':
      return 'Parks Access Score';
    case 'transit_walk_min':
      return 'Transit Walk Time (min)';
    case 'healthcare_walk_min':
      return 'Healthcare Walk Time (min)';
    case 'schools_walk_min':
      return 'Schools Walk Time (min)';
    case 'parks_walk_min':
      return 'Parks Walk Time (min)';
  }
}

/**
 * Area label for a block: "<locality>" when within 500 m,
 * "Near <locality>" when farther, "Unnamed area" when unknown.
 */
export function getAreaLabel(block: Pick<H3BlockEvaluated, 'locality' | 'localityDistM'>): string {
  if (!block.locality) return 'Unnamed area';
  if (block.localityDistM !== null && block.localityDistM > 500) {
    return `Near ${block.locality}`;
  }
  return block.locality;
}

/**
 * Civic orange-to-amber/neutral choropleth ramp.
 * For score metrics (0-100): high = #EA580C / #F97316, low = #F1F5F9 / #FED7AA.
 * For walk_min metrics (lower is better): fast walk = #EA580C, slow walk = #FED7AA, null/unreachable = #E2E8F0.
 */
export function getChoroplethFill(
  value: number | null,
  metric: MetricKey,
  maxWalkMin: number
): string {
  if (value === null || !Number.isFinite(value)) {
    return '#E2E8F0';
  }

  let t = 0;
  if (isTimeMetric(metric)) {
    const cap = Math.max(1, maxWalkMin);
    t = Math.max(0, Math.min(1, 1 - value / cap));
  } else {
    if (value <= 0) {
      return '#E2E8F0';
    }
    t = Math.max(0, Math.min(1, value / 100));
  }

  // 5-stop civic warm-amber to deep civic orange ramp
  const stops = [
    [255, 243, 232], // #FFF3E8 (very low)
    [254, 215, 170], // #FED7AA (low)
    [253, 186, 116], // #FDBA74 (moderate)
    [249, 115, 22],  // #F97316 (high)
    [194, 65, 12],   // #C2410C (peak access)
  ];

  const scaled = t * (stops.length - 1);
  const idx = Math.min(stops.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const c0 = stops[idx];
  const c1 = stops[idx + 1];

  const r = Math.round(c0[0] + (c1[0] - c0[0]) * frac);
  const g = Math.round(c0[1] + (c1[1] - c0[1]) * frac);
  const b = Math.round(c0[2] + (c1[2] - c0[2]) * frac);

  return `rgb(${r}, ${g}, ${b})`;
}
