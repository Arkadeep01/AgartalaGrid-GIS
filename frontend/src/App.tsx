import { Suspense, lazy, useCallback, useMemo, useState } from 'react';
import { BlockInspectorCard } from './components/BlockInspectorCard';
import { ControlBar } from './components/ControlBar';
import { HeaderStrip } from './components/HeaderStrip';
import { KpiRow } from './components/KpiRow';
import { adaptH3Block } from './types/gis';
import type { ApiH3Block, H3BlockEvaluated, LayerKey, MetricKey, WalkabilityParams } from './types/gis';
import { computeKpis, evaluateBlocks } from './utils/walkability';
import { fetchH3Blocks, pingHealth } from './services/api';

const MapLibreMap = lazy(() =>
  import('./components/MapLibreMap').then((m) => ({ default: m.MapLibreMap }))
);

const DEFAULT_PARAMS: WalkabilityParams = {
  maxWalkM: 1200,
  walkSpeedMps: 1.33,
  highAccessCutoff: 60,
  snapWarningM: 80,
  hideHighSnapBlocks: false,
};

const DEFAULT_LAYERS: Record<LayerKey, boolean> = {
  agartala_boundary: true,
  transit: true,
  healthcare: true,
  schools: true,
  parks: true,
};

type AppState = 'idle' | 'loading' | 'loaded' | 'error';

export default function App() {
  const [state, setState] = useState<AppState>('loading');
  const [error, setError] = useState<string | null>(null);
  const [rawBlocks, setRawBlocks] = useState<ApiH3Block[] | null>(null);
  const [selectedMetric, setSelectedMetric] = useState<MetricKey>('walkability_score');
  const [layers, setLayers] = useState<Record<LayerKey, boolean>>(DEFAULT_LAYERS);
  const [params, setParams] = useState<WalkabilityParams>(DEFAULT_PARAMS);
  const [selectedBlockId, setSelectedBlockId] = useState<string>('');

  const load = useCallback(async () => {
    setState('loading');
    setError(null);
    try {
      const health = await pingHealth();
      if (health.status !== 'healthy') {
        throw new Error('Backend not ready');
      }
      const blocks = await fetchH3Blocks();
      setRawBlocks(blocks);
      setState('loaded');
    } catch (err) {
      setState('error');
      const apiErr = err as { status?: number; isNetworkError?: boolean; message?: string };
      const msg = apiErr.message ?? 'Failed to load data';
      if (apiErr.isNetworkError) {
        setError(
          'Cannot reach the data server. It may be waking up (free tier) or the frontend backend URL is not configured. Please retry.'
        );
      } else if (apiErr.status === 404) {
        setError('Backend endpoint not found. Please contact support.');
      } else if (apiErr.status === 500) {
        setError('Backend server error. Please retry in a moment.');
      } else if (apiErr.status === 0 && (msg.includes('timed out') || msg.includes('Network/CORS'))) {
        setError(
          'The data server may be waking up (free tier). Please retry in a moment.'
        );
      } else {
        setError(msg);
      }
    }
  }, []);

  const retry = useCallback(() => {
    load();
  }, [load]);

  // Load on mount
  useMemo(() => {
    void load();
  }, []);

  const adaptedBlocks = useMemo(() => {
    if (!rawBlocks) return [] as H3BlockEvaluated[];
    return rawBlocks.map((b) => adaptH3Block(b));
  }, [rawBlocks]);

  const evaluatedBlocks = useMemo(
    () => evaluateBlocks(adaptedBlocks, params),
    [adaptedBlocks, params]
  );

  const kpis = useMemo(
    () => computeKpis(evaluatedBlocks, params),
    [evaluatedBlocks, params]
  );

  const selectedBlock = useMemo(() => {
    if (evaluatedBlocks.length === 0) return null;
    return (
      evaluatedBlocks.find((b) => b.h3_index === selectedBlockId) ?? evaluatedBlocks[0]
    );
  }, [evaluatedBlocks, selectedBlockId]);

  const handleToggleLayer = (layer: LayerKey) => {
    setLayers((prev) => ({ ...prev, [layer]: !prev[layer] }));
  };

  const handleParamsChange = (next: Partial<WalkabilityParams>) => {
    setParams((prev) => ({ ...prev, ...next }));
  };

  const handleResetDefaults = () => {
    setSelectedMetric('walkability_score');
    setLayers(DEFAULT_LAYERS);
    setParams(DEFAULT_PARAMS);
    setSelectedBlockId(evaluatedBlocks[0]?.h3_index ?? '');
  };

  if (state === 'loading') {
    return (
      <div className="min-h-screen bg-[#FFF8F3] text-[#0F172A] flex items-center justify-center">
        <div className="text-center max-w-sm px-6">
          <p className="text-[#475569] font-mono">Loading AgartalaGrid-GIS data…</p>
          <p className="text-[#94A3B8] text-xs mt-2">If the server was idle, it may take up to a minute to wake up.</p>
        </div>
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div className="min-h-screen bg-[#FFF8F3] text-[#0F172A] flex flex-col items-center justify-center p-6 text-center">
        <h1 className="text-xl font-semibold text-[#0F172A] mb-2">Unable to load data</h1>
        <p className="text-[#475569] mb-4 max-w-xs">{error}</p>
        <button
          onClick={retry}
          className="px-4 py-2 rounded-lg bg-[#F97316] text-white text-sm font-medium hover:bg-[#EA580C]"
        >
          Retry
        </button>
      </div>
    );
  }

  if (evaluatedBlocks.length === 0) {
    return (
      <div className="min-h-screen bg-[#FFF8F3] text-[#0F172A] flex flex-col items-center justify-center p-6 text-center">
        <h1 className="text-xl font-semibold text-[#0F172A] mb-2">No data available</h1>
        <p className="text-[#475569] mb-4">The backend returned no H3 blocks.</p>
        <button
          onClick={retry}
          className="px-4 py-2 rounded-lg bg-[#F97316] text-white text-sm font-medium hover:bg-[#EA580C]"
        >
          Retry
        </button>
      </div>
    );
  }

  const initialId = (selectedBlockId || evaluatedBlocks[0]?.h3_index) ?? '';

  return (
    <div className="min-h-screen bg-[#FFF8F3] text-[#0F172A] flex flex-col">
      <HeaderStrip
        totalBlocks={kpis.totalBlocks}
        visibleBlocks={kpis.visibleBlocks}
        maxWalkM={params.maxWalkM}
        walkSpeedMps={params.walkSpeedMps}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-3 space-y-3">
        <KpiRow kpis={kpis} highAccessCutoff={params.highAccessCutoff} />

        <ControlBar
          selectedMetric={selectedMetric}
          onMetricChange={setSelectedMetric}
          layers={layers}
          onToggleLayer={handleToggleLayer}
          params={params}
          onParamsChange={handleParamsChange}
          onResetDefaults={handleResetDefaults}
          snapWarningCount={kpis.snapWarningCount}
        />

        <section
          aria-label="Agartala spatial map and block inspector"
          className="grid grid-cols-1 lg:grid-cols-10 gap-4 items-stretch"
        >
          <div className="lg:col-span-7">
            <Suspense
              fallback={
                <div className="w-full h-[420px] sm:h-[490px] lg:h-[545px] bg-[#FFFDFB] border border-[#E2E8F0] rounded-xl flex items-center justify-center">
                  <p className="text-[#475569] font-mono text-sm">Loading map...</p>
                </div>
              }
            >
              <MapLibreMap
                blocks={evaluatedBlocks}
                selectedBlockId={initialId}
                onSelectBlock={setSelectedBlockId}
                selectedMetric={selectedMetric}
                layers={layers}
                maxWalkM={params.maxWalkM}
                walkSpeedMps={params.walkSpeedMps}
                snapWarningM={params.snapWarningM}
                hideHighSnapBlocks={params.hideHighSnapBlocks}
              />
            </Suspense>
          </div>

          <div className="lg:col-span-3">
            <BlockInspectorCard
              blocks={evaluatedBlocks}
              selectedBlock={selectedBlock!}
              onSelectBlock={setSelectedBlockId}
              snapWarningM={params.snapWarningM}
              maxWalkM={params.maxWalkM}
            />
          </div>
        </section>
      </main>
    </div>
  );
}
