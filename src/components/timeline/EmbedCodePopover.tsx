import { Check, Code2, Copy, Link2, X } from 'lucide-react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { copyTextToClipboard } from '../../utils/citation';
import { buildEmbedIframeSnippet, buildEmbedUrl } from '../../utils/embedCode';
import { WORKSPACE_MODE_META, type TimelineDisplayMode } from './timelineChronicleModel';

interface EmbedCodePopoverProps {
  displayMode: TimelineDisplayMode;
  yearFrom: number;
  yearTo: number;
}

const HEIGHT_PRESETS = [520, 640, 760] as const;

export const EmbedCodePopover = memo(function EmbedCodePopover({
  displayMode,
  yearFrom,
  yearTo,
}: EmbedCodePopoverProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [iframeHeight, setIframeHeight] = useState<number>(640);
  const [copiedTarget, setCopiedTarget] = useState<'iframe' | 'url' | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    function handlePointerDown(e: PointerEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setIsOpen(false);
      }
    }

    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [isOpen]);

  const currentHref =
    typeof window !== 'undefined' && window.location?.href
      ? window.location.href
      : `/?from=${yearFrom}&to=${yearTo}`;

  const embedUrl = useMemo(
    () => buildEmbedUrl(currentHref, { displayMode }),
    [currentHref, displayMode, isOpen, yearFrom, yearTo],
  );

  const modeLabel = WORKSPACE_MODE_META[displayMode].label;
  const iframeSnippet = useMemo(
    () =>
      buildEmbedIframeSnippet(embedUrl, {
        height: iframeHeight,
        title: `Исторический атлас-хронограф · ${modeLabel} (${yearFrom}–${yearTo})`,
      }),
    [embedUrl, iframeHeight, modeLabel, yearFrom, yearTo],
  );

  const handleCopy = async (kind: 'iframe' | 'url', text: string) => {
    const ok = await copyTextToClipboard(text);
    if (!ok) return;
    setCopiedTarget(kind);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopiedTarget(null);
      copyTimerRef.current = null;
    }, 1800);
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label="Код для встраивания"
        title="Код для встраивания текущего среза (iframe / ?embed=1)"
        className={`px-2.5 py-1 rounded-lg border text-xs font-mono inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
          isOpen
            ? 'bg-slate-800 border-amber-400/60 text-amber-200 font-semibold'
            : 'bg-slate-950/90 hover:bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
        }`}
      >
        <Code2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <span className="hidden lg:inline">Код для встраивания</span>
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="Код для встраивания среза"
          className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-[calc(var(--top-bar-height,49px)+56px)] sm:top-full sm:mt-2 max-w-md sm:max-w-none sm:w-[420px] mx-auto sm:mx-0 bg-[#090e1c] border border-slate-700/90 rounded-2xl shadow-2xl p-3.5 z-50 text-left space-y-3"
        >
          <div className="flex items-start justify-between gap-2 border-b border-slate-800/80 pb-2">
            <div className="min-w-0">
              <div className="text-xs font-mono font-bold text-amber-300">
                Код для встраивания (`?embed=1`)
              </div>
              <div className="text-[11px] font-sans text-slate-400 mt-0.5 tabular-nums">
                Режим: <span className="text-slate-200 font-semibold">{modeLabel}</span> · Окно:{' '}
                <span className="font-mono text-slate-200">
                  {yearFrom}–{yearTo}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Закрыть окно встраивания"
              className="p-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-400 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs font-mono">
            <span className="text-slate-400">Высота виджета:</span>
            <div className="inline-flex items-center gap-1">
              {HEIGHT_PRESETS.map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setIframeHeight(h)}
                  className={`px-2 py-0.5 rounded-md border text-[11px] tabular-nums transition-colors cursor-pointer ${
                    iframeHeight === h
                      ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  {h}px
                </button>
              ))}
            </div>
          </div>

          <textarea
            readOnly
            rows={3}
            value={iframeSnippet}
            aria-label="HTML-код iframe для встраивания"
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded-xl bg-slate-950 border border-slate-800 px-2.5 py-2 font-mono text-[11px] text-slate-200 leading-relaxed resize-none focus:outline-none focus:border-amber-500/60"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void handleCopy('iframe', iframeSnippet)}
              className={`flex-1 px-3 py-1.5 rounded-lg border text-xs font-mono font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                copiedTarget === 'iframe'
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                  : 'bg-amber-500 hover:bg-amber-400 border-amber-400 text-slate-950 font-bold'
              }`}
            >
              {copiedTarget === 'iframe' ? (
                <>
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>Код скопирован</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 shrink-0" />
                  <span>Скопировать iframe</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleCopy('url', embedUrl)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-mono inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                copiedTarget === 'url'
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                  : 'bg-slate-900 hover:bg-slate-800 border-slate-700/80 text-slate-200 hover:text-amber-200'
              }`}
              title="Скопировать прямую ссылку с параметром ?embed=1"
            >
              {copiedTarget === 'url' ? (
                <>
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>Ссылка</span>
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Ссылка ?embed=1</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
});
