import type {
  AxisResolution,
  DetailScope,
  EnrichedEvent,
  ExplicitLinkInfo,
  PersonDossier,
  PersonEntityLifeYears,
  PersonParticipationRole,
  PreciseDateParts,
  RetrospectiveLinkInfo,
  RulerPeriod,
  SyncManifest,
  TimelineDataFile,
} from '../../types/timeline';
import type {
  CommandSearchCategory,
  CommandSearchIndex,
  CommandSearchItem,
} from '../search/commandSearch.ts';
import {
  attachConcurrentEventMetadata,
  collectBranchesFromDataFile,
  isBranchFile,
  sanitizeTimelineNode,
} from '../timelineEngine.ts';

export type SerializableExplicitLink = Omit<ExplicitLinkInfo, 'targetEvent'>;

export interface SerializableEnrichedEvent
  extends Omit<EnrichedEvent, 'concurrentEvents' | 'explicitLinks' | 'overlappingRulers'> {
  overlappingRulerIds: string[];
  explicitLinks: SerializableExplicitLink[];
}

export interface PrebuiltEventOverlay {
  id: string;
  sourceFile: string;
  detailScope: DetailScope;
  campaignPackId?: string;
  seq: number;
  startYear: number;
  endYear: number;
  activeFrom: number;
  activeTo: number;
  startPrecision: PreciseDateParts;
  activeStartPrecision: PreciseDateParts;
  endPrecision: PreciseDateParts;
  datePrecision?: AxisResolution;
  resolvedDateCertainty?: EnrichedEvent['resolvedDateCertainty'];
  earliestStartJdn?: number;
  latestEndJdn?: number;
  isAtomic: boolean;
  duration: number;
  eraId: string;
  eraRoman: string;
  eraTitle: string;
  overlappingRulerIds: string[];
  ruler: string;
  reignPeriod: string;
  prerequisitesList: string[];
  concurrentCount?: number;
  explicitLinks: SerializableExplicitLink[];
  retrospectiveLinks: RetrospectiveLinkInfo[];
}

export interface SerializablePersonDossier {
  key: string;
  displayName: string;
  variants: string[];
  eventIds: string[];
  bioCardId: string | null;
  rulerIds: string[];
  yearRange: { min: number; max: number };
  branchCounts: Record<string, number>;
  entityId?: string;
  wikidataId?: string;
  lifeYears?: PersonEntityLifeYears;
  roles?: PersonParticipationRole[];
  description?: string;
}

export interface SerializablePersonDossierIndex {
  dossiers: SerializablePersonDossier[];
  rawToKey: Array<[string, string]>;
}

export interface SerializableCommandSearchItem
  extends Omit<CommandSearchItem, 'titleStems' | 'fullStems'> {
  titleStems?: string[] | Set<string>;
  fullStems?: string[] | Set<string>;
}

export interface SerializableCommandSearchIndex {
  items: SerializableCommandSearchItem[];
  byCategory: Record<CommandSearchCategory, SerializableCommandSearchItem[]>;
}

export interface TimelinePrebuiltSnapshot {
  schemaVersion: string;
  buildDataHash: string;
  generatedAt?: string;
  coreOverlays: PrebuiltEventOverlay[];
  personIndex: SerializablePersonDossierIndex;
  searchIndex: SerializableCommandSearchIndex;
}

export function serializeEnrichedEvents(events: EnrichedEvent[]): SerializableEnrichedEvent[] {
  return events.map((ev) => {
    const {
      concurrentEvents: _concurrent,
      overlappingRulers,
      explicitLinks,
      ...rest
    } = ev;
    return {
      ...rest,
      overlappingRulerIds: overlappingRulers.map((r) => r.id),
      explicitLinks: explicitLinks.map(({ targetEvent: _target, ...linkRest }) => linkRest),
    };
  });
}

function wireRehydratedGraph(
  events: EnrichedEvent[],
  serializedLinksByIndex: SerializableExplicitLink[][],
): EnrichedEvent[] {
  const byId = new Map<string, EnrichedEvent>();
  for (let i = 0; i < events.length; i += 1) {
    byId.set(events[i].id, events[i]);
  }

  for (let i = 0; i < events.length; i += 1) {
    const ev = events[i];
    const rawLinks = serializedLinksByIndex[i];
    const resolvedLinks: ExplicitLinkInfo[] = [];
    for (let k = 0; k < rawLinks.length; k += 1) {
      const lnk = rawLinks[k];
      const targetEvent = byId.get(lnk.otherId);
      if (!targetEvent) continue;
      resolvedLinks.push({
        ...lnk,
        targetEvent,
      });
    }
    ev.explicitLinks = resolvedLinks;
  }

  attachConcurrentEventMetadata(events);
  return events;
}

export function rehydrateEnrichedEvents(
  serialized: SerializableEnrichedEvent[],
  rulers: RulerPeriod[],
): EnrichedEvent[] {
  const rulerById = new Map(rulers.map((r) => [r.id, r]));
  const serializedLinksByIndex: SerializableExplicitLink[][] = [];

  const events: EnrichedEvent[] = serialized.map((item) => {
    const { overlappingRulerIds, explicitLinks, ...rest } = item;
    serializedLinksByIndex.push(explicitLinks);
    const overlappingRulers = overlappingRulerIds
      .map((id) => rulerById.get(id))
      .filter((r): r is RulerPeriod => Boolean(r));
    return {
      ...rest,
      overlappingRulers,
      concurrentEvents: [],
      explicitLinks: [],
    };
  });

  return wireRehydratedGraph(events, serializedLinksByIndex);
}

export function buildPrebuiltCoreOverlays(events: EnrichedEvent[]): PrebuiltEventOverlay[] {
  return events.map((ev) => ({
    id: ev.id,
    sourceFile: ev.sourceFile,
    detailScope: ev.detailScope,
    ...(ev.campaignPackId ? { campaignPackId: ev.campaignPackId } : {}),
    seq: ev.seq,
    startYear: ev.startYear,
    endYear: ev.endYear,
    activeFrom: ev.activeFrom,
    activeTo: ev.activeTo,
    startPrecision: ev.startPrecision,
    activeStartPrecision: ev.activeStartPrecision,
    endPrecision: ev.endPrecision,
    ...(ev.datePrecision ? { datePrecision: ev.datePrecision } : {}),
    ...(ev.resolvedDateCertainty ? { resolvedDateCertainty: ev.resolvedDateCertainty } : {}),
    ...(ev.earliestStartJdn !== undefined ? { earliestStartJdn: ev.earliestStartJdn } : {}),
    ...(ev.latestEndJdn !== undefined ? { latestEndJdn: ev.latestEndJdn } : {}),
    isAtomic: ev.isAtomic,
    duration: ev.duration,
    eraId: ev.eraId,
    eraRoman: ev.eraRoman,
    eraTitle: ev.eraTitle,
    overlappingRulerIds: ev.overlappingRulers.map((r) => r.id),
    ruler: ev.ruler,
    reignPeriod: ev.reignPeriod,
    prerequisitesList: ev.prerequisitesList,
    concurrentCount: ev.concurrentCount,
    explicitLinks: ev.explicitLinks.map(({ targetEvent: _target, ...linkRest }) => linkRest),
    retrospectiveLinks: ev.retrospectiveLinks,
  }));
}

/**
 * Восстанавливает полный граф `EnrichedEvent[]` из загруженных JSON-модулей и компактных
 * build-time оверлеев без повторного парсинга дат и расчёта 3 слоёв связей.
 * Возвращает `null`, если состав узлов не совпадает с предкомпилированным снимком.
 */
export function rehydrateCoreEventsFromPrebuilt(
  manifest: SyncManifest,
  filesMap: Record<string, TimelineDataFile>,
  rulers: RulerPeriod[],
  overlays: PrebuiltEventOverlay[],
): EnrichedEvent[] | null {
  if (!overlays || overlays.length === 0) return null;

  const rulerById = new Map(rulers.map((r) => [r.id, r]));
  const overlayById = new Map<string, PrebuiltEventOverlay>();
  for (let i = 0; i < overlays.length; i += 1) {
    overlayById.set(overlays[i].id, overlays[i]);
  }

  const rehydrated: EnrichedEvent[] = [];
  const rawLinksByEventId = new Map<string, SerializableExplicitLink[]>();

  for (const fileMeta of manifest.mountedFiles) {
    if (
      !fileMeta.enabled ||
      fileMeta.role === 'trunk' ||
      fileMeta.role === 'rulers_branch' ||
      fileMeta.fileId === 'rulers'
    ) {
      continue;
    }
    if (fileMeta.loadPolicy === 'on_demand' || fileMeta.detailScope === 'campaign') {
      return null;
    }
    const fileObj = filesMap[fileMeta.path];
    if (!isBranchFile(fileObj)) return null;

    const declaredBranches = collectBranchesFromDataFile(fileObj, fileMeta.path);
    const fallbackBranchId = declaredBranches.find((b) => !b.isGroup)?.id;

    for (const rawNode of fileObj.nodes) {
      const base = sanitizeTimelineNode(rawNode, fallbackBranchId);
      if (!base) continue;
      const ov = overlayById.get(base.id);
      if (!ov) return null;

      const overlappingRulers = ov.overlappingRulerIds
        .map((id) => rulerById.get(id))
        .filter((r): r is RulerPeriod => Boolean(r));

      rawLinksByEventId.set(base.id, ov.explicitLinks);
      rehydrated.push({
        ...base,
        sourceFile: ov.sourceFile,
        detailScope: ov.detailScope,
        ...(ov.campaignPackId ? { campaignPackId: ov.campaignPackId } : {}),
        seq: ov.seq,
        startYear: ov.startYear,
        endYear: ov.endYear,
        activeFrom: ov.activeFrom,
        activeTo: ov.activeTo,
        startPrecision: ov.startPrecision,
        activeStartPrecision: ov.activeStartPrecision,
        endPrecision: ov.endPrecision,
        datePrecision: ov.datePrecision,
        ...(ov.resolvedDateCertainty ? { resolvedDateCertainty: ov.resolvedDateCertainty } : {}),
        ...(ov.earliestStartJdn !== undefined ? { earliestStartJdn: ov.earliestStartJdn } : {}),
        ...(ov.latestEndJdn !== undefined ? { latestEndJdn: ov.latestEndJdn } : {}),
        isAtomic: ov.isAtomic,
        duration: ov.duration,
        eraId: ov.eraId,
        eraRoman: ov.eraRoman,
        eraTitle: ov.eraTitle,
        overlappingRulers,
        ruler: ov.ruler,
        reignPeriod: ov.reignPeriod,
        prerequisitesList: ov.prerequisitesList,
        concurrentEvents: [],
        concurrentCount: ov.concurrentCount,
        explicitLinks: [],
        retrospectiveLinks: ov.retrospectiveLinks,
      });
    }
  }

  if (rehydrated.length !== overlays.length) {
    return null;
  }

  rehydrated.sort((a, b) => {
    if (a.startPrecision.sortKey !== b.startPrecision.sortKey) {
      return a.startPrecision.sortKey - b.startPrecision.sortKey;
    }
    return a.seq - b.seq;
  });

  const linksByIndex = rehydrated.map((ev) => rawLinksByEventId.get(ev.id) ?? []);
  return wireRehydratedGraph(rehydrated, linksByIndex);
}

export function serializePersonDossierIndex(index: {
  dossiers: Map<string, PersonDossier>;
  rawToKey: Map<string, string>;
}): SerializablePersonDossierIndex {
  const dossiers: SerializablePersonDossier[] = [];
  index.dossiers.forEach((d) => {
    dossiers.push({
      key: d.key,
      displayName: d.displayName,
      variants: d.variants,
      eventIds: d.events.map((ev) => ev.id),
      bioCardId: d.bioCard?.id ?? null,
      rulerIds: d.rulers.map((r) => r.id),
      yearRange: d.yearRange,
      branchCounts: d.branchCounts,
      ...(d.entityId ? { entityId: d.entityId } : {}),
      ...(d.wikidataId ? { wikidataId: d.wikidataId } : {}),
      ...(d.lifeYears ? { lifeYears: d.lifeYears } : {}),
      ...(d.roles && d.roles.length > 0 ? { roles: d.roles } : {}),
      ...(d.description ? { description: d.description } : {}),
    });
  });

  return {
    dossiers,
    rawToKey: Array.from(index.rawToKey.entries()),
  };
}

export function rehydratePersonDossierIndex(
  serialized: SerializablePersonDossierIndex,
  events: EnrichedEvent[],
  rulers: RulerPeriod[],
): { dossiers: Map<string, PersonDossier>; rawToKey: Map<string, string> } {
  const eventById = new Map(events.map((ev) => [ev.id, ev]));
  const rulerById = new Map(rulers.map((r) => [r.id, r]));
  const dossiers = new Map<string, PersonDossier>();

  for (const dto of serialized.dossiers) {
    const resolvedEvents = dto.eventIds
      .map((id) => eventById.get(id))
      .filter((ev): ev is EnrichedEvent => Boolean(ev));
    const resolvedRulers = dto.rulerIds
      .map((id) => rulerById.get(id))
      .filter((r): r is RulerPeriod => Boolean(r));
    const bioCard = dto.bioCardId ? (eventById.get(dto.bioCardId) ?? null) : null;

    dossiers.set(dto.key, {
      key: dto.key,
      displayName: dto.displayName,
      variants: dto.variants,
      events: resolvedEvents,
      eventIds: new Set(dto.eventIds),
      bioCard,
      rulers: resolvedRulers,
      yearRange: dto.yearRange,
      branchCounts: dto.branchCounts,
      ...(dto.entityId ? { entityId: dto.entityId } : {}),
      ...(dto.wikidataId ? { wikidataId: dto.wikidataId } : {}),
      ...(dto.lifeYears ? { lifeYears: dto.lifeYears } : {}),
      ...(dto.roles && dto.roles.length > 0 ? { roles: dto.roles } : {}),
      ...(dto.description ? { description: dto.description } : {}),
    });
  }

  return {
    dossiers,
    rawToKey: new Map(serialized.rawToKey),
  };
}

function serializeCommandItem(item: CommandSearchItem): SerializableCommandSearchItem {
  return {
    ...item,
    titleStems: item.titleStems ? Array.from(item.titleStems) : undefined,
    fullStems: item.fullStems ? Array.from(item.fullStems) : undefined,
  };
}

function rehydrateCommandItem(item: SerializableCommandSearchItem): CommandSearchItem {
  return {
    ...item,
    titleStems:
      item.titleStems instanceof Set
        ? item.titleStems
        : Array.isArray(item.titleStems)
          ? new Set(item.titleStems)
          : undefined,
    fullStems:
      item.fullStems instanceof Set
        ? item.fullStems
        : Array.isArray(item.fullStems)
          ? new Set(item.fullStems)
          : undefined,
  };
}

export function serializeCommandSearchIndex(
  index: CommandSearchIndex,
): SerializableCommandSearchIndex {
  const items = index.items.map(serializeCommandItem);
  const itemById = new Map(items.map((item) => [item.id, item]));
  const mapCategory = (cat: CommandSearchCategory) =>
    index.byCategory[cat].map((it) => itemById.get(it.id) ?? serializeCommandItem(it));

  return {
    items,
    byCategory: {
      eras: mapCategory('eras'),
      rulers: mapCategory('rulers'),
      campaigns: mapCategory('campaigns'),
      reading: mapCategory('reading'),
      events: mapCategory('events'),
      people: mapCategory('people'),
    },
  };
}

export function rehydrateCommandSearchIndex(
  serialized: SerializableCommandSearchIndex,
): CommandSearchIndex {
  const items = serialized.items.map(rehydrateCommandItem);
  const itemById = new Map(items.map((item) => [item.id, item]));
  const mapCategory = (cat: CommandSearchCategory) =>
    (serialized.byCategory[cat] ?? []).map(
      (it) => itemById.get(it.id) ?? rehydrateCommandItem(it),
    );

  return {
    items,
    byCategory: {
      eras: mapCategory('eras'),
      rulers: mapCategory('rulers'),
      campaigns: mapCategory('campaigns'),
      reading: mapCategory('reading'),
      events: mapCategory('events'),
      people: mapCategory('people'),
    },
  };
}
