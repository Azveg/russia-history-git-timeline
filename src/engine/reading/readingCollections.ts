import { READING_BOOKS, READING_COLLECTIONS } from '../../data/readingCollections';
import type {
  ReadingBookCategory,
  ReadingBookEntry,
  ReadingCollection,
  ReadingCollectionKind,
  ResolvedReadingCollection,
  ResolvedReadingStep,
} from '../../types/timeline';

export const READING_CATEGORY_META: Record<
  ReadingBookCategory,
  { label: string; shortLabel: string; pluralLabel: string }
> = {
  monograph: {
    label: 'Историческое исследование',
    shortLabel: 'Исследование',
    pluralLabel: 'Исследования',
  },
  memoir: {
    label: 'Мемуары и свидетельства',
    shortLabel: 'Мемуары',
    pluralLabel: 'Мемуары',
  },
  fiction: {
    label: 'Художественная проза и эпопея',
    shortLabel: 'Проза',
    pluralLabel: 'Проза и эпопея',
  },
  popular_history: {
    label: 'Научно-популярная история',
    shortLabel: 'Науч.-поп.',
    pluralLabel: 'Науч.-поп.',
  },
};

export const READING_CATEGORY_ORDER: ReadingBookCategory[] = [
  'monograph',
  'memoir',
  'fiction',
  'popular_history',
];

export const READING_COLLECTION_KIND_META: Record<
  ReadingCollectionKind,
  { label: string; shortLabel: string; groupLabel: string; stepUnit: string }
> = {
  campaign_route: {
    label: 'Маршрут чтения по кампании',
    shortLabel: 'Маршрут кампании',
    groupLabel: 'Кампании',
    stepUnit: 'шагов',
  },
  era_route: {
    label: 'Хронологический маршрут по эпохе',
    shortLabel: 'Хронологический маршрут',
    groupLabel: 'По эпохам',
    stepUnit: 'этапов',
  },
  thematic: {
    label: 'Сквозная тематическая подборка',
    shortLabel: 'Тематическая подборка',
    groupLabel: 'Сквозные темы',
    stepUnit: 'блоков',
  },
};

export const READING_COLLECTION_KIND_ORDER: ReadingCollectionKind[] = [
  'campaign_route',
  'era_route',
  'thematic',
];

const KIND_PRIORITY: Record<ReadingCollectionKind, number> = {
  campaign_route: 0,
  era_route: 1,
  thematic: 2,
};

export type ReadingScopeFilter = 'all' | 'russia' | 'world';

export const READING_SCOPE_META: Record<ReadingScopeFilter, { label: string }> = {
  all: { label: 'Россия и мир' },
  russia: { label: 'Россия' },
  world: { label: 'Мир' },
};

export const READING_SCOPE_ORDER: ReadingScopeFilter[] = ['all', 'russia', 'world'];

export function doesBookMatchScope(
  book: ReadingBookEntry,
  scope: ReadingScopeFilter,
): boolean {
  if (scope === 'all') return true;
  if (scope === 'russia') return book.scope === 'russia' || book.scope === 'both';
  return book.scope === 'world' || book.scope === 'both';
}

export interface ReadingCatalogFilterCriteria {
  kind?: ReadingCollectionKind | 'all';
  collectionId?: string | 'all';
  eraId?: string | 'all';
  campaignId?: string | 'all';
  rulerId?: string | 'all';
  scope?: ReadingScopeFilter;
  category?: ReadingBookCategory | 'all';
  query?: string;
}

export interface ReadingCatalogFilterResult {
  books: ReadingBookEntry[];
  matchingCollections: ResolvedReadingCollection[];
  categoryCounts: Record<ReadingBookCategory, number>;
  totalBeforeCategory: number;
}

export interface ReadingFacetCounts {
  byEra: Record<string, number>;
  byCampaign: Record<string, number>;
  byRuler: Record<string, number>;
  byScope: Record<ReadingScopeFilter, number>;
}

export interface ReadingSpanDescriptor {
  id: string;
  startYear: number;
  endYear: number;
}

export interface ReadingDynamicFacetMetadata {
  eras?: ReadingSpanDescriptor[];
  rulers?: ReadingSpanDescriptor[];
  campaigns?: ReadingSpanDescriptor[];
}

export interface ReadingDynamicFacetSelection {
  eraId: string;
  rulerId: string;
  campaignId: string;
  collectionId: string;
}

export type ReadingFacetKey = 'era' | 'ruler' | 'campaign' | 'collection';

export interface ReadingDynamicFacetCounts {
  byEra: Record<string, number>;
  byRuler: Record<string, number>;
  byCampaign: Record<string, number>;
  byCollection: Record<string, number>;
}

export function doesHistoricalSpanOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): boolean {
  const aLo = Math.min(aStart, aEnd);
  const aHi = Math.max(aStart, aEnd);
  const bLo = Math.min(bStart, bEnd);
  const bHi = Math.max(bStart, bEnd);
  if (aLo === aHi) return aLo >= bLo && aLo <= bHi;
  if (bLo === bHi) return bLo >= aLo && bLo <= aHi;
  return aLo < bHi && aHi > bLo;
}

function normalizeReadingSearchText(value: string | undefined | null): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
    .trim();
}

const BOOK_BY_ID = new Map<string, ReadingBookEntry>(
  READING_BOOKS.map((book) => [book.id, book]),
);

function resolveCollection(collection: ReadingCollection): ResolvedReadingCollection {
  const uniqueMap = new Map<string, ReadingBookEntry>();
  const steps: ResolvedReadingStep[] = collection.steps.map((step) => {
    const books: ReadingBookEntry[] = [];
    for (const bookId of step.bookIds) {
      const book = BOOK_BY_ID.get(bookId);
      if (book) {
        books.push(book);
        if (!uniqueMap.has(book.id)) {
          uniqueMap.set(book.id, book);
        }
      }
    }
    return {
      ...step,
      books,
    };
  });

  return {
    ...collection,
    steps,
    uniqueBooks: Array.from(uniqueMap.values()),
  };
}

const RESOLVED_COLLECTIONS: ResolvedReadingCollection[] =
  READING_COLLECTIONS.map(resolveCollection);

const RESOLVED_COLLECTION_BY_ID = new Map<string, ResolvedReadingCollection>(
  RESOLVED_COLLECTIONS.map((col) => [col.id, col]),
);

const BOOK_IDS_BY_COLLECTION_ID = new Map<string, Set<string>>(
  RESOLVED_COLLECTIONS.map((col) => [col.id, new Set(col.uniqueBooks.map((b) => b.id))]),
);

const COLLECTIONS_BY_BOOK_ID = new Map<string, ResolvedReadingCollection[]>();
for (const col of RESOLVED_COLLECTIONS) {
  for (const book of col.uniqueBooks) {
    const list = COLLECTIONS_BY_BOOK_ID.get(book.id) ?? [];
    list.push(col);
    COLLECTIONS_BY_BOOK_ID.set(book.id, list);
  }
}
for (const [, list] of COLLECTIONS_BY_BOOK_ID) {
  list.sort((a, b) => KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind]);
}

const BOOKS_BY_EVENT_ID = new Map<string, ReadingBookEntry[]>();
const BOOKS_BY_ERA_ID = new Map<string, ReadingBookEntry[]>();
const BOOKS_BY_RULER_ID = new Map<string, ReadingBookEntry[]>();
const BOOKS_BY_CAMPAIGN_ID = new Map<string, ReadingBookEntry[]>();
const BOOK_IDS_BY_CAMPAIGN_ID = new Map<string, Set<string>>();

function pushUniqueToMap(
  map: Map<string, ReadingBookEntry[]>,
  key: string,
  book: ReadingBookEntry,
) {
  let list = map.get(key);
  if (!list) {
    list = [];
    map.set(key, list);
  }
  if (!list.some((existing) => existing.id === book.id)) {
    list.push(book);
  }
}

for (const book of READING_BOOKS) {
  if (book.linkedAtlasCardId) {
    pushUniqueToMap(BOOKS_BY_EVENT_ID, book.linkedAtlasCardId, book);
  }
  for (const evId of book.eventIds) {
    pushUniqueToMap(BOOKS_BY_EVENT_ID, evId, book);
  }
  for (const eraId of book.eraIds) {
    pushUniqueToMap(BOOKS_BY_ERA_ID, eraId, book);
  }
  for (const rulerId of book.rulerIds ?? []) {
    pushUniqueToMap(BOOKS_BY_RULER_ID, rulerId, book);
  }
  for (const campId of book.campaignIds ?? []) {
    pushUniqueToMap(BOOKS_BY_CAMPAIGN_ID, campId, book);
  }
}

for (const col of RESOLVED_COLLECTIONS) {
  if (col.campaignId) {
    for (const book of col.uniqueBooks) {
      pushUniqueToMap(BOOKS_BY_CAMPAIGN_ID, col.campaignId, book);
    }
  }
}

for (const [evId, list] of BOOKS_BY_EVENT_ID) {
  list.sort((a, b) => {
    const aSelf = a.linkedAtlasCardId === evId ? 0 : 1;
    const bSelf = b.linkedAtlasCardId === evId ? 0 : 1;
    if (aSelf !== bSelf) return aSelf - bSelf;
    return a.coveredStartYear - b.coveredStartYear || a.title.localeCompare(b.title, 'ru');
  });
}

for (const [, list] of BOOKS_BY_ERA_ID) {
  list.sort((a, b) => a.coveredStartYear - b.coveredStartYear || a.title.localeCompare(b.title, 'ru'));
}

for (const [, list] of BOOKS_BY_RULER_ID) {
  list.sort((a, b) => a.coveredStartYear - b.coveredStartYear || a.title.localeCompare(b.title, 'ru'));
}

for (const [campId, list] of BOOKS_BY_CAMPAIGN_ID) {
  list.sort((a, b) => a.coveredStartYear - b.coveredStartYear || a.title.localeCompare(b.title, 'ru'));
  BOOK_IDS_BY_CAMPAIGN_ID.set(campId, new Set(list.map((b) => b.id)));
}

const FACET_COUNTS: ReadingFacetCounts = (() => {
  const byEra: Record<string, number> = {};
  for (const [eraId, list] of BOOKS_BY_ERA_ID) {
    byEra[eraId] = list.length;
  }

  const byCampaign: Record<string, number> = {};
  for (const [campId, list] of BOOKS_BY_CAMPAIGN_ID) {
    byCampaign[campId] = list.length;
  }

  const byRuler: Record<string, number> = {};
  for (const [rulerId, list] of BOOKS_BY_RULER_ID) {
    byRuler[rulerId] = list.length;
  }

  const byScope: Record<ReadingScopeFilter, number> = {
    all: READING_BOOKS.length,
    russia: 0,
    world: 0,
  };
  for (const book of READING_BOOKS) {
    if (doesBookMatchScope(book, 'russia')) byScope.russia += 1;
    if (doesBookMatchScope(book, 'world')) byScope.world += 1;
  }

  return { byEra, byCampaign, byRuler, byScope };
})();

const BOOK_SEARCH_INDEX = READING_BOOKS.map((book) => {
  const parentCols = COLLECTIONS_BY_BOOK_ID.get(book.id) ?? [];
  const colsBlob = parentCols.map((c) => `${c.title} ${c.shortTitle}`).join(' ');
  const titleNorm = normalizeReadingSearchText(
    `${book.author} ${book.title} ${book.originalTitle ?? ''}`,
  );
  const fullNorm = normalizeReadingSearchText(
    [
      book.author,
      book.title,
      book.originalTitle ?? '',
      book.genreLabel,
      READING_CATEGORY_META[book.category].label,
      book.annotation,
      book.editorialNote ?? '',
      book.citation,
      book.coveredPeriod,
      book.publicationYear,
      colsBlob,
    ].join(' '),
  );
  return { book, titleNorm, fullNorm };
});

const BOOK_SEARCH_BY_ID = new Map(BOOK_SEARCH_INDEX.map((entry) => [entry.book.id, entry]));

export function getAllReadingBooks(): ReadingBookEntry[] {
  return READING_BOOKS;
}

export function getReadingBookById(bookId: string): ReadingBookEntry | null {
  return BOOK_BY_ID.get(bookId) ?? null;
}

export function getAllReadingCollections(): ResolvedReadingCollection[] {
  return RESOLVED_COLLECTIONS;
}

export function getResolvedReadingCollectionById(
  collectionId: string,
): ResolvedReadingCollection | null {
  return RESOLVED_COLLECTION_BY_ID.get(collectionId) ?? null;
}

export function getCollectionsContainingBook(bookId: string): ResolvedReadingCollection[] {
  return COLLECTIONS_BY_BOOK_ID.get(bookId) ?? [];
}

export function getPrimaryReadingRouteForEvent(
  eventId: string,
): ResolvedReadingCollection | null {
  return (
    RESOLVED_COLLECTIONS.find(
      (col) => col.kind === 'campaign_route' && col.anchorEventId === eventId,
    ) ?? null
  );
}

export function getReadingRouteForCampaign(
  campaignId: string,
): ResolvedReadingCollection | null {
  return (
    RESOLVED_COLLECTIONS.find(
      (col) => col.kind === 'campaign_route' && col.campaignId === campaignId,
    ) ?? null
  );
}

export function searchAllReadingBooks(
  rawQuery: string,
  categoryFilter: ReadingBookCategory | 'all' = 'all',
): ReadingBookEntry[] {
  const normQuery = normalizeReadingSearchText(rawQuery);
  const tokens = normQuery ? normQuery.split(' ').filter(Boolean) : [];

  const matches: Array<{ book: ReadingBookEntry; score: number }> = [];
  for (let i = 0; i < BOOK_SEARCH_INDEX.length; i += 1) {
    const entry = BOOK_SEARCH_INDEX[i];
    if (categoryFilter !== 'all' && entry.book.category !== categoryFilter) {
      continue;
    }
    if (tokens.length === 0) {
      matches.push({ book: entry.book, score: 1 });
      continue;
    }

    let ok = true;
    let titleHits = 0;
    for (let t = 0; t < tokens.length; t += 1) {
      const tok = tokens[t];
      if (!entry.fullNorm.includes(tok)) {
        ok = false;
        break;
      }
      if (entry.titleNorm.includes(tok)) {
        titleHits += 1;
      }
    }
    if (!ok) continue;

    let score = 10 + titleHits * 20;
    if (entry.titleNorm.includes(normQuery)) score += 40;
    matches.push({ book: entry.book, score });
  }

  matches.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.book.coveredStartYear - b.book.coveredStartYear;
  });

  return matches.map((m) => m.book);
}

export interface ContextualReadingRecommendations {
  primaryRoute: ResolvedReadingCollection | null;
  books: ReadingBookEntry[];
  collections: ResolvedReadingCollection[];
}

function collectCollectionsForBooks(
  books: ReadingBookEntry[],
  extraCollections: ResolvedReadingCollection[] = [],
  excludeCollectionId?: string,
): ResolvedReadingCollection[] {
  const seen = new Set<string>();
  const out: ResolvedReadingCollection[] = [];
  const pushCol = (col: ResolvedReadingCollection) => {
    if (excludeCollectionId && col.id === excludeCollectionId) return;
    if (seen.has(col.id)) return;
    seen.add(col.id);
    out.push(col);
  };

  for (const col of extraCollections) pushCol(col);
  for (const book of books) {
    for (const col of getCollectionsContainingBook(book.id)) {
      pushCol(col);
    }
  }
  out.sort((a, b) => KIND_PRIORITY[a.kind] - KIND_PRIORITY[b.kind]);
  return out;
}

export function getReadingRecommendationsForEvent(
  eventId: string,
): ContextualReadingRecommendations {
  const primaryRoute = getPrimaryReadingRouteForEvent(eventId);
  const directBooks = BOOKS_BY_EVENT_ID.get(eventId) ?? [];
  const anchoredCollections = RESOLVED_COLLECTIONS.filter(
    (col) => col.anchorEventId === eventId,
  );
  const collections = collectCollectionsForBooks(
    directBooks,
    anchoredCollections,
    primaryRoute?.id,
  );

  return {
    primaryRoute,
    books: directBooks,
    collections,
  };
}

export function getReadingRecommendationsForEra(
  eraId: string,
): ContextualReadingRecommendations {
  const books = BOOKS_BY_ERA_ID.get(eraId) ?? [];
  const eraCollections = RESOLVED_COLLECTIONS.filter((col) => col.eraIds.includes(eraId));
  const collections = collectCollectionsForBooks(books, eraCollections);

  return {
    primaryRoute: null,
    books,
    collections,
  };
}

export function getReadingRecommendationsForRuler(
  rulerId: string,
): ContextualReadingRecommendations {
  const books = BOOKS_BY_RULER_ID.get(rulerId) ?? [];
  const rulerCollections = RESOLVED_COLLECTIONS.filter((col) =>
    col.rulerIds?.includes(rulerId),
  );
  const collections = collectCollectionsForBooks(books, rulerCollections);

  return {
    primaryRoute: null,
    books,
    collections,
  };
}

export function getReadingRecommendationsForWindow(
  yearFrom: number,
  yearTo: number,
): ContextualReadingRecommendations {
  const lo = Math.min(yearFrom, yearTo);
  const hi = Math.max(yearFrom, yearTo);
  const books = READING_BOOKS.filter(
    (book) => book.coveredStartYear <= hi && book.coveredEndYear >= lo,
  ).sort(
    (a, b) => a.coveredStartYear - b.coveredStartYear || a.title.localeCompare(b.title, 'ru'),
  );
  const windowCollections = RESOLVED_COLLECTIONS.filter(
    (col) => col.coveredStartYear <= hi && col.coveredEndYear >= lo,
  );
  const collections = collectCollectionsForBooks(books, windowCollections);

  return {
    primaryRoute: null,
    books,
    collections,
  };
}

export function getReadingFacetCounts(): ReadingFacetCounts {
  return FACET_COUNTS;
}

export function filterReadingCatalog(
  criteria: ReadingCatalogFilterCriteria,
): ReadingCatalogFilterResult {
  const {
    kind = 'all',
    collectionId = 'all',
    eraId = 'all',
    campaignId = 'all',
    rulerId = 'all',
    scope = 'all',
    category = 'all',
    query = '',
  } = criteria;

  let candidatePool: ReadingBookEntry[];
  if (collectionId && collectionId !== 'all') {
    const target = RESOLVED_COLLECTION_BY_ID.get(collectionId);
    candidatePool = target ? target.uniqueBooks : [];
  } else if (kind && kind !== 'all') {
    const seen = new Set<string>();
    candidatePool = [];
    for (const col of RESOLVED_COLLECTIONS) {
      if (col.kind !== kind) continue;
      for (const book of col.uniqueBooks) {
        if (!seen.has(book.id)) {
          seen.add(book.id);
          candidatePool.push(book);
        }
      }
    }
  } else {
    candidatePool = READING_BOOKS;
  }

  const campaignBookSet =
    campaignId && campaignId !== 'all'
      ? BOOK_IDS_BY_CAMPAIGN_ID.get(campaignId) ?? new Set<string>()
      : null;

  const normQuery = normalizeReadingSearchText(query);
  const tokens = normQuery ? normQuery.split(' ').filter(Boolean) : [];

  const preCategoryMatches: Array<{ book: ReadingBookEntry; score: number }> = [];
  const categoryCounts: Record<ReadingBookCategory, number> = {
    monograph: 0,
    memoir: 0,
    fiction: 0,
    popular_history: 0,
  };

  for (let i = 0; i < candidatePool.length; i += 1) {
    const book = candidatePool[i];
    if (eraId && eraId !== 'all' && !book.eraIds.includes(eraId)) continue;
    if (campaignBookSet && !campaignBookSet.has(book.id)) continue;
    if (rulerId && rulerId !== 'all' && !(book.rulerIds ?? []).includes(rulerId)) continue;
    if (scope !== 'all' && !doesBookMatchScope(book, scope)) continue;

    let score = 1;
    if (tokens.length > 0) {
      const entry = BOOK_SEARCH_BY_ID.get(book.id);
      if (!entry) continue;
      let ok = true;
      let titleHits = 0;
      for (let t = 0; t < tokens.length; t += 1) {
        const tok = tokens[t];
        if (!entry.fullNorm.includes(tok)) {
          ok = false;
          break;
        }
        if (entry.titleNorm.includes(tok)) {
          titleHits += 1;
        }
      }
      if (!ok) continue;
      score = 10 + titleHits * 20;
      if (entry.titleNorm.includes(normQuery)) score += 40;
    }

    categoryCounts[book.category] += 1;
    preCategoryMatches.push({ book, score });
  }

  const filteredMatches =
    category === 'all'
      ? preCategoryMatches
      : preCategoryMatches.filter((m) => m.book.category === category);

  filteredMatches.sort((a, b) => {
    if (tokens.length > 0 && b.score !== a.score) return b.score - a.score;
    return (
      a.book.coveredStartYear - b.book.coveredStartYear ||
      a.book.title.localeCompare(b.book.title, 'ru')
    );
  });

  const books = filteredMatches.map((m) => m.book);

  const matchedBookIds = new Set(books.map((b) => b.id));
  const collectionHitCounts = new Map<string, number>();
  for (const bookId of matchedBookIds) {
    const cols = COLLECTIONS_BY_BOOK_ID.get(bookId) ?? [];
    for (const col of cols) {
      if (kind && kind !== 'all' && col.kind !== kind) continue;
      collectionHitCounts.set(col.id, (collectionHitCounts.get(col.id) ?? 0) + 1);
    }
  }

  const matchingCollections = Array.from(collectionHitCounts.entries())
    .map(([colId, hits]) => ({
      col: RESOLVED_COLLECTION_BY_ID.get(colId)!,
      hits,
    }))
    .filter((item) => Boolean(item.col))
    .sort(
      (a, b) =>
        b.hits - a.hits ||
        KIND_PRIORITY[a.col.kind] - KIND_PRIORITY[b.col.kind] ||
        a.col.title.localeCompare(b.col.title, 'ru'),
    )
    .map((item) => item.col);

  return {
    books,
    matchingCollections,
    categoryCounts,
    totalBeforeCategory: preCategoryMatches.length,
  };
}

export function doesBookMatchCampaign(bookId: string, campaignId: string): boolean {
  if (!campaignId || campaignId === 'all') return true;
  return BOOK_IDS_BY_CAMPAIGN_ID.get(campaignId)?.has(bookId) ?? false;
}

export function computeDynamicReadingFacets(
  selection: ReadingDynamicFacetSelection,
  metadata?: ReadingDynamicFacetMetadata,
): ReadingDynamicFacetCounts {
  const { eraId, rulerId, campaignId, collectionId } = selection;

  const eraById = new Map<string, ReadingSpanDescriptor>(
    (metadata?.eras ?? []).map((e) => [e.id, e]),
  );
  const rulerById = new Map<string, ReadingSpanDescriptor>(
    (metadata?.rulers ?? []).map((r) => [r.id, r]),
  );
  const campaignById = new Map<string, ReadingSpanDescriptor>(
    (metadata?.campaigns ?? []).map((c) => [c.id, c]),
  );
  for (const col of RESOLVED_COLLECTIONS) {
    if (col.campaignId && !campaignById.has(col.campaignId)) {
      campaignById.set(col.campaignId, {
        id: col.campaignId,
        startYear: col.coveredStartYear,
        endYear: col.coveredEndYear,
      });
    }
  }

  const selectedEra = eraId !== 'all' ? eraById.get(eraId) : undefined;
  const selectedRuler = rulerId !== 'all' ? rulerById.get(rulerId) : undefined;
  const selectedCampaign = campaignId !== 'all' ? campaignById.get(campaignId) : undefined;
  const selectedCol =
    collectionId !== 'all' ? RESOLVED_COLLECTION_BY_ID.get(collectionId) : undefined;

  const matchesBook = (
    book: ReadingBookEntry,
    f: { era: string; ruler: string; campaign: string; collection: string },
  ): boolean => {
    if (f.collection !== 'all' && !BOOK_IDS_BY_COLLECTION_ID.get(f.collection)?.has(book.id)) {
      return false;
    }
    if (f.era !== 'all' && !book.eraIds.includes(f.era)) {
      return false;
    }
    if (f.ruler !== 'all' && !(book.rulerIds ?? []).includes(f.ruler)) {
      return false;
    }
    if (f.campaign !== 'all' && !BOOK_IDS_BY_CAMPAIGN_ID.get(f.campaign)?.has(book.id)) {
      return false;
    }
    return true;
  };

  // 1. byEra (фильтруется по ruler, campaign, collection)
  const rawEraCounts: Record<string, number> = {};
  for (const book of READING_BOOKS) {
    if (!matchesBook(book, { era: 'all', ruler: rulerId, campaign: campaignId, collection: collectionId })) {
      continue;
    }
    for (const eId of book.eraIds) {
      rawEraCounts[eId] = (rawEraCounts[eId] ?? 0) + 1;
    }
  }
  const byEra: Record<string, number> = {};
  for (const [eId, count] of Object.entries(rawEraCounts)) {
    if (count <= 0) continue;
    const eraSpan = eraById.get(eId);
    if (
      selectedRuler &&
      eraSpan &&
      !doesHistoricalSpanOverlap(
        selectedRuler.startYear,
        selectedRuler.endYear,
        eraSpan.startYear,
        eraSpan.endYear,
      )
    ) {
      continue;
    }
    if (
      selectedCampaign &&
      eraSpan &&
      !doesHistoricalSpanOverlap(
        selectedCampaign.startYear,
        selectedCampaign.endYear,
        eraSpan.startYear,
        eraSpan.endYear,
      )
    ) {
      continue;
    }
    if (selectedCol && !selectedCol.eraIds.includes(eId)) {
      continue;
    }
    byEra[eId] = count;
  }

  // 2. byRuler (фильтруется по era, campaign, collection)
  const rawRulerCounts: Record<string, number> = {};
  for (const book of READING_BOOKS) {
    if (!matchesBook(book, { era: eraId, ruler: 'all', campaign: campaignId, collection: collectionId })) {
      continue;
    }
    for (const rId of book.rulerIds ?? []) {
      rawRulerCounts[rId] = (rawRulerCounts[rId] ?? 0) + 1;
    }
  }
  const byRuler: Record<string, number> = {};
  for (const [rId, count] of Object.entries(rawRulerCounts)) {
    if (count <= 0) continue;
    const rulerSpan = rulerById.get(rId);
    if (
      selectedEra &&
      rulerSpan &&
      !doesHistoricalSpanOverlap(
        rulerSpan.startYear,
        rulerSpan.endYear,
        selectedEra.startYear,
        selectedEra.endYear,
      )
    ) {
      continue;
    }
    if (
      selectedCampaign &&
      rulerSpan &&
      !doesHistoricalSpanOverlap(
        rulerSpan.startYear,
        rulerSpan.endYear,
        selectedCampaign.startYear,
        selectedCampaign.endYear,
      )
    ) {
      continue;
    }
    if (
      selectedCol &&
      rulerSpan &&
      !doesHistoricalSpanOverlap(
        rulerSpan.startYear,
        rulerSpan.endYear,
        selectedCol.coveredStartYear,
        selectedCol.coveredEndYear,
      )
    ) {
      continue;
    }
    byRuler[rId] = count;
  }

  // 3. byCampaign (фильтруется по era, ruler, collection)
  const byCampaign: Record<string, number> = {};
  const poolForCampaign: ReadingBookEntry[] = [];
  for (const book of READING_BOOKS) {
    if (matchesBook(book, { era: eraId, ruler: rulerId, campaign: 'all', collection: collectionId })) {
      poolForCampaign.push(book);
    }
  }
  for (const [cId, campBookSet] of BOOK_IDS_BY_CAMPAIGN_ID) {
    let count = 0;
    for (let i = 0; i < poolForCampaign.length; i += 1) {
      if (campBookSet.has(poolForCampaign[i].id)) count += 1;
    }
    if (count <= 0) continue;
    const campSpan = campaignById.get(cId);
    if (
      selectedEra &&
      campSpan &&
      !doesHistoricalSpanOverlap(
        campSpan.startYear,
        campSpan.endYear,
        selectedEra.startYear,
        selectedEra.endYear,
      )
    ) {
      continue;
    }
    if (
      selectedRuler &&
      campSpan &&
      !doesHistoricalSpanOverlap(
        campSpan.startYear,
        campSpan.endYear,
        selectedRuler.startYear,
        selectedRuler.endYear,
      )
    ) {
      continue;
    }
    if (
      selectedCol &&
      campSpan &&
      !doesHistoricalSpanOverlap(
        campSpan.startYear,
        campSpan.endYear,
        selectedCol.coveredStartYear,
        selectedCol.coveredEndYear,
      )
    ) {
      continue;
    }
    byCampaign[cId] = count;
  }

  // 4. byCollection (фильтруется по era, ruler, campaign)
  const rawCollectionCounts: Record<string, number> = {};
  for (const book of READING_BOOKS) {
    if (!matchesBook(book, { era: eraId, ruler: rulerId, campaign: campaignId, collection: 'all' })) {
      continue;
    }
    for (const col of COLLECTIONS_BY_BOOK_ID.get(book.id) ?? []) {
      rawCollectionCounts[col.id] = (rawCollectionCounts[col.id] ?? 0) + 1;
    }
  }
  const byCollection: Record<string, number> = {};
  for (const [colId, count] of Object.entries(rawCollectionCounts)) {
    if (count <= 0) continue;
    const col = RESOLVED_COLLECTION_BY_ID.get(colId);
    if (!col) continue;
    if (eraId !== 'all' && !col.eraIds.includes(eraId)) {
      continue;
    }
    if (
      selectedRuler &&
      !doesHistoricalSpanOverlap(
        selectedRuler.startYear,
        selectedRuler.endYear,
        col.coveredStartYear,
        col.coveredEndYear,
      )
    ) {
      continue;
    }
    if (
      selectedCampaign &&
      !doesHistoricalSpanOverlap(
        selectedCampaign.startYear,
        selectedCampaign.endYear,
        col.coveredStartYear,
        col.coveredEndYear,
      )
    ) {
      continue;
    }
    byCollection[colId] = count;
  }

  return { byEra, byRuler, byCampaign, byCollection };
}

export function reconcileReadingFilterSelection(
  proposed: ReadingDynamicFacetSelection,
  changedFacet: ReadingFacetKey,
  metadata?: ReadingDynamicFacetMetadata,
): ReadingDynamicFacetSelection {
  const result: ReadingDynamicFacetSelection = {
    eraId: changedFacet === 'era' ? proposed.eraId : 'all',
    rulerId: changedFacet === 'ruler' ? proposed.rulerId : 'all',
    campaignId: changedFacet === 'campaign' ? proposed.campaignId : 'all',
    collectionId: changedFacet === 'collection' ? proposed.collectionId : 'all',
  };

  const otherOrder: ReadingFacetKey[] = ['era', 'ruler', 'campaign', 'collection'].filter(
    (k): k is ReadingFacetKey => k !== changedFacet,
  );

  for (const key of otherOrder) {
    const candidateValue =
      key === 'era'
        ? proposed.eraId
        : key === 'ruler'
          ? proposed.rulerId
          : key === 'campaign'
            ? proposed.campaignId
            : proposed.collectionId;
    if (candidateValue === 'all') continue;

    const facets = computeDynamicReadingFacets(result, metadata);
    const count =
      key === 'era'
        ? facets.byEra[candidateValue] ?? 0
        : key === 'ruler'
          ? facets.byRuler[candidateValue] ?? 0
          : key === 'campaign'
            ? facets.byCampaign[candidateValue] ?? 0
            : facets.byCollection[candidateValue] ?? 0;

    if (count > 0) {
      if (key === 'era') result.eraId = candidateValue;
      else if (key === 'ruler') result.rulerId = candidateValue;
      else if (key === 'campaign') result.campaignId = candidateValue;
      else result.collectionId = candidateValue;
    }
  }

  return result;
}


