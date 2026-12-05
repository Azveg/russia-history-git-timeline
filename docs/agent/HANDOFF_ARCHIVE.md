# Архив журнала состояния (`HANDOFF_ARCHIVE.md`)

> Автоматический архив завершённых задач (см. `ADR-006`).
> Агентам **не нужно** читать этот файл при обычном старте сессии — актуальный контекст и 5 последних задач всегда находятся в [`docs/agent/HANDOFF.md`](./HANDOFF.md).
> Записи переносятся сюда автоматически командой `npm run handoff:rotate`.

## Архив выполненных задач

*(Вытесненные старые записи из `HANDOFF.md` будут автоматически добавляться в начало этого раздела при появлении более 5 задач.)*

### 2026-12-02 · Antigravity · Релиз v2.5.2 · Часть 2: Дедупликация панелей, двухсекционная шторка Анализ и ActiveFilterStrip (ADR-029)
- **Шторка `Анализ`, `ActiveFilterStrip` и `DashboardHeader` (`FilterPanel.tsx`, `ActiveFilterStrip.tsx`, `DashboardHeader.tsx`, `App.tsx`, `verify-agent-invariants.mjs`)**: убран второй конкурирующий поиск на главном экране (в свёрнутом состоянии `FilterPanel` занимает `0px` или выводит тонкую полосу активных чипов `ActiveFilterStrip` без инлайн-`style`); раскрытая шторка чётко разделена на «Фильтры связей и сюжетов» и «Спецрежимы» без дублей «Карты полос», «Досье окна» и ленты веков; сворачиваемая витрина старта (`atlas-welcome-dismissed-v1`) перенесена в `DashboardHeader`.
- **Уборка дублей холстов, адаптация «Вид» и тесты (`OverlapMapSection.tsx`, `GitTimeline.tsx`, `TopControlBar.tsx`, `waveAImplementation.test.ts`, `workspaceModesAndReader.test.ts`)**: в `OverlapMapSection` (`embeddedInWorkspace`) скрыты дубли кнопок `Назад / Отдалить ×2 / Приблизить ×2 / Ранее / Позже / Досье окна`, из шапки `GitTimeline` убран повтор чипа региона, поповер `Вид` в `TopControlBar` адаптирован под `displayMode` (`ADR-004` сохранён); обновлены и расширены тесты Vitest.

### 2026-12-02 · Antigravity · Релиз v2.5.2 · Часть 1: Каркас 3 режимов (?view=graph|bands|chronicle), WorkspaceHeaderBar и сквозная TimelineLiveReader (ADR-028)
- **3 первичных холста и единая шапка (`timelineChronicleModel.ts`, `useTimelineUrlSync.ts`, `WorkspaceHeaderBar.tsx`, `GitTimeline.tsx`, `App.tsx`, `verify-agent-invariants.mjs`)**: «Карта полос» выделена в равноправный режим `?view=bands` с отвязкой `showOverlapMatrix` от `isFiltersCollapsed`, полным размонтированием неактивных полотен и пропуском `precomputeTimelineLayout` вне `graph`; добавлены `WorkspaceHeaderBar` (`role="tablist"`, нулевой инлайн-`style`) и глобальные клавиши `1 / 2 / 3` (вне полей ввода и модалок).
- **Сквозная читалка, мосты и тесты (`OverlapMapSection.tsx`, `TimelineLiveReader.tsx`, `TimelineStreamRow.tsx`, `TimelineChronicleView.tsx`, `workspaceModesAndReader.test.ts`)**: одиночный клик по полосе и пунктам зафиксированного среза в `OverlapMapSection` выбирает событие в правой `TimelineLiveReader` с подсветкой полосы/связей (двойной клик и `Паспорт →` открывают `CardDetailModal`); добавлены переходы «Показать в Графе ↓» и «Срез на полосах →» (в читалке, сканлайне и шапках эпох); покрыто `workspaceModesAndReader.test.ts`.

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

### 2026-12-01 · AI Studio · Синхронизация package-lock.json для CI и восстановление сборки после Волны A
- **CI-зависимости и lockfile**: пересобран `package-lock.json` в полное соответствие с `package.json` (`v2.3.0`, включая `@fontsource/golos-text`, `react@^19.3.1`, `@vitejs/plugin-react@^6.3.0`) и закреплены `resolved` + `sha512` `integrity` для всех 72 пакетов через `npm run sync:lock-integrity`; `bash scripts/install-ci-dependencies.sh` проходит чисто (0 уязвимостей).
- **Сборка и каталог**: восстановлены реэкспорт `./reading/readingCollections.ts` в `timelineEngine.ts`, категория `reading` в `commandSearch.ts` (с морфологической индексацией Волны A) и тип `'reading'` в `DeepLinkKind` (`citation.ts`), а также синхронизирован `BRANCH_CATALOG.md` (`npm run sync:catalog`).

### 2026-12-01 · Antigravity · Реализация Волны A дорожной карты (ADR-019..ADR-022)
- **Рамка `862–2000` и старт «Стержень истории» (`ADR-019`, `ADR-020`)**: `computeTimelineYearBounds` (`periodAnalytics.ts`) и `sync-branch-catalog.mjs` отделяют биографические узлы от оси событий, зафиксирован горизонт `862–2000` в манифесте, `BRANCH_CATALOG.md`, SEO-шаблонах, цитировании ГОСТ и текстах интерфейса; пресет по умолчанию «Стержень истории» (`subLaneLayout.ts`, `TopControlBar.tsx`, `timelineRepository.ts`) открывает 5 линий (`MAIN_RULERS`, `WAR_ALL`, `REFORMS_ECO`, `DIPLOMACY_TREATIES`, `WORLD_ALL`), в `FilterPanel.tsx` добавлена сворачиваемая панель первых сценариев, а в `OverlapMapSection.tsx` — SVG-спарклайн плотности и метки границ эпох.
- **Умный поиск v2, полные ссылки и мобильный свайп (`ADR-021`, `ADR-022`)**: создан `src/engine/search/russianMorphologyAndAliases.ts` и обновлён `commandSearch.ts` (стемминг русского языка, римские↔арабские цифры, исторические топонимы и фаззи Дамерау–Левенштейна по телу узлов); в `useTimelineUrlSync.ts`, `useModalNavigation.ts`, `useCampaignSession.ts`, `GitTimeline.tsx` и `App.tsx` синхронизированы `?compare=`, `?chain=`, `?tag=`, `?pair=`, `?view=chronicle`; в `DossierModalHeader.tsx` и 6 досье-модалок добавлена кнопка копирования прямой ссылки (`shareUrl`), в `TimelineLiveReader.tsx` — свайп-навигация на мобильном листе, в `BRANCH_SPEC.md` зафиксирована схема Волн B–D; покрыто `waveAImplementation.test.ts`.

### 2026-12-01 · Antigravity · Устранение замечаний независимой дизайн- и UX-приёмки (P0/P1/P2)
- **P0 (Touch-эргономика, мобильный вьюпорт, скролл/клавиатура, IA фильтров)**: добавлен `viewport-fit=cover` (`index.html`), переведены все модалки и поповеры на `dvh` + `overscroll-contain [scrollbar-gutter:stable]`, добавлен `env(safe-area-inset-bottom)` в мобильной читалке и поднят `toastMessage` (`role="status"`, иконка `Info`); расширены touch-хитбоксы в `OverlapMapSection` (`before:-inset-x-3`), `DossierModalHeader`, `TopControlBar`, `BranchSelectorPopover` и `TimelineLiveReader`; в `CommandPaletteModal` реализованы `scrollIntoView({ block: 'nearest' })` и WAI-ARIA `combobox`/`listbox`/`option`; убран потолок `max-h-[52vh]` в `TimelineLiveReader`; удалены оба дублирующих `<select>` макрорегиона из `FilterPanel.tsx` и разведены роли локального/глобального поиска.
- **P1/P2 (Токены Tailwind v4, адаптивность, a11y, микро-UX)**: в `index.css` добавлены `@theme`-токены поверхностей (`--color-archive-*`), `--text-2xs`, `scrollbar-gutter: stable`, `.scroll-fade-x` и расширенный `prefers-reduced-motion` (`scrollBehavior.ts`); правый сайдбар `GitTimeline` переведён на `xl:` (`1280px+`) с `@container/timeline` и скрытием дублирующего `hoveredCardTooltip` на `xl+`; колонка веток в `OverlapMapSection` закреплена `sticky left-0`, таблица `ComparePeriodsModal` адаптирована под `< sm`, SVG-гистограмма `EraAnalyticalProfileSection` получила клавиатурную навигацию, в `TopControlBar` исправлен `role="dialog"` для «Вид» и платформенная подсказка `⌘K`/`Ctrl+K`, в `TimelineLiveReader` исправлен лейбл «В фокусе» + `aria-pressed`, удалён несуществующий `animate-fade-in` в `CampaignCatalogModal`, ограничен ритм `max-w-[72ch]` и выровнен стартовый скелетон; покрыто `designUatFixes.test.ts`.

### 2026-11-30 · Antigravity · Закрытие блокеров и замечаний технической приёмки ПСИ / UAT для GitHub Pages
- **P0 (Supply Chain, отказоустойчивость кампаний, CI/CD)**: закреплены `resolved` и `sha512` `integrity` у всех 72 пакетов в `package-lock.json` (`v2.3.0`), `install-ci-dependencies.sh` переведён в read-only режим (`--check` + `npm ci` + `npm audit --audit-level=high`), из `sync-branch-catalog.yml` удалён прямой `git push [skip ci]` в `main`, в `deploy.yml` разделены права `meta`/`build`/`deploy`, исправлен `VITE_SITE_URL` для корневых `.github.io`-репозиториев и добавлен аудит `dist` на отсутствие `.map`; в `timelineRepository.ts`, `useTimelineData.ts`, `citation.ts` и `App.tsx` исправлены сохранение/повтор `on_demand`-ошибок (`cache: "reload"`, с сохранением канонического порядка `orderedCandidatePaths` в `failedModulePaths`), защита модалок при догрузке, явные `.ts`-расширения для совместимости с Vite `configLoader: 'native'` и канонические ссылки `?campaign=<id>&card=<id>`.
- **P1/P2 (изоляция кампаний, декомпозиция, тач/a11y, CWV, SEO)**: изолированы `concurrentCount`/`concurrentEvents` (`timelineEngine.ts`), `personDossiers` и поиск `Ctrl+K` от выгруженных в память кампаний; из `App.tsx` выделены `useZoomWindow`, `useCampaignSession`, `useModalNavigation` и устранены `eslint-disable` в `EraSummaryModal`/`WindowSummaryModal`; `OverlapMapSection.tsx` переведён на Pointer Events с очисткой слушателей и `role="slider"`; распараллелен старт `sync.manifest.json` + `modules.index.json` с `__BUILD_DATA_HASH__`, подключён `@fontsource/golos-text`, синхронизированы `862–2019` (`sync.manifest.json`, `metadata.json`, `seoMeta.ts`, расширенный `sitemap.xml`), в `TimelineLiveReader` подключён `useDossierTabs` и сфера графа, «Паспорт →» переведён на прямую кнопку, удалён мёртвый код в `AcademicCitationBar.tsx`, скрыт сырой стек в `ErrorBoundary.tsx` и поднят контраст до `text-slate-400`; покрыто `uatAcceptanceFixes.test.ts` (`ADR-018`).

### 2026-11-23 · AI Studio · Минимальное окно до 1 недели (7 дней) и синхронная подгодовая фильтрация
- Снят порог в 2 года: в `adaptiveOverlapScale.ts` добавлены JDN-утилиты (`MIN_WINDOW_DAYS = 7`, зум ×2, сдвиг по дням, пресеты `1 год / Месяц / Неделя` с умным центрированием, ISO-форматирование и `doesEventMatchSubYearWindow`), в `buildUnifiedTimelineStream` реализована синхронная фильтрация карты и ленты с дневными `TIME_TICK` и подсчётом `omittedYearOnlyCount`, а в `useTimelineUrlSync.ts` — поддержка `?from=YYYY-MM-DD&to=YYYY-MM-DD`.
- В `OverlapMapSection.tsx` и `TopControlBar.tsx` добавлены пресеты `1 год | Месяц | Неделя`, выделение интервала мышью на шкале (`Drag-to-Zoom` / `Shift+drag`), точный ввод дат `С / По`, быстрый переход к неделе в поповере среза и спокойный переключатель скрытых годовых записей без точного дня; покрыто `subYearWindow.test.ts` (`ADR-017`).

### 2026-11-22 · AI Studio · Адаптивная шкала плотности «Карты полос» (дни/месяцы/десятилетия, сжатие пауз, подстроки)
- Создан движок `src/engine/layout/adaptiveOverlapScale.ts` (реэкспорт в `timelineEngine.ts`, экспорт JDN-хелперов в `jdnCalendar.ts`): биективная кусочно-линейная суточная шкала (`jdnToPct` ↔ `pctToScanSample`), адаптивные метки (дни/месяцы/годы/десятилетия), сжатие пустых пауз (`≤ 6` врезок, `≤ 22%` ширины) и раскладка перекрытий `packIntervalsIntoSubRows`.
- Обновлена `OverlapMapSection.tsx`: переключатель **«Адаптивная | Линейная»** (адаптивная по умолчанию), тонкие пунктирные врезки пустых пауз с длительностью и кликом для фокуса, компактные подстроки для параллельных событий и правлений, точный суточный сканлайн-срез с пометкой `ст. ст.` (1582–1918), однолетний фокус по столбцам гистограммы; покрыто `adaptiveOverlapScale.test.ts` (`ADR-016`).

### 2026-11-22 · AI Studio · Исправление дублирующихся ключей гистограммы плотности на узких диапазонах (1914–1918)
- В `computeDensityBins` (`periodAnalytics.ts`) и `computeEraAnalyticalProfile` (`eraInsights.ts`) число столбцов ограничено количеством полных лет диапазона (`totalYears = safeTo - safeFrom + 1`) с точным непересекающимся разбиением, что исключило генерацию повторяющихся интервалов (`1914–1914`..`1918–1918`) в Режиме кампаний и на узких окнах.
- В `OverlapMapSection.tsx` ключи столбцов усилены до `global-bin-${startYear}-${endYear}` / `bin-${startYear}-${endYear}` и добавлено аккуратное форматирование однолетних подписей (`1914 г.`); покрыто тестом в `psiRemediation.test.ts`.

### 2026-11-22 · AI Studio · Устранение дефектов по итогам ПСИ Академии наук (Волны 1–3)
- Движок, валидатор и академический аппарат: исправлен юлианский перенос дат месячной точности и граница октября 1917 г. в `jdnCalendar.ts`; в `validate-branches.mjs` разрешён `calendarStyle: "both"` для событий через 14.02.1918, защищена фамилия «Б. В. Громов» и добавлены проверки на дореволюционный `gregorian` и `sync_context > 15 лет`; цитирование переведено на ГОСТ Р 7.0.100–2018 (`2.3.0`) с копированием/скачиванием BibTeX в `SourcesApparatusSection` и `.md`-выгрузке; в меню «Вид» добавлена календарная методика.
- Исторический корпус (`public/data/`): исправлены «Б. В. Громовым», исход Восточной Пруссии, точная синхронизация Сарыкамыша, анахронизм `1490-non-possessors-third-rome`, нейтральность/дискуссии и 42 дубля ссылок; перенесены 4 невоенных кризиса из `wars.json` в `economics.json`; добавлены вехи 1547, Февраля/Октября 1917, СССР 1922, Советско-японской войны 1945, II–III разделов Польши, ВМВ `1939-world-ww2-global` и `ruler-zemstvo-council-1612` (78 правителей); дедуплицирован `world.json`, выверены `calendarStyle: "both"` и очищены 23 несинхронных `sync_context`; покрыто `psiRemediation.test.ts` (`ADR-015`).

### 2026-11-22 · AI Studio · Глубокий аудит сайта и Волна 1 улучшений (аналитика эпох, Ctrl+K, корпус данных)
- Реализованы быстрый поиск по 5 категориям `Ctrl+K / ⌘K` (`commandSearch.ts` + lazy `CommandPaletteModal.tsx` + кнопка в `TopControlBar`) и аналитический блок эпох `EraAnalyticalProfileSection.tsx` (`eraInsights.ts` с `WeakMap`-кэшем: SVG-гистограмма интенсивности, топ-6 причинных развилок и пошаговый маршрут «Пройти период» в `EraSummaryModal` и `WindowSummaryModal`).
- Оптимизированы рендер и точность данных: lazy-загрузка `OverlapMapSection`, пропуск расчёта Хроники в режиме графа (`GitTimeline.tsx`), пагинация глав Хроники по 24 записи (`TimelineChronicleView.tsx`), унификация границ эпох через `ev.eraId` (0 расхождений), перевод `RULER_END` на нативный `<button>`, синхронизация `862–2019`; в `public/data/` связаны все 50 узлов-сирот (`+59` `linksTo`), заполнены все 33 `keyFigures` и добавлены 24 `outcomesByScope`, покрыто тестами `wave1AuditImprovements.test.ts` (`ADR-014`).

### 2026-11-22 · AI Studio · Очистка шапки таймлайна, адаптивное сжатие графа веток и непрерывные линии
- Убраны оба верхних блока над лентой в `GitTimeline.tsx` («Деятели эпохи» со списком фамилий и «Сквозные процессы, начавшиеся до …») вместе с неиспользуемыми вычислениями и импортами.
- В `subLaneLayout.ts` добавлено адаптивное сжатие под-линий (`≤ 2` на широком графе, `1` при `10+` полосах) с жёстким бюджетом ширины `DEFAULT_MAX_TIMELINE_SVG_WIDTH = 360` и хелпер `collapseAllParentBranches`, автоматически сворачивающий группы на пресете «Все ветки» в `App.tsx`; все `y2={420}` в `TimelineStreamRow.tsx` и `GitTimeline.tsx` заменены на `y2="100%"` с дедупликацией фоновых рельс на одном слоте; покрыто тестами `adaptiveSubLaneLayout.test.ts` (`ADR-013`).

### 2026-11-22 · AI Studio · Замена «Конспекта» и «Цитировать» на выгрузку карточек и досье в Markdown (.md)
- Убраны кнопки **«Конспект»** и **«Цитировать»** (и раскрывающаяся `AcademicCitationPanel`) во всех карточках событий (`CardDetailModal`) и окнах досье (`PeriodSummaryModal`, `EraSummaryModal`, `WindowSummaryModal`, `PersonDossierModal`).
- В `DossierModalHeader` непосредственно слева от кнопки закрытия добавлен компактный значок мгновенного скачивания `.md`-файла с кратким подтверждением; реализован модуль `src/utils/markdownExport.ts` с полным форматированием карточек, всех досье и сравнения периодов (включая источники, ГОСТ-ссылку и постоянный URL) и модульными тестами (`ADR-012`).

### 2026-11-22 · AI Studio · Выделенный режим кампаний, окно каталога и изоляция фильтров атласа
- Кнопка **«Режим кампаний (N)»** перенесена в ряд действий `FilterPanel` справа от **«Карта полос (N)»** и открывает отдельное модальное окно выбора кампаний `CampaignCatalogModal` (с поиском, метаданными и управлением активной кампанией; старый встроенный список внизу фильтров удалён).
- В активном Режиме кампаний в `TopControlBar` скрываются `Эпохи`, `Правители`, `Срез` и `Регион`, в `FilterPanel` остаются только поиск по кампании, фильтры связей и аналитические кнопки, а зум и сбросы ограничены рамками кампании (`resolveCampaignNavigationBounds`); при входе общие фильтры сбрасываются с сохранением полного `CampaignReturnSnapshot` и восстанавливаются при возврате в общий атлас (`ADR-011`).

### 2026-11-22 · AI Studio · Удаление дубля кнопки «Карта полос» из панели режима кампании
- Кнопка **«Карта полос»** удалена из шапки `CampaignModeBar` (включая связанные пропсы и принудительный показ матрицы при свёрнутом «Анализе»); управление раскрытием карты полос оставлено в одном месте — в ряду аналитических кнопок меню «Анализ» (`FilterPanel`), синхронизировано в `ADR-010`.

### 2026-11-22 · AI Studio · Перенос кнопки «Карта полос» к аналитическим кнопкам и прямое раскрытие из кампании
- Состояние `isOverlapMapExpanded` поднято в `App.tsx`, кнопка **«Карта полос (N)»** перенесена в ряд действий `FilterPanel` рядом с **«Сравнить два периода»** и **«Досье окна»**; старая кнопка в шапке «Шкалы времени» (`OverlapMapSection`) полностью убрана, а кнопка **«Карта полос»** в `CampaignModeBar` теперь сразу открывает и сворачивает саму «Карту полос» (`showOverlapMatrix = !isFiltersCollapsed || isOverlapMapExpanded`); обновлено `ADR-010`.

### 2026-11-21 · AI Studio · Устранение моргания и прыжков панели действий CampaignModeBar
- Исправлена гонка в `hydrateSnapshot` (сохранение уже загруженных `on_demand`-файлов кампаний при параллельной фоновой гидратации ядра), устранён `startTransition`-livelock в `useTimelineData.loadCampaignPack` с защитой `failedCampaignIds` в `App.tsx`, а в `CampaignModeBar` строка кнопок действий вынесена в стабильную отдельную строку (индикатор загрузки перенесён в строку метаданных); добавлен регрессионный тест.

### 2026-11-21 · AI Studio · Общемировая карточка ПМВ (итоги Россия/Мир) и Профи-режим «Анализ»
- Введено поле `outcomesByScope` (`russia` / `world`) в схеме, репозитории, поиске, валидаторе, `CardDetailModal` и `TimelineLiveReader`; карточка `1914-ww1` расширена до общемирового масштаба (28.07.1914–11.11.1918, 11 датированных вех всех театров, раздельные итоги Россия/Мир). Кнопка «Анализ» открывает Профи-режим с «Картой полос» (скрытой по умолчанию) и разделом «Режим кампаний» (убран дубль из «Веток», добавлен переключатель «Карта полос» в `CampaignModeBar`); зафиксировано в `ADR-010`.

### 2026-11-21 · AI Studio · Профессиональный режим кампаний: трассировщик связей, паспорта операций и 7 держав ПМВ
- Реализованы `operationProfile` (паспорт операции в `CardDetailModal` и `TimelineLiveReader`, валидация и индексация поиска), BFS-трассировщик цепочек на полную глубину (`causalChainTracer.ts` + `CampaignCausalTracerModal`) с выделением цепочки на ленте, переключатель «Контекст атласа» в `CampaignModeBar` и 7-державный пакет ПМВ (31 операция: добавлены Австро-Венгрия, Османская империя, США и Сарыкамыш).

### 2026-11-21 · AI Studio · Архитектура пакетов кампаний и эталон ПМВ (1914–1918)
- Реализованы `on_demand`-пакеты детализации (`detailScope: "campaign"`, `campaignPack`), режим кампании (`CampaignModeBar`, URL `?campaign=<id>`, возврат в 1 клик), изоляция сводок с opt-in переключателем в `EraSummaryModal`/`WindowSummaryModal`, валидатор, каталог, тесты и 4-ветвевой эталон ПМВ (`public/data/campaigns/ww1/`: Россия, Германия, Франция, Великобритания, 18 узлов).

### 2026-11-21 · Codex · Тип списка модулей для каждого человека
- У генератора индекса явно задан тип пары: ключ человека и массив путей. Устранён TS2322 на этапе `tsc --noEmit`.

### 2026-11-21 · Codex · Восстановление lockfile перед проверкой CI
- Шаг установки сохраняет исходный файл до получения контрольных сумм и восстанавливает его после аудита либо при ошибке. Проверка журнала снова видит фактические изменения проекта.

### 2026-11-21 · Codex · Исправления по замечаниям P1
- Исправлены выбор веток, ссылки на годы, региональный фильтр, навигация, вкладки и классификация. Согласованы обнаружение модулей и SEO, добавлена приоритетная загрузка по ссылкам, устранено повторное сканирование войн. Pages и CI используют закреплённые действия и проверку зависимостей перед сборкой.

### 2026-11-21 · Codex · Исправление полноты и повтора загрузки
- Полнота зависит от полученных модулей. Интерфейс сохраняет доступный срез, показывает ошибку или предупреждение и позволяет повторить недостающие запросы. Добавлены регрессии на реальных данных.

### 2026-11-21 · Codex · Повторная приёмка версии 8912031
- Проверены загрузчик, хроника, читалка, управление ветками и конфигурация Pages; выпуск отклонён. В акте приведены результаты, ограничения среды и критерии исправления.

### 2026-11-21 · AI Studio (Gemini) · Меню веток: иконка «Выключить все» и парные кнопки групп
- **Что сделано**: в `BranchSelectorPopover` добавлены компактные иконки «Включить все / Выключить все ветки» и парные иконки включения/скрытия на заголовке каждой группы (отключение частично активных групп в 1 клик без раскрытия); добавлен пресет `'none'`, защита фоновой догрузки и URL `branches=none`, а `buildUnifiedTimelineStream` при всех выключенных ветках сохраняет ось времени и заголовки эпох (`ERA_START`), плюс 2 теста Vitest.
- **Новые ADR**: *(не требовались)*
- **Проверка**: `npm run verify` пройден.

### 2026-11-21 · AI Studio (Gemini) · Рабочее пространство оси времени: хроника по сферам и живая читалка
- **Что сделано**: в `GitTimeline` добавлены переключатель режимов «Граф веток | Хроника по сферам» со сворачиваемыми главами макроэпох и фильтром по 5 сферам (`TimelineChronicleView`), полоса быстрого перехода по эпохам (`TimelineEraJumpBar`), живая боковая читалка (`TimelineLiveReader`) с листанием `← / →` (`Alt+←/→`, `J/K`) и мобильной нижней панелью, плюс 4 новых теста Vitest.
- **Новые ADR**: `ADR-007`
- **Проверка**: `npm run verify` пройден.

### 2026-11-21 · AI Studio (Gemini) · Контролируемый журнал состояния и авторотация
- **Что сделано**: внедрено скользящее окно на 5 последних записей (`≤ 160` строк), команда автоархивации `npm run handoff:rotate`, `git diff`-контроль в `npm run verify` и PR CI с явным исключением `[skip-handoff]` для мелких опечаток, плюс 4 новых теста Vitest.
- **Новые ADR**: `ADR-006`
- **Проверка**: `npm run verify` пройден.

### 2026-11-21 · AI Studio (Gemini) · Мультиагентная конституция и единый verify
- **Что сделано**: созданы `AGENTS.md`, тонкий адаптер `GEMINI.md`, спецификации `DESIGN_SYSTEM.md`, `ARCHITECTURE.md`, `DECISIONS.md`, скрипт `verify:invariants`, команда `npm run verify` и PR-воркфлоу `ci-verify.yml`.
- **Новые ADR**: `ADR-005`
- **Проверка**: `npm run verify` пройден.

### 2026-11-21 · AI Studio (Gemini) · Стабилизация шапки и адаптация под планшеты
- **Что сделано**: убраны выезжающие плашки с кнопок «Вид», «Срез» и «Регион», зафиксирована ширина всех кнопок, добавлен перенос на 2 компактные строки `< 1280px` и динамический отступ поповеров по `--top-bar-height`.
- **Новые ADR**: `ADR-004`
- **Проверка**: сборка, `tsc --noEmit` и 42 теста пройдены.

### 2026-11-20 · AI Studio (Gemini) · Единый вкладочный формат всех досье и карточек
- **Что сделано**: приведены к единому компактному стандарту `EraSummaryModal` и `WindowSummaryModal` (4 вкладки, 5 сфер, 4 группы лиц), `CardDetailModal` (3 вкладки), `ComparePeriodsModal` (3 вкладки) и `PersonDossierModal` (лид, строчные ссылки, поиск, пагинация по 12).
- **Новые ADR**: `ADR-002`, `ADR-003`
- **Проверка**: сборка, `tsc --noEmit` и 42 теста пройдены.

### 2026-11-20 · AI Studio (Gemini) · Прогрессивная загрузка 27 веток и O(N)-раскладка
- **Что сделано**: внедрён неблокирующий старт с фоновой догрузкой веток, `WeakMap`-кэширование аналитики, O(1)-поиск персон и линейный предрасчёт дорожек таймлайна.
- **Новые ADR**: `ADR-001`
- **Проверка**: 40 тестов и сборка пройдены.
