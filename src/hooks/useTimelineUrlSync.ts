import { useEffect, type Dispatch, type SetStateAction } from 'react';
import { jdnToGregorian } from '../engine/calendar/jdnCalendar';
import {
  isFullCalendarYearRange,
  jdnToIsoDate,
  parseIsoDateToJdn,
  yearEndJdn,
  yearStartJdn,
} from '../engine/layout/adaptiveOverlapScale';
import { parseMacroRegionParam } from '../engine/regionFilter';
import { serializeBranchSelection, type BranchSelection } from '../engine/layout/branchSelection';
import type {
  BranchPairFilter,
  CausalChainMode,
  ComparisonTarget,
  ExactJdnWindow,
  MacroRegionId,
  TracedChainFilter,
} from '../types/timeline';
import {
  parseTimelineDisplayModeParam,
  serializeTimelineDisplayModeParam,
  type TimelineDisplayMode,
} from '../components/timeline/timelineChronicleModel';
import { parseEmbedModeParam } from '../utils/embedCode';
import { syncSeoPageUrls } from '../utils/seoMeta';

export { parseEmbedModeParam, parseTimelineDisplayModeParam, serializeTimelineDisplayModeParam };

export interface TimelineUrlModalState {
  activeCardId: string | null;
  activeRulerModalId: string | null;
  activePersonModalKey: string | null;
  activeEraModalId: string | null;
  activeWindowModalRange: { from: number; to: number } | null;
  activeComparePair?: { left: ComparisonTarget; right: ComparisonTarget } | null;
}

export interface UseTimelineUrlSyncOptions extends TimelineUrlModalState {
  yearFrom: number | undefined;
  yearTo: number | undefined;
  exactDateRange?: ExactJdnWindow | null;
  searchQuery: string;
  selectedMacroRegion?: MacroRegionId;
  selectedSyncTag?: string | null;
  branchPairFilter?: BranchPairFilter | null;
  tracedChainFilter?: Pick<TracedChainFilter, 'rootEventId' | 'mode'> | null;
  displayMode?: TimelineDisplayMode;
  isEmbedMode?: boolean;
  activeCampaignId?: string | null;
  activeDocumentTitle?: string | null;
  branchSelection: BranchSelection;
  setYearFrom: Dispatch<SetStateAction<number | undefined>>;
  setYearTo: Dispatch<SetStateAction<number | undefined>>;
  setExactDateRange?: Dispatch<SetStateAction<ExactJdnWindow | null>>;
  setSearchQuery: Dispatch<SetStateAction<string>>;
  setSelectedMacroRegion?: Dispatch<SetStateAction<MacroRegionId>>;
  setSelectedSyncTag?: Dispatch<SetStateAction<string | null>>;
  setBranchPairFilter?: Dispatch<SetStateAction<BranchPairFilter | null>>;
  setDisplayMode?: Dispatch<SetStateAction<TimelineDisplayMode>>;
  setIsEmbedMode?: Dispatch<SetStateAction<boolean>>;
  restoreBranchSelection: (value: string | null) => void;
  onPopCampaignFromUrl?: (campaignId: string | null) => void;
  onPopTracedChainFromUrl?: (rawChain: string | null) => void;
  onPopModalFromUrl: (next: {
    cardId: string | null;
    rulerId: string | null;
    personKey: string | null;
    eraId: string | null;
    windowRange: { from: number; to: number } | null;
    comparePair?: { left: ComparisonTarget; right: ComparisonTarget } | null;
  }) => void;
}

export function parseInitialYearBound<T extends number | undefined>(
  params: URLSearchParams,
  key: 'from' | 'to',
  fallback: T,
): number | T {
  const raw = params.get(key)?.trim();
  if (!raw) return fallback;
  if (/^\d{1,4}$/.test(raw) && Number(raw) > 0) {
    return Number(raw);
  }
  const isoJdn = parseIsoDateToJdn(raw);
  if (isoJdn !== null) {
    return jdnToGregorian(isoJdn).year;
  }
  return fallback;
}

export function parseInitialExactDateRange(params: URLSearchParams): ExactJdnWindow | null {
  const rawFrom = params.get('from')?.trim() ?? '';
  const rawTo = params.get('to')?.trim() ?? '';
  const hasExactDateSyntax = rawFrom.includes('-') || rawTo.includes('-');
  if (!hasExactDateSyntax) return null;

  const parseBound = (raw: string, isEnd: boolean): number | null => {
    if (!raw) return null;
    const iso = parseIsoDateToJdn(raw);
    if (iso !== null) return iso;
    if (/^\d{1,4}$/.test(raw) && Number(raw) > 0) {
      return isEnd ? yearEndJdn(Number(raw)) : yearStartJdn(Number(raw));
    }
    return null;
  };

  const fromJdn = parseBound(rawFrom, false);
  const toJdn = parseBound(rawTo, true);
  if (fromJdn === null || toJdn === null || fromJdn > toJdn) return null;
  if (isFullCalendarYearRange(fromJdn, toJdn)) return null;
  return { fromJdn, toJdn };
}

export function resolveUrlYearRange(
  from: number | undefined,
  to: number | undefined,
  bounds: { minYear: number; maxYear: number },
  complete: boolean,
): { from: number; to: number } {
  const min = complete ? bounds.minYear : Math.min(bounds.minYear, from ?? Infinity, to ?? Infinity);
  const max = complete ? bounds.maxYear : Math.max(bounds.maxYear, from ?? -Infinity, to ?? -Infinity);
  const first = Math.min(max, Math.max(min, from ?? min));
  const last = Math.min(max, Math.max(min, to ?? max));
  return first <= last ? { from: first, to: last } : { from: min, to: max };
}

export function parseWindowRangeParam(raw: string | null): { from: number; to: number } | null {
  if (!raw) return null;
  const match = raw.trim().match(/^(\d{1,4})[-–](\d{1,4})$/);
  if (!match) return null;
  const from = Number(match[1]);
  const to = Number(match[2]);
  if (!Number.isFinite(from) || !Number.isFinite(to) || from <= 0 || from > to) {
    return null;
  }
  return { from, to };
}

export function serializeComparisonTarget(target: ComparisonTarget): string {
  if (target.kind === 'ruler') return `ruler:${target.rulerId}`;
  if (target.kind === 'era') return `era:${target.eraId}`;
  return `window:${target.from}-${target.to}`;
}

export function parseComparisonTargetParam(raw: string | null | undefined): ComparisonTarget | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed.startsWith('ruler:')) {
    const rulerId = trimmed.slice('ruler:'.length).trim();
    return rulerId ? { kind: 'ruler', rulerId } : null;
  }
  if (trimmed.startsWith('era:')) {
    const eraId = trimmed.slice('era:'.length).trim();
    return eraId ? { kind: 'era', eraId } : null;
  }
  if (trimmed.startsWith('window:')) {
    const range = parseWindowRangeParam(trimmed.slice('window:'.length));
    return range ? { kind: 'window', from: range.from, to: range.to } : null;
  }
  return null;
}

export function serializeComparePairParam(pair: {
  left: ComparisonTarget;
  right: ComparisonTarget;
}): string {
  return `${serializeComparisonTarget(pair.left)}~${serializeComparisonTarget(pair.right)}`;
}

export function parseComparePairParam(raw: string | null | undefined): {
  left: ComparisonTarget;
  right: ComparisonTarget;
} | null {
  if (!raw) return null;
  const parts = raw.split('~');
  if (parts.length !== 2) return null;
  const left = parseComparisonTargetParam(parts[0]);
  const right = parseComparisonTargetParam(parts[1]);
  if (!left || !right) return null;
  return { left, right };
}

export function serializeBranchPairParam(pair: BranchPairFilter | null | undefined): string | null {
  if (!pair?.branchA || !pair?.branchB || pair.branchA === pair.branchB) return null;
  return `${pair.branchA}~${pair.branchB}`;
}

export function parseBranchPairParam(raw: string | null | undefined): BranchPairFilter | null {
  if (!raw) return null;
  const parts = raw.split('~').map((s) => s.trim()).filter(Boolean);
  if (parts.length !== 2 || parts[0] === parts[1]) return null;
  return { branchA: parts[0], branchB: parts[1] };
}

export function serializeTracedChainParam(
  chain: Pick<TracedChainFilter, 'rootEventId' | 'mode'> | null | undefined,
): string | null {
  if (!chain?.rootEventId) return null;
  return chain.mode === 'all_links' ? `${chain.rootEventId}~all_links` : chain.rootEventId;
}

export function parseTracedChainParam(raw: string | null | undefined): {
  rootEventId: string;
  mode: CausalChainMode;
} | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const [rootEventId, rawMode] = trimmed.split('~');
  if (!rootEventId?.trim()) return null;
  const mode: CausalChainMode = rawMode === 'all_links' ? 'all_links' : 'causal_only';
  return { rootEventId: rootEventId.trim(), mode };
}

export function buildCompareDeepLink(pair: {
  left: ComparisonTarget;
  right: ComparisonTarget;
}): string {
  const baseUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}${window.location.pathname}`
      : '/';
  const params = new URLSearchParams();
  params.set('compare', serializeComparePairParam(pair));
  return `${baseUrl}?${params.toString()}`;
}

export function safelyReplaceUrlState(nextUrl: string): boolean {
  try {
    const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (nextUrl !== currentUrl) {
      window.history.replaceState(null, '', nextUrl);
      return true;
    }
    return false;
  } catch {
    // Защита от DOMException: SecurityError при превышении лимита вызовов History API в браузере
    return false;
  }
}

export function useTimelineUrlSync({
  yearFrom,
  yearTo,
  exactDateRange = null,
  searchQuery,
  selectedMacroRegion = 'all',
  selectedSyncTag = null,
  branchPairFilter = null,
  tracedChainFilter = null,
  displayMode = 'graph',
  isEmbedMode = false,
  activeCampaignId = null,
  activeDocumentTitle,
  activeCardId,
  activeRulerModalId,
  activePersonModalKey,
  activeEraModalId,
  activeWindowModalRange,
  activeComparePair = null,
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
  onPopCampaignFromUrl,
  onPopTracedChainFromUrl,
  onPopModalFromUrl,
}: UseTimelineUrlSyncOptions): void {
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      if (exactDateRange) {
        params.set('from', jdnToIsoDate(exactDateRange.fromJdn));
        params.set('to', jdnToIsoDate(exactDateRange.toJdn));
      } else {
        if (yearFrom !== undefined) params.set('from', String(yearFrom));
        else params.delete('from');

        if (yearTo !== undefined) params.set('to', String(yearTo));
        else params.delete('to');
      }

      if (searchQuery.trim()) params.set('search', searchQuery.trim());
      else params.delete('search');

      if (selectedMacroRegion && selectedMacroRegion !== 'all') {
        params.set('region', selectedMacroRegion);
      } else {
        params.delete('region');
      }

      if (selectedSyncTag?.trim()) params.set('tag', selectedSyncTag.trim());
      else params.delete('tag');

      const pairParam = serializeBranchPairParam(branchPairFilter);
      if (pairParam) params.set('pair', pairParam);
      else params.delete('pair');

      const chainParam = serializeTracedChainParam(tracedChainFilter);
      if (chainParam) params.set('chain', chainParam);
      else params.delete('chain');

      const viewParam = serializeTimelineDisplayModeParam(displayMode);
      if (viewParam) params.set('view', viewParam);
      else params.delete('view');

      if (isEmbedMode) params.set('embed', '1');
      else params.delete('embed');

      if (activeCampaignId) params.set('campaign', activeCampaignId);
      else params.delete('campaign');

      if (activeCardId) params.set('card', activeCardId);
      else params.delete('card');

      if (activeRulerModalId) params.set('ruler', activeRulerModalId);
      else params.delete('ruler');

      if (activePersonModalKey) params.set('person', activePersonModalKey);
      else params.delete('person');

      if (activeEraModalId) params.set('era', activeEraModalId);
      else params.delete('era');

      if (activeWindowModalRange) {
        params.set('window', `${activeWindowModalRange.from}-${activeWindowModalRange.to}`);
      } else {
        params.delete('window');
      }

      if (activeComparePair) {
        params.set('compare', serializeComparePairParam(activeComparePair));
      } else {
        params.delete('compare');
      }

      const branchParam = serializeBranchSelection(branchSelection);
      if (branchParam) params.set('branches', branchParam);
      else params.delete('branches');

      const query = params.toString();
      const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
      safelyReplaceUrlState(nextUrl);
      syncSeoPageUrls(activeDocumentTitle);
    }, 220);

    return () => window.clearTimeout(timer);
  }, [
    yearFrom,
    yearTo,
    exactDateRange,
    searchQuery,
    selectedMacroRegion,
    selectedSyncTag,
    branchPairFilter,
    tracedChainFilter,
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
  ]);

  useEffect(() => {
    const handlePopState = () => {
      const params = new URLSearchParams(window.location.search);
      setYearFrom(parseInitialYearBound(params, 'from', undefined));
      setYearTo(parseInitialYearBound(params, 'to', undefined));
      if (setExactDateRange) {
        setExactDateRange(parseInitialExactDateRange(params));
      }
      setSearchQuery(params.get('search') ?? '');
      if (setSelectedMacroRegion) {
        setSelectedMacroRegion(parseMacroRegionParam(params.get('region')));
      }
      if (setSelectedSyncTag) {
        const rawTag = params.get('tag')?.trim();
        setSelectedSyncTag(rawTag || null);
      }
      if (setBranchPairFilter) {
        setBranchPairFilter(parseBranchPairParam(params.get('pair')));
      }
      if (setDisplayMode) {
        setDisplayMode(parseTimelineDisplayModeParam(params.get('view')));
      }
      if (setIsEmbedMode) {
        setIsEmbedMode(parseEmbedModeParam(params.get('embed')));
      }
      if (onPopCampaignFromUrl) {
        onPopCampaignFromUrl(params.get('campaign'));
      }
      if (onPopTracedChainFromUrl) {
        onPopTracedChainFromUrl(params.get('chain'));
      }

      onPopModalFromUrl({
        cardId: params.get('card'),
        rulerId: params.get('ruler'),
        personKey: params.get('person'),
        eraId: params.get('era'),
        windowRange: parseWindowRangeParam(params.get('window')),
        comparePair: parseComparePairParam(params.get('compare')),
      });

      restoreBranchSelection(params.get('branches'));
      syncSeoPageUrls();
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [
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
    onPopCampaignFromUrl,
    onPopTracedChainFromUrl,
    onPopModalFromUrl,
  ]);
}
