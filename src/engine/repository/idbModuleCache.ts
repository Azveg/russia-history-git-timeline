import type { TimelineDataFile } from '../../types/timeline';

const IDB_NAME = 'atlas-chronograph-cache-v1';
const IDB_VERSION = 1;
const STORE_MODULES = 'modules';
const STORE_META = 'meta';
const IDB_OPEN_TIMEOUT_MS = 1500;

interface CachedModuleRecord {
  path: string;
  hash: string;
  data: TimelineDataFile;
  savedAt: number;
}

interface CachedMetaRecord<T = unknown> {
  key: string;
  buildHash: string;
  value: T;
  savedAt: number;
}

export interface ModuleHashLookupEntry {
  normPath: string;
  hash: string;
}

export interface ModuleHashStoreEntry extends ModuleHashLookupEntry {
  data: TimelineDataFile;
}

function getIdbFactory(): IDBFactory | null {
  try {
    if (typeof indexedDB !== 'undefined' && indexedDB && typeof indexedDB.open === 'function') {
      return indexedDB;
    }
    return null;
  } catch {
    return null;
  }
}

export function isIndexedDbCacheAvailable(): boolean {
  return getIdbFactory() !== null;
}

function openCacheDb(): Promise<IDBDatabase | null> {
  const factory = getIdbFactory();
  if (!factory) return Promise.resolve(null);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (db: IDBDatabase | null) => {
      if (settled) return;
      settled = true;
      resolve(db);
    };

    const timer =
      typeof globalThis.setTimeout === 'function'
        ? globalThis.setTimeout(() => finish(null), IDB_OPEN_TIMEOUT_MS)
        : null;

    const clearTimer = () => {
      if (timer !== null && typeof globalThis.clearTimeout === 'function') {
        globalThis.clearTimeout(timer);
      }
    };

    try {
      const req = factory.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_MODULES)) {
          db.createObjectStore(STORE_MODULES, { keyPath: 'path' });
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => {
        clearTimer();
        const db = req.result;
        db.onversionchange = () => {
          try {
            db.close();
          } catch {
            // Игнорируем ошибку закрытия устаревшего соединения
          }
        };
        finish(db);
      };
      req.onerror = () => {
        clearTimer();
        finish(null);
      };
      req.onblocked = () => {
        clearTimer();
        finish(null);
      };
    } catch {
      clearTimer();
      finish(null);
    }
  });
}

function safeCloseDb(db: IDBDatabase | null): void {
  if (!db) return;
  try {
    db.close();
  } catch {
    // Безопасное закрытие без выброса исключений
  }
}

/**
 * Пакетно читает JSON-модули из IndexedDB только при точном совпадении SHA-256 хэша.
 */
export async function getCachedModulesBatch(
  entries: ModuleHashLookupEntry[],
): Promise<Record<string, TimelineDataFile>> {
  const validEntries = entries.filter((entry) => Boolean(entry.normPath && entry.hash));
  if (validEntries.length === 0) return {};

  const db = await openCacheDb();
  if (!db) return {};

  return new Promise((resolve) => {
    const hits: Record<string, TimelineDataFile> = {};
    try {
      const tx = db.transaction(STORE_MODULES, 'readonly');
      const store = tx.objectStore(STORE_MODULES);

      validEntries.forEach(({ normPath, hash }) => {
        try {
          const req = store.get(normPath);
          req.onsuccess = () => {
            const record = req.result as CachedModuleRecord | undefined;
            if (record && record.hash === hash && record.data) {
              hits[normPath] = record.data;
            }
          };
        } catch {
          // Игнорируем сбой единичного чтения
        }
      });

      tx.oncomplete = () => {
        safeCloseDb(db);
        resolve(hits);
      };
      tx.onerror = () => {
        safeCloseDb(db);
        resolve({});
      };
      tx.onabort = () => {
        safeCloseDb(db);
        resolve({});
      };
    } catch {
      safeCloseDb(db);
      resolve({});
    }
  });
}

/**
 * Пакетно сохраняет JSON-модули в IndexedDB. Перед записью проверяется `shouldCommit()`,
 * защищающий от перезаписи кэша устаревшим сетевым ответом после смены эпохи/сборки.
 */
export async function putCachedModulesBatch(
  entries: ModuleHashStoreEntry[],
  shouldCommit: () => boolean = () => true,
): Promise<void> {
  const validEntries = entries.filter((entry) => Boolean(entry.normPath && entry.hash && entry.data));
  if (validEntries.length === 0 || !shouldCommit()) return;

  const db = await openCacheDb();
  if (!db) return;

  if (!shouldCommit()) {
    safeCloseDb(db);
    return;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_MODULES, 'readwrite');
      const store = tx.objectStore(STORE_MODULES);
      const now = Date.now();

      validEntries.forEach(({ normPath, hash, data }) => {
        if (!shouldCommit()) return;
        const record: CachedModuleRecord = {
          path: normPath,
          hash,
          data,
          savedAt: now,
        };
        store.put(record);
      });

      tx.oncomplete = () => {
        safeCloseDb(db);
        resolve();
      };
      tx.onerror = () => {
        safeCloseDb(db);
        resolve();
      };
      tx.onabort = () => {
        safeCloseDb(db);
        resolve();
      };
    } catch {
      safeCloseDb(db);
      resolve();
    }
  });
}

/**
 * Читает метаданные сборки (bootstrap или prebuilt-снимок) строго при совпадении `expectedBuildHash`.
 */
export async function getCachedBuildMeta<T>(
  key: string,
  expectedBuildHash: string,
): Promise<T | null> {
  if (!key || !expectedBuildHash) return null;
  const db = await openCacheDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_META, 'readonly');
      const store = tx.objectStore(STORE_META);
      const req = store.get(key);
      let resultValue: T | null = null;

      req.onsuccess = () => {
        const record = req.result as CachedMetaRecord<T> | undefined;
        if (record && record.buildHash === expectedBuildHash) {
          resultValue = record.value;
        }
      };

      tx.oncomplete = () => {
        safeCloseDb(db);
        resolve(resultValue);
      };
      tx.onerror = () => {
        safeCloseDb(db);
        resolve(null);
      };
      tx.onabort = () => {
        safeCloseDb(db);
        resolve(null);
      };
    } catch {
      safeCloseDb(db);
      resolve(null);
    }
  });
}

export async function putCachedBuildMeta<T>(
  key: string,
  buildHash: string,
  value: T,
  shouldCommit: () => boolean = () => true,
): Promise<void> {
  if (!key || !buildHash || !shouldCommit()) return;
  const db = await openCacheDb();
  if (!db) return;

  if (!shouldCommit()) {
    safeCloseDb(db);
    return;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_META, 'readwrite');
      const store = tx.objectStore(STORE_META);
      const record: CachedMetaRecord<T> = {
        key,
        buildHash,
        value,
        savedAt: Date.now(),
      };
      store.put(record);

      tx.oncomplete = () => {
        safeCloseDb(db);
        resolve();
      };
      tx.onerror = () => {
        safeCloseDb(db);
        resolve();
      };
      tx.onabort = () => {
        safeCloseDb(db);
        resolve();
      };
    } catch {
      safeCloseDb(db);
      resolve();
    }
  });
}

/**
 * Фоновая очистка устаревших записей модулей и метаданных после обновления версии сборки на GitHub Pages.
 */
export async function pruneObsoleteIdbCache(
  validFileHashes: Record<string, string>,
  activeBuildHash: string,
): Promise<void> {
  const hashKeysCount = Object.keys(validFileHashes).length;
  if (hashKeysCount === 0 && !activeBuildHash) return;

  const db = await openCacheDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_MODULES, STORE_META], 'readwrite');

      if (hashKeysCount > 0) {
        const modulesStore = tx.objectStore(STORE_MODULES);
        const modCursorReq = modulesStore.openCursor();
        modCursorReq.onsuccess = () => {
          const cursor = modCursorReq.result;
          if (!cursor) return;
          const record = cursor.value as CachedModuleRecord | undefined;
          if (!record || validFileHashes[record.path] !== record.hash) {
            cursor.delete();
          }
          cursor.continue();
        };
      }

      if (activeBuildHash) {
        const metaStore = tx.objectStore(STORE_META);
        const metaCursorReq = metaStore.openCursor();
        metaCursorReq.onsuccess = () => {
          const cursor = metaCursorReq.result;
          if (!cursor) return;
          const record = cursor.value as CachedMetaRecord | undefined;
          if (!record || record.buildHash !== activeBuildHash) {
            cursor.delete();
          }
          cursor.continue();
        };
      }

      tx.oncomplete = () => {
        safeCloseDb(db);
        resolve();
      };
      tx.onerror = () => {
        safeCloseDb(db);
        resolve();
      };
      tx.onabort = () => {
        safeCloseDb(db);
        resolve();
      };
    } catch {
      safeCloseDb(db);
      resolve();
    }
  });
}
