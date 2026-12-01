import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { buildPersonDossierIndex, resolvePersonKey } from '../engine/timelineEngine';
import type {
  ComparisonTarget,
  EnrichedEvent,
  MacroEra,
  ModalHistoryItem,
  PersonDossier,
  ResolvedMacroEra,
  RulerPeriod,
  SyncManifest,
} from '../types/timeline';
import { parseComparePairParam, parseWindowRangeParam, resolveUrlYearRange } from './useTimelineUrlSync';

export type ActiveModalState =
  | { type: 'NONE' }
  | { type: 'CARD'; cardId: string }
  | { type: 'REIGN'; rulerId: string }
  | { type: 'ERA'; eraId: string }
  | { type: 'PERSON'; personKey: string }
  | { type: 'WINDOW'; from: number; to: number }
  | { type: 'COMPARE'; pair: { left: ComparisonTarget; right: ComparisonTarget } }
  | { type: 'TRACER'; eventId: string }
  | { type: 'CAMPAIGNS' };

export interface UseModalNavigationOptions {
  initialParams: URLSearchParams;
  manifest: SyncManifest | null;
  enrichedEvents: EnrichedEvent[];
  eventsForPersonScope: EnrichedEvent[];
  rulers: RulerPeriod[];
  resolvedMacroEras: ResolvedMacroEra[];
  personDossiers: Map<string, PersonDossier>;
  personRawToKey: Map<string, string>;
  isPersonIndexReady: boolean;
  setIsPersonIndexReady: Dispatch<SetStateAction<boolean>>;
  timelineBounds: { minYear: number; maxYear: number };
  isFullyHydrated: boolean;
  focusedEventId: string | null;
  setFocusedEventId: Dispatch<SetStateAction<string | null>>;
  ensureAllModulesLoaded: (options?: { priority?: boolean }) => Promise<void>;
}

export function useModalNavigation({
  initialParams,
  manifest,
  enrichedEvents,
  eventsForPersonScope,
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
}: UseModalNavigationOptions) {
  const [activeModal, setActiveModal] = useState<ActiveModalState>(() => {
    const initialCardId = initialParams.get('card');
    if (initialCardId) return { type: 'CARD', cardId: initialCardId };
    const initialRulerId = initialParams.get('ruler');
    if (initialRulerId) return { type: 'REIGN', rulerId: initialRulerId };
    const initialPersonKey = initialParams.get('person');
    if (initialPersonKey) return { type: 'PERSON', personKey: initialPersonKey };
    const initialEraId = initialParams.get('era');
    if (initialEraId) return { type: 'ERA', eraId: initialEraId };
    const initialWindowRange = parseWindowRangeParam(initialParams.get('window'));
    if (initialWindowRange) {
      return { type: 'WINDOW', from: initialWindowRange.from, to: initialWindowRange.to };
    }
    const initialComparePair = parseComparePairParam(initialParams.get('compare'));
    if (initialComparePair) {
      return { type: 'COMPARE', pair: initialComparePair };
    }
    return { type: 'NONE' };
  });
  const [modalHistory, setModalHistory] = useState<ModalHistoryItem[]>([]);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);

  // Глобальный шорткат Ctrl+K / ⌘K для быстрого поиска по всему атласу
  useEffect(() => {
    function handleGlobalKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    }
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  const handleCloseAllModals = useCallback(() => {
    setActiveModal({ type: 'NONE' });
    setModalHistory([]);
  }, []);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[aria-modal="true"]')) {
        if (activeModal.type !== 'NONE') {
          handleCloseAllModals();
        } else if (focusedEventId) {
          setFocusedEventId(null);
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeModal.type, focusedEventId, handleCloseAllModals, setFocusedEventId]);

  const activeCardId = activeModal.type === 'CARD' ? activeModal.cardId : null;
  const activeRulerModalId = activeModal.type === 'REIGN' ? activeModal.rulerId : null;
  const activePersonModalKey = activeModal.type === 'PERSON' ? activeModal.personKey : null;
  const activeEraModalId = activeModal.type === 'ERA' ? activeModal.eraId : null;
  const activeWindowModalRange = useMemo(
    () => (activeModal.type === 'WINDOW' ? { from: activeModal.from, to: activeModal.to } : null),
    [activeModal],
  );

  const handlePopModalFromUrl = useCallback(
    ({
      cardId,
      rulerId,
      personKey,
      eraId,
      windowRange,
      comparePair,
    }: {
      cardId: string | null;
      rulerId: string | null;
      personKey: string | null;
      eraId: string | null;
      windowRange: { from: number; to: number } | null;
      comparePair?: { left: ComparisonTarget; right: ComparisonTarget } | null;
    }) => {
      if (cardId) {
        setActiveModal({ type: 'CARD', cardId });
      } else if (rulerId) {
        setActiveModal({ type: 'REIGN', rulerId });
      } else if (personKey) {
        setActiveModal({ type: 'PERSON', personKey });
      } else if (eraId) {
        setActiveModal({ type: 'ERA', eraId });
      } else if (windowRange) {
        setActiveModal({ type: 'WINDOW', from: windowRange.from, to: windowRange.to });
      } else if (comparePair) {
        setActiveModal({ type: 'COMPARE', pair: comparePair });
      } else {
        setActiveModal((prev) =>
          prev.type === 'CARD' ||
          prev.type === 'REIGN' ||
          prev.type === 'PERSON' ||
          prev.type === 'ERA' ||
          prev.type === 'WINDOW' ||
          prev.type === 'COMPARE'
            ? { type: 'NONE' }
            : prev,
        );
      }
    },
    [],
  );

  const activeCardObj = useMemo(
    () =>
      activeModal.type === 'CARD'
        ? (enrichedEvents.find((e) => e.id === activeModal.cardId) ?? null)
        : null,
    [activeModal, enrichedEvents],
  );

  const activeRulerObj = useMemo(
    () =>
      activeModal.type === 'REIGN'
        ? (rulers.find((r) => r.id === activeModal.rulerId) ?? null)
        : null,
    [activeModal, rulers],
  );

  const activeEraObj = useMemo<MacroEra | null>(
    () =>
      activeModal.type === 'ERA'
        ? (manifest?.macroEras.find((e) => e.id === activeModal.eraId) ?? null)
        : null,
    [activeModal, manifest],
  );

  const activePersonObj = useMemo(
    () =>
      activeModal.type === 'PERSON'
        ? (personDossiers.get(activeModal.personKey) ?? null)
        : null,
    [activeModal, personDossiers],
  );

  const activeWindowRange = useMemo(
    () =>
      activeModal.type === 'WINDOW'
        ? resolveUrlYearRange(activeModal.from, activeModal.to, timelineBounds, isFullyHydrated)
        : null,
    [activeModal, timelineBounds, isFullyHydrated],
  );

  const activeComparePair = useMemo(
    () => (activeModal.type === 'COMPARE' ? activeModal.pair : null),
    [activeModal],
  );

  const activeTracerEvent = useMemo(
    () =>
      activeModal.type === 'TRACER'
        ? (enrichedEvents.find((e) => e.id === activeModal.eventId) ?? null)
        : null,
    [activeModal, enrichedEvents],
  );

  const activeDocumentTitle = useMemo(() => {
    if (activeCardObj) return `${activeCardObj.title} (${activeCardObj.period})`;
    if (activeRulerObj) return `${activeRulerObj.ruler} (${activeRulerObj.reignPeriod})`;
    if (activeEraObj) return `${activeEraObj.title} (${activeEraObj.period})`;
    if (activePersonObj) return activePersonObj.displayName;
    if (activeWindowRange) return `Срез ${activeWindowRange.from}–${activeWindowRange.to} гг.`;
    if (activeComparePair) return 'Сравнение периодов и правлений';
    if (activeTracerEvent) return `Цепочка: ${activeTracerEvent.title}`;
    return null;
  }, [
    activeCardObj,
    activeRulerObj,
    activeEraObj,
    activePersonObj,
    activeWindowRange,
    activeComparePair,
    activeTracerEvent,
  ]);

  const modalStateRef = useRef({
    activeModal,
    activeCardObj,
    activeRulerObj,
    activeEraObj,
    activePersonObj,
    activeWindowRange,
    activeComparePair,
    activeTracerEvent,
    personDossiers,
    personRawToKey,
    eventsForPersonScope,
    rulers,
    isPersonIndexReady,
  });
  modalStateRef.current = {
    activeModal,
    activeCardObj,
    activeRulerObj,
    activeEraObj,
    activePersonObj,
    activeWindowRange,
    activeComparePair,
    activeTracerEvent,
    personDossiers,
    personRawToKey,
    eventsForPersonScope,
    rulers,
    isPersonIndexReady,
  };

  const pushCurrentModalToHistory = useCallback(() => {
    const {
      activeCardObj: curCard,
      activeRulerObj: curRuler,
      activeEraObj: curEra,
      activePersonObj: curPerson,
      activeWindowRange: curWindow,
      activeComparePair: curCompare,
      activeTracerEvent: curTraced,
      activeModal: curModal,
    } = modalStateRef.current;

    if (curCard) {
      setModalHistory((prev) => [
        ...prev.slice(-9),
        { type: 'card', id: curCard.id, label: `${curCard.period} ${curCard.title}` },
      ]);
    } else if (curRuler) {
      setModalHistory((prev) => [
        ...prev.slice(-9),
        { type: 'ruler', id: curRuler.id, label: `${curRuler.shortRuler} (${curRuler.reignPeriod})` },
      ]);
    } else if (curEra) {
      setModalHistory((prev) => [
        ...prev.slice(-9),
        { type: 'era', id: curEra.id, label: curEra.shortTitle || curEra.title },
      ]);
    } else if (curPerson) {
      setModalHistory((prev) => [
        ...prev.slice(-9),
        { type: 'person', id: curPerson.key, label: curPerson.displayName },
      ]);
    } else if (curWindow) {
      setModalHistory((prev) => [
        ...prev.slice(-9),
        {
          type: 'window',
          id: `${curWindow.from}-${curWindow.to}`,
          label: `Окно ${curWindow.from}–${curWindow.to}`,
          windowRange: curWindow,
        },
      ]);
    } else if (curCompare) {
      setModalHistory((prev) => [
        ...prev.slice(-9),
        {
          type: 'compare',
          id: 'compare',
          label: 'Сравнение периодов',
          comparePair: curCompare,
        },
      ]);
    } else if (curTraced) {
      setModalHistory((prev) => [
        ...prev.slice(-9),
        {
          type: 'tracer',
          id: curTraced.id,
          label: `Цепочка: ${curTraced.title}`,
        },
      ]);
    } else if (curModal.type === 'CAMPAIGNS') {
      setModalHistory((prev) => [
        ...prev.slice(-9),
        {
          type: 'campaigns',
          id: 'campaigns',
          label: 'Режим кампаний',
        },
      ]);
    }
  }, []);

  const transitionToModal = useCallback(
    (nextModal: Exclude<ActiveModalState, { type: 'NONE' }>) => {
      if (modalStateRef.current.activeModal.type !== 'NONE') {
        pushCurrentModalToHistory();
      } else {
        setModalHistory([]);
      }
      setActiveModal(nextModal);
    },
    [pushCurrentModalToHistory],
  );

  const handleOpenCardModal = useCallback(
    (cardId: string) => {
      const cur = modalStateRef.current.activeModal;
      if (cur.type === 'CARD' && cur.cardId === cardId) return;
      transitionToModal({ type: 'CARD', cardId });
    },
    [transitionToModal],
  );

  const handleOpenCampaignCatalogModal = useCallback(() => {
    const cur = modalStateRef.current.activeModal;
    if (cur.type === 'CAMPAIGNS') return;
    transitionToModal({ type: 'CAMPAIGNS' });
  }, [transitionToModal]);

  const handleOpenCausalTracer = useCallback(
    (eventId: string) => {
      void ensureAllModulesLoaded({ priority: true });
      const cur = modalStateRef.current.activeModal;
      if (cur.type === 'TRACER' && cur.eventId === eventId) return;
      transitionToModal({ type: 'TRACER', eventId });
    },
    [ensureAllModulesLoaded, transitionToModal],
  );

  const handleOpenPeriodModal = useCallback(
    (rulerId: string) => {
      const cur = modalStateRef.current.activeModal;
      if (cur.type === 'REIGN' && cur.rulerId === rulerId) return;
      transitionToModal({ type: 'REIGN', rulerId });
    },
    [transitionToModal],
  );

  const handleOpenEraModal = useCallback(
    (eraId: string) => {
      const cur = modalStateRef.current.activeModal;
      if (cur.type === 'ERA' && cur.eraId === eraId) return;
      transitionToModal({ type: 'ERA', eraId });
    },
    [transitionToModal],
  );

  const handleOpenPersonModal = useCallback(
    (personKeyOrName: string) => {
      const state = modalStateRef.current;
      let dossiers = state.personDossiers;
      let rawToKey = state.personRawToKey;
      if (dossiers.size === 0 && state.eventsForPersonScope.length > 0) {
        const built = buildPersonDossierIndex(state.eventsForPersonScope, state.rulers);
        dossiers = built.dossiers;
        rawToKey = built.rawToKey;
        if (!state.isPersonIndexReady) {
          setIsPersonIndexReady(true);
        }
      }
      const resolvedKey =
        resolvePersonKey(personKeyOrName, dossiers, rawToKey) || personKeyOrName;
      if (!dossiers.has(resolvedKey)) return;
      if (state.activeModal.type === 'PERSON' && state.activeModal.personKey === resolvedKey) return;
      transitionToModal({ type: 'PERSON', personKey: resolvedKey });
    },
    [transitionToModal, setIsPersonIndexReady],
  );

  const handleOpenWindowModal = useCallback(
    (fromVal: number, toVal: number) => {
      const from = Math.min(fromVal, toVal);
      const to = Math.max(fromVal, toVal);
      const cur = modalStateRef.current.activeModal;
      if (cur.type === 'WINDOW' && cur.from === from && cur.to === to) {
        return;
      }
      transitionToModal({ type: 'WINDOW', from, to });
    },
    [transitionToModal],
  );

  const handleOpenCompareModal = useCallback(
    (pair: { left: ComparisonTarget; right: ComparisonTarget }) => {
      transitionToModal({ type: 'COMPARE', pair });
    },
    [transitionToModal],
  );

  const handleCompareWithRuler = useCallback(
    (rulerId: string) => {
      const peter = rulers.find((r) => /п[её]тр\s+i\b/i.test(r.shortRuler));
      const alex2 = rulers.find((r) => /александр\s+ii\b/i.test(r.shortRuler));
      const counterpart =
        (peter && peter.id !== rulerId ? peter : undefined) ??
        (alex2 && alex2.id !== rulerId ? alex2 : undefined) ??
        rulers.find((r) => r.id !== rulerId) ??
        rulers[0];
      if (!counterpart) return;
      handleOpenCompareModal({
        left: { kind: 'ruler', rulerId },
        right: { kind: 'ruler', rulerId: counterpart.id },
      });
    },
    [rulers, handleOpenCompareModal],
  );

  const handleCompareWithEra = useCallback(
    (eraId: string) => {
      const counterpart =
        resolvedMacroEras.find((e) => e.id !== eraId) ?? resolvedMacroEras[0];
      if (!counterpart) return;
      handleOpenCompareModal({
        left: { kind: 'era', eraId },
        right: { kind: 'era', eraId: counterpart.id },
      });
    },
    [resolvedMacroEras, handleOpenCompareModal],
  );

  const handleCompareWithWindow = useCallback(
    (from: number, to: number) => {
      const isNorthernWar = from === 1700 && to === 1721;
      handleOpenCompareModal({
        left: { kind: 'window', from, to },
        right: isNorthernWar
          ? { kind: 'window', from: 1853, to: 1856 }
          : { kind: 'window', from: 1700, to: 1721 },
      });
    },
    [handleOpenCompareModal],
  );

  const handleModalNavigateBack = useCallback(() => {
    if (modalHistory.length === 0) return;
    const last = modalHistory[modalHistory.length - 1];
    setModalHistory((prev) => prev.slice(0, -1));
    if (last.type === 'card') {
      setActiveModal({ type: 'CARD', cardId: last.id });
    } else if (last.type === 'ruler') {
      setActiveModal({ type: 'REIGN', rulerId: last.id });
    } else if (last.type === 'era') {
      setActiveModal({ type: 'ERA', eraId: last.id });
    } else if (last.type === 'person') {
      setActiveModal({ type: 'PERSON', personKey: last.id });
    } else if (last.type === 'window' && last.windowRange) {
      setActiveModal({
        type: 'WINDOW',
        from: last.windowRange.from,
        to: last.windowRange.to,
      });
    } else if (last.type === 'compare' && last.comparePair) {
      setActiveModal({ type: 'COMPARE', pair: last.comparePair });
    } else if (last.type === 'tracer') {
      setActiveModal({ type: 'TRACER', eventId: last.id });
    } else if (last.type === 'campaigns') {
      setActiveModal({ type: 'CAMPAIGNS' });
    }
  }, [modalHistory]);

  return {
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
  };
}
