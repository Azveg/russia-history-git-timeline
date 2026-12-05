import { formatEdtfCertaintyBadge, resolveNodeDateUncertainty } from '../engine/calendar/jdnCalendar';
import type { EnrichedEvent } from '../types/timeline';

/**
 * Различимые штриховые паттерны SVG-рельс для пользователей с нарушениями
 * цветовосприятия (протанопия / дейтеранопия, WCAG 1.4.1 «Use of Color»).
 */
export const BRANCH_RAIL_DASH_PATTERNS: ReadonlyArray<string | undefined> = [
  undefined,
  '10 4',
  '3 3',
  '12 3 2 3',
  '6 3',
  '2 4',
  '8 2 2 2 2 2',
];

/**
 * Повторяющиеся геометрические текстуры полос на «Карте полос» (Tailwind arbitrary classes)
 * для визуального различения параллельных веток без опоры только на оттенок.
 */
export const BAND_PATTERN_CLASSES: readonly string[] = [
  '',
  'bg-[repeating-linear-gradient(45deg,rgba(255,255,255,0.14)_0,rgba(255,255,255,0.14)_2px,transparent_2px,transparent_7px)]',
  'bg-[repeating-linear-gradient(-45deg,rgba(255,255,255,0.14)_0,rgba(255,255,255,0.14)_2px,transparent_2px,transparent_7px)]',
  'bg-[repeating-linear-gradient(90deg,rgba(255,255,255,0.14)_0,rgba(255,255,255,0.14)_2px,transparent_2px,transparent_6px)]',
  'bg-[repeating-linear-gradient(0deg,rgba(255,255,255,0.12)_0,rgba(255,255,255,0.12)_2px,transparent_2px,transparent_6px)]',
  'bg-[radial-gradient(rgba(255,255,255,0.2)_1px,transparent_1px)] [background-size:6px_6px]',
];

export function getBranchRailPatternDash(laneIndex: number): string | undefined {
  if (!Number.isFinite(laneIndex) || laneIndex < 0) return undefined;
  return BRANCH_RAIL_DASH_PATTERNS[laneIndex % BRANCH_RAIL_DASH_PATTERNS.length];
}

export function getBandPatternOverlayClass(laneIndex: number): string {
  if (!Number.isFinite(laneIndex) || laneIndex < 0) return '';
  return BAND_PATTERN_CLASSES[laneIndex % BAND_PATTERN_CLASSES.length];
}

/**
 * Формирует лаконичное текстовое описание топологии узла для скринридеров (`aria-describedby`).
 */
export function buildNodeTopologyDescription(params: {
  event: EnrichedEvent;
  branchLabel: string;
  durationLabel?: string;
}): string {
  const { event, branchLabel, durationLabel } = params;
  const uncertainty = resolveNodeDateUncertainty({
    dateCertainty: event.resolvedDateCertainty ?? event.dateCertainty,
    earliestStartYear: event.earliestStartYear,
    latestEndYear: event.latestEndYear,
    startYear: event.startYear,
    endYear: event.endYear,
    startDate: event.startDate,
    endDate: event.endDate,
    period: event.period,
  });
  const certaintyLabel = formatEdtfCertaintyBadge(
    uncertainty.dateCertainty,
    uncertainty.earliestStartYear,
    uncertainty.latestEndYear,
    event.startYear,
    event.endYear,
  );

  let incomingCount = 0;
  let outgoingCount = 0;
  for (const link of event.explicitLinks) {
    if (link.direction === 'incoming') incomingCount += 1;
    else outgoingCount += 1;
  }

  const parts: string[] = [
    `Ветка «${branchLabel}»`,
    `период ${event.period}${certaintyLabel ? ` (${certaintyLabel})` : ''}`,
  ];
  if (durationLabel) {
    parts.push(durationLabel);
  }
  if (event.explicitLinks.length > 0) {
    const dirParts: string[] = [];
    if (incomingCount > 0) dirParts.push(`входящих: ${incomingCount}`);
    if (outgoingCount > 0) dirParts.push(`исходящих: ${outgoingCount}`);
    parts.push(
      `связей: ${event.explicitLinks.length}${dirParts.length > 0 ? ` (${dirParts.join(', ')})` : ''}`,
    );
  } else {
    parts.push('прямых связей нет');
  }
  if (typeof event.concurrentCount === 'number' && event.concurrentCount > 0) {
    parts.push(`параллельных процессов эпохи: ${event.concurrentCount}`);
  }
  return parts.join(', ') + '.';
}

/**
 * Вычисляет безопасный коэффициент масштабирования (`< 1` — приближение, `> 1` — отдаление)
 * по изменению дистанции между двумя пальцами при мультитач `pinch-to-zoom`.
 */
export function computePinchZoomFactor(
  prevDistance: number,
  nextDistance: number,
  minDeltaPx = 4,
): number | null {
  if (
    !Number.isFinite(prevDistance) ||
    !Number.isFinite(nextDistance) ||
    prevDistance <= 0 ||
    nextDistance <= 0
  ) {
    return null;
  }
  if (Math.abs(nextDistance - prevDistance) < minDeltaPx) {
    return null;
  }
  const rawFactor = prevDistance / nextDistance;
  return Math.max(0.55, Math.min(1.85, rawFactor));
}
