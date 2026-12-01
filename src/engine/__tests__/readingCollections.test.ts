import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { READING_BOOKS, READING_COLLECTIONS } from '../../data/readingCollections';
import type { EnrichedEvent, SyncManifest, TimelineDataFile } from '../../types/timeline';
import {
  formatCardToMarkdown,
  formatReadingCollectionToMarkdown,
  formatReadingSliceToMarkdown,
} from '../../utils/markdownExport';
import {
  extractBranchesFromStore,
  extractRulersFromStore,
  getEnrichedEvents,
  resolveMacroEras,
} from '../timelineEngine';
import {
  computeDynamicReadingFacets,
  doesBookMatchScope,
  filterReadingCatalog,
  getAllReadingBooks,
  getAllReadingCollections,
  getCollectionsContainingBook,
  getPrimaryReadingRouteForEvent,
  getReadingBookById,
  getReadingFacetCounts,
  getReadingRecommendationsForEra,
  getReadingRecommendationsForEvent,
  getReadingRecommendationsForRuler,
  getReadingRecommendationsForWindow,
  getReadingRouteForCampaign,
  getResolvedReadingCollectionById,
  reconcileReadingFilterSelection,
  searchAllReadingBooks,
} from '../reading/readingCollections';
import { buildCommandSearchIndex, searchCommandIndex } from '../search/commandSearch';

function collectPublicDataIds() {
  const dataDir = path.resolve(process.cwd(), 'public/data');
  const manifest = JSON.parse(
    fs.readFileSync(path.join(dataDir, 'sync.manifest.json'), 'utf8'),
  ) as {
    macroEras: Array<{ id: string }>;
    mountedFiles?: Array<{ campaignPackId?: string }>;
    campaignPacks?: Array<{ id: string }>;
  };

  const rulersFile = JSON.parse(
    fs.readFileSync(path.join(dataDir, 'rulers.json'), 'utf8'),
  ) as {
    rulers?: Array<{ id: string }>;
  };

  const writersWorksFile = JSON.parse(
    fs.readFileSync(path.join(dataDir, 'writers_works.json'), 'utf8'),
  ) as { nodes?: Array<{ id: string }> };

  const worldLitFile = JSON.parse(
    fs.readFileSync(path.join(dataDir, 'world_literature.json'), 'utf8'),
  ) as { nodes?: Array<{ id: string }> };

  const eventIds = new Set<string>();
  const eventsById = new Map<string, Record<string, unknown>>();
  const campaignIds = new Set<string>();

  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.name.endsWith('.json') && entry.name !== 'sync.manifest.json') {
        const parsed = JSON.parse(fs.readFileSync(full, 'utf8')) as {
          campaignPack?: { id?: string };
          nodes?: Array<{ id?: string } & Record<string, unknown>>;
          events?: Array<{ id?: string } & Record<string, unknown>>;
        };
        if (typeof parsed.campaignPack?.id === 'string' && parsed.campaignPack.id.trim()) {
          campaignIds.add(parsed.campaignPack.id.trim());
        }
        const items = Array.isArray(parsed.nodes)
          ? parsed.nodes
          : Array.isArray(parsed.events)
            ? parsed.events
            : [];
        for (const ev of items) {
          if (typeof ev.id === 'string' && ev.id.trim()) {
            eventIds.add(ev.id);
            eventsById.set(ev.id, ev);
          }
        }
      }
    }
  };
  walk(dataDir);

  for (const p of manifest.campaignPacks ?? []) {
    if (p.id) campaignIds.add(p.id);
  }
  for (const f of manifest.mountedFiles ?? []) {
    if (f.campaignPackId) campaignIds.add(f.campaignPackId);
  }

  return {
    eventIds,
    eventsById,
    eraIds: new Set(manifest.macroEras.map((era) => era.id)),
    rulerIds: new Set((rulersFile.rulers ?? []).map((r) => r.id)),
    campaignIds,
    russianWorkIds: (writersWorksFile.nodes ?? []).map((n) => n.id),
    worldWorkIds: (worldLitFile.nodes ?? []).map((n) => n.id),
  };
}

describe('readingCollections unified catalog (140 books, 16 collections)', () => {
  it('defines 140 unique normalized books and 16 collections across 3 groups', () => {
    const books = getAllReadingBooks();
    const collections = getAllReadingCollections();

    expect(books.length).toBe(140);
    expect(collections.length).toBe(16);

    expect(collections.filter((c) => c.kind === 'campaign_route').length).toBe(1);
    expect(collections.filter((c) => c.kind === 'era_route').length).toBe(6);
    expect(collections.filter((c) => c.kind === 'thematic').length).toBe(9);

    const uniqueBookIds = new Set(books.map((b) => b.id));
    expect(uniqueBookIds.size).toBe(books.length);

    const uniqueColIds = new Set(collections.map((c) => c.id));
    expect(uniqueColIds.size).toBe(collections.length);

    for (const book of books) {
      expect(book.citation.trim().length).toBeGreaterThan(15);
      expect(book.annotation.trim().length).toBeGreaterThan(40);
      expect(book.coveredStartYear).toBeLessThanOrEqual(book.coveredEndYear);
      for (const pairedId of book.pairedBookIds ?? []) {
        expect(getReadingBookById(pairedId)).not.toBeNull();
      }
      // Каждая из 140 книг входит хотя бы в одну подборку
      expect(
        getCollectionsContainingBook(book.id).length,
        `Book "${book.id}" is not included in any collection`,
      ).toBeGreaterThan(0);
    }
  });

  it('covers 100% of writers_works.json (97) and world_literature.json (20) without duplicates', () => {
    const { russianWorkIds, worldWorkIds } = collectPublicDataIds();
    const books = getAllReadingBooks();

    expect(russianWorkIds.length).toBe(97);
    expect(worldWorkIds.length).toBe(20);

    const linkedCardIds = books
      .map((b) => b.linkedAtlasCardId)
      .filter((id): id is string => Boolean(id));

    // Каждое из 97 русских и 20 мировых произведений атласа привязано ровно к одной книжной записи
    for (const workId of [...russianWorkIds, ...worldWorkIds]) {
      expect(
        linkedCardIds.includes(workId),
        `Atlas literary work "${workId}" is missing from reading catalog`,
      ).toBe(true);
    }

    // «Красное колесо» унифицировано в book-solzhenitsyn-red-wheel без дублирования
    const redWheelEntries = books.filter(
      (b) => b.linkedAtlasCardId === '1971-solzhenitsyn-krasnoe-koleso',
    );
    expect(redWheelEntries.length).toBe(1);
    expect(redWheelEntries[0].id).toBe('book-solzhenitsyn-red-wheel');
  });

  it('links multi-theme classics to multiple events and multiple collections (many-to-many)', () => {
    const multiClassics = [
      'book-atlas-1863-tolstoy-voyna-i-mir',
      'book-atlas-1836-pushkin-kapitanskaya-dochka',
      'book-atlas-1825-pushkin-boris-godunov',
      'book-atlas-1925-sholokhov-tikhiy-don',
      'book-atlas-1945-pasternak-doktor-zhivago',
      'book-solzhenitsyn-red-wheel',
      'book-atlas-1949-world-orwell-1984-dystopia',
    ];

    for (const bookId of multiClassics) {
      const book = getReadingBookById(bookId);
      expect(book, `Missing classic "${bookId}"`).not.toBeNull();
      expect(
        book!.eventIds.length,
        `Expected "${bookId}" to link to multiple events`,
      ).toBeGreaterThanOrEqual(3);
      expect(
        getCollectionsContainingBook(bookId).length,
        `Expected "${bookId}" to belong to >= 2 collections`,
      ).toBeGreaterThanOrEqual(2);
    }
  });

  it('preserves ww1-reading-route 13 sequential steps in strict academic tone', () => {
    const route = getResolvedReadingCollectionById('ww1-reading-route');
    expect(route).not.toBeNull();
    expect(route!.kind).toBe('campaign_route');
    expect(route!.campaignId).toBe('ww1');
    expect(route!.anchorEventId).toBe('1914-ww1');
    expect(route!.steps.length).toBe(13);

    const stepNumbers = route!.steps.map((s) => s.stepNumber);
    expect(stepNumbers).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);

    const forbiddenPersonalPattern = /уже\s+прочитано|прочитано\s+вами|вами\s+пройден|вы\s+увидели/i;

    for (const book of READING_BOOKS) {
      expect(book.title).not.toMatch(forbiddenPersonalPattern);
      expect(book.annotation).not.toMatch(forbiddenPersonalPattern);
      expect(book.editorialNote ?? '').not.toMatch(forbiddenPersonalPattern);
    }

    for (const col of READING_COLLECTIONS) {
      expect(col.title).not.toMatch(forbiddenPersonalPattern);
      expect(col.description).not.toMatch(forbiddenPersonalPattern);
      for (const step of col.steps) {
        expect(step.title).not.toMatch(forbiddenPersonalPattern);
        expect(step.subtitle).not.toMatch(forbiddenPersonalPattern);
        expect(step.note ?? '').not.toMatch(forbiddenPersonalPattern);
      }
    }
  });

  it('disambiguates A. A. Brusilov and N. S. Gumilyov on Step 9 with scholarly attribution', () => {
    const route = getResolvedReadingCollectionById('ww1-reading-route')!;
    const step9 = route.steps.find((s) => s.stepNumber === 9);
    expect(step9).toBeDefined();
    expect(step9!.books.length).toBe(2);

    const brusilov = step9!.books.find((b) => /Брусилов/i.test(b.author));
    const gumilyov = step9!.books.find((b) => /Гумил[её]в/i.test(b.author));

    expect(brusilov).toBeDefined();
    expect(gumilyov).toBeDefined();
    expect(brusilov!.title).toContain('Мои воспоминания');
    expect(gumilyov!.title).toContain('Записки кавалериста');
    expect(brusilov!.editorialNote).toMatch(/Гумил[её]в/i);
    expect(gumilyov!.editorialNote).toMatch(/Брусилов/i);
  });

  it('maintains 100% referential integrity against public/data/**/*.json', () => {
    const { eventIds, eventsById, eraIds, rulerIds, campaignIds } = collectPublicDataIds();

    for (const book of READING_BOOKS) {
      for (const evId of book.eventIds) {
        expect(eventIds.has(evId), `Unknown eventId "${evId}" in book "${book.id}"`).toBe(true);
      }
      if (book.linkedAtlasCardId) {
        expect(
          eventIds.has(book.linkedAtlasCardId),
          `Unknown linkedAtlasCardId "${book.linkedAtlasCardId}" in book "${book.id}"`,
        ).toBe(true);
      }
      for (const eraId of book.eraIds) {
        expect(eraIds.has(eraId), `Unknown eraId "${eraId}" in book "${book.id}"`).toBe(true);
      }
      for (const rulerId of book.rulerIds ?? []) {
        expect(rulerIds.has(rulerId), `Unknown rulerId "${rulerId}" in book "${book.id}"`).toBe(
          true,
        );
      }
      for (const campId of book.campaignIds ?? []) {
        expect(
          campaignIds.has(campId),
          `Unknown campaignId "${campId}" in book "${book.id}"`,
        ).toBe(true);
      }
    }

    for (const col of READING_COLLECTIONS) {
      if (col.anchorEventId) {
        expect(
          eventIds.has(col.anchorEventId),
          `Unknown anchorEventId "${col.anchorEventId}" in collection "${col.id}"`,
        ).toBe(true);
      }
      if (col.campaignId) {
        expect(
          campaignIds.has(col.campaignId),
          `Unknown campaignId "${col.campaignId}" in collection "${col.id}"`,
        ).toBe(true);
      }
      for (const eraId of col.eraIds) {
        expect(eraIds.has(eraId), `Unknown eraId "${eraId}" in collection "${col.id}"`).toBe(true);
      }
      for (const rulerId of col.rulerIds ?? []) {
        expect(rulerIds.has(rulerId), `Unknown rulerId "${rulerId}" in collection "${col.id}"`).toBe(
          true,
        );
      }
      for (const step of col.steps) {
        for (const hlId of step.highlightEventIds ?? []) {
          expect(
            eventIds.has(hlId),
            `Unknown highlightEventId "${hlId}" in "${col.id}" step ${step.stepNumber}`,
          ).toBe(true);
        }
        for (const bookId of step.bookIds) {
          expect(
            getReadingBookById(bookId),
            `Unknown bookId "${bookId}" in "${col.id}" step ${step.stepNumber}`,
          ).not.toBeNull();
        }
      }
    }

    const ww1Event = eventsById.get('1914-ww1') as { sources?: unknown[] } | undefined;
    expect(ww1Event).toBeDefined();
    const sourcesJoined = JSON.stringify(ww1Event?.sources ?? []);
    expect(sourcesJoined).toMatch(/Брусилов/i);
    expect(sourcesJoined).toMatch(/Такман/i);
    expect(sourcesJoined).toMatch(/Киган/i);
    expect(sourcesJoined).toMatch(/Гилберт/i);
    expect(sourcesJoined).toMatch(/Туз/i);
  });

  it('resolves contextual recommendations across Russian & World events, eras, rulers, and windows', () => {
    const ww1Recs = getReadingRecommendationsForEvent('1914-ww1');
    expect(ww1Recs.primaryRoute?.id).toBe('ww1-reading-route');
    expect(ww1Recs.collections.length).toBeGreaterThanOrEqual(5);
    expect(getPrimaryReadingRouteForEvent('1914-ww1')?.id).toBe('ww1-reading-route');
    expect(getReadingRouteForCampaign('ww1')?.id).toBe('ww1-reading-route');

    // Отечественная война 1812 года: Война и мир, Бородино, Крылов, Жуковский и др.
    const war1812Recs = getReadingRecommendationsForEvent('1812-patriotic-war');
    expect(war1812Recs.books.some((b) => b.id === 'book-atlas-1863-tolstoy-voyna-i-mir')).toBe(true);
    expect(
      war1812Recs.books.some((b) => b.id === 'book-atlas-1837-lermontov-borodino-kalashnikov'),
    ).toBe(true);

    // Восстание Пугачёва: ретроспективная «Капитанская дочка» и «Пугачёв» Есенина
    const pugachevRecs = getReadingRecommendationsForEvent('1773-pugachev');
    expect(
      pugachevRecs.books.some((b) => b.id === 'book-atlas-1836-pushkin-kapitanskaya-dochka'),
    ).toBe(true);
    expect(pugachevRecs.books.some((b) => b.id === 'book-atlas-1921-yesenin-pugachev')).toBe(true);

    // Смутное время: «Борис Годунов» и «История государства Российского»
    const smutaRecs = getReadingRecommendationsForEvent('1609-time-of-troubles-intervention');
    expect(smutaRecs.books.some((b) => b.id === 'book-atlas-1825-pushkin-boris-godunov')).toBe(true);
    expect(smutaRecs.books.some((b) => b.id === 'book-atlas-1816-karamzin-history-state')).toBe(
      true,
    );

    // Великая реформа 1861 года: корпус пореформенной классики
    const reform1861Recs = getReadingRecommendationsForEvent('1861-reform-emancipation');
    expect(reform1861Recs.books.length).toBeGreaterThanOrEqual(12);

    // Великая Отечественная война и Большой террор
    const ww2Recs = getReadingRecommendationsForEvent('1941-ww2');
    expect(ww2Recs.books.some((b) => b.id === 'book-atlas-1941-tvardovsky-vasily-terkin')).toBe(
      true,
    );
    expect(ww2Recs.books.some((b) => b.id === 'book-atlas-1956-sholokhov-sudba-cheloveka')).toBe(
      true,
    );

    const terrorRecs = getReadingRecommendationsForEvent('1937-great-terror');
    expect(terrorRecs.books.some((b) => b.id === 'book-atlas-1935-akhmatova-rekviem')).toBe(true);
    expect(
      terrorRecs.books.some((b) => b.id === 'book-atlas-1949-world-orwell-1984-dystopia'),
    ).toBe(true);

    // Все основные макро-эпохи (ERA_1..ERA_10) теперь имеют привязанные книги
    for (let i = 1; i <= 10; i += 1) {
      expect(
        getReadingRecommendationsForEra(`ERA_${i}`).books.length,
        `Expected books in ERA_${i}`,
      ).toBeGreaterThan(0);
    }

    // Правители разных эпох
    expect(getReadingRecommendationsForRuler('ruler-alexander-1').books.length).toBeGreaterThanOrEqual(
      6,
    );
    expect(getReadingRecommendationsForRuler('ruler-catherine-2').books.length).toBeGreaterThanOrEqual(
      5,
    );
    expect(getReadingRecommendationsForRuler('ruler-stalin').books.length).toBeGreaterThanOrEqual(
      10,
    );

    // Древняя Русь 862–988 теперь охватывается «Повестью временных лет» и Карамзиным
    const ancientWindow = getReadingRecommendationsForWindow(862, 988);
    expect(
      ancientWindow.books.some((b) => b.id === 'book-atlas-1113-povest-vremennykh-let'),
    ).toBe(true);
  });

  it('supports global catalog search and Command Search (Ctrl+K) across all 140 books and 16 collections', () => {
    const orwell = searchAllReadingBooks('Оруэлл');
    expect(orwell.some((b) => b.id === 'book-atlas-1949-world-orwell-1984-dystopia')).toBe(true);

    // Нормализация ё → е
    const terkin = searchAllReadingBooks('Теркин');
    expect(terkin.some((b) => b.id === 'book-atlas-1941-tvardovsky-vasily-terkin')).toBe(true);

    const memoirsOnly = searchAllReadingBooks('', 'memoir');
    expect(memoirsOnly.length).toBeGreaterThanOrEqual(10);
    expect(memoirsOnly.every((b) => b.category === 'memoir')).toBe(true);

    const index = buildCommandSearchIndex({
      eras: [],
      rulers: [],
      events: [],
      personDossiers: new Map(),
      campaignPacks: [],
      branches: [],
    });

    const readingItems = index.byCategory.reading;
    expect(readingItems.length).toBe(16 + 140);

    const tuchman = searchCommandIndex(index, 'Такман', { categoryFilter: 'reading' });
    expect(tuchman.length).toBeGreaterThan(0);
    expect(tuchman[0].items[0].targetId).toContain('::book-tuchman-guns-of-august');

    const warAndPeace = searchCommandIndex(index, 'Война и мир', { categoryFilter: 'reading' });
    expect(warAndPeace.length).toBeGreaterThan(0);
    expect(warAndPeace[0].items[0].targetId).toContain('::book-atlas-1863-tolstoy-voyna-i-mir');
  });

  it('exports campaign routes, era routes, and contextual books to Markdown', () => {
    const route = getResolvedReadingCollectionById('ww1-reading-route')!;
    const mdCollection = formatReadingCollectionToMarkdown(route);

    expect(mdCollection.content).toContain(`# ${route.title}`);
    expect(mdCollection.content).toContain('### Шаг 1.');
    expect(mdCollection.content).toContain('### Шаг 13.');
    expect(mdCollection.content).toContain('Николай Степанович Гумилёв');
    expect(mdCollection.content).toContain('*ГОСТ:*');

    const eraRoute = getResolvedReadingCollectionById('chronicle-19th-century')!;
    const mdEraRoute = formatReadingCollectionToMarkdown(eraRoute);
    expect(mdEraRoute.content).toContain('Хронологический маршрут по эпохе');
    expect(mdEraRoute.content).toContain('Война и мир');

    const dataDir = path.resolve(process.cwd(), 'public/data');
    const manifest = JSON.parse(
      fs.readFileSync(path.join(dataDir, 'sync.manifest.json'), 'utf8'),
    ) as SyncManifest;
    const wars = JSON.parse(
      fs.readFileSync(path.join(dataDir, 'wars.json'), 'utf8'),
    ) as TimelineDataFile;
    const rulersFile = JSON.parse(
      fs.readFileSync(path.join(dataDir, 'rulers.json'), 'utf8'),
    ) as TimelineDataFile;
    const filesMap: Record<string, TimelineDataFile> = {
      'data/rulers.json': rulersFile,
      'data/wars.json': wars,
    };
    const rulers = extractRulersFromStore(manifest, filesMap);
    const enriched = getEnrichedEvents(manifest, filesMap, rulers);
    const ww1Card = enriched.find((ev) => ev.id === '1914-ww1') as EnrichedEvent | undefined;
    expect(ww1Card).toBeDefined();

    const mdCard = formatCardToMarkdown({
      card: ww1Card!,
      branches: extractBranchesFromStore(manifest, filesMap),
    });
    expect(mdCard.content).toContain(`## ${route.title} (13 шагов)`);
    expect(mdCard.content).toContain('### Шаг 01.');
    expect(mdCard.content).toContain('### Шаг 13.');
  });

  it('supports composable facet filtering (era, campaign, ruler, scope, kind, category, query) and slice export', () => {
    const facets = getReadingFacetCounts();
    expect(facets.byScope.all).toBe(140);
    expect(facets.byScope.russia).toBeGreaterThan(80);
    expect(facets.byScope.world).toBeGreaterThan(20);
    expect(facets.byCampaign.ww1).toBeGreaterThanOrEqual(18);
    expect(facets.byEra.ERA_7).toBeGreaterThan(10);
    expect(facets.byRuler['ruler-alexander-1']).toBeGreaterThanOrEqual(6);

    // Проверка doesBookMatchScope: scope === 'both' попадает и в russia, и в world
    const bothBook = getAllReadingBooks().find((b) => b.scope === 'both');
    expect(bothBook).toBeDefined();
    expect(doesBookMatchScope(bothBook!, 'all')).toBe(true);
    expect(doesBookMatchScope(bothBook!, 'russia')).toBe(true);
    expect(doesBookMatchScope(bothBook!, 'world')).toBe(true);

    // Фильтр по кампании + категории сохраняет pre-category счётчики для остальных жанров
    const ww1Memoirs = filterReadingCatalog({
      campaignId: 'ww1',
      category: 'memoir',
    });
    expect(ww1Memoirs.books.length).toBeGreaterThan(0);
    expect(ww1Memoirs.books.every((b) => b.category === 'memoir')).toBe(true);
    expect(ww1Memoirs.totalBeforeCategory).toBe(facets.byCampaign.ww1);
    expect(ww1Memoirs.categoryCounts.monograph).toBeGreaterThan(0);
    expect(ww1Memoirs.matchingCollections[0]?.id).toBe('ww1-reading-route');

    // Комбинация: Эпоха + Правитель + Контекст + Поиск
    const alex1Russia = filterReadingCatalog({
      eraId: 'ERA_7',
      rulerId: 'ruler-alexander-1',
      scope: 'russia',
      query: 'Война и мир',
    });
    expect(
      alex1Russia.books.some((b) => b.id === 'book-atlas-1863-tolstoy-voyna-i-mir'),
    ).toBe(true);
    expect(alex1Russia.matchingCollections.length).toBeGreaterThanOrEqual(2);

    // Фильтр по типу подборки (thematic) + мировой контекст
    const worldThematic = filterReadingCatalog({
      kind: 'thematic',
      scope: 'world',
    });
    expect(worldThematic.books.length).toBeGreaterThan(0);
    expect(worldThematic.books.every((b) => doesBookMatchScope(b, 'world'))).toBe(true);
    expect(worldThematic.matchingCollections.every((c) => c.kind === 'thematic')).toBe(true);

    // Экспорт комбинированного среза в Markdown
    const sliceMd = formatReadingSliceToMarkdown({
      title: 'Эпоха Александра I · Россия',
      activeFilters: [
        { label: 'Правитель', value: 'Александр I (1801–1825)' },
        { label: 'Контекст', value: 'Россия' },
      ],
      books: alex1Russia.books,
      matchingCollections: alex1Russia.matchingCollections,
    });
    expect(sliceMd.filename).toBe('reading-catalog-slice.md');
    expect(sliceMd.content).toContain('# Эпоха Александра I · Россия');
    expect(sliceMd.content).toContain('- **Правитель:** Александр I (1801–1825)');
    expect(sliceMd.content).toContain('Война и мир');
    expect(sliceMd.content).toContain('*ГОСТ:*');
  });

  it('dynamically cross-filters Эпоха, Правитель, Кампания, and Подборка with chronological accuracy and auto-reconciliation', () => {
    const dataDir = path.resolve(process.cwd(), 'public/data');
    const manifest = JSON.parse(
      fs.readFileSync(path.join(dataDir, 'sync.manifest.json'), 'utf8'),
    ) as SyncManifest;
    const rulersFile = JSON.parse(
      fs.readFileSync(path.join(dataDir, 'rulers.json'), 'utf8'),
    ) as { rulers: Array<{ id: string; startYear: number; endYear: number }> };

    const resolvedEras = resolveMacroEras(manifest.macroEras);
    const metadata = {
      eras: resolvedEras.map((e) => ({
        id: e.id,
        startYear: e.startYear,
        endYear: e.endYear,
      })),
      rulers: rulersFile.rulers.map((r) => ({
        id: r.id,
        startYear: r.startYear,
        endYear: r.endYear,
      })),
      campaigns: [{ id: 'ww1', startYear: 1914, endYear: 1918 }],
    };

    // 1. Выбрана эпоха СССР (ERA_10, 1917–1991): в правителях только советские лидеры (без Вещего Олега, Екатерины II, Николая II)
    const ussrFacets = computeDynamicReadingFacets(
      { eraId: 'ERA_10', rulerId: 'all', campaignId: 'all', collectionId: 'all' },
      metadata,
    );
    expect(ussrFacets.byRuler['ruler-stalin']).toBeGreaterThan(0);
    expect(ussrFacets.byRuler['ruler-lenin']).toBeGreaterThan(0);
    expect(ussrFacets.byRuler['ruler-oleg']).toBeUndefined();
    expect(ussrFacets.byRuler['ruler-catherine-2']).toBeUndefined();
    expect(ussrFacets.byRuler['ruler-nicholas-2']).toBeUndefined();
    // В подборках остаются советские и сквозные, но пропадает «Древняя Русь»
    expect(ussrFacets.byCollection['chronicle-20th-century']).toBeGreaterThan(0);
    expect(ussrFacets.byCollection['chronicle-rus-tsardom']).toBeUndefined();
    // При этом сама «Эпоха» остаётся дизъюнктивной (можно сразу переключить эпоху на другую)
    expect(Object.keys(ussrFacets.byEra).length).toBeGreaterThanOrEqual(10);

    // 2. Выбран правитель Вещий Олег: в эпохах только Древняя Русь (ERA_1), в кампаниях пусто, в подборках нет XX века
    const olegFacets = computeDynamicReadingFacets(
      { eraId: 'all', rulerId: 'ruler-oleg', campaignId: 'all', collectionId: 'all' },
      metadata,
    );
    expect(Object.keys(olegFacets.byEra)).toEqual(['ERA_1']);
    expect(Object.keys(olegFacets.byCampaign)).toEqual([]);
    expect(olegFacets.byCollection['chronicle-rus-tsardom']).toBeGreaterThan(0);
    expect(olegFacets.byCollection['chronicle-20th-century']).toBeUndefined();

    // 3. Выбрана кампания ПМВ: в эпохах только ERA_9 и ERA_10, в правителях только Николай II / Временное правительство / Ленин
    const ww1Facets = computeDynamicReadingFacets(
      { eraId: 'all', rulerId: 'all', campaignId: 'ww1', collectionId: 'all' },
      metadata,
    );
    expect(ww1Facets.byEra.ERA_9).toBeGreaterThan(0);
    expect(ww1Facets.byEra.ERA_1).toBeUndefined();
    expect(ww1Facets.byRuler['ruler-nicholas-2']).toBeGreaterThan(0);
    expect(ww1Facets.byRuler['ruler-oleg']).toBeUndefined();
    expect(ww1Facets.byRuler['ruler-stalin']).toBeUndefined();
    expect(ww1Facets.byCollection['ww1-reading-route']).toBeGreaterThan(0);
    expect(ww1Facets.byCollection['chronicle-rus-tsardom']).toBeUndefined();

    // 4. Выбрана подборка «Древняя Русь и Московское царство»: в правителях нет советских лидеров и Александра I
    const rusColFacets = computeDynamicReadingFacets(
      {
        eraId: 'all',
        rulerId: 'all',
        campaignId: 'all',
        collectionId: 'chronicle-rus-tsardom',
      },
      metadata,
    );
    expect(rusColFacets.byEra.ERA_1).toBeGreaterThan(0);
    expect(rusColFacets.byEra.ERA_7).toBeUndefined();
    expect(rusColFacets.byRuler['ruler-oleg']).toBeGreaterThan(0);
    expect(rusColFacets.byRuler['ruler-stalin']).toBeUndefined();
    expect(rusColFacets.byRuler['ruler-alexander-1']).toBeUndefined();

    // 5. Автосогласование сбрасывает несовместимого правителя при смене эпохи, но сохраняет совместимые фильтры
    const reconciledIncompatible = reconcileReadingFilterSelection(
      {
        eraId: 'ERA_10',
        rulerId: 'ruler-oleg',
        campaignId: 'all',
        collectionId: 'chronicle-rus-tsardom',
      },
      'era',
      metadata,
    );
    expect(reconciledIncompatible).toEqual({
      eraId: 'ERA_10',
      rulerId: 'all',
      campaignId: 'all',
      collectionId: 'all',
    });

    const reconciledCompatible = reconcileReadingFilterSelection(
      {
        eraId: 'ERA_10',
        rulerId: 'ruler-stalin',
        campaignId: 'all',
        collectionId: 'chronicle-20th-century',
      },
      'ruler',
      metadata,
    );
    expect(reconciledCompatible).toEqual({
      eraId: 'ERA_10',
      rulerId: 'ruler-stalin',
      campaignId: 'all',
      collectionId: 'chronicle-20th-century',
    });
  });

  it('integrates D. M. Balashov biography (14 scientific publications), 15 prose works, 6 monographs, and Gosudari Moskovskie collection', () => {
    const { eventsById } = collectPublicDataIds();
    const bio = eventsById.get('1927-balashov-dmitry') as
      | { title?: string; details?: string; sources?: Array<{ citation?: string }> }
      | undefined;
    expect(bio).toBeDefined();
    expect(bio?.title).toBe('Дмитрий Михайлович Балашов');
    expect(bio?.details).toContain('Эдвард Михайлович Гипси');
    expect(bio?.details).toContain('Козынево');

    const bioSourcesText = (bio?.sources ?? []).map((s) => s.citation ?? '').join('\n');
    expect(bioSourcesText).toContain('Князь Дмитрий и его невеста Домна');
    expect(bioSourcesText).toContain('История развития жанра русской баллады');
    expect(bioSourcesText).toContain('Русские свадебные песни Терского берега Белого моря');
    expect(bioSourcesText).toContain('Сказки Терского берега Белого моря');
    expect(bioSourcesText).toContain('Уникальная редакция былины о Дюке Степановиче');
    expect(bioSourcesText).toContain('Из истории русского былинного эпоса');
    expect(bioSourcesText).toContain('Русские народные баллады');
    expect(bioSourcesText).toContain('Эпос и история');
    expect(bioSourcesText).toContain('Русская свадьба');
    expect(bioSourcesText).toContain('В какое время мы живём');
    expect(bioSourcesText).toContain('Птичка — железный нос, деревянный хвост');

    const balashovBooks = getAllReadingBooks().filter((b) =>
      b.author.includes('Дмитрий Михайлович Балашов'),
    );
    expect(balashovBooks.length).toBe(21);
    expect(balashovBooks.filter((b) => b.category === 'fiction').length).toBe(15);
    expect(balashovBooks.filter((b) => b.category === 'monograph').length).toBe(6);
    expect(searchAllReadingBooks('Балашов').length).toBeGreaterThanOrEqual(21);

    // Проверка ISBN, переданных пользователем
    expect(getReadingBookById('book-atlas-1991-balashov-pokhvala-sergiyu')?.citation).toContain(
      '978-5-17-041404-8',
    );
    expect(getReadingBookById('book-atlas-1975-balashov-mladshiy-syn')?.citation).toContain(
      '978-5-17-066439-9',
    );
    expect(getReadingBookById('book-atlas-1979-balashov-velikiy-stol')?.citation).toContain(
      '978-5-17-058525-0',
    );
    expect(getReadingBookById('book-atlas-1981-balashov-bremya-vlasti')?.citation).toContain(
      '5-17-029163-9',
    );

    // Авторская подборка-маршрут «Государи Московские» и контекстные рекомендации XIII–XV вв.
    const route = getResolvedReadingCollectionById('balashov-gosudari-moskovskie');
    expect(route).not.toBeNull();
    expect(route!.steps.length).toBe(6);
    expect(route!.steps.flatMap((s) => s.books).length).toBe(21);

    const kalitaRecs = getReadingRecommendationsForRuler('ruler-ivan-kalita');
    expect(kalitaRecs.books.some((b) => b.id === 'book-atlas-1981-balashov-bremya-vlasti')).toBe(
      true,
    );
    const kulikovoRecs = getReadingRecommendationsForEvent('1378-vozha-kulikovo');
    expect(
      kulikovoRecs.books.some(
        (b) => b.id === 'book-atlas-1992-balashov-svyataya-rus-1-stepnoy-prolog',
      ),
    ).toBe(true);
    const novgorodRecs = getReadingRecommendationsForEvent('1471-novgorod-campaigns');
    expect(
      novgorodRecs.books.some((b) => b.id === 'book-atlas-1972-balashov-marfa-posadnitsa'),
    ).toBe(true);
  });
});



