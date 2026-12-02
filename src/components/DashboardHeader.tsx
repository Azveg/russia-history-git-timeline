import { BookOpenCheck, X } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import { EPOCH_SLICE_PRESETS, type EpochSlicePreset } from './EraSelectorPopover';

interface DashboardHeaderProps {
  visibleLanesCount: number;
  matchingRulersCount: number;
  streamCount: number;
  visibleLinksCount: number;
  hiddenLinksCount?: number;
  onRevealHiddenLinks?: () => void;
  minYear?: number;
  maxYear?: number;
  isCampaignMode?: boolean;
  isFullRange?: boolean;
  onSelectYearRange?: (from: number, to: number) => void;
  onQuickStartHotNode?: (preset: EpochSlicePreset) => void;
  onOpenCompareModal?: () => void;
}

export const DashboardHeader = memo(function DashboardHeader({
  visibleLanesCount,
  matchingRulersCount,
  streamCount,
  visibleLinksCount,
  hiddenLinksCount = 0,
  onRevealHiddenLinks,
  minYear = 862,
  maxYear = 2000,
  isCampaignMode = false,
  isFullRange = true,
  onSelectYearRange,
  onQuickStartHotNode,
  onOpenCompareModal,
}: DashboardHeaderProps) {
  const [isWelcomeDismissed, setIsWelcomeDismissed] = useState<boolean>(() => {
    try {
      return (
        typeof window !== 'undefined' &&
        window.localStorage.getItem('atlas-welcome-dismissed-v1') === '1'
      );
    } catch {
      return false;
    }
  });

  const primaryHotPreset = useMemo(
    () => EPOCH_SLICE_PRESETS.find((p) => p.hot) ?? null,
    [],
  );

  const dismissWelcomeStrip = () => {
    setIsWelcomeDismissed(true);
    try {
      window.localStorage.setItem('atlas-welcome-dismissed-v1', '1');
    } catch {
      // ignore storage errors in private mode
    }
  };

  const showWelcomeStrip =
    !isCampaignMode && !isWelcomeDismissed && isFullRange && Boolean(onSelectYearRange);

  return (
    <header className="relative border-b border-slate-800/80 bg-gradient-to-b from-slate-900/70 via-[#070d1b] to-[#050811]">
      <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 py-2 relative z-10">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-1.5 lg:gap-4">
          <div className="min-w-0 max-w-3xl">
            <div className="flex flex-wrap items-center gap-1.5 text-2xs font-mono text-amber-300/90">
              <BookOpenCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Исторический атлас-хронограф · {minYear}–{maxYear} гг.</span>
            </div>

            <h1 className="font-serif text-lg sm:text-xl lg:text-2xl font-bold tracking-tight text-white leading-tight text-balance">
              История России и мира в параллельных линиях времени
            </h1>

            <p className="hidden xl:block mt-0.5 text-slate-400 text-xs leading-snug max-w-2xl truncate">
              Синхронная хронология правлений, войн, реформ, дипломатии, литературы и научных открытий.
            </p>
          </div>

          <div className="flex items-center justify-between sm:justify-start lg:justify-end divide-x divide-slate-800/90 shrink-0 border-t lg:border-t-0 border-slate-800/70 pt-1.5 lg:pt-0">
            <div className="pr-3 sm:pr-3.5 text-center">
              <div className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-amber-400 leading-tight">
                {visibleLanesCount}
              </div>
              <div className="text-[10px] text-slate-400 whitespace-nowrap">линий</div>
            </div>
            <div className="px-3 sm:px-3.5 text-center">
              <div className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-white leading-tight">
                {matchingRulersCount}
              </div>
              <div className="text-[10px] text-slate-400 whitespace-nowrap">правлений</div>
            </div>
            <div className="px-3 sm:px-3.5 text-center">
              <div className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-sky-400 leading-tight">
                {streamCount}
              </div>
              <div className="text-[10px] text-slate-400 whitespace-nowrap">вех</div>
            </div>
            <div className="pl-3 sm:pl-3.5 text-center">
              <div
                className="text-sm sm:text-base font-extrabold font-mono tabular-nums text-emerald-400 leading-tight"
                title={
                  hiddenLinksCount > 0
                    ? `В текущем окне видимо связей: ${visibleLinksCount}. Ещё ${hiddenLinksCount} ведут в отключённые ветки.`
                    : `Уникальных связей среди событий текущего окна: ${visibleLinksCount}`
                }
              >
                {visibleLinksCount}
              </div>
              <div className="text-[10px] text-slate-400 whitespace-nowrap">
                связей
                {hiddenLinksCount > 0 && (
                  <>
                    {' · '}
                    <button
                      type="button"
                      onClick={onRevealHiddenLinks}
                      className="font-mono text-amber-300 hover:text-amber-200 underline decoration-amber-500/45 underline-offset-2 cursor-pointer whitespace-nowrap tabular-nums"
                      title="Показать и прокрутить к списку отключённых веток со скрытыми связями"
                    >
                      +{hiddenLinksCount} скр.
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {showWelcomeStrip && (
          <div className="mt-2 pt-2 border-t border-slate-800/70 flex flex-wrap items-center justify-between gap-2 text-2xs font-mono">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className="text-slate-400 shrink-0">С чего начать:</span>
              <button
                type="button"
                onClick={() => {
                  onSelectYearRange?.(minYear, maxYear);
                  dismissWelcomeStrip();
                }}
                className="px-2 py-1 rounded-md bg-slate-950/80 hover:bg-slate-800 border border-slate-800 text-slate-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                1. Сквозь века ({minYear}–{maxYear})
              </button>
              {primaryHotPreset && (
                <button
                  type="button"
                  onClick={() => {
                    dismissWelcomeStrip();
                    if (onQuickStartHotNode) onQuickStartHotNode(primaryHotPreset);
                    else onSelectYearRange?.(primaryHotPreset.from, primaryHotPreset.to);
                  }}
                  className="px-2 py-1 rounded-md bg-amber-500/12 hover:bg-amber-500/22 border border-amber-500/35 text-amber-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  2. Узел: {primaryHotPreset.compactLabel}
                </button>
              )}
              {onOpenCompareModal && (
                <button
                  type="button"
                  onClick={() => {
                    dismissWelcomeStrip();
                    onOpenCompareModal();
                  }}
                  className="px-2 py-1 rounded-md bg-sky-500/12 hover:bg-sky-500/22 border border-sky-500/35 text-sky-200 transition-colors cursor-pointer whitespace-nowrap"
                >
                  3. Сравнить две эпохи
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={dismissWelcomeStrip}
              aria-label="Скрыть стартовые сценарии"
              title="Скрыть стартовые сценарии"
              className="min-w-7 min-h-7 p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </header>
  );
});
