import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  ATLAS_GEO_VIEWPORTS,
  buildAtlasGeoDataset,
  decodeTopologyToSvgPaths,
  isValidTopology,
  projectLonLat,
  type TopoJsonTopology,
} from '../geo/atlasGeo';
import {
  formatEdtfCertaintyBadge,
  parseEdtfDateToken,
  parsePreciseDate,
  resolveNodeDateUncertainty,
} from '../calendar/jdnCalendar';
import {
  getEventJdnBounds,
  getEventUncertaintyJdnWindow,
  yearEndJdn,
  yearStartJdn,
} from '../layout/adaptiveOverlapScale';
import {
  buildPrebuiltCoreOverlays,
  rehydrateCoreEventsFromPrebuilt,
} from '../worker/engineSerialization';
import {
  getEnrichedEvents,
  sanitizeTimelineNode,
} from '../timelineEngine';
import type {
  BranchDefinition,
  EnrichedEvent,
  PlaceEntityRegistryFile,
  RulerPeriod,
  SyncManifest,
  TimelineDataFile,
} from '../../types/timeline';

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..');

function loadPlacesRegistryFixture(): PlaceEntityRegistryFile {
  const raw = fs.readFileSync(
    path.join(ROOT_DIR, 'public/data/entities/places.json'),
    'utf8',
  );
  return JSON.parse(raw) as PlaceEntityRegistryFile;
}

describe('v2.6.0 Part 1 · AtlasMapPanel TopoJSON & Geo Engine', () => {
  it('provides a self-contained TopoJSON basemap <= 90 KB gzipped with zero external URLs', () => {
    const topoPath = path.join(ROOT_DIR, 'public/data/geo/world-atlas.topo.json');
    expect(fs.existsSync(topoPath)).toBe(true);

    const rawBuffer = fs.readFileSync(topoPath);
    const rawText = rawBuffer.toString('utf8');
    const gzipSize = zlib.gzipSync(rawBuffer).length;

    expect(gzipSize).toBeLessThanOrEqual(90 * 1024);
    expect(rawText).not.toMatch(/https?:\/\//i);

    const parsed = JSON.parse(rawText) as unknown;
    expect(isValidTopology(parsed)).toBe(true);
    const topo = parsed as TopoJsonTopology;
    expect(topo.objects.land).toBeDefined();
    expect(topo.objects.water).toBeDefined();
    expect(topo.objects.rivers).toBeDefined();
    expect(topo.arcs.length).toBeGreaterThan(10);

    // Декодирование контуров во всех 4 географических проекциях
    for (const vp of Object.values(ATLAS_GEO_VIEWPORTS)) {
      const paths = decodeTopologyToSvgPaths(topo, vp);
      expect(paths.landPaths.length).toBeGreaterThan(5);
      expect(paths.waterPaths.length).toBeGreaterThan(0);
      expect(paths.graticulePaths.length).toBeGreaterThan(2);
      expect(paths.landPaths[0]).toMatch(/^M[\d.-]+,[\d.-]+L/);
      expect(paths.landPaths[0].endsWith('Z')).toBe(true);
    }

    // Все канонические топонимы из places.json корректно проецируются в глобальном вьюпорте
    const registry = loadPlacesRegistryFixture();
    for (const place of registry.entities) {
      const [x, y] = projectLonLat(
        place.coordinates[0],
        place.coordinates[1],
        ATLAS_GEO_VIEWPORTS.global,
      );
      expect(Number.isFinite(x)).toBe(true);
      expect(Number.isFinite(y)).toBe(true);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(ATLAS_GEO_VIEWPORTS.global.width);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(ATLAS_GEO_VIEWPORTS.global.height);
    }
  });

  it('aggregates events into historical places, centroids, campaign theaters and causal arcs', () => {
    const placesRegistry = loadPlacesRegistryFixture();
    const moscow = {
      id: 'ev-moscow',
      title: 'Основание Москвы',
      subtitle: 'Первое летописное упоминание',
      details: 'Упоминание в Ипатьевской летописи.',
      period: '1147',
      startYear: 1147,
      endYear: 1147,
      activeFrom: 1147,
      activeTo: 1147,
      startPrecision: parsePreciseDate('1147', 1147, false),
      activeStartPrecision: parsePreciseDate('1147', 1147, false),
      endPrecision: parsePreciseDate('1147', 1147, true),
      isAtomic: true,
      duration: 0,
      task: 'CORE_STATE',
      region: 'Москва',
      placeIds: ['place-moscow'],
      type: 'Событие',
      seq: 0,
      sourceFile: 'data/core.json',
      detailScope: 'core',
      eraId: 'ERA_1',
      eraRoman: 'I',
      eraTitle: 'Древняя Русь',
      overlappingRulers: [],
      ruler: '',
      reignPeriod: '',
      prerequisitesList: [],
      concurrentEvents: [],
      explicitLinks: [],
      retrospectiveLinks: [],
    } as EnrichedEvent;

    const petrograd = {
      ...moscow,
      id: 'ev-petrograd',
      title: 'Оборона Петрограда и балтийский театр',
      period: '1917',
      startYear: 1917,
      endYear: 1917,
      activeFrom: 1917,
      activeTo: 1917,
      startPrecision: parsePreciseDate('1917', 1917, false),
      activeStartPrecision: parsePreciseDate('1917', 1917, false),
      endPrecision: parsePreciseDate('1917', 1917, true),
      region: 'Петроград',
      placeIds: ['place-saint-petersburg'],
      detailScope: 'campaign',
      operationProfile: {
        theater: 'Северо-Западный фронт',
        belligerents: [{ side: 'Россия', commanders: [] }],
      },
      explicitLinks: [
        {
          id: 'lnk-moscow-spb',
          from: 'ev-petrograd',
          to: 'ev-moscow',
          otherId: 'ev-moscow',
          direction: 'outgoing',
          type: 'references',
          label: 'Историческая ось',
          targetEvent: moscow,
        },
      ],
    } as EnrichedEvent;

    const regionalFallback = {
      ...moscow,
      id: 'ev-siberia',
      title: 'Освоение Зауралья',
      period: 'ок. 1582',
      startYear: 1582,
      endYear: 1585,
      region: 'Сибирь и Дальний Восток',
      placeIds: [],
      resolvedDateCertainty: 'circa',
    } as EnrichedEvent;

    const dataset = buildAtlasGeoDataset({
      events: [moscow, petrograd, regionalFallback],
      placesRegistry,
      focusYear: 1917,
    });

    expect(dataset.totalInputEvents).toBe(3);
    expect(dataset.mappedEventsCount).toBe(3);
    expect(dataset.unlocatedEventsCount).toBe(0);

    const spbNode = dataset.places.find((p) => p.placeId === 'place-saint-petersburg');
    expect(spbNode).toBeDefined();
    expect(spbNode?.name).toBe('Петроград');
    expect(spbNode?.canonicalName).toBe('Санкт-Петербург');
    expect(spbNode?.campaignEvents).toBe(1);

    const fallbackNode = dataset.places.find((p) => p.isCentroidFallback);
    expect(fallbackNode).toBeDefined();
    expect(fallbackNode?.events[0]?.certaintyBadge).toBe('ок.');

    expect(dataset.arcs.length).toBe(1);
    expect(dataset.arcs[0].kind).toBe('campaign');
    expect(dataset.recommendedViewport).toBe('eurasia');
  });

  it('keeps AtlasMapPanel zero-inline-style and lazily loaded in all 3 UI surfaces', () => {
    const guarded = [
      'src/components/AtlasMapPanel.tsx',
      'src/components/EraSummaryModal.tsx',
      'src/components/WindowSummaryModal.tsx',
      'src/components/timeline/TimelineLiveReader.tsx',
      'src/components/timeline/CampaignModeBar.tsx',
    ];
    for (const rel of guarded) {
      const code = fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');
      expect(code).not.toMatch(/\bstyle\s*=\s*\{/);
      if (rel !== 'src/components/AtlasMapPanel.tsx') {
        expect(code).toMatch(/lazyWithRetry\(/);
        expect(code).toContain('AtlasMapPanel');
      }
    }

    const invariantsScript = fs.readFileSync(
      path.join(ROOT_DIR, 'scripts/verify-agent-invariants.mjs'),
      'utf8',
    );
    expect(invariantsScript).toContain('src/components/AtlasMapPanel.tsx');
  });
});

describe('v2.6.0 Part 1 · ISO 8601-2 / EDTF Uncertainty Date Engine', () => {
  it('parses ISO 8601-2 / EDTF qualifiers (~, ?, %, XX, [..]) while preserving plain date shape', () => {
    const plain = parsePreciseDate('1861-02-19', 1861, false, { calendarStyle: 'julian' });
    expect(plain.certainty).toBeUndefined();
    expect(plain.edtfRaw).toBeUndefined();

    const circaStart = parseEdtfDateToken('~945');
    expect(circaStart?.year).toBe(945);
    expect(circaStart?.certainty).toBe('circa');
    expect(circaStart?.isApproximate).toBe(true);

    const monthApprox = parsePreciseDate('1015-05~', 1015, false);
    expect(monthApprox.year).toBe(1015);
    expect(monthApprox.month).toBe(5);
    expect(monthApprox.precision).toBe('month');
    expect(monthApprox.certainty).toBe('circa');
    expect(monthApprox.isUncertain).toBe(true);
    expect(monthApprox.edtfRaw).toBe('1015-05~');

    const unspecifiedDay = parseEdtfDateToken('1582-09-XX');
    expect(unspecifiedDay?.year).toBe(1582);
    expect(unspecifiedDay?.month).toBe(9);
    expect(unspecifiedDay?.day).toBeUndefined();
    expect(unspecifiedDay?.precision).toBe('month');
    expect(unspecifiedDay?.certainty).toBe('circa');

    const intervalToken = parseEdtfDateToken('[1015..1019]', true);
    expect(intervalToken?.certainty).toBe('interval');
    expect(intervalToken?.intervalStartYear).toBe(1015);
    expect(intervalToken?.intervalEndYear).toBe(1019);
    expect(intervalToken?.year).toBe(1019);
  });

  it('computes node uncertainty bounds in resolveNodeDateUncertainty and adaptiveOverlapScale', () => {
    const inferred = resolveNodeDateUncertainty({
      startYear: 945,
      endYear: 945,
      period: 'ок. 945',
    });
    expect(inferred.dateCertainty).toBe('circa');
    expect(inferred.isUncertain).toBe(true);
    expect(inferred.badgeLabel).toBe('ок.');

    const explicitInterval = resolveNodeDateUncertainty({
      dateCertainty: 'interval',
      earliestStartYear: 1015,
      latestEndYear: 1019,
      startYear: 1016,
      endYear: 1018,
      period: '1016–1018',
    });
    expect(explicitInterval.dateCertainty).toBe('interval');
    expect(explicitInterval.earliestStartYear).toBe(1015);
    expect(explicitInterval.latestEndYear).toBe(1019);
    expect(explicitInterval.badgeLabel).toBe('доп. 1015–1019');
    expect(formatEdtfCertaintyBadge('exact')).toBeNull();

    const evStub = {
      id: 'edtf-bounds-test',
      title: 'Древнее событие',
      subtitle: 'Тест интервала',
      details: 'Проверка допустимых границ.',
      period: '1016–1018',
      startYear: 1016,
      endYear: 1018,
      activeFrom: 1016,
      activeTo: 1018,
      dateCertainty: 'interval',
      earliestStartYear: 1014,
      latestEndYear: 1020,
      startPrecision: parsePreciseDate(undefined, 1016, false),
      activeStartPrecision: parsePreciseDate(undefined, 1016, false),
      endPrecision: parsePreciseDate(undefined, 1018, true),
      isAtomic: false,
      duration: 2,
      task: 'CORE',
      region: 'Русь',
      type: 'Событие',
      seq: 0,
      sourceFile: 'data/test.json',
      detailScope: 'core',
      eraId: 'ERA_1',
      eraRoman: 'I',
      eraTitle: 'Эпоха I',
      overlappingRulers: [],
      ruler: '',
      reignPeriod: '',
      prerequisitesList: [],
      concurrentEvents: [],
      explicitLinks: [],
      retrospectiveLinks: [],
    } as EnrichedEvent;

    const bounds = getEventJdnBounds(evStub);
    expect(bounds.dateCertainty).toBe('interval');
    expect(bounds.earliestStartJdn).toBe(yearStartJdn(1014));
    expect(bounds.latestEndJdn).toBe(yearEndJdn(1020));

    const envelope = getEventUncertaintyJdnWindow(bounds);
    expect(envelope.isUncertain).toBe(true);
    expect(envelope.minJdn).toBe(yearStartJdn(1014));
    expect(envelope.maxJdn).toBe(yearEndJdn(1020));
  });

  it('round-trips EDTF metadata through sanitizeTimelineNode, getEnrichedEvents and prebuilt overlays', () => {
    const clean = sanitizeTimelineNode(
      {
        id: 'edtf-roundtrip',
        startYear: 882,
        endYear: 882,
        earliestStartYear: 880,
        latestEndYear: 884,
        dateCertainty: 'interval',
        startDate: '882~',
        period: 'ок. 882',
        title: 'Поход на Киев',
        subtitle: 'Спорная датировка ПВЛ',
        details: 'Хронология ранних летописей условна.',
        task: 'BRANCH_STATE',
        region: 'Киев',
        type: 'Событие',
      },
      'BRANCH_STATE',
    );
    expect(clean?.dateCertainty).toBe('interval');
    expect(clean?.earliestStartYear).toBe(880);
    expect(clean?.latestEndYear).toBe(884);

    const manifest: SyncManifest = {
      project: 'Historical Atlas Chronograph Test',
      schemaVersion: '1.0',
      timeAxis: {
        minYear: 862,
        maxYear: 2000,
        resolution: 'year',
        overlapRule: 'exact',
      },
      macroEras: [
        {
          id: 'ERA_1',
          roman: 'I',
          title: 'Древняя Русь',
          thesis: 'Формирование и консолидация древнерусской государственности.',
          period: '862–1054',
          startYear: 862,
          endYear: 1054,
        },
      ],
      crossLinks: [],
      mountedFiles: [
        {
          fileId: 'branch_state',
          path: 'data/branch_state.json',
          role: 'thematic_branch',
          branchIds: ['BRANCH_STATE'],
          title: 'Государство',
          enabled: true,
        },
      ],
    };

    const branch: BranchDefinition = {
      id: 'BRANCH_STATE',
      gitName: 'main/state',
      label: 'Государство',
      short: 'Государство',
      category: 'rulers',
      sourceFile: 'data/branch_state.json',
      description: 'Тест',
      color: '#f59e0b',
      badgeClass: 'bg-amber-500/15',
      isMilitary: false,
    };

    const filesMap: Record<string, TimelineDataFile> = {
      'data/branch_state.json': {
        fileId: 'branch_state',
        path: 'data/branch_state.json',
        branches: [branch],
        nodes: [clean!],
      },
    };

    const rulers: RulerPeriod[] = [];
    const enriched = getEnrichedEvents(manifest, filesMap, rulers);
    expect(enriched).toHaveLength(1);
    expect(enriched[0].resolvedDateCertainty).toBe('interval');
    expect(enriched[0].earliestStartJdn).toBe(yearStartJdn(880));
    expect(enriched[0].latestEndJdn).toBe(yearEndJdn(884));
    expect(enriched[0].startPrecision.edtfRaw).toBe('882~');

    const overlays = buildPrebuiltCoreOverlays(enriched);
    const rehydrated = rehydrateCoreEventsFromPrebuilt(manifest, filesMap, rulers, overlays);
    expect(rehydrated).not.toBeNull();
    expect(rehydrated?.[0].resolvedDateCertainty).toBe('interval');
    expect(rehydrated?.[0].earliestStartJdn).toBe(yearStartJdn(880));
    expect(rehydrated?.[0].latestEndJdn).toBe(yearEndJdn(884));
  });
});
