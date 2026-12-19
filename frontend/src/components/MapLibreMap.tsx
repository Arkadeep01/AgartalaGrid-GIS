import { useEffect, useState } from 'react';
import { cellToBoundary } from 'h3-js';
import { Map, MapControls, MapPopup, useMap } from '@/components/ui/map';
import type { AmenityCategory, H3BlockEvaluated, LayerKey, MetricKey } from '../types/gis';
import { getChoroplethFill, getMetricLabel, getMetricValue, isTimeMetric, getAreaLabel, formatScore } from '../utils/walkability';
import { fetchBoundary, fetchAmenities } from '../services/api';
import type { ApiBoundary } from '../types/gis';

// Basemap: pinned to the light Carto Positron basemap (white theme).
const BASEMAP_STYLE_URL = "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";
const MAP_STYLES = { light: BASEMAP_STYLE_URL, dark: BASEMAP_STYLE_URL };

interface Props {
  blocks: H3BlockEvaluated[];
  selectedBlockId: string;
  onSelectBlock: (id: string) => void;
  selectedMetric: MetricKey;
  layers: Record<LayerKey, boolean>;
  maxWalkM: number;
  walkSpeedMps: number;
  snapWarningM: number;
  hideHighSnapBlocks: boolean;
}

const CATEGORY_COLORS: Record<AmenityCategory, string> = {
  transit: '#0284C7', healthcare: '#DC2626', schools: '#7C3AED', parks: '#16A34A',
};
const CATS: AmenityCategory[] = ['transit', 'healthcare', 'schools', 'parks'];

function Layers({ blocks, selectedMetric, maxWalkM, walkSpeedMps, selectedBlockId, hideHighSnapBlocks, onSelectBlock, layers, boundary }: Omit<Props,'snapWarningM'> & { boundary: ApiBoundary | null }) {
  const { map, isLoaded } = useMap();
  const [amenityGeo, setAmenityGeo] = useState<Record<string, any>>({});
  const [popup, setPopup] = useState<{lng:number; lat:number; name:string; type:string} | null>(null);
  const [hoverBlock, setHoverBlock] = useState<{h3_index:string; name:string; score:number; lat:number; lng:number} | null>(null);
  const [hoverPos, setHoverPos] = useState<{x:number; y:number} | null>(null);
  const maxWalkMin = maxWalkM / Math.max(0.3, walkSpeedMps) / 60;

  useEffect(() => {
    for (const cat of CATS) {
      if (layers[cat] && !amenityGeo[cat]) {
        fetchAmenities(cat).then((feats) => setAmenityGeo((p) => ({ ...p, [cat]: { type: 'FeatureCollection', features: feats as any } }))).catch(() => {});
      }
    }
  }, [layers, amenityGeo]);

  useEffect(() => {
    if (!map || !isLoaded) return;
    if (!map.getSource('boundary')) {
      map.addSource('boundary', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } as any });
    }
    (map.getSource('boundary') as any)?.setData(boundary ?? { type: 'FeatureCollection', features: [] });
    const coords = (boundary?.features?.[0]?.geometry as any)?.coordinates?.[0] as number[][] | undefined;
    if (coords?.length) {
      let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
      for (const [x,y] of coords) { if(x<minX)minX=x; if(y<minY)minY=y; if(x>maxX)maxX=x; if(y>maxY)maxY=y; }
      map.fitBounds([[minX,minY],[maxX,maxY]], { padding: 40, maxZoom: 13, duration: 0 });
    }
  }, [map, isLoaded, boundary]);

  useEffect(() => {
    if (!map || !isLoaded) return;
    const features = blocks.filter(b => !(hideHighSnapBlocks && b.exceedsSnapWarning)).map((b) => {
      const hex = cellToBoundary(b.h3_index, true) as [number, number][];
      const metricVal = getMetricValue(b, selectedMetric);
      return { type:'Feature' as const, properties:{ h3_index:b.h3_index, fill:getChoroplethFill(metricVal, selectedMetric, maxWalkMin), exceeds:b.exceedsSnapWarning }, geometry:{ type:'Polygon' as const, coordinates:[hex] } };
    });
    const data = { type:'FeatureCollection' as const, features };
    if (!map.getSource('h3-hex')) {
      map.addSource('h3-hex', { type:'geojson', data: data as any });
      map.addLayer({ id:'h3-fill', type:'fill', source:'h3-hex', paint:{ 'fill-color':['get','fill'] as any, 'fill-opacity':0.55 } });
      map.addLayer({ id:'h3-outline', type:'line', source:'h3-hex', paint:{ 'line-color':'#FFFFFF', 'line-width':1, 'line-opacity':0.88 } });
      map.on('click', 'h3-fill', (e:any) => { const id = e.features?.[0]?.properties?.h3_index; if (id) onSelectBlock(String(id)); });
      map.on('mouseenter', 'h3-fill', (e:any) => {
        const f = e.features?.[0];
        const id = f?.properties?.h3_index;
        const b = blocks.find((blk) => blk.h3_index === id);
        if (b && e.lngLat) {
          setHoverBlock({
            h3_index: id,
            name: getAreaLabel(b),
            score: b.walkability_score,
            lat: e.lngLat.lat,
            lng: e.lngLat.lng,
          });
        }
        (map.getCanvas() as HTMLCanvasElement).style.cursor = 'pointer';
      });
      map.on('mousemove', 'h3-fill', (e:any) => {
        if (hoverBlock && e.lngLat && map) {
          const p = map.project(e.lngLat);
          setHoverPos({ x: p.x, y: p.y });
          setHoverBlock((prev) => prev && { ...prev, lat: e.lngLat.lat, lng: e.lngLat.lng });
        }
      });
      map.on('mouseleave', 'h3-fill', () => {
        setHoverBlock(null);
        (map.getCanvas() as HTMLCanvasElement).style.cursor = '';
      });
    } else {
      (map.getSource('h3-hex') as any).setData(data);
    }
    if (map.getLayer('h3-outline')) {
      map.setPaintProperty('h3-outline', 'line-color', ['case',['==',['get','h3_index'], selectedBlockId], '#0F172A', ['==',['get','exceeds'], true], '#9A3412', '#FFFFFF'] as any);
      map.setPaintProperty('h3-outline', 'line-width', ['case',['==',['get','h3_index'], selectedBlockId], 3, ['==',['get','exceeds'], true], 1.15, 1] as any);
    }
    if (!map.getLayer('boundary-line')) {
      map.addLayer({ id: 'boundary-line', type: 'line', source: 'boundary', paint: { 'line-color': '#0F172A', 'line-width': 1.2 } });
    }
    if (map.getLayer('boundary-line')) {
      map.setLayoutProperty('boundary-line', 'visibility', layers?.agartala_boundary ? 'visible' : 'none');
    }
  }, [map, isLoaded, blocks, selectedMetric, maxWalkMin, selectedBlockId, hideHighSnapBlocks, onSelectBlock, layers]);

  useEffect(() => {
    if (!map || !isLoaded) return;
    const activeCats = CATS.filter(c => layers[c]);
    const isSingle = activeCats.length === 1;
    for (const cat of CATS) {
      const srcId = `amenity-${cat}`;
      if (!map.getSource(srcId)) {
        map.addSource(srcId, { type:'geojson', data:{ type:'FeatureCollection', features:[] } as any });
        map.addLayer({ id:srcId, type:'circle', source:srcId, paint:{ 'circle-radius':4.2, 'circle-color': CATEGORY_COLORS[cat], 'circle-stroke-color':'#FFFFFF', 'circle-stroke-width':1.5 } });
        map.on('click', srcId, (e:any) => {
          const f = e.features?.[0]; if (!f) return;
          const p = f.properties || {};
          const [lng, lat] = (f.geometry?.coordinates as number[]) || [e.lngLat.lng, e.lngLat.lat];
          setPopup({ lng, lat, name: p.name || cat, type: p.amenity || p.leisure || p.highway || cat });
        });
      }
      const geo = amenityGeo[cat] ?? { type:'FeatureCollection', features:[] };
      (map.getSource(srcId) as any)?.setData(layers[cat] ? geo : { type:'FeatureCollection', features:[] });
      if (map.getLayer(srcId)) {
        map.setPaintProperty(srcId, 'circle-radius', isSingle && layers[cat] ? 8 : 4.2);
        map.setLayoutProperty(srcId, 'visibility', layers[cat] ? 'visible' : 'none');
      }
    }
  }, [map, isLoaded, layers, amenityGeo]);

  return (
    <>
      {popup ? (
        <MapPopup longitude={popup.lng} latitude={popup.lat} onClose={() => setPopup(null)} closeButton>
          <div className="text-xs text-[#0F172A]"><div className="font-semibold">{popup.name}</div><div className="text-[#64748B]">Type: {popup.type}</div></div>
        </MapPopup>
      ) : null}
      {hoverBlock && hoverPos ? (
        <div
          className="pointer-events-none absolute bg-white border border-[#E2E8F0] rounded px-2 py-1 text-xs shadow-lg z-50"
          style={{
            left: hoverPos.x + 10,
            top: hoverPos.y - 28,
            minWidth: '120px',
          }}
        >
          <div className="font-semibold text-[#0F172A]">{hoverBlock.name}</div>
          <div className="text-[#64748B]">{formatScore(hoverBlock.score)} / 100</div>
        </div>
      ) : null}
    </>
  );
}

export const MapLibreMap = ({ blocks, selectedBlockId, onSelectBlock, selectedMetric, layers, maxWalkM, walkSpeedMps, snapWarningM, hideHighSnapBlocks }: Props) => {
  const [boundary, setBoundary] = useState<ApiBoundary | null>(null);
  const maxWalkMin = maxWalkM / Math.max(0.3, walkSpeedMps) / 60;
  const timeMode = isTimeMetric(selectedMetric);
  useEffect(() => { fetchBoundary().then(setBoundary).catch(() => {}); }, []);

  const boundaryName = boundary?.features?.[0]?.properties?.name as string | undefined;
  const boundaryArea = boundary?.features?.[0]?.properties?.area_km2 as number | undefined;

  return (
    <div className="relative w-full h-[420px] sm:h-[490px] lg:h-[545px] bg-[#FFFDFB] border border-[#E2E8F0] rounded-xl overflow-hidden select-none" data-testid="agartala-map-container">
      <Map center={[91.2868, 23.8315]} zoom={12.65} minZoom={11.2} maxZoom={15.8} styles={MAP_STYLES as any} theme="light">
        <MapControls position="top-right" showZoom showCompass={false} showLocate={false} showFullscreen={false} />
        <Layers blocks={blocks} selectedMetric={selectedMetric} maxWalkM={maxWalkM} walkSpeedMps={walkSpeedMps} selectedBlockId={selectedBlockId} hideHighSnapBlocks={hideHighSnapBlocks} onSelectBlock={onSelectBlock} layers={layers} boundary={boundary} />
      </Map>

      <div className="pointer-events-none absolute top-3 left-3 bg-white/95 backdrop-blur-xs border border-[#E2E8F0] rounded-lg px-3 py-1.5">
        {boundaryName ? (
          <>
            <p className="text-[11px] font-mono text-[#64748B]">{boundaryName}</p>
            <p className="text-xs font-semibold text-[#0F172A]">{getMetricLabel(selectedMetric)}</p>
            {boundaryArea !== undefined && (
              <p className="text-[10px] text-[#475569] mt-0.5 leading-snug">
                {boundaryArea} km² · digitized from AMC ward map (published area ≈ 76 km²)
              </p>
            )}
          </>
        ) : (
          <>
            <p className="text-[11px] font-mono text-[#64748B]">EPSG:4326 boundary</p>
            <p className="text-xs font-semibold text-[#0F172A]">{getMetricLabel(selectedMetric)}</p>
          </>
        )}
      </div>

      <div className="pointer-events-none absolute bottom-3 left-3 bg-white/95 border border-[#E2E8F0] rounded-lg px-3 py-2 space-y-1.5 max-w-[280px]">
        <div className="flex items-center justify-between text-[11px] font-medium text-[#0F172A]">
          <span>{timeMode ? 'Walk Time' : 'Score Ramp'}</span>
          <span className="font-mono text-[#64748B]">{timeMode ? `0 - ${maxWalkMin.toFixed(1)} min` : '0 - 100'}</span>
        </div>
        <div className="h-2 w-48 rounded-full" style={{ background: timeMode ? 'linear-gradient(90deg, #C2410C 0%, #F97316 35%, #FDBA74 70%, #FFF3E8 100%)' : 'linear-gradient(90deg, #FFF3E8 0%, #FED7AA 25%, #FDBA74 50%, #F97316 75%, #C2410C 100%)' }} />
        <div className="flex items-center justify-between text-[10px] font-mono text-[#64748B]">
          <span>{timeMode ? 'Faster (0m)' : 'Low (0)'}</span>
          <span>{timeMode ? `Max (${maxWalkMin.toFixed(1)}m)` : 'Peak (100)'}</span>
        </div>
      </div>
    </div>
  );
};
