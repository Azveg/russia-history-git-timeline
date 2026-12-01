import type { ReadingBookEntry } from '../types/timeline';
import { ATLAS_RUSSIAN_BOOKS_PART_1 } from './atlasRussianBooksPart1';
import { ATLAS_RUSSIAN_BOOKS_PART_2 } from './atlasRussianBooksPart2';
import { ATLAS_RUSSIAN_BOOKS_PART_3 } from './atlasRussianBooksPart3';
import { ATLAS_WORLD_BOOKS } from './atlasWorldBooks';

/**
 * Нормализованный корпус 101 книги из литературных модулей атласа:
 * - 81 произведение из public/data/writers_works.json («Красное колесо» А. И. Солженицына
 *   унифицировано в book-solzhenitsyn-red-wheel без дублирования),
 * - 20 вех из public/data/world_literature.json.
 */
export const ATLAS_LITERATURE_BOOKS: ReadingBookEntry[] = [
  ...ATLAS_RUSSIAN_BOOKS_PART_1,
  ...ATLAS_RUSSIAN_BOOKS_PART_2,
  ...ATLAS_RUSSIAN_BOOKS_PART_3,
  ...ATLAS_WORLD_BOOKS,
];
