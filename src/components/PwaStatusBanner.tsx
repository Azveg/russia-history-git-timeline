import { RefreshCw, WifiOff, X } from 'lucide-react';
import { usePwaStatus } from '../hooks/usePwaStatus';

/**
 * Спокойная однострочная статусная полоса офлайн-режима и доступного обновления корпуса/приложения.
 * Соблюдает инварианты DESIGN_SYSTEM.md: без плашек-пилюль, без пульсирующих точек и без принудительной перезагрузки.
 */
export function PwaStatusBanner() {
  const {
    isOnline,
    isOfflineBannerDismissed,
    isUpdateAvailable,
    isApplyingUpdate,
    applyUpdate,
    dismissUpdate,
    dismissOfflineBanner,
  } = usePwaStatus();

  const showOffline = !isOnline && !isOfflineBannerDismissed;
  const showUpdate = isUpdateAvailable;

  if (!showOffline && !showUpdate) {
    return null;
  }

  return (
    <div className="border-b border-slate-800/80 bg-[#070d1b]/95">
      <div className="mx-auto max-w-7xl 2xl:max-w-[1440px] px-3 sm:px-6 lg:px-8 divide-y divide-slate-800/75">
        {showOffline && (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-2 text-xs font-mono text-slate-300"
          >
            <div className="flex items-center gap-2 min-w-0">
              <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" aria-hidden="true" />
              <span>
                <strong className="text-amber-300 font-semibold">Офлайн-режим</strong>
                {' · '}
                доступны загруженные ветки и сохранённый в локальном кэше исторический корпус.
              </span>
            </div>
            <button
              type="button"
              onClick={dismissOfflineBanner}
              aria-label="Скрыть уведомление офлайн-режима"
              title="Скрыть уведомление"
              className="min-w-7 min-h-7 p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800/80 inline-flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {showUpdate && (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-2 text-xs font-mono text-slate-200"
          >
            <div className="flex items-center gap-2 min-w-0">
              <RefreshCw
                className={`w-3.5 h-3.5 text-sky-400 shrink-0 ${
                  isApplyingUpdate ? 'animate-spin' : ''
                }`}
                aria-hidden="true"
              />
              <span>
                Доступна обновлённая версия атласа и исторического корпуса.
              </span>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                disabled={isApplyingUpdate}
                onClick={applyUpdate}
                className="text-amber-300 hover:text-amber-200 font-semibold underline underline-offset-2 disabled:opacity-60 cursor-pointer"
              >
                {isApplyingUpdate ? 'Обновление…' : 'Обновить сейчас'}
              </button>
              <button
                type="button"
                disabled={isApplyingUpdate}
                onClick={dismissUpdate}
                className="text-slate-400 hover:text-white underline underline-offset-2 disabled:opacity-60 cursor-pointer"
              >
                Позже
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
