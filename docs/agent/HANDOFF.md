# Состояние проекта и передача контекста (`HANDOFF.md`)

> Компактный оперативный журнал (лимит: **не более 5 последних записей** и **≤ 160 строк**, см. `ADR-006`).
> При появлении 6-й записи выполните `npm run handoff:rotate` — старые записи автоматически перенесутся в [`HANDOFF_ARCHIVE.md`](./HANDOFF_ARCHIVE.md) (читать архив при обычном старте не нужно).

## Текущий снимок состояния

- **Последнее обновление**: 2026-12-02
- **Последняя среда / агент**: Antigravity
- **Статус проверок**: завершён **релиз `v2.5.1` целиком (`ADR-025`..`ADR-027`)**: реализованы Часть 1 (реестры `persons.json`/`places.json`, линкер и валидатор), Часть 2 (50 вех с `primaryExcerpt` ≤ 280 символов и нейтральными `historiographyDebate`) и Часть 3 (`ArchivalSourceAndDebateSection`, штриховая грамматика связей `solid`/`dashed`/`dotted` в досье, читалке, трассировщике и шине таймлайна, тесты `archivalUiAndLinkGrammar.test.ts`); в песочнице без `node`/`npm` прогнаны статические Python-проверки схем, инвариантов UI и импортов, полный `npm run verify` требуется в Node/CI-окружении.
- **Актуальные ограничения**:
  - Не возвращать текстовые плашки на кнопку «Вид» и соседние фильтры `TopControlBar`.
  - Не добавлять инлайн-`style={...}` в обновлённых досье-модалках, `DossierModalHeader`, `CommandPaletteModal`, `EraAnalyticalProfileSection`, `ArchivalSourceAndDebateSection`, `LinkStrokeIndicator` и панелях оси времени (`TimelineEraJumpBar`, `TimelineChronicleView`, `TimelineLiveReader`, `CampaignModeBar`, `CampaignCausalTracerModal`, `CampaignCatalogModal`).
  - Не загружать модули с `loadPolicy: "on_demand"` при старте, фоновой догрузке или в `PRECACHE_URLS` Service Worker; по умолчанию изолировать события с `detailScope: "campaign"` от общих сводок, `concurrentEvents`, `personDossiers`, `timeline.prebuilt.json` и индекса `Ctrl+K` вне активного режима кампании.
  - Событийный горизонт строго `862–2000` (`ADR-019`): `computeTimelineYearBounds` и `sync-branch-catalog.mjs` обязаны игнорировать биографические узлы (`isBiographyNode`).
  - Не импортировать JSON напрямую из `public/data/entities/` в TS-модулях (в Node/build читать через `fs.readFileSync`, в браузере — через `fetchEntityRegistries` + `registerEntityRegistries`).
  - После правки `public/data/**/*.json` запускать `npm run sync:catalog`, а при обновлении зависимостей проверять `npm run sync:lock-integrity -- --check`.
- **Открытые задачи**: Волна B — **релиз `v2.5.2`** (build-time генерация OG-страниц `/e/<id>/`, экспорт постеров, `?embed=1`).

## Последние решённые задачи

### 2026-12-02 · Antigravity · Релиз v2.5.1 · Часть 3: Архивная подача в досье и графическая грамматика связей (ADR-027)
- **Архивные блоки (`ArchivalSourceAndDebateSection.tsx`, `CardDetailModal.tsx`, `TimelineLiveReader.tsx`, `markdownExport.ts`)**: добавлены сворачиваемые секции «Голос источника» (`font-serif italic` — `Cormorant Garamond`) и «Дискуссии в историографии» (`divide-y`, без инлайн-`style={...}`, `border-l-4` и «пилюль») в карточку события, живую читалку и Markdown-экспорт.
- **Штриховая грамматика связей и тесты (`linkGrammar.ts`, `LinkStrokeIndicator.tsx`, `GitTimeline.tsx`, `TimelineStreamRow.tsx`, `CampaignCausalTracerModal.tsx`, `archivalUiAndLinkGrammar.test.ts`)**: реализована дифференциация линий (`solid` для `triggers`/`causes`, `dashed` для `enables`, `dotted` для `references`) в SVG-коннекторах шины графа, списках связей досье/читалки и трассировщике с тихой легендой; покрыто `archivalUiAndLinkGrammar.test.ts`.

### 2026-12-02 · Antigravity · Релиз v2.5.1 · Часть 2: Пилотный корпус первоисточников и историографических дискуссий (ADR-026)
- **Схема, ядро и валидатор (`src/types/timeline.ts`, `timelineRepository.ts`, `commandSearch.ts`, `validate-branches.mjs`)**: добавлены типы `PrimaryExcerpt` и `HistoriographyDebateEntry` на `TimelineNode`, санитизация в `sanitizeTimelineNode`, индексация текстов в поиске `Ctrl+K` и строгая проверка в `validate-branches.mjs` (лимит `280` символов, непустая библиография и аудит `historiographyDebate` на стилевые клише).
- **50 вех и тесты (`public/data/{diplomacy,economics,thought_religion,science_discoveries,writers_works,wars}.json`, `pilotSourcesAndHistoriography.test.ts`)**: 50 ключевых узлов IX–XX вв. по всем 11 макро-эпохам (`ERA_1`–`ERA_11`) дополнены верифицированными цитатами из первоисточников в общественном достоянии и позициями ≥ 2 научных школ в нейтральном академическом тоне; добавлен набор тестов `pilotSourcesAndHistoriography.test.ts`.

### 2026-12-02 · Antigravity · Релиз v2.5.1 · Часть 1: Канонические реестры persons.json / places.json, линкер и валидатор (ADR-025)
- **Реестры и движок (`public/data/entities/{persons,places}.json`, `src/engine/entities/entityRegistry.ts`, `personExtractor.ts`, `regionFilter.ts`)**: созданы канонические справочники персон (101 деятель с Wikidata `QID`, `lifeYears`, `roles`, защитой однофамильцев Милютиных/Соловьёвых/Орловых/Толстых и сохранением `?person=` ключей) и топонимов (81 место с `[lon, lat]`, `QID`, `macroRegion` и `historicalNames` с интервалами переименований); `personExtractor.ts` и `regionFilter.ts` переведены на резолвинг через реестры с обратной совместимостью для строковых `keyFigures`/`region` и поддержкой опциональных `personIds`/`placeIds`.
- **Сборка, Worker, валидатор и тесты (`timelineModules.mjs`, `buildTimelineModuleIndex.ts`, `timelineRepository.ts`, `engineWorker*`, `validate-branches.mjs`, `entityRegistries.test.ts`)**: `data/entities/` исключена из автообнаружения веток и подключена через `entityRegistryPaths` + `fileHashes` (с кэшем `IndexedDB` и передачей в Web Worker); в `validate-branches.mjs` добавлена строгая проверка реестров (форматы, уникальность `id`/`QID`, `[lon, lat]`, отсутствие коллизий псевдонимов и ссылочная целостность `personIds`/`placeIds`); добавлен набор тестов `entityRegistries.test.ts`.

### 2026-12-01 · Antigravity · Релиз v2.5.0 · Часть 2: PWA Manifest, Service Worker, индикатор офлайна и автотесты (ADR-024)
- **PWA, иконки и Service Worker (`public/manifest.webmanifest`, `scripts/buildServiceWorker.ts`, `vite.config.ts`, `index.html`)**: добавлены веб-манифест (`./`, `#050811`), архивные PNG-иконки `192×192` и `512×512` (`any` + `maskable`), CSP `manifest-src 'self'` и build-time генерация `sw.js` (кэширование оболочки без `data/campaigns/*` и `.map`, ожидание в `waiting` до сообщения `SKIP_WAITING` без принудительной перезагрузки).
- **Индикатор статуса и автотесты кэша (`pwaRegistration.ts`, `usePwaStatus.ts`, `PwaStatusBanner.tsx`, `pwaAndCacheInvalidation.test.ts`)**: под `TopControlBar` в `App.tsx` подключена спокойная статусная полоса офлайн-режима и уведомления о новой версии корпуса («Обновить сейчас / Позже»); добавлен набор Vitest-тестов на валидность манифеста/иконок, жизненный цикл SW, холодную/тёплую инвалидацию `IndexedDB` по `fileHashes`, очистку сирот и сохранение изоляции `on_demand`-кампаний.

### 2026-12-01 · Antigravity · Релиз v2.5.0 · Часть 1: Engine Web Worker, build-time предкомпиляция и IndexedDB (ADR-023)
- **Web Worker и RPC (`src/engine/worker/`, `useTimelineEngineWorker.ts`, `App.tsx`)**: обогащение событий, авто-связывание по тегам, `buildPersonDossierIndex` и `buildCommandSearchIndex` вынесены из Main Thread в выделенный ES module worker (`timelineEngine.worker.ts`) с типизированным RPC-протоколом, безопасным фолбэком в dev/test, общим O(N + Y) хелпером `attachConcurrentEventMetadata` и обновлением CSP (`worker-src 'self'`).
- **Build-time снимок и Content-Addressed `IndexedDB` (`idbModuleCache.ts`, `timelineRepository.ts`, `buildTimelineModuleIndex.ts`, `vite.config.ts`)**: при `vite build` генерируется изолированный от `on_demand` снимок ядра `data/timeline.prebuilt.json` (`coreOverlays`, `personIndex`, `searchIndex` с `buildDataHash`); JSON-модули и метаданные кэшируются в `IndexedDB` по SHA-256 `fileHashes`/`buildDataHash` с защитой от гонок эпох и CDN-рассинхрона; покрыто `engineWorkerAndCache.test.ts`.
