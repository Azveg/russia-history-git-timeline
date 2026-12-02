import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildTimelineModuleIndex } from '../../../scripts/buildTimelineModuleIndex.ts';
import { discoverTimelineModules } from '../../../scripts/timelineModules.mjs';
import {
  buildPersonDossierIndex,
  classifyEventMacroRegions,
  extractPreliminaryPersonKey,
  findPersonEntityByRaw,
  getPlaceHistoricalNameForYear,
  normalizeEntityAliasText,
  normalizePlaceAliasForLookup,
  registerEntityRegistries,
  resetEntityRegistries,
  resolveEventPlaces,
  resolvePersonKey,
  sanitizePersonEntityRegistryFile,
  sanitizePlaceEntityRegistryFile,
} from '../timelineEngine.ts';
import {
  rehydratePersonDossierIndex,
  serializePersonDossierIndex,
} from '../worker/engineSerialization.ts';
import type { EnrichedEvent } from '../../types/timeline';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');
const PERSONS_JSON_PATH = path.join(PUBLIC_DIR, 'data/entities/persons.json');
const PLACES_JSON_PATH = path.join(PUBLIC_DIR, 'data/entities/places.json');

function loadRealRegistries() {
  const rawPersons = JSON.parse(fs.readFileSync(PERSONS_JSON_PATH, 'utf8'));
  const rawPlaces = JSON.parse(fs.readFileSync(PLACES_JSON_PATH, 'utf8'));
  const persons = sanitizePersonEntityRegistryFile(rawPersons);
  const places = sanitizePlaceEntityRegistryFile(rawPlaces);
  return { rawPersons, rawPlaces, persons, places };
}

function makeMockEvent(overrides: Partial<EnrichedEvent> & { id: string; title: string }): EnrichedEvent {
  const startYear = overrides.startYear ?? 1861;
  const endYear = overrides.endYear ?? startYear;
  return {
    id: overrides.id,
    title: overrides.title,
    subtitle: overrides.subtitle ?? '',
    details: overrides.details ?? '',
    period: overrides.period ?? `${startYear}`,
    task: overrides.task ?? 'REFORMS',
    region: overrides.region ?? 'Россия',
    type: overrides.type ?? 'Событие',
    keyFigures: overrides.keyFigures,
    personIds: overrides.personIds,
    placeIds: overrides.placeIds,
    sourceFile: overrides.sourceFile ?? 'data/test.json',
    detailScope: 'core',
    seq: overrides.seq ?? 1,
    startYear,
    endYear,
    activeFrom: startYear,
    activeTo: endYear,
    startPrecision: { year: startYear, sortKey: startYear * 10000, precision: 'year' },
    activeStartPrecision: { year: startYear, sortKey: startYear * 10000, precision: 'year' },
    endPrecision: { year: endYear, sortKey: endYear * 10000, precision: 'year' },
    isAtomic: true,
    duration: Math.max(0, endYear - startYear),
    eraId: 'era-empire',
    eraRoman: 'IV',
    eraTitle: 'Российская империя',
    overlappingRulers: [],
    ruler: 'Александр II',
    reignPeriod: '1855–1881',
    prerequisitesList: [],
    concurrentEvents: [],
    explicitLinks: [],
    retrospectiveLinks: [],
  };
}

describe('Canonical Entity Registries (persons.json & places.json)', () => {
  afterEach(() => {
    resetEntityRegistries();
  });

  it('validates real persons.json and places.json with unique IDs, Wikidata QIDs, coordinates, and zero alias collisions', () => {
    const { persons, places } = loadRealRegistries();
    expect(persons).not.toBeNull();
    expect(places).not.toBeNull();
    expect(persons!.entities.length).toBeGreaterThanOrEqual(80);
    expect(places!.entities.length).toBeGreaterThanOrEqual(65);

    const personIds = new Set<string>();
    const personKeys = new Set<string>();
    const personQids = new Set<string>();
    const personAliases = new Map<string, string>();

    for (const p of persons!.entities) {
      expect(p.id).toMatch(/^person-[a-z0-9-]+$/);
      expect(personIds.has(p.id)).toBe(false);
      personIds.add(p.id);

      expect(personKeys.has(p.canonicalKey)).toBe(false);
      personKeys.add(p.canonicalKey);

      expect(p.wikidataId).toMatch(/^Q[1-9]\d*$/);
      expect(personQids.has(p.wikidataId!)).toBe(false);
      personQids.add(p.wikidataId!);

      expect(p.roles.length).toBeGreaterThan(0);
      if (p.lifeYears?.birth !== undefined && p.lifeYears?.death !== undefined) {
        expect(p.lifeYears.birth).toBeLessThanOrEqual(p.lifeYears.death);
      }

      const localNorms = new Set<string>();
      for (const alias of [p.displayName, ...p.aliases]) {
        const norm = normalizeEntityAliasText(alias);
        if (!norm || localNorms.has(norm)) continue;
        localNorms.add(norm);
        expect(personAliases.has(norm), `Person alias collision: ${alias}`).toBe(false);
        personAliases.set(norm, p.id);
      }
    }

    const placeIds = new Set<string>();
    const placeQids = new Set<string>();
    const placeAliases = new Map<string, string>();

    for (const pl of places!.entities) {
      expect(pl.id).toMatch(/^place-[a-z0-9-]+$/);
      expect(placeIds.has(pl.id)).toBe(false);
      placeIds.add(pl.id);

      expect(pl.wikidataId).toMatch(/^Q[1-9]\d*$/);
      expect(placeQids.has(pl.wikidataId!)).toBe(false);
      placeQids.add(pl.wikidataId!);

      const [lon, lat] = pl.coordinates;
      expect(lon).toBeGreaterThanOrEqual(-180);
      expect(lon).toBeLessThanOrEqual(180);
      expect(lat).toBeGreaterThanOrEqual(-90);
      expect(lat).toBeLessThanOrEqual(90);

      const labels = [pl.name, ...pl.aliases, ...(pl.historicalNames?.map((hn) => hn.name) ?? [])];
      const localNorms = new Set<string>();
      for (const lbl of labels) {
        const norm = normalizePlaceAliasForLookup(lbl);
        if (!norm || localNorms.has(norm)) continue;
        localNorms.add(norm);
        expect(placeAliases.has(norm), `Place alias collision: ${lbl}`).toBe(false);
        placeAliases.set(norm, pl.id);
      }
    }
  });

  it('excludes data/entities/ from branch module discovery and indexes entityRegistryPaths with SHA-256 hashes', () => {
    const modules = discoverTimelineModules(PUBLIC_DIR);
    expect(modules.some((m) => m.relFromPublic.startsWith('data/entities/'))).toBe(false);

    const index = buildTimelineModuleIndex(PUBLIC_DIR);
    expect(index.entityRegistryPaths?.persons).toBe('data/entities/persons.json');
    expect(index.entityRegistryPaths?.places).toBe('data/entities/places.json');
    expect(index.fileHashes?.['data/entities/persons.json']).toMatch(/^[0-9a-f]{12}$/);
    expect(index.fileHashes?.['data/entities/places.json']).toMatch(/^[0-9a-f]{12}$/);
    expect(index.files).not.toContain('data/entities/persons.json');
    expect(index.files).not.toContain('data/entities/places.json');
  });

  it('unifies canonical persons, disambiguates homonyms, enriches PersonDossier, and preserves fallback for unlisted names', () => {
    const { persons, places } = loadRealRegistries();
    registerEntityRegistries({ persons, places });

    expect(findPersonEntityByRaw('Дмитрий Иванович Донской')?.id).toBe('person-dmitry-donskoy');
    expect(findPersonEntityByRaw('Император Пётр I')?.id).toBe('person-peter-i');
    expect(findPersonEntityByRaw('Борис Ельцин')?.id).toBe('person-yeltsin');

    const events: EnrichedEvent[] = [
      makeMockEvent({
        id: 'ev-1',
        title: 'Куликовская битва',
        startYear: 1380,
        keyFigures: ['Дмитрий Иванович Донской'],
      }),
      makeMockEvent({
        id: 'ev-2',
        title: 'Московский договор',
        startYear: 1382,
        keyFigures: ['Дмитрий Донской'],
      }),
      makeMockEvent({
        id: 'ev-3',
        title: 'Крестьянская реформа',
        startYear: 1861,
        keyFigures: ['Николай Милютин', 'Александр II'],
      }),
      makeMockEvent({
        id: 'ev-4',
        title: 'Военная реформа',
        startYear: 1874,
        keyFigures: ['Дмитрий Милютин', 'Д. А. Милютин'],
      }),
      makeMockEvent({
        id: 'ev-5',
        title: 'Споры в комитете',
        startYear: 1865,
        keyFigures: ['Милютин'],
      }),
      makeMockEvent({
        id: 'ev-6',
        title: 'Лицейские годы',
        startYear: 1815,
        keyFigures: ['А. С. Пушкин'],
      }),
      makeMockEvent({
        id: 'ev-7',
        title: 'Пушкинский кружок',
        startYear: 1830,
        keyFigures: ['Пушкин'],
      }),
      makeMockEvent({
        id: 'ev-8',
        title: 'Философия и история',
        startYear: 1878,
        keyFigures: ['Владимир Соловьёв', 'Сергей Соловьёв', 'Зиновий Соловьёв'],
      }),
      makeMockEvent({
        id: 'ev-9',
        title: 'Неканонический автор и явный personId',
        startYear: 1885,
        keyFigures: ['И. Е. Репин'],
        personIds: ['person-tolstoy-lev'],
      }),
    ];

    const index = buildPersonDossierIndex(events, []);

    // Унификация Дмитрия Донского
    const donskoy = index.dossiers.get('medieval:дмитрий донской');
    expect(donskoy).toBeDefined();
    expect(donskoy!.events.map((e) => e.id)).toEqual(['ev-1', 'ev-2']);
    expect(donskoy!.entityId).toBe('person-dmitry-donskoy');
    expect(donskoy!.wikidataId).toBe('Q189232');
    expect(donskoy!.lifeYears).toEqual({ birth: 1350, death: 1389 });
    expect(donskoy!.roles).toContain('ruler');

    // Различение однофамильцев Милютиных и Соловьёвых
    const nMilyutin = index.dossiers.get('person:милютин|н.а');
    const dMilyutin = index.dossiers.get('person:милютин|д.а');
    expect(nMilyutin?.wikidataId).toBe('Q534250');
    expect(dMilyutin?.wikidataId).toBe('Q469704');
    expect(nMilyutin?.events.map((e) => e.id)).toEqual(['ev-3']);
    expect(dMilyutin?.events.map((e) => e.id)).toEqual(['ev-4']);
    // Голая фамилия «Милютин» не приклеивается к одному из братьев
    expect(index.dossiers.has('surname:милютин')).toBe(true);

    expect(index.dossiers.get('person:соловьев|в.с')?.wikidataId).toBe('Q211887');
    expect(index.dossiers.get('person:соловьев|с.м')?.wikidataId).toBe('Q312476');
    expect(index.dossiers.get('person:соловьев|з.п')?.wikidataId).toBe('Q4427858');

    // Однозначная голая фамилия «Пушкин» продолжает объединяться с А. С. Пушкиным
    const pushkin = index.dossiers.get('person:пушкин|а.с');
    expect(pushkin?.events.map((e) => e.id)).toEqual(['ev-6', 'ev-7']);
    expect(pushkin?.wikidataId).toBe('Q7200');
    expect(resolvePersonKey('person-pushkin', index.dossiers, index.rawToKey)).toBe('person:пушкин|а.с');

    // Явная ссылка personIds и обратная совместимость для нереестрового И. Е. Репина
    const tolstoy = index.dossiers.get('person:толстой|л.н');
    expect(tolstoy?.entityId).toBe('person-tolstoy-lev');
    expect(tolstoy?.events.map((e) => e.id)).toEqual(['ev-9']);

    const repinKey = extractPreliminaryPersonKey('И. Е. Репин')?.preliminaryKey;
    expect(repinKey).toBe('person:репин|и.е');
    expect(index.dossiers.get('person:репин|и.е')?.displayName).toBe('И. Е. Репин');
    expect(index.dossiers.get('person:репин|и.е')?.entityId).toBeUndefined();

    // Round-trip сериализация для Engine Worker сохраняет канонические метаданные
    const serialized = serializePersonDossierIndex(index);
    const rehydrated = rehydratePersonDossierIndex(serialized, events, []);
    const rehydratedPushkin = rehydrated.dossiers.get('person:пушкин|а.с');
    expect(rehydratedPushkin?.entityId).toBe('person-pushkin');
    expect(rehydratedPushkin?.wikidataId).toBe('Q7200');
    expect(rehydratedPushkin?.lifeYears).toEqual({ birth: 1799, death: 1837 });
    expect(rehydratedPushkin?.roles).toEqual(['writer']);
  });

  it('resolves canonical places, historical renames, Russian inflections, and fallback macro-regions', () => {
    const { persons, places } = loadRealRegistries();
    registerEntityRegistries({ persons, places });

    const petrogradPlaces = resolveEventPlaces({ region: 'Петроград' });
    expect(petrogradPlaces.map((p) => p.id)).toEqual(['place-saint-petersburg']);
    expect(petrogradPlaces[0].coordinates).toEqual([30.3351, 59.9343]);
    expect(getPlaceHistoricalNameForYear(petrogradPlaces[0], 1918)).toBe('Петроград');
    expect(getPlaceHistoricalNameForYear(petrogradPlaces[0], 1943)).toBe('Ленинград');
    expect(getPlaceHistoricalNameForYear(petrogradPlaces[0], 1995)).toBe('Санкт-Петербург');

    const stalingradPlaces = resolveEventPlaces({ region: 'Сталинград (Царицын)' });
    expect(stalingradPlaces.map((p) => p.id)).toEqual(['place-volgograd']);
    expect(getPlaceHistoricalNameForYear(stalingradPlaces[0], 1800)).toBe('Царицын');
    expect(getPlaceHistoricalNameForYear(stalingradPlaces[0], 1942)).toBe('Сталинград');
    expect(classifyEventMacroRegions({ region: 'Сталинград', task: 'WARS' })).toEqual(['rus_volga_ural']);

    // Различение Вены и Венеции при падежных окончаниях
    expect(resolveEventPlaces({ region: 'в Вене' }).map((p) => p.id)).toEqual(['place-vienna']);
    expect(resolveEventPlaces({ region: 'в Венеции' }).map((p) => p.id)).toEqual(['place-venice']);

    // Составные регионы и явные placeIds
    const dualPlaces = resolveEventPlaces({ region: 'Москва / Санкт-Петербург' });
    expect(dualPlaces.map((p) => p.id).sort()).toEqual(['place-moscow', 'place-saint-petersburg']);
    expect(
      classifyEventMacroRegions({ region: 'Неуказанный пункт', placeIds: ['place-istanbul'], task: 'WORLD' }),
    ).toEqual(['middle_east_africa']);

    // Обратная совместимость для нереестровых макрогеографических формулировок
    expect(classifyEventMacroRegions({ region: 'Арктика и Северный морской путь', task: 'TECH' })).toEqual([
      'rus_siberia_fareast',
    ]);
    expect(classifyEventMacroRegions({ region: 'Мировой океан', task: 'WORLD' })).toEqual([
      'americas_global',
    ]);
  });
});
