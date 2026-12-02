import { ChevronDown, Quote, Scale } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { HistoriographyDebateEntry, PrimaryExcerpt } from '../types/timeline';

interface ArchivalSourceAndDebateSectionProps {
  eventId: string;
  primaryExcerpt?: PrimaryExcerpt;
  historiographyDebate?: HistoriographyDebateEntry[];
  variant?: 'modal' | 'reader';
}

/**
 * Сворачиваемые архивные блоки «Голос источника» (Cormorant Garamond курсив)
 * и «Дискуссии в историографии» без инлайн-стилей, «пилюль» и вложенных карточек.
 */
export function ArchivalSourceAndDebateSection({
  eventId,
  primaryExcerpt,
  historiographyDebate,
  variant = 'modal',
}: ArchivalSourceAndDebateSectionProps) {
  const hasExcerpt = Boolean(primaryExcerpt?.text && primaryExcerpt?.source);
  const debateItems = historiographyDebate ?? [];
  const hasDebate = debateItems.length > 0;

  const [isExcerptOpen, setIsExcerptOpen] = useState(variant === 'modal');
  const [isDebateOpen, setIsDebateOpen] = useState(false);

  useEffect(() => {
    setIsExcerptOpen(variant === 'modal');
    setIsDebateOpen(false);
  }, [eventId, variant]);

  if (!hasExcerpt && !hasDebate) {
    return null;
  }

  const isReader = variant === 'reader';

  return (
    <div
      className={
        isReader
          ? 'pt-3 border-t border-slate-800/80 divide-y divide-slate-800/75'
          : 'border-y border-slate-800/80 divide-y divide-slate-800/75'
      }
    >
      {hasExcerpt && primaryExcerpt && (
        <section className={isReader ? 'py-2 first:pt-0 last:pb-0' : 'py-3'}>
          <button
            type="button"
            aria-expanded={isExcerptOpen}
            onClick={() => setIsExcerptOpen((prev) => !prev)}
            className="w-full flex items-center justify-between gap-2 text-left py-1 text-xs font-mono uppercase tracking-wider text-amber-300 hover:text-amber-200 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 rounded"
          >
            <span className="inline-flex items-center gap-2 font-semibold">
              <Quote className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Голос источника</span>
            </span>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                isExcerptOpen ? 'rotate-180 text-amber-300' : ''
              }`}
            />
          </button>

          {isExcerptOpen && (
            <figure className={isReader ? 'mt-2 space-y-1.5' : 'mt-2.5 space-y-2'}>
              <blockquote
                className={`font-serif italic text-amber-50/95 leading-relaxed max-w-[72ch] ${
                  isReader ? 'text-sm sm:text-[15px]' : 'text-base sm:text-[18px]'
                }`}
              >
                {primaryExcerpt.text}
              </blockquote>
              <figcaption className="text-[11px] font-mono text-slate-400 leading-relaxed max-w-[72ch]">
                — {primaryExcerpt.source}
              </figcaption>
            </figure>
          )}
        </section>
      )}

      {hasDebate && (
        <section className={isReader ? 'py-2 first:pt-0 last:pb-0' : 'py-3'}>
          <button
            type="button"
            aria-expanded={isDebateOpen}
            onClick={() => setIsDebateOpen((prev) => !prev)}
            className="w-full flex items-center justify-between gap-2 text-left py-1 text-xs font-mono uppercase tracking-wider text-sky-300 hover:text-sky-200 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 rounded"
          >
            <span className="inline-flex items-center gap-2 font-semibold tabular-nums">
              <Scale className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>Дискуссии в историографии ({debateItems.length})</span>
            </span>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                isDebateOpen ? 'rotate-180 text-sky-300' : ''
              }`}
            />
          </button>

          {isDebateOpen && (
            <dl
              className={
                isReader
                  ? 'mt-2 divide-y divide-slate-800/70 border-t border-slate-800/70'
                  : 'mt-2.5 divide-y divide-slate-800/75 border-t border-slate-800/75'
              }
            >
              {debateItems.map((entry, idx) => (
                <div
                  key={`${entry.view}-${idx}`}
                  className={isReader ? 'py-2 space-y-1' : 'py-2.5 space-y-1'}
                >
                  <dt className="text-xs font-mono font-semibold text-sky-200 leading-snug">
                    {entry.view}
                  </dt>
                  <dd
                    className={`text-slate-300 leading-relaxed max-w-[72ch] ${
                      isReader ? 'text-xs' : 'text-xs sm:text-sm'
                    }`}
                  >
                    {entry.summary}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </section>
      )}
    </div>
  );
}
