import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { BranchSelection } from '../engine/layout/branchSelection';
import {
  createCampaignReturnSnapshot,
  findCampaignPackById,
  getCampaignBranches,
  getCampaignEntryFilterDefaults,
  traceCausalChain,
  type CampaignReturnSnapshot,
} from '../engine/timelineEngine';
import { parseTracedChainParam } from './useTimelineUrlSync';
import type {
  BranchDefinition,
  BranchPairFilter,
  CampaignPackRegistryEntry,
  CausalChainMode,
  CausalChainResult,
  EnrichedEvent,
  ExactJdnWindow,
  MacroRegionId,
  SyncLinkTypeFilter,
  TracedChainFilter,
  YearRangeStep,
} from '../types/timeline';

export interface UseCampaignSessionOptions {
  initialParams: URLSearchParams;
  manifestReady: boolean;
  campaignPacks: CampaignPackRegistryEntry[];
  branches: BranchDefinition[];
  enrichedEvents?: EnrichedEvent[];
  loadedCampaignIds: string[];
  failedCampaignIds: string[];
  loadingCampaignId: string | null;
  loadCampaignPack: (campaignId: string) => Promise<boolean>;
  ensureAllModulesLoaded: (options?: { priority?: boolean }) => Promise<void>;
  requestedYearFrom: number | undefined;
  requestedYearTo: number | undefined;
  setYearFrom: Dispatch<SetStateAction<number | undefined>>;
  setYearTo: Dispatch<SetStateAction<number | undefined>>;
  setExactDateRange: Dispatch<SetStateAction<ExactJdnWindow | null>>;
  setIncludeUndatedYearEvents: Dispatch<SetStateAction<boolean>>;
  setZoomHistory: Dispatch<SetStateAction<YearRangeStep[]>>;
  branchSelection: BranchSelection;
  setBranchSelection: Dispatch<SetStateAction<BranchSelection>>;
  collapsedParents: Record<string, boolean>;
  setCollapsedParents: Dispatch<SetStateAction<Record<string, boolean>>>;
  selectedEra: string;
  setSelectedEra: Dispatch<SetStateAction<string>>;
  selectedReign: string;
  setSelectedReign: Dispatch<SetStateAction<string>>;
  searchQuery: string;
  setSearchQuery: Dispatch<SetStateAction<string>>;
  selectedPersonKey: string | null;
  setSelectedPersonKey: Dispatch<SetStateAction<string | null>>;
  selectedSyncTag: string | null;
  setSelectedSyncTag: Dispatch<SetStateAction<string | null>>;
  selectedMacroRegion: MacroRegionId;
  setSelectedMacroRegion: Dispatch<SetStateAction<MacroRegionId>>;
  branchPairFilter: BranchPairFilter | null;
  setBranchPairFilter: Dispatch<SetStateAction<BranchPairFilter | null>>;
  onlyWithSyncLinks: boolean;
  setOnlyWithSyncLinks: Dispatch<SetStateAction<boolean>>;
  syncLinkTypeFilter: SyncLinkTypeFilter;
  setSyncLinkTypeFilter: Dispatch<SetStateAction<SyncLinkTypeFilter>>;
  auditUnlinkedMode: boolean;
  setAuditUnlinkedMode: Dispatch<SetStateAction<boolean>>;
  setFocusedEventId: Dispatch<SetStateAction<string | null>>;
  setHighlightedJumpId: Dispatch<SetStateAction<string | null>>;
  setIsOverlapMapExpanded?: Dispatch<SetStateAction<boolean>>;
  onCloseAllModals: () => void;
  showToast: (msg: string) => void;
}

export function useCampaignSession({
  initialParams,
  manifestReady,
  campaignPacks,
  branches,
  enrichedEvents = [],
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
  setIsOverlapMapExpanded,
  onCloseAllModals,
  showToast,
}: UseCampaignSessionOptions) {
  const [activeCampaignId, setActiveCampaignId] = useState<string | null>(() => {
    const raw = initialParams.get('campaign')?.trim();
    return raw ? raw : null;
  });
  const [campaignEnabledBranchIds, setCampaignEnabledBranchIds] = useState<string[] | null>(null);
  const [includeAtlasContext, setIncludeAtlasContext] = useState(false);
  const [tracedChainFilter, setTracedChainFilter] = useState<TracedChainFilter | null>(null);
  const [pendingChainSpec, setPendingChainSpec] = useState<{
    rootEventId: string;
    mode: CausalChainMode;
  } | null>(() => parseTracedChainParam(initialParams.get('chain')));
  const campaignReturnSnapshotRef = useRef<CampaignReturnSnapshot | null>(null);
  const hasAppliedInitialCampaignWindowRef = useRef(false);

  useEffect(() => {
    if (!manifestReady || !pendingChainSpec) return;
    void ensureAllModulesLoaded({ priority: true });
    if (enrichedEvents.length === 0 || branches.length === 0) {
      return;
    }
    const result = traceCausalChain(pendingChainSpec.rootEventId, enrichedEvents, branches, {
      mode: pendingChainSpec.mode,
      activeCampaignPackId: activeCampaignId,
    });
    if (!result) return;
    setPendingChainSpec(null);
    setFocusedEventId(null);
    setTracedChainFilter({
      rootEventId: result.root.id,
      rootTitle: result.root.title,
      eventIds: new Set(result.allEventIds),
      distanceMap: new Map(result.distanceMap),
      mode: pendingChainSpec.mode,
    });
  }, [
    manifestReady,
    pendingChainSpec,
    enrichedEvents,
    branches,
    activeCampaignId,
    ensureAllModulesLoaded,
    setFocusedEventId,
  ]);

  const activeCampaignPack = useMemo(
    () => findCampaignPackById(campaignPacks, activeCampaignId),
    [campaignPacks, activeCampaignId],
  );

  const activeCampaignBranches = useMemo(
    () => (activeCampaignPack ? getCampaignBranches(branches, activeCampaignPack.id) : []),
    [branches, activeCampaignPack],
  );

  useEffect(() => {
    if (!manifestReady || !activeCampaignId) return;
    if (
      !loadedCampaignIds.includes(activeCampaignId) &&
      !failedCampaignIds.includes(activeCampaignId) &&
      loadingCampaignId !== activeCampaignId
    ) {
      void loadCampaignPack(activeCampaignId);
    }
  }, [
    manifestReady,
    activeCampaignId,
    loadedCampaignIds,
    failedCampaignIds,
    loadingCampaignId,
    loadCampaignPack,
  ]);

  useEffect(() => {
    if (!activeCampaignPack || hasAppliedInitialCampaignWindowRef.current) return;
    hasAppliedInitialCampaignWindowRef.current = true;
    if (requestedYearFrom === undefined && requestedYearTo === undefined) {
      setYearFrom(activeCampaignPack.yearFrom);
      setYearTo(activeCampaignPack.yearTo);
    }
  }, [activeCampaignPack, requestedYearFrom, requestedYearTo, setYearFrom, setYearTo]);

  const handlePopCampaignFromUrl = useCallback((campaignId: string | null) => {
    const normalized = campaignId?.trim() || null;
    setActiveCampaignId(normalized);
    setCampaignEnabledBranchIds(null);
    setIncludeAtlasContext(false);
    setTracedChainFilter(null);
  }, []);

  const handlePopTracedChainFromUrl = useCallback((rawChain: string | null) => {
    const parsed = parseTracedChainParam(rawChain);
    if (!parsed) {
      setPendingChainSpec(null);
      setTracedChainFilter(null);
      return;
    }
    setPendingChainSpec(parsed);
  }, []);

  function handleOpenCampaign(campaignId: string) {
    const pack = findCampaignPackById(campaignPacks, campaignId);
    if (!pack) return;
    if (!activeCampaignId) {
      campaignReturnSnapshotRef.current = createCampaignReturnSnapshot({
        yearFrom: requestedYearFrom,
        yearTo: requestedYearTo,
        branchSelection,
        collapsedParents,
        selectedEra,
        selectedReign,
        searchQuery,
        selectedPersonKey,
        selectedSyncTag,
        selectedMacroRegion,
        branchPairFilter,
        onlyWithSyncLinks,
        syncLinkTypeFilter,
        auditUnlinkedMode,
      });
    }
    const defaults = getCampaignEntryFilterDefaults(pack);
    hasAppliedInitialCampaignWindowRef.current = true;
    onCloseAllModals();
    setActiveCampaignId(pack.id);
    setCampaignEnabledBranchIds(null);
    setIncludeAtlasContext(false);
    setTracedChainFilter(null);
    setSelectedEra(defaults.selectedEra);
    setSelectedReign(defaults.selectedReign);
    setSearchQuery(defaults.searchQuery);
    setSelectedPersonKey(defaults.selectedPersonKey);
    setSelectedSyncTag(defaults.selectedSyncTag);
    setSelectedMacroRegion(defaults.selectedMacroRegion);
    setBranchPairFilter(defaults.branchPairFilter);
    setOnlyWithSyncLinks(defaults.onlyWithSyncLinks);
    setSyncLinkTypeFilter(defaults.syncLinkTypeFilter);
    setAuditUnlinkedMode(defaults.auditUnlinkedMode);
    setFocusedEventId(null);
    setZoomHistory([]);
    setExactDateRange(null);
    setIncludeUndatedYearEvents(false);
    setYearFrom(defaults.yearFrom);
    setYearTo(defaults.yearTo);
    void loadCampaignPack(pack.id);
    void ensureAllModulesLoaded({ priority: false });
    showToast(`Режим кампании: «${pack.title}» (${pack.yearFrom}–${pack.yearTo}).`);
  }

  function handleExitCampaign() {
    const snap = campaignReturnSnapshotRef.current;
    campaignReturnSnapshotRef.current = null;
    setActiveCampaignId(null);
    setCampaignEnabledBranchIds(null);
    setIncludeAtlasContext(false);
    setTracedChainFilter(null);
    setFocusedEventId(null);
    setIsOverlapMapExpanded?.(false);
    setZoomHistory([]);
    setExactDateRange(null);
    setIncludeUndatedYearEvents(false);
    if (snap) {
      setYearFrom(snap.yearFrom);
      setYearTo(snap.yearTo);
      setBranchSelection(snap.branchSelection);
      setCollapsedParents(snap.collapsedParents);
      setSelectedEra(snap.selectedEra);
      setSelectedReign(snap.selectedReign);
      setSearchQuery(snap.searchQuery);
      setSelectedPersonKey(snap.selectedPersonKey);
      setSelectedSyncTag(snap.selectedSyncTag);
      setSelectedMacroRegion(snap.selectedMacroRegion);
      setBranchPairFilter(snap.branchPairFilter);
      setOnlyWithSyncLinks(snap.onlyWithSyncLinks);
      setSyncLinkTypeFilter(snap.syncLinkTypeFilter);
      setAuditUnlinkedMode(snap.auditUnlinkedMode);
    } else {
      setYearFrom(undefined);
      setYearTo(undefined);
      setSelectedEra('ALL');
      setSelectedReign('ALL');
      setSearchQuery('');
      setSelectedPersonKey(null);
      setSelectedSyncTag(null);
      setSelectedMacroRegion('all');
      setBranchPairFilter(null);
      setOnlyWithSyncLinks(false);
      setSyncLinkTypeFilter('all');
      setAuditUnlinkedMode(false);
    }
    showToast('Возврат к общему атласу.');
  }

  function handleToggleAtlasContext() {
    setIncludeAtlasContext((prev) => {
      const next = !prev;
      if (next) {
        void ensureAllModulesLoaded({ priority: true });
        showToast('Контекст атласа включён: дипломатия, экономика, кризисы и обзор войн.');
      } else {
        showToast('Контекст атласа скрыт: на ленте только ветки кампании.');
      }
      return next;
    });
  }

  function handleApplyTracedChain(result: CausalChainResult, mode: CausalChainMode) {
    setPendingChainSpec(null);
    setFocusedEventId(null);
    setTracedChainFilter({
      rootEventId: result.root.id,
      rootTitle: result.root.title,
      eventIds: new Set(result.allEventIds),
      distanceMap: new Map(result.distanceMap),
      mode,
    });
    setHighlightedJumpId(result.root.id);
    showToast(
      `На ленте выделена цепочка «${result.root.title}» (${result.stats.totalNodes} звеньев, ${result.stats.yearFrom}–${result.stats.yearTo} гг.).`,
    );
  }

  function handleClearTracedChain() {
    setPendingChainSpec(null);
    setTracedChainFilter(null);
    showToast('Изоляция цепочки снята.');
  }

  function handleToggleCampaignBranch(branchId: string) {
    if (!activeCampaignPack) return;
    const allIds = activeCampaignPack.branchIds;
    setCampaignEnabledBranchIds((prev) => {
      const current = prev && prev.length > 0 ? prev : allIds;
      const isEnabled = current.includes(branchId);
      if (isEnabled) {
        if (current.length <= 1) return current;
        return current.filter((id) => id !== branchId);
      }
      const next = [...current, branchId];
      return next.length >= allIds.length ? null : next;
    });
  }

  function handleEnableAllCampaignBranches() {
    setCampaignEnabledBranchIds(null);
  }

  function resetCampaignSessionState() {
    campaignReturnSnapshotRef.current = null;
    setActiveCampaignId(null);
    setCampaignEnabledBranchIds(null);
    setIncludeAtlasContext(false);
    setPendingChainSpec(null);
    setTracedChainFilter(null);
  }

  return {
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
    handlePopTracedChainFromUrl,
    handleOpenCampaign,
    handleExitCampaign,
    handleToggleAtlasContext,
    handleApplyTracedChain,
    handleClearTracedChain,
    handleToggleCampaignBranch,
    handleEnableAllCampaignBranches,
    resetCampaignSessionState,
  };
}
