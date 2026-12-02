import {
  ArrowLeftRight,
  ChevronUp,
  GitCompare,
  GitCompareArrows,
  Library,
  Link2,
  RotateCcw,
  Search,
  Swords,
  Tag,
  User,
  X,
} from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { MACRO_REGION_OPTIONS, searchPersonDossiers } from '../engine/timelineEngine';
import type {
  BranchDefinition,
  BranchPairFilter,
  MacroRegionId,
  PersonDossier,
  SyncLinkTypeFilter,
  SyncTagOption,
} from '../types/timeline';
import { ActiveFilterStrip } from './ActiveFilterStrip';

interface FilterPanelProps {
  yearFrom: number;
  yearTo: number;
  minYear: number;
  maxYear: number;
  selectedRulerId: string;
  searchQuery: string;
  onlySynced: boolean;
  syncLinkTypeFilter: SyncLinkTypeFilter;
  thematicBranches: BranchDefinition[];
  syncTagOptions: SyncTagOption[];
  selectedSyncTag: string | null;
  selectedMacroRegion: MacroRegionId;
  branchPairFilter: BranchPairFilter | null;
  showAuditTools?: boolean;
  auditUnlinkedMode: boolean;
  auditFlaggedCount: number;
  personDossiers?: Map<string, PersonDossier>;
  selectedPersonDossier?: PersonDossier | null;
  isCampaignMode?: boolean;
  activeCampaignTitle?: string | null;
  campaignPacksCount?: number;
  onOpenCampaignCatalogModal?: () => void;
  readingCollectionsCount?: number;
  onOpenReadingCollections?: (collectionId?: string) => void;
  isAdvancedExpanded: boolean;
  onToggleAdvanced: () => void;
  onChangeSearch: (query: string) => void;
  onToggleOnlySynced: () => void;
  onChangeSyncLinkTypeFilter: (nextType: SyncLinkTypeFilter) => void;
  onSelectSyncTag: (tag: string | null) => void;
  onSelectMacroRegion: (region: MacroRegionId) => void;
  onChangeBranchPair: (pair: BranchPairFilter | null) => void;
  onToggleAuditUnlinkedMode: () => void;
  onOpenCompareModal?: () => void;
  onOpenPersonModal?: (personKey: string) => void;
  onClearPersonFilter?: () => void;
  onResetFilters: () => void;
}

export const FilterPanel = memo(function FilterPanel({
  yearFrom,
  yearTo,
  minYear,
  maxYear,
  selectedRulerId,
  searchQuery,
  onlySynced,
  syncLinkTypeFilter,
  thematicBranches,
  syncTagOptions,
  selectedSyncTag,
  selectedMacroRegion,
  branchPairFilter,
  showAuditTools = false,
  auditUnlinkedMode,
  auditFlaggedCount,
  personDossiers,
  selectedPersonDossier,
  isCampaignMode = false,
  activeCampaignTitle = null,
  campaignPacksCount = 0,
  onOpenCampaignCatalogModal,
  readingCollectionsCount = 0,
  onOpenReadingCollections,
  isAdvancedExpanded,
  onToggleAdvanced,
  onChangeSearch,
  onToggleOnlySynced,
  onChangeSyncLinkTypeFilter,
  onSelectSyncTag,
  onSelectMacroRegion,
  onChangeBranchPair,
  onToggleAuditUnlinkedMode,
  onOpenCompareModal,
  onOpenPersonModal,
  onClearPersonFilter,
  onResetFilters,
}: FilterPanelProps) {
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [highlightedPersonIdx, setHighlightedPersonIdx] = useState(-1);
  const [draftBranchA, setDraftBranchA] = useState(branchPairFilter?.branchA ?? '');
  const [draftBranchB, setDraftBranchB] = useState(branchPairFilter?.branchB ?? '');
  const searchWrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftBranchA(branchPairFilter?.branchA ?? '');
    setDraftBranchB(branchPairFilter?.branchB ?? '');
  }, [branchPairFilter]);

  const personSuggestions = useMemo(() => {
    if (!isAdvancedExpanded || !personDossiers || !onOpenPersonModal) return [];
    const suggestions = searchPersonDossiers(
      searchQuery,
      personDossiers,
      isCampaignMode ? 18 : 6,
    );
    if (!isCampaignMode) return suggestions;
    return suggestions
      .filter((person) =>
        person.events.some((ev) => ev.endYear >= minYear && ev.startYear <= maxYear),
      )
      .slice(0, 6);
  }, [isAdvancedExpanded, searchQuery, personDossiers, onOpenPersonModal, isCampaignMode, minYear, maxYear]);

  useEffect(() => {
    setHighlightedPersonIdx(-1);
  }, [searchQuery]);

  useEffect(() => {
    if (!isAdvancedExpanded) return;
    function handleOutsidePointer(e: PointerEvent) {
      if (searchWrapperRef.current && !searchWrapperRef.current.contains(e.target as Node)) {
        setIsSearchFocused(false);
      }
    }
    document.addEventListener('pointerdown', handleOutsidePointer);
    return () => document.removeEventListener('pointerdown', handleOutsidePointer);
  }, [isAdvancedExpanded]);

  const showPersonSuggestions = isSearchFocused && personSuggestions.length > 0;
  const isFullRange = isCampaignMode
    ? yearFrom === minYear &&
      yearTo === maxYear &&
      !searchQuery &&
      !onlySynced &&
      syncLinkTypeFilter === 'all' &&
      !selectedPersonDossier &&
      !auditUnlinkedMode
    : yearFrom === minYear &&
      yearTo === maxYear &&
      !selectedRulerId &&
      !searchQuery &&
      !onlySynced &&
      syncLinkTypeFilter === 'all' &&
      !selectedPersonDossier &&
      !selectedSyncTag &&
      selectedMacroRegion === 'all' &&
      !branchPairFilter &&
      !auditUnlinkedMode;

  const selectedSyncTagMeta = useMemo(
    () => (selectedSyncTag ? syncTagOptions.find((t) => t.tag === selectedSyncTag) ?? null : null),
    [selectedSyncTag, syncTagOptions],
  );

  const selectedMacroRegionMeta = useMemo(
    () =>
      selectedMacroRegion !== 'all'
        ? (MACRO_REGION_OPTIONS.find((r) => r.id === selectedMacroRegion) ?? null)
        : null,
    [selectedMacroRegion],
  );

  const handleBranchAChange = (nextA: string) => {
    setDraftBranchA(nextA);
    if (!nextA) {
      onChangeBranchPair(null);
      return;
    }
    if (draftBranchB && draftBranchB !== nextA) {
      onChangeBranchPair({ branchA: nextA, branchB: draftBranchB });
    }
  };

  const handleBranchBChange = (nextB: string) => {
    setDraftBranchB(nextB);
    if (!nextB) {
      onChangeBranchPair(null);
      return;
    }
    if (draftBranchA && draftBranchA !== nextB) {
      onChangeBranchPair({ branchA: draftBranchA, branchB: nextB });
    }
  };

  const handleClearLinkFilter = () => {
    if (syncLinkTypeFilter !== 'all') {
      onChangeSyncLinkTypeFilter('all');
    }
    if (onlySynced) {
      onToggleOnlySynced();
    }
  };

  if (!isAdvancedExpanded) {
    return (
      <ActiveFilterStrip
        searchQuery={searchQuery}
        onlySynced={onlySynced}
        syncLinkTypeFilter={syncLinkTypeFilter}
        selectedSyncTagMeta={selectedSyncTagMeta}
        selectedMacroRegionLabel={selectedMacroRegionMeta?.label ?? null}
        branchPairFilter={branchPairFilter}
        thematicBranches={thematicBranches}
        selectedPersonDossier={selectedPersonDossier}
        showAuditTools={showAuditTools}
        auditUnlinkedMode={auditUnlinkedMode}
        auditFlaggedCount={auditFlaggedCount}
        isCampaignMode={isCampaignMode}
        onClearSearch={() => onChangeSearch('')}
        onClearLinkFilter={handleClearLinkFilter}
        onClearSyncTag={() => onSelectSyncTag(null)}
        onClearMacroRegion={() => onSelectMacroRegion('all')}
        onClearBranchPair={() => onChangeBranchPair(null)}
        onClearAuditMode={onToggleAuditUnlinkedMode}
        onOpenPersonModal={onOpenPersonModal}
        onClearPersonFilter={onClearPersonFilter}
        onOpenAnalysisDrawer={onToggleAdvanced}
        onResetFilters={onResetFilters}
      />
    );
  }

  return (
    <section
      id="filter-panel-console"
      aria-label="Шторка анализа: фильтры связей и спецрежимы"
      className="rounded-2xl bg-slate-900/75 border border-slate-800/90 p-3 sm:px-4 sm:py-3 space-y-3 shadow-lg"
    >
      {/* Шапка шторки «Анализ» */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-800/80 text-xs font-mono">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-amber-300 font-semibold">Панель анализа</span>
          <span className="hidden sm:inline text-slate-400 truncate">
            {isCampaignMode
              ? '— уточнение операций кампании и исследовательские спецрежимы'
              : '— уточнение выборки текущего окна и самостоятельные спецрежимы'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isFullRange && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-slate-800/80 text-amber-300 hover:text-amber-200 transition-colors cursor-pointer whitespace-nowrap"
              title={
                isCampaignMode
                  ? `Сбросить поиск, связи и вернуть весь период кампании (${minYear}–${maxYear})`
                  : 'Сбросить текстовый фильтр, связи, сюжет, пару веток, регион и вернуть все века'
              }
            >
              <RotateCcw className="w-3 h-3 shrink-0" />
              <span>Сбросить</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleAdvanced}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-950/85 hover:bg-slate-800 border border-slate-700 text-slate-300 hover:text-white text-[11px] font-mono transition-colors cursor-pointer whitespace-nowrap"
          >
            <ChevronUp className="w-3.5 h-3.5" />
            <span>Свернуть</span>
          </button>
        </div>
      </div>

      {/* Секция 1: Фильтры связей и сюжетов (уточнение текущего окна) */}
      <div className="space-y-2.5">
        <div className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">
          Фильтры связей и сюжетов
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Локальный текстовый фильтр по текущему окну */}
          <div ref={searchWrapperRef} className="min-w-[240px] flex-1 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onFocus={() => setIsSearchFocused(true)}
              onChange={(e) => {
                onChangeSearch(e.target.value);
                setIsSearchFocused(true);
              }}
              onKeyDown={(e) => {
                if (!showPersonSuggestions) return;
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setHighlightedPersonIdx((prev) => (prev + 1) % personSuggestions.length);
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setHighlightedPersonIdx((prev) =>
                    prev <= 0 ? personSuggestions.length - 1 : prev - 1,
                  );
                } else if (e.key === 'Enter' && highlightedPersonIdx >= 0) {
                  const chosen = personSuggestions[highlightedPersonIdx];
                  if (chosen && onOpenPersonModal) {
                    e.preventDefault();
                    setIsSearchFocused(false);
                    onOpenPersonModal(chosen.key);
                  }
                } else if (e.key === 'Escape') {
                  e.stopPropagation();
                  setIsSearchFocused(false);
                }
              }}
              placeholder={
                isCampaignMode
                  ? 'Фильтр внутри кампании (командующие, фронты, итоги)…'
                  : 'Фильтр текста внутри текущего окна (для всего атласа — ⌘K)…'
              }
              aria-autocomplete="list"
              aria-expanded={showPersonSuggestions}
              className="w-full rounded-lg bg-slate-950/90 border border-slate-700/80 pl-8 pr-8 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onChangeSearch('')}
                aria-label="Очистить текстовый фильтр"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}

            {showPersonSuggestions && onOpenPersonModal && (
              <div
                role="listbox"
                aria-label="Найденные исторические деятели"
                className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-xl bg-[#0b1325] border border-sky-500/40 shadow-2xl overflow-hidden"
              >
                <div className="px-3.5 py-2 bg-slate-900/95 border-b border-slate-800 flex items-center justify-between text-[11px] font-mono text-sky-300">
                  <span>Исторические лица и участники ({personSuggestions.length})</span>
                  <span className="text-slate-400">нажмите, чтобы открыть досье</span>
                </div>
                <div className="divide-y divide-slate-800/75">
                  {personSuggestions.map((person, idx) => {
                    const spanText =
                      person.yearRange.min === person.yearRange.max
                        ? `${person.yearRange.min}`
                        : `${person.yearRange.min}–${person.yearRange.max}`;
                    const isHighlighted = idx === highlightedPersonIdx;
                    return (
                      <button
                        key={person.key}
                        type="button"
                        role="option"
                        aria-selected={isHighlighted}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setIsSearchFocused(false);
                          onOpenPersonModal(person.key);
                        }}
                        className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                          isHighlighted ? 'bg-sky-500/15' : 'hover:bg-slate-800/60'
                        }`}
                      >
                        <div className="min-w-0 flex items-center gap-2.5">
                          <User className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-semibold text-white truncate">
                              {person.displayName}
                            </div>
                            <div className="text-[11px] font-mono text-slate-400 tabular-nums truncate">
                              {spanText} · событий: {person.events.length}
                              {person.rulers.length > 0 ? ` · правлений: ${person.rulers.length}` : ''}
                            </div>
                          </div>
                        </div>
                        <span className="text-[11px] font-mono text-sky-300 shrink-0">Досье →</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Узловые связи и тип связей */}
          <div className="inline-flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleOnlySynced}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                onlySynced || syncLinkTypeFilter !== 'all'
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200 font-bold'
                  : 'bg-slate-950/85 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
              }`}
              title="Оставить только события с выбранным типом исторических связей"
            >
              <Link2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Узловые связи</span>
            </button>

            <select
              aria-label="Тип узловых связей"
              value={syncLinkTypeFilter}
              onChange={(e) => onChangeSyncLinkTypeFilter(e.target.value as SyncLinkTypeFilter)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-mono transition-colors cursor-pointer focus:outline-none focus:border-emerald-400 ${
                syncLinkTypeFilter !== 'all'
                  ? 'bg-emerald-500/15 border-emerald-400/70 text-emerald-100 font-semibold'
                  : 'bg-slate-950/85 border-slate-800 text-slate-300 hover:border-slate-700'
              }`}
              title="Фильтр событий по семантическому типу связей"
            >
              <option value="all" className="bg-slate-950 text-slate-100">
                Все типы связей
              </option>
              <option value="causal" className="bg-slate-950 text-slate-100">
                Причинно-следственные
              </option>
              <option value="retrospective" className="bg-slate-950 text-slate-100">
                Ретроспективные
              </option>
              <option value="sync" className="bg-slate-950 text-slate-100">
                Синхронные
              </option>
            </select>
          </div>

          {!isCampaignMode && (
            <>
              {/* Сюжет синхронизации (syncTags) */}
              <div className="flex items-center gap-1.5 min-w-[210px] flex-1 sm:flex-initial">
                <Tag className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <select
                  aria-label="Фильтр по сюжету синхронизации"
                  value={selectedSyncTag ?? ''}
                  onChange={(e) => onSelectSyncTag(e.target.value ? e.target.value : null)}
                  className={`w-full sm:w-[240px] rounded-lg border px-2.5 py-1.5 text-xs font-mono transition-colors cursor-pointer focus:outline-none focus:border-sky-400 ${
                    selectedSyncTag
                      ? 'bg-sky-500/15 border-sky-400/70 text-sky-100 font-semibold'
                      : 'bg-slate-950/85 border-slate-800 text-slate-300'
                  }`}
                >
                  <option value="">Сюжет синхронизации ({syncTagOptions.length})</option>
                  {syncTagOptions.map((opt) => (
                    <option key={opt.tag} value={opt.tag} className="bg-slate-950 text-slate-100">
                      {opt.label} ({opt.eventCount})
                    </option>
                  ))}
                </select>
                {selectedSyncTag && (
                  <button
                    type="button"
                    onClick={() => onSelectSyncTag(null)}
                    aria-label="Сбросить фильтр по сюжету"
                    className="min-w-8 min-h-8 p-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-400 hover:text-white inline-flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Выбор пары веток А ↔ Б */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="hidden xl:inline text-[11px] font-mono text-slate-400">Пара веток:</span>
                <select
                  aria-label="Первая ветвь пары"
                  value={draftBranchA}
                  onChange={(e) => handleBranchAChange(e.target.value)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-mono transition-colors cursor-pointer focus:outline-none focus:border-emerald-400 max-w-[165px] ${
                    branchPairFilter
                      ? 'bg-emerald-500/15 border-emerald-400/70 text-emerald-100 font-semibold'
                      : 'bg-slate-950/85 border-slate-800 text-slate-300'
                  }`}
                >
                  <option value="">Ветка А</option>
                  {thematicBranches.map((b) => (
                    <option
                      key={b.id}
                      value={b.id}
                      disabled={b.id === draftBranchB}
                      className="bg-slate-950 text-slate-100"
                    >
                      {b.label}
                    </option>
                  ))}
                </select>

                <ArrowLeftRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />

                <select
                  aria-label="Вторая ветвь пары"
                  value={draftBranchB}
                  onChange={(e) => handleBranchBChange(e.target.value)}
                  className={`rounded-lg border px-2.5 py-1.5 text-xs font-mono transition-colors cursor-pointer focus:outline-none focus:border-emerald-400 max-w-[165px] ${
                    branchPairFilter
                      ? 'bg-emerald-500/15 border-emerald-400/70 text-emerald-100 font-semibold'
                      : 'bg-slate-950/85 border-slate-800 text-slate-300'
                  }`}
                >
                  <option value="">Ветка Б</option>
                  {thematicBranches.map((b) => (
                    <option
                      key={b.id}
                      value={b.id}
                      disabled={b.id === draftBranchA}
                      className="bg-slate-950 text-slate-100"
                    >
                      {b.label}
                    </option>
                  ))}
                </select>

                {(draftBranchA || draftBranchB || branchPairFilter) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDraftBranchA('');
                      setDraftBranchB('');
                      onChangeBranchPair(null);
                    }}
                    aria-label="Сбросить фильтр пары ветвей"
                    title="Сбросить выбор пары ветвей"
                    className="p-1.5 rounded-lg bg-slate-950 border border-slate-700 text-slate-400 hover:text-white cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </>
          )}

          {showAuditTools && (
            <button
              type="button"
              onClick={onToggleAuditUnlinkedMode}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-mono transition-colors cursor-pointer whitespace-nowrap ${
                auditUnlinkedMode
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-bold'
                  : 'bg-slate-950/85 border-slate-800 text-slate-300 hover:border-amber-500/45 hover:text-amber-200'
              }`}
              title="Режим отладки графа: показать одновременные события разных веток в текущем окне без проставленных связей"
            >
              <GitCompare className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="tabular-nums">
                {auditUnlinkedMode ? `Аудит без связей · ${auditFlaggedCount}` : 'Аудит без связей'}
              </span>
            </button>
          )}
        </div>

        {selectedPersonDossier && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-sky-500/10 border border-sky-500/35 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-sky-200 min-w-0">
              <User className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span className="font-semibold">Фильтр по участнику: {selectedPersonDossier.displayName}</span>
              <span className="font-mono text-[11px] text-sky-300/85 tabular-nums">
                · событий в досье: {selectedPersonDossier.events.length}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onOpenPersonModal && (
                <button
                  type="button"
                  onClick={() => onOpenPersonModal(selectedPersonDossier.key)}
                  className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-sky-500/40 text-sky-200 text-[11px] font-mono transition-colors cursor-pointer"
                >
                  Открыть досье
                </button>
              )}
              {onClearPersonFilter && (
                <button
                  type="button"
                  onClick={onClearPersonFilter}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-mono transition-colors cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  <span>Снять</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Секция 2: Исследовательские спецрежимы и справочники */}
      <div className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-mono text-slate-400 uppercase tracking-wider mr-1">
            Спецрежимы
          </span>

          {onOpenCampaignCatalogModal && campaignPacksCount > 0 && (
            <button
              type="button"
              onClick={onOpenCampaignCatalogModal}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-mono font-semibold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                isCampaignMode
                  ? 'bg-amber-500/20 border-amber-400/65 text-amber-100 hover:bg-amber-500/30'
                  : 'bg-amber-500/10 border-amber-500/35 text-amber-100 hover:bg-amber-500/20 hover:border-amber-400/60'
              }`}
              title={
                isCampaignMode && activeCampaignTitle
                  ? `Активна кампания «${activeCampaignTitle}» — открыть каталог кампаний для выбора или выхода`
                  : 'Открыть окно выбора исторических кампаний (углублённый разбор по державам и фронтам)'
              }
            >
              <Swords className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Режим кампаний ({campaignPacksCount})</span>
            </button>
          )}

          {onOpenCompareModal && (
            <button
              type="button"
              onClick={onOpenCompareModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 hover:border-sky-400/60 text-xs font-mono font-semibold text-sky-100 transition-colors cursor-pointer whitespace-nowrap"
              title="Сопоставить две исторические эпохи, два правления или произвольные интервалы лет"
            >
              <GitCompareArrows className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>Сравнить два периода</span>
            </button>
          )}

          {onOpenReadingCollections && readingCollectionsCount > 0 && (
            <button
              type="button"
              onClick={() => onOpenReadingCollections()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 hover:border-amber-400/60 text-xs font-mono font-semibold text-amber-100 transition-colors cursor-pointer whitespace-nowrap tabular-nums"
              title="Открыть тематические книжные подборки и структурированные маршруты чтения атласа"
            >
              <Library className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Книжные подборки ({readingCollectionsCount})</span>
            </button>
          )}
        </div>

        {!isCampaignMode && selectedMacroRegionMeta && (
          <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-amber-200">
            <span>Регион: {selectedMacroRegionMeta.label}</span>
            <button
              type="button"
              onClick={() => onSelectMacroRegion('all')}
              className="text-slate-400 hover:text-white underline underline-offset-2 cursor-pointer"
            >
              сбросить
            </button>
          </div>
        )}
      </div>
    </section>
  );
});
