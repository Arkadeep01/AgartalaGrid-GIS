import React from 'react';
import type { KpiSummary } from '../types/gis';

interface KpiRowProps {
  kpis: KpiSummary;
  highAccessCutoff: number;
}

export const KpiRow: React.FC<KpiRowProps> = ({ kpis, highAccessCutoff }) => {
  return (
    <section
      aria-label="Key pedestrian accessibility metrics"
      className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3"
    >
      {/* Card 1: Mean Walkability Score */}
      <article className="bg-white border border-[#E2E8F0] rounded-xl px-3.5 py-2.5">
        <p className="text-xs font-medium text-[#475569] truncate">Mean Walkability Score</p>
        <div className="mt-1 flex items-baseline gap-1.5">
          <span
            className="font-mono text-xl sm:text-2xl font-semibold text-[#0F172A] tabular-nums"
            data-testid="kpi-mean-score"
          >
            {kpis.meanWalkabilityScore.toFixed(1)}
          </span>
          <span className="text-xs text-[#64748B] tabular-nums">/ 100</span>
        </div>
        <p className="mt-0.5 text-[11px] text-[#64748B] tabular-nums">
          Across {kpis.visibleBlocks} active H3 blocks
        </p>
      </article>

      {/* Card 2: High-Access Blocks */}
      <article className="bg-white border border-[#E2E8F0] rounded-xl px-3.5 py-2.5">
        <p className="text-xs font-medium text-[#475569] truncate">
          High-Access Blocks (≥ {highAccessCutoff})
        </p>
        <div className="mt-1 flex items-baseline gap-2">
          <span
            className="font-mono text-xl sm:text-2xl font-semibold text-[#EA580C] tabular-nums"
            data-testid="kpi-high-access"
          >
            {kpis.highAccessCount}
          </span>
          <span className="font-mono text-xs font-medium text-[#475569] tabular-nums">
            ({kpis.highAccessSharePct.toFixed(1)}%)
          </span>
        </div>
        <p className="mt-0.5 text-[11px] text-[#64748B] tabular-nums">
          Meeting cutoff ≥ {highAccessCutoff}
        </p>
      </article>

      {/* Card 3: Zero / Low-Reachability Blocks */}
      <article className="bg-white border border-[#E2E8F0] rounded-xl px-3.5 py-2.5">
        <p className="text-xs font-medium text-[#475569] truncate">Zero / Low-Reachability Blocks</p>
        <div className="mt-1 flex items-baseline gap-2">
          <span
            className="font-mono text-xl sm:text-2xl font-semibold text-[#0F172A] tabular-nums"
            data-testid="kpi-low-reach"
          >
            {kpis.zeroOrLowCount}
          </span>
          <span className="text-[11px] text-[#64748B] tabular-nums">
            ({kpis.zeroWalkabilityCount} at 0.0)
          </span>
        </div>
        <p className="mt-0.5 text-[11px] text-[#64748B] tabular-nums">
          Score 0.0 or ≥1 unreachable
        </p>
      </article>

      {/* Card 4: Median Walk Time to Core Amenities */}
      <article className="bg-white border border-[#E2E8F0] rounded-xl px-3.5 py-2.5">
        <p className="text-xs font-medium text-[#475569] truncate">Median Core Amenity Walk</p>
        <div className="mt-1 flex items-baseline gap-1.5">
          <span
            className="font-mono text-xl sm:text-2xl font-semibold text-[#0F172A] tabular-nums"
            data-testid="kpi-median-walk"
          >
            {kpis.medianCoreWalkMin === null ? 'Unreachable' : kpis.medianCoreWalkMin.toFixed(1)}
          </span>
          {kpis.medianCoreWalkMin !== null && (
            <span className="text-xs text-[#64748B]">min</span>
          )}
        </div>
        <p className="mt-0.5 text-[11px] text-[#64748B] truncate">
          Transit, Healthcare, Schools &amp; Parks
        </p>
      </article>
    </section>
  );
};
