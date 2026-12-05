import { Info } from 'lucide-react';
import { Suspense, startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DashboardHeader } from './components/DashboardHeader';
import { ErrorBoundary } from './components/ErrorBoundary';
import type { EpochSlicePreset } from './components/EraSelectorPopover';
import { FilterPanel } from './components/FilterPanel';
import { GitTimeline, type BandsCanvasRenderContext } from './components/GitTimeline';
import { HiddenLinksNotice } from './components/HiddenLinksNotice';
import { PwaStatusBanner } from './components/PwaStatusBanner';
import { CampaignModeBar } from './components/timeline/CampaignModeBar';
import {
  parseTimelineDisplayModeParam,
  resolveWorkspaceModeFromHotkey,
  type TimelineDisplayMode,
} from './components/timeline/timelineChronicleModel';
import { TopControlBar } from './components/TopControlBar';
import { parseEmbedModeParam, stripEmbedParamFromUrl } from './utils/embedCode';
import { lazyWithRetry } from './utils/lazyWithRetry';
import { getPreferredScrollBehavior } from './utils/scrollBehavior';

const loadCardDetailModal = () =>
  import('./components/CardDetailModal').then((m) => ({ default: m.CardDetailModal }));
const loadComparePeriodsModal = () =>
  import('./components/ComparePeriodsModal').then((m) => ({ default: m.ComparePeriodsModal }));
const loadEraSummaryModal = () =>
  import('./components/EraSummaryModal').then((m) => ({ default: m.EraSummaryModal }));
const loadPeriodSummaryModal = () =>
  import('./components/PeriodSummaryModal').then((m) => ({ default: m.PeriodSummaryModal }));
const loadPersonDossierModal = () =>
  import('./components/PersonDossierModal').then((m) => ({ default: m.PersonDossierModal }));
const loadWindowSummaryModal = () =>
  import('./components/WindowSummaryModal').then((m) => ({ default: m.WindowSummaryModal }));
const loadCampaignCausalTracerModal = () =>
  import('./components/CampaignCausalTracerModal').then((m) => ({
    default: m.CampaignCausalTracerModal,
  }));
const loadCampaignCatalogModal = () =>
  import('./components/CampaignCatalogModal').then((m) => ({
    default: m.CampaignCatalogModal,
  }));
const loadCommandPaletteModal = () =>
  import('./components/CommandPaletteModal').then((m) => ({
    default: m.CommandPaletteModal,
  }));
const loadOverlapMapSection = () =>
  import('./components/OverlapMapSection').then((m) => ({
    default: m.OverlapMapSection,
  }));

const CardDetailModal = lazyWithRetry(loadCardDetailModal);
const ComparePeriodsModal = lazyWithRetry(loadComparePeriodsModal);
const EraSummaryModal = lazyWithRetry(loadEraSummaryModal);
const PeriodSummaryModal = lazyWithRetry(loadPeriodSummaryModal);
const PersonDossierModal = lazyWithRetry(loadPersonDossierModal);
const WindowSummaryModal = lazyWithRetry(loadWindowSummaryModal);
const CampaignCausalTracerModal = lazyWithRetry(loadCampaignCausalTracerModal);
const CampaignCatalogModal = lazyWithRetry(loadCampaignCatalogModal);
const CommandPaletteModal = lazyWithRetry(loadCommandPaletteModal);
const OverlapMapSection = lazyWithRetry(loadOverlapMapSection);

import {
  parseBranchSelection,
  resolveBranchSelection,
  updateBranchSelection,
} from './engine/layout/branchSelection';
import {
  doesEventMatchMacroRegion,
  getMacroRegionOption,
  parseMacroRegionParam,
} from './engine/regionFilter';
import {
  buildCampaignBranchMask,
  buildSyncTagIndex,
  buildUnifiedTimelineStream,
  collapseAllParentBranches,
  computeMacroRegionCounts,
  countExpectedLeafBranchesFromManifest,
  doesIntervalBelongToEra,
  findCampaignPackForEvent,
  formatWindowRangeLabel,
  getCoreBranches,
  getDescendantBranchIds,
  getEventEffectiveEndYear,
  getEventEffectiveStartYear,
  getEventJdnBounds,
  getLeafBranches,
  getVisibleLanes,
  getWindowLinksVisibilitySummary,
  hasChildBranches,
  intersectsTimeWindow,
  isBranchOrDescendantActive,
  isEventBranchActive,
  resolveCampaignNavigationBounds,
  resolveEventBranch,
  resolveMacroEras,
  type CommandSearchItem,
} from './engine/timelineEngine';
import { useCampaignSession } from './hooks/useCampaignSession';
import { useModalNavigation } from './hooks/useModalNavigation';
import { useTimelineData } from './hooks/useTimelineData';
import { useTimelineEngineWorker } from './hooks/useTimelineEngineWorker';
import { parseBranchPairParam, useTimelineUrlSync } from './hooks/useTimelineUrlSync';
import { useZoomWindow } from './hooks/useZoomWindow';
import type {
  BranchDefinition,
  BranchPairFilter,
  BranchPresetId,
  CardDensity,
  FocusDepth,
  FocusScope,
  MacroRegionId,
  SpanPreset,
  SyncLinkTypeFilter,
  SyncTagOption,
  TimeScaleMode,
} from './types/timeline';
import { preserveViewportScrollAnchor } from './utils/scrollIsolation';

const EMPTY_SYNC_TAG_OPTIONS: SyncTagOption[] = [];

function mergeMissingCollapsedParents(
  prev: Record<string, boolean>,
  branches: BranchDefinition[],
  collapseAllByDefault = false,
): Record<string, boolean> {
  if (branches.length === 0) return prev;
  const shouldCollapseBranch = (b: BranchDefinition) =>
    Boolean(b.defaultCollapsedOnTimeline) ||
    (collapseAllByDefault && hasChildBranches(b.id, branches));

  let hasMissing = false;
  for (let i = 0; i < branches.length; i += 1) {
    const b = branches[i];
    if (shouldCollapseBranch(b) && prev[b.id] === undefined) {
      hasMissing = true;
      break;
    }
  }
  if (!hasMissing) return prev;

  const next: Record<string, boolean> = { ...prev };
  for (let i = 0; i < branches.length; i += 1) {
    const b = branches[i];
    if (shouldCollapseBranch(b) && next[b.id] === undefined) {
      next[b.id] = true;
    }
  }
  return next;
}

export default function App() {
  const initialParams = useMemo(() => new URLSearchParams(window.location.search), []);

  const {
    manifest,
    filesMap,
    campaignPacks,
    loadedCampaignIds,
    failedCampaignIds,
    loadingCampaignId,
    loading,
    loadError,
    isFullyHydrated,
    isHydrating,
    isRetrying,
    partialLoadWarning,
    prebuiltSnapshot,
    entityRegistries,
    reloadRepository,
    ensureAllModulesLoaded,
    loadCampaignPack,
  } = useTimelineData({ initialParams });

  const initialModalNeedsPerson = Boolean(
    initialParams.get('card') ||
      initialParams.get('ruler') ||
      initialParams.get('person') ||
      initialParams.get('era') ||
      initialParams.get('window') ||
      initialParams.get('compare'),
  );

  const [isPersonIndexReady, setIsPersonIndexReady] = useState<boolean>(() =>
    Boolean(
      initialParams.get('card') ||
        initialParams.get('ruler') ||
        initialParams.get('person') ||
        initialParams.get('window') ||
        initialParams.get('search'),
    ),
  );
  const [modalNeedsPersonIndex, setModalNeedsPersonIndex] = useState<boolean>(initialModalNeedsPerson);
  const hasInitializedBranchesRef = useRef(false);

  const [branchSelection, setBranchSelection] = useState(() =>
    parseBranchSelection(initialParams.get('branches')),
  );
  const [collapsedParents, setCollapsedParents] = useState<Record<string, boolean>>({});
  const [selectedEra, setSelectedEra] = useState('ALL');
  const [selectedReign, setSelectedReign] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState<string>(() => initialParams.get('search') ?? '');
  const isAuditDebugEnabled = useMemo(
    () => initialParams.get('debug') === 'audit',
    [initialParams],
  );

  const [selectedPersonKey, setSelectedPersonKey] = useState<string | null>(null);
  const [selectedSyncTag, setSelectedSyncTag] = useState<string | null>(() => {
    const raw = initialParams.get('tag')?.trim();
    return raw || null;
  });
  const [selectedMacroRegion, setSelectedMacroRegion] = useState<MacroRegionId>(() =>
    parseMacroRegionParam(initialParams.get('region')),
  );
  const [branchPairFilter, setBranchPairFilter] = useState<BranchPairFilter | null>(() =>
    parseBranchPairParam(initialParams.get('pair')),
  );
  const [auditUnlinkedMode, setAuditUnlinkedMode] = useState(false);
  const [onlyWithSyncLinks, setOnlyWithSyncLinks] = useState(false);
  const [syncLinkTypeFilter, setSyncLinkTypeFilter] = useState<SyncLinkTypeFilter>('all');

  const [cardDensity, setCardDensity] = useState<CardDensity>('detailed');
  const [timeScaleMode, setTimeScaleMode] = useState<TimeScaleMode>(() =>
    initialParams.get('scale') === 'proportional' ? 'proportional' : 'compact',
  );
  const [displayMode, setDisplayMode] = useState<TimelineDisplayMode>(() =>
    parseTimelineDisplayModeParam(initialParams.get('view')),
  );
  const [isEmbedMode, setIsEmbedMode] = useState<boolean>(() =>
    parseEmbedModeParam(initialParams.get('embed')),
  );
  const [focusedEventId, setFocusedEventId] = useState<string | null>(null);
  const [focusScope, setFocusScope] = useState<FocusScope>('sync_only');
  const [focusDepth, setFocusDepth] = useState<FocusDepth>(1);
  const [focusKeepWindow, setFocusKeepWindow] = useState(false);

  const restoreBranchSelection = useCallback((value: string | null) => {
    const selection = parseBranchSelection(value);
    if (selection.preset === 'none' && !Object.values(selection.overrides).some(Boolean)) {
      setFocusedEventId(null);
      setBranchPairFilter(null);
    }
    setBranchSelection(selection);
  }, []);

  const [highlightedJumpId, setHighlightedJumpId] = useState<string | null>(null);
  const [showEndNodes, setShowEndNodes] = useState(true);
  const [useLinePatterns, setUseLinePatterns] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('atlas-line-patterns-v1') === '1';
    } catch {
      return false;
    }
  });
  const stableToggleLinePatterns = useCallback(() => {
    setUseLinePatterns((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('atlas-line-patterns-v1', next ? '1' : '0');
      } catch {
        // ignore storage restrictions
      }
      return next;
    });
  }, []);
  const [isFiltersCollapsed, setIsFiltersCollapsed] = useState(true);
  const showOverlapMatrix = displayMode === 'bands';
  const [forceShowHiddenLinks, setForceShowHiddenLinks] = useState(false);
  const [dismissedHiddenLinks, setDismissedHiddenLinks] = useState(false);
  const [hoveredEventId, setHoveredEventId] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const manifestReady = manifest !== null;

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const {
    branches,
    rulers,
    enrichedEvents,
    coreEnrichedEvents,
    timelineBounds,
    personDossiers,
    personRawToKey,
    commandSearchIndex,
    isEngineReady,
    isEngineComputing,
    syncSecondaryIndexes,
  } = useTimelineEngineWorker({
    manifest,
    filesMap,
    campaignPacks,
    prebuiltSnapshot,
    entityRegistries,
    initialSecondaryRequest: {
      activeCampaignId: initialParams.get('campaign')?.trim() || null,
      computePersonIndex: isPersonIndexReady || initialModalNeedsPerson,
      computeSearchIndex: false,
    },
  });

  const expectedTotalBranches = useMemo(
    () => countExpectedLeafBranchesFromManifest(manifest),
    [manifest],
  );

  const resolvedActiveBranches = useMemo(
    () => resolveBranchSelection(branches, branchSelection),
    [branches, branchSelection],
  );

  const setActiveBranches = useCallback(
    (update: (mask: Record<string, boolean>) => Record<string, boolean>) => {
      setBranchSelection((previous) => updateBranchSelection(branches, previous, update));
    },
    [branches],
  );

  const isAllBranchesPresetActive =
    branchSelection.preset === 'all' && Object.keys(branchSelection.overrides).length === 0;

  const resolvedCollapsedParents = useMemo(
    () => mergeMissingCollapsedParents(collapsedParents, branches, isAllBranchesPresetActive),
    [collapsedParents, branches, isAllBranchesPresetActive],
  );

  useEffect(() => {
    if (branches.length === 0) return;

    const applyBranchSync = () => {
      setCollapsedParents((prev) =>
        mergeMissingCollapsedParents(prev, branches, isAllBranchesPresetActive),
      );
    };

    if (!hasInitializedBranchesRef.current) {
      hasInitializedBranchesRef.current = true;
      applyBranchSync();
    } else {
      startTransition(applyBranchSync);
    }
  }, [branches, isAllBranchesPresetActive]);

  const coreBranches = useMemo(() => getCoreBranches(branches), [branches]);

  const resolvedMacroEras = useMemo(
    () => (manifest ? resolveMacroEras(manifest.macroEras) : []),
    [manifest],
  );

  const {
    requestedYearFrom,
    requestedYearTo,
    setYearFrom,
    setYearTo,
    yearFrom,
    yearTo,
    exactDateRange,
    setExactDateRange,
    includeUndatedYearEvents,
    setIncludeUndatedYearEvents,
    zoomHistory,
    setZoomHistory,
    lastZoomStep,
    syncZoomStreamContext,
    handleYearRangeChange,
    handleExactDateRangeChange,
    handleRecordZoomCheckpoint,
    handleStepBackZoom,
    handleZoomByFactor,
    handleApplySpanPreset,
    handleShiftWindow,
  } = useZoomWindow({
    initialParams,
    timelineBounds,
    isFullyHydrated,
    focusedEventId,
    focusKeepWindow,
    setFocusKeepWindow,
    setSelectedEra,
    setSelectedReign,
  });

  const closeAllModalsRef = useRef<() => void>(() => undefined);

  const {
    activeCampaignId,
    campaignEnabledBranchIds,
    setCampaignEnabledBranchIds,
    includeAtlasContext,
    setIncludeAtlasContext,
    tracedChainFilter,
    pendingChainSpec,
    setTracedChainFilter,
    activeCampaignPack,
    activeCampaignBranches,
    handlePopCampaignFromUrl,
    handleOpenCampaign,
    handleExitCampaign,
    handleToggleAtlasContext,
    handleApplyTracedChain,
    handleClearTracedChain,
    handlePopTracedChainFromUrl,
    handleToggleCampaignBranch,
    handleEnableAllCampaignBranches,
    resetCampaignSessionState,
  } = useCampaignSession({
    initialParams,
    manifestReady,
    campaignPacks,
    branches,
    enrichedEvents,
    loadedCampaignIds,
    failedCampaignIds,
    loadingCampaignId,
    loadCampaignPack,
    ensureAllModulesLoaded,
    requestedYearFrom,
    requestedYearTo,
    setYearFrom,
    setYearTo,
    setExactDateRange,
    setIncludeUndatedYearEvents,
    setZoomHistory,
    branchSelection,
    setBranchSelection,
    collapsedParents,
    setCollapsedParents,
    selectedEra,
    setSelectedEra,
    selectedReign,
    setSelectedReign,
    searchQuery,
    setSearchQuery,
    selectedPersonKey,
    setSelectedPersonKey,
    selectedSyncTag,
    setSelectedSyncTag,
    selectedMacroRegion,
    setSelectedMacroRegion,
    branchPairFilter,
    setBranchPairFilter,
    onlyWithSyncLinks,
    setOnlyWithSyncLinks,
    syncLinkTypeFilter,
    setSyncLinkTypeFilter,
    auditUnlinkedMode,
    setAuditUnlinkedMode,
    setFocusedEventId,
    setHighlightedJumpId,
    onCloseAllModals: () => closeAllModalsRef.current(),
    showToast,
  });

  const effectiveNavBounds = useMemo(
    () => resolveCampaignNavigationBounds(activeCampaignPack, timelineBounds),
    [activeCampaignPack, timelineBounds],
  );

  // Strict campaign isolation (ADR-008, ADR-018): outside active Campaign Mode, person dossiers and Ctrl+K search
  // operate strictly on coreEnrichedEvents so visiting and leaving a campaign never mutates main atlas counts.
  const eventsForPersonAndSearchScope = activeCampaignPack ? enrichedEvents : coreEnrichedEvents;

  const shouldComputePersonIndex =
    isPersonIndexReady ||
    modalNeedsPersonIndex ||
    searchQuery.trim().length >= 2 ||
    selectedPersonKey !== null;

  const {
    activeModal,
    setActiveModal,
    modalHistory,
    isCommandPaletteOpen,
    setIsCommandPaletteOpen,
    activeCardId,
    activeRulerModalId,
    activePersonModalKey,
    activeEraModalId,
    activeWindowModalRange,
    activeCardObj,
    activeRulerObj,
    activeEraObj,
    activePersonObj,
    activeWindowRange,
    activeComparePair,
    activeTracerEvent,
    activeDocumentTitle,
    handlePopModalFromUrl,
    handleCloseAllModals,
    handleModalNavigateBack,
    handleOpenCardModal,
    handleOpenCampaignCatalogModal,
    handleOpenCausalTracer,
    handleOpenPeriodModal,
    handleOpenEraModal,
    handleOpenPersonModal,
    handleOpenWindowModal,
    handleOpenCompareModal,
    handleCompareWithRuler,
    handleCompareWithEra,
    handleCompareWithWindow,
  } = useModalNavigation({
    initialParams,
    manifest,
    enrichedEvents,
    eventsForPersonScope: eventsForPersonAndSearchScope,
    rulers,
    resolvedMacroEras,
    personDossiers,
    personRawToKey,
    isPersonIndexReady,
    setIsPersonIndexReady,
    timelineBounds,
    isFullyHydrated,
    focusedEventId,
    setFocusedEventId,
    ensureAllModulesLoaded,
  });

  closeAllModalsRef.current = handleCloseAllModals;

  useEffect(() => {
    syncSecondaryIndexes({
      activeCampaignId,
      computePersonIndex: shouldComputePersonIndex,
      computeSearchIndex: isCommandPaletteOpen,
    });
  }, [syncSecondaryIndexes, activeCampaignId, shouldComputePersonIndex, isCommandPaletteOpen]);

  useEffect(() => {
    const needsIndex = activeModal.type !== 'NONE' || isCommandPaletteOpen;
    if (needsIndex && !modalNeedsPersonIndex) {
      setModalNeedsPersonIndex(true);
    }
  }, [activeModal.type, isCommandPaletteOpen, modalNeedsPersonIndex]);

  useEffect(() => {
    if (
      manifestReady &&
      (searchQuery.trim() ||
        selectedPersonKey ||
        selectedSyncTag !== null ||
        branchPairFilter !== null ||
        tracedChainFilter !== null ||
        activeModal.type !== 'NONE' ||
        isCommandPaletteOpen)
    ) {
      void ensureAllModulesLoaded({ priority: true });
    }
  }, [
    manifestReady,
    searchQuery,
    selectedPersonKey,
    selectedSyncTag,
    branchPairFilter,
    tracedChainFilter,
    activeModal.type,
    isCommandPaletteOpen,
    ensureAllModulesLoaded,
  ]);

  // Автоматическая подгрузка пакета кампании при открытии карточки/трассировщика узла кампании без ?campaign=
  useEffect(() => {
    if (!manifestReady) return;
    const targetEventId =
      activeModal.type === 'CARD'
        ? activeModal.cardId
        : activeModal.type === 'TRACER'
          ? activeModal.eventId
          : null;
    if (!targetEventId || enrichedEvents.some((e) => e.id === targetEventId)) return;
    const matchingPack = campaignPacks.find(
      (pack) =>
        targetEventId.startsWith(`${pack.id}-`) &&
        !loadedCampaignIds.includes(pack.id) &&
        !failedCampaignIds.includes(pack.id) &&
        loadingCampaignId !== pack.id,
    );
    if (matchingPack) {
      void loadCampaignPack(matchingPack.id);
    }
  }, [
    manifestReady,
    activeModal,
    enrichedEvents,
    campaignPacks,
    loadedCampaignIds,
    failedCampaignIds,
    loadingCampaignId,
    loadCampaignPack,
  ]);

  // Фоновая предзагрузка чанков модальных окон во время простоя браузера (после завершения фоновой гидратации веток)
  useEffect(() => {
    if (loading || loadError || !manifest || !isFullyHydrated) return;
    let cancelled = false;
    const loaders = [
      loadCardDetailModal,
      loadPeriodSummaryModal,
      loadPersonDossierModal,
      loadEraSummaryModal,
      loadWindowSummaryModal,
      loadComparePeriodsModal,
      loadCampaignCatalogModal,
      loadCommandPaletteModal,
      loadOverlapMapSection,
    ];
    const timers: number[] = [];
    const idleIds: number[] = [];
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    const scheduleStep = (index: number) => {
      if (cancelled || index >= loaders.length) return;
      const run = () => {
        if (cancelled) return;
        void loaders[index]().catch(() => {
          // Ошибка фонового prefetch не критична: lazyWithRetry подгрузит чанк по клику
        });
        const nextTimer = window.setTimeout(() => scheduleStep(index + 1), 180);
        timers.push(nextTimer);
      };
      if (typeof win.requestIdleCallback === 'function') {
        const id = win.requestIdleCallback(run, { timeout: 2500 });
        idleIds.push(id);
      } else {
        const id = window.setTimeout(run, 350 + index * 220);
        timers.push(id);
      }
    };

    const initialDelay = window.setTimeout(() => scheduleStep(0), 600);
    timers.push(initialDelay);

    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
      if (typeof win.cancelIdleCallback === 'function') {
        idleIds.forEach((id) => win.cancelIdleCallback!(id));
      }
    };
  }, [loading, loadError, manifest, isFullyHydrated]);

  // Отложенная сборка индекса персон после первого рендера ленты
  useEffect(() => {
    if (loading || !manifest || isPersonIndexReady) return;
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    const trigger = () => {
      startTransition(() => {
        setIsPersonIndexReady(true);
      });
    };
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(trigger, { timeout: 900 });
      return () => win.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(trigger, 160);
    return () => window.clearTimeout(timer);
  }, [loading, manifest, isPersonIndexReady]);

  const handleRequestAllBranches = useCallback(() => {
    void ensureAllModulesLoaded({ priority: true });
  }, [ensureAllModulesLoaded]);

  useEffect(() => {
    if (!highlightedJumpId) return;
    const timer = window.setTimeout(() => setHighlightedJumpId(null), 2600);
    return () => window.clearTimeout(timer);
  }, [highlightedJumpId]);

  useEffect(() => {
    if (!isEmbedMode) return;
    document.documentElement.style.setProperty('--top-bar-height', '0px');
  }, [isEmbedMode]);

  useTimelineUrlSync({
    yearFrom: requestedYearFrom,
    yearTo: requestedYearTo,
    exactDateRange,
    searchQuery,
    selectedMacroRegion,
    selectedSyncTag,
    branchPairFilter,
    tracedChainFilter: tracedChainFilter ?? pendingChainSpec,
    displayMode,
    isEmbedMode,
    activeCampaignId,
    activeDocumentTitle,
    activeCardId,
    activeRulerModalId,
    activePersonModalKey,
    activeEraModalId,
    activeWindowModalRange,
    activeComparePair,
    branchSelection,
    setYearFrom,
    setYearTo,
    setExactDateRange,
    setSearchQuery,
    setSelectedMacroRegion,
    setSelectedSyncTag,
    setBranchPairFilter,
    setDisplayMode,
    setIsEmbedMode,
    restoreBranchSelection,
    onPopCampaignFromUrl: handlePopCampaignFromUrl,
    onPopTracedChainFromUrl: handlePopTracedChainFromUrl,
    onPopModalFromUrl: handlePopModalFromUrl,
  });

  const selectedPersonDossier = useMemo(
    () => (selectedPersonKey ? (personDossiers.get(selectedPersonKey) ?? null) : null),
    [selectedPersonKey, personDossiers],
  );

  // Изоляция устаревших ID при удалении файлов веток или правителей
  // (не сбрасывает модалки при сетевой ошибке догрузки или ожидании on_demand-пакета кампании)
  useEffect(() => {
    if (
      !manifest ||
      !isFullyHydrated ||
      isHydrating ||
      !isEngineReady ||
      isEngineComputing ||
      loadingCampaignId !== null ||
      partialLoadWarning !== null ||
      failedCampaignIds.length > 0 ||
      (activeCampaignId !== null && !loadedCampaignIds.includes(activeCampaignId))
    ) {
      return;
    }

    const isPendingCampaignCard = (eventId: string) =>
      campaignPacks.some(
        (pack) => eventId.startsWith(`${pack.id}-`) && !loadedCampaignIds.includes(pack.id),
      );

    if (selectedReign !== 'ALL' && !rulers.some((r) => r.id === selectedReign)) {
      setSelectedReign('ALL');
    }
    if (
      focusedEventId &&
      !isPendingCampaignCard(focusedEventId) &&
      !enrichedEvents.some((e) => e.id === focusedEventId)
    ) {
      setFocusedEventId(null);
    }
    if (
      activeModal.type === 'CARD' &&
      !isPendingCampaignCard(activeModal.cardId) &&
      !enrichedEvents.some((e) => e.id === activeModal.cardId)
    ) {
      setActiveModal({ type: 'NONE' });
    }
    if (
      activeModal.type === 'TRACER' &&
      !isPendingCampaignCard(activeModal.eventId) &&
      !enrichedEvents.some((e) => e.id === activeModal.eventId)
    ) {
      setActiveModal({ type: 'NONE' });
    }
    if (activeModal.type === 'REIGN' && !rulers.some((r) => r.id === activeModal.rulerId)) {
      setActiveModal({ type: 'NONE' });
    }
    if (
      shouldComputePersonIndex &&
      activeModal.type === 'PERSON' &&
      !personDossiers.has(activeModal.personKey)
    ) {
      setActiveModal({ type: 'NONE' });
    }
    if (
      activeModal.type === 'ERA' &&
      !manifest.macroEras.some((e) => e.id === activeModal.eraId)
    ) {
      setActiveModal({ type: 'NONE' });
    }
    if (shouldComputePersonIndex && selectedPersonKey && !personDossiers.has(selectedPersonKey)) {
      setSelectedPersonKey(null);
    }
  }, [
    manifest,
    isFullyHydrated,
    isHydrating,
    loadingCampaignId,
    partialLoadWarning,
    failedCampaignIds,
    activeCampaignId,
    loadedCampaignIds,
    campaignPacks,
    shouldComputePersonIndex,
    rulers,
    enrichedEvents,
    personDossiers,
    selectedReign,
    focusedEventId,
    activeModal,
    selectedPersonKey,
    setActiveModal,
  ]);

  const syncTagOptions = useMemo(
    () =>
      manifest && (!isFiltersCollapsed || selectedSyncTag !== null)
        ? buildSyncTagIndex(eventsForPersonAndSearchScope, rulers, manifest.macroEras)
        : EMPTY_SYNC_TAG_OPTIONS,
    [manifest, isFiltersCollapsed, selectedSyncTag, eventsForPersonAndSearchScope, rulers],
  );

  const thematicLeafBranches = useMemo(
    () =>
      getLeafBranches(
        activeCampaignPack ? [...coreBranches, ...activeCampaignBranches] : coreBranches,
      ),
    [coreBranches, activeCampaignBranches, activeCampaignPack],
  );

  const effectiveActiveBranches = useMemo(() => {
    if (activeCampaignPack) {
      return buildCampaignBranchMask(branches, activeCampaignPack, {
        enabledBranchIds: campaignEnabledBranchIds,
        includeRulers: true,
        includeAtlasContext,
      });
    }
    if (!branchPairFilter) return resolvedActiveBranches;
    const next: Record<string, boolean> = {};
    branches.forEach((b) => {
      if (b.isGroup) return;
      if (b.id === 'MAIN_RULERS') {
        next[b.id] = resolvedActiveBranches.MAIN_RULERS !== false;
      } else {
        next[b.id] = b.id === branchPairFilter.branchA || b.id === branchPairFilter.branchB;
      }
    });
    return next;
  }, [
    activeCampaignPack,
    campaignEnabledBranchIds,
    includeAtlasContext,
    resolvedActiveBranches,
    branchPairFilter,
    branches,
  ]);

  const visibleLanes = useMemo(
    () => getVisibleLanes(branches, effectiveActiveBranches, resolvedCollapsedParents),
    [branches, effectiveActiveBranches, resolvedCollapsedParents],
  );

  const overlapLanesCount = useMemo(() => {
    const eventLeaves = getLeafBranches(branches).filter(
      (b) => !b.isTimeAxis && effectiveActiveBranches[b.id],
    ).length;
    const rulersActive = effectiveActiveBranches.MAIN_RULERS !== false ? 1 : 0;
    return eventLeaves + rulersActive;
  }, [branches, effectiveActiveBranches]);

  const {
    stream,
    matchingEvents,
    matchingRulers,
    focusedEvent,
    effectiveYearFrom,
    effectiveYearTo,
    axisResolution,
    auditCandidateMap,
    focusDistanceMap,
    outOfWindowFocusCount,
    omittedYearOnlyCount,
  } = useMemo(() => {
    if (!manifest) {
      return {
        stream: [],
        matchingEvents: [],
        matchingRulers: [],
        focusedEvent: null,
        effectiveYearFrom: yearFrom,
        effectiveYearTo: yearTo,
        axisResolution: 'year' as const,
        auditCandidateMap: new Map(),
        focusDistanceMap: new Map<string, number>(),
        outOfWindowFocusCount: 0,
        omittedYearOnlyCount: 0,
      };
    }
    return buildUnifiedTimelineStream(enrichedEvents, rulers, manifest, branches, {
      activeBranches: effectiveActiveBranches,
      yearFrom,
      yearTo,
      fromJdn: exactDateRange?.fromJdn,
      toJdn: exactDateRange?.toJdn,
      includeUndatedYearEvents,
      selectedEra,
      selectedReign,
      searchQuery,
      selectedPersonKey,
      selectedPersonEventIds: selectedPersonDossier?.eventIds ?? null,
      selectedSyncTag,
      selectedMacroRegion,
      branchPairFilter,
      auditUnlinkedMode: isAuditDebugEnabled && auditUnlinkedMode,
      computeAuditMap: isAuditDebugEnabled,
      onlyWithSyncLinks,
      syncLinkTypeFilter,
      focusedEventId,
      focusScope,
      focusDepth,
      focusKeepWindow,
      tracedChainEventIds: tracedChainFilter?.eventIds ?? null,
      tracedChainRootId: tracedChainFilter?.rootEventId ?? null,
      showEndNodes,
      showOverlapMatrix,
    });
  }, [
    manifest,
    enrichedEvents,
    rulers,
    branches,
    effectiveActiveBranches,
    yearFrom,
    yearTo,
    exactDateRange,
    includeUndatedYearEvents,
    selectedEra,
    selectedReign,
    searchQuery,
    selectedPersonKey,
    selectedPersonDossier,
    selectedSyncTag,
    selectedMacroRegion,
    branchPairFilter,
    isAuditDebugEnabled,
    auditUnlinkedMode,
    onlyWithSyncLinks,
    syncLinkTypeFilter,
    focusedEventId,
    focusScope,
    focusDepth,
    focusKeepWindow,
    tracedChainFilter,
    showEndNodes,
    showOverlapMatrix,
  ]);

  syncZoomStreamContext({
    effectiveYearFrom,
    effectiveYearTo,
    effectiveNavBounds,
    matchingEvents,
    branches,
  });

  const macroRegionCounts = useMemo(() => {
    const inWindow = enrichedEvents.filter((ev) => {
      if (!isEventBranchActive(ev, effectiveActiveBranches)) return false;
      const effStart = getEventEffectiveStartYear(ev, branches);
      const effEnd = getEventEffectiveEndYear(ev, branches);
      return intersectsTimeWindow(effStart, effEnd, effectiveYearFrom, effectiveYearTo);
    });
    return computeMacroRegionCounts(inWindow);
  }, [enrichedEvents, effectiveActiveBranches, branches, effectiveYearFrom, effectiveYearTo]);

  const windowLinksVisibility = useMemo(
    () => getWindowLinksVisibilitySummary(matchingEvents, effectiveActiveBranches, branches),
    [matchingEvents, effectiveActiveBranches, branches],
  );

  const displayLanes = useMemo(() => {
    if (!focusedEvent && !tracedChainFilter) return visibleLanes;
    const laneIds = new Set(visibleLanes.map((l) => l.id));
    const extras: BranchDefinition[] = [];
    matchingEvents.forEach((ev) => {
      const b = resolveEventBranch(ev, branches, resolvedCollapsedParents);
      if (!laneIds.has(b.id)) {
        laneIds.add(b.id);
        extras.push(b);
      }
    });
    return extras.length > 0 ? [...visibleLanes, ...extras] : visibleLanes;
  }, [
    focusedEvent,
    tracedChainFilter,
    visibleLanes,
    matchingEvents,
    branches,
    resolvedCollapsedParents,
  ]);

  const branchControls = useMemo(() => {
    const byBranchCount: Record<string, number> = {};
    enrichedEvents.forEach((ev) => {
      if (!doesEventMatchMacroRegion(ev, selectedMacroRegion)) return;
      const effStart = getEventEffectiveStartYear(ev, branches);
      const effEnd = getEventEffectiveEndYear(ev, branches);
      if (intersectsTimeWindow(effStart, effEnd, effectiveYearFrom, effectiveYearTo)) {
        byBranchCount[ev.task] = (byBranchCount[ev.task] || 0) + 1;
      }
    });

    return branches.map((b) => {
      if (b.id === 'MAIN_RULERS') {
        return { ...b, count: matchingRulers.length };
      }
      const descendants = getDescendantBranchIds(b.id, branches);
      if (descendants.length > 0) {
        const ownCount = b.isGroup ? 0 : (byBranchCount[b.id] || 0);
        const childSum = descendants.reduce((acc, dId) => acc + (byBranchCount[dId] || 0), 0);
        return { ...b, count: ownCount + childSum };
      }
      return { ...b, count: byBranchCount[b.id] || 0 };
    });
  }, [
    branches,
    enrichedEvents,
    matchingRulers.length,
    effectiveYearFrom,
    effectiveYearTo,
    selectedMacroRegion,
  ]);

  const handleSelectCommandItem = (item: CommandSearchItem) => {
    switch (item.category) {
      case 'eras':
        handleOpenEraModal(item.targetId);
        break;
      case 'rulers':
        handleOpenPeriodModal(item.targetId);
        break;
      case 'events':
        handleOpenCardModal(item.targetId);
        break;
      case 'people':
        handleOpenPersonModal(item.targetId);
        break;
      case 'campaigns':
        handleOpenCampaign(item.targetId);
        break;
    }
  };

  const handleOpenCompareFromHeader = useCallback(() => {
    const peter = rulers.find((r) => /п[её]тр\s+i\b/i.test(r.shortRuler));
    const alex2 = rulers.find((r) => /александр\s+ii\b/i.test(r.shortRuler));
    if (selectedReign !== 'ALL') {
      const curRuler = rulers.find((r) => r.id === selectedReign);
      const other =
        (peter && peter.id !== selectedReign ? peter : undefined) ??
        rulers.find((r) => r.id !== selectedReign) ??
        curRuler;
      if (curRuler && other) {
        handleOpenCompareModal({
          left: { kind: 'ruler', rulerId: curRuler.id },
          right: { kind: 'ruler', rulerId: other.id },
        });
        return;
      }
    }
    if (peter && alex2) {
      handleOpenCompareModal({
        left: { kind: 'ruler', rulerId: peter.id },
        right: { kind: 'ruler', rulerId: alex2.id },
      });
      return;
    }
    if (rulers.length >= 2) {
      handleOpenCompareModal({
        left: { kind: 'ruler', rulerId: rulers[0].id },
        right: { kind: 'ruler', rulerId: rulers[1].id },
      });
      return;
    }
    handleOpenCompareModal({
      left: { kind: 'window', from: effectiveYearFrom, to: effectiveYearTo },
      right: { kind: 'window', from: timelineBounds.minYear, to: timelineBounds.maxYear },
    });
  }, [
    rulers,
    selectedReign,
    effectiveYearFrom,
    effectiveYearTo,
    timelineBounds.minYear,
    timelineBounds.maxYear,
    handleOpenCompareModal,
  ]);

  const handleFilterTimelineByPerson = useCallback(
    (personKey: string) => {
      const dossier = personDossiers.get(personKey);
      if (!dossier) return;
      setFocusedEventId(null);
      setSelectedEra('ALL');
      setSelectedReign('ALL');
      setSearchQuery('');
      setSelectedPersonKey(personKey);
      setYearFrom(effectiveNavBounds.minYear);
      setYearTo(effectiveNavBounds.maxYear);

      setActiveBranches((prev) => {
        const next = { ...prev };
        dossier.events.forEach((ev) => {
          next[ev.task] = true;
        });
        return next;
      });

      setCollapsedParents((prev) => {
        const next = { ...prev };
        dossier.events.forEach((ev) => {
          let cur: BranchDefinition | undefined = branches.find((b) => b.id === ev.task);
          while (cur?.parentBranchId) {
            next[cur.parentBranchId] = false;
            cur = branches.find((item) => item.id === cur!.parentBranchId);
          }
        });
        return next;
      });

      setIsFiltersCollapsed(false);
      showToast(
        `Таймлайн отфильтрован по персоне: ${dossier.displayName} (событий: ${dossier.events.length})`,
      );
    },
    [
      personDossiers,
      effectiveNavBounds.minYear,
      effectiveNavBounds.maxYear,
      branches,
      showToast,
      setActiveBranches,
      setYearFrom,
      setYearTo,
    ],
  );

  function handleSelectEra(eraId: string) {
    if (eraId === 'ALL') {
      setSelectedEra('ALL');
      setSelectedReign('ALL');
      handleYearRangeChange(timelineBounds.minYear, timelineBounds.maxYear);
      return;
    }
    const targetEra = resolvedMacroEras.find((e) => e.id === eraId);
    const hasEraItems =
      targetEra &&
      (enrichedEvents.some((ev) =>
        doesIntervalBelongToEra(ev.startYear, ev.endYear, ev.eraId, targetEra),
      ) ||
        rulers.some((r) => doesIntervalBelongToEra(r.startYear, r.endYear, r.eraId, targetEra)));

    if (targetEra && targetEra.endYear < timelineBounds.minYear && !hasEraItems) {
      handleOpenEraModal(targetEra.id);
      return;
    }
    setSelectedEra(eraId);
    setSelectedReign('ALL');
    if (targetEra) {
      handleYearRangeChange(
        Math.max(timelineBounds.minYear, targetEra.startYear),
        Math.min(timelineBounds.maxYear, targetEra.endYear),
      );
    } else {
      handleYearRangeChange(timelineBounds.minYear, timelineBounds.maxYear);
    }
  }

  function handleSelectReign(rulerId: string) {
    const normalized = !rulerId || rulerId === 'ALL' ? 'ALL' : rulerId;
    setSelectedReign(normalized);
    if (normalized !== 'ALL') {
      setSelectedEra('ALL');
      const r = rulers.find((item) => item.id === normalized);
      if (r) handleYearRangeChange(r.startYear, r.endYear);
    } else {
      handleYearRangeChange(timelineBounds.minYear, timelineBounds.maxYear);
    }
  }

  function handleResetFiltersOnly() {
    setSelectedEra('ALL');
    setSelectedReign('ALL');
    setSearchQuery('');
    setSelectedPersonKey(null);
    setSelectedSyncTag(null);
    setSelectedMacroRegion('all');
    setBranchPairFilter(null);
    setAuditUnlinkedMode(false);
    setOnlyWithSyncLinks(false);
    setSyncLinkTypeFilter('all');
    setFocusedEventId(null);
    setTracedChainFilter(null);
    setForceShowHiddenLinks(false);
    setDismissedHiddenLinks(false);
    setZoomHistory([]);
    setExactDateRange(null);
    setIncludeUndatedYearEvents(false);
    if (activeCampaignPack) {
      setYearFrom(activeCampaignPack.yearFrom);
      setYearTo(activeCampaignPack.yearTo);
    } else {
      setYearFrom(undefined);
      setYearTo(undefined);
    }
  }

  function handleToggleOnlySynced() {
    setOnlyWithSyncLinks((prev) => {
      const next = !prev;
      if (!next) {
        setSyncLinkTypeFilter('all');
      }
      return next;
    });
  }

  function handleChangeSyncLinkTypeFilter(nextType: SyncLinkTypeFilter) {
    setSyncLinkTypeFilter(nextType);
    if (nextType !== 'all') {
      setOnlyWithSyncLinks(true);
    }
  }

  function handleSelectSyncTag(tag: string | null) {
    setSelectedSyncTag(tag);
    if (!tag) return;
    const option = syncTagOptions.find((o) => o.tag === tag);
    if (option) {
      const hiddenBranches = option.branchIds.filter((id) => resolvedActiveBranches[id] === false);
      if (hiddenBranches.length > 0) {
        handleRevealBranches(hiddenBranches);
      }
      showToast(`Фильтр по сюжету: «${option.label}» (событий: ${option.eventCount})`);
    }
  }

  function handleChangeBranchPair(pair: BranchPairFilter | null) {
    setBranchPairFilter(pair);
    if (!pair) return;
    handleRevealBranches([pair.branchA, pair.branchB]);
  }

  function handleOpenCampaignTracer() {
    if (!activeCampaignPack) return;
    const defaultRoot =
      (focusedEventId && enrichedEvents.some((e) => e.id === focusedEventId)
        ? focusedEventId
        : null) ||
      matchingEvents.find((e) => e.campaignPackId === activeCampaignPack.id)?.id ||
      enrichedEvents.find((e) => e.campaignPackId === activeCampaignPack.id)?.id ||
      activeCampaignPack.parentEventId;
    if (defaultRoot) {
      handleOpenCausalTracer(defaultRoot);
    }
  }

  function handleResetAll() {
    resetCampaignSessionState();
    handleResetFiltersOnly();
    const nextCollapsed: Record<string, boolean> = {};
    branches.forEach((b) => {
      if (b.defaultCollapsedOnTimeline) {
        nextCollapsed[b.id] = true;
      }
    });
    setBranchSelection({ preset: 'overview', overrides: {} });
    setCollapsedParents(nextCollapsed);
  }

  function handleToggleFocusEvent(eventId: string) {
    setFocusedEventId((prev) => {
      const next = prev === eventId ? null : eventId;
      if (next) {
        const ev = enrichedEvents.find((e) => e.id === next);
        if (ev) {
          showToast(`Режим фокуса связей: «${ev.title}». Нажмите Esc для возврата.`);
        }
      }
      return next;
    });
  }

  function handleJumpToEvent(targetEventId: string) {
    const target = enrichedEvents.find((e) => e.id === targetEventId);
    if (!target) return;

    const adjustments: string[] = [];

    if (target.campaignPackId && activeCampaignId !== target.campaignPackId) {
      handleOpenCampaign(target.campaignPackId);
      setHighlightedJumpId(target.id);
      return;
    }

    if (activeCampaignPack && !target.campaignPackId && !includeAtlasContext) {
      setIncludeAtlasContext(true);
      adjustments.push('включён контекст атласа');
    } else if (!isEventBranchActive(target, effectiveActiveBranches)) {
      if (activeCampaignPack && target.campaignPackId === activeCampaignPack.id) {
        setCampaignEnabledBranchIds((prev) => {
          if (!prev) return null;
          if (prev.includes(target.task)) return prev;
          const next = [...prev, target.task];
          return next.length >= activeCampaignPack.branchIds.length ? null : next;
        });
      } else {
        setActiveBranches((prev) => ({
          ...prev,
          [target.task]: true,
        }));
      }
      const branch = branches.find((b) => b.id === target.task);
      if (branch?.parentBranchId) {
        setCollapsedParents((prev) => {
          const updated = { ...mergeMissingCollapsedParents(prev, branches) };
          let cur: BranchDefinition | undefined = branch;
          while (cur?.parentBranchId) {
            updated[cur.parentBranchId] = false;
            cur = branches.find((item) => item.id === cur!.parentBranchId);
          }
          return updated;
        });
      }
      adjustments.push('включена ветка');
    }

    if (tracedChainFilter && !tracedChainFilter.eventIds.has(target.id)) {
      setTracedChainFilter(null);
      adjustments.push('снята изоляция цепочки');
    }

    if (exactDateRange) {
      const targetBounds = getEventJdnBounds(target, branches);
      if (
        targetBounds.endJdn < exactDateRange.fromJdn ||
        targetBounds.startJdn > exactDateRange.toJdn
      ) {
        const nextFrom = Math.min(yearFrom, target.startYear);
        const nextTo = Math.max(yearTo, target.endYear);
        handleYearRangeChange(nextFrom, nextTo);
        adjustments.push(`окно расширено до ${nextFrom}–${nextTo}`);
      }
    } else if (target.endYear < yearFrom || target.startYear > yearTo) {
      const nextFrom = Math.min(yearFrom, target.startYear);
      const nextTo = Math.max(yearTo, target.endYear);
      handleYearRangeChange(nextFrom, nextTo);
      adjustments.push(`окно расширено до ${nextFrom}–${nextTo}`);
    }

    if (selectedEra !== 'ALL' && target.eraId !== selectedEra) {
      setSelectedEra('ALL');
    }
    if (selectedReign !== 'ALL' && !target.overlappingRulers.some((r) => r.id === selectedReign)) {
      setSelectedReign('ALL');
    }
    if (searchQuery.trim() !== '') setSearchQuery('');
    if (!matchingEvents.some((event) => event.id === target.id)) {
      setBranchPairFilter(null);
      setSelectedPersonKey(null);
      setSelectedSyncTag(null);
      setAuditUnlinkedMode(false);
      setOnlyWithSyncLinks(false);
      if (!doesEventMatchMacroRegion(target, selectedMacroRegion)) setSelectedMacroRegion('all');
    }

    if (focusedEventId && !matchingEvents.some((e) => e.id === target.id)) {
      setFocusedEventId(null);
      adjustments.push('снят фокус');
    }

    setHighlightedJumpId(target.id);
    if (adjustments.length > 0) {
      showToast(`Переход к «${target.title}» (${adjustments.join(', ')}).`);
    } else {
      showToast(`Переход к событию: «${target.title}».`);
    }
  }

  function handleJumpToRuler(rulerId: string) {
    const target = rulers.find((r) => r.id === rulerId);
    if (!target) return;

    const adjustments: string[] = [];

    if (resolvedActiveBranches.MAIN_RULERS === false) {
      setActiveBranches((prev) => ({
        ...prev,
        MAIN_RULERS: true,
      }));
      adjustments.push('включена ветка правителей');
    }

    if (target.endYear < effectiveYearFrom || target.startYear > effectiveYearTo) {
      const nextFrom = Math.min(effectiveYearFrom, target.startYear);
      const nextTo = Math.max(effectiveYearTo, target.endYear);
      handleYearRangeChange(nextFrom, nextTo);
      adjustments.push(`окно расширено до ${nextFrom}–${nextTo}`);
    }

    if (selectedEra !== 'ALL' && target.eraId !== selectedEra) {
      setSelectedEra('ALL');
    }
    if (selectedReign !== 'ALL' && selectedReign !== target.id) {
      setSelectedReign('ALL');
    }
    if (searchQuery.trim() !== '') {
      setSearchQuery('');
    }
    if (focusedEventId) {
      setFocusedEventId(null);
      adjustments.push('снят фокус связей');
    }

    setHighlightedJumpId(target.id);
    if (adjustments.length > 0) {
      showToast(`Переход к правлению: «${target.ruler}» (${adjustments.join(', ')}).`);
    } else {
      showToast(`Переход к правлению: «${target.ruler}» (${target.reignPeriod}).`);
    }

    window.setTimeout(() => {
      const el = document.getElementById(target.id);
      if (el) {
        el.scrollIntoView({ behavior: getPreferredScrollBehavior(), block: 'center' });
      }
    }, 80);
  }

  function handleToggleBranch(branchId: string) {
    const target = branches.find((b) => b.id === branchId);
    if (!target) return;

    preserveViewportScrollAnchor(() => {
      const descendants = getDescendantBranchIds(branchId, branches);
      if (descendants.length > 0) {
        const currentlyActive = isBranchOrDescendantActive(target, branches, resolvedActiveBranches);
        const nextEnable = !currentlyActive;
        setActiveBranches((prev) => {
          const next = { ...prev };
          if (!target.isGroup) {
            next[target.id] = nextEnable;
          }
          descendants.forEach((dId) => {
            const d = branches.find((item) => item.id === dId);
            if (d && !d.isGroup) {
              next[dId] = nextEnable;
            }
          });
          return next;
        });
        return;
      }

      setActiveBranches((prev) => {
        const base = prev;
        return {
          ...base,
          [branchId]: base[branchId] === false,
        };
      });
    });
  }

  function handleRevealBranch(branchId: string) {
    const branch = branches.find((b) => b.id === branchId);
    preserveViewportScrollAnchor(() => {
      setActiveBranches((prev) => ({
        ...prev,
        [branchId]: true,
      }));
      if (branch?.parentBranchId) {
        setCollapsedParents((prev) => {
          const updated = { ...prev };
          let cur: BranchDefinition | undefined = branch;
          while (cur?.parentBranchId) {
            updated[cur.parentBranchId] = false;
            cur = branches.find((item) => item.id === cur!.parentBranchId);
          }
          return updated;
        });
      }
    });
    if (branch) {
      showToast(`Включена ветвь: «${branch.label}».`);
    }
  }

  function handleRevealBranches(branchIds: string[]) {
    if (branchIds.length === 0) return;
    preserveViewportScrollAnchor(() => {
      setActiveBranches((prev) => {
        const next = { ...prev };
        branchIds.forEach((id) => {
          next[id] = true;
        });
        return next;
      });
      setCollapsedParents((prev) => {
        const updated = { ...prev };
        branchIds.forEach((id) => {
          let cur: BranchDefinition | undefined = branches.find((b) => b.id === id);
          while (cur?.parentBranchId) {
            updated[cur.parentBranchId] = false;
            cur = branches.find((item) => item.id === cur!.parentBranchId);
          }
        });
        return updated;
      });
    });
    const labels = branchIds
      .map((id) => branches.find((b) => b.id === id)?.label || id)
      .slice(0, 3)
      .join(', ');
    const suffix = branchIds.length > 3 ? ` и ещё ${branchIds.length - 3}` : '';
    showToast(`Раскрыты связанные ветки (${branchIds.length}): ${labels}${suffix}.`);
  }

  function handleToggleBranchCategory(branchIds: string[], enable: boolean) {
    preserveViewportScrollAnchor(() => {
      setActiveBranches((prev) => ({
        ...prev,
        ...Object.fromEntries(branchIds.map((id) => [id, enable])),
      }));
    });
  }

  function handleApplyBranchPreset(presetId: BranchPresetId) {
    if (presetId !== 'overview' && presetId !== 'none' && !isFullyHydrated) {
      void ensureAllModulesLoaded({ priority: true });
    }
    preserveViewportScrollAnchor(() => {
      if (presetId === 'none') {
        setFocusedEventId(null);
        setBranchPairFilter(null);
      }
      if (presetId === 'all') {
        setCollapsedParents(collapseAllParentBranches(branches));
      }
      setBranchSelection({ preset: presetId, overrides: {} });
    });
  }

  function handleIsolateBranch(branchId: string) {
    preserveViewportScrollAnchor(() => {
      const target = branches.find((b) => b.id === branchId);
      const descendants = getDescendantBranchIds(branchId, branches);
      const keepSet = new Set<string>([branchId, ...descendants]);

      setBranchSelection({
        preset: 'none',
        overrides: Object.fromEntries([...keepSet].map((id) => [id, true])),
      });

      if (target?.parentBranchId) {
        setCollapsedParents((prev) => {
          const updated = { ...prev };
          let cur: BranchDefinition | undefined = target;
          while (cur?.parentBranchId) {
            updated[cur.parentBranchId] = false;
            cur = branches.find((item) => item.id === cur!.parentBranchId);
          }
          return updated;
        });
      }
    });
  }

  function handleQuickStartHotNode(preset: EpochSlicePreset) {
    setSelectedEra('ALL');
    setSelectedReign('ALL');
    setSearchQuery('');
    setSelectedPersonKey(null);
    setSelectedSyncTag(null);
    setSelectedMacroRegion('all');
    setBranchPairFilter(null);
    setAuditUnlinkedMode(false);
    setFocusedEventId(null);

    if (preset.ensureBranches && preset.ensureBranches.length > 0) {
      setActiveBranches((prev) => {
        const next = { ...prev };
        preset.ensureBranches!.forEach((id) => {
          next[id] = true;
        });
        return next;
      });
      setCollapsedParents((prev) => {
        const updated = { ...prev };
        preset.ensureBranches!.forEach((id) => {
          let cur: BranchDefinition | undefined = branches.find((b) => b.id === id);
          while (cur?.parentBranchId) {
            updated[cur.parentBranchId] = false;
            cur = branches.find((item) => item.id === cur!.parentBranchId);
          }
        });
        return updated;
      });
    }

    handleYearRangeChange(preset.from, preset.to, true);

    if (preset.anchorEventId) {
      const anchorId = preset.anchorEventId;
      setHighlightedJumpId(anchorId);
      showToast(`Поворотный узел: ${preset.label} — подсвечено ключевое событие и связи.`);
      window.setTimeout(() => {
        const el = document.getElementById(`row-${anchorId}`);
        if (el) {
          el.scrollIntoView({ behavior: getPreferredScrollBehavior(), block: 'center' });
        }
      }, 90);
    } else {
      showToast(`Выбран срез: ${preset.label}.`);
    }
  }

  function handleToggleCollapseParent(parentId: string) {
    if (!hasChildBranches(parentId, branches)) return;
    preserveViewportScrollAnchor(() => {
      setCollapsedParents((prev) => {
        const base = mergeMissingCollapsedParents(prev, branches);
        return {
          ...base,
          [parentId]: !base[parentId],
        };
      });
    });
  }

  function handleToggleFilters() {
    const willExpand = isFiltersCollapsed;
    if (willExpand) {
      setIsFiltersCollapsed(false);
      window.setTimeout(() => {
        const el = document.getElementById('filter-panel-console');
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.top < 54 || rect.top > window.innerHeight * 0.7) {
            el.scrollIntoView({ behavior: getPreferredScrollBehavior(), block: 'center' });
          }
        }
      }, 40);
      return;
    }
    preserveViewportScrollAnchor(() => {
      setIsFiltersCollapsed(true);
    });
  }

  useEffect(() => {
    setDismissedHiddenLinks(false);
  }, [
    effectiveYearFrom,
    effectiveYearTo,
    selectedEra,
    selectedReign,
    searchQuery,
    selectedPersonKey,
    selectedSyncTag,
    selectedMacroRegion,
    branchPairFilter,
    auditUnlinkedMode,
    onlyWithSyncLinks,
    syncLinkTypeFilter,
  ]);

  const activeAdvancedCount =
    (searchQuery.trim() ? 1 : 0) +
    (onlyWithSyncLinks || syncLinkTypeFilter !== 'all' ? 1 : 0) +
    (!activeCampaignPack && selectedSyncTag ? 1 : 0) +
    (!activeCampaignPack && selectedMacroRegion !== 'all' ? 1 : 0) +
    (!activeCampaignPack && branchPairFilter ? 1 : 0) +
    (isAuditDebugEnabled && auditUnlinkedMode ? 1 : 0);

  const isWindowNarrowedOrFiltered =
    effectiveYearFrom !== effectiveNavBounds.minYear ||
    effectiveYearTo !== effectiveNavBounds.maxYear ||
    (!activeCampaignPack && (selectedEra !== 'ALL' || selectedReign !== 'ALL')) ||
    searchQuery.trim() !== '' ||
    selectedPersonKey !== null ||
    activeAdvancedCount > 0 ||
    !isFiltersCollapsed;

  const shouldShowHiddenLinksNotice =
    forceShowHiddenLinks || (!dismissedHiddenLinks && isWindowNarrowedOrFiltered);

  const actionsRef = useRef({
    handleToggleBranch,
    handleToggleBranchCategory,
    handleApplyBranchPreset,
    handleIsolateBranch,
    handleToggleCollapseParent,
    handleSelectEra,
    handleJumpToRuler,
    handleSelectReign,
    handleYearRangeChange,
    handleExactDateRangeChange,
    handleStepBackZoom,
    handleZoomByFactor,
    handleShiftWindow,
    handleToggleFilters,
    handleQuickStartHotNode,
    handleToggleOnlySynced,
    handleChangeSyncLinkTypeFilter,
    handleSelectSyncTag,
    handleChangeBranchPair,
    handleResetFiltersOnly,
    handleApplySpanPreset,
    handleRecordZoomCheckpoint,
    handleToggleFocusEvent,
    handleRevealBranches,
    handleJumpToEvent,
    handleOpenCampaign,
    handleExitCampaign,
    activeCampaignPack,
    effectiveYearFrom,
    effectiveYearTo,
  });
  actionsRef.current = {
    handleToggleBranch,
    handleToggleBranchCategory,
    handleApplyBranchPreset,
    handleIsolateBranch,
    handleToggleCollapseParent,
    handleSelectEra,
    handleJumpToRuler,
    handleSelectReign,
    handleYearRangeChange,
    handleExactDateRangeChange,
    handleStepBackZoom,
    handleZoomByFactor,
    handleShiftWindow,
    handleToggleFilters,
    handleQuickStartHotNode,
    handleToggleOnlySynced,
    handleChangeSyncLinkTypeFilter,
    handleSelectSyncTag,
    handleChangeBranchPair,
    handleResetFiltersOnly,
    handleApplySpanPreset,
    handleRecordZoomCheckpoint,
    handleToggleFocusEvent,
    handleRevealBranches,
    handleJumpToEvent,
    handleOpenCampaign,
    handleExitCampaign,
    activeCampaignPack,
    effectiveYearFrom,
    effectiveYearTo,
  };

  const stableToggleBranch = useCallback((id: string) => actionsRef.current.handleToggleBranch(id), []);
  const stableToggleBranchCategory = useCallback(
    (ids: string[], enable: boolean) => actionsRef.current.handleToggleBranchCategory(ids, enable),
    [],
  );
  const stableApplyBranchPreset = useCallback(
    (presetId: BranchPresetId) => actionsRef.current.handleApplyBranchPreset(presetId),
    [],
  );
  const stableIsolateBranch = useCallback(
    (id: string) => actionsRef.current.handleIsolateBranch(id),
    [],
  );
  const stableToggleCollapseParent = useCallback(
    (id: string) => actionsRef.current.handleToggleCollapseParent(id),
    [],
  );
  const stableSelectEra = useCallback((id: string) => actionsRef.current.handleSelectEra(id), []);
  const stableJumpToRuler = useCallback((id: string) => actionsRef.current.handleJumpToRuler(id), []);
  const stableSelectReign = useCallback((id: string) => actionsRef.current.handleSelectReign(id), []);
  const stableSelectMacroRegionTop = useCallback((region: MacroRegionId) => {
    preserveViewportScrollAnchor(() => setSelectedMacroRegion(region));
  }, []);
  const stableSelectMacroRegionTimeline = useCallback(
    (region: MacroRegionId) => {
      preserveViewportScrollAnchor(() => setSelectedMacroRegion(region));
      if (region === 'all') {
        showToast('Фильтр по макрорегиону сброшен (показаны все регионы)');
      } else {
        showToast(`Фильтр по макрорегиону: «${getMacroRegionOption(region).label}»`);
      }
    },
    [showToast],
  );
  const stableYearRangeChange = useCallback(
    (fromVal: number, toVal: number, recordHistory = true) =>
      actionsRef.current.handleYearRangeChange(fromVal, toVal, recordHistory),
    [],
  );
  const stableSelectYearRangeResettingEra = useCallback(
    (fromVal: number, toVal: number, recordHistory = true) => {
      setSelectedEra('ALL');
      setSelectedReign('ALL');
      actionsRef.current.handleYearRangeChange(fromVal, toVal, recordHistory);
    },
    [],
  );
  const stableStepBackZoom = useCallback(() => actionsRef.current.handleStepBackZoom(), []);
  const stableZoomIn = useCallback(() => actionsRef.current.handleZoomByFactor(0.5), []);
  const stableZoomOut = useCallback(() => actionsRef.current.handleZoomByFactor(2), []);
  const stableShiftWindow = useCallback(
    (dir: -1 | 1) => actionsRef.current.handleShiftWindow(dir),
    [],
  );
  const stableChangeCardDensity = useCallback((density: CardDensity) => {
    preserveViewportScrollAnchor(() => setCardDensity(density));
  }, []);
  const stableChangeTimeScaleMode = useCallback((mode: TimeScaleMode) => {
    preserveViewportScrollAnchor(() => setTimeScaleMode(mode));
  }, []);
  const stableToggleShowEndNodes = useCallback(() => {
    preserveViewportScrollAnchor(() => setShowEndNodes((prev) => !prev));
  }, []);
  const stableResetTimeFilter = useCallback(() => {
    const activePack = actionsRef.current.activeCampaignPack;
    if (activePack) {
      setSelectedEra('ALL');
      setSelectedReign('ALL');
      actionsRef.current.handleYearRangeChange(activePack.yearFrom, activePack.yearTo);
      return;
    }
    actionsRef.current.handleSelectEra('ALL');
  }, []);
  const stableToggleFilters = useCallback(() => actionsRef.current.handleToggleFilters(), []);
  const stableRevealHiddenLinks = useCallback(() => {
    setDismissedHiddenLinks(false);
    setForceShowHiddenLinks(true);
    window.setTimeout(() => {
      const el = document.getElementById('hidden-links-notice');
      if (el) {
        el.scrollIntoView({ behavior: getPreferredScrollBehavior(), block: 'center' });
      }
    }, 40);
  }, []);
  const stableQuickStartHotNode = useCallback(
    (preset: EpochSlicePreset) => actionsRef.current.handleQuickStartHotNode(preset),
    [],
  );
  const stableToggleOnlySynced = useCallback(() => actionsRef.current.handleToggleOnlySynced(), []);
  const stableChangeSyncLinkTypeFilter = useCallback(
    (nextType: SyncLinkTypeFilter) => actionsRef.current.handleChangeSyncLinkTypeFilter(nextType),
    [],
  );
  const stableSelectSyncTag = useCallback(
    (tag: string | null) => actionsRef.current.handleSelectSyncTag(tag),
    [],
  );
  const stableChangeBranchPair = useCallback(
    (pair: BranchPairFilter | null) => actionsRef.current.handleChangeBranchPair(pair),
    [],
  );
  const stableToggleAuditUnlinkedMode = useCallback(() => {
    setAuditUnlinkedMode((prev) => !prev);
  }, []);
  const stableClearPersonFilter = useCallback(() => setSelectedPersonKey(null), []);
  const stableResetFiltersOnly = useCallback(() => actionsRef.current.handleResetFiltersOnly(), []);
  const stableSelectExactDateRange = useCallback(
    (fromJdn: number, toJdn: number, recordHistory = true) =>
      actionsRef.current.handleExactDateRangeChange(fromJdn, toJdn, recordHistory),
    [],
  );
  const stableToggleIncludeUndatedYearEvents = useCallback(() => {
    preserveViewportScrollAnchor(() => {
      setIncludeUndatedYearEvents((prev) => !prev);
    });
  }, [setIncludeUndatedYearEvents]);
  const stableApplySpanPreset = useCallback(
    (preset: SpanPreset, preferredAnchorJdn?: number) =>
      actionsRef.current.handleApplySpanPreset(preset, preferredAnchorJdn),
    [],
  );
  const stableRecordZoomCheckpoint = useCallback(
    () => actionsRef.current.handleRecordZoomCheckpoint(),
    [],
  );
  const stableToggleFocusKeepWindow = useCallback(() => {
    setFocusKeepWindow((prev) => !prev);
  }, []);
  const stableToggleFocusEvent = useCallback(
    (id: string) => actionsRef.current.handleToggleFocusEvent(id),
    [],
  );
  const stableExitFocusMode = useCallback(() => setFocusedEventId(null), []);
  const stableRevealBranches = useCallback(
    (ids: string[]) => actionsRef.current.handleRevealBranches(ids),
    [],
  );
  const stableJumpToEvent = useCallback((id: string) => actionsRef.current.handleJumpToEvent(id), []);
  const stableOpenCampaign = useCallback(
    (id: string) => actionsRef.current.handleOpenCampaign(id),
    [],
  );
  const stableExitCampaign = useCallback(() => actionsRef.current.handleExitCampaign(), []);

  const memoizedWindowRange = useMemo(
    () => ({ from: yearFrom, to: yearTo }),
    [yearFrom, yearTo],
  );

  // Глобальные быстрые клавиши 1 / 2 / 3 для переключения первичных холстов (строго вне полей ввода и модалок)
  useEffect(() => {
    function handleWorkspaceModeHotkey(e: KeyboardEvent) {
      const hasOpenModal =
        activeModal.type !== 'NONE' ||
        isCommandPaletteOpen ||
        Boolean(document.querySelector('[aria-modal="true"]'));
      const nextMode = resolveWorkspaceModeFromHotkey(e, hasOpenModal);
      if (!nextMode) return;
      e.preventDefault();
      setDisplayMode(nextMode);
    }
    window.addEventListener('keydown', handleWorkspaceModeHotkey);
    return () => window.removeEventListener('keydown', handleWorkspaceModeHotkey);
  }, [activeModal.type, isCommandPaletteOpen]);

  const renderBandsCanvas = useCallback(
    ({
      selectedEventId,
      selectedRulerId,
      onSelectEvent,
      onSelectRuler,
      onShowInGraph,
    }: BandsCanvasRenderContext) => (
      <Suspense
        fallback={
          <div className="bg-[#070d1b]/95 px-4 py-10 text-center text-xs font-mono text-slate-400">
            Загрузка синхронной карты полос…
          </div>
        }
      >
        <OverlapMapSection
          matchingEvents={matchingEvents}
          rulers={rulers}
          eras={manifest?.macroEras}
          branches={branches}
          activeBranches={effectiveActiveBranches}
          yearFrom={effectiveYearFrom}
          yearTo={effectiveYearTo}
          exactDateRange={exactDateRange}
          omittedYearOnlyCount={omittedYearOnlyCount}
          includeUndatedYearEvents={includeUndatedYearEvents}
          onToggleIncludeUndatedYearEvents={stableToggleIncludeUndatedYearEvents}
          minYear={effectiveNavBounds.minYear}
          maxYear={effectiveNavBounds.maxYear}
          hoveredEventId={hoveredEventId}
          selectedEventId={selectedEventId}
          selectedRulerId={selectedRulerId}
          onHoverEvent={setHoveredEventId}
          onSelectEvent={onSelectEvent}
          onSelectRuler={onSelectRuler}
          onShowInGraph={onShowInGraph}
          onOpenCardModal={handleOpenCardModal}
          onOpenPeriodModal={handleOpenPeriodModal}
          onOpenWindowModal={handleOpenWindowModal}
          onSelectYearRange={stableSelectYearRangeResettingEra}
          onSelectExactDateRange={stableSelectExactDateRange}
          zoomHistoryCount={zoomHistory.length}
          lastZoomStep={lastZoomStep}
          isExpanded
          embeddedInWorkspace
          useLinePatterns={useLinePatterns}
          onStepBackZoom={stableStepBackZoom}
          onZoomIn={stableZoomIn}
          onZoomOut={stableZoomOut}
          onShiftWindow={stableShiftWindow}
          onApplySpanPreset={stableApplySpanPreset}
          onRecordZoomCheckpoint={stableRecordZoomCheckpoint}
        />
      </Suspense>
    ),
    [
      matchingEvents,
      rulers,
      manifest?.macroEras,
      branches,
      effectiveActiveBranches,
      effectiveYearFrom,
      effectiveYearTo,
      exactDateRange,
      omittedYearOnlyCount,
      useLinePatterns,
      includeUndatedYearEvents,
      stableToggleIncludeUndatedYearEvents,
      effectiveNavBounds.minYear,
      effectiveNavBounds.maxYear,
      hoveredEventId,
      handleOpenCardModal,
      handleOpenPeriodModal,
      handleOpenWindowModal,
      stableSelectYearRangeResettingEra,
      stableSelectExactDateRange,
      zoomHistory.length,
      lastZoomStep,
      stableStepBackZoom,
      stableZoomIn,
      stableZoomOut,
      stableShiftWindow,
      stableApplySpanPreset,
      stableRecordZoomCheckpoint,
    ],
  );

  if (loading || (Boolean(manifest) && !loadError && !isEngineReady)) {
    return (
      <div className="min-h-dvh bg-[#050811] text-slate-100">
        {!isEmbedMode && (
          <>
            <div className="h-[49px] border-b border-slate-800/80 bg-[#050811]/95 px-3 sm:px-6 lg:px-8 flex items-center justify-between">
              <div className="h-7 w-72 max-w-[60vw] bg-slate-900/80 border border-slate-800/80 rounded-lg animate-pulse" />
              <div className="h-7 w-40 bg-slate-900/80 border border-slate-800/80 rounded-lg animate-pulse" />
            </div>
            <div className="border-b border-slate-800/80 bg-[#070d1b]/60 px-3 sm:px-6 lg:px-8 py-3">
              <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto h-10 bg-slate-900/70 border border-slate-800/70 rounded-xl animate-pulse" />
            </div>
          </>
        )}
        <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 pt-3.5 space-y-3.5">
          <div className="h-12 bg-[#0b1325]/80 border border-slate-800/80 rounded-2xl animate-pulse" />
          <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_352px] 2xl:grid-cols-[minmax(0,1fr)_376px] xl:gap-4">
            <div className="h-[60dvh] bg-[#0b1325]/60 border border-slate-800/80 rounded-2xl animate-pulse" />
            <div className="hidden xl:block h-[60dvh] bg-[#0b1325]/60 border border-slate-800/80 rounded-2xl animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (loadError || !manifest) {
    return (
      <div className="min-h-dvh bg-[#050811] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-slate-900 border border-rose-500/40 rounded-2xl p-6 text-center space-y-4">
          <h2 className="text-lg font-bold text-white">Не удалось загрузить данные хронографа</h2>
          <p role="alert" className="text-sm text-slate-300">
            {loadError || 'Каталог исторических данных временно недоступен.'}
          </p>
          <button
            type="button"
            disabled={isRetrying}
            onClick={() => void reloadRepository()}
            className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-60"
          >
            {isRetrying ? 'Загрузка…' : 'Повторить загрузку'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-[#050811] text-slate-100">
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] xl:bottom-5 left-3 right-3 sm:left-5 sm:right-auto z-[70] bg-[#090e1c]/98 border border-amber-500/50 text-slate-100 px-4 py-3 rounded-xl shadow-2xl font-mono text-xs flex items-center gap-2.5 max-w-md"
        >
          <Info className="w-4 h-4 text-amber-400 shrink-0" aria-hidden="true" />
          <span>{toastMessage}</span>
        </div>
      )}

      {!isEmbedMode && (
        <>
          <TopControlBar
            branchControls={branchControls}
            activeBranches={resolvedActiveBranches}
            collapsedParents={resolvedCollapsedParents}
            expectedTotalBranches={expectedTotalBranches}
            isHydratingBranches={isHydrating}
            onRequestAllBranches={handleRequestAllBranches}
            onToggleBranch={stableToggleBranch}
            onToggleCategory={stableToggleBranchCategory}
            onApplyPreset={stableApplyBranchPreset}
            onIsolateBranch={stableIsolateBranch}
            onToggleCollapseParent={stableToggleCollapseParent}
            eras={manifest.macroEras}
            enrichedEventsForEras={coreEnrichedEvents}
            selectedEraId={selectedEra}
            onSelectEra={stableSelectEra}
            onOpenEraModal={handleOpenEraModal}
            rulers={rulers}
            matchingEvents={matchingEvents}
            selectedRulerId={selectedReign === 'ALL' ? '' : selectedReign}
            onJumpToRuler={stableJumpToRuler}
            onFilterByRuler={stableSelectReign}
            onOpenRulerModal={handleOpenPeriodModal}
            selectedMacroRegion={selectedMacroRegion}
            macroRegionCounts={macroRegionCounts}
            onSelectMacroRegion={stableSelectMacroRegionTop}
            yearFrom={effectiveYearFrom}
            yearTo={effectiveYearTo}
            exactDateRange={exactDateRange}
            minYear={effectiveNavBounds.minYear}
            maxYear={effectiveNavBounds.maxYear}
            onYearRangeChange={stableSelectYearRangeResettingEra}
            zoomHistoryCount={zoomHistory.length}
            lastZoomStep={lastZoomStep}
            onStepBackZoom={stableStepBackZoom}
            onZoomIn={stableZoomIn}
            onZoomOut={stableZoomOut}
            onShiftWindow={stableShiftWindow}
            cardDensity={cardDensity}
            onChangeCardDensity={stableChangeCardDensity}
            timeScaleMode={timeScaleMode}
            onChangeTimeScaleMode={stableChangeTimeScaleMode}
            showEndNodes={showEndNodes}
            onToggleShowEndNodes={stableToggleShowEndNodes}
            useLinePatterns={useLinePatterns}
            onToggleLinePatterns={stableToggleLinePatterns}
            displayMode={displayMode}
            includeUndatedYearEvents={includeUndatedYearEvents}
            onToggleIncludeUndatedYearEvents={stableToggleIncludeUndatedYearEvents}
            onOpenWindowModal={handleOpenWindowModal}
            onResetTimeFilter={stableResetTimeFilter}
            isFiltersCollapsed={isFiltersCollapsed}
            activeAdvancedCount={activeAdvancedCount}
            onToggleFilters={stableToggleFilters}
            onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
            isCampaignMode={Boolean(activeCampaignPack)}
          />

          <PwaStatusBanner />

          {partialLoadWarning && (
            <div className="mx-auto flex max-w-7xl 2xl:max-w-[1440px] flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 text-sm text-amber-200 sm:px-6 lg:px-8">
              <p role="status">{partialLoadWarning}</p>
              <button
                type="button"
                disabled={isRetrying}
                onClick={() => void reloadRepository()}
                className="font-semibold underline underline-offset-2 hover:text-amber-100 disabled:opacity-60 cursor-pointer"
              >
                {isRetrying ? 'Загрузка…' : 'Повторить загрузку'}
              </button>
            </div>
          )}

          <DashboardHeader
            visibleLanesCount={visibleLanes.length}
            matchingRulersCount={matchingRulers.length}
            streamCount={stream.length}
            visibleLinksCount={windowLinksVisibility.visibleLinksCount}
            hiddenLinksCount={windowLinksVisibility.hiddenLinksCount}
            onRevealHiddenLinks={stableRevealHiddenLinks}
            minYear={timelineBounds.minYear}
            maxYear={timelineBounds.maxYear}
            isCampaignMode={Boolean(activeCampaignPack)}
            isFullRange={!isWindowNarrowedOrFiltered}
            onSelectYearRange={stableSelectYearRangeResettingEra}
            onQuickStartHotNode={stableQuickStartHotNode}
            onOpenCompareModal={handleOpenCompareFromHeader}
          />
        </>
      )}

      {!isEmbedMode && (
        <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 pt-3.5 space-y-3.5">
        {activeCampaignPack && (
          <CampaignModeBar
            pack={activeCampaignPack}
            campaignBranches={activeCampaignBranches}
            campaignEvents={matchingEvents}
            activeBranches={effectiveActiveBranches}
            isLoading={loadingCampaignId === activeCampaignPack.id}
            includeAtlasContext={includeAtlasContext}
            tracedChainFilter={tracedChainFilter}
            onToggleCampaignBranch={handleToggleCampaignBranch}
            onEnableAllCampaignBranches={handleEnableAllCampaignBranches}
            onToggleAtlasContext={handleToggleAtlasContext}
            onOpenAnchorCard={handleOpenCardModal}
            onSelectEvent={handleOpenCardModal}
            onOpenCausalTracer={handleOpenCampaignTracer}
            onReopenTracedChain={
              tracedChainFilter
                ? () => handleOpenCausalTracer(tracedChainFilter.rootEventId)
                : undefined
            }
            onClearTracedChain={handleClearTracedChain}
            onExitCampaign={stableExitCampaign}
          />
        )}

        {!activeCampaignPack && tracedChainFilter && (
          <section
            aria-label="Активный фильтр цепочки связей"
            className="rounded-2xl border border-emerald-500/40 bg-[#0b1325]/95 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-mono shadow-lg"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
              <span className="text-emerald-300 font-semibold uppercase tracking-wider">
                Изолирована цепочка:
              </span>
              <span className="text-white font-semibold truncate">
                {tracedChainFilter.rootTitle}
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="text-slate-300 tabular-nums">
                звеньев: {tracedChainFilter.eventIds.size}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleOpenCausalTracer(tracedChainFilter.rootEventId)}
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-amber-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                Открыть схему
              </button>
              <button
                type="button"
                onClick={handleClearTracedChain}
                className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-100 transition-colors cursor-pointer whitespace-nowrap"
              >
                Сбросить цепочку
              </button>
            </div>
          </section>
        )}

        <FilterPanel
          yearFrom={effectiveYearFrom}
          yearTo={effectiveYearTo}
          minYear={effectiveNavBounds.minYear}
          maxYear={effectiveNavBounds.maxYear}
          selectedRulerId={selectedReign === 'ALL' ? '' : selectedReign}
          searchQuery={searchQuery}
          onlySynced={onlyWithSyncLinks}
          syncLinkTypeFilter={syncLinkTypeFilter}
          thematicBranches={thematicLeafBranches}
          syncTagOptions={syncTagOptions}
          selectedSyncTag={selectedSyncTag}
          selectedMacroRegion={selectedMacroRegion}
          branchPairFilter={branchPairFilter}
          showAuditTools={isAuditDebugEnabled}
          auditUnlinkedMode={isAuditDebugEnabled && auditUnlinkedMode}
          auditFlaggedCount={
            isAuditDebugEnabled && auditUnlinkedMode
              ? matchingEvents.length
              : auditCandidateMap.size
          }
          personDossiers={personDossiers}
          selectedPersonDossier={selectedPersonDossier}
          isCampaignMode={Boolean(activeCampaignPack)}
          activeCampaignTitle={activeCampaignPack?.title ?? null}
          campaignPacksCount={campaignPacks.length}
          onOpenCampaignCatalogModal={handleOpenCampaignCatalogModal}
          isAdvancedExpanded={!isFiltersCollapsed}
          onToggleAdvanced={stableToggleFilters}
          onChangeSearch={setSearchQuery}
          onToggleOnlySynced={stableToggleOnlySynced}
          onChangeSyncLinkTypeFilter={stableChangeSyncLinkTypeFilter}
          onSelectSyncTag={stableSelectSyncTag}
          onSelectMacroRegion={setSelectedMacroRegion}
          onChangeBranchPair={stableChangeBranchPair}
          onToggleAuditUnlinkedMode={stableToggleAuditUnlinkedMode}
          onOpenCompareModal={handleOpenCompareFromHeader}
          onOpenPersonModal={handleOpenPersonModal}
          onClearPersonFilter={stableClearPersonFilter}
          onResetFilters={stableResetFiltersOnly}
        />

        {exactDateRange &&
          displayMode !== 'bands' &&
          (omittedYearOnlyCount > 0 || includeUndatedYearEvents) && (
            <div className="rounded-xl border border-slate-800/80 bg-[#0b1325]/85 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-300">
              <span className="tabular-nums">
                Узкое окно{' '}
                <strong className="text-amber-300 font-semibold">
                  {formatWindowRangeLabel(exactDateRange.fromJdn, exactDateRange.toJdn, true).full}
                </strong>
                {' · '}
                {includeUndatedYearEvents
                  ? 'показаны все годовые записи без точного дня'
                  : `скрыто годовых записей без точного дня: ${omittedYearOnlyCount}`}
              </span>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={stableToggleIncludeUndatedYearEvents}
                  className="text-amber-300 hover:text-amber-200 underline underline-offset-2 cursor-pointer"
                >
                  {includeUndatedYearEvents ? 'Скрыть неточные' : 'Показать'}
                </button>
                <button
                  type="button"
                  onClick={() => handleYearRangeChange(effectiveYearFrom, effectiveYearTo, true)}
                  className="text-slate-400 hover:text-white underline underline-offset-2 cursor-pointer"
                >
                  Сбросить к годам
                </button>
              </div>
            </div>
          )}

        {shouldShowHiddenLinksNotice && (
          <HiddenLinksNotice
            visibility={windowLinksVisibility}
            onRevealBranch={handleRevealBranch}
            onRevealBranches={handleRevealBranches}
            onEnableAllBranches={() => handleApplyBranchPreset('all')}
            onDismiss={() => {
              setForceShowHiddenLinks(false);
              setDismissedHiddenLinks(true);
            }}
          />
        )}
      </div>
      )}

      <main
        className={`max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 ${
          isEmbedMode ? 'pt-2.5 pb-4' : 'pt-4 pb-8'
        }`}
      >
        {isHydrating && searchQuery.trim() && (
          <p role="status" className="text-sm text-slate-300">
            Поиск по загруженным веткам. Результаты обновятся после догрузки данных.
          </p>
        )}
        {stream.length === 0 ? (
          <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-12 text-center my-8">
            <h3 className="font-serif text-xl font-bold text-white">
              {searchQuery.trim() && !isFullyHydrated
                ? 'В загруженных ветках ничего не найдено'
                : 'На выбранном отрезке времени активных событий не найдено'}
            </h3>
            <p className="text-sm text-slate-400 mt-1 max-w-md mx-auto">
              Расширьте диапазон лет, включите дополнительные ветви или сбросьте фильтры.
            </p>
            <button
              type="button"
              onClick={activeCampaignPack ? handleResetFiltersOnly : handleResetAll}
              className="mt-5 px-4 py-2 bg-amber-500 text-slate-950 font-semibold text-xs rounded-lg hover:bg-amber-400 transition-colors cursor-pointer"
            >
              {activeCampaignPack
                ? `Сбросить фильтры кампании (${effectiveNavBounds.minYear}–${effectiveNavBounds.maxYear})`
                : `Восстановить обзор (${timelineBounds.minYear}–${timelineBounds.maxYear})`}
            </button>
          </div>
        ) : (
          <GitTimeline
            stream={stream}
            matchingEvents={matchingEvents}
            matchingRulers={matchingRulers}
            rulers={rulers}
            visibleLanes={displayLanes}
            branches={branches}
            activeBranches={effectiveActiveBranches}
            collapsedParents={resolvedCollapsedParents}
            manifest={manifest}
            yearFrom={effectiveYearFrom}
            yearTo={effectiveYearTo}
            minYear={timelineBounds.minYear}
            axisResolution={axisResolution}
            hoveredEventId={hoveredEventId}
            cardDensity={cardDensity}
            timeScaleMode={timeScaleMode}
            useLinePatterns={useLinePatterns}
            selectedMacroRegion={selectedMacroRegion}
            onSelectMacroRegion={stableSelectMacroRegionTimeline}
            focusedEvent={focusedEvent}
            focusScope={focusScope}
            focusDepth={focusDepth}
            focusKeepWindow={focusKeepWindow}
            outOfWindowFocusCount={outOfWindowFocusCount}
            focusDistanceMap={focusDistanceMap}
            windowRange={memoizedWindowRange}
            auditUnlinkedMode={isAuditDebugEnabled && auditUnlinkedMode}
            auditCandidateMap={auditCandidateMap}
            onChangeFocusScope={setFocusScope}
            onChangeFocusDepth={setFocusDepth}
            onToggleFocusKeepWindow={stableToggleFocusKeepWindow}
            onToggleFocusEvent={stableToggleFocusEvent}
            onToggleCollapseParent={stableToggleCollapseParent}
            onExitFocusMode={stableExitFocusMode}
            onRevealBranches={stableRevealBranches}
            highlightedJumpId={highlightedJumpId}
            onJumpToEvent={stableJumpToEvent}
            onHoverEvent={setHoveredEventId}
            onOpenCardModal={handleOpenCardModal}
            onOpenPeriodModal={handleOpenPeriodModal}
            onOpenEraModal={handleOpenEraModal}
            onOpenWindowModal={handleOpenWindowModal}
            onOpenPersonModal={handleOpenPersonModal}
            onSelectYearRange={stableYearRangeChange}
            campaignPacks={campaignPacks}
            activeCampaignId={activeCampaignId}
            onOpenCampaign={stableOpenCampaign}
            onOpenCausalTracer={handleOpenCausalTracer}
            displayMode={displayMode}
            onChangeDisplayMode={setDisplayMode}
            isEmbedMode={isEmbedMode}
            renderBandsCanvas={renderBandsCanvas}
            bandsLanesCount={overlapLanesCount}
          />
        )}

        {isEmbedMode && (
          <footer className="mt-2.5 px-3 py-2 rounded-xl bg-slate-900/70 border border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
            <span className="tabular-nums">
              Исторический атлас-хронограф · срез {effectiveYearFrom}–{effectiveYearTo}
            </span>
            <a
              href={
                typeof window !== 'undefined' && window.location?.href
                  ? stripEmbedParamFromUrl(window.location.href)
                  : '/'
              }
              target="_blank"
              rel="noopener noreferrer"
              className="text-amber-300 hover:text-amber-200 underline decoration-amber-400/40 underline-offset-2 font-semibold"
            >
              Открыть полный интерактивный атлас ↗
            </a>
          </footer>
        )}
      </main>

      <ErrorBoundary
        variant="modal"
        resetKey={JSON.stringify(activeModal)}
        onClose={handleCloseAllModals}
      >
        <Suspense
          fallback={
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-[#050811]/75 backdrop-blur-xs"
              role="status"
              aria-live="polite"
            >
              <div className="flex items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/95 px-4 py-2.5 text-xs font-medium text-slate-200 shadow-2xl">
                <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
                <span>Загрузка аналитического модуля…</span>
              </div>
            </div>
          }
        >
          {activeCardObj && (
            <CardDetailModal
              card={activeCardObj}
              enrichedEvents={enrichedEvents}
              matchingEvents={matchingEvents}
              branches={branches}
              activeBranches={resolvedActiveBranches}
              eras={manifest.macroEras}
              personDossiers={personDossiers}
              focusedEventId={focusedEventId}
              selectedMacroRegion={selectedMacroRegion}
              modalHistory={modalHistory}
              onClose={handleCloseAllModals}
              onNavigateBack={handleModalNavigateBack}
              onSelectCard={handleOpenCardModal}
              onJumpToTimelineRow={(targetId) => {
                if (displayMode === 'bands') {
                  setDisplayMode('graph');
                }
                handleJumpToEvent(targetId);
              }}
              onRevealBranch={handleRevealBranch}
              onToggleFocusEvent={handleToggleFocusEvent}
              onFilterByRuler={handleSelectReign}
              onFilterByMacroRegion={(region) => {
                setSelectedMacroRegion(region);
                handleCloseAllModals();
                if (region === 'all') {
                  showToast('Фильтр по макрорегиону сброшен (показаны все регионы)');
                } else {
                  showToast(`Фильтр по макрорегиону: «${getMacroRegionOption(region).label}»`);
                }
              }}
              onOpenPersonModal={handleOpenPersonModal}
              onFilterByPerson={(personName) => {
                const cleanName = personName.replace(/\s*\([^)]*\)\s*/g, '').trim() || personName;
                setFocusedEventId(null);
                setSelectedEra('ALL');
                setSelectedReign('ALL');
                setYearFrom(effectiveNavBounds.minYear);
                setYearTo(effectiveNavBounds.maxYear);
                if (!activeCampaignPack) {
                  handleApplyBranchPreset('all');
                }
                setSearchQuery(cleanName);
                setIsFiltersCollapsed(false);
                showToast(
                  activeCampaignPack
                    ? `Поиск по участнику в кампании: «${cleanName}»`
                    : `Поиск по исторической личности: «${cleanName}» (включены все ветки)`,
                );
              }}
              onOpenRulerModal={handleOpenPeriodModal}
              onOpenEraModal={handleOpenEraModal}
              linkedCampaignPack={findCampaignPackForEvent(campaignPacks, activeCardObj.id)}
              onOpenCampaign={stableOpenCampaign}
              onOpenCausalTracer={handleOpenCausalTracer}
            />
          )}

          {activeModal.type === 'CAMPAIGNS' && (
            <CampaignCatalogModal
              campaignPacks={campaignPacks}
              activeCampaignId={activeCampaignId}
              loadedCampaignIds={loadedCampaignIds}
              loadingCampaignId={loadingCampaignId}
              modalHistory={modalHistory}
              onClose={handleCloseAllModals}
              onNavigateBack={handleModalNavigateBack}
              onOpenCampaign={stableOpenCampaign}
              onExitCampaign={stableExitCampaign}
            />
          )}

          {activeTracerEvent && (
            <CampaignCausalTracerModal
              rootEventId={activeTracerEvent.id}
              enrichedEvents={enrichedEvents}
              branches={branches}
              activeCampaignId={activeCampaignId}
              activeCampaignTitle={activeCampaignPack?.title ?? null}
              modalHistory={modalHistory}
              onClose={handleCloseAllModals}
              onNavigateBack={handleModalNavigateBack}
              onOpenCard={handleOpenCardModal}
              onJumpToTimelineRow={(targetId) => {
                if (displayMode === 'bands') {
                  setDisplayMode('graph');
                }
                handleJumpToEvent(targetId);
              }}
              onApplyTracedChain={handleApplyTracedChain}
            />
          )}

          {activeRulerObj && (
            <PeriodSummaryModal
              ruler={activeRulerObj}
              rulers={rulers}
              enrichedEvents={coreEnrichedEvents}
              branches={branches}
              personDossiers={personDossiers}
              modalHistory={modalHistory}
              onClose={handleCloseAllModals}
              onNavigateBack={handleModalNavigateBack}
              onSelectCard={handleOpenCardModal}
              onOpenRulerModal={handleOpenPeriodModal}
              onOpenPersonModal={handleOpenPersonModal}
              onFilterByRuler={handleSelectReign}
              onCompareWithRuler={handleCompareWithRuler}
            />
          )}

          {activePersonObj && (
            <PersonDossierModal
              dossier={activePersonObj}
              branches={branches}
              activeBranches={resolvedActiveBranches}
              modalHistory={modalHistory}
              onClose={handleCloseAllModals}
              onNavigateBack={handleModalNavigateBack}
              onSelectCard={handleOpenCardModal}
              onOpenRulerModal={handleOpenPeriodModal}
              onFilterTimelineByPerson={handleFilterTimelineByPerson}
            />
          )}

          {activeEraObj && (
            <EraSummaryModal
              era={activeEraObj}
              eras={manifest.macroEras}
              rulers={rulers}
              enrichedEvents={enrichedEvents}
              branches={branches}
              personDossiers={personDossiers}
              modalHistory={modalHistory}
              onClose={handleCloseAllModals}
              onNavigateBack={handleModalNavigateBack}
              onSelectEra={handleOpenEraModal}
              onSelectRuler={handleOpenPeriodModal}
              onSelectEvent={handleOpenCardModal}
              onOpenPersonModal={handleOpenPersonModal}
              onFilterByEraRange={(startYear, endYear) => {
                setSelectedEra('ALL');
                setSelectedReign('ALL');
                handleYearRangeChange(startYear, endYear);
              }}
              onCompareWithEra={handleCompareWithEra}
            />
          )}

          {activeWindowRange && (
            <WindowSummaryModal
              windowRange={activeWindowRange}
              eras={manifest.macroEras}
              rulers={rulers}
              enrichedEvents={enrichedEvents}
              branches={branches}
              activeBranches={effectiveActiveBranches}
              activeCampaignId={activeCampaignId}
              personDossiers={personDossiers}
              modalHistory={modalHistory}
              onClose={handleCloseAllModals}
              onNavigateBack={handleModalNavigateBack}
              onSelectEra={handleOpenEraModal}
              onSelectRuler={handleOpenPeriodModal}
              onSelectEvent={handleOpenCardModal}
              onOpenPersonModal={handleOpenPersonModal}
              onRevealBranches={handleRevealBranches}
              onCompareWithWindow={handleCompareWithWindow}
              onFocusSubWindow={(fromVal, toVal) => {
                setSelectedEra('ALL');
                setSelectedReign('ALL');
                handleYearRangeChange(fromVal, toVal);
              }}
            />
          )}

          {activeComparePair && (
            <ComparePeriodsModal
              comparePair={activeComparePair}
              rulers={rulers}
              eras={manifest.macroEras}
              enrichedEvents={coreEnrichedEvents}
              branches={branches}
              personDossiers={personDossiers}
              modalHistory={modalHistory}
              currentWindow={{ from: effectiveYearFrom, to: effectiveYearTo }}
              minYear={timelineBounds.minYear}
              maxYear={timelineBounds.maxYear}
              onUpdatePair={(nextPair) => setActiveModal({ type: 'COMPARE', pair: nextPair })}
              onClose={handleCloseAllModals}
              onNavigateBack={handleModalNavigateBack}
              onSelectCard={handleOpenCardModal}
              onOpenRulerModal={handleOpenPeriodModal}
              onOpenEraModal={handleOpenEraModal}
              onOpenPersonModal={handleOpenPersonModal}
              onSelectYearRange={(fromVal, toVal) => {
                setSelectedEra('ALL');
                setSelectedReign('ALL');
                handleYearRangeChange(fromVal, toVal);
              }}
            />
          )}

          {isCommandPaletteOpen && commandSearchIndex && (
            <CommandPaletteModal
              index={commandSearchIndex}
              onClose={() => setIsCommandPaletteOpen(false)}
              onSelectItem={handleSelectCommandItem}
            />
          )}
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}
