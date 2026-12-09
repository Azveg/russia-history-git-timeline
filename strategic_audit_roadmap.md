# Дорожная карта релизов: «Исторический атлас-хронограф»

> Очищенная дорожная карта проекта (`russia-history-git-timeline`): только **готовые релизы** и **релизы в очереди на исполнение**.  
> Базовые инварианты: статический хостинг GitHub Pages (`connect-src 'self'`), единая тёмная дизайн-система ([DESIGN_SYSTEM.md](file:///Users/antzv/Documents/GitHub/russia-history-git-timeline/docs/agent/DESIGN_SYSTEM.md)), принятые решения ([DECISIONS.md](file:///Users/antzv/Documents/GitHub/russia-history-git-timeline/docs/agent/DECISIONS.md)).

```mermaid
flowchart LR
    R1["v2.4.0 · Волна A (Готово)"] --> R2["v2.5.0–2.5.3 · Волна B (Готово)"]
    R2 --> R3["v2.6.0–2.6.2 · Волна C (В работе)"]
    R3 --> R4["v2.7.0–3.0.0 · Волна D (Очередь)"]
    R4 --> R5["v3.1.0–3.12.0 · Волна E (Бэклог кампаний)"]
```

---

## 1. Сводная матрица релизов

| Релиз | Волна | Фокус релиза | Статус / Приоритет | Профиль моделей |
| :--- | :---: | :--- | :---: | :--- |
| **`v2.4.0`** | A | Старт «Стержень истории» (5 веток), умный поиск v2, рамка `862–2000`, пермалинки, спарклайн | **✅ Готово (проверено)** | `Neon · High` + `Carbon · Medium` |
| **`v2.5.0`** | B | `IndexedDB` по `fileHashes`, PWA / Service Worker и Engine Web Worker | **✅ Готово (задеплоено)** | `Hydrogen · High` + `Carbon · Medium` |
| **`v2.5.1`** | B | Реестры `persons.json` / `places.json`, 50 первоисточников и дискуссий, штриховая грамматика связей | **✅ Реализовано (ожидает CI)** | `Neon · High` + `Hydrogen · High` + `Neon · Medium` |
| **`v2.5.2`** | B | 3 первичных режима (`Граф · Полосы · Хроника`), шторка `Анализ` без дублей и карточки v3 | **✅ Реализовано (ожидает CI)** | `Neon · High` + `Neon · Medium` |
| **`v2.5.2.1–3`** | B | Компактная геометрия графа, очистка дублей на карточках графа и единая сетка `1440px` | **✅ Реализовано (ожидает CI)** | `Neon · Medium` |
| **`v2.5.3`** | B | Статические `/e/<id>/` + OG-превью, экспорт постеров (PNG/SVG) и `?embed=1` | **✅ Реализовано (ожидает CI)** | `Neon · High` + `Carbon · Medium` |
| **`v2.6.0`** | C | Векторный Атлас (`TopoJSON` ≤ 90 КБ), движок дат EDTF, визуализация `circa`, `pinch-to-zoom`, WCAG-паттерны и `55.5%` точных дат | **✅ Реализовано (ожидает CI)** | `Hydrogen · High` + `Neon · Medium` |
| **`v2.6.1`** | C | Пакет кампании № 2: Великая Отечественная и Вторая мировая война (`ww2`, `1939–1945`) | **⏳ В очереди (Высокий)** | `Hydrogen · High` + `Carbon · Medium` |
| **`v2.6.2`** | C | Пакет кампании № 3 (`1812–1814`) и графовый навигатор «Исторический мост A → B» | **⏳ В очереди (Высокий)** | `Hydrogen · High` + `Neon · High` + `Neon · Medium` |
| **`v2.7.0`** | D | Оконная виртуализация `GitTimeline`, семантический зум (`significance`) и `View Transitions` | **⏳ В очереди (Высокий)** | `Hydrogen · High` + `Carbon · Low–Medium` |
| **`v2.7.1`** | D | Аналитическая картография 2.0: полноэкранная карта по кнопке, `zoom/pan`, тултипы и аналитика связей `A → B` | **🎯 В очереди (Средний)** | `Hydrogen · High` + `Neon · Medium` |
| **`v2.8.0`** | D | Пакет кампании № 4 (`1604–1618` Смутное время) и расширение корпуса IX–XVII вв. до `2500+` узлов | **⏳ В очереди (Плановый)** | `Hydrogen · High` + `Carbon · Medium` |
| **`v2.9.0`** | D | Кураторский Scrollytelling, «Исследовательский портфель» и сравнение правлений `T+0..T+N` | **⏳ В очереди (Плановый)** | `Neon · High` + `Neon · Medium` |
| **`v3.0.0`** | D | Опциональный клиентский AI-поиск (`WASM/WebGPU`) и Open Science (`CIDOC-CRM`, JSON Schema, `CITATION.cff`) | **⏳ В очереди (Плановый)** | `Hydrogen · High` + `Carbon · Low` |
| **`v3.1.0–3.12.0`** | E | 12 дополнительных `on_demand` пакетов военных кампаний (`1917–1922`, Северная, Крымская, Ливонская и др.) | **📦 Бэклог (Низкий)** | `Hydrogen/Neon · High` + `Carbon · Medium` |

---

## 2. Готовые и реализованные релизы

### ✅ `v2.4.0` · «Стержень истории, поиск v2 и рамка 862–2000»
- **Статус:** Готово и проверено (`ADR-019`–`ADR-022`).
- **Сделано:**
  - `[x]` Событийная граница строго `862–2000` (отделение дат жизни биографий после 2000 г. в `computeTimelineYearBounds`).
  - `[x]` Стартовый 5-линейный пресет `'overview'`, витрина сценариев, SVG-спарклайн и засечки эпох в `OverlapMapSection.tsx`.
  - `[x]` Морфологический поиск `Ctrl+K` v2 (`russianMorphologyAndAliases.ts`: стеммер, римские↔арабские цифры, топонимы, fuzzy).
  - `[x]` Синхронизация `?compare=`, `?chain=`, `?tag=`, `?pair=`, `?view=chronicle`, кнопка копирования ссылки (`shareUrl`) и свайпы в мобильной читалке.

### ✅ `v2.5.0` · «Платформа: IndexedDB, PWA и Engine Web Worker»
- **Статус:** Готово и задеплоено (`ADR-023`–`ADR-024`).
- **Сделано:**
  - `[x]` Вынос обогащения графа, связей, персон и поиска в Web Worker (`src/engine/worker/`), генерация `data/timeline.prebuilt.json` и content-addressed кэш `IndexedDB` по `fileHashes`.
  - `[x]` PWA (`public/manifest.webmanifest`, иконки, `scripts/buildServiceWorker.ts`, `PwaStatusBanner.tsx`) с сохранением изоляции `on_demand`-кампаний.

### ✅ `v2.5.1` · «Канонический граф сущностей и академический аппарат»
- **Статус:** Реализовано, ожидает CI (`ADR-025`–`ADR-027`).
- **Сделано:**
  - `[x]` Реестры `public/data/entities/persons.json` (101 персона, Wikidata `QID`) и `places.json` (81 топоним, `[lon, lat]`, исторические переименования) + линкер и валидатор.
  - `[x]` 50 ключевых узлов с верифицированными первоисточниками (`primaryExcerpt`) и дискуссиями (`historiographyDebate`) по всем 11 эпохам.
  - `[x]` Сворачиваемые архивные блоки в досье/читалке (`ArchivalSourceAndDebateSection.tsx`) и штриховая грамматика связей (`solid` / `dashed` / `dotted`).

### ✅ `v2.5.2` (+ `v2.5.2.1`–`v2.5.2.3`) · «3 режима холста, шторка Анализ и карточки v3»
- **Статус:** Реализовано, ожидает CI (`ADR-028`–`ADR-030`).
- **Сделано:**
  - `[x]` Разделение 3 первичных режимов (`Граф связей · Карта полос · Хроника`, `?view=graph|bands|chronicle`, хоткеи `1 / 2 / 3`), единая `WorkspaceHeaderBar` и сквозная правая `TimelineLiveReader`.
  - `[x]` 3-зонная дедупликация: скрытая по умолчанию шторка `Анализ` (`FilterPanel`), полоса активных чипов `ActiveFilterStrip`, уборка дублей поиска и зума.
  - `[x]` Карточки v3 (`TimelineStreamRow.tsx`) с `0` инлайн-`style`, компактная геометрия ширины графа, очистка карточек графа (оставлена только навигация «К концу / К началу») и единая сетка страницы `max-w-7xl 2xl:max-w-[1440px]`.

### ✅ `v2.5.3` · «Статические OG-страницы, экспорт постеров и ?embed=1»
- **Статус:** Реализовано, ожидает CI (`ADR-031`–`ADR-032`).
- **Сделано:**
  - `[x]` Build-time генератор `/e/<id>/`, `/era/<id>/`, `/c/<id>/` (`~797` страниц), архивные OG-карточки `1200×630` и `sitemap.xml` (`870+` URL) в `scripts/staticPermalinks.ts` + `vite.config.ts`.
  - `[x]` Клиентский экспорт постеров PNG/SVG `1200×630` и `1080×1350` (`src/utils/posterExport.ts`) во всех 7 модалках и чистый режим встраивания `?embed=1` (`EmbedCodePopover.tsx`).

### ✅ `v2.6.0` · «Пространственно-временной Атлас (`TopoJSON`), нечёткие даты EDTF, a11y и `55.5%` точных дат»
- **Статус:** Реализовано, ожидает CI (`ADR-033`–`ADR-034`).
- **Сделано:**
  - `[x]` Автономная векторная подоснова `public/data/geo/world-atlas.topo.json` (`2.28 КБ` gzip ≤ `90 КБ`), `src/engine/geo/atlasGeo.ts` и ленивый `AtlasMapPanel.tsx` для досье эпох/окон, миникарты читалки и театров кампании.
  - `[x]` Поддержка ISO 8601-2 / EDTF (`dateCertainty: 'exact' | 'circa' | 'interval'`, `earliestStartYear`, `latestEndYear`) в `jdnCalendar.ts`, `adaptiveOverlapScale.ts`, `engineSerialization.ts` и `validate-branches.mjs`.
  - `[x]` Градиентное затухание и коридоры неопределённости `circa`/`interval` + мультитач `pinch-to-zoom` в `OverlapMapSection.tsx`, скрытые `aria-describedby` описания топологии в `TimelineStreamRow.tsx` и переключатель «Паттерны линий (WCAG)» в меню «Вид» (`TopControlBar.tsx`).
  - `[x]` Повышение доли верифицированных дат `YYYY-MM-DD` с `25.1%` до `55.5%` (`436/785` базовых узлов) с валидацией `julian`/`both`/`gregorian` и разметкой `circa`.

---

## 3. Релизы в очереди на исполнение

### ⏳ 1. `v2.6.1` · «Пакет кампании № 2: ВОВ и Вторая мировая война (`ww2`, `1939–1945`)» *(Высокий приоритет)*
- **Задачи:**
  - `[ ]` **`[Gemini 4 Hydrogen · High]`** Спроектировать и исторически верифицировать `on_demand`-пакет `public/data/campaigns/ww2/`: Восточный фронт, тыл и эвакуация, дипломатия Антигитлеровской коалиции, Западный и Тихоокеанский театры, `operationProfile` (командующие, силы, потери, переломные рубежи, историография) и мосты `crossLinks` к основному атласу.
  - `[ ]` **`[Gemini 4 Carbon · Medium]`** Оформить JSON-модули по утверждённому плану, привязать узлы к `places.json` и `persons.json`, синхронизировать `BRANCH_CATALOG.md` и расширить тесты изоляции `campaignPacks.test.ts`.
- **Критерии приёмки (DoD):** `npm run validate:branches:strict` — 0 ошибок; строгая изоляция `ww2` от общих метрик вне режима кампании.

---

### ⏳ 2. `v2.6.2` · «Пакет кампании № 3 (`1812–1814`) и графовый навигатор «Исторический мост A → B»» *(Высокий приоритет)*
- **Задачи:**
  - `[ ]` **`[Gemini 4 Hydrogen · High]`** Взвешенный Bidirectional BFS «Мост A → B» (с отсечением слабых `references` по умолчанию) и расчёт центральности узлов (PageRank / Betweenness) в `causalChainTracer.ts` и `eraInsights.ts` внутри Web Worker.
  - `[ ]` **`[Gemini 4 Neon · Medium]`** UI выбора пары `A → B` в `CampaignCausalTracerModal.tsx`, синхронизация с `?bridge=` и регрессионные тесты алгоритма.
  - `[ ]` **`[Gemini 4 Neon · High]`** `on_demand`-пакет `public/data/campaigns/napoleonic-1812/` (Отечественная война 1812 г. и Заграничные походы, `ст. ст. / н. ст.`, `operationProfile`, мосты к Венскому конгрессу и декабристам).
- **Критерии приёмки (DoD):** поиск пути между любыми двумя узлами `< 10 мс`; пакет `1812–1814` проходит строгую валидацию.

---

### ⏳ 3. `v2.7.0` · «Оконная виртуализация `GitTimeline`, семантический зум и `View Transitions`» *(Высокий приоритет)*
- **Задачи:**
  - `[ ]` **`[Gemini 4 Hydrogen · High]`** Честная оконная виртуализация `GitTimeline.tsx` и `timelineLayoutPrecompute.ts` с сохранением непрерывности сквозных SVG-рельс и точным `contain-intrinsic-size`.
  - `[ ]` **`[Gemini 4 Hydrogen · High]`** Семантический зум важности (`significance: 1..3`): на макро-обзоре `862–2000` приоритет у опорных вех с тихим счётчиком `+N локальных событий при приближении`.
  - `[ ]` **`[Gemini 4 Carbon · Low]`** Плавные переходы `document.startViewTransition()` при смене режимов (с проверкой `prefers-reduced-motion`).
  - `[ ]` **`[Gemini 4 Carbon · Medium]`** Бенчмарк- и регрессионные тесты DOM-бюджета на синтетике `2500+` узлов.
- **Критерии приёмки (DoD):** стабильные `60 FPS` и ограниченный DOM на срезе `2500+` событий.

---

### 🎯 4. `v2.7.1` · «Аналитическая картография 2.0: полноэкранная лаборатория, `zoom/pan`, тултипы и аналитика связей» *(Средний приоритет)*
- **Задачи:**
  - `[ ]` **`[Gemini 4 Hydrogen · High]`** Свободный `zoom/pan` (`1×–14×`, `drag-to-pan`, сброс обзора) и динамическое разведение плотных точек (Decluttering / Spiderfy для Центральной Руси, Балтики, Крыма) в `atlasGeo.ts`.
  - `[ ]` **`[Gemini 4 Hydrogen · High]`** Семантическое ядро дуг (`A → B` vs `A ↔ B`, штриховка по `ADR-027`, расчёт лага `Δt`) и расчёт пространственных метрик узла (причины vs следствия, центр тяжести подпериодов).
  - `[ ]` **`[Gemini 4 Neon · Medium]`** Полноэкранная карта `AtlasFullscreenModal.tsx` (`?map=1`) — **строго по кнопке «На весь экран» из встроенных карт** (`EraSummaryModal`, `WindowSummaryModal`, миникарта `TimelineLiveReader`, `CampaignModeBar`) и шторки `Анализ`, без 4-й вкладки в `WorkspaceHeaderBar`.
  - `[ ]` **`[Gemini 4 Neon · Medium]`** Информативные hover/focus-тултипы узлов и дуг (`PlaceHoverTooltip`, `ArcHoverTooltip`), временной скраббер, проекция цепочек `① → ② → ③`, сравнение двух центров и кнопка **«Применить центр / коридор к таймлайну»**.
- **Критерии приёмки (DoD):** `60 FPS` при зуме; `0` инлайн-`style`; каждая дуга и точка объясняют смысл связи; карта напрямую фильтрует главный таймлайн.

---

### ⏳ 5. `v2.8.0` · «Пакет кампании № 4 (`1604–1618` Смутное время) и корпус IX–XVII вв. (`2500+` узлов)» *(Плановый)*
- **Задачи:**
  - `[ ]` **`[Gemini 4 Hydrogen · High]`** Проектирование и историческая верификация `on_demand`-пакета `public/data/campaigns/time-of-troubles/` (1604–1618, `operationProfile`, мосты к `ERA_4`).
  - `[ ]` **`[Gemini 4 Hydrogen · High]`** Фактологический план расширения плотности IX–XVII вв. (в 2.5–3×) и архитектура 3 новых веток (**«Право, суды и госинституты»**, **«Социальная история и демография»**, **«Инфраструктура и освоение пространства»**) с разметкой `significance: 1..3`.
  - `[ ]` **`[Gemini 4 Carbon · Medium]`** Пакетное оформление JSON-модулей батчами по 40–60 узлов, привязка сущностей, `sync:catalog` и строгая валидация.

---

### ⏳ 6. `v2.9.0` · «Кураторский Scrollytelling, Исследовательский портфель и сравнение `T+0..T+N`» *(Плановый)*
- **Задачи:**
  - `[ ]` **`[Gemini 4 Neon · High]`** Движок пошаговых экскурсий `public/data/guides/*.json` поверх связки `GitTimeline` + `TimelineLiveReader`.
  - `[ ]` **`[Gemini 4 Neon · High]`** Режим относительного наложения правлений (`Год 1 → Год N`, `T+0..T+N`) в `ComparePeriodsModal.tsx`.
  - `[ ]` **`[Gemini 4 Neon · Medium]`** «Исследовательский портфель» (`useResearchPinboard` в `localStorage`) с единым `.md`-экспортом и пермалинком подборки.
  - `[ ]` **`[Gemini 4 Neon · Medium]`** Сборка и историческая редактура 10–12 кураторских маршрутов + тесты.

---

### ⏳ 7. `v3.0.0` · «Опциональный клиентский AI-поиск (`WASM/WebGPU`) и Open Science» *(Плановый)*
- **Задачи:**
  - `[ ]` **`[Gemini 4 Hydrogen · High]`** Build-time квантованные эмбеддинги (`int8`, `scripts/buildEmbeddings.mjs`) и строго `on_demand` локальный смысловой поиск в `CommandPaletteModal` (`0 КБ` на обычный старт).
  - `[ ]` **`[Gemini 4 Hydrogen · High]`** Экспорт корпуса в Linked Open Data (`JSON-LD / CIDOC-CRM`, `scripts/exportLinkedData.mjs`).
  - `[ ]` **`[Gemini 4 Carbon · Low]`** Публикация `public/schema/branch.v2.schema.json`, `CITATION.cff`, GitHub Issue/PR-шаблонов и opt-in переключателя смыслового поиска в UI.

---

### 📦 8. Волна E (`v3.1.0`–`v3.12.0`) · Бэклог пакетов военных кампаний *(Низкий приоритет, 1 кампания = 1 релиз)*

| Релиз | Кампания (`packId`) | Период | Якорь в `wars.json` | Модель и усилие (Проектирование + JSON/тесты) |
| :--- | :--- | :---: | :--- | :--- |
| **`v3.1.0`** | Гражданская война и интервенция (`civil-war`) | `1917–1922` | `1917-civil-war` | `Gemini 4 Hydrogen · High` + `Gemini 4 Carbon · Medium` |
| **`v3.2.0`** | Великая Северная война (`northern-war`) | `1700–1721` | `1700-northern-war` | `Gemini 4 Neon · High` + `Gemini 4 Carbon · Medium` |
| **`v3.3.0`** | Крымская (Восточная) война (`crimean-war`) | `1853–1856` | `1853-crimean-war` | `Gemini 4 Neon · High` + `Gemini 4 Carbon · Medium` |
| **`v3.4.0`** | Русско-японская война (`russo-japanese-war`) | `1904–1905` | `1904-rus-japanese` | `Gemini 4 Neon · High` + `Gemini 4 Carbon · Medium` |
| **`v3.5.0`** | Ливонская война (`livonian-war`) | `1558–1583` | `1558-livonian-war` | `Gemini 4 Hydrogen · High` + `Gemini 4 Carbon · Medium` |
| **`v3.6.0`** | Русско-турецкая война (`russo-turkish-1877`) | `1877–1878` | `1877-rus-turk` | `Gemini 4 Neon · High` + `Gemini 4 Carbon · Medium` |
| **`v3.7.0`** | Семилетняя война (`seven-years-war`) | `1756–1763` | `1756-seven-years` | `Gemini 4 Neon · High` + `Gemini 4 Carbon · Medium` |
| **`v3.8.0`** | Русско-турецкие войны Екатерины II (`catherine-ottoman-wars`) | `1768–1791` | `1768-rus-turk`, `1787-rus-turk` | `Gemini 4 Neon · High` + `Gemini 4 Carbon · Medium` |
| **`v3.9.0`** | Кавказская война (`caucasian-war`) | `1801–1864` | `1801-caucasian-war` | `Gemini 4 Hydrogen · High` + `Gemini 4 Carbon · Medium` |
| **`v3.10.0`** | Советско-финляндская («Зимняя») война (`winter-war`) | `1939–1940` | `1939-winter-war` | `Gemini 4 Neon · High` + `Gemini 4 Carbon · Medium` |
| **`v3.11.0`** | Монгольское нашествие и оборона северо-западных рубежей (`batu-nevsky-1237`) | `1237–1242` | `1237-batu-invasion`, `1240-nevsky-ice-battle` | `Gemini 4 Hydrogen · High` + `Gemini 4 Carbon · Medium` |
| **`v3.12.0`** | Афганская война (`afghan-war`) | `1979–1989` | `1979-afghan-war` | `Gemini 4 Neon · High` + `Gemini 4 Carbon · Medium` |
