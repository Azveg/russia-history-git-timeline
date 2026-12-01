import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildServiceWorkerScript,
  computeServiceWorkerVersion,
  filterPrecacheAssetPaths,
} from '../../../scripts/buildServiceWorker';
import { buildTimelineModuleIndex } from '../../../scripts/buildTimelineModuleIndex';
import {
  buildCommandSearchIndex,
  buildPersonDossierIndex,
  clearTimelineRepositoryCache,
  extractBranchesFromStore,
  extractRulersFromStore,
  fetchTimelineRepository,
  filterEventsForAnalyticsScope,
  getEnrichedEvents,
  hydrateRemainingTimelineModules,
  loadCampaignPackModules,
  resolveMacroEras,
} from '../timelineEngine';
import { putCachedModulesBatch } from '../repository/idbModuleCache';
import {
  registerAtlasServiceWorker,
  type ServiceWorkerContainerLike,
  type ServiceWorkerRegistrationLike,
  type ServiceWorkerWorkerLike,
} from '../../utils/pwaRegistration';
import type { SyncManifest, TimelineDataFile } from '../../types/timeline';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');

/** Минимальная in-memory реализация IDBFactory для проверки холодной/тёплой инвалидации */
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

describe('PWA Manifest, Service Worker & non-forced update lifecycle (v2.5.0 Part 2)', () => {
  afterEach(() => {
    clearTimelineRepositoryCache();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('ships valid manifest.webmanifest, archive icons, and CSP manifest-src directive', () => {
    const manifestPath = path.join(PUBLIC_DIR, 'manifest.webmanifest');
    expect(fs.existsSync(manifestPath)).toBe(true);

    const webManifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      name: string;
      short_name: string;
      start_url: string;
      scope: string;
      display: string;
      background_color: string;
      theme_color: string;
      icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
    };

    expect(webManifest.name).toContain('862–2000');
    expect(webManifest.start_url).toBe('./');
    expect(webManifest.scope).toBe('./');
    expect(webManifest.display).toBe('standalone');
    expect(webManifest.background_color).toBe('#050811');
    expect(webManifest.theme_color).toBe('#050811');
    expect(webManifest.icons.length).toBeGreaterThanOrEqual(4);

    for (const icon of webManifest.icons) {
      const iconPath = path.join(PUBLIC_DIR, icon.src.replace(/^\.\//, ''));
      expect(fs.existsSync(iconPath)).toBe(true);
      if (icon.type === 'image/png') {
        const buf = fs.readFileSync(iconPath);
        expect(buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(true);
        const width = buf.readUInt32BE(16);
        const height = buf.readUInt32BE(20);
        const [expectedW, expectedH] = icon.sizes.split('x').map(Number);
        expect(width).toBe(expectedW);
        expect(height).toBe(expectedH);
      }
    }

    const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
    expect(indexHtml).toContain('rel="manifest" href="./manifest.webmanifest"');
    expect(indexHtml).toContain("manifest-src 'self'");
    expect(indexHtml).toContain('name="theme-color" content="#050811"');
  });

  it('generates Service Worker excluding on_demand campaigns/maps and requiring explicit SKIP_WAITING', () => {
    const filtered = filterPrecacheAssetPaths([
      'assets/index-abc123.js',
      'assets/index-abc123.js.map',
      'assets/main-def456.css',
      'assets/font-golos.woff2',
      'data/campaigns/ww1/ww1_eastern_front.json',
      'assets/aistudio/debug.js',
      'sw.js',
      '404.html',
    ]);

    expect(filtered).toContain('./index.html');
    expect(filtered).toContain('./manifest.webmanifest');
    expect(filtered).toContain('./assets/index-abc123.js');
    expect(filtered).toContain('./assets/main-def456.css');
    expect(filtered).toContain('./assets/font-golos.woff2');
    expect(filtered.some((u) => u.endsWith('.map'))).toBe(false);
    expect(filtered.some((u) => u.includes('campaigns/'))).toBe(false);
    expect(filtered.some((u) => u.includes('aistudio'))).toBe(false);

    const v1 = computeServiceWorkerVersion({
      buildDataHash: 'hash-data-1',
      bundleAssetPaths: ['assets/index-1.js'],
    });
    const v2DataChanged = computeServiceWorkerVersion({
      buildDataHash: 'hash-data-2',
      bundleAssetPaths: ['assets/index-1.js'],
    });
    const v3CodeChanged = computeServiceWorkerVersion({
      buildDataHash: 'hash-data-1',
      bundleAssetPaths: ['assets/index-2.js'],
    });
    expect(v1).not.toBe(v2DataChanged);
    expect(v1).not.toBe(v3CodeChanged);

    const swSource = buildServiceWorkerScript({
      buildDataHash: 'hash-data-1',
      bundleAssetPaths: ['assets/index-1.js'],
    });
    // Убеждаемся, что skipWaiting() вызывается ТОЛЬКО по сообщению SKIP_WAITING, а не безусловно в install
    const installBlock = swSource.split("self.addEventListener('message'")[0] ?? '';
    expect(installBlock).not.toContain('skipWaiting');
    expect(swSource).toContain("event.data.type === 'SKIP_WAITING'");
    expect(swSource).toContain("url.pathname.includes('/data/campaigns/')");
  });

  it('notifies about staged SW updates without forced reload and reloads only after applyUpdate()', async () => {
    const handlers: {
      updateFound: (() => void) | null;
      stateChange: (() => void) | null;
      controllerChange: (() => void) | null;
    } = {
      updateFound: null,
      stateChange: null,
      controllerChange: null,
    };

    const postMessageSpy = vi.fn();
    const reloadSpy = vi.fn();
    const onUpdateAvailableSpy = vi.fn();

    const installingWorker: ServiceWorkerWorkerLike = {
      state: 'installing',
      postMessage: postMessageSpy,
      addEventListener(_type, listener) {
        handlers.stateChange = listener;
      },
      removeEventListener() {
        handlers.stateChange = null;
      },
    };

    const registration: ServiceWorkerRegistrationLike = {
      waiting: null,
      installing: null,
      update: vi.fn(async () => undefined),
      addEventListener(_type, listener) {
        handlers.updateFound = listener;
      },
      removeEventListener() {
        handlers.updateFound = null;
      },
    };

    const swContainer: ServiceWorkerContainerLike = {
      controller: { scriptURL: './sw.js' },
      register: vi.fn(async () => registration),
      addEventListener(_type, listener) {
        handlers.controllerChange = listener;
      },
      removeEventListener() {
        handlers.controllerChange = null;
      },
    };

    const pwa = registerAtlasServiceWorker(
      { onUpdateAvailable: onUpdateAvailableSpy },
      { swContainer, reloadPage: reloadSpy, forceEnable: true },
    );

    await Promise.resolve();
    expect(swContainer.register).toHaveBeenCalledWith('./sw.js', { scope: './' });

    // Новая версия скачалась и перешла в installed (waiting)
    registration.installing = installingWorker;
    handlers.updateFound?.();
    installingWorker.state = 'installed';
    registration.waiting = installingWorker;
    handlers.stateChange?.();

    expect(onUpdateAvailableSpy).toHaveBeenCalledTimes(1);
    expect(postMessageSpy).not.toHaveBeenCalled();
    expect(reloadSpy).not.toHaveBeenCalled();

    // Даже если сторонний controllerchange пришёл без согласия пользователя — страница НЕ перезагружается
    handlers.controllerChange?.();
    expect(reloadSpy).not.toHaveBeenCalled();

    // Пользователь явно нажал «Обновить сейчас»
    expect(pwa.applyUpdate()).toBe(true);
    expect(postMessageSpy).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    handlers.controllerChange?.();
    expect(reloadSpy).toHaveBeenCalledTimes(1);

    pwa.dispose();
  });
});

describe('Cold/warm cache invalidation by fileHashes & on_demand campaign isolation (v2.5.0 Part 2)', () => {
  afterEach(() => {
    clearTimelineRepositoryCache();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('performs cold hydration, 0-network warm reload, selective fileHash invalidation, and orphan pruning', async () => {
    const idbFactory = createMockIndexedDbFactory();
    vi.stubGlobal('indexedDB', idbFactory);

    const realIndex = buildTimelineModuleIndex(PUBLIC_DIR);
    let currentHashes: Record<string, string> = { ...(realIndex.fileHashes ?? {}) };
    let currentBuildHash = realIndex.buildDataHash ?? 'build-v1';

    // Подкладываем устаревший сиротский модуль в IndexedDB, который должен быть удалён pruneObsoleteIdbCache
    await putCachedModulesBatch([
      {
        normPath: 'data/obsolete_removed_branch.json',
        hash: 'deadbeef0000',
        data: {
          fileId: 'obsolete',
          path: 'data/obsolete_removed_branch.json',
          nodes: [],
        } as unknown as TimelineDataFile,
      },
    ]);
    expect(idbFactory._stores.get('modules')?.has('data/obsolete_removed_branch.json')).toBe(true);

    const networkModuleFetches: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const cleanFile = String(input).replace(/^\.\//, '').split('?')[0];
        if (cleanFile !== 'data/sync.manifest.json' && cleanFile !== 'data/modules.index.json') {
          networkModuleFetches.push(cleanFile);
        }
        if (cleanFile === 'data/modules.index.json') {
          return Response.json({
            ...realIndex,
            buildDataHash: currentBuildHash,
            fileHashes: currentHashes,
          });
        }
        const raw = fs.readFileSync(path.join(PUBLIC_DIR, cleanFile), 'utf8');
        return new Response(raw, { headers: { 'content-type': 'application/json' } });
      }),
    );

    // 1. Холодный полный старт: все базовые модули скачиваются по сети, кампании on_demand — 0 запросов
    const coldFull = await fetchTimelineRepository({ progressive: false });
    expect(coldFull.isFullyHydrated).toBe(true);
    expect(networkModuleFetches.length).toBeGreaterThan(20);
    expect(networkModuleFetches.some((p) => p.startsWith('data/campaigns/'))).toBe(false);

    await new Promise((r) => setTimeout(r, 25));
    // Проверяем, что сиротская запись очищена фоновым pruneObsoleteIdbCache
    expect(idbFactory._stores.get('modules')?.has('data/obsolete_removed_branch.json')).toBe(false);

    // 2. Тёплый полный старт с теми же fileHashes: 0 сетевых запросов к JSON-модулям веток!
    clearTimelineRepositoryCache();
    networkModuleFetches.length = 0;
    const warmFull = await fetchTimelineRepository({ progressive: false });
    expect(warmFull.isFullyHydrated).toBe(true);
    expect(Object.keys(warmFull.files).length).toBe(Object.keys(coldFull.files).length);
    expect(networkModuleFetches).toEqual([]);

    // 3. Частичная инвалидация при обновлении корпуса (поменялся только хэш data/diplomacy.json)
    await new Promise((r) => setTimeout(r, 15));
    clearTimelineRepositoryCache();
    networkModuleFetches.length = 0;
    currentBuildHash = 'build-v2';
    currentHashes = {
      ...currentHashes,
      'data/diplomacy.json': 'new-diplomacy-hash-999',
    };

    const partialWarm = await fetchTimelineRepository({ progressive: false });
    expect(partialWarm.isFullyHydrated).toBe(true);
    expect(networkModuleFetches).toEqual(['data/diplomacy.json']);
  });

  it('preserves strict on_demand campaign isolation across IndexedDB warm cache and core analytics', async () => {
    const idbFactory = createMockIndexedDbFactory();
    vi.stubGlobal('indexedDB', idbFactory);

    const realIndex = buildTimelineModuleIndex(PUBLIC_DIR);
    const networkModuleFetches: string[] = [];

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const cleanFile = String(input).replace(/^\.\//, '').split('?')[0];
        if (cleanFile !== 'data/sync.manifest.json' && cleanFile !== 'data/modules.index.json') {
          networkModuleFetches.push(cleanFile);
        }
        if (cleanFile === 'data/modules.index.json') {
          return Response.json(realIndex);
        }
        const raw = fs.readFileSync(path.join(PUBLIC_DIR, cleanFile), 'utf8');
        return new Response(raw, { headers: { 'content-type': 'application/json' } });
      }),
    );

    // Базовый слепок метрик до загрузки кампании ww1
    await fetchTimelineRepository({ progressive: true });
    const coreBefore = (await hydrateRemainingTimelineModules({ priority: true }))!;
    const rulersBefore = extractRulersFromStore(coreBefore.manifest, coreBefore.files);
    const eventsBefore = getEnrichedEvents(coreBefore.manifest, coreBefore.files, rulersBefore);
    const ww1AnchorBefore = eventsBefore.find((e) => e.id === '1914-ww1');
    const personBefore = buildPersonDossierIndex(eventsBefore, rulersBefore);

    expect(coreBefore.loadedCampaignIds).toEqual([]);
    expect(networkModuleFetches.some((p) => p.startsWith('data/campaigns/'))).toBe(false);

    // Явно загружаем кампанию ww1: её файлы попадают в IndexedDB
    networkModuleFetches.length = 0;
    const withWw1 = (await loadCampaignPackModules('ww1'))!;
    expect(withWw1.loadedCampaignIds).toContain('ww1');
    expect(networkModuleFetches.length).toBeGreaterThan(0);
    expect(networkModuleFetches.every((p) => p.startsWith('data/campaigns/ww1/'))).toBe(true);

    await new Promise((r) => setTimeout(r, 25));

    // Перезапуск приложения с тёплым IndexedDB (где уже лежат файлы ww1!):
    // кампания НЕ должна монтироваться при старте/гидратации, а метрики ядра остаются инвариантными
    clearTimelineRepositoryCache();
    networkModuleFetches.length = 0;

    const warmBoot = await fetchTimelineRepository({ progressive: false });
    expect(warmBoot.loadedCampaignIds).toEqual([]);
    expect(Object.keys(warmBoot.files).some((p) => p.startsWith('data/campaigns/'))).toBe(false);
    expect(networkModuleFetches).toEqual([]);

    const branchesWarm = extractBranchesFromStore(warmBoot.manifest, warmBoot.files);
    const rulersWarm = extractRulersFromStore(warmBoot.manifest, warmBoot.files);
    const eventsWarm = getEnrichedEvents(warmBoot.manifest, warmBoot.files, rulersWarm);
    const coreEventsWarm = filterEventsForAnalyticsScope(eventsWarm, {
      includeCampaignDetails: false,
    });
    const ww1AnchorWarm = coreEventsWarm.find((e) => e.id === '1914-ww1');
    const personWarm = buildPersonDossierIndex(coreEventsWarm, rulersWarm);
    const searchWarm = buildCommandSearchIndex({
      eras: resolveMacroEras(warmBoot.manifest.macroEras),
      rulers: rulersWarm,
      events: coreEventsWarm,
      personDossiers: personWarm.dossiers,
      campaignPacks: warmBoot.campaignPacks,
      branches: branchesWarm,
    });

    expect(ww1AnchorWarm?.concurrentCount).toBe(ww1AnchorBefore?.concurrentCount);
    expect(personWarm.dossiers.size).toBe(personBefore.dossiers.size);
    expect(searchWarm.byCategory.events.some((it) => it.targetId.startsWith('ww1-'))).toBe(false);

    // Повторное открытие кампании ww1 поднимает её мгновенно из тёплого IndexedDB (0 сетевых запросов!)
    networkModuleFetches.length = 0;
    const warmWw1 = (await loadCampaignPackModules('ww1'))!;
    expect(warmWw1.loadedCampaignIds).toContain('ww1');
    expect(networkModuleFetches).toEqual([]);
  });
});
