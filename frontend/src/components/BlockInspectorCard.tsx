import React, { useMemo, useState } from 'react';
import { AlertTriangle, Check, Copy } from 'lucide-react';
import type { AmenityCategory, H3BlockEvaluated } from '../types/gis';
import { formatDistanceM, formatScore, formatWalkMin, getAreaLabel } from '../utils/walkability';

interface BlockInspectorCardProps {
  blocks: H3BlockEvaluated[];
  selectedBlock: H3BlockEvaluated;
  onSelectBlock: (h3Index: string) => void;
  snapWarningM: number;
  maxWalkM: number;
}

const CATEGORY_ROWS: Array<{ key: AmenityCategory; label: string; dotColor: string }> = [
  { key: 'transit', label: 'Transit', dotColor: '#0284C7' },
  { key: 'healthcare', label: 'Healthcare', dotColor: '#DC2626' },
  { key: 'schools', label: 'Schools', dotColor: '#7C3AED' },
  { key: 'parks', label: 'Parks', dotColor: '#16A34A' },
];

export const BlockInspectorCard: React.FC<BlockInspectorCardProps> = ({
  blocks,
  selectedBlock,
  onSelectBlock,
  snapWarningM,
  maxWalkM,
}) => {
  const [copied, setCopied] = useState(false);

  // Representative presets so users can jump straight to core, edge/low-reach, or high-snap blocks
  const presets = useMemo(() => {
    const sortedByScore = [...blocks].sort((a, b) => b.walkability_score - a.walkability_score);
    const highest = sortedByScore[0];
    const lowest = sortedByScore[sortedByScore.length - 1];
    const highestSnap = [...blocks].sort((a, b) => b.centroid_snap_m - a.centroid_snap_m)[0];
    return { highest, lowest, highestSnap };
  }, [blocks]);

  const sortedBlocks = useMemo(
    () =>
      [...blocks].sort(
        (a, b) =>
          (a.locality ?? '').localeCompare(b.locality ?? '') ||
          a.h3_index.localeCompare(b.h3_index)
      ),
    [blocks]
  );

  const handleCopy = () => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(selectedBlock.h3_index).catch(() => {});
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <aside
      aria-label="Selected H3 block inspector"
      className="bg-white border border-[#E2E8F0] rounded-xl p-3.5 flex flex-col gap-3 h-full"
      data-testid="block-inspector-card"
    >
      {/* Quick Jump & H3 Selector */}
      <div className="space-y-1.5 pb-2.5 border-b border-[#E2E8F0]">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="inspector-block-select"
            className="text-xs font-semibold text-[#0F172A]"
          >
            Block Inspector
          </label>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => presets.highest && onSelectBlock(presets.highest.h3_index)}
              className="px-2 py-0.5 rounded text-[11px] font-medium bg-[#FFF8F3] border border-[#FED7AA] text-[#EA580C] hover:bg-[#FFEDD5] cursor-pointer"
            >
              Peak
            </button>
            <button
              type="button"
              onClick={() => presets.lowest && onSelectBlock(presets.lowest.h3_index)}
              className="px-2 py-0.5 rounded text-[11px] font-medium bg-white border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A] cursor-pointer"
            >
              Edge
            </button>
            <button
              type="button"
              onClick={() => presets.highestSnap && onSelectBlock(presets.highestSnap.h3_index)}
              className="px-2 py-0.5 rounded text-[11px] font-medium bg-white border border-[#E2E8F0] text-[#475569] hover:text-[#0F172A] cursor-pointer"
            >
              Max Snap
            </button>
          </div>
        </div>

        <select
          id="inspector-block-select"
          value={selectedBlock.h3_index}
          onChange={(e) => onSelectBlock(e.target.value)}
          className="w-full h-8 px-2.5 rounded-lg border border-[#E2E8F0] bg-[#FFF8F3] text-xs font-mono text-[#0F172A] focus-visible:outline-2 focus-visible:outline-[#F97316] cursor-pointer"
        >
          {sortedBlocks.map((b) => {
            const label = getAreaLabel(b);
            const shortIdx = b.h3_index.slice(0, 7);
            return (
              <option key={b.h3_index} value={b.h3_index}>
                {label} · {shortIdx}
              </option>
            );
          })}
        </select>
      </div>

      {/* Selected Area Label & Resolution */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[#64748B]">h3_res</span>
          <span className="text-[11px] font-mono text-[#475569]">
            <strong className="text-[#0F172A]">{selectedBlock.h3_res}</strong>
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span
            className="font-mono text-sm font-semibold text-[#0F172A] tracking-tight"
            data-testid="inspector-h3-index"
          >
            {getAreaLabel(selectedBlock)}
          </span>
          <button
            type="button"
            onClick={handleCopy}
            aria-label={`Copy H3 index ${selectedBlock.h3_index}`}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E2E8F0] text-[11px] text-[#475569] hover:text-[#EA580C] hover:border-[#F97316] cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3 h-3 text-[#16A34A]" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3 h-3" aria-hidden="true" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>

        <p className="text-xs text-[#475569] tabular-nums">
          {[
            selectedBlock.zone,
            selectedBlock.h3_index,
            `${selectedBlock.centroid[1].toFixed(4)}° N`,
            `${selectedBlock.centroid[0].toFixed(4)}° E`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>

      {/* Composite Walkability Score + Centroid Snap Summary */}
      <div className="grid grid-cols-2 gap-3 py-2 border-y border-[#E2E8F0]">
        <div>
          <p className="text-[11px] font-medium text-[#64748B]">walkability_score</p>
          <div className="mt-1 flex items-baseline gap-1">
            <span
              className="font-mono text-2xl font-semibold text-[#EA580C] tabular-nums"
              data-testid="inspector-walkability-score"
            >
              {formatScore(selectedBlock.walkability_score)}
            </span>
            <span className="text-xs text-[#64748B]">/ 100</span>
          </div>
          <div className="mt-1.5 h-1.5 w-full rounded-full bg-[#F1F5F9] overflow-hidden">
            <div
              className="h-full bg-[#F97316] rounded-full transition-all duration-150"
              style={{ width: `${Math.min(100, Math.max(0, selectedBlock.walkability_score))}%` }}
            />
          </div>
        </div>

        <div>
          <p className="text-[11px] font-medium text-[#64748B]">centroid_snap_m</p>
          <div className="mt-1 flex items-baseline gap-1">
            <span
              className={`font-mono text-2xl font-semibold tabular-nums ${
                selectedBlock.exceedsSnapWarning ? 'text-[#EA580C]' : 'text-[#0F172A]'
              }`}
              data-testid="inspector-snap-distance"
            >
              {selectedBlock.centroid_snap_m.toFixed(1)}
            </span>
            <span className="text-xs text-[#64748B]">m</span>
          </div>
          <p className="mt-1 text-[11px] text-[#64748B] tabular-nums">
            {selectedBlock.exceedsSnapWarning
              ? `Exceeds ${snapWarningM} m limit`
              : `Within ${snapWarningM} m limit`}
          </p>
        </div>
      </div>

      {/* Far-from-network warning callout when triggered */}
      {selectedBlock.exceedsSnapWarning && (
        <div
          className="flex items-start gap-2 px-3 py-2 rounded-lg bg-[#FFF8F3] border border-[#FED7AA] text-xs text-[#9A3412]"
          role="status"
          data-testid="inspector-snap-warning"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#EA580C]" aria-hidden="true" />
          <span>
            Far-from-network block ({selectedBlock.centroid_snap_m.toFixed(1)} m snap &gt;{' '}
            {snapWarningM} m threshold). Walk distances reflect street access penalty.
          </span>
        </div>
      )}

      {/* 4-Row Amenity Breakdown */}
      <div className="space-y-2.5 flex-1">
        <div className="flex items-center justify-between text-xs">
          <h2 className="font-display font-semibold text-[#0F172A]">
            4-Category Amenity Breakdown
          </h2>
          <span className="text-[11px] font-mono text-[#64748B]">≤ {maxWalkM} m</span>
        </div>

        <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-lg">
          {CATEGORY_ROWS.map((row) => {
            const cat = selectedBlock.categories[row.key];
            const unreachable = cat.walk_m === null || cat.walk_min === null;
            return (
              <div
                key={row.key}
                className="px-3 py-2 space-y-1"
                data-testid={`inspector-row-${row.key}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2 h-2 rounded-xs shrink-0"
                      style={{ backgroundColor: row.dotColor }}
                      aria-hidden="true"
                    />
                    <span className="text-xs font-semibold text-[#0F172A]">{row.label}</span>
                    <span className="text-[11px] font-mono text-[#64748B] tabular-nums">
                      ({cat.count} {cat.count === 1 ? 'site' : 'sites'})
                    </span>
                  </div>
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums ${
                      unreachable ? 'text-[#64748B]' : 'text-[#EA580C]'
                    }`}
                  >
                    {formatScore(cat.score)} / 100
                  </span>
                </div>

                <div className="flex items-center justify-between text-[11px] tabular-nums">
                  <span className="text-[#475569] truncate pr-2">
                    {unreachable
                      ? `No facility within ${maxWalkM} m`
                      : cat.nearest_name ?? 'Nearest facility'}
                  </span>
                  <div className="flex items-center gap-2 shrink-0 font-mono">
                    <span
                      className={
                        unreachable ? 'text-[#94A3B8] italic' : 'text-[#0F172A] font-medium'
                      }
                    >
                      {formatDistanceM(cat.walk_m)}
                    </span>
                    <span className="text-[#CBD5E1]" aria-hidden="true">
                      ·
                    </span>
                    <span
                      className={
                        unreachable ? 'text-[#94A3B8] italic' : 'text-[#0F172A] font-medium'
                      }
                    >
                      {formatWalkMin(cat.walk_min)}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
};
