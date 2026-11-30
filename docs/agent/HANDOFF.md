# Состояние проекта и передача контекста (`HANDOFF.md`)

> Компактный оперативный журнал (лимит: **не более 5 последних записей** и **≤ 160 строк**, см. `ADR-006`).
> При появлении 6-й записи выполните `npm run handoff:rotate` — старые записи автоматически перенесутся в [`HANDOFF_ARCHIVE.md`](./HANDOFF_ARCHIVE.md) (читать архив при обычном старте не нужно).

## Текущий снимок состояния

- **Последнее обновление**: 2026-11-30
- **Последняя среда / агент**: Antigravity
- **Статус проверок**: устранены все критические блокеры (P0) и замечания (P1, P2) приёмо-сдаточных испытаний для GitHub Pages (`package-lock.json`, CI/CD workflows, отказоустойчивость и изоляция кампаний, декомпозиция `App.tsx`, Pointer Events в `OverlapMapSection.tsx`, параллельный старт, кириллический шрифт `Golos Text`, SEO `862–2019` и WCAG AA контраст, `ADR-018`); добавлен регрессионный набор `uatAcceptanceFixes.test.ts`.
- **Актуальные ограничения**:
  - Не возвращать текстовые плашки на кнопку «Вид» и соседние фильтры `TopControlBar`.
  - Не добавлять инлайн-`style={...}` в обновлённых досье-модалках, `DossierModalHeader`, `CommandPaletteModal`, `EraAnalyticalProfileSection` и панелях оси времени (`TimelineEraJumpBar`, `TimelineChronicleView`, `TimelineLiveReader`, `CampaignModeBar`, `CampaignCausalTracerModal`, `CampaignCatalogModal`).
  - Не загружать модули с `loadPolicy: "on_demand"` при старте или фоновой догрузке; по умолчанию изолировать события с `detailScope: "campaign"` от общих сводок, `concurrentEvents`, `personDossiers` и индекса `Ctrl+K` вне активного режима кампании.
  - После правки `public/data/**/*.json` запускать `npm run sync:catalog`, а при обновлении зависимостей проверять `npm run sync:lock-integrity -- --check`.
- **Открытые задачи**: Волна 2 развития (виртуализация графа на сверхдлинных срезах и дальнейшее расширение пакетов кампаний `on_demand`).

## Последние решённые задачи

### 2026-11-30 · Antigravity · Закрытие блокеров и замечаний технической приёмки ПСИ / UAT для GitHub Pages
- **P0 (Supply Chain, отказоустойчивость кампаний, CI/CD)**: закреплены `resolved` и `sha512` `integrity` у всех 72 пакетов в `package-lock.json` (`v2.3.0`), `install-ci-dependencies.sh` переведён в read-only режим (`--check` + `npm ci` + `npm audit --audit-level=high`), из `sync-branch-catalog.yml` удалён прямой `git push [skip ci]` в `main`, в `deploy.yml` разделены права `meta`/`build`/`deploy`, исправлен `VITE_SITE_URL` для корневых `.github.io`-репозиториев и добавлен аудит `dist` на отсутствие `.map`; в `timelineRepository.ts`, `useTimelineData.ts`, `citation.ts` и `App.tsx` исправлены сохранение/повтор `on_demand`-ошибок (`cache: "reload"`), защита модалок при догрузке и канонические ссылки `?campaign=<id>&card=<id>`.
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
