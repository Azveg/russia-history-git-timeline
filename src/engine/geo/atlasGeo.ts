import type {
  BranchDefinition,
  CampaignPackRegistryEntry,
  EnrichedEvent,
  MacroRegionId,
  PlaceEntityRecord,
  PlaceEntityRegistryFile,
} from '../../types/timeline';
import { formatEdtfCertaintyBadge, resolveNodeDateUncertainty } from '../calendar/jdnCalendar.ts';
import {
  type CompiledPlaceRegistry,
  compilePlaceRegistry,
  getActiveEntityRegistries,
  getPlaceHistoricalNameForYear,
  resolvePlaceEntitiesFromRegionText,
} from '../entities/entityRegistry.ts';
import { classifyEventMacroRegions, resolveEventPlaces } from '../regionFilter.ts';

// ============================================================================
// TopoJSON-типы и чистый декодер без внешних зависимостей (connect-src 'self')
// ============================================================================

export interface TopoJsonGeometry {
  type: 'Polygon' | 'MultiPolygon' | 'LineString' | 'MultiLineString' | 'GeometryCollection';
  id?: string;
  properties?: Record<string, unknown>;
  arcs?: number[] | number[][] | number[][][];
  geometries?: TopoJsonGeometry[];
}

export interface TopoJsonTopology {
  type: 'Topology';
  transform?: {
    scale: [number, number];
    translate: [number, number];
  };
  objects: Record<string, TopoJsonGeometry>;
  arcs: number[][][];
}

export type AtlasGeoViewportId = 'rus_europe' | 'ww1_europe' | 'eurasia' | 'global';

export interface AtlasGeoViewport {
  id: AtlasGeoViewportId;
  label: string;
  shortLabel: string;
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
  width: number;
  height: number;
}

export const ATLAS_GEO_VIEWPORTS: Record<AtlasGeoViewportId, AtlasGeoViewport> = {
  rus_europe: {
    id: 'rus_europe',
    label: 'Русь и Европа',
    shortLabel: 'Русь / Европа',
    minLon: -4,
    maxLon: 64,
    minLat: 36,
    maxLat: 67,
    width: 720,
    height: 410,
  },
  ww1_europe: {
    id: 'ww1_europe',
    label: 'Театры 1914–1918',
    shortLabel: 'Фронты',
    minLon: -8,
    maxLon: 54,
    minLat: 35,
    maxLat: 62,
    width: 720,
    height: 410,
  },
  eurasia: {
    id: 'eurasia',
    label: 'Вся Евразия',
    shortLabel: 'Евразия',
    minLon: 8,
    maxLon: 150,
    minLat: 24,
    maxLat: 73,
    width: 720,
    height: 410,
  },
  global: {
    id: 'global',
    label: 'Весь мир',
    shortLabel: 'Мир',
    minLon: -108,
    maxLon: 158,
    minLat: -25,
    maxLat: 75,
    width: 720,
    height: 410,
  },
};

export interface ProjectedGeoPrimitives {
  landPaths: string[];
  waterPaths: string[];
  riverPaths: string[];
  graticulePaths: string[];
}

export interface AtlasGeoEventRef {
  id: string;
  title: string;
  period: string;
  startYear: number;
  endYear: number;
  task: string;
  certaintyBadge: string | null;
  isCampaign: boolean;
  theater?: string;
}

export interface AtlasGeoPlaceNode {
  placeId: string;
  name: string;
  canonicalName: string;
  lon: number;
  lat: number;
  macroRegion: MacroRegionId;
  isCentroidFallback: boolean;
  totalEvents: number;
  campaignEvents: number;
  primaryBranchId: string;
  branchIds: string[];
  events: AtlasGeoEventRef[];
}

export interface AtlasGeoArc {
  id: string;
  fromPlaceId: string;
  toPlaceId: string;
  fromName: string;
  toName: string;
  fromCoords: [number, number];
  toCoords: [number, number];
  kind: 'causal' | 'campaign';
  weight: number;
  label: string;
}

export interface AtlasGeoTheaterCluster {
  id: MacroRegionId;
  label: string;
  count: number;
  campaignCount: number;
}

export interface AtlasGeoDataset {
  places: AtlasGeoPlaceNode[];
  arcs: AtlasGeoArc[];
  clusters: AtlasGeoTheaterCluster[];
  totalInputEvents: number;
  mappedEventsCount: number;
  unlocatedEventsCount: number;
  recommendedViewport: AtlasGeoViewportId;
}

const MACRO_REGION_FALLBACK_CENTERS: Record<
  Exclude<MacroRegionId, 'all' | 'unknown'>,
  { name: string; lon: number; lat: number }
> = {
  rus_center: { name: 'Центральная Русь', lon: 37.62, lat: 55.76 },
  rus_north_west: { name: 'Северо-Запад', lon: 30.34, lat: 59.93 },
  rus_south_caucasus: { name: 'Юг и Кавказ', lon: 36.23, lat: 47.24 },
  rus_volga_ural: { name: 'Поволжье и Урал', lon: 49.11, lat: 55.8 },
  rus_siberia_fareast: { name: 'Сибирь и Дальний Восток', lon: 82.93, lat: 55.01 },
  europe: { name: 'Европа', lon: 13.41, lat: 52.52 },
  asia_east: { name: 'Восточная Азия', lon: 116.41, lat: 39.9 },
  middle_east_africa: { name: 'Ближний Восток', lon: 28.98, lat: 41.01 },
  americas_global: { name: 'Америка / глобально', lon: -74.01, lat: 40.71 },
};

const MACRO_REGION_LABELS: Record<Exclude<MacroRegionId, 'all'>, string> = {
  rus_center: 'Центральная Русь',
  rus_north_west: 'Северо-Запад',
  rus_south_caucasus: 'Юг и Кавказ',
  rus_volga_ural: 'Поволжье и Урал',
  rus_siberia_fareast: 'Сибирь и Дальний Восток',
  europe: 'Европа',
  asia_east: 'Восточная Азия',
  middle_east_africa: 'Ближний Восток и юг',
  americas_global: 'Америка и глобально',
  unknown: 'Прочее',
};

let cachedTopologyPromise: Promise<TopoJsonTopology | null> | null = null;
let resolvedTopologyCache: TopoJsonTopology | null = null;

/**
 * Лениво загружает автономную векторную основу TopoJSON (`public/data/geo/world-atlas.topo.json`)
 * только при открытии карты. Нулевые внешние запросы (`connect-src 'self'`).
 */
export async function loadAtlasTopology(url = './data/geo/world-atlas.topo.json'): Promise<TopoJsonTopology | null> {
  if (resolvedTopologyCache) {
    return resolvedTopologyCache;
  }
  if (!cachedTopologyPromise) {
    cachedTopologyPromise = (async () => {
      try {
        const res = await fetch(url, { cache: 'force-cache' });
        if (!res.ok) return null;
        const parsed = (await res.json()) as unknown;
        if (!isValidTopology(parsed)) {
          return null;
        }
        resolvedTopologyCache = parsed;
        return parsed;
      } catch {
        cachedTopologyPromise = null;
        return null;
      }
    })();
  }
  return cachedTopologyPromise;
}

export function resetAtlasTopologyCacheForTests(): void {
  cachedTopologyPromise = null;
  resolvedTopologyCache = null;
}

export function isValidTopology(value: unknown): value is TopoJsonTopology {
  if (!value || typeof value !== 'object') return false;
  const rec = value as Record<string, unknown>;
  return (
    rec.type === 'Topology' &&
    Array.isArray(rec.arcs) &&
    Boolean(rec.objects && typeof rec.objects === 'object')
  );
}

/**
 * Декодирует одну дельта-квантованную дугу TopoJSON в массив `[lon, lat]`.
 */
export function decodeTopoArc(
  topology: TopoJsonTopology,
  arcIndex: number,
): [number, number][] {
  const reversed = arcIndex < 0;
  const idx = reversed ? ~arcIndex : arcIndex;
  const rawArc = topology.arcs[idx];
  if (!Array.isArray(rawArc)) return [];

  const scale = topology.transform?.scale ?? [1, 1];
  const translate = topology.transform?.translate ?? [0, 0];

  let qx = 0;
  let qy = 0;
  const coords: [number, number][] = [];

  for (let i = 0; i < rawArc.length; i += 1) {
    const pt = rawArc[i];
    if (!Array.isArray(pt) || pt.length < 2) continue;
    if (topology.transform) {
      qx += Number(pt[0]) || 0;
      qy += Number(pt[1]) || 0;
      coords.push([qx * scale[0] + translate[0], qy * scale[1] + translate[1]]);
    } else {
      coords.push([Number(pt[0]) || 0, Number(pt[1]) || 0]);
    }
  }

  return reversed ? coords.reverse() : coords;
}

function stitchArcRing(topology: TopoJsonTopology, arcIndices: number[]): [number, number][] {
  const ring: [number, number][] = [];
  for (let i = 0; i < arcIndices.length; i += 1) {
    const seg = decodeTopoArc(topology, arcIndices[i]);
    if (seg.length === 0) continue;
    if (ring.length > 0) {
      ring.push(...seg.slice(1));
    } else {
      ring.push(...seg);
    }
  }
  return ring;
}

/**
 * Проецирует `[lon, lat]` в SVG-координаты выбранного географического окна.
 */
export function projectLonLat(
  lon: number,
  lat: number,
  viewport: AtlasGeoViewport,
): [number, number] {
  const clampedLat = Math.max(-80, Math.min(82, lat));
  const xNorm = (lon - viewport.minLon) / Math.max(1e-6, viewport.maxLon - viewport.minLon);
  const yNorm = (viewport.maxLat - clampedLat) / Math.max(1e-6, viewport.maxLat - viewport.minLat);
  return [
    Math.round(xNorm * viewport.width * 10) / 10,
    Math.round(yNorm * viewport.height * 10) / 10,
  ];
}

function ringToSvgPath(
  ring: [number, number][],
  viewport: AtlasGeoViewport,
  closed: boolean,
): string {
  if (ring.length < 2) return '';
  const parts: string[] = [];
  for (let i = 0; i < ring.length; i += 1) {
    const [x, y] = projectLonLat(ring[i][0], ring[i][1], viewport);
    parts.push(`${i === 0 ? 'M' : 'L'}${x},${y}`);
  }
  if (closed) parts.push('Z');
  return parts.join('');
}

function collectObjectPaths(
  topology: TopoJsonTopology,
  geom: TopoJsonGeometry | undefined,
  viewport: AtlasGeoViewport,
): string[] {
  if (!geom) return [];
  if (geom.type === 'GeometryCollection' && Array.isArray(geom.geometries)) {
    const out: string[] = [];
    for (const child of geom.geometries) {
      out.push(...collectObjectPaths(topology, child, viewport));
    }
    return out;
  }
  if (geom.type === 'Polygon' && Array.isArray(geom.arcs)) {
    const rings = geom.arcs as number[][];
    const d = rings
      .map((arcIds) => ringToSvgPath(stitchArcRing(topology, arcIds), viewport, true))
      .filter(Boolean)
      .join('');
    return d ? [d] : [];
  }
  if (geom.type === 'MultiPolygon' && Array.isArray(geom.arcs)) {
    const polys = geom.arcs as number[][][];
    const out: string[] = [];
    for (const polyRings of polys) {
      const d = polyRings
        .map((arcIds) => ringToSvgPath(stitchArcRing(topology, arcIds), viewport, true))
        .filter(Boolean)
        .join('');
      if (d) out.push(d);
    }
    return out;
  }
  if (geom.type === 'LineString' && Array.isArray(geom.arcs)) {
    const d = ringToSvgPath(stitchArcRing(topology, geom.arcs as number[]), viewport, false);
    return d ? [d] : [];
  }
  if (geom.type === 'MultiLineString' && Array.isArray(geom.arcs)) {
    const lines = geom.arcs as number[][];
    return lines
      .map((lineArcs) => ringToSvgPath(stitchArcRing(topology, lineArcs), viewport, false))
      .filter(Boolean);
  }
  return [];
}

/**
 * Преобразует TopoJSON-топологию в набор SVG-путей (`land`, `water`, `rivers`, координатная сетка).
 */
export function decodeTopologyToSvgPaths(
  topology: TopoJsonTopology,
  viewport: AtlasGeoViewport,
): ProjectedGeoPrimitives {
  const landPaths = collectObjectPaths(topology, topology.objects.land, viewport);
  const waterPaths = collectObjectPaths(topology, topology.objects.water, viewport);
  const riverPaths = collectObjectPaths(topology, topology.objects.rivers, viewport);

  const graticulePaths: string[] = [];
  const lonStep = viewport.id === 'global' ? 30 : 15;
  const latStep = viewport.id === 'global' ? 15 : 10;

  const firstLon = Math.ceil(viewport.minLon / lonStep) * lonStep;
  for (let lon = firstLon; lon <= viewport.maxLon; lon += lonStep) {
    const [x1, y1] = projectLonLat(lon, viewport.minLat, viewport);
    const [x2, y2] = projectLonLat(lon, viewport.maxLat, viewport);
    graticulePaths.push(`M${x1},${y1}L${x2},${y2}`);
  }

  const firstLat = Math.ceil(viewport.minLat / latStep) * latStep;
  for (let lat = firstLat; lat <= viewport.maxLat; lat += latStep) {
    const [x1, y1] = projectLonLat(viewport.minLon, lat, viewport);
    const [x2, y2] = projectLonLat(viewport.maxLon, lat, viewport);
    graticulePaths.push(`M${x1},${y1}L${x2},${y2}`);
  }

  return { landPaths, waterPaths, riverPaths, graticulePaths };
}

function pickBestViewport(
  places: AtlasGeoPlaceNode[],
  hasCampaignMode: boolean,
): AtlasGeoViewportId {
  if (places.length === 0) {
    return hasCampaignMode ? 'ww1_europe' : 'rus_europe';
  }
  let hasAmericas = false;
  let hasFarEast = false;
  let maxLon = -Infinity;
  let minLon = Infinity;

  for (const pl of places) {
    if (pl.lon < minLon) minLon = pl.lon;
    if (pl.lon > maxLon) maxLon = pl.lon;
    if (pl.lon < -20) hasAmericas = true;
    if (pl.lon > 68) hasFarEast = true;
  }

  if (hasAmericas) return 'global';
  if (hasFarEast) return 'eurasia';
  if (hasCampaignMode && minLon >= -8 && maxLon <= 54) return 'ww1_europe';
  return 'rus_europe';
}

function getPlaceRegistryForBuilder(
  explicit?: PlaceEntityRegistryFile | CompiledPlaceRegistry | null,
): CompiledPlaceRegistry | null {
  if (!explicit) {
    return getActiveEntityRegistries().places;
  }
  if ('entityType' in explicit) {
    return compilePlaceRegistry(explicit);
  }
  return explicit;
}

/**
 * Агрегирует события хронографа в пространственный граф точек (`places`),
 * дуг (`arcs`) и региональных кластеров на базе канонического реестра топонимов.
 */
export function buildAtlasGeoDataset(options: {
  events: EnrichedEvent[];
  placesRegistry?: PlaceEntityRegistryFile | CompiledPlaceRegistry | null;
  branches?: BranchDefinition[];
  focusYear?: number;
  activeCampaignPack?: CampaignPackRegistryEntry | null;
}): AtlasGeoDataset {
  const { events, placesRegistry, focusYear, activeCampaignPack } = options;
  const compiledPlaces = getPlaceRegistryForBuilder(placesRegistry);

  const placeAccumulators = new Map<
    string,
    {
      placeId: string;
      canonicalName: string;
      name: string;
      lon: number;
      lat: number;
      macroRegion: MacroRegionId;
      isCentroidFallback: boolean;
      events: AtlasGeoEventRef[];
      branchCounts: Map<string, number>;
      campaignEvents: number;
    }
  >();

  const eventPrimaryPlaceMap = new Map<string, { placeId: string; name: string; coords: [number, number] }>();
  const clusterCounts = new Map<MacroRegionId, { count: number; campaignCount: number }>();
  let mappedEventsCount = 0;

  const ensureAccumulator = (
    place: PlaceEntityRecord | null,
    fallbackMacro: MacroRegionId,
    yearHint: number,
  ) => {
    if (place) {
      let acc = placeAccumulators.get(place.id);
      if (!acc) {
        acc = {
          placeId: place.id,
          canonicalName: place.name,
          name: getPlaceHistoricalNameForYear(place, focusYear ?? yearHint),
          lon: place.coordinates[0],
          lat: place.coordinates[1],
          macroRegion: place.macroRegion,
          isCentroidFallback: false,
          events: [],
          branchCounts: new Map(),
          campaignEvents: 0,
        };
        placeAccumulators.set(place.id, acc);
      }
      return acc;
    }

    const fallbackKey = `region-centroid-${fallbackMacro}`;
    const center =
      fallbackMacro !== 'all' && fallbackMacro !== 'unknown'
        ? MACRO_REGION_FALLBACK_CENTERS[fallbackMacro]
        : MACRO_REGION_FALLBACK_CENTERS.rus_center;
    let acc = placeAccumulators.get(fallbackKey);
    if (!acc) {
      acc = {
        placeId: fallbackKey,
        canonicalName: center.name,
        name: center.name,
        lon: center.lon,
        lat: center.lat,
        macroRegion: fallbackMacro,
        isCentroidFallback: true,
        events: [],
        branchCounts: new Map(),
        campaignEvents: 0,
      };
      placeAccumulators.set(fallbackKey, acc);
    }
    return acc;
  };

  for (const ev of events) {
    const isCampaign = ev.detailScope === 'campaign';
    const resolvedPlaces: PlaceEntityRecord[] = resolveEventPlaces(ev, compiledPlaces);
    if (ev.operationProfile?.theater && compiledPlaces) {
      const theaterPlaces = resolvePlaceEntitiesFromRegionText(ev.operationProfile.theater, compiledPlaces);
      for (const tp of theaterPlaces) {
        if (!resolvedPlaces.some((existing) => existing.id === tp.id)) {
          resolvedPlaces.push(tp);
        }
      }
    }

    const inferredRegions = classifyEventMacroRegions(ev, compiledPlaces);
    const primaryRegion: MacroRegionId = inferredRegions[0] ?? 'unknown';
    const clusterEntry = clusterCounts.get(primaryRegion) ?? { count: 0, campaignCount: 0 };
    clusterEntry.count += 1;
    if (isCampaign) clusterEntry.campaignCount += 1;
    clusterCounts.set(primaryRegion, clusterEntry);

    const uncertainty = resolveNodeDateUncertainty({
      dateCertainty: ev.resolvedDateCertainty ?? ev.dateCertainty,
      earliestStartYear: ev.earliestStartYear,
      latestEndYear: ev.latestEndYear,
      startYear: ev.startYear,
      endYear: ev.endYear,
      startDate: ev.startDate,
      endDate: ev.endDate,
      period: ev.period,
    });
    const certaintyBadge = formatEdtfCertaintyBadge(
      uncertainty.dateCertainty,
      uncertainty.earliestStartYear,
      uncertainty.latestEndYear,
      ev.startYear,
      ev.endYear,
    );

    const evRef: AtlasGeoEventRef = {
      id: ev.id,
      title: ev.title,
      period: ev.period,
      startYear: ev.startYear,
      endYear: ev.endYear,
      task: ev.task,
      certaintyBadge,
      isCampaign,
      ...(ev.operationProfile?.theater ? { theater: ev.operationProfile.theater } : {}),
    };

    if (resolvedPlaces.length > 0) {
      mappedEventsCount += 1;
      const primary = resolvedPlaces[0];
      eventPrimaryPlaceMap.set(ev.id, {
        placeId: primary.id,
        name: getPlaceHistoricalNameForYear(primary, focusYear ?? ev.startYear),
        coords: [primary.coordinates[0], primary.coordinates[1]],
      });

      for (const place of resolvedPlaces.slice(0, 3)) {
        const acc = ensureAccumulator(place, primaryRegion, ev.startYear);
        if (!acc.events.some((item) => item.id === ev.id)) {
          acc.events.push(evRef);
        }
        acc.branchCounts.set(ev.task, (acc.branchCounts.get(ev.task) ?? 0) + 1);
        if (isCampaign) acc.campaignEvents += 1;
      }
    } else if (primaryRegion !== 'unknown') {
      mappedEventsCount += 1;
      const acc = ensureAccumulator(null, primaryRegion, ev.startYear);
      acc.events.push(evRef);
      acc.branchCounts.set(ev.task, (acc.branchCounts.get(ev.task) ?? 0) + 1);
      if (isCampaign) acc.campaignEvents += 1;
      eventPrimaryPlaceMap.set(ev.id, {
        placeId: acc.placeId,
        name: acc.name,
        coords: [acc.lon, acc.lat],
      });
    }
  }

  // Строим причинно-следственные и оперативные дуги между разными географическими центрами
  const arcMap = new Map<string, AtlasGeoArc>();
  for (const ev of events) {
    const fromGeo = eventPrimaryPlaceMap.get(ev.id);
    if (!fromGeo || !Array.isArray(ev.explicitLinks)) continue;
    for (const link of ev.explicitLinks) {
      const toGeo = eventPrimaryPlaceMap.get(link.otherId);
      if (!toGeo || toGeo.placeId === fromGeo.placeId) continue;

      const pairKey = [fromGeo.placeId, toGeo.placeId].sort().join('::');
      const existing = arcMap.get(pairKey);
      const isCampaignArc =
        ev.detailScope === 'campaign' || link.targetEvent?.detailScope === 'campaign';
      if (existing) {
        existing.weight += 1;
        if (isCampaignArc) existing.kind = 'campaign';
      } else {
        arcMap.set(pairKey, {
          id: `arc-${pairKey}`,
          fromPlaceId: fromGeo.placeId,
          toPlaceId: toGeo.placeId,
          fromName: fromGeo.name,
          toName: toGeo.name,
          fromCoords: fromGeo.coords,
          toCoords: toGeo.coords,
          kind: isCampaignArc ? 'campaign' : 'causal',
          weight: 1,
          label: link.label || `${fromGeo.name} ↔ ${toGeo.name}`,
        });
      }
    }
  }

  const places: AtlasGeoPlaceNode[] = Array.from(placeAccumulators.values())
    .map((acc) => {
      const sortedBranches = Array.from(acc.branchCounts.entries()).sort((a, b) => b[1] - a[1]);
      return {
        placeId: acc.placeId,
        name: acc.name,
        canonicalName: acc.canonicalName,
        lon: acc.lon,
        lat: acc.lat,
        macroRegion: acc.macroRegion,
        isCentroidFallback: acc.isCentroidFallback,
        totalEvents: acc.events.length,
        campaignEvents: acc.campaignEvents,
        primaryBranchId: sortedBranches[0]?.[0] ?? 'other',
        branchIds: sortedBranches.map(([id]) => id),
        events: [...acc.events].sort((a, b) => a.startYear - b.startYear),
      };
    })
    .sort((a, b) => {
      if (a.isCentroidFallback !== b.isCentroidFallback) {
        return a.isCentroidFallback ? 1 : -1;
      }
      return b.totalEvents - a.totalEvents;
    });

  const arcs = Array.from(arcMap.values())
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 24);

  const clusters: AtlasGeoTheaterCluster[] = Array.from(clusterCounts.entries())
    .map(([id, stats]) => ({
      id,
      label: id === 'all' ? 'Все регионы' : MACRO_REGION_LABELS[id],
      count: stats.count,
      campaignCount: stats.campaignCount,
    }))
    .sort((a, b) => b.count - a.count);

  const recommendedViewport = pickBestViewport(places, Boolean(activeCampaignPack));

  return {
    places,
    arcs,
    clusters,
    totalInputEvents: events.length,
    mappedEventsCount,
    unlocatedEventsCount: Math.max(0, events.length - mappedEventsCount),
    recommendedViewport,
  };
}
