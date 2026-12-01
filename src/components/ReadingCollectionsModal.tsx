import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Library,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import {
  READING_CATEGORY_META,
  READING_CATEGORY_ORDER,
  READING_COLLECTION_KIND_META,
  type ReadingDynamicFacetMetadata,
  type ReadingFacetKey,
  computeDynamicReadingFacets,
  doesBookMatchCampaign,
  filterReadingCatalog,
  getAllReadingBooks,
  getAllReadingCollections,
  getCollectionsContainingBook,
  getResolvedReadingCollectionById,
  reconcileReadingFilterSelection,
} from '../engine/reading/readingCollections';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import type {
  CampaignPackMeta,
  EnrichedEvent,
  ModalHistoryItem,
  ReadingBookCategory,
  ReadingBookEntry,
  ResolvedMacroEra,
  RulerPeriod,
} from '../types/timeline';
import { copyTextToClipboard } from '../utils/citation';
import {
  downloadMarkdownFile,
  formatReadingCollectionToMarkdown,
  formatReadingSliceToMarkdown,
} from '../utils/markdownExport';
import {
  formatCompactEraOptionLabel,
  formatCompactRulerOptionLabel,
} from './ComparePeriodsModal';
import { DossierModalHeader } from './DossierModalHeader';

interface ReadingCollectionsModalProps {
  initialCollectionId: string;
  focusBookId?: string;
  allEventsById: Map<string, EnrichedEvent>;
  eras?: ResolvedMacroEra[];
  rulers?: RulerPeriod[];
  campaignPacks?: CampaignPackMeta[];
  onSelectCard: (ev: EnrichedEvent) => void;
  onOpenCampaign?: (campaignId: string) => void;
  onClose: () => void;
  lastHistoryItem?: ModalHistoryItem | null;
  onNavigateBack?: () => void;
}

interface CampaignOptionItem {
  id: string;
  label: string;
  count: number;
}

export const ReadingCollectionsModal = memo(function ReadingCollectionsModal({
  initialCollectionId,
  focusBookId,
  allEventsById,
  eras = [],
  rulers = [],
  campaignPacks = [],
  onSelectCard,
  onOpenCampaign,
  onClose,
  lastHistoryItem,
  onNavigateBack,
}: ReadingCollectionsModalProps) {
  const modalRef = useModalFocusTrap<HTMLDivElement>(onClose);
  const collections = useMemo(() => getAllReadingCollections(), []);
  const allBooksCount = useMemo(() => getAllReadingBooks().length, []);

  const [selectedCollectionId, setSelectedCollectionId] = useState<string>(() => {
    if (!initialCollectionId || initialCollectionId === 'all') return 'all';
    const existing = getResolvedReadingCollectionById(initialCollectionId);
    return existing ? existing.id : 'all';
  });
  const [eraFilter, setEraFilter] = useState<string>('all');
  const [campaignFilter, setCampaignFilter] = useState<string>('all');
  const [rulerFilter, setRulerFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<ReadingBookCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedBookId, setHighlightedBookId] = useState<string | undefined>(focusBookId);
  const [copiedBookId, setCopiedBookId] = useState<string | null>(null);
  const [expandedCitationIds, setExpandedCitationIds] = useState<Record<string, boolean>>({});
  const bookElementRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!initialCollectionId || initialCollectionId === 'all') {
      setSelectedCollectionId('all');
    } else {
      const existing = getResolvedReadingCollectionById(initialCollectionId);
      setSelectedCollectionId(existing ? existing.id : 'all');
    }
    setEraFilter('all');
    setCampaignFilter('all');
    setRulerFilter('all');
    setCategoryFilter('all');
    setSearchQuery('');
    setHighlightedBookId(focusBookId);
  }, [initialCollectionId, focusBookId]);

  const facetMetadata = useMemo<ReadingDynamicFacetMetadata>(
    () => ({
      eras: eras.map((e) => ({ id: e.id, startYear: e.startYear, endYear: e.endYear })),
      rulers: rulers.map((r) => ({ id: r.id, startYear: r.startYear, endYear: r.endYear })),
      campaigns: campaignPacks.map((c) => ({
        id: c.id,
        startYear: c.yearFrom,
        endYear: c.yearTo,
      })),
    }),
    [eras, rulers, campaignPacks],
  );

  const dynamicFacets = useMemo(
    () =>
      computeDynamicReadingFacets(
        {
          eraId: eraFilter,
          rulerId: rulerFilter,
          campaignId: campaignFilter,
          collectionId: selectedCollectionId,
        },
        facetMetadata,
      ),
    [eraFilter, rulerFilter, campaignFilter, selectedCollectionId, facetMetadata],
  );

  const eraOptions = useMemo(
    () =>
      eras
        .filter((era) => (dynamicFacets.byEra[era.id] ?? 0) > 0)
        .map((era) => ({
          id: era.id,
          label: formatCompactEraOptionLabel(era),
          count: dynamicFacets.byEra[era.id] ?? 0,
        })),
    [eras, dynamicFacets],
  );

  const rulerOptions = useMemo(
    () =>
      rulers
        .filter((ruler) => (dynamicFacets.byRuler[ruler.id] ?? 0) > 0)
        .map((ruler) => ({
          id: ruler.id,
          label: formatCompactRulerOptionLabel(ruler),
          count: dynamicFacets.byRuler[ruler.id] ?? 0,
        })),
    [rulers, dynamicFacets],
  );

  const campaignOptions = useMemo<CampaignOptionItem[]>(() => {
    const seen = new Set<string>();
    const out: CampaignOptionItem[] = [];

    for (const pack of campaignPacks) {
      const count = dynamicFacets.byCampaign[pack.id] ?? 0;
      if (count <= 0 || seen.has(pack.id)) continue;
      seen.add(pack.id);
      const baseTitle = (pack.shortTitle || pack.title).trim();
      const period =
        Number.isFinite(pack.yearFrom) && Number.isFinite(pack.yearTo)
          ? pack.yearFrom === pack.yearTo
            ? `${pack.yearFrom}`
            : `${pack.yearFrom}–${pack.yearTo}`
          : '';
      const label = period ? `${baseTitle} (${period})` : baseTitle;
      out.push({ id: pack.id, label, count });
    }

    for (const [campId, count] of Object.entries(dynamicFacets.byCampaign)) {
      if (count <= 0 || seen.has(campId)) continue;
      seen.add(campId);
      const col = collections.find((c) => c.campaignId === campId);
      const label = col ? `${col.shortTitle} (${col.period})` : campId;
      out.push({ id: campId, label, count });
    }

    return out;
  }, [campaignPacks, dynamicFacets, collections]);

  const collectionOptions = useMemo(
    () =>
      collections
        .filter((col) => (dynamicFacets.byCollection[col.id] ?? 0) > 0)
        .map((col) => ({
          col,
          count: dynamicFacets.byCollection[col.id] ?? col.uniqueBooks.length,
        })),
    [collections, dynamicFacets],
  );

  const activeCollection = useMemo(() => {
    if (selectedCollectionId === 'all') return null;
    return getResolvedReadingCollectionById(selectedCollectionId);
  }, [selectedCollectionId]);

  const isCollectionView = activeCollection !== null;

  useEffect(() => {
    if (!highlightedBookId || !isCollectionView) return;
    const node = bookElementRefs.current[highlightedBookId];
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [highlightedBookId, selectedCollectionId, isCollectionView]);

  const sliceResult = useMemo(() => {
    if (isCollectionView) return null;
    return filterReadingCatalog({
      collectionId: selectedCollectionId,
      eraId: eraFilter,
      campaignId: campaignFilter,
      rulerId: rulerFilter,
      category: categoryFilter,
      query: searchQuery,
    });
  }, [
    isCollectionView,
    selectedCollectionId,
    eraFilter,
    campaignFilter,
    rulerFilter,
    categoryFilter,
    searchQuery,
  ]);

  const collectionCategorySummary = useMemo(() => {
    const counts: Record<ReadingBookCategory, number> = {
      monograph: 0,
      memoir: 0,
      fiction: 0,
      popular_history: 0,
    };
    if (!activeCollection || !isCollectionView) {
      return { counts, total: 0 };
    }

    const q = searchQuery.trim().toLowerCase().replace(/ё/g, 'е');
    const seen = new Set<string>();
    let total = 0;

    for (const step of activeCollection.steps) {
      const stepMatchesText =
        !q ||
        `${step.title} ${step.periodLabel} ${step.subtitle} ${step.note ?? ''}`
          .toLowerCase()
          .replace(/ё/g, 'е')
          .includes(q);

      for (const book of step.books) {
        if (seen.has(book.id)) continue;
        if (eraFilter !== 'all' && !book.eraIds.includes(eraFilter)) continue;
        if (rulerFilter !== 'all' && !(book.rulerIds ?? []).includes(rulerFilter)) continue;
        if (campaignFilter !== 'all' && !doesBookMatchCampaign(book.id, campaignFilter)) continue;
        if (q && !stepMatchesText) {
          const haystack = [
            book.author,
            book.title,
            book.originalTitle ?? '',
            book.genreLabel,
            book.annotation,
            book.editorialNote ?? '',
            book.citation,
            book.coveredPeriod,
          ]
            .join(' ')
            .toLowerCase()
            .replace(/ё/g, 'е');
          if (!haystack.includes(q)) continue;
        }
        seen.add(book.id);
        counts[book.category] += 1;
        total += 1;
      }
    }

    return { counts, total };
  }, [activeCollection, isCollectionView, eraFilter, rulerFilter, campaignFilter, searchQuery]);

  const filteredSteps = useMemo(() => {
    if (!activeCollection || !isCollectionView) return [];
    const q = searchQuery.trim().toLowerCase().replace(/ё/g, 'е');
    return activeCollection.steps
      .map((step) => {
        const stepMatchesText =
          !q ||
          `${step.title} ${step.periodLabel} ${step.subtitle} ${step.note ?? ''}`
            .toLowerCase()
            .replace(/ё/g, 'е')
            .includes(q);

        const matchingBooks = step.books.filter((book) => {
          if (eraFilter !== 'all' && !book.eraIds.includes(eraFilter)) return false;
          if (rulerFilter !== 'all' && !(book.rulerIds ?? []).includes(rulerFilter)) return false;
          if (campaignFilter !== 'all' && !doesBookMatchCampaign(book.id, campaignFilter)) {
            return false;
          }
          if (categoryFilter !== 'all' && book.category !== categoryFilter) {
            return false;
          }
          if (!q || stepMatchesText) return true;
          const haystack = [
            book.author,
            book.title,
            book.originalTitle ?? '',
            book.genreLabel,
            book.annotation,
            book.editorialNote ?? '',
            book.citation,
            book.coveredPeriod,
          ]
            .join(' ')
            .toLowerCase()
            .replace(/ё/g, 'е');
          return haystack.includes(q);
        });

        return {
          ...step,
          books: matchingBooks,
        };
      })
      .filter((step) => step.books.length > 0);
  }, [
    activeCollection,
    isCollectionView,
    eraFilter,
    rulerFilter,
    campaignFilter,
    searchQuery,
    categoryFilter,
  ]);

  const categoryCounts = isCollectionView
    ? collectionCategorySummary.counts
    : sliceResult?.categoryCounts ?? {
        monograph: 0,
        memoir: 0,
        fiction: 0,
        popular_history: 0,
      };
  const totalBeforeCategory = isCollectionView
    ? collectionCategorySummary.total
    : sliceResult?.totalBeforeCategory ?? 0;

  const activeFilterDescriptors = useMemo(() => {
    const items: Array<{ label: string; value: string }> = [];
    if (eraFilter !== 'all') {
      const found = eraOptions.find((e) => e.id === eraFilter);
      items.push({ label: 'Эпоха', value: found?.label ?? eraFilter });
    }
    if (rulerFilter !== 'all') {
      const found = rulerOptions.find((r) => r.id === rulerFilter);
      items.push({ label: 'Правитель', value: found?.label ?? rulerFilter });
    }
    if (campaignFilter !== 'all') {
      const found = campaignOptions.find((c) => c.id === campaignFilter);
      items.push({ label: 'Кампания', value: found?.label ?? campaignFilter });
    }
    if (activeCollection && isCollectionView) {
      items.push({ label: 'Подборка', value: activeCollection.shortTitle });
    }
    if (categoryFilter !== 'all') {
      items.push({
        label: 'Тип издания',
        value: READING_CATEGORY_META[categoryFilter].pluralLabel,
      });
    }
    if (searchQuery.trim()) {
      items.push({ label: 'Поиск', value: `«${searchQuery.trim()}»` });
    }
    return items;
  }, [
    eraFilter,
    eraOptions,
    rulerFilter,
    rulerOptions,
    campaignFilter,
    campaignOptions,
    activeCollection,
    isCollectionView,
    categoryFilter,
    searchQuery,
  ]);

  const hasResettableFilters =
    eraFilter !== 'all' ||
    rulerFilter !== 'all' ||
    campaignFilter !== 'all' ||
    selectedCollectionId !== 'all' ||
    categoryFilter !== 'all' ||
    searchQuery.trim().length > 0;

  const anchorEvent =
    isCollectionView && activeCollection?.anchorEventId
      ? allEventsById.get(activeCollection.anchorEventId)
      : undefined;

  const sliceTitle = useMemo(() => {
    const parts: string[] = [];
    if (eraFilter !== 'all') {
      const found = eraOptions.find((e) => e.id === eraFilter);
      if (found) parts.push(found.label);
    }
    if (rulerFilter !== 'all') {
      const found = rulerOptions.find((r) => r.id === rulerFilter);
      if (found) parts.push(found.label);
    }
    if (campaignFilter !== 'all') {
      const found = campaignOptions.find((c) => c.id === campaignFilter);
      if (found) parts.push(found.label);
    }
    return parts.length > 0 ? parts.join(' · ') : 'Единый книжный каталог атласа';
  }, [eraFilter, eraOptions, rulerFilter, rulerOptions, campaignFilter, campaignOptions]);

  const applyFacetChange = (
    changedFacet: ReadingFacetKey,
    nextValue: string,
    targetBookId?: string,
  ) => {
    const proposed = {
      eraId: changedFacet === 'era' ? nextValue : eraFilter,
      rulerId: changedFacet === 'ruler' ? nextValue : rulerFilter,
      campaignId: changedFacet === 'campaign' ? nextValue : campaignFilter,
      collectionId: changedFacet === 'collection' ? nextValue : selectedCollectionId,
    };
    const reconciled = reconcileReadingFilterSelection(proposed, changedFacet, facetMetadata);
    setEraFilter(reconciled.eraId);
    setRulerFilter(reconciled.rulerId);
    setCampaignFilter(reconciled.campaignId);
    setSelectedCollectionId(reconciled.collectionId);
    setHighlightedBookId(targetBookId);

    if (targetBookId) {
      setSearchQuery('');
      setCategoryFilter('all');
    } else if (categoryFilter !== 'all') {
      const nextCheck = filterReadingCatalog({
        eraId: reconciled.eraId,
        rulerId: reconciled.rulerId,
        campaignId: reconciled.campaignId,
        collectionId: reconciled.collectionId,
        query: searchQuery,
      });
      if (nextCheck.categoryCounts[categoryFilter] === 0) {
        setCategoryFilter('all');
      }
    }
  };

  const handleEraChange = (nextEra: string) => applyFacetChange('era', nextEra);
  const handleRulerChange = (nextRuler: string) => applyFacetChange('ruler', nextRuler);
  const handleCampaignChange = (nextCampaign: string) =>
    applyFacetChange('campaign', nextCampaign);
  const handleCollectionChange = (nextCollectionId: string, targetBookId?: string) =>
    applyFacetChange('collection', nextCollectionId, targetBookId);

  const handleResetFilters = () => {
    setEraFilter('all');
    setRulerFilter('all');
    setCampaignFilter('all');
    setSelectedCollectionId('all');
    setCategoryFilter('all');
    setSearchQuery('');
    setHighlightedBookId(undefined);
  };

  const hasSubFiltersInCollection =
    eraFilter !== 'all' || rulerFilter !== 'all' || campaignFilter !== 'all';

  const handleExportMarkdown = () => {
    if (isCollectionView && activeCollection && !hasSubFiltersInCollection) {
      const payload = formatReadingCollectionToMarkdown(activeCollection);
      downloadMarkdownFile(payload.filename, payload.content);
      return;
    }
    const booksForExport = isCollectionView
      ? Array.from(
          new Map(
            filteredSteps.flatMap((step) => step.books).map((book) => [book.id, book]),
          ).values(),
        )
      : sliceResult?.books ?? [];
    const payload = formatReadingSliceToMarkdown({
      title:
        isCollectionView && activeCollection ? activeCollection.title : sliceTitle,
      activeFilters: activeFilterDescriptors,
      books: booksForExport,
      matchingCollections: isCollectionView
        ? activeCollection
          ? [activeCollection]
          : []
        : sliceResult?.matchingCollections ?? [],
    });
    downloadMarkdownFile(payload.filename, payload.content);
  };

  const handleCopyCitation = async (book: ReadingBookEntry) => {
    const ok = await copyTextToClipboard(book.citation);
    if (!ok) return;
    setCopiedBookId(book.id);
    window.setTimeout(() => {
      setCopiedBookId((prev) => (prev === book.id ? null : prev));
    }, 1800);
  };

  const toggleCitationVisibility = (bookId: string) => {
    setExpandedCitationIds((prev) => ({ ...prev, [bookId]: !prev[bookId] }));
  };

  const renderBookRow = (
    book: ReadingBookEntry,
    options: { isSliceList?: boolean; excludeCollectionId?: string },
  ) => {
    const isFocused = !options.isSliceList && highlightedBookId === book.id;
    const isCopied = copiedBookId === book.id;
    const isCitationOpen = Boolean(expandedCitationIds[book.id]);
    const parentCollections = getCollectionsContainingBook(book.id).filter(
      (col) => !options.excludeCollectionId || col.id !== options.excludeCollectionId,
    );
    const linkedAtlasCard = book.linkedAtlasCardId
      ? allEventsById.get(book.linkedAtlasCardId)
      : undefined;
    const relatedEvents = book.eventIds
      .map((id) => allEventsById.get(id))
      .filter(
        (ev): ev is EnrichedEvent =>
          Boolean(ev && ev.id !== book.linkedAtlasCardId),
      )
      .slice(0, 4);

    return (
      <div
        key={options.isSliceList ? `slice-${book.id}` : book.id}
        ref={
          options.isSliceList
            ? undefined
            : (el) => {
                bookElementRefs.current[book.id] = el;
              }
        }
        className={`py-3 first:pt-1 last:pb-0 space-y-1.5 rounded-lg transition-colors ${
          isFocused ? 'bg-amber-500/10 px-3 -mx-3' : ''
        }`}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <div className="text-sm leading-snug">
            <span className="font-semibold text-amber-200">{book.author}</span>
            <span className="text-slate-500"> — </span>
            <span className="font-semibold text-white">«{book.title}»</span>
            {book.originalTitle && (
              <span className="text-xs text-slate-500 ml-1.5">
                ({book.originalTitle})
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => toggleCitationVisibility(book.id)}
              aria-expanded={isCitationOpen}
              className="text-[11px] font-mono text-slate-400 hover:text-amber-300 transition-colors cursor-pointer"
            >
              {isCitationOpen ? 'Скрыть ГОСТ' : 'Библиография'}
            </button>
            <button
              type="button"
              onClick={() => handleCopyCitation(book)}
              title="Скопировать библиографическую запись (ГОСТ)"
              className="text-[11px] font-mono text-slate-400 hover:text-amber-300 inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              {isCopied ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" />
                  <span className="text-emerald-300">Скопировано</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>Копировать</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="text-[11px] font-mono text-slate-400 tabular-nums">
          {READING_CATEGORY_META[book.category].label} · {book.genreLabel} · изд.{' '}
          {book.publicationYear} · охватывает {book.coveredPeriod}
        </div>

        <p className="text-xs sm:text-[13px] text-slate-200 leading-relaxed">
          {book.annotation}
        </p>

        {book.editorialNote && (
          <p className="text-xs text-slate-400 italic leading-relaxed">
            Историографическое примечание: {book.editorialNote}
          </p>
        )}

        {isCitationOpen && (
          <p className="text-[11px] font-mono text-slate-300 bg-slate-900/80 border border-slate-800 rounded-lg px-3 py-2 leading-relaxed">
            {book.citation}
          </p>
        )}

        {(linkedAtlasCard || relatedEvents.length > 0 || parentCollections.length > 0) && (
          <div className="pt-1 space-y-1">
            {(linkedAtlasCard || relatedEvents.length > 0) && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono">
                <span className="text-slate-500">События атласа:</span>
                {linkedAtlasCard && (
                  <button
                    type="button"
                    onClick={() => onSelectCard(linkedAtlasCard)}
                    className="text-amber-300 hover:text-amber-200 inline-flex items-center gap-0.5 transition-colors cursor-pointer"
                  >
                    <span>Карточка произведения</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
                {relatedEvents.map((ev) => (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => onSelectCard(ev)}
                    className="text-slate-300 hover:text-amber-200 inline-flex items-center gap-0.5 transition-colors cursor-pointer"
                  >
                    <span>
                      {ev.title} ({ev.startYear})
                    </span>
                    <ArrowUpRight className="w-3 h-3 text-slate-500" />
                  </button>
                ))}
              </div>
            )}

            {parentCollections.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono">
                <span className="text-slate-500">
                  {options.isSliceList ? 'Входит в подборки:' : 'Также в подборках:'}
                </span>
                {parentCollections.map((col) => (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => handleCollectionChange(col.id, book.id)}
                    className="text-slate-300 hover:text-amber-200 underline decoration-slate-700 hover:decoration-amber-400 underline-offset-2 transition-colors cursor-pointer"
                  >
                    {col.shortTitle}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const selectBaseClass =
    'w-full h-8 pl-2.5 pr-7 rounded-lg text-xs border appearance-none transition-colors cursor-pointer focus:outline-none truncate';
  const selectDefaultClass =
    'bg-slate-900/90 border-slate-800 text-slate-200 hover:border-slate-700 focus:border-amber-500/60';
  const selectActiveClass =
    'bg-amber-500/10 border-amber-500/50 text-amber-200 font-medium focus:border-amber-400';

  const modalAriaTitle =
    isCollectionView && activeCollection ? activeCollection.title : sliceTitle;

  const activeKindMeta =
    isCollectionView && activeCollection
      ? READING_COLLECTION_KIND_META[activeCollection.kind]
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-2 sm:p-4"
      role="presentation"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Книжные подборки и маршруты чтения: ${modalAriaTitle}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[92vh] bg-[#0b1325] border border-slate-700/90 rounded-2xl shadow-2xl overflow-hidden flex flex-col animate-modal"
      >
        <DossierModalHeader
          context={
            <div className="flex items-center gap-2 min-w-0">
              <Library className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-xs font-mono text-slate-300 truncate tabular-nums">
                Книжные подборки ({collections.length}) · {allBooksCount} книг
              </span>
            </div>
          }
          lastHistoryItem={lastHistoryItem}
          onNavigateBack={onNavigateBack}
          onExportMarkdown={handleExportMarkdown}
          exportMarkdownTitle="Скачать подборку или срез в Markdown (.md)"
          exportMarkdownAriaLabel="Скачать книжную подборку в формате Markdown"
          onClose={onClose}
          closeAriaLabel="Закрыть каталог книжных подборок"
        />

        {/* Панель выпадающих фильтров: Эпоха — Правитель — Кампания — Подборка */}
        <div
          role="region"
          aria-label="Фильтры книжных подборок и каталога"
          className="border-b border-slate-800/80 bg-[#050811]/95 px-4 sm:px-5 py-3 shrink-0 space-y-2"
        >
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {/* 1. Эпоха */}
            <div className="min-w-0">
              <label
                htmlFor="reading-filter-era"
                className="block text-[10px] font-mono uppercase tracking-wider text-slate-400 leading-none mb-1"
              >
                Эпоха
              </label>
              <div className="relative">
                <select
                  id="reading-filter-era"
                  value={eraFilter}
                  disabled={eraOptions.length === 0 && eraFilter === 'all'}
                  onChange={(e) => handleEraChange(e.target.value)}
                  className={`${selectBaseClass} ${
                    eraFilter !== 'all'
                      ? selectActiveClass
                      : eraOptions.length === 0
                        ? 'bg-slate-900/50 border-slate-800/70 text-slate-500 cursor-not-allowed'
                        : selectDefaultClass
                  }`}
                >
                  <option value="all" className="bg-slate-950 text-slate-200">
                    {eraOptions.length === 0
                      ? 'Нет эпох в выборке'
                      : `Все эпохи (${eraOptions.length})`}
                  </option>
                  {eraOptions.map((era) => (
                    <option
                      key={era.id}
                      value={era.id}
                      className="bg-slate-950 text-slate-200"
                    >
                      {era.label} · {era.count}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            {/* 2. Правитель */}
            <div className="min-w-0">
              <label
                htmlFor="reading-filter-ruler"
                className="block text-[10px] font-mono uppercase tracking-wider text-slate-400 leading-none mb-1"
              >
                Правитель
              </label>
              <div className="relative">
                <select
                  id="reading-filter-ruler"
                  value={rulerFilter}
                  disabled={rulerOptions.length === 0 && rulerFilter === 'all'}
                  onChange={(e) => handleRulerChange(e.target.value)}
                  className={`${selectBaseClass} ${
                    rulerFilter !== 'all'
                      ? selectActiveClass
                      : rulerOptions.length === 0
                        ? 'bg-slate-900/50 border-slate-800/70 text-slate-500 cursor-not-allowed'
                        : selectDefaultClass
                  }`}
                >
                  <option value="all" className="bg-slate-950 text-slate-200">
                    {rulerOptions.length === 0
                      ? 'Нет правителей в выборке'
                      : `Все правители (${rulerOptions.length})`}
                  </option>
                  {rulerOptions.map((ruler) => (
                    <option
                      key={ruler.id}
                      value={ruler.id}
                      className="bg-slate-950 text-slate-200"
                    >
                      {ruler.label} · {ruler.count}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            {/* 3. Кампания */}
            <div className="min-w-0">
              <label
                htmlFor="reading-filter-campaign"
                className="block text-[10px] font-mono uppercase tracking-wider text-slate-400 leading-none mb-1"
              >
                Кампания
              </label>
              <div className="relative">
                <select
                  id="reading-filter-campaign"
                  value={campaignFilter}
                  disabled={campaignOptions.length === 0 && campaignFilter === 'all'}
                  onChange={(e) => handleCampaignChange(e.target.value)}
                  className={`${selectBaseClass} ${
                    campaignFilter !== 'all'
                      ? selectActiveClass
                      : campaignOptions.length === 0
                        ? 'bg-slate-900/50 border-slate-800/70 text-slate-500 cursor-not-allowed'
                        : selectDefaultClass
                  }`}
                >
                  <option value="all" className="bg-slate-950 text-slate-200">
                    {campaignOptions.length === 0
                      ? 'Нет кампаний в выборке'
                      : `Все кампании (${campaignOptions.length})`}
                  </option>
                  {campaignOptions.map((camp) => (
                    <option
                      key={camp.id}
                      value={camp.id}
                      className="bg-slate-950 text-slate-200"
                    >
                      {camp.label} · {camp.count}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            {/* 4. Подборка */}
            <div className="min-w-0">
              <label
                htmlFor="reading-filter-collection"
                className="block text-[10px] font-mono uppercase tracking-wider text-slate-400 leading-none mb-1"
              >
                Подборка
              </label>
              <div className="relative">
                <select
                  id="reading-filter-collection"
                  value={selectedCollectionId}
                  disabled={collectionOptions.length === 0 && selectedCollectionId === 'all'}
                  onChange={(e) => handleCollectionChange(e.target.value)}
                  className={`${selectBaseClass} ${
                    selectedCollectionId !== 'all'
                      ? selectActiveClass
                      : collectionOptions.length === 0
                        ? 'bg-slate-900/50 border-slate-800/70 text-slate-500 cursor-not-allowed'
                        : selectDefaultClass
                  }`}
                >
                  <option value="all" className="bg-slate-950 text-slate-200">
                    {collectionOptions.length === 0
                      ? 'Нет подборок в выборке'
                      : `Все подборки (${collectionOptions.length})`}
                  </option>
                  {collectionOptions.map(({ col, count }) => (
                    <option
                      key={col.id}
                      value={col.id}
                      className="bg-slate-950 text-slate-200"
                    >
                      {col.shortTitle} ({count})
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
              </div>
            </div>
          </div>

          {hasResettableFilters && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] font-mono">
              <span className="text-slate-400 truncate tabular-nums">
                {activeFilterDescriptors
                  .map((item) => `${item.label}: ${item.value}`)
                  .join(' · ')}
              </span>
              <button
                type="button"
                onClick={handleResetFilters}
                className="text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Сбросить фильтры</span>
              </button>
            </div>
          )}
        </div>

        {/* Прокручиваемое содержимое */}
        <div className="overflow-y-auto flex-1 px-4 sm:px-6 py-5 space-y-5">
          {/* Заголовок и описание активной подборки или комбинированного среза */}
          {isCollectionView && activeCollection && activeKindMeta ? (
            <div className="space-y-2 pb-4 border-b border-slate-800/80">
              <div className="text-[11px] font-mono text-amber-400/90 tabular-nums">
                {activeKindMeta.label} · {activeCollection.period} ·{' '}
                {activeCollection.steps.length} {activeKindMeta.stepUnit} ·{' '}
                {activeCollection.uniqueBooks.length} книг
              </div>
              <h2 className="font-serif text-2xl sm:text-3xl font-bold text-white leading-tight">
                {activeCollection.title}
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed pt-1">
                {activeCollection.description}
              </p>

              {(anchorEvent || (activeCollection.campaignId && onOpenCampaign)) && (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-1.5 text-xs font-mono">
                  {anchorEvent && (
                    <button
                      type="button"
                      onClick={() => onSelectCard(anchorEvent)}
                      className="text-slate-300 hover:text-amber-200 underline decoration-slate-700 hover:decoration-amber-400 underline-offset-4 inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <span>Ключевое событие: {anchorEvent.title}</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-amber-400/80" />
                    </button>
                  )}
                  {activeCollection.campaignId && onOpenCampaign && (
                    <button
                      type="button"
                      onClick={() => {
                        onOpenCampaign(activeCollection.campaignId!);
                        onClose();
                      }}
                      className="text-amber-300/90 hover:text-amber-200 underline decoration-amber-500/40 hover:decoration-amber-400 underline-offset-4 inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <span>Открыть Режим кампании</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2 pb-4 border-b border-slate-800/80">
              <div className="text-[11px] font-mono text-amber-400/90 tabular-nums">
                Срез книжного каталога · найдено {sliceResult?.books.length ?? 0} из{' '}
                {allBooksCount} книг
              </div>
              <h2 className="font-serif text-2xl sm:text-3xl font-bold text-white leading-tight">
                {sliceTitle}
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                Комбинируйте фильтры по эпохам, правителям и кампаниям или выберите готовый
                маршрут в списке «Подборка».
              </p>

              {campaignFilter !== 'all' && onOpenCampaign && (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 pt-1 text-xs font-mono">
                  <button
                    type="button"
                    onClick={() => {
                      onOpenCampaign(campaignFilter);
                      onClose();
                    }}
                    className="text-amber-300/90 hover:text-amber-200 underline decoration-amber-500/40 hover:decoration-amber-400 underline-offset-4 inline-flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <span>Открыть Режим кампании</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Поиск и строка разбиения по жанру/типу литературы */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-slate-950/75 border border-slate-800 focus-within:border-amber-500/50 transition-colors">
              <Search className="w-4 h-4 text-slate-500 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isCollectionView && activeCollection
                    ? `Поиск в подборке «${activeCollection.shortTitle}»: автор, произведение, аннотация…`
                    : `Поиск в выбранном срезе (${totalBeforeCategory} книг): автор, произведение, эпоха…`
                }
                aria-label={
                  isCollectionView
                    ? 'Поиск по книгам в текущей подборке'
                    : 'Поиск по книгам в выбранном срезе каталога'
                }
                className="flex-1 min-w-0 bg-transparent text-xs sm:text-sm text-white placeholder-slate-500 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Очистить поиск"
                  className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Фильтр книг по жанру и типу издания"
            >
              <button
                type="button"
                aria-pressed={categoryFilter === 'all'}
                onClick={() => setCategoryFilter('all')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border transition-colors cursor-pointer tabular-nums ${
                  categoryFilter === 'all'
                    ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                    : 'bg-slate-900/80 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
                }`}
              >
                Все ({totalBeforeCategory})
              </button>
              {READING_CATEGORY_ORDER.map((cat) => {
                const count = categoryCounts[cat];
                const isActive = categoryFilter === cat;
                if (count === 0 && !isActive) return null;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border transition-colors cursor-pointer tabular-nums ${
                      isActive
                        ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                        : 'bg-slate-900/80 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
                    }`}
                  >
                    {READING_CATEGORY_META[cat].pluralLabel} ({count})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Результаты: шаги выбранной подборки ИЛИ комбинированный срез каталога */}
          {!isCollectionView ? (
            !sliceResult || sliceResult.books.length === 0 ? (
              <div className="py-10 text-center border border-slate-800/80 rounded-xl bg-slate-950/40 space-y-2">
                <p className="text-sm text-slate-300">
                  По выбранному сочетанию фильтров книги не найдены.
                </p>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="text-xs font-mono text-amber-300 hover:text-amber-200 cursor-pointer"
                >
                  Сбросить фильтры
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {sliceResult.matchingCollections.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono">
                    <span className="text-slate-500">Подходящие подборки:</span>
                    {sliceResult.matchingCollections.slice(0, 8).map((col) => (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => handleCollectionChange(col.id)}
                        className="text-slate-300 hover:text-amber-200 underline decoration-slate-700 hover:decoration-amber-400 underline-offset-2 transition-colors cursor-pointer"
                      >
                        {col.shortTitle}
                      </button>
                    ))}
                  </div>
                )}

                <div className="rounded-xl border border-slate-800 bg-slate-950/45 overflow-hidden">
                  <div className="px-4 sm:px-5 py-2.5 border-b border-slate-800/80 text-[11px] font-mono text-slate-400 tabular-nums">
                    Показано книг: {sliceResult.books.length} из {allBooksCount}
                  </div>
                  <div className="px-4 sm:px-5 py-2 divide-y divide-slate-800/70">
                    {sliceResult.books.map((book) =>
                      renderBookRow(book, { isSliceList: true }),
                    )}
                  </div>
                </div>
              </div>
            )
          ) : filteredSteps.length === 0 ? (
            <div className="py-10 text-center border border-slate-800/80 rounded-xl bg-slate-950/40 space-y-2">
              <p className="text-sm text-slate-300">
                По заданным условиям в этой подборке книги не найдены.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-4">
                {searchQuery.trim() && (
                  <button
                    type="button"
                    onClick={() => setSelectedCollectionId('all')}
                    className="text-xs font-mono text-amber-300 hover:text-amber-200 cursor-pointer"
                  >
                    Искать по всему каталогу ({allBooksCount} книг) →
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="text-xs font-mono text-slate-400 hover:text-white cursor-pointer"
                >
                  Сбросить фильтры
                </button>
              </div>
            </div>
          ) : (
            <ol className="rounded-xl border border-slate-800 bg-slate-950/45 divide-y divide-slate-800/80 overflow-hidden">
              {filteredSteps.map((step) => {
                const stepNum = String(step.stepNumber).padStart(2, '0');
                const highlightEvents = (step.highlightEventIds ?? [])
                  .map((evId) => allEventsById.get(evId))
                  .filter((ev): ev is EnrichedEvent => Boolean(ev))
                  .slice(0, 4);

                return (
                  <li
                    key={`${activeCollection!.id}-step-${step.stepNumber}`}
                    className="px-4 sm:px-5 py-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <div className="flex items-baseline gap-2.5 min-w-0">
                        <span className="font-mono text-xs font-bold text-amber-400 tabular-nums shrink-0">
                          {stepNum}
                        </span>
                        <h3 className="font-serif text-lg font-bold text-white leading-snug">
                          {step.title}
                        </h3>
                      </div>
                      <span className="text-xs font-mono text-slate-400 tabular-nums shrink-0">
                        {step.periodLabel}
                      </span>
                    </div>

                    <p className="text-xs text-slate-400 pl-6 leading-relaxed">
                      {step.subtitle}
                    </p>

                    {step.note && (
                      <p className="text-xs text-amber-200/85 pl-6 leading-relaxed">
                        {step.note}
                      </p>
                    )}

                    <div className="pl-6 divide-y divide-slate-800/60">
                      {step.books.map((book) =>
                        renderBookRow(book, {
                          excludeCollectionId: activeCollection!.id,
                        }),
                      )}
                    </div>

                    {highlightEvents.length > 0 && (
                      <div className="pl-6 pt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono">
                        <span className="text-slate-500">Ключевые узлы этапа:</span>
                        {highlightEvents.map((ev) => (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => onSelectCard(ev)}
                            className="text-amber-300/90 hover:text-amber-200 inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <span>
                              {ev.title} ({ev.period})
                            </span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
});
