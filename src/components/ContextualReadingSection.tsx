import {
  ArrowUpRight,
  BookMarked,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Library,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  READING_CATEGORY_META,
  READING_CATEGORY_ORDER,
  getCollectionsContainingBook,
  type ContextualReadingRecommendations,
} from '../engine/reading/readingCollections';
import type {
  EnrichedEvent,
  ReadingBookCategory,
  ReadingBookEntry,
} from '../types/timeline';
import { copyTextToClipboard } from '../utils/citation';

interface ContextualReadingSectionProps {
  recommendations: ContextualReadingRecommendations;
  currentEventId?: string;
  allEventsById?: Map<string, EnrichedEvent>;
  onSelectCard?: (ev: EnrichedEvent) => void;
  onOpenReadingCollection?: (collectionId: string, focusBookId?: string) => void;
  defaultExpanded?: boolean;
  headingOverride?: string;
}

const COMPACT_INITIAL_LIMIT = 6;

export function ContextualReadingSection({
  recommendations,
  currentEventId,
  allEventsById,
  onSelectCard,
  onOpenReadingCollection,
  defaultExpanded,
  headingOverride,
}: ContextualReadingSectionProps) {
  const { primaryRoute, books, collections } = recommendations;
  const hasContent = Boolean(primaryRoute) || books.length > 0 || collections.length > 0;

  const [isExpanded, setIsExpanded] = useState<boolean>(
    defaultExpanded ?? Boolean(primaryRoute || books.length <= 4),
  );
  const [categoryFilter, setCategoryFilter] = useState<ReadingBookCategory | 'all'>('all');
  const [showAllCompactBooks, setShowAllCompactBooks] = useState(false);
  const [copiedBookId, setCopiedBookId] = useState<string | null>(null);

  useEffect(() => {
    setCategoryFilter('all');
    setShowAllCompactBooks(false);
    setIsExpanded(defaultExpanded ?? Boolean(primaryRoute || books.length <= 4));
  }, [currentEventId, primaryRoute, books.length, defaultExpanded]);

  const filteredRouteSteps = useMemo(() => {
    if (!primaryRoute) return [];
    if (categoryFilter === 'all') return primaryRoute.steps;
    return primaryRoute.steps
      .map((step) => ({
        ...step,
        books: step.books.filter((b) => b.category === categoryFilter),
      }))
      .filter((step) => step.books.length > 0);
  }, [primaryRoute, categoryFilter]);

  const routeCategoryCounts = useMemo(() => {
    const counts: Record<ReadingBookCategory, number> = {
      monograph: 0,
      memoir: 0,
      fiction: 0,
      popular_history: 0,
    };
    if (!primaryRoute) return counts;
    for (const book of primaryRoute.uniqueBooks) {
      counts[book.category] += 1;
    }
    return counts;
  }, [primaryRoute]);

  const selfBook = useMemo(
    () =>
      currentEventId
        ? books.find((b) => b.linkedAtlasCardId === currentEventId) ?? null
        : null,
    [books, currentEventId],
  );

  const displayBooksPool = useMemo(() => {
    if (!selfBook) return books;
    // Если открыта карточка самого произведения, показываем остальные связанные книги отдельно,
    // а принадлежность самой книги к подборкам выводим прямо в шапке блока без циклической ссылки
    return books.filter((b) => b.id !== selfBook.id);
  }, [books, selfBook]);

  const compactCategoryCounts = useMemo(() => {
    const counts: Record<ReadingBookCategory, number> = {
      monograph: 0,
      memoir: 0,
      fiction: 0,
      popular_history: 0,
    };
    for (const book of displayBooksPool) {
      counts[book.category] += 1;
    }
    return counts;
  }, [displayBooksPool]);

  const activeCompactCategoriesCount = useMemo(
    () =>
      READING_CATEGORY_ORDER.filter((cat) => compactCategoryCounts[cat] > 0).length,
    [compactCategoryCounts],
  );

  const filteredCompactBooks = useMemo(() => {
    if (categoryFilter === 'all') return displayBooksPool;
    return displayBooksPool.filter((b) => b.category === categoryFilter);
  }, [displayBooksPool, categoryFilter]);

  if (!hasContent) return null;

  const handleCopyCitation = async (book: ReadingBookEntry) => {
    const ok = await copyTextToClipboard(book.citation);
    if (!ok) return;
    setCopiedBookId(book.id);
    window.setTimeout(() => {
      setCopiedBookId((prev) => (prev === book.id ? null : prev));
    }, 1800);
  };

  if (primaryRoute) {
    return (
      <section
        aria-label={primaryRoute.title}
        className="rounded-xl border border-slate-800 bg-slate-950/55 overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2 bg-slate-900/50">
          <button
            type="button"
            onClick={() => setIsExpanded((v) => !v)}
            aria-expanded={isExpanded}
            className="flex items-center gap-2 text-left min-w-0 flex-1 cursor-pointer group"
          >
            <BookMarked className="w-4 h-4 text-amber-400 shrink-0" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <h3 className="text-sm font-semibold text-white group-hover:text-amber-200 transition-colors">
                  {headingOverride ?? 'Маршрут чтения по кампании'}
                </h3>
                <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                  {primaryRoute.steps.length} шагов · {primaryRoute.uniqueBooks.length} книг ·{' '}
                  {primaryRoute.period}
                </span>
              </div>
            </div>
            {isExpanded ? (
              <ChevronUp className="w-4 h-4 text-slate-400 shrink-0 ml-auto" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 ml-auto" />
            )}
          </button>

          {onOpenReadingCollection && (
            <button
              type="button"
              onClick={() => onOpenReadingCollection(primaryRoute.id)}
              className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-xs font-mono text-amber-200 inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
            >
              <span>Каталог и экспорт</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {isExpanded && (
          <div>
            <div className="px-4 py-3 border-b border-slate-800/75 space-y-2.5 bg-slate-950/40">
              <p className="text-xs text-slate-300 leading-relaxed">
                {primaryRoute.description}
              </p>
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label="Фильтр книг маршрута по типу издания"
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
                  Все ({primaryRoute.uniqueBooks.length})
                </button>
                {READING_CATEGORY_ORDER.map((cat) => {
                  const count = routeCategoryCounts[cat];
                  if (count === 0) return null;
                  const isActive = categoryFilter === cat;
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

            <ol className="divide-y divide-slate-800/75">
              {filteredRouteSteps.map((step) => {
                const stepNum = String(step.stepNumber).padStart(2, '0');
                const highlightEvents = (step.highlightEventIds ?? [])
                  .filter((evId) => evId !== currentEventId)
                  .map((evId) => allEventsById?.get(evId))
                  .filter((ev): ev is EnrichedEvent => Boolean(ev))
                  .slice(0, 3);

                return (
                  <li
                    key={`${primaryRoute.id}-step-${step.stepNumber}`}
                    className="px-4 py-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <div className="flex items-baseline gap-2.5 min-w-0">
                        <span className="font-mono text-xs font-bold text-amber-400 tabular-nums shrink-0">
                          {stepNum}
                        </span>
                        <h4 className="text-sm font-semibold text-white leading-snug">
                          {step.title}
                        </h4>
                      </div>
                      <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                        {step.periodLabel}
                      </span>
                    </div>

                    <p className="text-xs text-slate-400 pl-6 leading-relaxed">
                      {step.subtitle}
                    </p>

                    {step.note && (
                      <p className="text-[11px] text-amber-200/80 pl-6 leading-relaxed">
                        {step.note}
                      </p>
                    )}

                    <div className="pl-6 space-y-2.5">
                      {step.books.map((book) => {
                        const linkedCard =
                          book.linkedAtlasCardId &&
                          book.linkedAtlasCardId !== currentEventId &&
                          allEventsById
                            ? allEventsById.get(book.linkedAtlasCardId)
                            : undefined;
                        const isCopied = copiedBookId === book.id;

                        return (
                          <div
                            key={book.id}
                            className="pt-2 border-t border-slate-800/60 first:pt-0 first:border-t-0 space-y-1"
                          >
                            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                              <div className="text-[13px] text-slate-100 leading-snug">
                                <span className="font-semibold text-amber-200/95">
                                  {book.author}
                                </span>
                                <span className="text-slate-500"> — </span>
                                <span className="font-medium text-white">
                                  «{book.title}»
                                </span>
                                {book.originalTitle && (
                                  <span className="text-xs text-slate-500 ml-1.5">
                                    ({book.originalTitle})
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => handleCopyCitation(book)}
                                title="Скопировать библиографическую запись (ГОСТ)"
                                className="text-[11px] font-mono text-slate-400 hover:text-amber-300 inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                              >
                                {isCopied ? (
                                  <>
                                    <Check className="w-3 h-3 text-emerald-400" />
                                    <span className="text-emerald-300">Скопировано</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" />
                                    <span>ГОСТ</span>
                                  </>
                                )}
                              </button>
                            </div>

                            <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                              {READING_CATEGORY_META[book.category].shortLabel} ·{' '}
                              {book.genreLabel} · изд. {book.publicationYear}
                            </div>

                            <p className="text-xs text-slate-300 leading-relaxed">
                              {book.annotation}
                            </p>

                            {book.editorialNote && (
                              <p className="text-[11px] text-slate-400 italic leading-relaxed">
                                Примечание: {book.editorialNote}
                              </p>
                            )}

                            {linkedCard && onSelectCard && (
                              <div className="pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => onSelectCard(linkedCard)}
                                  className="text-[11px] font-mono text-amber-300 hover:text-amber-200 inline-flex items-center gap-1 transition-colors cursor-pointer"
                                >
                                  <span>Карточка произведения в атласе: {linkedCard.title}</span>
                                  <ArrowUpRight className="w-3 h-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {highlightEvents.length > 0 && onSelectCard && (
                        <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono">
                          <span className="text-slate-500">Связанные события:</span>
                          {highlightEvents.map((ev) => (
                            <button
                              key={ev.id}
                              type="button"
                              onClick={() => onSelectCard(ev)}
                              className="text-slate-400 hover:text-amber-300 inline-flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <span>
                                {ev.title} ({ev.period})
                              </span>
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>

            {collections.length > 0 && onOpenReadingCollection && (
              <div className="px-4 py-3 border-t border-slate-800/80 bg-slate-900/45 space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-400">
                  <Library className="w-3.5 h-3.5 text-amber-400/80 shrink-0" />
                  <span>Тематические подборки с книгами этого маршрута:</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {collections.map((col) => (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => onOpenReadingCollection(col.id)}
                      className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 hover:border-amber-500/40 text-xs text-slate-200 hover:text-amber-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <span>{col.shortTitle}</span>
                      <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                        {col.uniqueBooks.length}
                      </span>
                      <ArrowUpRight className="w-3 h-3 text-slate-500" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    );
  }

  // Компактный контекстный режим для событий, произведений, операций, эпох, правлений и окон
  const visibleBooks = showAllCompactBooks
    ? filteredCompactBooks
    : filteredCompactBooks.slice(0, COMPACT_INITIAL_LIMIT);
  const hiddenBooksCount = Math.max(0, filteredCompactBooks.length - visibleBooks.length);
  const selfBookCollections = selfBook ? getCollectionsContainingBook(selfBook.id) : [];

  const sectionHeading =
    headingOverride ??
    (selfBook && displayBooksPool.length === 0
      ? 'Произведение в книжных подборках'
      : 'Рекомендуемая литература и подборки');

  return (
    <section
      aria-label={sectionHeading}
      className="rounded-xl border border-slate-800 bg-slate-950/50 overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-slate-800/75 flex flex-wrap items-center justify-between gap-2 bg-slate-900/45">
        <button
          type="button"
          onClick={() => setIsExpanded((v) => !v)}
          aria-expanded={isExpanded}
          className="flex items-center gap-2 text-left min-w-0 flex-1 cursor-pointer group"
        >
          <BookMarked className="w-4 h-4 text-amber-400 shrink-0" />
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
            <h3 className="text-sm font-semibold text-white group-hover:text-amber-200 transition-colors">
              {sectionHeading}
            </h3>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              {displayBooksPool.length > 0 ? `${displayBooksPool.length} книг · ` : ''}
              {collections.length} подб.
            </span>
          </div>
          {isExpanded ? (
            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0 ml-auto" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 ml-auto" />
          )}
        </button>

        {onOpenReadingCollection && collections[0] && (
          <button
            type="button"
            onClick={() =>
              onOpenReadingCollection(collections[0].id, selfBook?.id)
            }
            className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 hover:border-amber-500/40 text-xs font-mono text-amber-200 inline-flex items-center gap-1 transition-colors cursor-pointer shrink-0"
          >
            <span>Открыть каталог</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {isExpanded && (
        <div>
          {selfBook && selfBookCollections.length > 0 && onOpenReadingCollection && (
            <div className="px-4 py-2.5 border-b border-slate-800/75 bg-slate-950/45 space-y-1.5">
              <div className="text-[11px] font-mono text-slate-400">
                Это произведение входит в книжные подборки (охватывает {selfBook.coveredPeriod}):
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {selfBookCollections.map((col) => (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => onOpenReadingCollection(col.id, selfBook.id)}
                    className="px-2.5 py-1 rounded-lg bg-amber-500/12 hover:bg-amber-500/20 border border-amber-500/35 text-xs text-amber-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <span>{col.shortTitle}</span>
                    <span className="text-[11px] font-mono text-amber-300/75 tabular-nums">
                      {col.uniqueBooks.length}
                    </span>
                    <ArrowUpRight className="w-3 h-3 text-amber-300/80" />
                  </button>
                ))}
              </div>
            </div>
          )}

          {collections.length > 0 && onOpenReadingCollection && !selfBook && (
            <div className="px-4 py-2.5 border-b border-slate-800/75 bg-slate-950/40 flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-mono text-slate-500 mr-1">
                Подборки:
              </span>
              {collections.map((col) => (
                <button
                  key={col.id}
                  type="button"
                  onClick={() => onOpenReadingCollection(col.id)}
                  className="px-2.5 py-1 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-amber-500/40 text-xs text-slate-200 hover:text-amber-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span>{col.shortTitle}</span>
                  <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                    {col.uniqueBooks.length}
                  </span>
                  <ArrowUpRight className="w-3 h-3 text-slate-500" />
                </button>
              ))}
            </div>
          )}

          {displayBooksPool.length > COMPACT_INITIAL_LIMIT &&
            activeCompactCategoriesCount > 1 && (
              <div
                className="px-4 py-2 border-b border-slate-800/75 bg-slate-950/35 flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label="Фильтр рекомендуемых книг по типу издания"
              >
                <button
                  type="button"
                  aria-pressed={categoryFilter === 'all'}
                  onClick={() => {
                    setCategoryFilter('all');
                    setShowAllCompactBooks(false);
                  }}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-mono border transition-colors cursor-pointer tabular-nums ${
                    categoryFilter === 'all'
                      ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                      : 'bg-slate-900/80 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
                  }`}
                >
                  Все ({displayBooksPool.length})
                </button>
                {READING_CATEGORY_ORDER.map((cat) => {
                  const count = compactCategoryCounts[cat];
                  if (count === 0) return null;
                  const isActive = categoryFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => {
                        setCategoryFilter(cat);
                        setShowAllCompactBooks(false);
                      }}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono border transition-colors cursor-pointer tabular-nums ${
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
            )}

          {visibleBooks.length > 0 && (
            <div className="divide-y divide-slate-800/70">
              {visibleBooks.map((book) => {
                const linkedCard =
                  book.linkedAtlasCardId &&
                  book.linkedAtlasCardId !== currentEventId &&
                  allEventsById
                    ? allEventsById.get(book.linkedAtlasCardId)
                    : undefined;
                const bookCollections = getCollectionsContainingBook(book.id).slice(0, 3);

                return (
                  <div key={book.id} className="px-4 py-3 space-y-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <div className="text-[13px] leading-snug text-slate-100">
                        <span className="font-semibold text-amber-200/95">
                          {book.author}
                        </span>
                        <span className="text-slate-500"> — </span>
                        <span className="font-medium text-white">«{book.title}»</span>
                      </div>
                      <span className="text-[11px] font-mono text-slate-500 tabular-nums shrink-0">
                        {READING_CATEGORY_META[book.category].shortLabel} · изд.{' '}
                        {book.publicationYear} · охват {book.coveredPeriod}
                      </span>
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed">
                      {book.annotation}
                    </p>

                    {book.editorialNote && (
                      <p className="text-[11px] text-slate-400 italic leading-relaxed">
                        Примечание: {book.editorialNote}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
                      {onOpenReadingCollection &&
                        bookCollections.map((col, idx) => (
                          <button
                            key={col.id}
                            type="button"
                            onClick={() => onOpenReadingCollection(col.id, book.id)}
                            className={`text-[11px] font-mono inline-flex items-center gap-1 transition-colors cursor-pointer ${
                              idx === 0
                                ? 'text-amber-300 hover:text-amber-200'
                                : 'text-slate-400 hover:text-amber-200'
                            }`}
                          >
                            <span>
                              {idx === 0 ? `Подборка «${col.shortTitle}»` : col.shortTitle}
                            </span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        ))}
                      {linkedCard && onSelectCard && (
                        <button
                          type="button"
                          onClick={() => onSelectCard(linkedCard)}
                          className="text-[11px] font-mono text-slate-400 hover:text-amber-200 inline-flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <span>Карточка произведения</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {filteredCompactBooks.length > COMPACT_INITIAL_LIMIT && (
            <div className="px-4 py-2.5 border-t border-slate-800/75 bg-slate-950/40">
              {hiddenBooksCount > 0 ? (
                <button
                  type="button"
                  onClick={() => setShowAllCompactBooks(true)}
                  className="text-xs font-mono text-amber-300 hover:text-amber-200 transition-colors cursor-pointer tabular-nums"
                >
                  Показать все книги ({filteredCompactBooks.length}, ещё {hiddenBooksCount}) →
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowAllCompactBooks(false)}
                  className="text-xs font-mono text-slate-400 hover:text-amber-200 transition-colors cursor-pointer"
                >
                  Свернуть список до {COMPACT_INITIAL_LIMIT} книг ↑
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
