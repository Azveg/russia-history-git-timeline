import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  filterEventsForAnalyticsScope,
  type CommandSearchIndex,
} from '../engine/timelineEngine';
import {
  rehydrateCommandSearchIndex,
  rehydrateEnrichedEvents,
  rehydratePersonDossierIndex,
  type TimelinePrebuiltSnapshot,
} from '../engine/worker/engineSerialization';
import {
  getSharedEngineWorkerClient,
  type EngineWorkerClient,
} from '../engine/worker/engineWorkerClient';
import type {
  BranchDefinition,
  CampaignPackRegistryEntry,
  EnrichedEvent,
  EntityRegistriesBundle,
  PersonDossier,
  RulerPeriod,
  SyncManifest,
  TimelineDataFile,
} from '../types/timeline';

const EMPTY_BRANCHES: BranchDefinition[] = [];
const EMPTY_RULERS: RulerPeriod[] = [];
const EMPTY_EVENTS: EnrichedEvent[] = [];
const EMPTY_TIMELINE_BOUNDS = { minYear: 862, maxYear: 2000 };
const EMPTY_PERSON_DOSSIERS = new Map<string, PersonDossier>();
const EMPTY_PERSON_RAW_TO_KEY = new Map<string, string>();

const filesObjectIdMap = new WeakMap<Record<string, TimelineDataFile>, number>();
let nextFilesObjectId = 1;

function getFilesObjectId(filesMap: Record<string, TimelineDataFile>): number {
  let id = filesObjectIdMap.get(filesMap);
  if (id === undefined) {
    id = nextFilesObjectId++;
    filesObjectIdMap.set(filesMap, id);
  }
  return id;
}

export interface SecondaryIndexSyncRequest {
  activeCampaignId: string | null;
  computePersonIndex: boolean;
  computeSearchIndex: boolean;
}

export interface UseTimelineEngineWorkerOptions {
  manifest: SyncManifest | null;
  filesMap: Record<string, TimelineDataFile>;
  campaignPacks: CampaignPackRegistryEntry[];
  prebuiltSnapshot: TimelinePrebuiltSnapshot | null;
  entityRegistries?: EntityRegistriesBundle | null;
  initialSecondaryRequest?: SecondaryIndexSyncRequest;
  workerClient?: EngineWorkerClient;
}

export interface UseTimelineEngineWorkerResult {
  branches: BranchDefinition[];
  rulers: RulerPeriod[];
  enrichedEvents: EnrichedEvent[];
  coreEnrichedEvents: EnrichedEvent[];
  timelineBounds: { minYear: number; maxYear: number };
  personDossiers: Map<string, PersonDossier>;
  personRawToKey: Map<string, string>;
  commandSearchIndex: CommandSearchIndex | null;
  isEngineReady: boolean;
  isEngineComputing: boolean;
  syncSecondaryIndexes: (request: SecondaryIndexSyncRequest) => void;
}

export function useTimelineEngineWorker({
  manifest,
  filesMap,
  campaignPacks,
  prebuiltSnapshot,
  entityRegistries,
  initialSecondaryRequest = {
    activeCampaignId: null,
    computePersonIndex: false,
    computeSearchIndex: false,
  },
  workerClient,
}: UseTimelineEngineWorkerOptions): UseTimelineEngineWorkerResult {
  const client = workerClient ?? getSharedEngineWorkerClient();

  const [branches, setBranches] = useState<BranchDefinition[]>(EMPTY_BRANCHES);
  const [rulers, setRulers] = useState<RulerPeriod[]>(EMPTY_RULERS);
  const [enrichedEvents, setEnrichedEvents] = useState<EnrichedEvent[]>(EMPTY_EVENTS);
  const [timelineBounds, setTimelineBounds] = useState<{ minYear: number; maxYear: number }>(
    EMPTY_TIMELINE_BOUNDS,
  );
  const [personDossiers, setPersonDossiers] =
    useState<Map<string, PersonDossier>>(EMPTY_PERSON_DOSSIERS);
  const [personRawToKey, setPersonRawToKey] =
    useState<Map<string, string>>(EMPTY_PERSON_RAW_TO_KEY);
  const [commandSearchIndex, setCommandSearchIndex] = useState<CommandSearchIndex | null>(null);
  const [isEngineReady, setIsEngineReady] = useState(false);
  const [isEngineComputing, setIsEngineComputing] = useState(false);

  const secondaryReqRef = useRef<SecondaryIndexSyncRequest>(initialSecondaryRequest);
  const [secondarySyncTick, setSecondarySyncTick] = useState(0);

  const latestPrimaryTokenRef = useRef(0);
  const latestSecondaryTokenRef = useRef(0);
  const committedStateRef = useRef<{
    revisionKey: string;
    events: EnrichedEvent[];
    rulers: RulerPeriod[];
    includeCampaign: boolean;
    hasPerson: boolean;
    hasSearch: boolean;
  } | null>(null);

  const revisionKey = useMemo(() => {
    if (!manifest) return '';
    const entMarker = entityRegistries
      ? `e${entityRegistries.persons?.entities.length ?? 0}-${entityRegistries.places?.entities.length ?? 0}`
      : 'e0';
    return `${getFilesObjectId(filesMap)}:${manifest.mountedFiles.length}:${prebuiltSnapshot?.buildDataHash ?? 'live'}:${entMarker}`;
  }, [manifest, filesMap, prebuiltSnapshot, entityRegistries]);

  // Этап 1: основное обогащение графа, авто-связывание и сборка границ вне Main Thread
  useEffect(() => {
    if (!manifest || !revisionKey) return;

    let cancelled = false;
    const token = ++latestPrimaryTokenRef.current;
    const req = secondaryReqRef.current;
    const includeCampaign = Boolean(req.activeCampaignId);
    setIsEngineComputing(true);

    void client
      .computeRepositoryArtifacts({
        revisionKey,
        manifest,
        filesMap,
        campaignPacks,
        activeCampaignId: req.activeCampaignId,
        computePersonIndex: req.computePersonIndex,
        computeSearchIndex: req.computeSearchIndex,
        prebuiltSnapshot,
        ...(entityRegistries !== undefined ? { entityRegistries } : {}),
      })
      .then((res) => {
        if (cancelled || token !== latestPrimaryTokenRef.current) return;

        const nextEvents = rehydrateEnrichedEvents(res.enrichedEvents, res.rulers);
        setBranches(res.branches);
        setRulers(res.rulers);
        setEnrichedEvents(nextEvents);
        setTimelineBounds(res.timelineBounds);

        let hasPerson = false;
        if (res.personIndex) {
          const nextPerson = rehydratePersonDossierIndex(
            res.personIndex,
            nextEvents,
            res.rulers,
          );
          setPersonDossiers(nextPerson.dossiers);
          setPersonRawToKey(nextPerson.rawToKey);
          hasPerson = true;
        }

        let hasSearch = false;
        if (res.searchIndex) {
          setCommandSearchIndex(rehydrateCommandSearchIndex(res.searchIndex));
          hasSearch = true;
        } else {
          setCommandSearchIndex(null);
        }

        committedStateRef.current = {
          revisionKey: res.revisionKey,
          events: nextEvents,
          rulers: res.rulers,
          includeCampaign,
          hasPerson,
          hasSearch,
        };
        setIsEngineReady(true);
        setIsEngineComputing(false);
        setSecondarySyncTick((t) => t + 1);
      })
      .catch(() => {
        if (cancelled || token !== latestPrimaryTokenRef.current) return;
        setIsEngineComputing(false);
      });

    return () => {
      cancelled = true;
    };
  }, [client, manifest, filesMap, campaignPacks, prebuiltSnapshot, entityRegistries, revisionKey]);

  const syncSecondaryIndexes = useCallback((nextReq: SecondaryIndexSyncRequest) => {
    const prev = secondaryReqRef.current;
    if (
      prev.activeCampaignId === nextReq.activeCampaignId &&
      prev.computePersonIndex === nextReq.computePersonIndex &&
      prev.computeSearchIndex === nextReq.computeSearchIndex
    ) {
      return;
    }
    secondaryReqRef.current = nextReq;
    setSecondarySyncTick((t) => t + 1);
  }, []);

  // Этап 2: догрузка индекса персон и поиска Ctrl+K из кэшированной ревизии воркера (без повторной пересылки JSON)
  useEffect(() => {
    const committed = committedStateRef.current;
    if (!manifest || !committed || committed.revisionKey !== revisionKey) return;

    const req = secondaryReqRef.current;
    const includeCampaign = Boolean(req.activeCampaignId);
    const scopeChanged = committed.includeCampaign !== includeCampaign;
    const needsPerson =
      (req.computePersonIndex || req.computeSearchIndex) &&
      (scopeChanged || !committed.hasPerson);
    const needsSearch = req.computeSearchIndex && (scopeChanged || !committed.hasSearch);

    if (!needsPerson && !needsSearch) {
      if (scopeChanged && !req.computeSearchIndex) {
        setCommandSearchIndex(null);
      }
      return;
    }

    let cancelled = false;
    const token = ++latestSecondaryTokenRef.current;

    void client
      .computeSecondaryIndexes({
        revisionKey,
        activeCampaignId: req.activeCampaignId,
        campaignPacks,
        computePersonIndex: req.computePersonIndex,
        computeSearchIndex: req.computeSearchIndex,
        fallbackManifest: manifest,
        fallbackFilesMap: filesMap,
        ...(entityRegistries !== undefined ? { entityRegistries } : {}),
      })
      .then((res) => {
        if (cancelled || token !== latestSecondaryTokenRef.current) return;
        const latestCommitted = committedStateRef.current;
        if (!latestCommitted || latestCommitted.revisionKey !== res.revisionKey) return;

        if (res.personIndex) {
          const nextPerson = rehydratePersonDossierIndex(
            res.personIndex,
            latestCommitted.events,
            latestCommitted.rulers,
          );
          setPersonDossiers(nextPerson.dossiers);
          setPersonRawToKey(nextPerson.rawToKey);
          latestCommitted.hasPerson = true;
        }
        if (res.searchIndex) {
          setCommandSearchIndex(rehydrateCommandSearchIndex(res.searchIndex));
          latestCommitted.hasSearch = true;
        }
        latestCommitted.includeCampaign = includeCampaign;
      })
      .catch(() => {
        // Ошибку фонового индекса не роняем на UI; следующий триггер повторит запрос
      });

    return () => {
      cancelled = true;
    };
  }, [client, manifest, filesMap, campaignPacks, entityRegistries, revisionKey, secondarySyncTick]);

  const coreEnrichedEvents = useMemo(
    () => filterEventsForAnalyticsScope(enrichedEvents, { includeCampaignDetails: false }),
    [enrichedEvents],
  );

  return {
    branches,
    rulers,
    enrichedEvents,
    coreEnrichedEvents,
    timelineBounds,
    personDossiers,
    personRawToKey,
    commandSearchIndex,
    isEngineReady,
    isEngineComputing,
    syncSecondaryIndexes,
  };
}
