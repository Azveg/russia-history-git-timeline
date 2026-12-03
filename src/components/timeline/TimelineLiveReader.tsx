import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crosshair,
  Crown,
  ExternalLink,
  GitBranch,
  Globe2,
  Layers,
  Link2,
  MapPin,
  Shield,
  Swords,
  Users,
  X,
} from 'lucide-react';
import { Fragment, Suspense, memo, useEffect, useMemo, useRef, useState } from 'react';
import { lazyWithRetry } from '../../utils/lazyWithRetry';

const LazyAtlasMapPanel = lazyWithRetry(() =>
  import('../AtlasMapPanel').then((m) => ({ default: m.AtlasMapPanel })),
);
import { useDossierTabs } from '../../hooks/useDossierTabs';
import type {
  BranchDefinition,
  CampaignPackRegistryEntry,
  EnrichedEvent,
  EraEventSphereId,
  RulerPeriod,
} from '../../types/timeline';
import {
  CHRONICLE_SPHERE_LABELS,
  type TimelineDisplayMode,
} from './timelineChronicleModel';
import { ArchivalSourceAndDebateSection } from '../ArchivalSourceAndDebateSection';
import { LinkGrammarLegend, LinkStrokeIndicator } from '../LinkStrokeIndicator';

type ReaderTabId = 'essence' | 'links' | 'concurrent';

export interface ReaderLinkItem {
  targetEvent: EnrichedEvent;
  branchLabel: string;
  rowDelta: number | null;
  yearDelta: number;
  isHiddenBranch: boolean;
  linkLabel?: string;
  linkType?: string;
  isExternalAtlas?: boolean;
  direction: 'up' | 'down' | 'off';
}

interface TimelineLiveReaderProps {
  event: EnrichedEvent | null;
  selectedRuler?: RulerPeriod | null;
  selectedRulerEvents?: EnrichedEvent[];
  sphereId: EraEventSphereId | null;
  branch: BranchDefinition | undefined;
  branches: BranchDefinition[];
  rulers: RulerPeriod[];
  currentIndex: number;
  totalCount: number;
  hasPrev: boolean;
  hasNext: boolean;
  isFocused: boolean;
  linkItems: ReaderLinkItem[];
  linkedCampaignPack?: CampaignPackRegistryEntry | null;
  onOpenCampaign?: (campaignId: string) => void;
  onOpenCausalTracer?: (eventId: string) => void;
  onStep: (direction: -1 | 1) => void;
  onSelectEvent: (eventId: string) => void;
  onSelectRuler?: (rulerId: string) => void;
  onClearSelectedRuler?: () => void;
  onSelectYearRange?: (from: number, to: number) => void;
  onJumpToEvent: (eventId: string) => void;
  onOpenCardModal: (eventId: string) => void;
  onOpenPeriodModal: (rulerId: string) => void;
  onOpenPersonModal?: (personKeyOrRaw: string) => void;
  onToggleFocusEvent: (eventId: string) => void;
  displayMode?: TimelineDisplayMode;
  onShowInGraph?: (eventId: string) => void;
  onShowInBands?: (eventId: string) => void;
  onCloseMobileSheet?: () => void;
  variant?: 'sidebar' | 'sheet';
}

export const TimelineLiveReader = memo(function TimelineLiveReader({
  event,
  selectedRuler = null,
  selectedRulerEvents = [],
  sphereId,
  branch,
  branches,
  rulers,
  currentIndex,
  totalCount,
  hasPrev,
  hasNext,
  isFocused,
  linkItems,
  linkedCampaignPack,
  onOpenCampaign,
  onOpenCausalTracer,
  onStep,
  onSelectEvent,
  onSelectRuler,
  onClearSelectedRuler,
  onSelectYearRange,
  onJumpToEvent,
  onOpenCardModal,
  onOpenPeriodModal,
  onOpenPersonModal,
  onToggleFocusEvent,
  displayMode = 'graph',
  onShowInGraph,
  onShowInBands,
  onCloseMobileSheet,
  variant = 'sidebar',
}: TimelineLiveReaderProps) {
  const [activeTab, setActiveTab] = useState<ReaderTabId>('essence');
  const { handleTabKeyDown, tabProps, panelProps } = useDossierTabs(activeTab);
  const [visibleConcurrentCount, setVisibleConcurrentCount] = useState(8);
  const [showMinimap, setShowMinimap] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const readerMapEvents = useMemo(() => {
    if (!event) return [];
    const seen = new Set<string>([event.id]);
    const list: EnrichedEvent[] = [event];
    for (const item of linkItems.slice(0, 6)) {
      if (!seen.has(item.targetEvent.id)) {
        seen.add(item.targetEvent.id);
        list.push(item.targetEvent);
      }
    }
    return list;
  }, [event, linkItems]);

  useEffect(() => {
    setVisibleConcurrentCount(8);
  }, [event?.id]);

  const branchById = useMemo(
    () => new Map(branches.map((b) => [b.id, b])),
    [branches],
  );

  const primaryRuler = useMemo(() => {
    if (!event) return null;
    if (event.overlappingRulers.length > 0) {
      return rulers.find((r) => r.id === event.overlappingRulers[0].id) ?? null;
    }
    return null;
  }, [event, rulers]);

  const concurrentList = useMemo(() => {
    if (!event || activeTab !== 'concurrent') return [];
    return event.concurrentEvents;
  }, [event, activeTab]);

  if (selectedRuler) {
    const rulerIdx = rulers.findIndex((r) => r.id === selectedRuler.id);
    const hasPrevRuler = Boolean(onSelectRuler && rulerIdx > 0);
    const hasNextRuler = Boolean(onSelectRuler && rulerIdx >= 0 && rulerIdx < rulers.length - 1);
    const stepRuler = (direction: -1 | 1) => {
      if (!onSelectRuler || rulerIdx < 0) return;
      const target = rulers[rulerIdx + direction];
      if (target) onSelectRuler(target.id);
    };

    return (
      <section
        aria-label="Живая читалка выбранного правления"
        className={`rounded-2xl border border-amber-500/30 bg-[#0b1325]/98 shadow-xl overflow-hidden flex flex-col ${
          variant === 'sheet'
            ? 'max-h-[82dvh] pb-[env(safe-area-inset-bottom)]'
            : 'min-h-0 flex-1'
        }`}
      >
        <div className="px-3.5 py-2 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!hasPrevRuler}
              onClick={() => stepRuler(-1)}
              aria-label="Предыдущее правление"
              title="Предыдущее правление"
              className={`min-h-8 px-2 py-1 rounded-lg border text-xs font-mono inline-flex items-center gap-1 transition-colors ${
                hasPrevRuler
                  ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200 hover:text-amber-200 cursor-pointer'
                  : 'bg-slate-950 border-slate-800/70 text-slate-600 cursor-not-allowed'
              }`}
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Назад</span>
            </button>

            <button
              type="button"
              disabled={!hasNextRuler}
              onClick={() => stepRuler(1)}
              aria-label="Следующее правление"
              title="Следующее правление"
              className={`min-h-8 px-2 py-1 rounded-lg border text-xs font-mono inline-flex items-center gap-1 transition-colors ${
                hasNextRuler
                  ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200 hover:text-amber-200 cursor-pointer'
                  : 'bg-slate-950 border-slate-800/70 text-slate-600 cursor-not-allowed'
              }`}
            >
              <span>Далее</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {event && onClearSelectedRuler && (
              <button
                type="button"
                onClick={onClearSelectedRuler}
                className="px-2 py-1 rounded-md bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-[11px] font-mono text-slate-300 hover:text-amber-200 transition-colors cursor-pointer"
                title="Вернуться к аннотации выбранного события"
              >
                К событию
              </button>
            )}
            {rulers.length > 0 && rulerIdx >= 0 && (
              <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                {rulerIdx + 1} / {rulers.length}
              </span>
            )}
            {onCloseMobileSheet && (
              <button
                type="button"
                onClick={onCloseMobileSheet}
                aria-label="Свернуть читалку"
                className="min-w-9 min-h-9 p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="px-4 py-3 border-b border-slate-800/80 space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-slate-400">
            <span className="inline-flex items-center gap-1 text-amber-300 font-bold tabular-nums">
              <Crown className="w-3 h-3 text-amber-400 shrink-0" />
              <span>{selectedRuler.reignPeriod}</span>
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="text-amber-200/90">Правление</span>
            {selectedRuler.center && (
              <>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="truncate">{selectedRuler.center}</span>
              </>
            )}
          </div>

          <h3 className="font-serif text-lg sm:text-xl font-bold text-white leading-snug text-balance">
            {selectedRuler.ruler}
          </h3>

          {(selectedRuler.dynastyOrTitle || selectedRuler.lifeYears) && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
              {selectedRuler.dynastyOrTitle && <span>{selectedRuler.dynastyOrTitle}</span>}
              {selectedRuler.dynastyOrTitle && selectedRuler.lifeYears && (
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
              )}
              {selectedRuler.lifeYears && (
                <span className="font-mono text-[11px] tabular-nums">
                  Годы жизни: {selectedRuler.lifeYears}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="p-4 overflow-y-auto overscroll-contain flex-1 min-h-0 space-y-3.5">
          {selectedRuler.reignTitle && (
            <p className="text-xs sm:text-sm font-medium text-slate-200 leading-relaxed">
              {selectedRuler.reignTitle}
            </p>
          )}

          {selectedRuler.reignThesis && (
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed whitespace-pre-line">
              {selectedRuler.reignThesis}
            </p>
          )}

          {selectedRuler.biography && selectedRuler.biography !== selectedRuler.reignThesis && (
            <p className="text-xs text-slate-400 leading-relaxed whitespace-pre-line">
              {selectedRuler.biography}
            </p>
          )}

          {selectedRuler.keyActions && selectedRuler.keyActions.length > 0 && (
            <div className="pt-3 border-t border-slate-800/80 space-y-2">
              <div className="text-[11px] font-mono text-amber-300/90 uppercase tracking-wider">
                Ключевые деяния ({selectedRuler.keyActions.length})
              </div>
              <div className="divide-y divide-slate-800/60">
                {selectedRuler.keyActions.slice(0, 6).map((act, idx) => (
                  <div key={`${act.title}-${idx}`} className="py-2 first:pt-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-amber-300/90 tabular-nums">
                        {act.year}
                      </span>
                      {act.eventId && (
                        <button
                          type="button"
                          onClick={() => onSelectEvent(act.eventId!)}
                          className="text-[11px] font-mono text-sky-300 hover:text-sky-200 underline underline-offset-2 cursor-pointer"
                        >
                          К событию →
                        </button>
                      )}
                    </div>
                    <div className="text-xs font-semibold text-white">{act.title}</div>
                    <p className="text-xs text-slate-400 leading-relaxed mt-0.5">{act.summary}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {selectedRulerEvents.length > 0 && (
            <div className="pt-3 border-t border-slate-800/80 space-y-2">
              <div className="text-[11px] font-mono text-slate-400 flex items-center justify-between">
                <span>События в текущем окне</span>
                <span className="tabular-nums">{selectedRulerEvents.length}</span>
              </div>
              <div className="divide-y divide-slate-800/70 rounded-xl border border-slate-800/80 bg-slate-950/60 overflow-hidden">
                {selectedRulerEvents.slice(0, 8).map((rev) => {
                  const rBranch = branchById.get(rev.task);
                  return (
                    <button
                      key={rev.id}
                      type="button"
                      onClick={() => onSelectEvent(rev.id)}
                      className="w-full text-left px-3 py-2 hover:bg-slate-900 transition-colors cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="text-amber-300 font-semibold tabular-nums shrink-0">
                          {rev.period}
                        </span>
                        <span className="text-slate-400 truncate">
                          {rBranch?.label || rev.task}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-white mt-0.5 leading-snug">
                        {rev.title}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {selectedRuler.legacy && (
            <div className="pt-3 border-t border-slate-800/80 space-y-1">
              <div className="text-[11px] font-mono text-amber-300/90 uppercase tracking-wider">
                Итоги и наследие
              </div>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                {selectedRuler.legacy}
              </p>
            </div>
          )}
        </div>

        <div className="px-3.5 py-2.5 border-t border-slate-800 bg-slate-950/85 flex items-center justify-between gap-2">
          {onSelectYearRange ? (
            <button
              type="button"
              onClick={() => onSelectYearRange(selectedRuler.startYear, selectedRuler.endYear)}
              className="min-h-8 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-mono text-slate-200 hover:text-amber-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              title="Сузить окно времени до лет этого правления"
            >
              <CalendarRange className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Окно правления</span>
            </button>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={() => onOpenPeriodModal(selectedRuler.id)}
            className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-mono font-semibold text-amber-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            title="Открыть полное досье правления"
          >
            <span>Досье →</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>
      </section>
    );
  }

  if (!event) {
    return (
      <section className="rounded-2xl border border-slate-800/90 bg-[#0b1325]/95 p-4 space-y-2 shadow-lg">
        <div className="flex items-center gap-1.5 text-xs font-mono text-amber-300">
          <BookOpen className="w-3.5 h-3.5 shrink-0" />
          <span>Живая читалка</span>
        </div>
        <p className="text-xs text-slate-400 leading-relaxed">
          Выберите любое событие в графе, на карте полос или в хронике — здесь сразу откроются
          подробности, связи и синхронный контекст с листанием «Назад / Далее».
        </p>
      </section>
    );
  }

  const concurrentTotal = event.concurrentCount ?? event.concurrentEvents.length;
  const upLinks = linkItems.filter((l) => l.direction === 'up');
  const downLinks = linkItems.filter((l) => l.direction === 'down');
  const offLinks = linkItems.filter((l) => l.direction === 'off');

  return (
    <section
      onTouchStart={(eventTouch) => {
        if (variant !== 'sheet' || eventTouch.touches.length !== 1) return;
        const touch = eventTouch.touches[0];
        touchStartRef.current = { x: touch.clientX, y: touch.clientY };
      }}
      onTouchEnd={(eventTouch) => {
        if (variant !== 'sheet' || !touchStartRef.current || eventTouch.changedTouches.length !== 1) {
          touchStartRef.current = null;
          return;
        }
        const touch = eventTouch.changedTouches[0];
        const dx = touch.clientX - touchStartRef.current.x;
        const dy = touch.clientY - touchStartRef.current.y;
        touchStartRef.current = null;
        if (Math.abs(dx) >= 56 && Math.abs(dy) <= 40 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          if (dx < 0 && hasNext) {
            onStep(1);
          } else if (dx > 0 && hasPrev) {
            onStep(-1);
          }
        }
      }}
      onKeyDown={(event) => {
        const target = event.target;
        if (event.defaultPrevented || event.ctrlKey || event.metaKey ||
          (target instanceof HTMLElement && (target.isContentEditable ||
            ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)))) return;
        const previous = event.altKey ? event.key === 'ArrowLeft' : event.key.toLowerCase() === 'k';
        const next = event.altKey ? event.key === 'ArrowRight' : event.key.toLowerCase() === 'j';
        if ((previous && hasPrev) || (next && hasNext)) {
          event.preventDefault();
          onStep(previous ? -1 : 1);
        }
      }}
      aria-label="Живая читалка выбранного события"
      className={`rounded-2xl border border-amber-500/30 bg-[#0b1325]/98 shadow-xl overflow-hidden flex flex-col ${
        variant === 'sheet'
          ? 'max-h-[82dvh] pb-[env(safe-area-inset-bottom)]'
          : 'min-h-0 flex-1'
      }`}
    >
      {/* Верхняя панель листания Предыдущее / Следующее */}
      <div className="px-3.5 py-2 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={!hasPrev}
            onClick={() => onStep(-1)}
            aria-label="Предыдущее событие"
            title="Предыдущее событие (Alt+← или K)"
            className={`min-h-8 px-2 py-1 rounded-lg border text-xs font-mono inline-flex items-center gap-1 transition-colors ${
              hasPrev
                ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200 hover:text-amber-200 cursor-pointer'
                : 'bg-slate-950 border-slate-800/70 text-slate-600 cursor-not-allowed'
            }`}
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Назад</span>
          </button>

          <button
            type="button"
            disabled={!hasNext}
            onClick={() => onStep(1)}
            aria-label="Следующее событие"
            title="Следующее событие (Alt+→ или J)"
            className={`min-h-8 px-2 py-1 rounded-lg border text-xs font-mono inline-flex items-center gap-1 transition-colors ${
              hasNext
                ? 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200 hover:text-amber-200 cursor-pointer'
                : 'bg-slate-950 border-slate-800/70 text-slate-600 cursor-not-allowed'
            }`}
          >
            <span>Далее</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {variant !== 'sheet' && (
            <span
              className="hidden xl:inline font-mono text-[10px] text-slate-500"
              title="Клавиши быстрого листания: J (далее) / K (назад)"
            >
              J / K
            </span>
          )}
          {totalCount > 0 && currentIndex >= 0 && (
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              {currentIndex + 1} / {totalCount}
            </span>
          )}
          {onCloseMobileSheet && (
            <button
              type="button"
              onClick={onCloseMobileSheet}
              aria-label="Свернуть читалку"
              className="min-w-9 min-h-9 p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Заголовок и тихий паспорт события */}
      <div className="px-4 py-3 border-b border-slate-800/80 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-slate-400">
          <span className="font-bold text-amber-300 tabular-nums">{event.period}</span>
          {sphereId && (
            <>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="text-sky-300/90">{CHRONICLE_SPHERE_LABELS[sphereId]}</span>
            </>
          )}
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="truncate">{branch?.label || event.task}</span>
        </div>

        <h3 className="font-serif text-lg sm:text-xl font-bold text-white leading-snug text-balance">
          {event.title}
        </h3>

        {primaryRuler && (
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <Crown className="w-3.5 h-3.5 text-amber-400/85 shrink-0" />
            <button
              type="button"
              onClick={() => onOpenPeriodModal(primaryRuler.id)}
              className="text-slate-300 hover:text-amber-200 underline decoration-amber-400/35 hover:decoration-amber-300 underline-offset-4 transition-colors cursor-pointer truncate tabular-nums"
              title={`Открыть досье правления: ${primaryRuler.ruler}`}
            >
              {primaryRuler.shortRuler} ({primaryRuler.reignPeriod})
            </button>
          </div>
        )}
      </div>

      {/* 3 компактные вкладки читалки */}
      <div
        className="px-3 pt-2 border-b border-slate-800/80 bg-slate-950/50 flex items-center gap-1"
        role="tablist"
        aria-label="Разделы живой читалки"
        onKeyDown={handleTabKeyDown}
      >
        <button
          type="button"
          {...tabProps('essence')}
          onClick={() => setActiveTab('essence')}
          className={`px-2.5 py-1.5 text-xs font-mono border-b-2 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
            activeTab === 'essence'
              ? 'border-amber-400 text-amber-200 font-semibold'
              : 'border-transparent text-slate-400 hover:text-white'
          }`}
        >
          Суть
        </button>

        <button
          type="button"
          {...tabProps('links')}
          onClick={() => setActiveTab('links')}
          className={`px-2.5 py-1.5 text-xs font-mono border-b-2 transition-colors cursor-pointer whitespace-nowrap tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
            activeTab === 'links'
              ? 'border-amber-400 text-amber-200 font-semibold'
              : 'border-transparent text-slate-400 hover:text-white'
          }`}
        >
          Связи ({linkItems.length})
        </button>

        <button
          type="button"
          {...tabProps('concurrent')}
          onClick={() => setActiveTab('concurrent')}
          className={`px-2.5 py-1.5 text-xs font-mono border-b-2 transition-colors cursor-pointer whitespace-nowrap tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
            activeTab === 'concurrent'
              ? 'border-amber-400 text-amber-200 font-semibold'
              : 'border-transparent text-slate-400 hover:text-white'
          }`}
        >
          Синхронно ({concurrentTotal})
        </button>
      </div>

      {/* Прокручиваемое тело активной вкладки */}
      <div className="p-4 overflow-y-auto overscroll-contain flex-1 min-h-0 space-y-3.5">
        {activeTab === 'essence' && (
          <div {...panelProps('essence')} className="space-y-3.5">
            {event.subtitle && (
              <p className="text-xs sm:text-sm font-medium text-slate-200 leading-relaxed">
                {event.subtitle}
              </p>
            )}

            {event.details && (
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed whitespace-pre-line">
                {event.details}
              </p>
            )}

            <ArchivalSourceAndDebateSection
              eventId={event.id}
              primaryExcerpt={event.primaryExcerpt}
              historiographyDebate={event.historiographyDebate}
              variant="reader"
            />

            {event.outcomesByScope &&
            (event.outcomesByScope.russia || event.outcomesByScope.world) ? (
              <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
                <div className="text-[11px] font-mono text-amber-300/90 uppercase tracking-wider">
                  Итоги · Россия и мир
                </div>
                <div className="divide-y divide-slate-800/70 space-y-2.5">
                  {event.outcomesByScope.russia && (
                    <div className="space-y-1">
                      <div className="text-[11px] font-mono text-amber-300 font-semibold">
                        Для России
                      </div>
                      <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                        {event.outcomesByScope.russia}
                      </p>
                    </div>
                  )}
                  {event.outcomesByScope.world && (
                    <div className="pt-2.5 space-y-1">
                      <div className="text-[11px] font-mono text-sky-300 font-semibold">
                        Для мира
                      </div>
                      <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                        {event.outcomesByScope.world}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              event.outcome && (
                <div className="pt-3 border-t border-slate-800/80 space-y-1">
                  <div className="text-[11px] font-mono text-amber-300/90 uppercase tracking-wider">
                    Итог и значение
                  </div>
                  <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                    {event.outcome}
                  </p>
                </div>
              )
            )}

            {event.operationProfile && (
              <div className="pt-3 border-t border-slate-800/80 space-y-2">
                <div className="text-[11px] font-mono text-amber-300/90 uppercase tracking-wider inline-flex items-center gap-1.5">
                  <Shield className="w-3 h-3 shrink-0" />
                  <span>Операционный паспорт</span>
                </div>
                {event.operationProfile.strategicObjective && (
                  <p className="text-xs text-slate-300 leading-relaxed">
                    <span className="font-mono text-[11px] text-slate-400">Цель: </span>
                    {event.operationProfile.strategicObjective}
                  </p>
                )}
                {event.operationProfile.belligerents &&
                  event.operationProfile.belligerents.length > 0 && (
                    <div className="divide-y divide-slate-800/70 border-y border-slate-800/70 text-xs">
                      {event.operationProfile.belligerents.map((b, idx) => (
                        <div key={`${b.side}-${idx}`} className="py-2 space-y-0.5">
                          <div className="font-semibold text-white">{b.side}</div>
                          {b.commanders.length > 0 && (
                            <div className="text-[11px] text-slate-300">
                              <span className="font-mono text-slate-400">Командование: </span>
                              {b.commanders.join(' · ')}
                            </div>
                          )}
                          {(b.forces || b.casualties) && (
                            <div className="text-[11px] font-mono text-slate-400 tabular-nums space-y-0.5">
                              {b.forces && <div>Силы: {b.forces}</div>}
                              {b.casualties && (
                                <div className="text-amber-200/90">Потери: {b.casualties}</div>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
              </div>
            )}

            {event.subEvents && event.subEvents.length > 0 && (
              <div className="pt-3 border-t border-slate-800/80 space-y-2">
                <div className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">
                  Ключевые этапы ({event.subEvents.length})
                </div>
                <div className="divide-y divide-slate-800/60">
                  {event.subEvents.map((sub, idx) => (
                    <div key={`${sub.title}-${idx}`} className="py-2 first:pt-0 last:pb-0">
                      {sub.year !== undefined && sub.year !== '' && (
                        <div className="text-[11px] font-mono text-amber-300/90 tabular-nums">
                          {sub.year}
                        </div>
                      )}
                      <div className="text-xs font-semibold text-white">{sub.title}</div>
                      <p className="text-xs text-slate-400 leading-relaxed mt-0.5">{sub.text}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {event.keyFigures && event.keyFigures.length > 0 && (
              <div className="pt-3 border-t border-slate-800/80 space-y-1.5">
                <div className="text-[11px] font-mono text-slate-400 inline-flex items-center gap-1.5">
                  <Users className="w-3 h-3 text-sky-400" />
                  <span>Ключевые лица:</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs leading-relaxed">
                  {event.keyFigures.map((fig, idx) => (
                    <Fragment key={`${fig}-${idx}`}>
                      {idx > 0 && (
                        <span aria-hidden="true" className="text-slate-600 select-none">
                          ·
                        </span>
                      )}
                      {onOpenPersonModal ? (
                        <button
                          type="button"
                          onClick={() => onOpenPersonModal(fig)}
                          className="text-sky-300 hover:text-sky-200 underline decoration-sky-400/35 hover:decoration-sky-300 underline-offset-4 transition-colors cursor-pointer"
                        >
                          {fig}
                        </button>
                      ) : (
                        <span className="text-slate-300">{fig}</span>
                      )}
                    </Fragment>
                  ))}
                </div>
              </div>
            )}

            {/* Компактная ленивая миникарта читалки */}
            {readerMapEvents.length > 0 && (
              <div className="pt-3 border-t border-slate-800/80 space-y-2">
                <button
                  type="button"
                  aria-expanded={showMinimap}
                  onClick={() => setShowMinimap((prev) => !prev)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-800 bg-slate-900/65 hover:bg-slate-900 text-xs font-mono text-slate-200 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <Compass className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>Миникарта места и связей</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-amber-300">
                    <MapPin className="w-3 h-3 shrink-0" />
                    <span>{showMinimap ? 'Скрыть' : 'На карте'}</span>
                  </span>
                </button>
                {showMinimap && (
                  <Suspense
                    fallback={
                      <div className="py-5 text-center text-xs font-mono text-slate-400">
                        Загрузка миникарты…
                      </div>
                    }
                  >
                    <LazyAtlasMapPanel
                      variant="minimap"
                      events={readerMapEvents}
                      branches={branches}
                      focusYear={event.startYear}
                      selectedEventId={event.id}
                      onSelectEvent={(targetId) => {
                        onSelectEvent(targetId);
                        onJumpToEvent(targetId);
                      }}
                    />
                  </Suspense>
                )}
              </div>
            )}
          </div>
        )}

        {activeTab === 'links' && (
          <div {...panelProps('links')} className="space-y-3">
            {linkItems.length === 0 ? (
              <p className="text-xs text-slate-400 leading-relaxed">
                У этого события нет отмеченных прямых перекрёстных связей. Вы можете посмотреть
                параллельные события эпохи во вкладке «Синхронно».
              </p>
            ) : (
              <>
                <LinkGrammarLegend />
                {[
                  { id: 'up', label: 'Выше на ленте', icon: ArrowUp, items: upLinks },
                  { id: 'down', label: 'Ниже на ленте', icon: ArrowDown, items: downLinks },
                  { id: 'off', label: 'Вне текущего окна или в скрытой ветке', icon: Link2, items: offLinks },
                ]
                  .filter((grp) => grp.items.length > 0)
                  .map((grp) => {
                    const Icon = grp.icon;
                    return (
                      <div key={grp.id} className="space-y-1.5">
                        <div className="text-[11px] font-mono text-slate-400 inline-flex items-center gap-1.5">
                          <Icon className="w-3 h-3 text-emerald-400" />
                          <span>
                            {grp.label} ({grp.items.length})
                          </span>
                        </div>
                        <div className="divide-y divide-slate-800/70 rounded-xl border border-slate-800/80 bg-slate-950/60 overflow-hidden">
                          {grp.items.map((lnk) => (
                            <button
                              key={lnk.targetEvent.id}
                              type="button"
                              onClick={() => {
                                onSelectEvent(lnk.targetEvent.id);
                                onJumpToEvent(lnk.targetEvent.id);
                              }}
                              className="w-full text-left px-3 py-2 hover:bg-slate-900 transition-colors cursor-pointer"
                            >
                                <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                                  <span className="inline-flex items-center gap-1.5 shrink-0">
                                    <LinkStrokeIndicator linkType={lnk.linkType} />
                                    <span className="text-amber-300 font-semibold tabular-nums">
                                      {lnk.targetEvent.period}
                                    </span>
                                  </span>
                                  <span className="text-slate-400 truncate">{lnk.branchLabel}</span>
                                  {lnk.yearDelta !== 0 && (
                                    <span className="text-emerald-300 tabular-nums shrink-0">
                                      {lnk.yearDelta > 0 ? `+${lnk.yearDelta}` : lnk.yearDelta} л.
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs font-semibold text-white mt-0.5 leading-snug">
                                  {lnk.targetEvent.title}
                                </div>
                                {lnk.isExternalAtlas && (
                                  <div className="text-[10px] font-mono text-sky-300 inline-flex items-center gap-1 mt-0.5">
                                    <Globe2 className="w-2.5 h-2.5 shrink-0" />
                                    <span>Внешний атлас</span>
                                  </div>
                                )}
                                {lnk.linkLabel && (
                                  <p className="text-[11px] text-slate-400 mt-0.5 leading-snug line-clamp-2">
                                    {lnk.linkLabel}
                                  </p>
                                )}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                </>
              )}
            </div>
        )}

        {activeTab === 'concurrent' && (
          <div {...panelProps('concurrent')} className="space-y-2.5">
            {concurrentList.length === 0 ? (
              <p className="text-xs text-slate-400 leading-relaxed">
                Синхронных событий в базе для этого интервала не найдено.
              </p>
            ) : (
              <>
                <div className="text-[11px] font-mono text-slate-400 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <Layers className="w-3 h-3 text-sky-400" />
                    <span>Параллельно в те же годы</span>
                  </span>
                  <span className="tabular-nums">
                    {Math.min(visibleConcurrentCount, concurrentList.length)} / {concurrentList.length}
                  </span>
                </div>

                <div className="divide-y divide-slate-800/70 rounded-xl border border-slate-800/80 bg-slate-950/60 overflow-hidden">
                  {concurrentList.slice(0, visibleConcurrentCount).map((cev) => {
                    const cBranch = branchById.get(cev.task);
                    return (
                      <button
                        key={cev.id}
                        type="button"
                        onClick={() => {
                          onSelectEvent(cev.id);
                          onJumpToEvent(cev.id);
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-slate-900 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                          <span className="text-amber-300 font-semibold tabular-nums shrink-0">
                            {cev.period}
                          </span>
                          <span className="text-slate-400 truncate">
                            {cBranch?.label || cev.task}
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-white mt-0.5 leading-snug">
                          {cev.title}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {concurrentList.length > visibleConcurrentCount && (
                  <button
                    type="button"
                    onClick={() => setVisibleConcurrentCount((prev) => prev + 8)}
                    className="w-full py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-mono text-slate-300 hover:text-white transition-colors cursor-pointer tabular-nums"
                  >
                    Показать ещё ({concurrentList.length - visibleConcurrentCount})
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Нижняя панель действий */}
      <div className="px-3.5 py-2.5 border-t border-slate-800 bg-slate-950/85 space-y-2">
        {linkedCampaignPack && onOpenCampaign && (
          <button
            type="button"
            onClick={() => onOpenCampaign(linkedCampaignPack.id)}
            className="w-full px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-mono font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            title={`Открыть многоветвевую кампанию «${linkedCampaignPack.title}»`}
          >
            <Swords className="w-3.5 h-3.5 shrink-0" />
            <span>
              Открыть кампанию ({linkedCampaignPack.branches.length} вет. · {linkedCampaignPack.eventCount} соб.)
            </span>
          </button>
        )}

        {((displayMode !== 'graph' && onShowInGraph) || (displayMode !== 'bands' && onShowInBands)) && (
          <div className="flex flex-wrap items-center gap-1.5">
            {displayMode !== 'graph' && onShowInGraph && (
              <button
                type="button"
                onClick={() => onShowInGraph(event.id)}
                className="flex-1 min-h-8 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-emerald-500/35 hover:border-emerald-400/60 text-xs font-mono font-semibold text-emerald-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                title="Переключиться в «Граф связей», центрировать событие и подсветить его дуги"
              >
                <GitBranch className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Показать в Графе ↓</span>
              </button>
            )}
            {displayMode !== 'bands' && onShowInBands && (
              <button
                type="button"
                onClick={() => onShowInBands(event.id)}
                className="flex-1 min-h-8 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-sky-500/35 hover:border-sky-400/60 text-xs font-mono font-semibold text-sky-200 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                title="Открыть «Карту полос» с подсветкой этого события и одновременных процессов"
              >
                <Layers className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>Срез на полосах →</span>
              </button>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-pressed={isFocused}
              onClick={() => onToggleFocusEvent(event.id)}
              className={`min-h-9 sm:min-h-8 px-2.5 py-1.5 rounded-lg border text-xs font-mono inline-flex items-center gap-1 transition-colors cursor-pointer ${
                isFocused
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-bold'
                  : 'bg-slate-900 border-slate-700/80 text-slate-300 hover:border-emerald-500/50 hover:text-emerald-300'
              }`}
              title={
                isFocused
                  ? 'Снять изоляцию и вернуть все события окна'
                  : 'Оставить на ленте только это событие и его связи'
              }
            >
              <Crosshair className="w-3.5 h-3.5 shrink-0" />
              <span>{isFocused ? 'В фокусе' : 'Фокус'}</span>
            </button>

            {onOpenCausalTracer && linkItems.length > 0 && (
              <button
                type="button"
                onClick={() => onOpenCausalTracer(event.id)}
                className="px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-mono text-amber-200 inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                title="Трассировать всю цепочку причин и следствий от этого события"
              >
                <GitBranch className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Цепочка</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenCardModal(event.id)}
            className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-mono font-semibold text-amber-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            title="Открыть полный паспорт события"
          >
            <span>Паспорт →</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </button>
        </div>
      </div>
    </section>
  );
});
