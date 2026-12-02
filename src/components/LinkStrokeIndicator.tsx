import { getLinkVisualGrammar, LINK_GRAMMAR_LEGEND_ITEMS } from '../utils/linkGrammar';

interface LinkStrokeIndicatorProps {
  linkType?: string | null;
  className?: string;
}

/**
 * Компактный SVG-индикатор типа связи (solid / dashed / dotted) без инлайн-стилей и «пилюль».
 */
export function LinkStrokeIndicator({ linkType, className = '' }: LinkStrokeIndicatorProps) {
  const grammar = getLinkVisualGrammar(linkType);
  return (
    <span
      className={`inline-flex items-center shrink-0 ${className}`.trim()}
      title={grammar.legendLabel}
      data-link-stroke={grammar.style}
    >
      <svg
        width={22}
        height={6}
        viewBox="0 0 22 6"
        aria-hidden="true"
        className="overflow-visible"
      >
        <line
          x1={0}
          y1={3}
          x2={22}
          y2={3}
          stroke={grammar.svgStrokeColor}
          strokeWidth={grammar.style === 'dotted' ? 2.2 : 1.8}
          strokeDasharray={grammar.svgDashArray}
          strokeLinecap={grammar.style === 'dotted' ? 'round' : 'butt'}
        />
      </svg>
    </span>
  );
}

/**
 * Тихая однострочная легенда графической грамматики связей (без декоративных пилюль).
 */
export function LinkGrammarLegend() {
  return (
    <div
      className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-slate-400"
      aria-label="Обозначения линий связей"
    >
      {LINK_GRAMMAR_LEGEND_ITEMS.map(({ type, grammar }) => (
        <span key={type} className="inline-flex items-center gap-1.5">
          <LinkStrokeIndicator linkType={type} />
          <span>{grammar.shortLabel}</span>
        </span>
      ))}
    </div>
  );
}
