import crypto from 'node:crypto';

export interface BuildServiceWorkerOptions {
  buildDataHash: string;
  bundleAssetPaths: string[];
}

const DEFAULT_SHELL_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './favicon.ico',
  './apple-touch-icon.png',
  './icon-192x192.png',
  './icon-512x512.png',
  './icon-maskable-512x512.png',
];

export function filterPrecacheAssetPaths(rawPaths: string[]): string[] {
  const normalized = new Set<string>(DEFAULT_SHELL_URLS);

  for (const raw of rawPaths) {
    const clean = raw.trim().replace(/^(?:\.\/|\/)+/, '');
    if (!clean) continue;
    if (
      clean === 'sw.js' ||
      clean === '404.html' ||
      clean === '404.css' ||
      clean === '404-redirect.js' ||
      clean === 'permalink.css' ||
      clean === 'permalink-redirect.js' ||
      clean === 'robots.txt' ||
      clean === 'sitemap.xml' ||
      clean === 'llms.txt' ||
      clean.endsWith('.map') ||
      clean.startsWith('e/') ||
      clean.startsWith('era/') ||
      clean.startsWith('c/') ||
      clean.startsWith('og/') ||
      clean.startsWith('data/campaigns/') ||
      clean.startsWith('assets/aistudio/')
    ) {
      continue;
    }

    // Включаем скомпилированные чанки оболочки (JS, CSS, шрифты woff2), не раздувая precache данными кампаний
    if (
      clean.startsWith('assets/') &&
      (clean.endsWith('.js') || clean.endsWith('.css') || clean.endsWith('.woff2'))
    ) {
      normalized.add(`./${clean}`);
    }
  }

  return Array.from(normalized).sort();
}

export function computeServiceWorkerVersion(options: BuildServiceWorkerOptions): string {
  const precacheList = filterPrecacheAssetPaths(options.bundleAssetPaths);
  const hash = crypto.createHash('sha256');
  hash.update(`data:${options.buildDataHash || 'dev'}\n`);
  for (const asset of precacheList) {
    hash.update(`${asset}\n`);
  }
  return hash.digest('hex').slice(0, 12);
}

/**
 * Генерирует скрипт Service Worker (`sw.js`) со стратегией безопасного обновления:
 * новая версия НЕ вызывает `skipWaiting()` принудительно поверх открытой вкладки,
 * а остаётся в состоянии `waiting` до явного подтверждения пользователем (`SKIP_WAITING`).
 */
export function buildServiceWorkerScript(options: BuildServiceWorkerOptions): string {
  const version = computeServiceWorkerVersion(options);
  const cacheName = `atlas-sw-${version}`;
  const precacheUrls = filterPrecacheAssetPaths(options.bundleAssetPaths);

  return `/* Historical Atlas Chronograph — Service Worker (${cacheName}) */
'use strict';

const CACHE_PREFIX = 'atlas-sw-';
const CACHE_NAME = ${JSON.stringify(cacheName)};
const PRECACHE_URLS = ${JSON.stringify(precacheUrls, null, 2)};

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        PRECACHE_URLS.map(async (url) => {
          try {
            const response = await fetch(url, { cache: 'reload' });
            if (response && response.ok) {
              await cache.put(url, response);
            }
          } catch {
            // Отдельный промах при установке не блокирует регистрацию воркера
          }
        }),
      );
    }),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return;

  // Пакеты on_demand-кампаний никогда не предзагружаются в SW и управляются через IndexedDB
  if (url.pathname.includes('/data/campaigns/')) {
    return;
  }

  // Навигация SPA: Network-First с возвратом закэшированного index.html в офлайне.
  // Статические OG-страницы (/e/, /era/, /c/) не перезаписывают корневой ./index.html в кэше.
  if (request.mode === 'navigate') {
    const isStaticPermalinkNav = /(?:^|\/)(?:e|era|c)\/[^/]+(?:\/index\.html|\/)?$/.test(
      url.pathname,
    );
    event.respondWith(
      (async () => {
        try {
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.ok && !isStaticPermalinkNav) {
            const cache = await caches.open(CACHE_NAME);
            cache.put('./index.html', networkResponse.clone());
          }
          return networkResponse;
        } catch {
          const cache = await caches.open(CACHE_NAME);
          return (
            (await cache.match('./index.html')) ||
            (await cache.match('./')) ||
            Response.error()
          );
        }
      })(),
    );
    return;
  }

  const isImmutableAsset =
    url.pathname.includes('/assets/') || url.searchParams.has('h');

  if (isImmutableAsset) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(request);
        if (cached) return cached;

        const networkResponse = await fetch(request);
        const contentType = networkResponse.headers.get('content-type') || '';
        const isJsonRequest = url.pathname.endsWith('.json');
        if (
          networkResponse.ok &&
          (!isJsonRequest || !contentType.includes('text/html'))
        ) {
          cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      })(),
    );
    return;
  }

  // Статические файлы оболочки без хэша (манифест, иконки): Network-First с офлайн-фолбэком
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const networkResponse = await fetch(request);
        if (networkResponse && networkResponse.ok) {
          cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      } catch {
        const cached = await cache.match(request);
        return cached || Response.error();
      }
    })(),
  );
});
`;
}
