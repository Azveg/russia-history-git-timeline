import { parseBranchSelection } from '../engine/layout/branchSelection';
import { startTransition, useCallback, useEffect, useRef, useState } from 'react';
import { registerEntityRegistries } from '../engine/entities/entityRegistry';
import {
  fetchEntityRegistries,
  fetchTimelinePrebuiltSnapshot,
  fetchTimelineRepository,
  hydrateRemainingTimelineModules,
  loadCampaignPackModules,
  type TimelineRepositorySnapshot,
} from '../engine/repository/timelineRepository';
import type { TimelinePrebuiltSnapshot } from '../engine/worker/engineSerialization';
import type {
  CampaignPackRegistryEntry,
  EntityRegistriesBundle,
  SyncManifest,
  TimelineDataFile,
} from '../types/timeline';

const EMPTY_FILES: Record<string, TimelineDataFile> = {};
const EMPTY_CAMPAIGN_PACKS: CampaignPackRegistryEntry[] = [];
const EMPTY_STRING_LIST: string[] = [];

export interface UseTimelineDataOptions {
  initialParams: URLSearchParams;
}

export interface UseTimelineDataResult {
  manifest: SyncManifest | null;
  filesMap: Record<string, TimelineDataFile>;
  campaignPacks: CampaignPackRegistryEntry[];
  loadedCampaignIds: string[];
  failedCampaignIds: string[];
  loadingCampaignId: string | null;
  loading: boolean;
  loadError: string | null;
  isFullyHydrated: boolean;
  isHydrating: boolean;
  isRetrying: boolean;
  partialLoadWarning: string | null;
  prebuiltSnapshot: TimelinePrebuiltSnapshot | null;
  entityRegistries: EntityRegistriesBundle | null;
  reloadRepository: () => Promise<void>;
  ensureAllModulesLoaded: (options?: { priority?: boolean }) => Promise<void>;
  loadCampaignPack: (campaignId: string) => Promise<boolean>;
}

export function useTimelineData({ initialParams }: UseTimelineDataOptions): UseTimelineDataResult {
  const [snapshot, setSnapshot] = useState<TimelineRepositorySnapshot | null>(null);
  const snapshotRef = useRef<TimelineRepositorySnapshot | null>(null);
  snapshotRef.current = snapshot;
  const [loading, setLoading] = useState(true);
  const [initialLoadError, setInitialLoadError] = useState<string | null>(null);
  const [hydrationError, setHydrationError] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);
  const [loadingCampaignId, setLoadingCampaignId] = useState<string | null>(null);
  const [prebuiltSnapshot, setPrebuiltSnapshot] = useState<TimelinePrebuiltSnapshot | null>(null);
  const [entityRegistries, setEntityRegistries] = useState<EntityRegistriesBundle | null>(null);
  const requestedPrebuiltHashRef = useRef<string | null>(null);
  const requestedEntitiesKeyRef = useRef<string | null>(null);

  const ensureAllModulesLoaded = useCallback(async (options?: { priority?: boolean }) => {
    try {
      const result = await hydrateRemainingTimelineModules(options);
      if (result) {
        startTransition(() => {
          setSnapshot(result);
          setHydrationError(false);
        });
      }
    } catch {
      setHydrationError(true);
    }
  }, []);

  const loadCampaignPack = useCallback(async (campaignId: string): Promise<boolean> => {
    if (snapshotRef.current?.loadedCampaignIds.includes(campaignId)) {
      return true;
    }
    setLoadingCampaignId(campaignId);
    try {
      const result = await loadCampaignPackModules(campaignId);
      if (result) {
        // Commit snapshot and clear loadingCampaignId in the same synchronous React batch
        // to avoid startTransition starvation against the campaign auto-load effect.
        setSnapshot(result);
        setLoadingCampaignId((prev) => (prev === campaignId ? null : prev));
        return result.loadedCampaignIds.includes(campaignId);
      }
      setLoadingCampaignId((prev) => (prev === campaignId ? null : prev));
      return false;
    } catch {
      setLoadingCampaignId((prev) => (prev === campaignId ? null : prev));
      return false;
    }
  }, []);

  const loadRepositoryData = useCallback(async () => {
    setLoading(true);
    setInitialLoadError(null);

    const selection = parseBranchSelection(initialParams.get('branches'));
    const requestedBranches = Object.keys(selection.overrides).filter((id) => selection.overrides[id]);

    try {
      const repo = await fetchTimelineRepository({
        progressive: true,
        requiredBranchIds: requestedBranches,
        target: {
          cardId: initialParams.get('card') ?? undefined,
          personKey: initialParams.get('person') ?? undefined,
          campaignId: initialParams.get('campaign') ?? undefined,
        },
      });
      setSnapshot(repo);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Неизвестная ошибка загрузки данных';
      setInitialLoadError(msg);
    } finally {
      setLoading(false);
    }
  }, [initialParams]);

  useEffect(() => {
    void loadRepositoryData();
  }, [loadRepositoryData]);

  const failedModuleCount = snapshot?.failedModulePaths.length ?? 0;
  const failedCampaignCount = snapshot?.failedCampaignIds.length ?? 0;
  const failedPathSet = new Set(snapshot?.failedModulePaths ?? EMPTY_STRING_LIST);
  const hasUnattemptedModules =
    (snapshot?.missingModulePaths.some((path) => !failedPathSet.has(path)) ?? false) && !hydrationError;

  // Phase 2: hydrate remaining non-default core modules smoothly during browser idle time
  // (on_demand campaign packs are excluded from missingModulePaths and only fetched when requested)
  useEffect(() => {
    if (loading || !hasUnattemptedModules) return;

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(() => {
        void ensureAllModulesLoaded({ priority: false });
      }, { timeout: 1200 });
      return () => {
        win.cancelIdleCallback?.(idleId);
      };
    }

    const timer = window.setTimeout(() => {
      void ensureAllModulesLoaded({ priority: false });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [loading, hasUnattemptedModules, ensureAllModulesLoaded]);

  // Фоновая загрузка предкомпилированного снимка ядра (только в build с buildDataHash, с кэшем IndexedDB)
  useEffect(() => {
    const isTestEnv =
      typeof import.meta !== 'undefined' &&
      (import.meta as { env?: { MODE?: string } }).env?.MODE === 'test';
    const buildDataHash = snapshot?.buildDataHash;
    if (isTestEnv || !buildDataHash) return;
    if (requestedPrebuiltHashRef.current === buildDataHash) return;
    requestedPrebuiltHashRef.current = buildDataHash;

    let cancelled = false;
    void fetchTimelinePrebuiltSnapshot({
      buildDataHash,
      prebuiltPath: snapshot?.prebuiltPath,
    }).then((loaded) => {
      if (!cancelled && loaded && loaded.buildDataHash === buildDataHash) {
        startTransition(() => {
          setPrebuiltSnapshot(loaded);
        });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [snapshot?.buildDataHash, snapshot?.prebuiltPath]);

  // Фоновая загрузка канонических справочников персон и топонимов (persons.json / places.json)
  useEffect(() => {
    const isTestEnv =
      typeof import.meta !== 'undefined' &&
      (import.meta as { env?: { MODE?: string } }).env?.MODE === 'test';
    if (isTestEnv || !snapshot) return;

    const entitiesKey = `${snapshot.buildDataHash ?? 'dev'}:${snapshot.entityRegistryPaths?.persons ?? ''}:${snapshot.entityRegistryPaths?.places ?? ''}`;
    if (requestedEntitiesKeyRef.current === entitiesKey) return;
    requestedEntitiesKeyRef.current = entitiesKey;

    let cancelled = false;
    void fetchEntityRegistries({
      buildDataHash: snapshot.buildDataHash,
      entityRegistryPaths: snapshot.entityRegistryPaths,
    }).then((loaded) => {
      if (!cancelled && loaded) {
        registerEntityRegistries(loaded);
        startTransition(() => {
          setEntityRegistries(loaded);
        });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [snapshot]);

  const reloadRepository = useCallback(async () => {
    const currentSnapshot = snapshotRef.current;
    if (!currentSnapshot) {
      await loadRepositoryData();
      return;
    }
    setIsRetrying(true);
    try {
      const failedCampaignsToRetry = [...currentSnapshot.failedCampaignIds];
      await Promise.all([
        ensureAllModulesLoaded({ priority: true }),
        ...failedCampaignsToRetry.map((campaignId) => loadCampaignPack(campaignId)),
      ]);
    } finally {
      setIsRetrying(false);
    }
  }, [loadRepositoryData, ensureAllModulesLoaded, loadCampaignPack]);

  const hasLoadedModules = snapshot?.manifest.mountedFiles.some(
    (module) => module.enabled && Boolean(snapshot.files[module.path]),
  ) ?? false;
  const hasFailures = failedModuleCount > 0 || failedCampaignCount > 0 || hydrationError;
  const loadError = initialLoadError ?? (
    hasFailures && !hasLoadedModules && !hasUnattemptedModules
      ? 'Исторические данные временно недоступны.'
      : null
  );

  return {
    manifest: snapshot?.manifest ?? null,
    filesMap: snapshot?.files ?? EMPTY_FILES,
    campaignPacks: snapshot?.campaignPacks ?? EMPTY_CAMPAIGN_PACKS,
    loadedCampaignIds: snapshot?.loadedCampaignIds ?? EMPTY_STRING_LIST,
    failedCampaignIds: snapshot?.failedCampaignIds ?? EMPTY_STRING_LIST,
    loadingCampaignId,
    loading: loading || (!hasLoadedModules && hasUnattemptedModules),
    loadError,
    isFullyHydrated: snapshot?.isFullyHydrated ?? false,
    isHydrating: hasUnattemptedModules || isRetrying,
    isRetrying,
    partialLoadWarning: hasFailures && hasLoadedModules
      ? 'Часть исторических данных недоступна. Поиск и аналитика могут показывать неполные результаты.'
      : null,
    prebuiltSnapshot,
    entityRegistries,
    reloadRepository,
    ensureAllModulesLoaded,
    loadCampaignPack,
  };
}
