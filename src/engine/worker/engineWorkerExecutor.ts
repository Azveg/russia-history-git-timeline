import type {
  BranchDefinition,
  EnrichedEvent,
  PersonDossier,
  RulerPeriod,
  SyncManifest,
  TimelineDataFile,
} from '../../types/timeline';
import type { CommandSearchIndex } from '../search/commandSearch.ts';
import {
  buildCommandSearchIndex,
  buildPersonDossierIndex,
  computeTimelineYearBounds,
  extractBranchesFromStore,
  extractRulersFromStore,
  filterEventsForAnalyticsScope,
  getEnrichedEvents,
  registerEntityRegistries,
  resolveMacroEras,
} from '../timelineEngine.ts';
import {
  rehydrateCoreEventsFromPrebuilt,
  rehydratePersonDossierIndex,
  serializeCommandSearchIndex,
  serializeEnrichedEvents,
  serializePersonDossierIndex,
  type SerializableCommandSearchIndex,
  type SerializablePersonDossierIndex,
  type TimelinePrebuiltSnapshot,
} from './engineSerialization.ts';
import type {
  ComputeRepositoryArtifactsPayload,
  ComputeRepositoryArtifactsResult,
  ComputeSecondaryIndexesPayload,
  ComputeSecondaryIndexesResult,
  EngineWorkerRequest,
  EngineWorkerResponse,
} from './engineWorkerProtocol.ts';

interface CachedWorkerSession {
  revisionKey: string;
  manifest: SyncManifest;
  filesMap: Record<string, TimelineDataFile>;
  branches: BranchDefinition[];
  rulers: RulerPeriod[];
  enrichedEvents: EnrichedEvent[];
  coreEnrichedEvents: EnrichedEvent[];
  prebuiltSnapshot: TimelinePrebuiltSnapshot | null;
  usedPrebuilt: boolean;
  personIndexByScope: Map<boolean, { dossiers: Map<string, PersonDossier>; rawToKey: Map<string, string> }>;
  serializedPersonByScope: Map<boolean, SerializablePersonDossierIndex>;
  serializedSearchByScope: Map<boolean, SerializableCommandSearchIndex>;
}

/**
 * Создаёт изолированный исполнитель задач движка.
 * Используется как внутри Web Worker (`timelineEngine.worker.ts`), так и в безопасном фолбэке в dev/test.
 */
export function createEngineWorkerExecutor() {
  let cachedSession: CachedWorkerSession | null = null;

  const ensurePersonIndex = (
    session: CachedWorkerSession,
    includeCampaign: boolean,
  ): {
    live: { dossiers: Map<string, PersonDossier>; rawToKey: Map<string, string> };
    serialized: SerializablePersonDossierIndex;
  } => {
    const cachedLive = session.personIndexByScope.get(includeCampaign);
    const cachedSerialized = session.serializedPersonByScope.get(includeCampaign);
    if (cachedLive && cachedSerialized) {
      return { live: cachedLive, serialized: cachedSerialized };
    }

    const scopeEvents = includeCampaign ? session.enrichedEvents : session.coreEnrichedEvents;
    if (!includeCampaign && session.usedPrebuilt && session.prebuiltSnapshot?.personIndex) {
      const live = rehydratePersonDossierIndex(
        session.prebuiltSnapshot.personIndex,
        scopeEvents,
        session.rulers,
      );
      session.personIndexByScope.set(includeCampaign, live);
      session.serializedPersonByScope.set(includeCampaign, session.prebuiltSnapshot.personIndex);
      return { live, serialized: session.prebuiltSnapshot.personIndex };
    }

    const live = buildPersonDossierIndex(scopeEvents, session.rulers);
    const serialized = serializePersonDossierIndex(live);
    session.personIndexByScope.set(includeCampaign, live);
    session.serializedPersonByScope.set(includeCampaign, serialized);
    return { live, serialized };
  };

  const ensureSearchIndex = (
    session: CachedWorkerSession,
    includeCampaign: boolean,
    campaignPacks: ComputeRepositoryArtifactsPayload['campaignPacks'],
  ): SerializableCommandSearchIndex => {
    const cached = session.serializedSearchByScope.get(includeCampaign);
    if (cached) return cached;

    if (!includeCampaign && session.usedPrebuilt && session.prebuiltSnapshot?.searchIndex) {
      session.serializedSearchByScope.set(includeCampaign, session.prebuiltSnapshot.searchIndex);
      return session.prebuiltSnapshot.searchIndex;
    }

    const scopeEvents = includeCampaign ? session.enrichedEvents : session.coreEnrichedEvents;
    const { live: personLive } = ensurePersonIndex(session, includeCampaign);
    const index: CommandSearchIndex = buildCommandSearchIndex({
      eras: resolveMacroEras(session.manifest.macroEras),
      rulers: session.rulers,
      events: scopeEvents,
      personDossiers: personLive.dossiers,
      campaignPacks,
      branches: session.branches,
    });
    const serialized = serializeCommandSearchIndex(index);
    session.serializedSearchByScope.set(includeCampaign, serialized);
    return serialized;
  };

  const computeRepositoryArtifacts = (
    payload: ComputeRepositoryArtifactsPayload,
  ): ComputeRepositoryArtifactsResult => {
    const {
      revisionKey,
      manifest,
      filesMap,
      campaignPacks,
      activeCampaignId,
      computePersonIndex,
      computeSearchIndex,
      prebuiltSnapshot = null,
      entityRegistries,
    } = payload;

    if (entityRegistries !== undefined) {
      registerEntityRegistries(entityRegistries);
    }

    const branches = extractBranchesFromStore(manifest, filesMap);
    const rulersMeta = manifest.mountedFiles.find(
      (m) => m.role === 'trunk' || m.role === 'rulers_branch' || m.fileId === 'rulers',
    );
    const rulersFile = rulersMeta && rulersMeta.enabled ? filesMap[rulersMeta.path] : undefined;
    const rulers =
      rulersMeta && rulersFile
        ? extractRulersFromStore(manifest, { [rulersMeta.path]: rulersFile })
        : [];

    let usedPrebuilt = false;
    let enrichedEvents: EnrichedEvent[] | null = null;
    if (!activeCampaignId && prebuiltSnapshot?.coreOverlays?.length) {
      enrichedEvents = rehydrateCoreEventsFromPrebuilt(
        manifest,
        filesMap,
        rulers,
        prebuiltSnapshot.coreOverlays,
      );
      usedPrebuilt = enrichedEvents !== null;
    }

    if (!enrichedEvents) {
      enrichedEvents = getEnrichedEvents(manifest, filesMap, rulers);
    }

    const coreEnrichedEvents = filterEventsForAnalyticsScope(enrichedEvents, {
      includeCampaignDetails: false,
    });
    const timelineBounds = computeTimelineYearBounds(manifest, rulers, enrichedEvents);

    const session: CachedWorkerSession = {
      revisionKey,
      manifest,
      filesMap,
      branches,
      rulers,
      enrichedEvents,
      coreEnrichedEvents,
      prebuiltSnapshot,
      usedPrebuilt,
      personIndexByScope: new Map(),
      serializedPersonByScope: new Map(),
      serializedSearchByScope: new Map(),
    };
    cachedSession = session;

    const includeCampaign = Boolean(activeCampaignId);
    const personIndex =
      computePersonIndex || computeSearchIndex
        ? ensurePersonIndex(session, includeCampaign).serialized
        : null;
    const searchIndex = computeSearchIndex
      ? ensureSearchIndex(session, includeCampaign, campaignPacks)
      : null;

    return {
      revisionKey,
      branches,
      rulers,
      enrichedEvents: serializeEnrichedEvents(enrichedEvents),
      timelineBounds,
      usedPrebuilt,
      personIndex,
      searchIndex,
    };
  };

  const computeSecondaryIndexes = (
    payload: ComputeSecondaryIndexesPayload,
  ): ComputeSecondaryIndexesResult => {
    const {
      revisionKey,
      activeCampaignId,
      campaignPacks,
      computePersonIndex,
      computeSearchIndex,
      fallbackManifest,
      fallbackFilesMap,
      entityRegistries,
    } = payload;

    if (entityRegistries !== undefined) {
      registerEntityRegistries(entityRegistries);
    }

    let session = cachedSession && cachedSession.revisionKey === revisionKey ? cachedSession : null;
    if (!session) {
      if (!fallbackManifest || !fallbackFilesMap) {
        throw new Error(`Worker session miss for revision "${revisionKey}"`);
      }
      computeRepositoryArtifacts({
        revisionKey,
        manifest: fallbackManifest,
        filesMap: fallbackFilesMap,
        campaignPacks,
        activeCampaignId,
        computePersonIndex: false,
        computeSearchIndex: false,
        prebuiltSnapshot: null,
        entityRegistries,
      });
      session = cachedSession!;
    }

    const includeCampaign = Boolean(activeCampaignId);
    const personIndex =
      computePersonIndex || computeSearchIndex
        ? ensurePersonIndex(session, includeCampaign).serialized
        : null;
    const searchIndex = computeSearchIndex
      ? ensureSearchIndex(session, includeCampaign, campaignPacks)
      : null;

    return {
      revisionKey,
      personIndex,
      searchIndex,
    };
  };

  const handleRequest = (request: EngineWorkerRequest): EngineWorkerResponse => {
    try {
      if (request.type === 'computeRepositoryArtifacts') {
        const result = computeRepositoryArtifacts(request.payload);
        return { id: request.id, type: 'computeRepositoryArtifacts', ok: true, result };
      }
      const result = computeSecondaryIndexes(request.payload);
      return { id: request.id, type: 'computeSecondaryIndexes', ok: true, result };
    } catch (error) {
      return {
        id: request.id,
        type: request.type,
        ok: false,
        error: error instanceof Error ? error.message : 'Ошибка вычислений в Engine Worker',
      };
    }
  };

  return { handleRequest };
}
