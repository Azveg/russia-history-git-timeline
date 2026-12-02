import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildCommandSearchIndex,
  buildPersonDossierIndex,
  computeBranchPresetMap,
  computeTimelineYearBounds,
  extractBranchesFromStore,
  extractRulersFromStore,
  getEnrichedEvents,
  isBiographyNode,
  resolveMacroEras,
  searchCommandIndex,
} from '../timelineEngine';
import {
  damerauLevenshteinWithin,
  expandQueryTokenVariants,
  stemRussianToken,
} from '../search/russianMorphologyAndAliases';
import {
  buildCompareDeepLink,
  parseBranchPairParam,
  parseComparePairParam,
  parseTracedChainParam,
  serializeBranchPairParam,
  serializeComparePairParam,
  serializeTracedChainParam,
} from '../../hooks/useTimelineUrlSync';
import type {
  CampaignPackRegistryEntry,
  EnrichedEvent,
  SyncManifest,
  TimelineDataFile,
} from '../../types/timeline';

function loadCoreAtlasCorpus() {
  const dataDir = resolve(process.cwd(), 'public/data');
  const manifest = JSON.parse(
    readFileSync(resolve(dataDir, 'sync.manifest.json'), 'utf8'),
  ) as SyncManifest;

  const filesMap: Record<string, TimelineDataFile> = {};
  for (const meta of manifest.mountedFiles) {
    if (meta.enabled === false) continue;
    const rel = meta.path.replace(/^data\//, '');
    filesMap[meta.path] = JSON.parse(
      readFileSync(resolve(dataDir, rel), 'utf8'),
    ) as TimelineDataFile;
  }

  const branches = extractBranchesFromStore(manifest, filesMap);
  const rulers = extractRulersFromStore(manifest, filesMap);
  const enrichedEvents = getEnrichedEvents(manifest, filesMap, rulers);
  const resolvedEras = resolveMacroEras(manifest.macroEras);
  const { dossiers: personDossiers } = buildPersonDossierIndex(enrichedEvents, rulers);

  const campaignPacks: CampaignPackRegistryEntry[] = [
    {
      id: 'ww1',
      title: 'Первая мировая война: театры и кампании',
      shortTitle: 'Первая мировая',
      description: 'Восточный, Западный и Кавказский фронты 1914–1918 годов',
      yearFrom: 1914,
      yearTo: 1918,
      filePaths: [],
      branchIds: [],
      eventCount: 0,
      branches: [],
    },
  ];

  return {
    manifest,
    branches,
    rulers,
    enrichedEvents,
    resolvedEras,
    personDossiers,
    campaignPacks,
  };
}

describe('Wave A: Event horizon 862–2000 (ADR-019)', () => {
  it('locks core timeline bounds to 862–2000 and excludes late biography death spans', () => {
    const { manifest, rulers, enrichedEvents } = loadCoreAtlasCorpus();

    expect(manifest.timeAxis.minYear).toBe(862);
    expect(manifest.timeAxis.maxYear).toBe(2000);
    expect(computeTimelineYearBounds(manifest, rulers, enrichedEvents)).toEqual({
      minYear: 862,
      maxYear: 2000,
    });

    const sampleBio = enrichedEvents.find((ev) => isBiographyNode(ev));
    expect(sampleBio).toBeDefined();
    if (!sampleBio) return;

    const extendedWithLateBio: EnrichedEvent[] = [
      ...enrichedEvents,
      {
        ...sampleBio,
        id: 'synthetic-late-bio-2019',
        startYear: 1928,
        endYear: 2019,
        period: '1928–2019',
      },
    ];
    expect(computeTimelineYearBounds(manifest, rulers, extendedWithLateBio)).toEqual({
      minYear: 862,
      maxYear: 2000,
    });
  });
});

describe('Wave A: 5-lane cold start «Стержень истории» & overview aids (ADR-020)', () => {
  it('activates exactly the 5 curated thematic lines in overview preset and preloads world.json', () => {
    const { branches } = loadCoreAtlasCorpus();
    const overviewMap = computeBranchPresetMap(branches, 'overview');

    expect(overviewMap.MAIN_RULERS).toBe(true);
    expect(overviewMap.WAR_CONTINENTAL).toBe(true);
    expect(overviewMap.REFORMS_ECO).toBe(true);
    expect(overviewMap.DIPLOMACY_TREATIES).toBe(true);
    expect(overviewMap.WORLD_GEOPOLITICS).toBe(true);

    expect(overviewMap.WRITERS_WORKS).toBe(false);
    expect(overviewMap.SCIENTISTS_BIO).toBe(false);

    const repoSrc = readFileSync(
      resolve(process.cwd(), 'src/engine/repository/timelineRepository.ts'),
      'utf8',
    );
    expect(repoSrc).toContain("'data/world.json'");

    const dashboardHeaderSrc = readFileSync(
      resolve(process.cwd(), 'src/components/DashboardHeader.tsx'),
      'utf8',
    );
    expect(dashboardHeaderSrc).toContain('atlas-welcome-dismissed-v1');

    const overlapSrc = readFileSync(
      resolve(process.cwd(), 'src/components/OverlapMapSection.tsx'),
      'utf8',
    );
    expect(overlapSrc).toContain('globalSparkline');
    expect(overlapSrc).toContain('globalEraBoundaryTicks');
  });
});

describe('Wave A: Russian morphology, historical aliases & fuzzy search v2 (ADR-021)', () => {
  it('normalizes Russian inflectional endings, Roman numerals, and historical toponym aliases', () => {
    expect(stemRussianToken('реформы')).toBe('реформ');
    expect(stemRussianToken('освобождению')).toBe('освобожд');

    const peterVariants = expandQueryTokenVariants('1');
    expect(peterVariants).toContain('i');

    const leningradVariants = expandQueryTokenVariants('ленинград');
    expect(leningradVariants).toContain('петербург');
    expect(leningradVariants).toContain('петроград');

    expect(damerauLevenshteinWithin('тильзиткий', 'тильзитский', 1)).toBe(true);
    expect(damerauLevenshteinWithin('тильзиткий', 'березина', 2)).toBe(false);
  });

  it('finds historical records across inflections, numerals, toponyms, and typos', () => {
    const { resolvedEras, rulers, enrichedEvents, personDossiers, campaignPacks, branches } =
      loadCoreAtlasCorpus();

    const index = buildCommandSearchIndex({
      eras: resolvedEras,
      rulers,
      events: enrichedEvents,
      personDossiers,
      campaignPacks,
      branches,
    });

    const peterHits = searchCommandIndex(index, 'петр 1');
    expect(peterHits.some((g) => g.category === 'rulers' && g.items.length > 0)).toBe(true);

    const emancipationHits = searchCommandIndex(index, 'освобождению крестьян');
    expect(emancipationHits.some((g) => g.items.length > 0)).toBe(true);

    const stalingradHits = searchCommandIndex(index, 'сталинград');
    expect(stalingradHits.some((g) => g.category === 'events' && g.items.length > 0)).toBe(true);

    const typoHits = searchCommandIndex(index, 'тильзиткий мир');
    expect(typoHits.some((g) => g.category === 'events' && g.items.length > 0)).toBe(true);
  });
});

describe('Wave A: Full research permalinks, copy-link header & mobile reader swipe (ADR-022)', () => {
  it('round-trips compare pair, branch pair, and traced chain URL parameters safely', () => {
    const comparePair = {
      left: { kind: 'era' as const, eraId: 'ERA_6' },
      right: { kind: 'window' as const, from: 1941, to: 1945 },
    };
    const encodedCompare = serializeComparePairParam(comparePair);
    expect(encodedCompare).toBe('era:ERA_6~window:1941-1945');
    expect(parseComparePairParam(encodedCompare)).toEqual(comparePair);
    expect(parseComparePairParam('invalid-value')).toBeNull();
    const compareDeepLink = buildCompareDeepLink(comparePair);
    const compareQuery = compareDeepLink.split('?')[1] ?? '';
    expect(new URLSearchParams(compareQuery).get('compare')).toBe(encodedCompare);

    const branchPair = { branchA: 'REFORMS_ECO', branchB: 'DIPLOMACY_TREATIES' };
    const encodedBranchPair = serializeBranchPairParam(branchPair);
    expect(encodedBranchPair).toBe('REFORMS_ECO~DIPLOMACY_TREATIES');
    expect(parseBranchPairParam(encodedBranchPair)).toEqual(branchPair);
    expect(parseBranchPairParam('REFORMS_ECO~REFORMS_ECO')).toBeNull();

    const chainCausal = {
      rootEventId: '1914-ww1',
      rootTitle: 'Первая мировая война',
      mode: 'causal_only' as const,
      eventIds: new Set(['1914-ww1']),
      distanceMap: new Map([['1914-ww1', 0]]),
    };
    expect(serializeTracedChainParam(chainCausal)).toBe('1914-ww1');
    expect(parseTracedChainParam('1914-ww1')).toEqual({
      rootEventId: '1914-ww1',
      mode: 'causal_only',
    });

    const chainAll = {
      ...chainCausal,
      mode: 'all_links' as const,
    };
    expect(serializeTracedChainParam(chainAll)).toBe('1914-ww1~all_links');
    expect(parseTracedChainParam('1914-ww1~all_links')).toEqual({
      rootEventId: '1914-ww1',
      mode: 'all_links',
    });
  });

  it('exposes shareUrl copy control in DossierModalHeader and sheet swipe in TimelineLiveReader', () => {
    const headerSrc = readFileSync(
      resolve(process.cwd(), 'src/components/DossierModalHeader.tsx'),
      'utf8',
    );
    expect(headerSrc).toContain('shareUrl');
    expect(headerSrc).toContain('copyTextToClipboard');

    const readerSrc = readFileSync(
      resolve(process.cwd(), 'src/components/timeline/TimelineLiveReader.tsx'),
      'utf8',
    );
    expect(readerSrc).toContain('onTouchStart');
    expect(readerSrc).toContain('onTouchEnd');
    expect(readerSrc).toContain('touchStartRef');
  });
});
