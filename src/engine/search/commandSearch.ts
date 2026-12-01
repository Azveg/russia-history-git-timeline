import type {
  BranchDefinition,
  CampaignPackRegistryEntry,
  EnrichedEvent,
  PersonDossier,
  ResolvedMacroEra,
  RulerPeriod,
} from '../../types/timeline';
import {
  damerauLevenshteinWithin,
  expandPhraseSynonymVariants,
  expandQueryTokenVariants,
  extractStemSet,
  normalizeSearchText,
  stemRussianToken,
  tokenizeSearchText,
} from './russianMorphologyAndAliases.ts';

export type CommandSearchCategory = 'eras' | 'rulers' | 'events' | 'people' | 'campaigns';

export interface CommandSearchItem {
  id: string;
  category: CommandSearchCategory;
  title: string;
  subtitle: string;
  meta: string;
  targetId: string;
  yearSort: number;
  searchTitleNorm: string;
  searchFullNorm: string;
  yearsText: string;
  /** Расширенный индекс тела (details, prerequisites, outcome, tags) и морфология (ADR-021) */
  searchBodyNorm?: string;
  titleStems?: Set<string>;
  fullStems?: Set<string>;
  uniqueWords?: string[];
}

export interface CommandSearchIndex {
  items: CommandSearchItem[];
  byCategory: Record<CommandSearchCategory, CommandSearchItem[]>;
}

export interface CommandSearchGroup {
  category: CommandSearchCategory;
  label: string;
  items: CommandSearchItem[];
  totalMatches: number;
}

export const COMMAND_SEARCH_CATEGORY_LABELS: Record<CommandSearchCategory, string> = {
  eras: 'Эпохи',
  rulers: 'Правители',
  events: 'События и вехи',
  people: 'Исторические деятели',
  campaigns: 'Военные кампании',
};

const CATEGORY_ORDER: CommandSearchCategory[] = [
  'eras',
  'rulers',
  'campaigns',
  'events',
  'people',
];

function buildSearchSemantics(searchTitleNorm: string, searchFullNorm: string) {
  const titleStems = extractStemSet(searchTitleNorm);
  const fullStems = extractStemSet(searchFullNorm);
  const uniqueWords = Array.from(
    new Set(
      tokenizeSearchText(searchFullNorm).filter((w) => w.length >= 4 && !/^\d+$/.test(w)),
    ),
  );
  return { titleStems, fullStems, uniqueWords };
}

export function buildCommandSearchIndex(params: {
  eras: ResolvedMacroEra[];
  rulers: RulerPeriod[];
  events: EnrichedEvent[];
  personDossiers: Map<string, PersonDossier>;
  campaignPacks: CampaignPackRegistryEntry[];
  branches: BranchDefinition[];
}): CommandSearchIndex {
  const { eras, rulers, events, personDossiers, campaignPacks, branches } = params;
  const branchLabelById = new Map(branches.map((b) => [b.id, b.label]));

  const byCategory: Record<CommandSearchCategory, CommandSearchItem[]> = {
    eras: [],
    rulers: [],
    events: [],
    people: [],
    campaigns: [],
  };

  for (const era of eras) {
    const title = era.title;
    const yearsText = `${era.startYear} ${era.endYear} ${era.period}`;
    const searchTitleNorm = normalizeSearchText(`${title} ${era.displayShortTitle}`);
    const searchFullNorm = normalizeSearchText(`${title} ${era.displayShortTitle} ${era.thesis} ${yearsText}`);
    const semantics = buildSearchSemantics(searchTitleNorm, searchFullNorm);
    byCategory.eras.push({
      id: `era:${era.id}`,
      category: 'eras',
      title,
      subtitle: era.thesis || era.displayShortTitle,
      meta: era.period,
      targetId: era.id,
      yearSort: era.startYear,
      searchTitleNorm,
      searchFullNorm,
      yearsText,
      ...semantics,
    });
  }

  for (const ruler of rulers) {
    const yearsText = `${ruler.startYear} ${ruler.endYear} ${ruler.reignPeriod}`;
    const actionsText = (ruler.keyActions ?? [])
      .slice(0, 6)
      .map((a) => `${a.title} ${a.summary}`)
      .join(' ');
    const searchTitleNorm = normalizeSearchText(`${ruler.ruler} ${ruler.shortRuler}`);
    const searchFullNorm = normalizeSearchText(
      `${ruler.ruler} ${ruler.shortRuler} ${ruler.reignThesis} ${ruler.center ?? ''} ${ruler.reignTitle ?? ''} ${actionsText} ${yearsText}`,
    );
    const semantics = buildSearchSemantics(searchTitleNorm, searchFullNorm);
    byCategory.rulers.push({
      id: `ruler:${ruler.id}`,
      category: 'rulers',
      title: ruler.ruler,
      subtitle: ruler.reignThesis || ruler.center || 'Правление',
      meta: ruler.reignPeriod,
      targetId: ruler.id,
      yearSort: ruler.startYear,
      searchTitleNorm,
      searchFullNorm,
      yearsText,
      ...semantics,
    });
  }

  for (const pack of campaignPacks) {
    const periodText = `${pack.yearFrom}–${pack.yearTo}`;
    const yearsText = `${pack.yearFrom} ${pack.yearTo} ${periodText}`;
    const packBranchesText = (pack.branches ?? [])
      .map((b) => `${b.label} ${b.description}`)
      .join(' ');
    const searchTitleNorm = normalizeSearchText(`${pack.title} ${pack.shortTitle ?? ''}`);
    const searchFullNorm = normalizeSearchText(
      `${pack.title} ${pack.shortTitle ?? ''} ${pack.description} ${packBranchesText} ${yearsText} кампания фронт`,
    );
    const semantics = buildSearchSemantics(searchTitleNorm, searchFullNorm);
    byCategory.campaigns.push({
      id: `campaign:${pack.id}`,
      category: 'campaigns',
      title: pack.title,
      subtitle: pack.description,
      meta: `${periodText} · ${pack.branchIds.length} веток`,
      targetId: pack.id,
      yearSort: pack.yearFrom,
      searchTitleNorm,
      searchFullNorm,
      yearsText,
      ...semantics,
    });
  }

  for (const ev of events) {
    const branchLabel = branchLabelById.get(ev.task) ?? ev.task;
    const yearsText = `${ev.startYear} ${ev.endYear} ${ev.period}`;
    const figuresText = (ev.keyFigures ?? []).join(' ');
    const tagsText = [...(ev.syncTags ?? []), ...(ev.referenceTags ?? [])].join(' ');
    const bodyText = [
      ev.details,
      (ev.prerequisites ?? []).join(' '),
      ev.outcome,
      ev.outcomesByScope?.russia,
      ev.outcomesByScope?.world,
      tagsText,
    ]
      .filter(Boolean)
      .join(' ');

    const searchTitleNorm = normalizeSearchText(ev.title);
    const headerNorm = normalizeSearchText(
      `${ev.title} ${ev.subtitle} ${branchLabel} ${ev.region} ${ev.ruler} ${figuresText} ${yearsText}`,
    );
    const searchBodyNorm = normalizeSearchText(bodyText);
    const searchFullNorm = searchBodyNorm ? `${headerNorm} ${searchBodyNorm}` : headerNorm;
    const semantics = buildSearchSemantics(searchTitleNorm, searchFullNorm);

    byCategory.events.push({
      id: `event:${ev.id}`,
      category: 'events',
      title: ev.title,
      subtitle: ev.subtitle || branchLabel,
      meta: `${ev.period} · ${branchLabel}`,
      targetId: ev.id,
      yearSort: ev.startYear,
      searchTitleNorm,
      searchFullNorm,
      searchBodyNorm,
      yearsText,
      ...semantics,
    });
  }

  personDossiers.forEach((dossier) => {
    const minY = dossier.yearRange?.min;
    const maxY = dossier.yearRange?.max;
    const spanText = minY && maxY ? `${minY}–${maxY}` : '';
    const yearsText = `${minY ?? ''} ${maxY ?? ''} ${spanText}`;
    const roleHint =
      dossier.bioCard?.subtitle ||
      (dossier.rulers.length > 0
        ? `Эпоха: ${dossier.rulers.slice(0, 2).map((r) => r.shortRuler).join(', ')}`
        : 'Исторический деятель');
    const variantsText = (dossier.variants ?? []).join(' ');
    const searchTitleNorm = normalizeSearchText(`${dossier.displayName} ${dossier.key} ${variantsText}`);
    const searchFullNorm = normalizeSearchText(
      `${dossier.displayName} ${variantsText} ${roleHint} ${yearsText}`,
    );
    const semantics = buildSearchSemantics(searchTitleNorm, searchFullNorm);

    byCategory.people.push({
      id: `person:${dossier.key}`,
      category: 'people',
      title: dossier.displayName,
      subtitle: roleHint,
      meta: `${spanText ? `${spanText} · ` : ''}${dossier.events.length} соб.`,
      targetId: dossier.key,
      yearSort: minY || 0,
      searchTitleNorm,
      searchFullNorm,
      yearsText,
      ...semantics,
    });
  });

  const items: CommandSearchItem[] = [
    ...byCategory.eras,
    ...byCategory.rulers,
    ...byCategory.campaigns,
    ...byCategory.events,
    ...byCategory.people,
  ];

  return { items, byCategory };
}

interface PreparedQueryToken {
  raw: string;
  stem: string;
  variants: string[];
}

function doesTokenMatchItem(
  token: PreparedQueryToken,
  item: CommandSearchItem,
  allowFuzzy: boolean,
): { matched: boolean; inTitle: boolean; fuzzyPenalty: number } {
  // 1. Прямое или синонимичное вхождение в заголовок
  for (let v = 0; v < token.variants.length; v += 1) {
    const variant = token.variants[v];
    if (item.searchTitleNorm.includes(variant) || item.titleStems?.has(variant)) {
      return { matched: true, inTitle: true, fuzzyPenalty: 0 };
    }
  }

  // 2. Прямое или синонимичное/морфологическое вхождение во весь текст
  if (item.fullStems?.has(token.stem) || item.searchFullNorm.includes(token.raw)) {
    return { matched: true, inTitle: false, fuzzyPenalty: 0 };
  }

  for (let v = 0; v < token.variants.length; v += 1) {
    const variant = token.variants[v];
    if (item.fullStems?.has(variant) || item.searchFullNorm.includes(variant)) {
      return { matched: true, inTitle: false, fuzzyPenalty: 0 };
    }
  }

  // 3. Фаззи-матчинг (Дамерау–Левенштейн) только как фолбэк для опечаток в словах >= 5 букв
  if (allowFuzzy && token.raw.length >= 5 && item.uniqueWords) {
    const maxDist = token.raw.length >= 8 ? 2 : 1;
    const words = item.uniqueWords;
    for (let i = 0; i < words.length; i += 1) {
      if (damerauLevenshteinWithin(token.raw, words[i], maxDist)) {
        const inTitle = item.searchTitleNorm.includes(words[i]);
        return { matched: true, inTitle, fuzzyPenalty: 14 };
      }
    }
  }

  return { matched: false, inTitle: false, fuzzyPenalty: 0 };
}

function scoreCommandItem(
  item: CommandSearchItem,
  tokens: PreparedQueryToken[],
  normQuery: string,
  phraseAliases: string[],
  allowFuzzy: boolean,
): number {
  let titleHits = 0;
  let bodyMatches = 0;
  let totalPenalty = 0;

  // Многословные исторические синонимы («золотая орда» ↔ «улус джучи»)
  let matchedByPhraseAlias = false;
  if (phraseAliases.length > 0) {
    for (let i = 0; i < phraseAliases.length; i += 1) {
      const alias = phraseAliases[i];
      if (item.searchFullNorm.includes(alias)) {
        matchedByPhraseAlias = true;
        if (item.searchTitleNorm.includes(alias)) titleHits += tokens.length;
        break;
      }
    }
  }

  if (!matchedByPhraseAlias) {
    for (let i = 0; i < tokens.length; i += 1) {
      const res = doesTokenMatchItem(tokens[i], item, allowFuzzy);
      if (!res.matched) {
        return 0;
      }
      if (res.inTitle) titleHits += 1;
      else bodyMatches += 1;
      totalPenalty += res.fuzzyPenalty;
    }
  }

  let score = 0;

  if (item.searchTitleNorm === normQuery) {
    score += 140;
  } else if (item.searchTitleNorm.startsWith(normQuery)) {
    score += 105;
  } else if (item.searchTitleNorm.includes(normQuery)) {
    score += 75;
  } else if (matchedByPhraseAlias) {
    score += 60;
  }

  if (/^\d{3,4}$/.test(normQuery) && item.yearsText.includes(normQuery)) {
    score += 65;
  }

  score += titleHits * 24 + bodyMatches * 10 - totalPenalty;

  return Math.max(1, score);
}

export function searchCommandIndex(
  index: CommandSearchIndex,
  rawQuery: string,
  options?: {
    limitPerGroup?: number;
    categoryFilter?: CommandSearchCategory | 'all';
  },
): CommandSearchGroup[] {
  const limitPerGroup = options?.limitPerGroup ?? 6;
  const categoryFilter = options?.categoryFilter ?? 'all';
  const normQuery = normalizeSearchText(rawQuery);
  const categories =
    categoryFilter === 'all' ? CATEGORY_ORDER : [categoryFilter];

  if (!normQuery) {
    const groups: CommandSearchGroup[] = [];
    for (const cat of categories) {
      const pool = index.byCategory[cat];
      if (!pool || pool.length === 0) continue;
      if (categoryFilter === 'all' && (cat === 'events' || cat === 'people')) {
        continue;
      }
      groups.push({
        category: cat,
        label: COMMAND_SEARCH_CATEGORY_LABELS[cat],
        items: pool.slice(0, limitPerGroup),
        totalMatches: pool.length,
      });
    }
    return groups;
  }

  const rawTokens = tokenizeSearchText(normQuery);
  const preparedTokens: PreparedQueryToken[] = rawTokens.map((t) => ({
    raw: t,
    stem: stemRussianToken(t),
    variants: expandQueryTokenVariants(t),
  }));
  const phraseAliases = rawTokens.length > 1 ? expandPhraseSynonymVariants(normQuery) : [];

  const runSearchPass = (allowFuzzy: boolean): CommandSearchGroup[] => {
    const groups: CommandSearchGroup[] = [];
    for (const cat of categories) {
      const pool = index.byCategory[cat];
      if (!pool || pool.length === 0) continue;

      const scored: Array<{ item: CommandSearchItem; score: number }> = [];
      for (let i = 0; i < pool.length; i += 1) {
        const item = pool[i];
        const s = scoreCommandItem(item, preparedTokens, normQuery, phraseAliases, allowFuzzy);
        if (s > 0) {
          scored.push({ item, score: s });
        }
      }

      if (scored.length === 0) continue;

      scored.sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return a.item.yearSort - b.item.yearSort;
      });

      groups.push({
        category: cat,
        label: COMMAND_SEARCH_CATEGORY_LABELS[cat],
        items: scored.slice(0, limitPerGroup).map((x) => x.item),
        totalMatches: scored.length,
      });
    }
    return groups;
  };

  // Сначала точный/морфологический проход; при 0 результатах включаем фаззи-поиск по опечаткам
  const strictGroups = runSearchPass(false);
  if (strictGroups.length > 0) return strictGroups;
  return runSearchPass(true);
}
