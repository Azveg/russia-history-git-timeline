import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildTimelineModuleIndex,
  buildTimelinePrebuiltSnapshot,
  computeDatasetBuildHash,
} from '../../../scripts/buildTimelineModuleIndex';
import {
  buildCommandSearchIndex,
  buildPersonDossierIndex,
  clearTimelineRepositoryCache,
  extractBranchesFromStore,
  extractRulersFromStore,
  fetchTimelinePrebuiltSnapshot,
  fetchTimelineRepository,
  getEnrichedEvents,
  resolveMacroEras,
  searchCommandIndex,
} from '../timelineEngine';
import {
  rehydrateCommandSearchIndex,
  rehydrateCoreEventsFromPrebuilt,
  rehydrateEnrichedEvents,
  rehydratePersonDossierIndex,
  serializeCommandSearchIndex,
  serializeEnrichedEvents,
  serializePersonDossierIndex,
} from '../worker/engineSerialization';
import { createEngineWorkerClient, type WorkerLike } from '../worker/engineWorkerClient';
import { createEngineWorkerExecutor } from '../worker/engineWorkerExecutor';
import type { EngineWorkerRequest } from '../worker/engineWorkerProtocol';
import { putCachedModulesBatch } from '../repository/idbModuleCache';
import type { SyncManifest, TimelineDataFile } from '../../types/timeline';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');
const DATA_DIR = path.join(PUBLIC_DIR, 'data');

function loadCoreDatasetForTest() {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(DATA_DIR, 'sync.manifest.json'), 'utf8'),
  ) as SyncManifest;
  const filesMap: Record<string, TimelineDataFile> = {};
  for (const meta of manifest.mountedFiles) {
    if (!meta.enabled || meta.loadPolicy === 'on_demand') continue;
    const rel = meta.path.replace(/^data\//, '');
    filesMap[meta.path] = JSON.parse(
      fs.readFileSync(path.join(DATA_DIR, rel), 'utf8'),
    ) as TimelineDataFile;
  }
  const branches = extractBranchesFromStore(manifest, filesMap);
  const rulers = extractRulersFromStore(manifest, filesMap);
  const enrichedEvents = getEnrichedEvents(manifest, filesMap, rulers);
  return { manifest, filesMap, branches, rulers, enrichedEvents };
}

/** Минимальная in-memory реализация IDBFactory для тестирования транзакций IndexedDB в Node */
function createMockIndexedDbFactory() {
  const stores = new Map<string, Map<string, Record<string, unknown>>>();

  const makeReq = <T>(executor: (req: { result: T; onsuccess?: () => void }) => void) => {
    const req = {
      result: undefined as unknown as T,
      error: null,
      onsuccess: undefined as (() => void) | undefined,
      onerror: undefined as (() => void) | undefined,
      onupgradeneeded: undefined as (() => void) | undefined,
      onblocked: undefined as (() => void) | undefined,
    };
    queueMicrotask(() => executor(req));
    return req;
  };

  const factory = {
    open(_name: string, _version?: number) {
      const openReq = {
        result: null as unknown as IDBDatabase,
        onsuccess: undefined as (() => void) | undefined,
        onerror: undefined as (() => void) | undefined,
        onupgradeneeded: undefined as (() => void) | undefined,
        onblocked: undefined as (() => void) | undefined,
      };

      queueMicrotask(() => {
        const db = {
          objectStoreNames: {
            contains: (storeName: string) => stores.has(storeName),
          },
          createObjectStore(storeName: string) {
            if (!stores.has(storeName)) stores.set(storeName, new Map());
            return {};
          },
          transaction(storeNames: string | string[]) {
            const names = Array.isArray(storeNames) ? storeNames : [storeNames];
            const tx = {
              oncomplete: undefined as (() => void) | undefined,
              onerror: undefined as (() => void) | undefined,
              onabort: undefined as (() => void) | undefined,
              objectStore(storeName: string) {
                const map = stores.get(storeName) ?? new Map<string, Record<string, unknown>>();
                stores.set(storeName, map);
                const keyField = storeName === 'meta' ? 'key' : 'path';
                return {
                  get(key: string) {
                    return makeReq((r) => {
                      r.result = map.get(key) as never;
                      r.onsuccess?.();
                    });
                  },
                  put(val: Record<string, unknown>) {
                    map.set(String(val[keyField]), val);
                    return makeReq((r) => {
                      r.result = String(val[keyField]) as never;
                      r.onsuccess?.();
                    });
                  },
                  openCursor() {
                    const keys = Array.from(map.keys());
                    let idx = 0;
                    const cursorReq = {
                      result: null as unknown as {
                        value: Record<string, unknown>;
                        delete: () => void;
                        continue: () => void;
                      } | null,
                      onsuccess: undefined as (() => void) | undefined,
                    };
                    const advance = () => {
                      queueMicrotask(() => {
                        if (idx >= keys.length) {
                          cursorReq.result = null;
                          cursorReq.onsuccess?.();
                          return;
                        }
                        const currentKey = keys[idx++];
                        const value = map.get(currentKey);
                        if (!value) {
                          advance();
                          return;
                        }
                        cursorReq.result = {
                          value,
                          delete: () => {
                            map.delete(currentKey);
                          },
                          continue: () => {
                            advance();
                          },
                        };
                        cursorReq.onsuccess?.();
                      });
                    };
                    advance();
                    return cursorReq;
                  },
                };
              },
            };
            void names;
            queueMicrotask(() => {
              queueMicrotask(() => {
                queueMicrotask(() => {
                  tx.oncomplete?.();
                });
              });
            });
            return tx as unknown as IDBTransaction;
          },
          close: () => undefined,
          onversionchange: null as (() => void) | null,
        } as unknown as IDBDatabase;

        openReq.result = db;
        openReq.onupgradeneeded?.();
        openReq.onsuccess?.();
      });

      return openReq as unknown as IDBOpenDBRequest;
    },
    _stores: stores,
  };

  return factory;
}

describe('Engine Worker Serialization & Prebuilt Snapshot (v2.5.0 Part 1)', () => {
  afterEach(() => {
    clearTimelineRepositoryCache();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('preserves graph references, lazy concurrentEvents, personDossiers, and search stems across RPC serialization', () => {
    const { manifest, branches, rulers, enrichedEvents } = loadCoreDatasetForTest();

    const serializedEvents = serializeEnrichedEvents(enrichedEvents);
    expect(() => JSON.stringify(serializedEvents)).not.toThrow();

    const rehydratedEvents = rehydrateEnrichedEvents(serializedEvents, rulers);
    expect(rehydratedEvents).toHaveLength(enrichedEvents.length);

    const origSample = enrichedEvents.find((e) => e.explicitLinks.length > 0 && e.concurrentCount! > 0);
    expect(origSample).toBeDefined();
    if (!origSample) return;

    const restoredSample = rehydratedEvents.find((e) => e.id === origSample.id);
    expect(restoredSample).toBeDefined();
    if (!restoredSample) return;

    expect(restoredSample.concurrentCount).toBe(origSample.concurrentCount);
    expect(restoredSample.concurrentEvents.map((c) => c.id)).toEqual(
      origSample.concurrentEvents.map((c) => c.id),
    );
    expect(restoredSample.explicitLinks).toHaveLength(origSample.explicitLinks.length);
    expect(restoredSample.explicitLinks[0].targetEvent.id).toBe(
      origSample.explicitLinks[0].targetEvent.id,
    );

    const personIndex = buildPersonDossierIndex(enrichedEvents, rulers);
    const serializedPersons = serializePersonDossierIndex(personIndex);
    const rehydratedPersons = rehydratePersonDossierIndex(
      serializedPersons,
      rehydratedEvents,
      rulers,
    );
    expect(rehydratedPersons.dossiers.size).toBe(personIndex.dossiers.size);
    expect(rehydratedPersons.rawToKey.size).toBe(personIndex.rawToKey.size);

    const searchIndex = buildCommandSearchIndex({
      eras: resolveMacroEras(manifest.macroEras),
      rulers,
      events: enrichedEvents,
      personDossiers: personIndex.dossiers,
      campaignPacks: [],
      branches,
    });
    const rehydratedSearch = rehydrateCommandSearchIndex(serializeCommandSearchIndex(searchIndex));
    expect(rehydratedSearch.items).toHaveLength(searchIndex.items.length);
    expect(rehydratedSearch.byCategory.reading.length).toBe(searchIndex.byCategory.reading.length);

    const hitsOrig = searchCommandIndex(searchIndex, 'освобождению крестьян');
    const hitsRestored = searchCommandIndex(rehydratedSearch, 'освобождению крестьян');
    expect(hitsRestored.map((g) => g.items.map((i) => i.id))).toEqual(
      hitsOrig.map((g) => g.items.map((i) => i.id)),
    );
  });

  it('builds build-time prebuilt snapshot with matching buildDataHash and rehydrates core events cleanly', () => {
    const manifestRaw = fs.readFileSync(path.join(DATA_DIR, 'sync.manifest.json'), 'utf8');
    const index = buildTimelineModuleIndex(PUBLIC_DIR);
    const prebuilt = buildTimelinePrebuiltSnapshot(PUBLIC_DIR);

    expect(index.buildDataHash).toBe(
      computeDatasetBuildHash(manifestRaw, index.fileHashes ?? {}),
    );
    expect(index.prebuiltPath).toBe('data/timeline.prebuilt.json');
    expect(prebuilt.buildDataHash).toBe(index.buildDataHash);

    const { manifest, filesMap, rulers, enrichedEvents } = loadCoreDatasetForTest();
    expect(prebuilt.coreOverlays).toHaveLength(enrichedEvents.length);

    const restoredFromOverlays = rehydrateCoreEventsFromPrebuilt(
      manifest,
      filesMap,
      rulers,
      prebuilt.coreOverlays,
    );
    expect(restoredFromOverlays).not.toBeNull();
    expect(restoredFromOverlays).toHaveLength(enrichedEvents.length);
    expect(restoredFromOverlays![0].id).toBe(enrichedEvents[0].id);
    expect(restoredFromOverlays![100].concurrentCount).toBe(enrichedEvents[100].concurrentCount);
  });

  it('runs RPC via dedicated Worker when available and fails over cleanly on worker error / fallback', async () => {
    const { manifest, filesMap } = loadCoreDatasetForTest();

    // 1. Тест полного RPC через WorkerLike
    const executor = createEngineWorkerExecutor();
    const listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
    const postMessages: EngineWorkerRequest[] = [];

    const mockWorker: WorkerLike = {
      postMessage(msg: unknown) {
        const req = msg as EngineWorkerRequest;
        postMessages.push(req);
        const res = executor.handleRequest(req);
        queueMicrotask(() => {
          listeners.get('message')?.forEach((fn) => {
            if (typeof fn === 'function') fn({ data: res } as unknown as Event);
          });
        });
      },
      addEventListener(type, listener) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(listener);
      },
      removeEventListener(type, listener) {
        listeners.get(type)?.delete(listener);
      },
      terminate: vi.fn(),
    };

    const client = createEngineWorkerClient({ createWorker: () => mockWorker });
    expect(client.mode).toBe('worker');

    const primary = await client.computeRepositoryArtifacts({
      revisionKey: 'rev-1',
      manifest,
      filesMap,
      campaignPacks: [],
      activeCampaignId: null,
      computePersonIndex: false,
      computeSearchIndex: false,
      prebuiltSnapshot: null,
    });
    expect(primary.enrichedEvents.length).toBeGreaterThan(700);
    expect(primary.personIndex).toBeNull();

    const secondary = await client.computeSecondaryIndexes({
      revisionKey: 'rev-1',
      activeCampaignId: null,
      campaignPacks: [],
      computePersonIndex: true,
      computeSearchIndex: true,
    });
    expect(secondary.personIndex?.dossiers.length).toBeGreaterThan(100);
    expect(secondary.searchIndex?.items.length).toBeGreaterThan(800);
    expect(postMessages).toHaveLength(2);

    // 2. Аварийный фолбэк при ошибке воркера
    listeners.get('error')?.forEach((fn) => {
      if (typeof fn === 'function') fn(new Event('error'));
    });
    expect(client.mode).toBe('fallback');
    const afterFallback = await client.computeSecondaryIndexes({
      revisionKey: 'rev-1',
      activeCampaignId: null,
      campaignPacks: [],
      computePersonIndex: true,
      computeSearchIndex: false,
      fallbackManifest: manifest,
      fallbackFilesMap: filesMap,
    });
    expect(afterFallback.personIndex?.dossiers.length).toBeGreaterThan(100);
    client.terminate();
  });

  it('caches modules in IndexedDB by SHA-256 hash, invalidates changed hashes, and rejects skewed prebuilt snapshots', async () => {
    const idbFactory = createMockIndexedDbFactory();
    vi.stubGlobal('indexedDB', idbFactory);

    const manifestRaw = fs.readFileSync(path.join(DATA_DIR, 'sync.manifest.json'), 'utf8');
    const manifestObj = JSON.parse(manifestRaw) as SyncManifest;
    const realIndex = buildTimelineModuleIndex(PUBLIC_DIR);

    let artsVersionHash = realIndex.fileHashes!['data/arts_culture.json'];
    let buildHash = realIndex.buildDataHash!;

    const fetchedFiles: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const cleanFile = String(input).replace(/^\.\//, '').split('?')[0];
        fetchedFiles.push(cleanFile);

        if (cleanFile === 'data/modules.index.json') {
          return Response.json({
            ...realIndex,
            buildDataHash: buildHash,
            fileHashes: {
              ...realIndex.fileHashes,
              'data/arts_culture.json': artsVersionHash,
            },
          });
        }
        if (cleanFile === 'data/timeline.prebuilt.json') {
          // Имитируем рассинхрон CDN: сервер вернул старый prebuilt buildDataHash
          return Response.json({
            schemaVersion: manifestObj.schemaVersion,
            buildDataHash: 'stale-hash-000',
            coreOverlays: [],
            personIndex: { dossiers: [], rawToKey: [] },
            searchIndex: {
              items: [],
              byCategory: { eras: [], rulers: [], campaigns: [], reading: [], events: [], people: [] },
            },
          });
        }
        const raw = fs.readFileSync(path.join(PUBLIC_DIR, cleanFile), 'utf8');
        return new Response(raw, { headers: { 'content-type': 'application/json' } });
      }),
    );

    // 1-й старт: загружаем 5 базовых веток по сети и пишем их в IndexedDB
    const first = await fetchTimelineRepository({ progressive: true });
    expect(Object.keys(first.files)).toHaveLength(5);
    expect(fetchedFiles).toContain('data/wars.json');

    // Ждём завершения асинхронной записи в IndexedDB
    await new Promise((r) => setTimeout(r, 20));
    clearTimelineRepositoryCache();
    fetchedFiles.length = 0;

    // 2-й старт: те же 5 базовых модулей должны подняться из IndexedDB без сетевых fetch модулей!
    const second = await fetchTimelineRepository({ progressive: true });
    expect(Object.keys(second.files)).toHaveLength(5);
    expect(fetchedFiles).not.toContain('data/wars.json');
    expect(fetchedFiles).not.toContain('data/rulers.json');

    // Защита от гонок: запрещённая по эпохе запись НЕ должна перезаписывать IndexedDB
    await putCachedModulesBatch(
      [
        {
          normPath: 'data/wars.json',
          hash: 'stale-race-hash',
          data: second.files['data/wars.json'],
        },
      ],
      () => false,
    );
    expect(
      (idbFactory._stores.get('modules')?.get('data/wars.json') as { hash?: string })?.hash,
    ).toBe(realIndex.fileHashes!['data/wars.json']);

    // Обновление 1 файла (изменился хэш data/arts_culture.json при новом деплое): запрашивается только он
    clearTimelineRepositoryCache();
    fetchedFiles.length = 0;
    artsVersionHash = 'updated-arts-hash-v2';
    buildHash = 'updated-build-v2';
    const third = await fetchTimelineRepository({
      progressive: true,
      requiredBranchIds: ['ARTS_CULTURE'],
    });
    expect(third.files['data/arts_culture.json']).toBeDefined();
    expect(fetchedFiles).toContain('data/arts_culture.json');
    expect(fetchedFiles).not.toContain('data/wars.json');

    // Рассинхрон prebuiltSnapshot (CDN skew) безопасно отклоняется
    const skewedPrebuilt = await fetchTimelinePrebuiltSnapshot({
      buildDataHash: buildHash,
      prebuiltPath: 'data/timeline.prebuilt.json',
    });
    expect(skewedPrebuilt).toBeNull();
  });
});
