import { eraGraphAnchor, timelineEventAnchor } from './timelineAnchors';
import {
  ERA_SPHERE_ORDER,
  classifyEventToEraSphere,
  findMacroEraForYear,
} from '../../engine/timelineEngine';
import type {
  BranchDefinition,
  EnrichedEvent,
  EraEventSphereId,
  ResolvedMacroEra,
  RulerPeriod,
  StreamRow,
} from '../../types/timeline';

export type TimelineDisplayMode = 'graph' | 'bands' | 'chronicle';
export type ChronicleSphereFilter = 'all' | EraEventSphereId;

export interface WorkspaceModeMeta {
  id: TimelineDisplayMode;
  label: string;
  shortLabel: string;
  hotkey: '1' | '2' | '3';
  subtitle: string;
}

export const WORKSPACE_MODE_ORDER: readonly TimelineDisplayMode[] = ['graph', 'bands', 'chronicle'];

export const WORKSPACE_MODE_META: Record<TimelineDisplayMode, WorkspaceModeMeta> = {
  graph: {
    id: 'graph',
    label: 'Граф связей',
    shortLabel: 'Граф',
    hotkey: '1',
    subtitle: 'Поток событий и причинно-следственные связи',
  },
  bands: {
    id: 'bands',
    label: 'Карта полос',
    shortLabel: 'Полосы',
    hotkey: '2',
    subtitle: 'Одновременные процессы, длительности и плотность',
  },
  chronicle: {
    id: 'chronicle',
    label: 'Хроника',
    shortLabel: 'Хроника',
    hotkey: '3',
    subtitle: 'Систематический конспект по эпохам и 5 сферам',
  },
};

export function parseTimelineDisplayModeParam(
  raw: string | null | undefined,
): TimelineDisplayMode {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === 'bands') return 'bands';
  if (normalized === 'chronicle') return 'chronicle';
  return 'graph';
}

export function serializeTimelineDisplayModeParam(
  mode: TimelineDisplayMode | undefined,
): string | null {
  if (mode === 'bands') return 'bands';
  if (mode === 'chronicle') return 'chronicle';
  return null;
}

export interface WorkspaceHotkeyEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  defaultPrevented?: boolean;
  target?: EventTarget | { tagName?: string; isContentEditable?: boolean } | null;
}

function isEditableHotkeyTarget(
  target: WorkspaceHotkeyEventLike['target'],
): boolean {
  if (!target || typeof target !== 'object') return false;
  if ('isContentEditable' in target && target.isContentEditable) return true;
  if ('tagName' in target && typeof target.tagName === 'string') {
    const tag = target.tagName.toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  }
  if (
    typeof HTMLElement !== 'undefined' &&
    target instanceof HTMLElement &&
    Boolean(target.closest('[contenteditable="true"]'))
  ) {
    return true;
  }
  return false;
}

/**
 * Pure resolver for top-level 1 / 2 / 3 workspace mode shortcuts.
 * Returns null when a modifier is pressed, focus is inside an input/editable element,
 * or a modal/dialog is currently active.
 */
export function resolveWorkspaceModeFromHotkey(
  event: WorkspaceHotkeyEventLike,
  hasOpenModal = false,
): TimelineDisplayMode | null {
  if (
    hasOpenModal ||
    event.defaultPrevented ||
    event.ctrlKey ||
    event.metaKey ||
    event.altKey ||
    event.shiftKey
  ) {
    return null;
  }
  if (isEditableHotkeyTarget(event.target)) {
    return null;
  }
  if (event.key === '1') return 'graph';
  if (event.key === '2') return 'bands';
  if (event.key === '3') return 'chronicle';
  return null;
}

export const CHRONICLE_SPHERE_LABELS: Record<EraEventSphereId, string> = {
  wars: 'Войны',
  reforms: 'Реформы',
  diplomacy: 'Дипломатия',
  world: 'Мир',
  science: 'Наука',
};

export interface ChronicleEraChapter {
  era: ResolvedMacroEra;
  events: EnrichedEvent[];
  rulers: RulerPeriod[];
  sphereCounts: Record<EraEventSphereId, number>;
  totalEventsInEra: number;
}

export interface TimelineChronicleData {
  chapters: ChronicleEraChapter[];
  sphereTotals: Record<EraEventSphereId, number>;
  totalMatchingEvents: number;
  visibleEventsCount: number;
  unclassifiedCount: number;
  orderedEventIds: string[];
  sphereByEventId: Map<string, EraEventSphereId>;
}

export interface EraJumpEntry {
  era: ResolvedMacroEra;
  eventCount: number;
  firstStreamIdx: number | null;
  firstDomId: string | null;
}

function createEmptySphereCounts(): Record<EraEventSphereId, number> {
  return {
    wars: 0,
    reforms: 0,
    diplomacy: 0,
    world: 0,
    science: 0,
  };
}

export const EMPTY_CHRONICLE_DATA: TimelineChronicleData = {
  chapters: [],
  sphereTotals: createEmptySphereCounts(),
  totalMatchingEvents: 0,
  visibleEventsCount: 0,
  unclassifiedCount: 0,
  orderedEventIds: [],
  sphereByEventId: new Map<string, EraEventSphereId>(),
};

function resolveEventEraForChronicle(
  ev: EnrichedEvent,
  resolvedEras: ResolvedMacroEra[],
  eraById: Map<string, ResolvedMacroEra>,
): ResolvedMacroEra | null {
  if (ev.eraId) {
    const direct = eraById.get(ev.eraId);
    if (direct) return direct;
  }
  return (
    findMacroEraForYear(ev.startYear, resolvedEras, ev.startPrecision?.month) ??
    (ev.startYear < (resolvedEras[0]?.startYear ?? 0)
      ? resolvedEras[0] ?? null
      : resolvedEras[resolvedEras.length - 1] ?? null)
  );
}

/**
 * Single-pass O(N) grouping of matching timeline events into macro-era chapters
 * classified by the 5 canonical historical spheres.
 */
export function buildTimelineChronicleData({
  matchingEvents,
  matchingRulers,
  resolvedEras,
  branches,
  sphereFilter,
}: {
  matchingEvents: EnrichedEvent[];
  matchingRulers: RulerPeriod[];
  resolvedEras: ResolvedMacroEra[];
  branches: BranchDefinition[];
  sphereFilter: ChronicleSphereFilter;
}): TimelineChronicleData {
  const branchById = new Map(branches.map((b) => [b.id, b]));
  const sphereTotals = createEmptySphereCounts();
  const sphereByEventId = new Map<string, EraEventSphereId>();

  const eraById = new Map(resolvedEras.map((era) => [era.id, era]));
  const chapterByEraId = new Map<string, ChronicleEraChapter>();
  for (const era of resolvedEras) {
    chapterByEraId.set(era.id, {
      era,
      events: [],
      rulers: [],
      sphereCounts: createEmptySphereCounts(),
      totalEventsInEra: 0,
    });
  }

  for (const ruler of matchingRulers) {
    const targetEra =
      (ruler.eraId ? resolvedEras.find((e) => e.id === ruler.eraId) : null) ??
      findMacroEraForYear(Math.round((ruler.startYear + ruler.endYear) / 2), resolvedEras) ??
      resolvedEras[0];
    if (targetEra) {
      chapterByEraId.get(targetEra.id)?.rulers.push(ruler);
    }
  }

  const sortedEvents = [...matchingEvents].sort((a, b) => {
    if (a.startYear !== b.startYear) return a.startYear - b.startYear;
    if (a.endYear !== b.endYear) return a.endYear - b.endYear;
    return a.title.localeCompare(b.title, 'ru');
  });

  for (const ev of sortedEvents) {
    const sphere = classifyEventToEraSphere(ev, branchById, branches);
    if (sphere) {
      sphereByEventId.set(ev.id, sphere);
      sphereTotals[sphere] += 1;
    }

    const era = resolveEventEraForChronicle(ev, resolvedEras, eraById);

    if (!era) continue;
    const chapter = chapterByEraId.get(era.id);
    if (!chapter) continue;

    chapter.totalEventsInEra += 1;
    if (sphere) chapter.sphereCounts[sphere] += 1;

    if (sphereFilter === 'all' || sphere === sphereFilter) {
      chapter.events.push(ev);
    }
  }

  const chapters: ChronicleEraChapter[] = [];
  const orderedEventIds: string[] = [];
  let visibleEventsCount = 0;

  for (const era of resolvedEras) {
    const chapter = chapterByEraId.get(era.id);
    if (!chapter) continue;
    if (chapter.events.length === 0) continue;
    chapters.push(chapter);
    visibleEventsCount += chapter.events.length;
    for (const ev of chapter.events) {
      orderedEventIds.push(ev.id);
    }
  }

  return {
    chapters,
    sphereTotals,
    totalMatchingEvents: matchingEvents.length,
    visibleEventsCount,
    unclassifiedCount: matchingEvents.length - sphereByEventId.size,
    orderedEventIds,
    sphereByEventId,
  };
}

/**
 * Builds the quick Era Jump Rail entries for all macro-eras overlapping [yearFrom, yearTo],
 * including the first stream row index & DOM anchor for instant jump in Graph mode.
 */
export function buildEraJumpEntries({
  resolvedEras,
  stream,
  matchingEvents,
  yearFrom,
  yearTo,
}: {
  resolvedEras: ResolvedMacroEra[];
  stream: StreamRow[];
  matchingEvents: EnrichedEvent[];
  yearFrom: number;
  yearTo: number;
}): EraJumpEntry[] {
  const eraById = new Map(resolvedEras.map((era) => [era.id, era]));
  const countByEraId = new Map<string, number>();
  for (const ev of matchingEvents) {
    const era = resolveEventEraForChronicle(ev, resolvedEras, eraById);
    if (era) {
      countByEraId.set(era.id, (countByEraId.get(era.id) ?? 0) + 1);
    }
  }

  const firstStreamByEraId = new Map<string, { idx: number; domId: string | null }>();
  for (let idx = 0; idx < stream.length; idx += 1) {
    const row = stream[idx];
    if (row.rowType === 'ERA_START') {
      if (!firstStreamByEraId.has(row.era.id)) {
        firstStreamByEraId.set(row.era.id, { idx, domId: eraGraphAnchor(row.era.id) });
      }
      continue;
    }

    let eraId: string | null = null;
    let domId: string | null = null;
    if (row.rowType === 'RULER_COMMIT') {
      eraId =
        row.rulerObj.eraId ??
        findMacroEraForYear(row.rulerObj.startYear, resolvedEras)?.id ??
        null;
      domId = row.rulerObj.id;
    } else if (row.rowType === 'EVENT_COMMIT') {
      eraId = resolveEventEraForChronicle(row.eventObj, resolvedEras, eraById)?.id ?? null;
      domId = timelineEventAnchor(row.eventObj.id, 'graph');
    }

    if (eraId && !firstStreamByEraId.has(eraId)) {
      firstStreamByEraId.set(eraId, { idx, domId });
    }
  }

  return resolvedEras
    .filter((era) => era.endYear >= yearFrom && era.startYear <= yearTo)
    .map((era) => {
      const firstRow = firstStreamByEraId.get(era.id);
      return {
        era,
        eventCount: countByEraId.get(era.id) ?? 0,
        firstStreamIdx: firstRow?.idx ?? null,
        firstDomId: firstRow?.domId ?? null,
      };
    });
}

export function resolveReaderEventId(
  orderedIds: readonly string[],
  selectedId: string | null,
  focusedId?: string,
): string | null {
  return [selectedId, focusedId].find((id) => id && orderedIds.includes(id))
    ?? orderedIds[0]
    ?? null;
}

/**
 * Pure previous/next stepper over an ordered list of event IDs.
 */
export function stepEventId(
  orderedIds: string[],
  currentId: string | null,
  direction: -1 | 1,
): string | null {
  if (orderedIds.length === 0) return null;
  if (!currentId) {
    return direction > 0 ? orderedIds[0] : orderedIds[orderedIds.length - 1];
  }
  const idx = orderedIds.indexOf(currentId);
  if (idx === -1) {
    return orderedIds[0];
  }
  const nextIdx = idx + direction;
  if (nextIdx < 0 || nextIdx >= orderedIds.length) {
    return null;
  }
  return orderedIds[nextIdx];
}

export { ERA_SPHERE_ORDER };
