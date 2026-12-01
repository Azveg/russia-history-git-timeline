/**
 * Клиентская морфология, нормализация числительных, словарь исторических
 * переименований и фаззи-матчинг для поиска Ctrl+K / ⌘K (ADR-021).
 */

const ROMAN_TO_ARABIC: Record<string, string> = {
  i: '1',
  ii: '2',
  iii: '3',
  iv: '4',
  v: '5',
  vi: '6',
  vii: '7',
  viii: '8',
  ix: '9',
  x: '10',
  xi: '11',
  xii: '12',
};

const ARABIC_TO_ROMAN: Record<string, string> = Object.fromEntries(
  Object.entries(ROMAN_TO_ARABIC).map(([roman, arabic]) => [arabic, roman]),
);

/** Группы исторически эквивалентных топонимов, институтов и понятий */
const HISTORICAL_SYNONYM_GROUPS: readonly (readonly string[])[] = [
  ['санкт-петербург', 'петербург', 'петроград', 'ленинград'],
  ['царицын', 'сталинград', 'волгоград'],
  ['нижний новгород', 'горький'],
  ['екатеринбург', 'свердловск'],
  ['вятка', 'киров'],
  ['самара', 'куйбышев'],
  ['тверь', 'калинин'],
  ['пермь', 'молотов'],
  ['кенигсберг', 'калининград'],
  ['симбирск', 'ульяновск'],
  ['оренбург', 'чкалов'],
  ['константинополь', 'царьград', 'стамбул'],
  ['орда', 'золотая орда', 'улус джучи'],
  ['русь', 'древняя русь'],
  ['великая отечественная', 'вов'],
  ['первая мировая', 'пмв'],
  ['смута', 'смутное время'],
  ['крепостное право', 'крепостничество', 'барщина', 'оброк'],
  ['рсдрп', 'вкпб', 'кпсс'],
  ['вчк', 'огпу', 'нквд', 'мгб', 'кгб'],
];

const VOWELS = /[аеиоуыэюя]/;

const NOUN_ADJ_PARTICIPLE_SUFFIXES = [
  'ением', 'анием', 'ениях', 'аниях', 'иями', 'ями', 'ами', 'ости', 'ость',
  'ения', 'ение', 'ению', 'ении', 'ания', 'ание', 'анию', 'ании',
  'ство', 'ства', 'ству', 'стве', 'ого', 'его', 'ому', 'ему', 'ыми', 'ими',
  'ых', 'их', 'ой', 'ей', 'ый', 'ий', 'ая', 'яя', 'ое', 'ее', 'ые', 'ие',
  'ом', 'ем', 'ов', 'ев', 'ам', 'ям', 'ах', 'ях', 'ия', 'ию', 'ии', 'ью',
  'а', 'я', 'о', 'е', 'и', 'ы', 'у', 'ю', 'ь',
] as const;

const VERB_SUFFIXES = [
  'вшись', 'ившись', 'ывшись', 'ались', 'ялись', 'ились', 'елись', 'улись',
  'ться', 'ется', 'ится', 'ются', 'ятся', 'али', 'яли', 'или', 'ели',
  'ал', 'ял', 'ил', 'ел', 'ла', 'ло', 'ли', 'ть', 'ет', 'ит', 'ут', 'ют', 'ат', 'ят',
] as const;

export function normalizeSearchText(value: string | undefined | null): string {
  return (value ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[«»"'`()[\]{}.,:;!?/\\—–-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeSearchText(value: string | undefined | null): string[] {
  const norm = normalizeSearchText(value);
  return norm ? norm.split(' ').filter(Boolean) : [];
}

/**
 * Облегчённый алгоритмический стеммер русского языка без внешних словарей.
 */
export function stemRussianToken(token: string): string {
  const clean = normalizeSearchText(token).replace(/\s+/g, '');
  if (!clean) return '';

  // Числовые / римские индексы
  if (ROMAN_TO_ARABIC[clean]) return clean;
  if (/^\d+$/.test(clean)) return clean;

  if (clean.length < 4 || !/[а-я]/.test(clean)) {
    return clean;
  }

  for (const suffix of VERB_SUFFIXES) {
    if (clean.endsWith(suffix) && clean.length - suffix.length >= 3) {
      const candidate = clean.slice(0, clean.length - suffix.length);
      if (VOWELS.test(candidate)) {
        return candidate;
      }
    }
  }

  for (const suffix of NOUN_ADJ_PARTICIPLE_SUFFIXES) {
    if (clean.endsWith(suffix) && clean.length - suffix.length >= 3) {
      const candidate = clean.slice(0, clean.length - suffix.length);
      if (VOWELS.test(candidate)) {
        return candidate;
      }
    }
  }

  return clean;
}

export function extractStemSet(text: string): Set<string> {
  const stems = new Set<string>();
  const tokens = tokenizeSearchText(text);
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    stems.add(t);
    const s = stemRussianToken(t);
    if (s) stems.add(s);
    if (ROMAN_TO_ARABIC[t]) stems.add(ROMAN_TO_ARABIC[t]);
    if (ARABIC_TO_ROMAN[t]) stems.add(ARABIC_TO_ROMAN[t]);
  }
  return stems;
}

interface AliasEntry {
  normPhrase: string;
  stems: string[];
}

const SYNONYM_LOOKUP = new Map<string, AliasEntry[]>();

for (const group of HISTORICAL_SYNONYM_GROUPS) {
  const normalizedEntries: AliasEntry[] = group.map((phrase) => {
    const normPhrase = normalizeSearchText(phrase);
    const stems = tokenizeSearchText(phrase).map((t) => stemRussianToken(t));
    return { normPhrase, stems };
  });

  for (let i = 0; i < normalizedEntries.length; i += 1) {
    const entry = normalizedEntries[i];
    SYNONYM_LOOKUP.set(entry.normPhrase, normalizedEntries);
    if (entry.stems.length === 1) {
      SYNONYM_LOOKUP.set(entry.stems[0], normalizedEntries);
    }
  }
}

/**
 * Возвращает альтернативные варианты токена/фразы (римские ↔ арабские, исторические переименования).
 */
export function expandQueryTokenVariants(token: string): string[] {
  const norm = normalizeSearchText(token);
  if (!norm) return [];
  const variants = new Set<string>([norm]);
  const stem = stemRussianToken(norm);
  if (stem) variants.add(stem);
  if (ROMAN_TO_ARABIC[norm]) variants.add(ROMAN_TO_ARABIC[norm]);
  if (ARABIC_TO_ROMAN[norm]) variants.add(ARABIC_TO_ROMAN[norm]);

  const aliasGroup = SYNONYM_LOOKUP.get(norm) ?? SYNONYM_LOOKUP.get(stem);
  if (aliasGroup) {
    for (const alt of aliasGroup) {
      variants.add(alt.normPhrase);
      for (const altStem of alt.stems) {
        if (altStem) variants.add(altStem);
      }
    }
  }

  return Array.from(variants);
}

/**
 * Расширение целых многословных фраз (например «золотая орда» → «улус джучи»).
 */
export function expandPhraseSynonymVariants(normQuery: string): string[] {
  const variants = new Set<string>();
  const qStems = tokenizeSearchText(normQuery).map((t) => stemRussianToken(t)).join(' ');

  for (const group of HISTORICAL_SYNONYM_GROUPS) {
    const matchesGroup = group.some((phrase) => {
      const pNorm = normalizeSearchText(phrase);
      if (normQuery.includes(pNorm)) return true;
      const pStems = tokenizeSearchText(phrase).map((t) => stemRussianToken(t)).join(' ');
      return pStems.length >= 4 && qStems.includes(pStems);
    });
    if (!matchesGroup) continue;
    for (const phrase of group) {
      variants.add(normalizeSearchText(phrase));
    }
  }
  return Array.from(variants);
}

/**
 * Ограниченное расстояние Дамерау–Левенштейна с ранним отсечением по порогу maxDist.
 */
export function damerauLevenshteinWithin(a: string, b: string, maxDist: number): boolean {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > maxDist) return false;
  if (a === b) return true;

  const dp: number[][] = Array.from({ length: lenA + 1 }, () =>
    new Array<number>(lenB + 1).fill(0),
  );
  for (let i = 0; i <= lenA; i += 1) dp[i][0] = i;
  for (let j = 0; j <= lenB; j += 1) dp[0][j] = j;

  for (let i = 1; i <= lenA; i += 1) {
    let rowMin = Infinity;
    for (let j = 1; j <= lenB; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist && i < lenA - maxDist) {
      // Early exit isn't guaranteed strict on transpositions across tail, so only safe when > maxDist + 1
      if (rowMin > maxDist + 1) return false;
    }
  }

  return dp[lenA][lenB] <= maxDist;
}
