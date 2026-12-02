import { ArrowLeft, Check, FileDown, ImageDown, Link2, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ModalHistoryItem } from '../types/timeline';
import { copyTextToClipboard } from '../utils/citation';
import {
  downloadPoster,
  type PosterAspectFormat,
  type PosterExportPayload,
  type PosterFileFormat,
} from '../utils/posterExport';

interface DossierModalHeaderProps {
  /** Контекстная строка (ветка, тип досье, период) — безопасно обрезается при нехватке ширины */
  context: ReactNode;
  /** Предыдущее окно из стека навигации (кнопка «← Назад») */
  lastHistoryItem?: ModalHistoryItem | null;
  onNavigateBack?: () => void;
  /** Визуальный тон кнопки «Назад» */
  backButtonTone?: 'amber' | 'slate';
  /** Закреплённая панель действий (вторая строка шапки) */
  actions?: ReactNode;
  /** Компактная кнопка копирования прямой ссылки (permalink) на открытое досье или срез */
  shareUrl?: string;
  shareLinkTitle?: string;
  shareLinkAriaLabel?: string;
  /** Компактная кнопка выгрузки содержимого окна в Markdown (.md) рядом с кнопкой закрытия */
  onExportMarkdown?: () => void;
  exportMarkdownTitle?: string;
  exportMarkdownAriaLabel?: string;
  /** Данные для выгрузки архивной карточки-постера (PNG / SVG, 1200×630 и 1080×1350) */
  posterPayload?: PosterExportPayload;
  /** Обработчик закрытия и подпись для вспомогательных технологий */
  onClose: () => void;
  closeAriaLabel: string;
}

/**
 * Единая двухстрочная шапка для всех модальных окон досье:
 * - Строка 1: кнопка возврата «← Назад», контекстная подпись с безопасным truncate,
 *   опциональные кнопки копирования прямой ссылки, выгрузки в Markdown (.md) и кнопка закрытия «×».
 * - Строка 2: выделенная панель действий (навигация по таймлайну, сравнение, цепочки и др.),
 *   независимая от длины заголовка ветки и ширины экрана.
 */
export function DossierModalHeader({
  context,
  lastHistoryItem,
  onNavigateBack,
  backButtonTone = 'amber',
  actions,
  shareUrl,
  shareLinkTitle = 'Скопировать прямую ссылку на это досье',
  shareLinkAriaLabel = 'Скопировать прямую ссылку',
  onExportMarkdown,
  exportMarkdownTitle = 'Скачать в Markdown (.md)',
  exportMarkdownAriaLabel = 'Скачать содержимое окна в формате Markdown',
  posterPayload,
  onClose,
  closeAriaLabel,
}: DossierModalHeaderProps) {
  const [exportedRecently, setExportedRecently] = useState(false);
  const [copiedLinkRecently, setCopiedLinkRecently] = useState(false);
  const [posterDownloadedRecently, setPosterDownloadedRecently] = useState(false);
  const [isPosterMenuOpen, setIsPosterMenuOpen] = useState(false);
  const [isExportingPoster, setIsExportingPoster] = useState(false);
  const resetTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const posterTimerRef = useRef<number | null>(null);
  const posterMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (posterTimerRef.current !== null) {
        window.clearTimeout(posterTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isPosterMenuOpen) return;

    function handlePointerDown(e: PointerEvent) {
      if (posterMenuRef.current && !posterMenuRef.current.contains(e.target as Node)) {
        setIsPosterMenuOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsPosterMenuOpen(false);
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isPosterMenuOpen]);

  const handlePosterDownload = async (aspect: PosterAspectFormat, format: PosterFileFormat) => {
    if (!posterPayload || isExportingPoster) return;
    setIsExportingPoster(true);
    setIsPosterMenuOpen(false);
    try {
      const ok = await downloadPoster(posterPayload, aspect, format);
      if (ok) {
        setPosterDownloadedRecently(true);
        if (posterTimerRef.current !== null) {
          window.clearTimeout(posterTimerRef.current);
        }
        posterTimerRef.current = window.setTimeout(() => {
          setPosterDownloadedRecently(false);
          posterTimerRef.current = null;
        }, 1800);
      }
    } finally {
      setIsExportingPoster(false);
    }
  };

  const handleExportClick = () => {
    if (!onExportMarkdown) return;
    onExportMarkdown();
    setExportedRecently(true);
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
    resetTimerRef.current = window.setTimeout(() => {
      setExportedRecently(false);
      resetTimerRef.current = null;
    }, 1800);
  };

  const handleCopyShareUrl = async () => {
    if (!shareUrl) return;
    const ok = await copyTextToClipboard(shareUrl);
    if (!ok) return;
    setCopiedLinkRecently(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedLinkRecently(false);
      copyTimerRef.current = null;
    }, 1800);
  };

  const backToneClass =
    backButtonTone === 'slate'
      ? 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-200'
      : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-500/40 text-amber-200';

  return (
    <header className="bg-slate-900/95 border-b border-slate-800 shrink-0">
      {/* Строка 1: навигация «Назад», контекст окна, выгрузка .md и кнопка закрытия */}
      <div className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0 flex-1 overflow-hidden">
          {lastHistoryItem && onNavigateBack && (
            <button
              type="button"
              onClick={onNavigateBack}
              className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border text-xs font-mono font-semibold transition-colors duration-150 cursor-pointer shrink-0 max-w-[44%] sm:max-w-[240px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${backToneClass}`}
              title={`Вернуться назад: ${lastHistoryItem.label}`}
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Назад: {lastHistoryItem.label}</span>
            </button>
          )}

          <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
            {context}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {shareUrl && (
            <button
              type="button"
              onClick={() => void handleCopyShareUrl()}
              aria-label={shareLinkAriaLabel}
              title={copiedLinkRecently ? 'Прямая ссылка скопирована' : shareLinkTitle}
              className={`w-10 h-10 sm:w-9 sm:h-9 rounded-lg border flex items-center justify-center transition-colors duration-150 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
                copiedLinkRecently
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                  : 'bg-slate-800 hover:bg-slate-700 border-slate-700/80 text-slate-300 hover:text-amber-300'
              }`}
            >
              {copiedLinkRecently ? (
                <Check className="w-4 h-4" />
              ) : (
                <Link2 className="w-4 h-4" />
              )}
            </button>
          )}

          {posterPayload && (
            <div ref={posterMenuRef} className="relative shrink-0">
              <button
                type="button"
                disabled={isExportingPoster}
                onClick={() => setIsPosterMenuOpen((prev) => !prev)}
                aria-expanded={isPosterMenuOpen}
                aria-haspopup="menu"
                aria-label="Скачать карточку-постер (PNG / SVG)"
                title={
                  posterDownloadedRecently
                    ? 'Постер скачан'
                    : 'Скачать карточку-постер (PNG / SVG, 1200×630 или 1080×1350)'
                }
                className={`w-10 h-10 sm:w-9 sm:h-9 rounded-lg border flex items-center justify-center transition-colors duration-150 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 disabled:opacity-60 ${
                  posterDownloadedRecently
                    ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                    : isPosterMenuOpen
                      ? 'bg-slate-800 border-amber-400/60 text-amber-300'
                      : 'bg-slate-800 hover:bg-slate-700 border-slate-700/80 text-slate-300 hover:text-amber-300'
                }`}
              >
                {posterDownloadedRecently ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <ImageDown className="w-4 h-4" />
                )}
              </button>

              {isPosterMenuOpen && (
                <div
                  role="menu"
                  aria-label="Формат карточки-постера"
                  className="absolute right-0 top-full mt-1.5 w-64 bg-[#090e1c] border border-slate-700/90 rounded-xl shadow-2xl p-1.5 z-50 space-y-0.5 text-left"
                >
                  <div className="px-2.5 py-1 text-[10px] font-mono text-slate-400 border-b border-slate-800/80">
                    Скачать архивный постер
                  </div>
                  {(
                    [
                      {
                        aspect: 'landscape',
                        format: 'png',
                        title: 'PNG · 1200×630',
                        hint: 'Горизонтальный (Telegram, слайды)',
                      },
                      {
                        aspect: 'portrait',
                        format: 'png',
                        title: 'PNG · 1080×1350',
                        hint: 'Вертикальный 4:5 (постер, сторис)',
                      },
                      {
                        aspect: 'landscape',
                        format: 'svg',
                        title: 'SVG · 1200×630',
                        hint: 'Векторный горизонтальный',
                      },
                      {
                        aspect: 'portrait',
                        format: 'svg',
                        title: 'SVG · 1080×1350',
                        hint: 'Векторный вертикальный',
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={`${opt.format}-${opt.aspect}`}
                      type="button"
                      role="menuitem"
                      onClick={() => void handlePosterDownload(opt.aspect, opt.format)}
                      className="w-full px-2.5 py-1.5 rounded-lg hover:bg-slate-900 transition-colors text-left cursor-pointer"
                    >
                      <div className="text-xs font-mono font-semibold text-amber-200">
                        {opt.title}
                      </div>
                      <div className="text-[11px] font-sans text-slate-400">{opt.hint}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {onExportMarkdown && (
            <button
              type="button"
              onClick={handleExportClick}
              aria-label={exportMarkdownAriaLabel}
              title={exportedRecently ? 'Файл Markdown (.md) скачан' : exportMarkdownTitle}
              className={`w-10 h-10 sm:w-9 sm:h-9 rounded-lg border flex items-center justify-center transition-colors duration-150 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
                exportedRecently
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                  : 'bg-slate-800 hover:bg-slate-700 border-slate-700/80 text-slate-300 hover:text-amber-300'
              }`}
            >
              {exportedRecently ? (
                <Check className="w-4 h-4" />
              ) : (
                <FileDown className="w-4 h-4" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label={closeAriaLabel}
            className="w-10 h-10 sm:w-9 sm:h-9 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700/80 text-slate-300 hover:text-white flex items-center justify-center transition-colors duration-150 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Строка 2: закреплённая панель действий с аккуратным переносом и сохранением подписей */}
      {actions && (
        <div
          role="toolbar"
          aria-label="Действия с окном досье"
          className="px-4 sm:px-5 py-2.5 bg-slate-950/60 border-t border-slate-800/80 flex flex-wrap items-center gap-2"
        >
          {actions}
        </div>
      )}
    </header>
  );
}
