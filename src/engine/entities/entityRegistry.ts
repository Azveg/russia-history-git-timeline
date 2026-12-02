import type {
  EntityRegistriesBundle,
  MacroRegionId,
  PersonEntityLifeYears,
  PersonEntityRecord,
  PersonEntityRegistryFile,
  PersonParticipationRole,
  PlaceEntityRecord,
  PlaceEntityRegistryFile,
  PlaceHistoricalName,
} from '../../types/timeline';

export const VALID_PERSON_PARTICIPATION_ROLES: readonly PersonParticipationRole[] = [
  'ruler',
  'statesman',
  'military',
  'diplomat',
  'writer',
  'scientist',
  'artist',
  'architect',
  'physician',
  'thinker',
  'cleric',
  'explorer',
  'public_figure',
] as const;

export const VALID_PERSON_PARTICIPATION_ROLE_SET = new Set<string>(
  VALID_PERSON_PARTICIPATION_ROLES,
);

export const VALID_PLACE_MACRO_REGIONS: readonly Exclude<MacroRegionId, 'all' | 'unknown'>[] = [
  'rus_center',
  'rus_north_west',
  'rus_south_caucasus',
  'rus_volga_ural',
  'rus_siberia_fareast',
  'europe',
  'asia_east',
  'middle_east_africa',
  'americas_global',
] as const;

export const VALID_PLACE_MACRO_REGION_SET = new Set<string>(VALID_PLACE_MACRO_REGIONS);

const WIKIDATA_QID_RE = /^Q[1-9]\d*$/;
const PERSON_ENTITY_ID_RE = /^person-[a-z0-9-]+$/;
const PLACE_ENTITY_ID_RE = /^place-[a-z0-9-]+$/;

const ENTITY_PERSON_TITLE_PREFIXES = new Set([
  'князь',
  'великий',
  'великая',
  'княгиня',
  'царь',
  'царица',
  'царевич',
  'царевна',
  'император',
  'императрица',
  'король',
  'королева',
  'герцог',
  'принц',
  'граф',
  'графиня',
  'барон',
  'баронесса',
  'боярин',
  'боярыня',
  'дьяк',
  'старец',
  'протопоп',
  'митрополит',
  'патриарх',
  'архиепископ',
  'епископ',
  'кардинал',
  'папа',
  'султан',
  'хан',
  'шах',
  'гетман',
  'атаман',
  'дож',
  'генерал',
  'генерал-фельдмаршал',
  'фельдмаршал',
  'адмирал',
  'вице-адмирал',
  'маршал',
  'канцлер',
  'академик',
  'профессор',
  'доктор',
  'преподобный',
  'святой',
  'святитель',
]);

export interface CompiledPersonRegistry {
  entities: PersonEntityRecord[];
  byId: Map<string, PersonEntityRecord>;
  byCanonicalKey: Map<string, PersonEntityRecord>;
  byNormalizedAlias: Map<string, PersonEntityRecord>;
  byWikidataId: Map<string, PersonEntityRecord>;
}

export interface CompiledPlaceMatcher {
  place: PlaceEntityRecord;
  pattern: RegExp;
}

export interface CompiledPlaceRegistry {
  entities: PlaceEntityRecord[];
  byId: Map<string, PlaceEntityRecord>;
  byNormalizedAlias: Map<string, PlaceEntityRecord>;
  byWikidataId: Map<string, PlaceEntityRecord>;
  matchers: CompiledPlaceMatcher[];
}

export interface ActiveEntityRegistries {
  persons: CompiledPersonRegistry | null;
  places: CompiledPlaceRegistry | null;
  rawBundle: EntityRegistriesBundle;
}

let activeRegistries: ActiveEntityRegistries = {
  persons: null,
  places: null,
  rawBundle: { persons: null, places: null },
};

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function normalizeEntityAliasText(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/[«»"'`]/g, ' ')
    .replace(/ё/g, 'е')
    .replace(/Ё/g, 'Е')
    .toLowerCase()
    .replace(/\s*\.\s*/g, '. ')
    .replace(/([а-яa-z])\.([а-яa-z])\./gi, '$1. $2.')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizePersonAliasForLookup(raw: string): string {
  const base = normalizeEntityAliasText(raw);
  if (!base) return '';
  const tokens = base.split(' ').filter(Boolean);
  while (tokens.length > 1 && ENTITY_PERSON_TITLE_PREFIXES.has(tokens[0])) {
    tokens.shift();
  }
  return tokens.join(' ').trim();
}

export function normalizePlaceAliasForLookup(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/[«»"'`]/g, ' ')
    .replace(/ё/g, 'е')
    .replace(/Ё/g, 'Е')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function expandRussianPlaceInflections(normalizedAlias: string): string[] {
  const forms = new Set<string>([normalizedAlias]);
  const words = normalizedAlias.split(' ').filter(Boolean);
  if (words.length === 0) return [];

  // Для однословных и финального слова топонимов добавляем безопасные падежные окончания
  // с обязательной границей слова справа, чтобы исключить ложные срабатывания (Вена != Венеция).
  const lastWord = words[words.length - 1];
  if (lastWord.length < 3 || !/^[а-я-]+$/i.test(lastWord)) {
    return Array.from(forms);
  }

  const prefix = words.length > 1 ? `${words.slice(0, -1).join(' ')} ` : '';
  const addEndings = (stem: string, endings: string[]) => {
    for (const ending of endings) {
      forms.add(`${prefix}${stem}${ending}`);
    }
  };

  if (lastWord.endsWith('ия') && lastWord.length >= 4) {
    addEndings(lastWord.slice(0, -2), ['ии', 'ию', 'ией']);
  } else if (lastWord.endsWith('а') && lastWord.length >= 4) {
    addEndings(lastWord.slice(0, -1), ['ы', 'и', 'е', 'у', 'ой', 'ей']);
  } else if (lastWord.endsWith('я') && lastWord.length >= 4) {
    addEndings(lastWord.slice(0, -1), ['и', 'е', 'ю', 'ей']);
  } else if (lastWord.endsWith('ь') && lastWord.length >= 4) {
    addEndings(lastWord.slice(0, -1), ['и', 'ью']);
  } else if (lastWord.endsWith('й') && lastWord.length >= 4) {
    addEndings(lastWord.slice(0, -1), ['я', 'ю', 'е', 'ем']);
  } else if (lastWord.endsWith('е') && lastWord.length >= 5) {
    addEndings(lastWord.slice(0, -1), ['я', 'ю', 'ем']);
  } else if (/[бвгджзклмнпрстфхцчшщ]$/.test(lastWord) && lastWord.length >= 3) {
    addEndings(lastWord, ['а', 'у', 'е', 'ом']);
  }

  return Array.from(forms);
}

export function sanitizePersonEntityRegistryFile(raw: unknown): PersonEntityRegistryFile | null {
  if (!isPlainRecord(raw) || raw.entityType !== 'persons' || !Array.isArray(raw.entities)) {
    return null;
  }

  const entities: PersonEntityRecord[] = [];
  const seenIds = new Set<string>();

  for (const item of raw.entities) {
    if (!isPlainRecord(item)) continue;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const canonicalKey = typeof item.canonicalKey === 'string' ? item.canonicalKey.trim() : '';
    const displayName = typeof item.displayName === 'string' ? item.displayName.trim() : '';
    if (!id || !PERSON_ENTITY_ID_RE.test(id) || seenIds.has(id) || !canonicalKey || !displayName) {
      continue;
    }

    const aliases = Array.isArray(item.aliases)
      ? Array.from(
          new Set(
            item.aliases
              .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
              .map((a) => a.trim()),
          ),
        )
      : [];

    const roles = Array.isArray(item.roles)
      ? (Array.from(
          new Set(
            item.roles.filter(
              (r): r is PersonParticipationRole =>
                typeof r === 'string' && VALID_PERSON_PARTICIPATION_ROLE_SET.has(r),
            ),
          ),
        ) as PersonParticipationRole[])
      : [];

    const wikidataId =
      typeof item.wikidataId === 'string' && WIKIDATA_QID_RE.test(item.wikidataId.trim())
        ? item.wikidataId.trim()
        : undefined;

    let lifeYears: PersonEntityLifeYears | undefined;
    if (isPlainRecord(item.lifeYears)) {
      const birth =
        typeof item.lifeYears.birth === 'number' && Number.isFinite(item.lifeYears.birth)
          ? Math.round(item.lifeYears.birth)
          : undefined;
      const death =
        typeof item.lifeYears.death === 'number' && Number.isFinite(item.lifeYears.death)
          ? Math.round(item.lifeYears.death)
          : undefined;
      const circa = item.lifeYears.circa === true ? true : undefined;
      if (birth !== undefined || death !== undefined) {
        lifeYears = {
          ...(birth !== undefined ? { birth } : {}),
          ...(death !== undefined ? { death } : {}),
          ...(circa ? { circa } : {}),
        };
      }
    }

    const description =
      typeof item.description === 'string' && item.description.trim().length > 0
        ? item.description.trim()
        : undefined;

    seenIds.add(id);
    entities.push({
      id,
      canonicalKey,
      displayName,
      aliases,
      ...(wikidataId ? { wikidataId } : {}),
      ...(lifeYears ? { lifeYears } : {}),
      roles,
      ...(description ? { description } : {}),
    });
  }

  return {
    schemaVersion: typeof raw.schemaVersion === 'string' && raw.schemaVersion.trim() ? raw.schemaVersion.trim() : '1.0.0',
    entityType: 'persons',
    ...(typeof raw.updatedAt === 'string' && raw.updatedAt.trim() ? { updatedAt: raw.updatedAt.trim() } : {}),
    entities,
  };
}

export function sanitizePlaceEntityRegistryFile(raw: unknown): PlaceEntityRegistryFile | null {
  if (!isPlainRecord(raw) || raw.entityType !== 'places' || !Array.isArray(raw.entities)) {
    return null;
  }

  const entities: PlaceEntityRecord[] = [];
  const seenIds = new Set<string>();

  for (const item of raw.entities) {
    if (!isPlainRecord(item)) continue;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    const macroRegion = typeof item.macroRegion === 'string' ? item.macroRegion.trim() : '';
    if (
      !id ||
      !PLACE_ENTITY_ID_RE.test(id) ||
      seenIds.has(id) ||
      !name ||
      !VALID_PLACE_MACRO_REGION_SET.has(macroRegion)
    ) {
      continue;
    }

    if (
      !Array.isArray(item.coordinates) ||
      item.coordinates.length !== 2 ||
      typeof item.coordinates[0] !== 'number' ||
      typeof item.coordinates[1] !== 'number' ||
      !Number.isFinite(item.coordinates[0]) ||
      !Number.isFinite(item.coordinates[1]) ||
      item.coordinates[0] < -180 ||
      item.coordinates[0] > 180 ||
      item.coordinates[1] < -90 ||
      item.coordinates[1] > 90
    ) {
      continue;
    }

    const aliases = Array.isArray(item.aliases)
      ? Array.from(
          new Set(
            item.aliases
              .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
              .map((a) => a.trim()),
          ),
        )
      : [];

    const historicalNames: PlaceHistoricalName[] | undefined = Array.isArray(item.historicalNames)
      ? item.historicalNames
          .filter((hn): hn is Record<string, unknown> => isPlainRecord(hn) && typeof hn.name === 'string' && hn.name.trim().length > 0)
          .map((hn) => ({
            name: (hn.name as string).trim(),
            ...(typeof hn.fromYear === 'number' && Number.isFinite(hn.fromYear)
              ? { fromYear: Math.round(hn.fromYear) }
              : {}),
            ...(typeof hn.toYear === 'number' && Number.isFinite(hn.toYear)
              ? { toYear: Math.round(hn.toYear) }
              : {}),
          }))
      : undefined;

    const wikidataId =
      typeof item.wikidataId === 'string' && WIKIDATA_QID_RE.test(item.wikidataId.trim())
        ? item.wikidataId.trim()
        : undefined;

    seenIds.add(id);
    entities.push({
      id,
      name,
      ...(wikidataId ? { wikidataId } : {}),
      coordinates: [item.coordinates[0], item.coordinates[1]],
      macroRegion: macroRegion as Exclude<MacroRegionId, 'all' | 'unknown'>,
      aliases,
      ...(historicalNames && historicalNames.length > 0 ? { historicalNames } : {}),
    });
  }

  return {
    schemaVersion: typeof raw.schemaVersion === 'string' && raw.schemaVersion.trim() ? raw.schemaVersion.trim() : '1.0.0',
    entityType: 'places',
    ...(typeof raw.updatedAt === 'string' && raw.updatedAt.trim() ? { updatedAt: raw.updatedAt.trim() } : {}),
    entities,
  };
}

export function compilePersonRegistry(
  file: PersonEntityRegistryFile | null | undefined,
): CompiledPersonRegistry | null {
  if (!file || !Array.isArray(file.entities)) return null;

  const byId = new Map<string, PersonEntityRecord>();
  const byCanonicalKey = new Map<string, PersonEntityRecord>();
  const byNormalizedAlias = new Map<string, PersonEntityRecord>();
  const byWikidataId = new Map<string, PersonEntityRecord>();

  for (const entity of file.entities) {
    byId.set(entity.id, entity);
    byCanonicalKey.set(entity.canonicalKey, entity);
    if (entity.wikidataId) {
      byWikidataId.set(entity.wikidataId, entity);
    }

    const allLabels = [entity.displayName, ...entity.aliases];
    for (const label of allLabels) {
      const fullNorm = normalizeEntityAliasText(label);
      const strippedNorm = normalizePersonAliasForLookup(label);
      if (fullNorm && !byNormalizedAlias.has(fullNorm)) {
        byNormalizedAlias.set(fullNorm, entity);
      }
      if (strippedNorm && !byNormalizedAlias.has(strippedNorm)) {
        byNormalizedAlias.set(strippedNorm, entity);
      }
    }
  }

  return {
    entities: file.entities,
    byId,
    byCanonicalKey,
    byNormalizedAlias,
    byWikidataId,
  };
}

export function compilePlaceRegistry(
  file: PlaceEntityRegistryFile | null | undefined,
): CompiledPlaceRegistry | null {
  if (!file || !Array.isArray(file.entities)) return null;

  const byId = new Map<string, PlaceEntityRecord>();
  const byNormalizedAlias = new Map<string, PlaceEntityRecord>();
  const byWikidataId = new Map<string, PlaceEntityRecord>();
  const matchers: CompiledPlaceMatcher[] = [];

  for (const entity of file.entities) {
    byId.set(entity.id, entity);
    if (entity.wikidataId) {
      byWikidataId.set(entity.wikidataId, entity);
    }

    const rawAliases = [
      entity.name,
      ...entity.aliases,
      ...(entity.historicalNames?.map((hn) => hn.name) ?? []),
    ];

    const expandedForms = new Set<string>();
    for (const rawAlias of rawAliases) {
      const norm = normalizePlaceAliasForLookup(rawAlias);
      if (!norm) continue;
      if (!byNormalizedAlias.has(norm)) {
        byNormalizedAlias.set(norm, entity);
      }
      for (const form of expandRussianPlaceInflections(norm)) {
        expandedForms.add(form);
      }
    }

    if (expandedForms.size > 0) {
      const sortedForms = Array.from(expandedForms).sort((a, b) => b.length - a.length);
      const patternSource = sortedForms.map(escapeRegExp).join('|');
      matchers.push({
        place: entity,
        pattern: new RegExp(
          `(?:^|[^\\p{L}\\p{M}])(?:${patternSource})(?=$|[^\\p{L}\\p{M}])`,
          'iu',
        ),
      });
    }
  }

  return {
    entities: file.entities,
    byId,
    byNormalizedAlias,
    byWikidataId,
    matchers,
  };
}

export function registerEntityRegistries(
  bundle: EntityRegistriesBundle | null | undefined,
): void {
  if (!bundle) {
    resetEntityRegistries();
    return;
  }
  const personsFile = bundle.persons ? sanitizePersonEntityRegistryFile(bundle.persons) : null;
  const placesFile = bundle.places ? sanitizePlaceEntityRegistryFile(bundle.places) : null;
  activeRegistries = {
    persons: compilePersonRegistry(personsFile),
    places: compilePlaceRegistry(placesFile),
    rawBundle: {
      persons: personsFile,
      places: placesFile,
    },
  };
}

export function getActiveEntityRegistries(): ActiveEntityRegistries {
  return activeRegistries;
}

export function resetEntityRegistries(): void {
  activeRegistries = {
    persons: null,
    places: null,
    rawBundle: { persons: null, places: null },
  };
}

export function findPersonEntityByRaw(
  rawName: string,
  registry?: CompiledPersonRegistry | null,
): PersonEntityRecord | null {
  const effective = registry === undefined ? activeRegistries.persons : registry;
  if (!effective || !rawName) return null;

  const fullNorm = normalizeEntityAliasText(rawName);
  if (fullNorm) {
    const directHit = effective.byNormalizedAlias.get(fullNorm);
    if (directHit) return directHit;
  }

  const strippedNorm = normalizePersonAliasForLookup(rawName);
  if (strippedNorm) {
    const strippedHit = effective.byNormalizedAlias.get(strippedNorm);
    if (strippedHit) return strippedHit;
  }

  return null;
}

export function findPersonEntityByKey(
  key: string,
  registry?: CompiledPersonRegistry | null,
): PersonEntityRecord | null {
  const effective = registry === undefined ? activeRegistries.persons : registry;
  if (!effective || !key) return null;
  return effective.byCanonicalKey.get(key) ?? effective.byId.get(key) ?? null;
}

export function findPersonEntityById(
  id: string,
  registry?: CompiledPersonRegistry | null,
): PersonEntityRecord | null {
  const effective = registry === undefined ? activeRegistries.persons : registry;
  if (!effective || !id) return null;
  return effective.byId.get(id) ?? null;
}

export function resolvePlaceById(
  placeId: string,
  registry?: CompiledPlaceRegistry | null,
): PlaceEntityRecord | null {
  const effective = registry === undefined ? activeRegistries.places : registry;
  if (!effective || !placeId) return null;
  return effective.byId.get(placeId) ?? null;
}

export function resolvePlaceEntitiesFromRegionText(
  rawRegion: string,
  registry?: CompiledPlaceRegistry | null,
): PlaceEntityRecord[] {
  const effective = registry === undefined ? activeRegistries.places : registry;
  if (!effective || !rawRegion) return [];

  const normalized = normalizePlaceAliasForLookup(rawRegion);
  if (!normalized) return [];

  const matched: PlaceEntityRecord[] = [];
  const seenIds = new Set<string>();

  const exactHit = effective.byNormalizedAlias.get(normalized);
  if (exactHit) {
    seenIds.add(exactHit.id);
    matched.push(exactHit);
  }

  for (let i = 0; i < effective.matchers.length; i += 1) {
    const { place, pattern } = effective.matchers[i];
    if (seenIds.has(place.id)) continue;
    if (pattern.test(normalized)) {
      seenIds.add(place.id);
      matched.push(place);
    }
  }

  return matched;
}

export function getPlaceHistoricalNameForYear(
  place: PlaceEntityRecord,
  year: number,
): string {
  if (!place.historicalNames || place.historicalNames.length === 0 || !Number.isFinite(year)) {
    return place.name;
  }
  for (const entry of place.historicalNames) {
    const afterStart = entry.fromYear === undefined || year >= entry.fromYear;
    const beforeEnd = entry.toYear === undefined || year <= entry.toYear;
    if (afterStart && beforeEnd) {
      return entry.name;
    }
  }
  return place.name;
}
