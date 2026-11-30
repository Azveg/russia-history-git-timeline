import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import {
  computePresetJdnWindow,
  computeShiftedJdnWindow,
  computeZoomedJdnWindow,
  findSmartAnchorJdn,
  getInclusiveWindowDays,
  normalizeWindowRangeFromJdn,
  yearEndJdn,
  yearStartJdn,
} from '../engine/timelineEngine';
import { preserveViewportScrollAnchor } from '../utils/scrollIsolation';
import type {
  BranchDefinition,
  EnrichedEvent,
  ExactJdnWindow,
  SpanPreset,
  YearRangeStep,
} from '../types/timeline';
import {
  parseInitialExactDateRange,
  parseInitialYearBound,
  resolveUrlYearRange,
} from './useTimelineUrlSync';

export interface UseZoomWindowOptions {
  initialParams: URLSearchParams;
  timelineBounds: { minYear: number; maxYear: number };
  isFullyHydrated: boolean;
  focusedEventId: string | null;
  focusKeepWindow: boolean;
  setFocusKeepWindow: Dispatch<SetStateAction<boolean>>;
  setSelectedEra: Dispatch<SetStateAction<string>>;
  setSelectedReign: Dispatch<SetStateAction<string>>;
}

export function useZoomWindow({
  initialParams,
  timelineBounds,
  isFullyHydrated,
  focusedEventId,
  focusKeepWindow,
  setFocusKeepWindow,
  setSelectedEra,
  setSelectedReign,
}: UseZoomWindowOptions) {
  const [requestedYearFrom, setYearFrom] = useState(() =>
    parseInitialYearBound(initialParams, 'from', undefined),
  );
  const [requestedYearTo, setYearTo] = useState(() =>
    parseInitialYearBound(initialParams, 'to', undefined),
  );
  const [exactDateRange, setExactDateRange] = useState<ExactJdnWindow | null>(() =>
    parseInitialExactDateRange(initialParams),
  );
  const [includeUndatedYearEvents, setIncludeUndatedYearEvents] = useState(false);
  const [zoomHistory, setZoomHistory] = useState<YearRangeStep[]>([]);

  const { from: yearFrom, to: yearTo } = resolveUrlYearRange(
    requestedYearFrom,
    requestedYearTo,
    timelineBounds,
    isFullyHydrated,
  );

  // Latest effective bounds/events are supplied synchronously from App render so zoom/pan always sees current stream
  const streamContextRef = useRef<{
    effectiveYearFrom: number;
    effectiveYearTo: number;
    effectiveNavBounds: { minYear: number; maxYear: number };
    matchingEvents: EnrichedEvent[];
    branches: BranchDefinition[];
  }>({
    effectiveYearFrom: yearFrom,
    effectiveYearTo: yearTo,
    effectiveNavBounds: timelineBounds,
    matchingEvents: [],
    branches: [],
  });

  function syncZoomStreamContext(ctx: {
    effectiveYearFrom: number;
    effectiveYearTo: number;
    effectiveNavBounds: { minYear: number; maxYear: number };
    matchingEvents: EnrichedEvent[];
    branches: BranchDefinition[];
  }) {
    streamContextRef.current = ctx;
  }

  function handleRecordZoomStep(
    fromVal: number,
    toVal: number,
    exactRange: ExactJdnWindow | null = null,
  ) {
    setZoomHistory((prev) => {
      const top = prev[prev.length - 1];
      if (
        top &&
        top.from === fromVal &&
        top.to === toVal &&
        (top.exactDateRange?.fromJdn ?? null) === (exactRange?.fromJdn ?? null) &&
        (top.exactDateRange?.toJdn ?? null) === (exactRange?.toJdn ?? null)
      ) {
        return prev;
      }
      return [...prev.slice(-19), { from: fromVal, to: toVal, exactDateRange: exactRange }];
    });
  }

  function handleYearRangeChange(fromVal: number, toVal: number, recordHistory = true) {
    const { effectiveYearFrom, effectiveYearTo } = streamContextRef.current;
    let y1 = Number.isFinite(fromVal) ? Math.round(fromVal) : timelineBounds.minYear;
    let y2 = Number.isFinite(toVal) ? Math.round(toVal) : timelineBounds.maxYear;
    y1 = Math.max(timelineBounds.minYear, Math.min(timelineBounds.maxYear, y1));
    y2 = Math.max(timelineBounds.minYear, Math.min(timelineBounds.maxYear, y2));
    if (y1 > y2) {
      [y1, y2] = [y2, y1];
    }
    const baseFrom = effectiveYearFrom;
    const baseTo = effectiveYearTo;
    const clearingSubYear = exactDateRange !== null;
    if (!clearingSubYear && y1 === baseFrom && y2 === baseTo && y1 === yearFrom && y2 === yearTo) {
      return;
    }
    if (recordHistory && (clearingSubYear || y1 !== baseFrom || y2 !== baseTo)) {
      handleRecordZoomStep(baseFrom, baseTo, exactDateRange);
    }
    if (focusedEventId && !focusKeepWindow) {
      setFocusKeepWindow(true);
    }
    setExactDateRange(null);
    setYearFrom(y1);
    setYearTo(y2);
  }

  function handleExactDateRangeChange(fromJdn: number, toJdn: number, recordHistory = true) {
    const { effectiveYearFrom, effectiveYearTo, effectiveNavBounds } = streamContextRef.current;
    const normalized = normalizeWindowRangeFromJdn(
      fromJdn,
      toJdn,
      effectiveNavBounds.minYear,
      effectiveNavBounds.maxYear,
    );
    const sameYears =
      normalized.yearFrom === effectiveYearFrom && normalized.yearTo === effectiveYearTo;
    const sameExact =
      (normalized.exactDateRange?.fromJdn ?? null) === (exactDateRange?.fromJdn ?? null) &&
      (normalized.exactDateRange?.toJdn ?? null) === (exactDateRange?.toJdn ?? null);
    if (sameYears && sameExact) return;

    if (recordHistory) {
      handleRecordZoomStep(effectiveYearFrom, effectiveYearTo, exactDateRange);
    }
    if (focusedEventId && !focusKeepWindow) {
      setFocusKeepWindow(true);
    }
    setSelectedEra('ALL');
    setSelectedReign('ALL');
    setYearFrom(normalized.yearFrom);
    setYearTo(normalized.yearTo);
    setExactDateRange(normalized.exactDateRange);
  }

  function handleRecordZoomCheckpoint() {
    const { effectiveYearFrom, effectiveYearTo } = streamContextRef.current;
    handleRecordZoomStep(effectiveYearFrom, effectiveYearTo, exactDateRange);
  }

  function handleStepBackZoom() {
    if (zoomHistory.length === 0) return;
    const last = zoomHistory[zoomHistory.length - 1];
    preserveViewportScrollAnchor(() => {
      setZoomHistory((prev) => prev.slice(0, -1));
      setSelectedEra('ALL');
      setSelectedReign('ALL');
      if (focusedEventId) {
        setFocusKeepWindow(true);
      }
      setYearFrom(last.from);
      setYearTo(last.to);
      setExactDateRange(last.exactDateRange ?? null);
    });
  }

  function handleZoomByFactor(factor: number, preferredAnchorJdn?: number) {
    const { effectiveYearFrom, effectiveYearTo, effectiveNavBounds, matchingEvents, branches } =
      streamContextRef.current;
    const currentFromJdn = exactDateRange ? exactDateRange.fromJdn : yearStartJdn(effectiveYearFrom);
    const currentToJdn = exactDateRange ? exactDateRange.toJdn : yearEndJdn(effectiveYearTo);
    const currentDays = getInclusiveWindowDays(currentFromJdn, currentToJdn);
    const shouldSmartCenter = factor < 1 && !exactDateRange && currentDays <= 1500;
    const anchorJdn =
      typeof preferredAnchorJdn === 'number'
        ? preferredAnchorJdn
        : shouldSmartCenter
          ? findSmartAnchorJdn(matchingEvents, currentFromJdn, currentToJdn, null, branches)
          : undefined;

    const next = computeZoomedJdnWindow(
      currentFromJdn,
      currentToJdn,
      factor,
      effectiveNavBounds.minYear,
      effectiveNavBounds.maxYear,
      anchorJdn,
    );
    const unchanged =
      next.yearFrom === effectiveYearFrom &&
      next.yearTo === effectiveYearTo &&
      (next.exactDateRange?.fromJdn ?? null) === (exactDateRange?.fromJdn ?? null) &&
      (next.exactDateRange?.toJdn ?? null) === (exactDateRange?.toJdn ?? null);
    if (unchanged) return;

    preserveViewportScrollAnchor(() => {
      setSelectedEra('ALL');
      setSelectedReign('ALL');
      if (next.exactDateRange) {
        handleExactDateRangeChange(next.exactDateRange.fromJdn, next.exactDateRange.toJdn, true);
      } else {
        handleYearRangeChange(next.yearFrom, next.yearTo, true);
      }
    });
  }

  function handleApplySpanPreset(preset: SpanPreset, preferredAnchorJdn?: number) {
    const { effectiveYearFrom, effectiveYearTo, effectiveNavBounds, matchingEvents, branches } =
      streamContextRef.current;
    const currentFromJdn = exactDateRange ? exactDateRange.fromJdn : yearStartJdn(effectiveYearFrom);
    const currentToJdn = exactDateRange ? exactDateRange.toJdn : yearEndJdn(effectiveYearTo);
    const anchorJdn =
      preset === 'week' || preset === 'month' || preset === 1
        ? findSmartAnchorJdn(matchingEvents, currentFromJdn, currentToJdn, preferredAnchorJdn, branches)
        : preferredAnchorJdn;

    const next = computePresetJdnWindow(
      preset,
      currentFromJdn,
      currentToJdn,
      effectiveNavBounds.minYear,
      effectiveNavBounds.maxYear,
      anchorJdn,
    );
    const unchanged =
      next.yearFrom === effectiveYearFrom &&
      next.yearTo === effectiveYearTo &&
      (next.exactDateRange?.fromJdn ?? null) === (exactDateRange?.fromJdn ?? null) &&
      (next.exactDateRange?.toJdn ?? null) === (exactDateRange?.toJdn ?? null);
    if (unchanged) return;

    preserveViewportScrollAnchor(() => {
      setSelectedEra('ALL');
      setSelectedReign('ALL');
      if (next.exactDateRange) {
        handleExactDateRangeChange(next.exactDateRange.fromJdn, next.exactDateRange.toJdn, true);
      } else {
        handleYearRangeChange(next.yearFrom, next.yearTo, true);
      }
    });
  }

  function handleShiftWindow(direction: -1 | 1) {
    const { effectiveYearFrom, effectiveYearTo, effectiveNavBounds } = streamContextRef.current;
    const currentFromJdn = exactDateRange ? exactDateRange.fromJdn : yearStartJdn(effectiveYearFrom);
    const currentToJdn = exactDateRange ? exactDateRange.toJdn : yearEndJdn(effectiveYearTo);
    const next = computeShiftedJdnWindow(
      currentFromJdn,
      currentToJdn,
      direction,
      effectiveNavBounds.minYear,
      effectiveNavBounds.maxYear,
    );
    const unchanged =
      next.yearFrom === effectiveYearFrom &&
      next.yearTo === effectiveYearTo &&
      (next.exactDateRange?.fromJdn ?? null) === (exactDateRange?.fromJdn ?? null) &&
      (next.exactDateRange?.toJdn ?? null) === (exactDateRange?.toJdn ?? null);
    if (unchanged) return;

    preserveViewportScrollAnchor(() => {
      setSelectedEra('ALL');
      setSelectedReign('ALL');
      if (next.exactDateRange) {
        handleExactDateRangeChange(next.exactDateRange.fromJdn, next.exactDateRange.toJdn, true);
      } else {
        handleYearRangeChange(next.yearFrom, next.yearTo, true);
      }
    });
  }

  const lastZoomStep = zoomHistory[zoomHistory.length - 1] ?? null;

  return {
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
  };
}
