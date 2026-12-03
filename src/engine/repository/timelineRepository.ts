import type {
  BranchDefinition,
  BranchFile,
  CampaignPackRegistryEntry,
  DetailScope,
  EntityRegistriesBundle,
  HistoriographyDebateEntry,
  ModulesIndexFile,
  MountedFileMeta,
  OperationBelligerent,
  OperationProfile,
  OutcomeByScope,
  PrimaryExcerpt,
  RulerPeriod,
  RulersFile,
  SourceEntry,
  SourceEntryType,
  SyncManifest,
  TimelineDataFile,
  TimelineNode,
} from '../../types/timeline';
import {
  sanitizePersonEntityRegistryFile,
  sanitizePlaceEntityRegistryFile,
} from '../entities/entityRegistry.ts';
import { parseKeyFiguresList } from '../nlp/personExtractor.ts';
import type { TimelinePrebuiltSnapshot } from '../worker/engineSerialization.ts';
import {
  getCachedBuildMeta,
  getCachedModulesBatch,
  isIndexedDbCacheAvailable,
  pruneObsoleteIdbCache,
  putCachedBuildMeta,
  putCachedModulesBatch,
} from './idbModuleCache.ts';

export function getGitHash(idStr: string): string {
  let hash = 2166136261;
  for (let i = 0; i < idStr.length; i++) {
    hash ^= idStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(7, '0').slice(0, 7);
}

const FALLBACK_BRANCH_COLORS = [
  '#38bdf8',
  '#34d399',
  '#a78bfa',
  '#fb923c',
  '#f472b6',
  '#2dd4bf',
  '#60a5fa',
  '#facc15',
] as const;

export function pickFallbackBranchColor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_BRANCH_COLORS[hash % FALLBACK_BRANCH_COLORS.length];
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

export const SAFE_HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
export const SAFE_BADGE_CLASS_RE = /^[a-zA-Z0-9_\-\s/:.%]+$/;

export function sanitizeBranchDefinition(
  raw: unknown,
  fallbackPath: string,
  defaults?: { detailScope?: DetailScope; campaignPackId?: string },
): BranchDefinition | null {
  if (!isPlainRecord(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id) return null;

  const rawLabel = typeof raw.label === 'string' ? raw.label.trim() : '';
  const rawShort = typeof raw.short === 'string' ? raw.short.trim() : '';
  const label = rawLabel || rawShort || id;
  const short = rawShort || id.toLowerCase();
  const gitName =
    typeof raw.gitName === 'string' && raw.gitName.trim()
      ? raw.gitName.trim()
      : `branch/${short.toLowerCase().replace(/\s+/g, '-')}`;
  const description = typeof raw.description === 'string' ? raw.description.trim() : '';
  const rawColor = typeof raw.color === 'string' ? raw.color.trim() : '';
  const color = SAFE_HEX_COLOR_RE.test(rawColor)
    ? rawColor
    : pickFallbackBranchColor(id);
  const rawBadgeClass = typeof raw.badgeClass === 'string' ? raw.badgeClass.trim() : '';
  const badgeClass =
    rawBadgeClass && SAFE_BADGE_CLASS_RE.test(rawBadgeClass)
      ? rawBadgeClass
      : 'text-slate-300 border-slate-500/40 bg-slate-500/10';
  const parentBranchId =
    typeof raw.parentBranchId === 'string' && raw.parentBranchId.trim() && raw.parentBranchId.trim() !== id
      ? raw.parentBranchId.trim()
      : undefined;

  const validCategory =
    raw.category === 'rulers' ||
    raw.category === 'military' ||
    raw.category === 'economy' ||
    raw.category === 'world' ||
    raw.category === 'other'
      ? raw.category
      : undefined;

  const detailScope: DetailScope | undefined =
    raw.detailScope === 'campaign'
      ? 'campaign'
      : raw.detailScope === 'core'
        ? 'core'
        : defaults?.detailScope;

  const campaignPackId =
    typeof raw.campaignPackId === 'string' && raw.campaignPackId.trim()
      ? raw.campaignPackId.trim()
      : defaults?.campaignPackId;

  return {
    id,
    gitName,
    label,
    short,
    category: validCategory,
    sourceFile: typeof raw.sourceFile === 'string' && raw.sourceFile.trim() ? raw.sourceFile.trim() : fallbackPath,
    description,
    color,
    badgeClass,
    isMilitary: Boolean(raw.isMilitary),
    alwaysTrunk: raw.alwaysTrunk === true ? true : undefined,
    parentBranchId,
    isGroup: raw.isGroup === true ? true : undefined,
    defaultEnabled: raw.defaultEnabled === false ? false : raw.defaultEnabled === true ? true : undefined,
    defaultCollapsedOnTimeline: raw.defaultCollapsedOnTimeline === true ? true : undefined,
    ...(detailScope ? { detailScope } : {}),
    ...(campaignPackId ? { campaignPackId } : {}),
  };
}

const VALID_SOURCE_TYPES = new Set<SourceEntryType>([
  'primary',
  'document',
  'historiography',
  'reference',
]);

function sanitizeSourcesList(raw: unknown): SourceEntry[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const result: SourceEntry[] = [];
  const seenCitations = new Set<string>();

  for (const item of raw) {
    if (!isPlainRecord(item)) continue;
    const rawType = typeof item.type === 'string' ? item.type.trim() : '';
    const citation = typeof item.citation === 'string' ? item.citation.trim() : '';
    if (!citation) continue;

    const dedupKey = citation.toLowerCase();
    if (seenCitations.has(dedupKey)) continue;
    seenCitations.add(dedupKey);

    const type: SourceEntryType = VALID_SOURCE_TYPES.has(rawType as SourceEntryType)
      ? (rawType as SourceEntryType)
      : 'historiography';
    const note =
      typeof item.note === 'string' && item.note.trim().length > 0 ? item.note.trim() : undefined;
    const rawUrl =
      typeof item.url === 'string' && /^https:\/\/\S+$/i.test(item.url.trim())
        ? item.url.trim()
        : undefined;

    result.push({
      type,
      citation,
      ...(note ? { note } : {}),
      ...(rawUrl ? { url: rawUrl } : {}),
    });
  }

  return result.length > 0 ? result : undefined;
}

export function sanitizeTimelineNode(raw: unknown, fallbackTask?: string): TimelineNode | null {
  if (!isPlainRecord(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  const rawTask = typeof raw.task === 'string' ? raw.task.trim() : '';
  const task = rawTask || fallbackTask || '';

  const hasPeriod = typeof raw.period === 'string' && raw.period.trim().length > 0;
  const hasStartYear = typeof raw.startYear === 'number' && Number.isFinite(raw.startYear);

  if (!id || !title || !task || (!hasPeriod && !hasStartYear)) {
    return null;
  }

  const period = hasPeriod
    ? (raw.period as string).trim()
    : typeof raw.endYear === 'number' && Number.isFinite(raw.endYear) && raw.endYear !== raw.startYear
      ? `${raw.startYear}–${raw.endYear}`
      : `${raw.startYear}`;

  const subEvents = Array.isArray(raw.subEvents)
    ? raw.subEvents
        .filter((se): se is Record<string, unknown> => isPlainRecord(se) && typeof se.title === 'string')
        .map((se) => {
          const cleanTitle = (se.title as string).trim();
          const textVal =
            typeof se.text === 'string' && se.text.trim()
              ? se.text.trim()
              : typeof se.description === 'string'
                ? se.description.trim()
                : '';
          let yearVal: number | string | undefined =
            typeof se.year === 'number' || (typeof se.year === 'string' && se.year.trim().length > 0)
              ? se.year
              : typeof se.dateLabel === 'string' && se.dateLabel.trim().length > 0
                ? se.dateLabel.trim()
                : undefined;

          if (yearVal === undefined) {
            const parenMatch = cleanTitle.match(/\(([^)]*\b\d{3,4}\b[^)]*)\)/);
            if (parenMatch) {
              yearVal = parenMatch[1].trim();
            } else {
              const yearMatch = cleanTitle.match(/\b(\d{3,4})\b/);
              if (yearMatch) {
                yearVal = Number(yearMatch[1]);
              } else if (hasStartYear) {
                yearVal = raw.startYear as number;
              }
            }
          }

          return {
            year: yearVal,
            dateLabel: typeof se.dateLabel === 'string' ? se.dateLabel : undefined,
            title: cleanTitle,
            text: textVal,
            description: typeof se.description === 'string' ? se.description : undefined,
          };
        })
    : undefined;

  const linksTo = Array.isArray(raw.linksTo)
    ? raw.linksTo
        .filter(
          (lnk): lnk is Record<string, unknown> =>
            isPlainRecord(lnk) && typeof lnk.targetId === 'string' && lnk.targetId.trim().length > 0,
        )
        .map((lnk) => ({
          targetId: (lnk.targetId as string).trim(),
          type: typeof lnk.type === 'string' ? lnk.type : 'sync_context',
          label: typeof lnk.label === 'string' ? lnk.label : 'Связанное событие',
        }))
    : undefined;

  const syncTags = Array.isArray(raw.syncTags)
    ? raw.syncTags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : undefined;

  const referenceTags = Array.isArray(raw.referenceTags)
    ? raw.referenceTags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
    : undefined;

  const prerequisites: string | string[] | undefined = Array.isArray(raw.prerequisites)
    ? raw.prerequisites
        .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        .map((item) => item.trim())
    : typeof raw.prerequisites === 'string' && raw.prerequisites.trim().length > 0
      ? raw.prerequisites.trim()
      : undefined;

  const outcome =
    typeof raw.outcome === 'string' && raw.outcome.trim().length > 0 ? raw.outcome.trim() : undefined;

  const rawOutcomesByScope = isPlainRecord(raw.outcomesByScope) ? raw.outcomesByScope : null;
  let outcomesByScope: OutcomeByScope | undefined;
  if (rawOutcomesByScope) {
    const russiaOutcome =
      typeof rawOutcomesByScope.russia === 'string' && rawOutcomesByScope.russia.trim().length > 0
        ? rawOutcomesByScope.russia.trim()
        : undefined;
    const worldOutcome =
      typeof rawOutcomesByScope.world === 'string' && rawOutcomesByScope.world.trim().length > 0
        ? rawOutcomesByScope.world.trim()
        : undefined;
    if (russiaOutcome || worldOutcome) {
      outcomesByScope = {
        ...(russiaOutcome ? { russia: russiaOutcome } : {}),
        ...(worldOutcome ? { world: worldOutcome } : {}),
      };
    }
  }

  const keyFigures = parseKeyFiguresList(raw.keyFigures);
  const personIds = Array.isArray(raw.personIds)
    ? Array.from(
        new Set(
          raw.personIds
            .filter((idVal): idVal is string => typeof idVal === 'string' && idVal.trim().length > 0)
            .map((idVal) => idVal.trim()),
        ),
      )
    : undefined;
  const placeIds = Array.isArray(raw.placeIds)
    ? Array.from(
        new Set(
          raw.placeIds
            .filter((idVal): idVal is string => typeof idVal === 'string' && idVal.trim().length > 0)
            .map((idVal) => idVal.trim()),
        ),
      )
    : undefined;

  const rawLit = isPlainRecord(raw.literaryProfile) ? raw.literaryProfile : null;
  const literaryProfile = rawLit
    ? {
        genre:
          typeof rawLit.genre === 'string' && rawLit.genre.trim().length > 0
            ? rawLit.genre.trim()
            : undefined,
        movement:
          typeof rawLit.movement === 'string' && rawLit.movement.trim().length > 0
            ? rawLit.movement.trim()
            : undefined,
        themes:
          typeof rawLit.themes === 'string' && rawLit.themes.trim().length > 0
            ? rawLit.themes.trim()
            : undefined,
        publicationFate:
          typeof rawLit.publicationFate === 'string' && rawLit.publicationFate.trim().length > 0
            ? rawLit.publicationFate.trim()
            : undefined,
        culturalImpact:
          typeof rawLit.culturalImpact === 'string' && rawLit.culturalImpact.trim().length > 0
            ? rawLit.culturalImpact.trim()
            : undefined,
        majorWorks: Array.isArray(rawLit.majorWorks)
          ? rawLit.majorWorks.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
          : undefined,
      }
    : undefined;

  const rawOp = isPlainRecord(raw.operationProfile) ? raw.operationProfile : null;
  let operationProfile: OperationProfile | undefined;
  if (rawOp) {
    const belligerents: OperationBelligerent[] = Array.isArray(rawOp.belligerents)
      ? rawOp.belligerents
          .map((item): OperationBelligerent | null => {
            if (!isPlainRecord(item)) return null;
            const side = typeof item.side === 'string' ? item.side.trim() : '';
            if (!side) return null;
            const commanders = Array.isArray(item.commanders)
              ? item.commanders
                  .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
                  .map((c) => c.trim())
              : [];
            const forces =
              typeof item.forces === 'string' && item.forces.trim().length > 0
                ? item.forces.trim()
                : undefined;
            const casualties =
              typeof item.casualties === 'string' && item.casualties.trim().length > 0
                ? item.casualties.trim()
                : undefined;
            return {
              side,
              commanders,
              ...(forces ? { forces } : {}),
              ...(casualties ? { casualties } : {}),
            };
          })
          .filter((b): b is OperationBelligerent => b !== null)
      : [];

    const theater =
      typeof rawOp.theater === 'string' && rawOp.theater.trim().length > 0
        ? rawOp.theater.trim()
        : undefined;
    const rawStrategicObjective =
      typeof rawOp.strategicObjective === 'string'
        ? rawOp.strategicObjective
        : typeof rawOp.strategicGoal === 'string'
          ? rawOp.strategicGoal
          : '';
    const strategicObjective =
      rawStrategicObjective.trim().length > 0 ? rawStrategicObjective.trim() : undefined;
    const rawResultSummary =
      typeof rawOp.resultSummary === 'string'
        ? rawOp.resultSummary
        : typeof rawOp.operationalOutcome === 'string'
          ? rawOp.operationalOutcome
          : '';
    const resultSummary = rawResultSummary.trim().length > 0 ? rawResultSummary.trim() : undefined;
    const turningPoints = Array.isArray(rawOp.turningPoints)
      ? rawOp.turningPoints
          .filter((tp): tp is string => typeof tp === 'string' && tp.trim().length > 0)
          .map((tp) => tp.trim())
      : undefined;
    const historiographyNote =
      typeof rawOp.historiographyNote === 'string' && rawOp.historiographyNote.trim().length > 0
        ? rawOp.historiographyNote.trim()
        : undefined;

    if (
      belligerents.length > 0 ||
      theater ||
      strategicObjective ||
      resultSummary ||
      (turningPoints && turningPoints.length > 0) ||
      historiographyNote
    ) {
      operationProfile = {
        ...(theater ? { theater } : {}),
        ...(strategicObjective ? { strategicObjective } : {}),
        belligerents,
        ...(resultSummary ? { resultSummary } : {}),
        ...(turningPoints && turningPoints.length > 0 ? { turningPoints } : {}),
        ...(historiographyNote ? { historiographyNote } : {}),
      };
    }
  }

  let primaryExcerpt: PrimaryExcerpt | undefined;
  if (isPlainRecord(raw.primaryExcerpt)) {
    const text = typeof raw.primaryExcerpt.text === 'string' ? raw.primaryExcerpt.text.trim() : '';
    const source =
      typeof raw.primaryExcerpt.source === 'string' ? raw.primaryExcerpt.source.trim() : '';
    if (text && source) {
      primaryExcerpt = { text, source };
    }
  }

  let historiographyDebate: HistoriographyDebateEntry[] | undefined;
  if (Array.isArray(raw.historiographyDebate)) {
    const parsedDebate = raw.historiographyDebate
      .map((item): HistoriographyDebateEntry | null => {
        if (!isPlainRecord(item)) return null;
        const view = typeof item.view === 'string' ? item.view.trim() : '';
        const summary = typeof item.summary === 'string' ? item.summary.trim() : '';
        if (!view || !summary) return null;
        return { view, summary };
      })
      .filter((entry): entry is HistoriographyDebateEntry => entry !== null);
    if (parsedDebate.length > 0) {
      historiographyDebate = parsedDebate;
    }
  }

  return {
    id,
    startYear: hasStartYear ? (raw.startYear as number) : undefined,
    endYear: typeof raw.endYear === 'number' && Number.isFinite(raw.endYear) ? raw.endYear : undefined,
    activeFrom:
      typeof raw.activeFrom === 'number' && Number.isFinite(raw.activeFrom)
        ? Math.round(raw.activeFrom)
        : undefined,
    activeTo:
      typeof raw.activeTo === 'number' && Number.isFinite(raw.activeTo)
        ? Math.round(raw.activeTo)
        : undefined,
    startDate: typeof raw.startDate === 'string' ? raw.startDate.trim() : undefined,
    endDate: typeof raw.endDate === 'string' ? raw.endDate.trim() : undefined,
    calendarStyle:
      raw.calendarStyle === 'julian' || raw.calendarStyle === 'gregorian' || raw.calendarStyle === 'both'
        ? raw.calendarStyle
        : undefined,
    ...(raw.dateCertainty === 'exact' ||
    raw.dateCertainty === 'circa' ||
    raw.dateCertainty === 'interval'
      ? { dateCertainty: raw.dateCertainty }
      : {}),
    ...(typeof raw.earliestStartYear === 'number' && Number.isFinite(raw.earliestStartYear)
      ? { earliestStartYear: Math.trunc(raw.earliestStartYear) }
      : {}),
    ...(typeof raw.latestEndYear === 'number' && Number.isFinite(raw.latestEndYear)
      ? { latestEndYear: Math.trunc(raw.latestEndYear) }
      : {}),
    isAtomic: raw.isAtomic === true ? true : undefined,
    period,
    title,
    subtitle: typeof raw.subtitle === 'string' ? raw.subtitle : '',
    details: typeof raw.details === 'string' ? raw.details : '',
    prerequisites:
      Array.isArray(prerequisites) && prerequisites.length === 0 ? undefined : prerequisites,
    outcome,
    ...(outcomesByScope ? { outcomesByScope } : {}),
    ...(primaryExcerpt ? { primaryExcerpt } : {}),
    ...(historiographyDebate ? { historiographyDebate } : {}),
    keyFigures,
    ...(personIds && personIds.length > 0 ? { personIds } : {}),
    ...(placeIds && placeIds.length > 0 ? { placeIds } : {}),
    literaryProfile:
      literaryProfile &&
      (literaryProfile.genre ||
        literaryProfile.movement ||
        literaryProfile.themes ||
        literaryProfile.publicationFate ||
        literaryProfile.culturalImpact ||
        (literaryProfile.majorWorks && literaryProfile.majorWorks.length > 0))
        ? literaryProfile
        : undefined,
    ...(operationProfile ? { operationProfile } : {}),
    eventType: typeof raw.eventType === 'string' ? raw.eventType : undefined,
    task,
    region: typeof raw.region === 'string' ? raw.region : '',
    type: typeof raw.type === 'string' ? raw.type : 'Событие',
    subEvents,
    linksTo,
    sources: sanitizeSourcesList(raw.sources),
    campaignId: typeof raw.campaignId === 'string' && raw.campaignId.trim() ? raw.campaignId.trim() : undefined,
    syncTags,
    referenceTags,
  };
}

const VALID_RULER_RELATION_TYPES = new Set([
  'ally',
  'opponent',
  'diplomacy',
  'family',
  'military',
]);

const VALID_RULER_KINSHIP_GROUPS = new Set<string>([
  'parent',
  'uncle_aunt',
  'spouse',
  'sibling',
  'child',
]);

export function sanitizeRulerPeriod(raw: unknown): RulerPeriod | null {
  if (!isPlainRecord(raw)) return null;
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const startYear = typeof raw.startYear === 'number' && Number.isFinite(raw.startYear) ? raw.startYear : null;
  const endYear = typeof raw.endYear === 'number' && Number.isFinite(raw.endYear) ? raw.endYear : null;
  if (!id || startYear === null || endYear === null) return null;

  const ruler = typeof raw.ruler === 'string' && raw.ruler.trim() ? raw.ruler.trim() : id;
  const shortRuler =
    typeof raw.shortRuler === 'string' && raw.shortRuler.trim() ? raw.shortRuler.trim() : ruler;

  const lifeYears =
    typeof raw.lifeYears === 'string' && raw.lifeYears.trim() ? raw.lifeYears.trim() : undefined;
  const dynastyOrTitle =
    typeof raw.dynastyOrTitle === 'string' && raw.dynastyOrTitle.trim()
      ? raw.dynastyOrTitle.trim()
      : undefined;
  const biography =
    typeof raw.biography === 'string' && raw.biography.trim() ? raw.biography.trim() : undefined;
  const legacy =
    typeof raw.legacy === 'string' && raw.legacy.trim() ? raw.legacy.trim() : undefined;

  const keyActions = Array.isArray(raw.keyActions)
    ? raw.keyActions
        .filter((item): item is Record<string, unknown> => isPlainRecord(item))
        .map((item) => {
          const year = typeof item.year === 'string' ? item.year.trim() : String(item.year ?? '').trim();
          const title = typeof item.title === 'string' ? item.title.trim() : '';
          const summary = typeof item.summary === 'string' ? item.summary.trim() : '';
          const eventId =
            typeof item.eventId === 'string' && item.eventId.trim() ? item.eventId.trim() : undefined;
          if (!title || !summary) return null;
          return {
            year: year || `${startYear}`,
            title,
            summary,
            ...(eventId ? { eventId } : {}),
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
    : undefined;

  const innerCircle = Array.isArray(raw.innerCircle)
    ? raw.innerCircle
        .filter((item): item is Record<string, unknown> => isPlainRecord(item))
        .map((item) => {
          const name = typeof item.name === 'string' ? item.name.trim() : '';
          const rawRel = typeof item.relationType === 'string' ? item.relationType.trim() : '';
          const relationType = VALID_RULER_RELATION_TYPES.has(rawRel)
            ? (rawRel as 'ally' | 'opponent' | 'diplomacy' | 'family' | 'military')
            : 'ally';
          const role = typeof item.role === 'string' ? item.role.trim() : '';
          const connection = typeof item.connection === 'string' ? item.connection.trim() : '';
          if (!name || !connection) return null;
          return {
            name,
            relationType,
            role: role || 'Деятель правления',
            connection,
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
    : undefined;

  const family = Array.isArray(raw.family)
    ? raw.family
        .filter((item): item is Record<string, unknown> => isPlainRecord(item))
        .map((item) => {
          const name = typeof item.name === 'string' ? item.name.trim() : '';
          const relation = typeof item.relation === 'string' ? item.relation.trim() : '';
          const rawGroup = typeof item.group === 'string' ? item.group.trim() : '';
          if (!name || !relation || !VALID_RULER_KINSHIP_GROUPS.has(rawGroup)) return null;
          const rawRulerId =
            typeof item.rulerId === 'string' && item.rulerId.trim() ? item.rulerId.trim() : undefined;
          const rulerId = rawRulerId && rawRulerId !== id ? rawRulerId : undefined;
          const personKey =
            typeof item.personKey === 'string' && item.personKey.trim()
              ? item.personKey.trim()
              : undefined;
          const relLifeYears =
            typeof item.lifeYears === 'string' && item.lifeYears.trim()
              ? item.lifeYears.trim()
              : undefined;
          const title =
            typeof item.title === 'string' && item.title.trim() ? item.title.trim() : undefined;
          const note =
            typeof item.note === 'string' && item.note.trim() ? item.note.trim() : undefined;
          return {
            name,
            relation,
            group: rawGroup as 'parent' | 'uncle_aunt' | 'spouse' | 'sibling' | 'child',
            ...(rulerId ? { rulerId } : {}),
            ...(personKey ? { personKey } : {}),
            ...(relLifeYears ? { lifeYears: relLifeYears } : {}),
            ...(title ? { title } : {}),
            ...(note ? { note } : {}),
          };
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
    : undefined;

  return {
    id,
    eraId: typeof raw.eraId === 'string' && raw.eraId.trim() ? raw.eraId.trim() : 'ERA_1',
    center: typeof raw.center === 'string' && raw.center.trim() ? raw.center.trim() : undefined,
    ruler,
    shortRuler,
    ...(lifeYears ? { lifeYears } : {}),
    ...(dynastyOrTitle ? { dynastyOrTitle } : {}),
    reignPeriod:
      typeof raw.reignPeriod === 'string' && raw.reignPeriod.trim()
        ? raw.reignPeriod.trim()
        : `${startYear}–${Math.max(startYear, endYear)}`,
    startYear,
    endYear: Math.max(startYear, endYear),
    startDate: typeof raw.startDate === 'string' ? raw.startDate.trim() : undefined,
    endDate: typeof raw.endDate === 'string' ? raw.endDate.trim() : undefined,
    calendarStyle:
      raw.calendarStyle === 'julian' || raw.calendarStyle === 'gregorian' || raw.calendarStyle === 'both'
        ? raw.calendarStyle
        : undefined,
    reignTitle: typeof raw.reignTitle === 'string' ? raw.reignTitle : ruler,
    reignThesis: typeof raw.reignThesis === 'string' ? raw.reignThesis : '',
    ...(biography ? { biography } : {}),
    ...(keyActions && keyActions.length > 0 ? { keyActions } : {}),
    ...(innerCircle && innerCircle.length > 0 ? { innerCircle } : {}),
    ...(family && family.length > 0 ? { family } : {}),
    ...(legacy ? { legacy } : {}),
    sources: sanitizeSourcesList(raw.sources),
  };
}

export function isRulersFile(file: TimelineDataFile | undefined): file is RulersFile {
  return Boolean(file && isPlainRecord(file) && 'rulers' in file && Array.isArray(file.rulers));
}

export function isBranchFile(file: TimelineDataFile | undefined): file is BranchFile {
  return Boolean(file && isPlainRecord(file) && 'nodes' in file && Array.isArray(file.nodes));
}

declare const __BUILD_DATA_HASH__: string | undefined;

const DATA_SCHEMA_CACHE_KEY = '2.3.0';

const CORE_INITIAL_MODULE_PATHS = new Set<string>([
  'data/rulers.json',
  'data/wars.json',
  'data/economics.json',
  'data/diplomacy.json',
  'data/world.json',
]);

export function countExpectedLeafBranchesFromManifest(manifest: SyncManifest | null): number {
  if (!manifest || !Array.isArray(manifest.mountedFiles)) return 0;
  const leafIds = new Set<string>();
  manifest.mountedFiles.forEach((meta) => {
    if (
      !meta?.enabled ||
      meta.detailScope === 'campaign' ||
      meta.loadPolicy === 'on_demand' ||
      meta.role === 'campaign_pack' ||
      !Array.isArray(meta.branchIds)
    ) {
      return;
    }
    meta.branchIds.forEach((id) => {
      if (typeof id === 'string' && id.trim() && !id.endsWith('_ALL')) {
        leafIds.add(id.trim());
      }
    });
  });
  return leafIds.size;
}

function normalizeDataPath(rawPath: string): string {
  return rawPath.trim().replace(/^(?:\.\/|\/)+/, '');
}

function resolveRepoFetchUrl(rawPath: string): string {
  return `./${normalizeDataPath(rawPath)}`;
}

function getBuildDataHash(): string {
  return typeof __BUILD_DATA_HASH__ === 'string' ? __BUILD_DATA_HASH__.trim() : '';
}

function resolveBootstrapFetchUrl(rawPath: string): string {
  const hash = getBuildDataHash();
  return hash ? buildVersionedDataUrl(rawPath, hash, true) : resolveRepoFetchUrl(rawPath);
}

export function buildVersionedDataUrl(rawPath: string, versionOrHash?: string, isContentHash = false): string {
  const url = resolveRepoFetchUrl(rawPath);
  const cleanToken = (versionOrHash || DATA_SCHEMA_CACHE_KEY).trim();
  const separator = url.includes('?') ? '&' : '?';
  const paramName = isContentHash ? 'h' : 'v';
  return `${url}${separator}${paramName}=${encodeURIComponent(cleanToken)}`;
}

export function collectBranchesFromDataFile(fileData: TimelineDataFile, fallbackPath: string): BranchDefinition[] {
  const result: BranchDefinition[] = [];
  if (!isPlainRecord(fileData)) return result;
  const pathHint =
    typeof fileData.path === 'string' && fileData.path.trim()
      ? normalizeDataPath(fileData.path)
      : normalizeDataPath(fallbackPath);

  const filePackId =
    isBranchFile(fileData) && isPlainRecord(fileData.campaignPack) && typeof fileData.campaignPack.id === 'string' && fileData.campaignPack.id.trim()
      ? fileData.campaignPack.id.trim()
      : undefined;
  const fileDetailScope: DetailScope | undefined =
    isBranchFile(fileData) &&
    (fileData.detailScope === 'campaign' || Boolean(filePackId) || fileData.loadPolicy === 'on_demand')
      ? 'campaign'
      : undefined;
  const defaults =
    fileDetailScope || filePackId ? { detailScope: fileDetailScope, campaignPackId: filePackId } : undefined;

  if ('branch' in fileData && fileData.branch) {
    const parsed = sanitizeBranchDefinition(fileData.branch, pathHint, defaults);
    if (parsed) result.push(parsed);
  }
  if ('branches' in fileData && Array.isArray(fileData.branches)) {
    fileData.branches.forEach((b) => {
      const parsed = sanitizeBranchDefinition(b, pathHint, defaults);
      if (parsed) result.push(parsed);
    });
  }
  return result;
}

export interface TimelineRepositorySnapshot {
  manifest: SyncManifest;
  files: Record<string, TimelineDataFile>;
  isFullyHydrated: boolean;
  missingModulePaths: string[];
  failedModulePaths: string[];
  campaignPacks: CampaignPackRegistryEntry[];
  loadedCampaignIds: string[];
  failedCampaignIds: string[];
  buildDataHash?: string;
  prebuiltPath?: string;
  entityRegistryPaths?: {
    persons?: string;
    places?: string;
  };
}

interface RepositoryBootstrapState {
  manifest: SyncManifest;
  manifestMetaByNormPath: Map<string, MountedFileMeta>;
  orderedCandidatePaths: string[];
  requiredModulePaths: string[];
  onDemandPaths: Set<string>;
  campaignPacks: CampaignPackRegistryEntry[];
  campaignPackById: Map<string, CampaignPackRegistryEntry>;
  campaignPackByFilePath: Map<string, CampaignPackRegistryEntry>;
  cardModules?: ModulesIndexFile['cardModules'];
  personModules?: ModulesIndexFile['personModules'];
  fileHashes: Record<string, string>;
  fallbackVersion: string;
  buildDataHash: string;
  prebuiltPath?: string;
  entityRegistryPaths?: {
    persons?: string;
    places?: string;
  };
}

interface RepositoryCache {
  current?: { bootstrap: RepositoryBootstrapState; snapshot: TimelineRepositorySnapshot };
  initialLoad?: Promise<TimelineRepositorySnapshot>;
  hydration?: Promise<TimelineRepositorySnapshot>;
  campaignLoads?: Map<string, Promise<TimelineRepositorySnapshot>>;
}

let repositoryCache: RepositoryCache = {};
let repositoryEpoch = 1;

export function clearTimelineRepositoryCache(): void {
  repositoryEpoch += 1;
  repositoryCache = {};
}

function isValidParsedModulePayload(
  parsed: unknown,
  role: MountedFileMeta['role'] | undefined,
): parsed is TimelineDataFile {
  if (!isPlainRecord(parsed) || (!Array.isArray(parsed.nodes) && !Array.isArray(parsed.rulers))) {
    return false;
  }
  if ((role === 'trunk' || role === 'rulers_branch') && !Array.isArray(parsed.rulers)) {
    return false;
  }
  if ((role === 'military_branches' || role === 'thematic_branch') && !Array.isArray(parsed.nodes)) {
    return false;
  }
  return true;
}

async function fetchDataModuleFile(
  normPath: string,
  bootstrap: RepositoryBootstrapState,
  retry: boolean,
): Promise<{ normPath: string; data: TimelineDataFile | null }> {
  try {
    const contentHash = bootstrap.fileHashes[normPath];
    const moduleUrl = buildVersionedDataUrl(normPath, contentHash || bootstrap.fallbackVersion, Boolean(contentHash));
    const cache = retry ? 'reload' : contentHash ? 'force-cache' : 'no-cache';
    const res = await fetch(moduleUrl, { cache });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || ct.includes('text/html')) {
      return { normPath, data: null };
    }
    const parsed = (await res.json()) as unknown;
    const role = bootstrap.manifestMetaByNormPath.get(normPath)?.role;
    if (!isValidParsedModulePayload(parsed, role)) {
      return { normPath, data: null };
    }
    return { normPath, data: parsed };
  } catch {
    return { normPath, data: null };
  }
}

function buildSnapshotFromFiles(
  bootstrap: RepositoryBootstrapState,
  files: Record<string, TimelineDataFile>,
  failedPaths: Set<string>,
): TimelineRepositorySnapshot {
  const resolvedMountedFiles: MountedFileMeta[] = [];

  bootstrap.orderedCandidatePaths.forEach((normPath) => {
    const existingMeta = bootstrap.manifestMetaByNormPath.get(normPath);
    const data = files[normPath];
    const packForFile = bootstrap.campaignPackByFilePath.get(normPath);
    const isOnDemand = bootstrap.onDemandPaths.has(normPath) || Boolean(packForFile);

    if (!data) {
      if (existingMeta && !isOnDemand) {
        resolvedMountedFiles.push(existingMeta);
      }
      return;
    }

    const declaredBranches = collectBranchesFromDataFile(data, normPath);
    const branchIds = declaredBranches.map((b) => b.id);
    const filePackId =
      packForFile?.id ||
      (isBranchFile(data) && isPlainRecord(data.campaignPack) && typeof data.campaignPack.id === 'string'
        ? data.campaignPack.id.trim()
        : undefined);
    const detailScope: DetailScope =
      isOnDemand ||
      Boolean(filePackId) ||
      (isBranchFile(data) && (data.detailScope === 'campaign' || data.loadPolicy === 'on_demand'))
        ? 'campaign'
        : 'core';
    const inferredRole: MountedFileMeta['role'] = isRulersFile(data)
      ? 'rulers_branch'
      : detailScope === 'campaign'
        ? 'campaign_pack'
        : declaredBranches.some((b) => b.isMilitary)
          ? 'military_branches'
          : 'thematic_branch';

    const isFileEnabled =
      data.enabled === false
        ? false
        : existingMeta
          ? existingMeta.enabled !== false
          : true;

    resolvedMountedFiles.push({
      fileId: existingMeta?.fileId || (typeof data.fileId === 'string' && data.fileId) || normPath,
      path: normPath,
      role: existingMeta?.role || inferredRole,
      branchIds: existingMeta?.branchIds?.length ? existingMeta.branchIds : branchIds,
      title: existingMeta?.title || declaredBranches[0]?.label || normPath,
      enabled: isFileEnabled,
      ...(isOnDemand ? { loadPolicy: 'on_demand' as const } : {}),
      detailScope,
      ...(filePackId ? { campaignPackId: filePackId } : {}),
    });
  });

  const missingModulePaths = bootstrap.requiredModulePaths.filter((normPath) => !files[normPath]);
  const candidatePathSet = new Set(bootstrap.orderedCandidatePaths);
  const allFailedModulePaths = [
    ...bootstrap.orderedCandidatePaths.filter((normPath) => failedPaths.has(normPath) && !files[normPath]),
    ...Array.from(failedPaths).filter((normPath) => !files[normPath] && !candidatePathSet.has(normPath)),
  ];
  const loadedCampaignIds = bootstrap.campaignPacks
    .filter((pack) => pack.filePaths.length > 0 && pack.filePaths.every((p) => Boolean(files[p])))
    .map((pack) => pack.id);
  const failedCampaignIds = bootstrap.campaignPacks
    .filter((pack) => pack.filePaths.some((p) => failedPaths.has(p) && !files[p]))
    .map((pack) => pack.id);

  return {
    manifest: {
      ...bootstrap.manifest,
      mountedFiles: resolvedMountedFiles,
    },
    files,
    isFullyHydrated: missingModulePaths.length === 0,
    missingModulePaths,
    failedModulePaths: allFailedModulePaths,
    campaignPacks: bootstrap.campaignPacks,
    loadedCampaignIds,
    failedCampaignIds,
    ...(bootstrap.buildDataHash ? { buildDataHash: bootstrap.buildDataHash } : {}),
    ...(bootstrap.prebuiltPath ? { prebuiltPath: bootstrap.prebuiltPath } : {}),
    ...(bootstrap.entityRegistryPaths ? { entityRegistryPaths: bootstrap.entityRegistryPaths } : {}),
  };
}

function sanitizeCampaignPackRegistry(raw: unknown): CampaignPackRegistryEntry[] {
  if (!Array.isArray(raw)) return [];
  const entries: CampaignPackRegistryEntry[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (!isPlainRecord(item)) continue;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    const yearFrom = typeof item.yearFrom === 'number' && Number.isFinite(item.yearFrom) ? item.yearFrom : null;
    const yearTo = typeof item.yearTo === 'number' && Number.isFinite(item.yearTo) ? item.yearTo : null;
    if (!id || !title || yearFrom === null || yearTo === null || seen.has(id)) continue;
    seen.add(id);

    const filePaths = Array.isArray(item.filePaths)
      ? Array.from(
          new Set(
            item.filePaths
              .filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
              .map(normalizeDataPath),
          ),
        )
      : [];
    const branchIds = Array.isArray(item.branchIds)
      ? Array.from(
          new Set(item.branchIds.filter((b): b is string => typeof b === 'string' && b.trim().length > 0).map((b) => b.trim())),
        )
      : [];
    const branches = Array.isArray(item.branches)
      ? item.branches
          .filter((b): b is Record<string, unknown> => isPlainRecord(b) && typeof b.id === 'string' && b.id.trim().length > 0)
          .map((b) => ({
            id: (b.id as string).trim(),
            label: typeof b.label === 'string' && b.label.trim() ? b.label.trim() : (b.id as string).trim(),
            short: typeof b.short === 'string' && b.short.trim() ? b.short.trim() : (b.id as string).trim().toLowerCase(),
            color:
              typeof b.color === 'string' && SAFE_HEX_COLOR_RE.test(b.color.trim())
                ? b.color.trim()
                : pickFallbackBranchColor((b.id as string).trim()),
            description: typeof b.description === 'string' ? b.description.trim() : '',
            eventCount: typeof b.eventCount === 'number' && Number.isFinite(b.eventCount) ? b.eventCount : 0,
          }))
      : [];

    entries.push({
      id,
      title,
      shortTitle: typeof item.shortTitle === 'string' && item.shortTitle.trim() ? item.shortTitle.trim() : undefined,
      description: typeof item.description === 'string' ? item.description.trim() : '',
      parentEventId:
        typeof item.parentEventId === 'string' && item.parentEventId.trim() ? item.parentEventId.trim() : undefined,
      yearFrom,
      yearTo: Math.max(yearFrom, yearTo),
      groupBranchId:
        typeof item.groupBranchId === 'string' && item.groupBranchId.trim() ? item.groupBranchId.trim() : undefined,
      filePaths,
      branchIds,
      eventCount: typeof item.eventCount === 'number' && Number.isFinite(item.eventCount) ? item.eventCount : 0,
      branches,
    });
  }

  return entries;
}

interface CachedBootstrapPayload {
  rawManifest: Partial<SyncManifest>;
  idxData: ModulesIndexFile | null;
}

async function fetchBootstrapFromNetwork(
  manifestUrl: string,
  indexUrl: string,
  cacheMode: RequestCache,
): Promise<{ rawManifest: Partial<SyncManifest>; idxData: ModulesIndexFile | null }> {
  const [manifestRes, indexRes] = await Promise.all([
    fetch(manifestUrl, { cache: cacheMode }),
    fetch(indexUrl, { cache: cacheMode }).catch(() => null),
  ]);
  if (!manifestRes.ok) {
    throw new Error(`Не удалось загрузить каталог хронографа (HTTP ${manifestRes.status})`);
  }
  const rawManifest = (await manifestRes.json()) as Partial<SyncManifest>;
  let idxData: ModulesIndexFile | null = null;
  try {
    if (indexRes) {
      const ct = indexRes.headers.get('content-type') || '';
      if (indexRes.ok && !ct.includes('text/html')) {
        idxData = (await indexRes.json()) as ModulesIndexFile;
      }
    }
  } catch {
    // Фоллбек на явный список из sync.manifest.json
  }
  return { rawManifest, idxData };
}

async function loadRepositoryBootstrap(epoch: number): Promise<RepositoryBootstrapState> {
  const manifestUrl = resolveBootstrapFetchUrl('data/sync.manifest.json');
  const indexUrl = resolveBootstrapFetchUrl('data/modules.index.json');
  const envBuildHash = getBuildDataHash();
  const bootstrapCache: RequestCache = envBuildHash ? 'default' : 'no-cache';

  let rawManifest: Partial<SyncManifest> | null = null;
  let idxData: ModulesIndexFile | null = null;

  if (envBuildHash && isIndexedDbCacheAvailable()) {
    const cached = await getCachedBuildMeta<CachedBootstrapPayload>('bootstrap', envBuildHash);
    if (cached?.rawManifest) {
      rawManifest = cached.rawManifest;
      idxData = cached.idxData ?? null;
    }
  }

  if (!rawManifest) {
    const fetched = await fetchBootstrapFromNetwork(manifestUrl, indexUrl, bootstrapCache);
    rawManifest = fetched.rawManifest;
    idxData = fetched.idxData;

    // Защита от рассинхрона CDN на GitHub Pages: если в index.json зафиксирован старый buildDataHash,
    // принудительно перечитываем манифест и индекс с обходом кэша браузера/CDN.
    const indexBuildHash = typeof idxData?.buildDataHash === 'string' ? idxData.buildDataHash.trim() : '';
    if (envBuildHash && indexBuildHash && indexBuildHash !== envBuildHash) {
      try {
        const retried = await fetchBootstrapFromNetwork(manifestUrl, indexUrl, 'reload');
        rawManifest = retried.rawManifest;
        idxData = retried.idxData;
      } catch {
        // Сохраняем первый валидный ответ при временной ошибке сети
      }
    }

    if (envBuildHash && idxData && (!idxData.buildDataHash || idxData.buildDataHash === envBuildHash)) {
      void putCachedBuildMeta<CachedBootstrapPayload>(
        'bootstrap',
        envBuildHash,
        { rawManifest, idxData },
        () => repositoryEpoch === epoch,
      );
    }
  }

  const cacheVersion = (rawManifest.schemaVersion || DATA_SCHEMA_CACHE_KEY).trim();
  const manifest: SyncManifest = {
    project: rawManifest.project || 'Исторический хронограф',
    schemaVersion: cacheVersion,
    timeAxis: rawManifest.timeAxis || {
      minYear: 862,
      maxYear: 2000,
      resolution: 'adaptive_year_month_day',
      overlapRule: 'inclusive_interval',
    },
    mountedFiles: Array.isArray(rawManifest.mountedFiles)
      ? rawManifest.mountedFiles.map((m) => ({
          ...m,
          path: m?.path ? normalizeDataPath(m.path) : m.path,
        }))
      : [],
    macroEras: Array.isArray(rawManifest.macroEras) ? rawManifest.macroEras : [],
    crossLinks: Array.isArray(rawManifest.crossLinks) ? rawManifest.crossLinks : [],
  };

  let discoveredPaths: string[] = [];
  let disabledPaths: string[] = [];
  let onDemandPathsList: string[] = [];
  let campaignPacks: CampaignPackRegistryEntry[] = [];
  let cardModules: ModulesIndexFile['cardModules'];
  let personModules: ModulesIndexFile['personModules'];
  let fileHashes: Record<string, string> = {};
  let indexVersion = cacheVersion;
  let prebuiltPath: string | undefined;
  let entityRegistryPaths: { persons?: string; places?: string } | undefined;

  if (idxData) {
    if (Array.isArray(idxData.files)) {
      discoveredPaths = idxData.files.map(normalizeDataPath).filter(Boolean);
    }
    if (Array.isArray(idxData.disabledFiles)) {
      disabledPaths = idxData.disabledFiles.filter((file) => typeof file === 'string').map(normalizeDataPath);
    }
    if (Array.isArray(idxData.onDemandFiles)) {
      onDemandPathsList = idxData.onDemandFiles.filter((file) => typeof file === 'string').map(normalizeDataPath);
    }
    campaignPacks = sanitizeCampaignPackRegistry(idxData.campaignPacks);
    cardModules = idxData.cardModules;
    personModules = idxData.personModules;
    if (idxData.fileHashes && isPlainRecord(idxData.fileHashes)) {
      Object.entries(idxData.fileHashes).forEach(([rawKey, val]) => {
        if (typeof val === 'string' && val.trim()) {
          fileHashes[normalizeDataPath(rawKey)] = val.trim();
        }
      });
    }
    if (typeof idxData.generatedAt === 'string' && idxData.generatedAt.trim()) {
      indexVersion = idxData.generatedAt.trim();
    }
    if (typeof idxData.prebuiltPath === 'string' && idxData.prebuiltPath.trim()) {
      prebuiltPath = normalizeDataPath(idxData.prebuiltPath);
    }
    if (isPlainRecord(idxData.entityRegistryPaths)) {
      const personsPath =
        typeof idxData.entityRegistryPaths.persons === 'string' && idxData.entityRegistryPaths.persons.trim()
          ? normalizeDataPath(idxData.entityRegistryPaths.persons)
          : undefined;
      const placesPath =
        typeof idxData.entityRegistryPaths.places === 'string' && idxData.entityRegistryPaths.places.trim()
          ? normalizeDataPath(idxData.entityRegistryPaths.places)
          : undefined;
      if (personsPath || placesPath) {
        entityRegistryPaths = {
          ...(personsPath ? { persons: personsPath } : {}),
          ...(placesPath ? { places: placesPath } : {}),
        };
      }
    }
  }

  const effectiveBuildHash =
    envBuildHash ||
    (typeof idxData?.buildDataHash === 'string' ? idxData.buildDataHash.trim() : '');

  if (Object.keys(fileHashes).length > 0 || effectiveBuildHash) {
    void pruneObsoleteIdbCache(fileHashes, effectiveBuildHash);
  }

  const campaignPackById = new Map<string, CampaignPackRegistryEntry>();
  const campaignPackByFilePath = new Map<string, CampaignPackRegistryEntry>();
  const onDemandPaths = new Set<string>(onDemandPathsList);

  campaignPacks.forEach((pack) => {
    campaignPackById.set(pack.id, pack);
    pack.filePaths.forEach((filePath) => {
      onDemandPaths.add(filePath);
      campaignPackByFilePath.set(filePath, pack);
    });
  });

  const manifestMetaByNormPath = new Map<string, MountedFileMeta>();
  manifest.mountedFiles.forEach((meta) => {
    if (meta?.path) {
      const file = normalizeDataPath(meta.path);
      if (meta.loadPolicy === 'on_demand') {
        onDemandPaths.add(file);
      }
      manifestMetaByNormPath.set(file, disabledPaths.includes(file) ? { ...meta, enabled: false } : meta);
    }
  });

  const orderedCandidatePaths = [
    ...new Set([
      ...manifestMetaByNormPath.keys(),
      ...discoveredPaths,
      ...Array.from(onDemandPaths),
    ]),
  ];
  const requiredModulePaths = orderedCandidatePaths.filter(
    (normPath) =>
      !disabledPaths.includes(normPath) &&
      !onDemandPaths.has(normPath) &&
      manifestMetaByNormPath.get(normPath)?.enabled !== false,
  );

  return {
    manifest,
    manifestMetaByNormPath,
    orderedCandidatePaths,
    requiredModulePaths,
    onDemandPaths,
    campaignPacks,
    campaignPackById,
    campaignPackByFilePath,
    cardModules,
    personModules,
    fileHashes,
    fallbackVersion: indexVersion,
    buildDataHash: effectiveBuildHash,
    prebuiltPath,
    entityRegistryPaths,
  };
}

function selectInitialModulePaths(
  bootstrap: RepositoryBootstrapState,
  progressive: boolean,
  requiredBranchIds?: Set<string>,
  target?: { cardId?: string; personKey?: string; campaignId?: string },
): string[] {
  const extraOnDemandPaths = new Set<string>();

  if (target?.campaignId) {
    const pack = bootstrap.campaignPackById.get(target.campaignId);
    if (pack) {
      pack.filePaths.forEach((p) => extraOnDemandPaths.add(p));
    }
  }

  if (target?.cardId && Object.hasOwn(bootstrap.cardModules ?? {}, target.cardId)) {
    const file = bootstrap.cardModules?.[target.cardId];
    if (typeof file === 'string') {
      const norm = normalizeDataPath(file);
      const pack = bootstrap.campaignPackByFilePath.get(norm);
      if (pack) {
        pack.filePaths.forEach((p) => extraOnDemandPaths.add(p));
      } else if (bootstrap.onDemandPaths.has(norm)) {
        extraOnDemandPaths.add(norm);
      }
    }
  }

  if (requiredBranchIds && requiredBranchIds.size > 0) {
    bootstrap.campaignPacks.forEach((pack) => {
      if (pack.branchIds.some((bId) => requiredBranchIds.has(bId))) {
        pack.filePaths.forEach((p) => extraOnDemandPaths.add(p));
      }
    });
  }

  if (!progressive) {
    return [...new Set([...bootstrap.requiredModulePaths, ...extraOnDemandPaths])];
  }

  const requiredPaths = new Set<string>();
  if (target?.cardId && Object.hasOwn(bootstrap.cardModules ?? {}, target.cardId)) {
    const file = bootstrap.cardModules?.[target.cardId];
    if (typeof file === 'string') requiredPaths.add(normalizeDataPath(file));
  }
  if (target?.personKey && Object.hasOwn(bootstrap.personModules ?? {}, target.personKey)) {
    const files = bootstrap.personModules?.[target.personKey];
    if (Array.isArray(files)) {
      files.forEach((file) => {
        const norm = normalizeDataPath(file);
        if (!bootstrap.onDemandPaths.has(norm)) {
          requiredPaths.add(norm);
        }
      });
    }
  }

  const initialCorePaths = bootstrap.requiredModulePaths.filter((normPath) => {
    if (CORE_INITIAL_MODULE_PATHS.has(normPath) || requiredPaths.has(normPath)) return true;
    if (requiredBranchIds && requiredBranchIds.size > 0) {
      const meta = bootstrap.manifestMetaByNormPath.get(normPath);
      if (meta?.branchIds?.some((id) => requiredBranchIds.has(id))) {
        return true;
      }
    }
    return false;
  });

  const base = initialCorePaths.length > 0 ? initialCorePaths : bootstrap.requiredModulePaths.slice(0, 1);
  return [...new Set([...base, ...extraOnDemandPaths])];
}

function yieldToMainThread(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  return new Promise((resolve) => {
    window.setTimeout(resolve, 0);
  });
}

async function loadModuleBatch(
  bootstrap: RepositoryBootstrapState,
  paths: string[],
  epoch: number,
  previous?: TimelineRepositorySnapshot,
  batchSize = paths.length,
  shouldYield = false,
): Promise<TimelineRepositorySnapshot> {
  const files: Record<string, TimelineDataFile> = { ...previous?.files };
  const failedPaths = new Set(previous?.failedModulePaths);

  const idbLookupEntries = paths
    .filter((normPath) => !failedPaths.has(normPath) && Boolean(bootstrap.fileHashes[normPath]))
    .map((normPath) => ({ normPath, hash: bootstrap.fileHashes[normPath] }));
  const idbHits =
    idbLookupEntries.length > 0 && isIndexedDbCacheAvailable()
      ? await getCachedModulesBatch(idbLookupEntries)
      : {};

  for (let i = 0; i < paths.length; i += batchSize) {
    const batch = paths.slice(i, i + batchSize);
    const pathsToFetch: string[] = [];

    for (const normPath of batch) {
      const cachedData = idbHits[normPath];
      const role = bootstrap.manifestMetaByNormPath.get(normPath)?.role;
      if (cachedData && isValidParsedModulePayload(cachedData, role)) {
        files[normPath] = cachedData;
        failedPaths.delete(normPath);
      } else {
        pathsToFetch.push(normPath);
      }
    }

    if (pathsToFetch.length > 0) {
      const entries = await Promise.all(
        pathsToFetch.map((normPath) => fetchDataModuleFile(normPath, bootstrap, failedPaths.has(normPath))),
      );

      const toPersist: Array<{ normPath: string; hash: string; data: TimelineDataFile }> = [];
      for (const { normPath, data } of entries) {
        if (data) {
          files[normPath] = data;
          failedPaths.delete(normPath);
          const contentHash = bootstrap.fileHashes[normPath];
          if (contentHash) {
            toPersist.push({ normPath, hash: contentHash, data });
          }
        } else {
          failedPaths.add(normPath);
        }
      }

      if (toPersist.length > 0) {
        void putCachedModulesBatch(toPersist, () => repositoryEpoch === epoch);
      }
    }

    if (shouldYield && i + batchSize < paths.length) {
      await yieldToMainThread();
    }
  }
  return buildSnapshotFromFiles(bootstrap, files, failedPaths);
}

interface HydrationOptions {
  priority?: boolean;
  batchSize?: number;
}

function hydrateSnapshot(
  cache: RepositoryCache,
  current: NonNullable<RepositoryCache['current']>,
  epoch: number,
  options?: HydrationOptions,
): Promise<TimelineRepositorySnapshot> {
  const { bootstrap, snapshot } = current;
  if (snapshot.isFullyHydrated) return Promise.resolve(snapshot);
  if (cache.hydration) return cache.hydration;

  const paths = snapshot.missingModulePaths;
  const batchSize = Math.max(1, options?.batchSize ?? (options?.priority ? paths.length : 5));
  cache.hydration = loadModuleBatch(bootstrap, paths, epoch, snapshot, batchSize, !options?.priority)
    .then((result) => {
      if (epoch !== repositoryEpoch) return result;
      // Preserve any concurrent on-demand campaign pack modules loaded while core hydration was in flight
      const mergedFiles: Record<string, TimelineDataFile> = {
        ...(cache.current?.snapshot.files ?? {}),
        ...result.files,
      };
      const mergedFailed = new Set<string>([
        ...(cache.current?.snapshot.failedModulePaths ?? []),
        ...result.failedModulePaths,
      ]);
      Object.keys(mergedFiles).forEach((p) => mergedFailed.delete(p));
      const mergedSnapshot = buildSnapshotFromFiles(bootstrap, mergedFiles, mergedFailed);
      cache.current = { bootstrap, snapshot: mergedSnapshot };
      return mergedSnapshot;
    })
    .finally(() => {
      if (epoch === repositoryEpoch) {
        cache.hydration = undefined;
      }
    });
  return cache.hydration;
}

export async function hydrateRemainingTimelineModules(
  options?: HydrationOptions,
): Promise<TimelineRepositorySnapshot | null> {
  const cache = repositoryCache;
  return cache.current ? hydrateSnapshot(cache, cache.current, repositoryEpoch, options) : null;
}

export async function loadCampaignPackModules(
  campaignId: string,
): Promise<TimelineRepositorySnapshot | null> {
  const cache = repositoryCache;
  const epoch = repositoryEpoch;
  if (!cache.current) return null;
  const { bootstrap } = cache.current;
  const pack = bootstrap.campaignPackById.get(campaignId);
  if (!pack) return cache.current.snapshot;

  const missingPackPaths = pack.filePaths.filter((p) => !cache.current?.snapshot.files[p]);
  if (missingPackPaths.length === 0) {
    return cache.current.snapshot;
  }

  if (!cache.campaignLoads) {
    cache.campaignLoads = new Map();
  }
  const existingPromise = cache.campaignLoads.get(campaignId);
  if (existingPromise) return existingPromise;

  const loadPromise = (async () => {
    const latestSnapshot = cache.current?.snapshot;
    if (!latestSnapshot) {
      throw new Error('Репозиторий таймлайна ещё не инициализирован');
    }
    const pathsToFetch = pack.filePaths.filter((p) => !latestSnapshot.files[p]);
    if (pathsToFetch.length === 0) return latestSnapshot;

    const result = await loadModuleBatch(
      bootstrap,
      pathsToFetch,
      epoch,
      latestSnapshot,
      pathsToFetch.length,
      false,
    );
    if (epoch !== repositoryEpoch) return result;
    // Merge with any concurrent hydration updates that landed while campaign files were downloading
    const mergedFiles: Record<string, TimelineDataFile> = {
      ...(cache.current?.snapshot.files ?? {}),
      ...result.files,
    };
    const mergedFailed = new Set<string>([
      ...(cache.current?.snapshot.failedModulePaths ?? []),
      ...result.failedModulePaths,
    ]);
    Object.keys(mergedFiles).forEach((p) => mergedFailed.delete(p));
    pathsToFetch.forEach((p) => {
      if (!mergedFiles[p]) mergedFailed.add(p);
    });
    const mergedSnapshot = buildSnapshotFromFiles(bootstrap, mergedFiles, mergedFailed);
    cache.current = { bootstrap, snapshot: mergedSnapshot };
    return mergedSnapshot;
  })().finally(() => {
    if (epoch === repositoryEpoch) {
      cache.campaignLoads?.delete(campaignId);
    }
  });

  cache.campaignLoads.set(campaignId, loadPromise);
  return loadPromise;
}

export async function fetchTimelineRepository(options?: {
  forceRefresh?: boolean;
  progressive?: boolean;
  requiredBranchIds?: string[];
  target?: { cardId?: string; personKey?: string; campaignId?: string };
}): Promise<TimelineRepositorySnapshot> {
  if (options?.forceRefresh) {
    clearTimelineRepositoryCache();
  }
  const epoch = repositoryEpoch;
  const cache = repositoryCache;
  const progressive = Boolean(options?.progressive);
  if (cache.current) {
    return progressive
      ? cache.current.snapshot
      : hydrateSnapshot(cache, cache.current, epoch, { priority: true });
  }
  if (cache.initialLoad) {
    const snapshot = await cache.initialLoad;
    const current = cache.current;
    const hasUnattemptedPaths = snapshot.missingModulePaths.length > snapshot.failedModulePaths.length;
    return !progressive && current && hasUnattemptedPaths
      ? hydrateSnapshot(cache, current, epoch, { priority: true })
      : snapshot;
  }

  const requiredSet = options?.requiredBranchIds ? new Set(options.requiredBranchIds) : undefined;
  cache.initialLoad = (async () => {
    const bootstrap = await loadRepositoryBootstrap(epoch);
    const initialPaths = selectInitialModulePaths(bootstrap, progressive, requiredSet, options?.target);
    const snapshot = await loadModuleBatch(bootstrap, initialPaths, epoch);
    if (epoch === repositoryEpoch) {
      cache.current = { bootstrap, snapshot };
    }
    return snapshot;
  })().finally(() => {
    if (epoch === repositoryEpoch) {
      cache.initialLoad = undefined;
    }
  });
  return cache.initialLoad;
}

/**
 * Загружает (и кэширует в IndexedDB по buildDataHash) предкомпилированный снимок ядра,
 * сгенерированный при `vite build`. При несовпадении хэша сборки безопасно возвращает `null`.
 */
export async function fetchTimelinePrebuiltSnapshot(options?: {
  buildDataHash?: string;
  prebuiltPath?: string;
}): Promise<TimelinePrebuiltSnapshot | null> {
  const epoch = repositoryEpoch;
  const bootstrap = repositoryCache.current?.bootstrap;
  const buildDataHash =
    options?.buildDataHash?.trim() ||
    bootstrap?.buildDataHash ||
    getBuildDataHash();
  const prebuiltPath =
    options?.prebuiltPath?.trim() ||
    bootstrap?.prebuiltPath ||
    'data/timeline.prebuilt.json';

  if (!buildDataHash || !prebuiltPath) {
    return null;
  }

  if (isIndexedDbCacheAvailable()) {
    const cached = await getCachedBuildMeta<TimelinePrebuiltSnapshot>('prebuilt', buildDataHash);
    if (cached && cached.buildDataHash === buildDataHash && Array.isArray(cached.coreOverlays)) {
      return cached;
    }
  }

  try {
    const url = buildVersionedDataUrl(prebuiltPath, buildDataHash, true);
    const res = await fetch(url, { cache: 'force-cache' });
    const ct = res.headers.get('content-type') || '';
    if (!res.ok || ct.includes('text/html')) {
      return null;
    }
    const parsed = (await res.json()) as unknown;
    if (
      !isPlainRecord(parsed) ||
      parsed.buildDataHash !== buildDataHash ||
      !Array.isArray(parsed.coreOverlays)
    ) {
      return null;
    }
    const snapshot = parsed as unknown as TimelinePrebuiltSnapshot;
    void putCachedBuildMeta('prebuilt', buildDataHash, snapshot, () => repositoryEpoch === epoch);
    return snapshot;
  } catch {
    return null;
  }
}

/**
 * Загружает канонические реестры персон и топонимов (`persons.json`, `places.json`)
 * с адресацией по хэшам `fileHashes` и кэшированием в IndexedDB по `buildDataHash`.
 */
export async function fetchEntityRegistries(options?: {
  buildDataHash?: string;
  entityRegistryPaths?: { persons?: string; places?: string };
}): Promise<EntityRegistriesBundle | null> {
  const epoch = repositoryEpoch;
  const bootstrap = repositoryCache.current?.bootstrap;
  const buildDataHash =
    options?.buildDataHash?.trim() ||
    bootstrap?.buildDataHash ||
    getBuildDataHash();

  const personsPath =
    options?.entityRegistryPaths?.persons?.trim() ||
    bootstrap?.entityRegistryPaths?.persons ||
    'data/entities/persons.json';
  const placesPath =
    options?.entityRegistryPaths?.places?.trim() ||
    bootstrap?.entityRegistryPaths?.places ||
    'data/entities/places.json';

  if (buildDataHash && isIndexedDbCacheAvailable()) {
    const cached = await getCachedBuildMeta<EntityRegistriesBundle>('entities', buildDataHash);
    if (cached && (cached.persons || cached.places)) {
      return cached;
    }
  }

  const fetchRegistryJson = async (relPath: string): Promise<unknown | null> => {
    try {
      const normPath = normalizeDataPath(relPath);
      const contentHash = bootstrap?.fileHashes[normPath];
      const version = contentHash || buildDataHash || bootstrap?.fallbackVersion || DATA_SCHEMA_CACHE_KEY;
      const url = buildVersionedDataUrl(normPath, version, Boolean(contentHash));
      const res = await fetch(url, { cache: contentHash ? 'force-cache' : 'no-cache' });
      const ct = res.headers.get('content-type') || '';
      if (!res.ok || ct.includes('text/html')) {
        return null;
      }
      return (await res.json()) as unknown;
    } catch {
      return null;
    }
  };

  const [rawPersons, rawPlaces] = await Promise.all([
    fetchRegistryJson(personsPath),
    fetchRegistryJson(placesPath),
  ]);

  const persons = sanitizePersonEntityRegistryFile(rawPersons);
  const places = sanitizePlaceEntityRegistryFile(rawPlaces);
  if (!persons && !places) {
    return null;
  }

  const bundle: EntityRegistriesBundle = { persons, places };
  if (buildDataHash) {
    void putCachedBuildMeta('entities', buildDataHash, bundle, () => repositoryEpoch === epoch);
  }
  return bundle;
}

export function extractBranchesFromStore(
  manifest: SyncManifest,
  filesMap: Record<string, TimelineDataFile>,
): BranchDefinition[] {
  const result: BranchDefinition[] = [];
  const seenIds = new Set<string>();

  manifest.mountedFiles.forEach((meta) => {
    if (!meta.enabled) return;
    const fileData = filesMap[meta.path];
    if (!fileData) return;

    collectBranchesFromDataFile(fileData, meta.path).forEach((branch) => {
      if (!seenIds.has(branch.id)) {
        seenIds.add(branch.id);
        result.push(branch);
      }
    });
  });

  manifest.mountedFiles.forEach((meta) => {
    if (
      !meta.enabled ||
      meta.role === 'trunk' ||
      meta.role === 'rulers_branch' ||
      meta.fileId === 'rulers'
    ) {
      return;
    }
    const fileData = filesMap[meta.path];
    if (!isBranchFile(fileData)) return;

    const fallbackBranchId = collectBranchesFromDataFile(fileData, meta.path).find((b) => !b.isGroup)?.id;

    fileData.nodes.forEach((rawNode) => {
      const node = sanitizeTimelineNode(rawNode, fallbackBranchId);
      if (!node || seenIds.has(node.task)) return;

      seenIds.add(node.task);
      result.push({
        id: node.task,
        gitName: `theme/${node.task.toLowerCase().replace(/[^a-z0-9_-]+/g, '-')}`,
        label: node.task,
        short: node.task.toLowerCase(),
        category: 'other',
        sourceFile: meta.path,
        description: `Тематическая линия для событий раздела «${node.task}»`,
        color: pickFallbackBranchColor(node.task),
        badgeClass: 'bg-slate-500/15 text-slate-300 border-slate-500/40',
        isMilitary: false,
      });
    });
  });

  return result;
}

export function extractRulersFromStore(
  manifest: SyncManifest,
  filesMap: Record<string, TimelineDataFile>,
): RulerPeriod[] {
  const rulersMeta = manifest.mountedFiles.find(
    (m) => m.role === 'trunk' || m.role === 'rulers_branch' || m.fileId === 'rulers',
  );
  if (!rulersMeta || !rulersMeta.enabled) return [];
  const fileData = filesMap[rulersMeta.path];
  if (!isRulersFile(fileData)) return [];

  return fileData.rulers
    .map((raw) => sanitizeRulerPeriod(raw))
    .filter((r): r is RulerPeriod => r !== null);
}
