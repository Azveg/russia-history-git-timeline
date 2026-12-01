import type {
  ReadingBookCategory,
  ReadingBookEntry,
  ReadingBookScope,
} from '../types/timeline';

export const CIT_19C =
  'Русские писатели, 1800–1917 : биографический словарь : в 6 т. / гл. ред. П. А. Николаев. — М. : Советская энциклопедия ; БРЭ ; Нестор-История, 1989–2019.';

export const CIT_20C =
  'Русские писатели XX века : биографический словарь / гл. ред. П. А. Николаев. — М. : Большая российская энциклопедия, 2000. — 808 с.';

export const CIT_BLDR =
  'Библиотека литературы Древней Руси : в 20 т. / РАН, ИРЛИ (Пушкинский Дом) ; под ред. Д. С. Лихачёва и др. — СПб. : Наука, 1997–2020.';

/**
 * Компактный кортеж для нормализованной записи литературного корпуса атласа.
 * Поля:
 * [0] cardId — ID карточки в writers_works.json / world_literature.json
 * [1] author — автор (или ключевые авторы вехи)
 * [2] title — название произведения / вехи
 * [3] publicationYear — годы создания / первой публикации
 * [4] coveredPeriod — отображаемый исторический охват
 * [5] coveredStartYear — начальный год исторического охвата
 * [6] coveredEndYear — конечный год исторического охвата
 * [7] category — категория книги
 * [8] genreLabel — жанровая подпись
 * [9] annotation — академическая аннотация
 * [10] citation — библиографическое описание по ГОСТ
 * [11] extraEventIds — дополнительные связанные события (сама карточка добавляется автоматически)
 * [12] eraIds — связанные макро-эпохи (ERA_1..ERA_10)
 * [13] rulerIds — связанные правления
 */
export type AtlasBookTuple = readonly [
  cardId: string,
  author: string,
  title: string,
  publicationYear: string,
  coveredPeriod: string,
  coveredStartYear: number,
  coveredEndYear: number,
  category: ReadingBookCategory,
  genreLabel: string,
  annotation: string,
  citation: string,
  extraEventIds: readonly string[],
  eraIds: readonly string[],
  rulerIds: readonly string[],
];

export function expandAtlasBookTuples(
  tuples: readonly AtlasBookTuple[],
  scope: ReadingBookScope,
): ReadingBookEntry[] {
  return tuples.map(
    ([
      cardId,
      author,
      title,
      publicationYear,
      coveredPeriod,
      coveredStartYear,
      coveredEndYear,
      category,
      genreLabel,
      annotation,
      citation,
      extraEventIds,
      eraIds,
      rulerIds,
    ]) => {
      const entry: ReadingBookEntry = {
        id: `book-atlas-${cardId}`,
        author,
        title,
        publicationYear,
        coveredPeriod,
        coveredStartYear,
        coveredEndYear,
        category,
        genreLabel,
        scope,
        annotation,
        citation,
        linkedAtlasCardId: cardId,
        eventIds: [cardId, ...extraEventIds],
        eraIds: [...eraIds],
      };
      if (rulerIds.length > 0) {
        entry.rulerIds = [...rulerIds];
      }
      return entry;
    },
  );
}
