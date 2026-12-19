import React from 'react';
import { RotateCcw } from 'lucide-react';
import type { LayerKey, MetricKey, WalkabilityParams } from '../types/gis';

interface ControlBarProps {
  selectedMetric: MetricKey;
  onMetricChange: (metric: MetricKey) => void;
  layers: Record<LayerKey, boolean>;
  onToggleLayer: (layer: LayerKey) => void;
  params: WalkabilityParams;
  onParamsChange: (next: Partial<WalkabilityParams>) => void;
  onResetDefaults: () => void;
  snapWarningCount: number;
}

const METRIC_OPTIONS: Array<{ value: MetricKey; label: string }> = [
  { value: 'walkability_score', label: 'walkability_score (Composite 0–100)' },
  { value: 'transit_access_score', label: 'transit_access_score (0–100)' },
  { value: 'healthcare_access_score', label: 'healthcare_access_score (0–100)' },
  { value: 'schools_access_score', label: 'schools_access_score (0–100)' },
  { value: 'parks_access_score', label: 'parks_access_score (0–100)' },
  { value: 'transit_walk_min', label: 'transit_walk_min (Minutes)' },
  { value: 'healthcare_walk_min', label: 'healthcare_walk_min (Minutes)' },
  { value: 'schools_walk_min', label: 'schools_walk_min (Minutes)' },
  { value: 'parks_walk_min', label: 'parks_walk_min (Minutes)' },
];

const LAYER_META: Array<{ key: LayerKey; label: string; dotColor: string }> = [
  { key: 'agartala_boundary', label: 'agartala_boundary', dotColor: '#0F172A' },
  { key: 'transit', label: 'transit', dotColor: '#0284C7' },
  { key: 'healthcare', label: 'healthcare', dotColor: '#DC2626' },
  { key: 'schools', label: 'schools', dotColor: '#7C3AED' },
  { key: 'parks', label: 'parks', dotColor: '#16A34A' },
];

export const ControlBar: React.FC<ControlBarProps> = ({
  selectedMetric,
  onMetricChange,
  layers,
  onToggleLayer,
  params,
  onParamsChange,
  onResetDefaults,
  snapWarningCount,
}) => {
  return (
    <section
      aria-label="Map metric, layer, and threshold controls"
      className="bg-white border border-[#E2E8F0] rounded-xl px-4 py-2.5 space-y-2.5"
    >
      {/* Top Row: Metric Selector + Amenity Layer Toggles + Reset */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
          <label
            htmlFor="metric-selector"
            className="text-xs font-semibold text-[#0F172A] whitespace-nowrap shrink-0"
          >
            Choropleth Metric
          </label>
          <select
            id="metric-selector"
            value={selectedMetric}
            onChange={(e) => onMetricChange(e.target.value as MetricKey)}
            className="h-9 px-3 rounded-lg border border-[#E2E8F0] bg-[#FFF8F3] text-xs font-mono text-[#0F172A] focus-visible:outline-2 focus-visible:outline-[#F97316] cursor-pointer"
          >
            {METRIC_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-[#475569] mr-1">Layers:</span>
          {LAYER_META.map((layer) => {
            const active = layers[layer.key];
            return (
              <button
                key={layer.key}
                type="button"
                aria-pressed={active}
                onClick={() => onToggleLayer(layer.key)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-mono transition-colors whitespace-nowrap shrink-0 border cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F97316] ${
                  active
                    ? 'bg-[#FFF8F3] border-[#F97316] text-[#0F172A] font-medium'
                    : 'bg-white border-[#E2E8F0] text-[#64748B] hover:text-[#0F172A] hover:border-[#CBD5E1]'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-xs shrink-0"
                  style={{ backgroundColor: active ? layer.dotColor : '#CBD5E1' }}
                  aria-hidden="true"
                />
                <span>{layer.label}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={onResetDefaults}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-[#475569] hover:text-[#EA580C] hover:bg-[#FFF8F3] border border-[#E2E8F0] transition-colors whitespace-nowrap shrink-0 cursor-pointer ml-auto lg:ml-1"
            title="Reset all walkability parameters to defaults"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Bottom Row: Sliders & Snap Controls */}
      <div className="pt-3 border-t border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Max Walk Distance */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs min-h-[20px]">
            <label htmlFor="max-walk-slider" className="font-medium text-[#0F172A]">
              Max Walk (<span className="font-mono">max_walk_m</span>)
            </label>
            <span className="font-mono font-semibold text-[#EA580C] tabular-nums">
              {params.maxWalkM} m
            </span>
          </div>
          <input
            id="max-walk-slider"
            type="range"
            min={400}
            max={2400}
            step={50}
            value={params.maxWalkM}
            onChange={(e) => onParamsChange({ maxWalkM: Number(e.target.value) })}
            className="range-fill w-full"
            style={{ "--fill": `${((params.maxWalkM - 400) / (2400 - 400)) * 100}%` } as React.CSSProperties}
          />
        </div>

        {/* Walking Speed */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs min-h-[20px]">
            <label htmlFor="walk-speed-slider" className="font-medium text-[#0F172A]">
              Speed (<span className="font-mono">walk_speed_mps</span>)
            </label>
            <span className="font-mono font-semibold text-[#EA580C] tabular-nums">
              {params.walkSpeedMps.toFixed(2)} m/s
            </span>
          </div>
          <input
            id="walk-speed-slider"
            type="range"
            min={0.8}
            max={2.0}
            step={0.01}
            value={params.walkSpeedMps}
            onChange={(e) => onParamsChange({ walkSpeedMps: Number(e.target.value) })}
            className="range-fill w-full"
            style={{ "--fill": `${((params.walkSpeedMps - 0.8) / (2.0 - 0.8)) * 100}%` } as React.CSSProperties}
          />
        </div>

        {/* High-Access Score Cutoff */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs min-h-[20px]">
            <label htmlFor="high-cutoff-slider" className="font-medium text-[#0F172A]">
              High-Access Cutoff
            </label>
            <span className="font-mono font-semibold text-[#EA580C] tabular-nums">
              ≥ {params.highAccessCutoff}
            </span>
          </div>
          <input
            id="high-cutoff-slider"
            type="range"
            min={30}
            max={85}
            step={5}
            value={params.highAccessCutoff}
            onChange={(e) => onParamsChange({ highAccessCutoff: Number(e.target.value) })}
            className="range-fill w-full"
            style={{ "--fill": `${((params.highAccessCutoff - 30) / (85 - 30)) * 100}%` } as React.CSSProperties}
          />
        </div>

        {/* Centroid Snap Warning / Filter */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-xs gap-2 min-h-[20px]">
            <label htmlFor="snap-warning-slider" className="font-medium text-[#0F172A] truncate">
              Snap Limit (<span className="font-mono">centroid_snap_m</span>)
            </label>
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono font-semibold text-[#0F172A] tabular-nums">
                {params.snapWarningM} m
              </span>
              <button
                type="button"
                aria-pressed={params.hideHighSnapBlocks}
                onClick={() =>
                  onParamsChange({ hideHighSnapBlocks: !params.hideHighSnapBlocks })
                }
                className={`px-1.5 py-0.5 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                  params.hideHighSnapBlocks
                    ? 'bg-[#EA580C] border-[#EA580C] text-white'
                    : 'bg-[#FFF8F3] border-[#FED7AA] text-[#EA580C] hover:border-[#F97316]'
                }`}
                title={`${snapWarningCount} blocks exceed ${params.snapWarningM} m snap distance`}
              >
                {params.hideHighSnapBlocks
                  ? `Filtered (${snapWarningCount})`
                  : `Flag (${snapWarningCount})`}
              </button>
            </div>
          </div>
          <input
            id="snap-warning-slider"
            type="range"
            min={40}
            max={180}
            step={5}
            value={params.snapWarningM}
            onChange={(e) => onParamsChange({ snapWarningM: Number(e.target.value) })}
            className="range-fill w-full"
            style={{ "--fill": `${((params.snapWarningM - 40) / (180 - 40)) * 100}%` } as React.CSSProperties}
          />
        </div>
      </div>
    </section>
  );
};
