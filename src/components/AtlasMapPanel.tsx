import { Compass, Crosshair, Globe2, Loader2, MapPin, Navigation, Swords } from 'lucide-react';
import { memo, useEffect, useMemo, useState } from 'react';
import {
  ATLAS_GEO_VIEWPORTS,
  buildAtlasGeoDataset,
  decodeTopologyToSvgPaths,
  loadAtlasTopology,
  projectLonLat,
  type AtlasGeoPlaceNode,
  type AtlasGeoViewportId,
  type TopoJsonTopology,
} from '../engine/geo/atlasGeo';
import type {
  BranchDefinition,
  CampaignPackRegistryEntry,
  EnrichedEvent,
} from '../types/timeline';

export type AtlasMapVariant = 'dossier' | 'minimap' | 'campaign';

interface AtlasMapPanelProps {
  events: EnrichedEvent[];
  branches?: BranchDefinition[];
  focusYear?: number;
  activeCampaignPack?: CampaignPackRegistryEntry | null;
  variant?: AtlasMapVariant;
  title?: string;
  selectedEventId?: string | null;
  onSelectEvent?: (eventId: string) => void;
}

const VIEWPORT_ORDER: AtlasGeoViewportId[] = [
  'rus_europe',
  'ww1_europe',
  'eurasia',
  'global',
];

function formatCoordPair(lon: number, lat: number): string {
  const ns = lat >= 0 ? 'с. ш.' : 'ю. ш.';
  const ew = lon >= 0 ? 'в. д.' : 'з. д.';
  return `${Math.abs(lat).toFixed(1)}° ${ns}, ${Math.abs(lon).toFixed(1)}° ${ew}`;
}

function buildQuadraticArcPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): string {
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return '';
  const curveOffset = Math.min(48, Math.max(12, dist * 0.18));
  const nx = -dy / dist;
  const ny = dx / dist;
  const cx = Math.round((mx + nx * curveOffset) * 10) / 10;
  const cy = Math.round((my + ny * curveOffset) * 10) / 10;
  return `M${x1},${y1} Q${cx},${cy} ${x2},${y2}`;
}

export const AtlasMapPanel = memo(function AtlasMapPanel({
  events,
  branches = [],
  focusYear,
  activeCampaignPack = null,
  variant = 'dossier',
  title,
  selectedEventId = null,
  onSelectEvent,
}: AtlasMapPanelProps) {
  const [topology, setTopology] = useState<TopoJsonTopology | null>(null);
  const [isLoadingTopo, setIsLoadingTopo] = useState(true);
  const [topoError, setTopoError] = useState(false);

  const dataset = useMemo(
    () =>
      buildAtlasGeoDataset({
        events,
        branches,
        focusYear,
        activeCampaignPack,
      }),
    [events, branches, focusYear, activeCampaignPack],
  );

  const [manualViewport, setManualViewport] = useState<AtlasGeoViewportId | null>(null);
  const activeViewportId = manualViewport ?? dataset.recommendedViewport;
  const activeViewport = ATLAS_GEO_VIEWPORTS[activeViewportId];

  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setIsLoadingTopo(true);
    setTopoError(false);

    void loadAtlasTopology().then((loaded) => {
      if (cancelled) return;
      if (!loaded) {
        setTopoError(true);
      } else {
        setTopology(loaded);
      }
      setIsLoadingTopo(false);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (dataset.places.length === 0) {
      setSelectedPlaceId(null);
      return;
    }
    if (selectedEventId) {
      const match = dataset.places.find((pl) =>
        pl.events.some((ev) => ev.id === selectedEventId),
      );
      if (match) {
        setSelectedPlaceId(match.placeId);
        return;
      }
    }
    setSelectedPlaceId((prev) => {
      if (prev && dataset.places.some((pl) => pl.placeId === prev)) return prev;
      return dataset.places[0].placeId;
    });
  }, [dataset.places, selectedEventId]);

  const projectedGeo = useMemo(() => {
    if (!topology) return null;
    return decodeTopologyToSvgPaths(topology, activeViewport);
  }, [topology, activeViewport]);

  const activePlace: AtlasGeoPlaceNode | null = useMemo(() => {
    if (dataset.places.length === 0) return null;
    if (selectedPlaceId) {
      return dataset.places.find((p) => p.placeId === selectedPlaceId) ?? dataset.places[0];
    }
    return dataset.places[0];
  }, [dataset.places, selectedPlaceId]);

  const projectedMarkers = useMemo(() => {
    return dataset.places.map((pl) => {
      const [x, y] = projectLonLat(pl.lon, pl.lat, activeViewport);
      const inBounds =
        x >= -12 &&
        x <= activeViewport.width + 12 &&
        y >= -12 &&
        y <= activeViewport.height + 12;
      const radius = pl.isCentroidFallback
        ? 4.2
        : Math.min(9.5, 4.4 + Math.sqrt(pl.totalEvents) * 1.15);
      return {
        place: pl,
        x,
        y,
        inBounds,
        radius,
      };
    });
  }, [dataset.places, activeViewport]);

  const projectedArcs = useMemo(() => {
    return dataset.arcs
      .map((arc) => {
        const [x1, y1] = projectLonLat(arc.fromCoords[0], arc.fromCoords[1], activeViewport);
        const [x2, y2] = projectLonLat(arc.toCoords[0], arc.toCoords[1], activeViewport);
        const d = buildQuadraticArcPath(x1, y1, x2, y2);
        return d ? { arc, d } : null;
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }, [dataset.arcs, activeViewport]);

  const isMinimap = variant === 'minimap';
  const headingText =
    title ||
    (variant === 'campaign'
      ? 'Театры и узлы кампании'
      : variant === 'minimap'
        ? 'Географический контекст'
        : 'Пространственный атлас событий');

  return (
    <section
      aria-label={headingText}
      className="rounded-xl border border-slate-800/90 bg-[#050811] overflow-hidden"
    >
      {/* Компактная шапка карты с выбором масштаба */}
      <div className="px-3.5 py-2.5 border-b border-slate-800/80 bg-[#070d1b]/95 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex flex-wrap items-center gap-2 text-xs font-mono">
          {variant === 'campaign' ? (
            <Swords className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          ) : (
            <Compass className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          )}
          <span className="font-semibold text-slate-200">{headingText}</span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="text-slate-400 tabular-nums">
            узлов: {dataset.places.length} · привязано: {dataset.mappedEventsCount}/{dataset.totalInputEvents}
          </span>
        </div>

        <div
          role="group"
          aria-label="Географический масштаб карты"
          className="inline-flex items-center rounded-lg border border-slate-800 bg-[#050811] p-0.5 text-[11px] font-mono"
        >
          {VIEWPORT_ORDER.map((vpId) => {
            const vp = ATLAS_GEO_VIEWPORTS[vpId];
            const isSelected = activeViewportId === vpId;
            return (
              <button
                key={vpId}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setManualViewport(vpId)}
                className={`px-2 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  isSelected
                    ? 'bg-amber-500/20 text-amber-200 font-semibold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title={vp.label}
              >
                {vp.shortLabel}
              </button>
            );
          })}
        </div>
      </div>

      <div className={isMinimap ? 'flex flex-col' : 'grid grid-cols-1 lg:grid-cols-12'}>
        {/* Векторный SVG-холст (TopoJSON без внешних запросов) */}
        <div
          className={`relative bg-[#050811] ${
            isMinimap ? 'w-full' : 'lg:col-span-7 border-b lg:border-b-0 lg:border-r border-slate-800/80'
          }`}
        >
          {isLoadingTopo ? (
            <div className="aspect-[720/410] flex items-center justify-center gap-2 text-xs font-mono text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
              <span>Загрузка векторной подосновы…</span>
            </div>
          ) : topoError || !projectedGeo ? (
            <div className="aspect-[720/410] flex flex-col items-center justify-center gap-1.5 px-4 text-center text-xs font-mono text-slate-400">
              <Globe2 className="w-5 h-5 text-slate-500" />
              <span>Локальный TopoJSON недоступен — показан индекс координат.</span>
            </div>
          ) : (
            <svg
              viewBox={`0 0 ${activeViewport.width} ${activeViewport.height}`}
              role="img"
              aria-label={`${headingText} — ${activeViewport.label}`}
              className={`w-full block select-none ${isMinimap ? 'max-h-[210px]' : 'max-h-[340px]'}`}
            >
              {/* Океаническая подложка */}
              <rect
                x={0}
                y={0}
                width={activeViewport.width}
                height={activeViewport.height}
                fill="#050811"
              />

              {/* Координатная сетка */}
              <g aria-hidden="true">
                {projectedGeo.graticulePaths.map((d, idx) => (
                  <path
                    key={`grat-${idx}`}
                    d={d}
                    fill="none"
                    stroke="#0f172a"
                    strokeWidth={0.75}
                    strokeDasharray="2 4"
                  />
                ))}
              </g>

              {/* Суша (Евразия, Европа, острова, Америка) */}
              <g aria-hidden="true">
                {projectedGeo.landPaths.map((d, idx) => (
                  <path
                    key={`land-${idx}`}
                    d={d}
                    fill="#070d1b"
                    stroke="#1e293b"
                    strokeWidth={0.9}
                    strokeLinejoin="round"
                  />
                ))}
              </g>

              {/* Внутренние моря и озёра */}
              <g aria-hidden="true">
                {projectedGeo.waterPaths.map((d, idx) => (
                  <path
                    key={`water-${idx}`}
                    d={d}
                    fill="#050811"
                    stroke="#1e293b"
                    strokeWidth={0.7}
                    strokeLinejoin="round"
                  />
                ))}
              </g>

              {/* Основные исторические речные артерии */}
              <g aria-hidden="true">
                {projectedGeo.riverPaths.map((d, idx) => (
                  <path
                    key={`river-${idx}`}
                    d={d}
                    fill="none"
                    stroke="#162544"
                    strokeWidth={1.15}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}
              </g>

              {/* Дуги причинно-следственных и оперативных связей */}
              <g aria-hidden="true">
                {projectedArcs.map(({ arc, d }) => (
                  <path
                    key={arc.id}
                    d={d}
                    fill="none"
                    stroke={arc.kind === 'campaign' ? '#34d399' : '#f59e0b'}
                    strokeOpacity={arc.kind === 'campaign' ? 0.52 : 0.4}
                    strokeWidth={Math.min(2.6, 1.0 + arc.weight * 0.35)}
                    strokeDasharray={arc.kind === 'campaign' ? '4 3' : undefined}
                  />
                ))}
              </g>

              {/* Маркеры исторических центров */}
              <g>
                {projectedMarkers
                  .filter((item) => item.inBounds)
                  .map(({ place, x, y, radius }) => {
                    const isSelected = activePlace?.placeId === place.placeId;
                    const isHighlightedByEvent =
                      Boolean(selectedEventId) &&
                      place.events.some((ev) => ev.id === selectedEventId);
                    const hasCampaign = place.campaignEvents > 0;
                    const markerFill = hasCampaign
                      ? '#34d399'
                      : place.isCentroidFallback
                        ? '#38bdf8'
                        : '#fbbf24';
                    const showLabel =
                      isSelected ||
                      isHighlightedByEvent ||
                      (!isMinimap && (radius >= 6.0 || dataset.places.length <= 10));

                    return (
                      <g
                        key={place.placeId}
                        role="button"
                        tabIndex={0}
                        aria-label={`${place.name}: событий ${place.totalEvents}`}
                        onClick={() => setSelectedPlaceId(place.placeId)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedPlaceId(place.placeId);
                          }
                        }}
                        className="cursor-pointer focus:outline-none"
                      >
                        {(isSelected || isHighlightedByEvent) && (
                          <circle
                            cx={x}
                            cy={y}
                            r={radius + 5.5}
                            fill="none"
                            stroke={hasCampaign ? '#34d399' : '#fbbf24'}
                            strokeOpacity={0.55}
                            strokeWidth={1.25}
                          />
                        )}
                        <circle
                          cx={x}
                          cy={y}
                          r={radius}
                          fill={markerFill}
                          fillOpacity={place.isCentroidFallback ? 0.45 : 0.88}
                          stroke="#050811"
                          strokeWidth={1.35}
                        />
                        {showLabel && (
                          <text
                            x={x + radius + 4}
                            y={y + 3}
                            fill={isSelected ? '#fde68a' : '#cbd5e1'}
                            fontSize={isMinimap ? 10.5 : 10}
                            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                          >
                            {place.name}
                          </text>
                        )}
                      </g>
                    );
                  })}
              </g>
            </svg>
          )}

          {/* Легенда внизу холста */}
          <div className="px-3 py-1.5 border-t border-slate-800/70 bg-[#070d1b]/90 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                <span>Центр событий</span>
              </span>
              {dataset.places.some((p) => p.campaignEvents > 0) && (
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                  <span>Фронт / операция</span>
                </span>
              )}
              {dataset.places.some((p) => p.isCentroidFallback) && (
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="w-2 h-2 rounded-full bg-sky-400/75 shrink-0" />
                  <span>Центр региона</span>
                </span>
              )}
            </div>
            <span className="text-slate-500 tabular-nums">
              {activeViewport.label}
            </span>
          </div>
        </div>

        {/* Боковой или нижний инспектор выбранного места и перечень центров */}
        <div
          className={`p-3.5 bg-[#070d1b]/75 space-y-3 ${
            isMinimap ? 'border-t border-slate-800/80' : 'lg:col-span-5'
          }`}
        >
          {activePlace ? (
            <>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-mono text-amber-300 font-semibold">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {activePlace.name}
                      {activePlace.name !== activePlace.canonicalName
                        ? ` (${activePlace.canonicalName})`
                        : ''}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-400 mt-0.5 tabular-nums">
                    {formatCoordPair(activePlace.lon, activePlace.lat)} · событий:{' '}
                    {activePlace.totalEvents}
                    {activePlace.isCentroidFallback ? ' · региональная привязка' : ''}
                  </div>
                </div>
              </div>

              {/* События в выбранной точке */}
              <div
                className={`divide-y divide-slate-800/70 ${
                  isMinimap ? 'max-h-36 overflow-y-auto' : 'max-h-48 overflow-y-auto'
                }`}
              >
                {activePlace.events.slice(0, isMinimap ? 5 : 10).map((ev) => (
                  <div key={ev.id} className="py-1.5 first:pt-0 last:pb-0">
                    {onSelectEvent ? (
                      <button
                        type="button"
                        onClick={() => onSelectEvent(ev.id)}
                        className="w-full text-left text-xs text-slate-200 hover:text-amber-200 transition-colors cursor-pointer group"
                      >
                        <div className="flex flex-wrap items-baseline gap-x-1.5">
                          <span className="font-mono text-[11px] text-amber-300/90 tabular-nums shrink-0">
                            {ev.period}
                          </span>
                          {ev.certaintyBadge && (
                            <span className="font-mono text-[10px] text-sky-300/90 shrink-0">
                              [{ev.certaintyBadge}]
                            </span>
                          )}
                          <span className="font-medium group-hover:underline">{ev.title}</span>
                        </div>
                        {ev.theater && (
                          <div className="text-[11px] font-mono text-emerald-300/85 mt-0.5 truncate">
                            ТВД: {ev.theater}
                          </div>
                        )}
                      </button>
                    ) : (
                      <div className="text-xs text-slate-200">
                        <span className="font-mono text-[11px] text-amber-300/90 tabular-nums mr-1.5">
                          {ev.period}
                        </span>
                        {ev.title}
                      </div>
                    )}
                  </div>
                ))}
                {activePlace.events.length > (isMinimap ? 5 : 10) && (
                  <div className="pt-1.5 text-[11px] font-mono text-slate-400 tabular-nums">
                    И ещё событий: {activePlace.events.length - (isMinimap ? 5 : 10)}
                  </div>
                )}
              </div>

              {/* Быстрое переключение по топ-центрам карты */}
              {dataset.places.length > 1 && (
                <div className="pt-2.5 border-t border-slate-800/80 space-y-1.5">
                  <div className="text-[11px] font-mono text-slate-400 flex items-center gap-1.5">
                    <Navigation className="w-3 h-3 text-amber-400/80 shrink-0" />
                    <span>Основные центры выборки:</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {dataset.places.slice(0, isMinimap ? 5 : 9).map((pl) => {
                      const active = pl.placeId === activePlace.placeId;
                      return (
                        <button
                          key={pl.placeId}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setSelectedPlaceId(pl.placeId)}
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-mono transition-colors cursor-pointer tabular-nums ${
                            active
                              ? 'bg-amber-500/20 border-amber-400/50 text-amber-200 font-semibold'
                              : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                          }`}
                        >
                          {pl.name} ({pl.totalEvents})
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="py-6 text-center text-xs font-mono text-slate-400 space-y-1.5">
              <Crosshair className="w-4 h-4 text-slate-500 mx-auto" />
              <p>Для текущей выборки не найдено точных топонимов или региональных центров.</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
});
