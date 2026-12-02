export type LinkStrokeStyle = 'solid' | 'dashed' | 'dotted';

export interface LinkVisualGrammar {
  style: LinkStrokeStyle;
  /** Атрибут SVG strokeDasharray (`undefined` для сплошной линии) */
  svgDashArray: string | undefined;
  /** Класс Tailwind для не-SVG границ и легенды */
  borderStyleClass: 'border-solid' | 'border-dashed' | 'border-dotted';
  /** Текстовый акцент в архивной палитре */
  accentTextClass: string;
  /** Цвет линии SVG-коннектора на шине графа */
  svgStrokeColor: string;
  /** Короткое обозначение типа связи */
  shortLabel: string;
  /** Подпись для компактной легенды */
  legendLabel: string;
}

const SOLID_CAUSAL_GRAMMAR: LinkVisualGrammar = {
  style: 'solid',
  svgDashArray: undefined,
  borderStyleClass: 'border-solid',
  accentTextClass: 'text-emerald-300',
  svgStrokeColor: '#10b981',
  shortLabel: 'Причина / следствие',
  legendLabel: 'Сплошная — причина / следствие',
};

const DASHED_ENABLES_GRAMMAR: LinkVisualGrammar = {
  style: 'dashed',
  svgDashArray: '6 3',
  borderStyleClass: 'border-dashed',
  accentTextClass: 'text-sky-300',
  svgStrokeColor: '#38bdf8',
  shortLabel: 'Предпосылка / условие',
  legendLabel: 'Штриховая — предпосылка / условие',
};

const DOTTED_REFERENCES_GRAMMAR: LinkVisualGrammar = {
  style: 'dotted',
  svgDashArray: '2 3',
  borderStyleClass: 'border-dotted',
  accentTextClass: 'text-amber-300',
  svgStrokeColor: '#f59e0b',
  shortLabel: 'Отсылка / отражение',
  legendLabel: 'Пунктирная — отсылка / отражение',
};

const DASHED_CONTEXT_GRAMMAR: LinkVisualGrammar = {
  style: 'dashed',
  svgDashArray: '4 3',
  borderStyleClass: 'border-dashed',
  accentTextClass: 'text-slate-300',
  svgStrokeColor: '#34d399',
  shortLabel: 'Синхронный контекст',
  legendLabel: 'Штриховая — контекст',
};

/**
 * Возвращает единую графическую грамматику (тип штриха, SVG-паттерн и цвет)
 * для типов исторических связей:
 * - `solid` для `triggers` / `causes` / `consequence`;
 * - `dashed` для `enables` (и синхронного контекста);
 * - `dotted` для `references` / `about_event` / `inspired_by`.
 */
export function getLinkVisualGrammar(rawType?: string | null): LinkVisualGrammar {
  const normalized = (rawType || '').trim().toLowerCase();
  if (normalized === 'triggers' || normalized === 'causes' || normalized === 'consequence') {
    return SOLID_CAUSAL_GRAMMAR;
  }
  if (normalized === 'enables') {
    return DASHED_ENABLES_GRAMMAR;
  }
  if (
    normalized === 'references' ||
    normalized === 'about_event' ||
    normalized === 'inspired_by' ||
    normalized === 'depicts' ||
    normalized === 'depicted_by'
  ) {
    return DOTTED_REFERENCES_GRAMMAR;
  }
  return DASHED_CONTEXT_GRAMMAR;
}

export const LINK_GRAMMAR_LEGEND_ITEMS: ReadonlyArray<{
  type: 'triggers' | 'enables' | 'references';
  grammar: LinkVisualGrammar;
}> = [
  { type: 'triggers', grammar: SOLID_CAUSAL_GRAMMAR },
  { type: 'enables', grammar: DASHED_ENABLES_GRAMMAR },
  { type: 'references', grammar: DOTTED_REFERENCES_GRAMMAR },
];
