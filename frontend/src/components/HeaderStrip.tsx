import React from 'react';

interface HeaderStripProps {
  totalBlocks: number;
  visibleBlocks: number;
  maxWalkM: number;
  walkSpeedMps: number;
}

export const HeaderStrip: React.FC<HeaderStripProps> = ({
  totalBlocks,
  visibleBlocks,
  maxWalkM,
  walkSpeedMps,
}) => {
  return (
    <header className="bg-white border-b border-[#E2E8F0]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="min-w-0">
          <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#0F172A] leading-snug">
            AgartalaGrid-GIS — Pedestrian Livability &amp; H3 Accessibility
          </h1>
          <p className="text-xs sm:text-[13px] text-[#475569] mt-0.5">
            Agartala, Tripura • H3 Resolution-9 Walking Reachability
          </p>
        </div>

        <div
          className="inline-flex items-center gap-2 self-start sm:self-auto px-3 py-1.5 rounded-full bg-[#FFF8F3] border border-[#FED7AA] text-xs font-medium text-[#0F172A] whitespace-nowrap shrink-0 tabular-nums"
          aria-label="Active grid parameters summary"
          data-testid="header-status-pill"
        >
          <span className="font-mono font-semibold text-[#EA580C]">
            {visibleBlocks === totalBlocks
              ? `${totalBlocks} H3 blocks`
              : `${visibleBlocks}/${totalBlocks} H3 blocks`}
          </span>
          <span className="text-[#94A3B8]" aria-hidden="true">
            ·
          </span>
          <span className="font-mono">{maxWalkM} m max</span>
          <span className="text-[#94A3B8]" aria-hidden="true">
            ·
          </span>
          <span className="font-mono">{walkSpeedMps.toFixed(2)} m/s</span>
        </div>
      </div>
    </header>
  );
};
