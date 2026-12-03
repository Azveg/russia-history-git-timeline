#!/usr/bin/env node
import { discoverTimelineModules } from './timelineModules.mjs';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const ROOT_DIR = process.cwd();
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DATA_DIR = path.join(PUBLIC_DIR, 'data');
const STRICT_MODE = process.argv.includes('--strict');
const CHECK_STYLE = process.argv.includes('--check-style');

const VALID_CATEGORIES = new Set(['rulers', 'military', 'economy', 'world', 'other']);
const VALID_LINK_TYPES = new Set([
  'triggers',
  'sync_context',
  'enables',
  'references',
  'about_event',
  'inspired_by',
  'causes',
  'consequence',
]);
const VALID_CALENDAR_STYLES = new Set(['julian', 'gregorian', 'both']);
const VALID_DATE_CERTAINTIES = new Set(['exact', 'circa', 'interval']);
const VALID_LOAD_POLICIES = new Set(['eager', 'background', 'on_demand']);
const VALID_DETAIL_SCOPES = new Set(['core', 'campaign']);
const VALID_SOURCE_TYPES = new Set(['primary', 'document', 'historiography', 'reference']);
const VALID_RULER_RELATION_TYPES = new Set(['ally', 'opponent', 'diplomacy', 'family', 'military']);
const VALID_RULER_KINSHIP_GROUPS = new Set(['parent', 'uncle_aunt', 'spouse', 'sibling', 'child']);
const VALID_PERSON_ROLES = new Set([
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
]);
const VALID_PLACE_MACRO_REGIONS = new Set([
  'rus_center',
  'rus_north_west',
  'rus_south_caucasus',
  'rus_volga_ural',
  'rus_siberia_fareast',
  'europe',
  'asia_east',
  'middle_east_africa',
  'americas_global',
]);
const PERSON_ENTITY_ID_REGEX = /^person-[a-z0-9-]+$/;
const PLACE_ENTITY_ID_REGEX = /^place-[a-z0-9-]+$/;
const WIKIDATA_QID_REGEX = /^Q[1-9]\d*$/;
const PRIMARY_EXCERPT_MAX_CHARS = 280;
const HTTPS_URL_REGEX = /^https:\/\/\S+$/i;
const DATE_REGEX = /^\d{3,4}(?:-(?:0[1-9]|1[0-2])(?:-(?:0[1-9]|[12]\d|3[01]))?)?$/;
const EDTF_DATE_REGEX =
  /^(?:\[?\d{3,4}(?:\.\.|\/)\d{3,4}\]?|[~?]?\d{3,4}(?:-(?:0[1-9]|1[0-2]|[Xx]{2})(?:-(?:0[1-9]|[12]\d|3[01]|[Xx]{2}))?)?[~?%]*)$/;
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const SAFE_BADGE_CLASS_REGEX = /^[a-zA-Z0-9_\-\s/:.%]+$/;
const TAG_FORMAT_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function parseRawDateParts(rawDate) {
  if (typeof rawDate !== 'string') return null;
  const cleaned = rawDate.trim().replace(/^[~?]+|[~?%]+$/g, '');
  const m = cleaned.match(/^(\d{3,4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = m[2] ? Number(m[2]) : undefined;
  const day = m[3] ? Number(m[3]) : undefined;
  const precision = day !== undefined ? 'day' : month !== undefined ? 'month' : 'year';
  return { year, month, day, precision };
}

function gregorianToJdn(y, m, d) {
  const a = Math.floor((14 - m) / 12);
  const yAdj = y + 4800 - a;
  const mAdj = m + 12 * a - 3;
  return (
    d +
    Math.floor((153 * mAdj + 2) / 5) +
    365 * yAdj +
    Math.floor(yAdj / 4) -
    Math.floor(yAdj / 100) +
    Math.floor(yAdj / 400) -
    32045
  );
}

function julianToJdn(y, m, d) {
  const a = Math.floor((14 - m) / 12);
  const yAdj = y + 4800 - a;
  const mAdj = m + 12 * a - 3;
  return d + Math.floor((153 * mAdj + 2) / 5) + 365 * yAdj + Math.floor(yAdj / 4) - 32083;
}

function jdnToGregorian(jdn) {
  const a = jdn + 32044;
  const b = Math.floor((4 * a + 3) / 146097);
  const c = a - Math.floor((146097 * b) / 4);
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  const day = e - Math.floor((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * Math.floor(m / 10);
  const year = 100 * b + d - 4800 + Math.floor(m / 10);
  return { year, month, day };
}

function isBeforeGregorianIntro(rawDate, style) {
  const p = parseRawDateParts(rawDate);
  if (!p) return false;
  if (p.year < 1582) return true;
  if (p.year > 1582) return false;
  const m = p.month ?? 1;
  if (m < 10) return true;
  if (m > 10) return false;
  if (p.day === undefined) return false;
  return p.day < (style === 'julian' ? 5 : 15);
}

function isModernGregorianEra(rawDate, style) {
  const p = parseRawDateParts(rawDate);
  if (!p) return false;
  if (p.year > 1918) return true;
  if (p.year < 1918) return false;
  const m = p.month ?? 1;
  if (m > 2) return true;
  if (m < 2) return false;
  if (style === 'julian') {
    return false;
  }
  if (p.day !== undefined) {
    return p.day >= 14;
  }
  return style === 'gregorian' || style === undefined;
}

function isDateInDualCalendarWindow(rawDate, style) {
  const p = parseRawDateParts(rawDate);
  if (!p || p.precision === 'year') return false;
  return !isBeforeGregorianIntro(rawDate, style) && !isModernGregorianEra(rawDate, style);
}

function isTransitionYearPreciseDate(rawDate) {
  const p = parseRawDateParts(rawDate);
  if (!p || p.precision === 'year') return false;
  return p.year === 1582 || p.year === 1918;
}

function resolveUnifiedDateInfo(rawDate, style) {
  const p = parseRawDateParts(rawDate);
  if (!p) return null;
  if (p.precision !== 'day' || p.month === undefined || p.day === undefined) {
    return { unifiedYear: p.year, jdn: null, inDualWindow: isDateInDualCalendarWindow(rawDate, style) };
  }
  const inDualWindow = isDateInDualCalendarWindow(rawDate, style);
  if (isBeforeGregorianIntro(rawDate, style)) {
    return { unifiedYear: p.year, jdn: julianToJdn(p.year, p.month, p.day), inDualWindow: false };
  }
  if (isModernGregorianEra(rawDate, style)) {
    return { unifiedYear: p.year, jdn: gregorianToJdn(p.year, p.month, p.day), inDualWindow: false };
  }
  if (style === 'julian') {
    const jdn = julianToJdn(p.year, p.month, p.day);
    const g = jdnToGregorian(jdn);
    return {
      unifiedYear: g.year,
      unifiedIso: `${g.year}-${String(g.month).padStart(2, '0')}-${String(g.day).padStart(2, '0')}`,
      jdn,
      inDualWindow: true,
    };
  }
  const jdn = gregorianToJdn(p.year, p.month, p.day);
  return {
    unifiedYear: p.year,
    unifiedIso: `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`,
    jdn,
    inDualWindow: true,
  };
}

function validateRecordCalendarConsistency(relFromPublic, entityLabel, record, startYear, endYear) {
  const style = record.calendarStyle;
  const dateFields = [
    ['startDate', record.startDate, startYear],
    ['endDate', record.endDate, endYear],
  ];

  if (style !== undefined) {
    if (typeof style !== 'string' || !VALID_CALENDAR_STYLES.has(style)) {
      addError(relFromPublic, `${entityLabel}: недопустимый calendarStyle ("${style}"). Ожидается julian, gregorian или both.`);
      return;
    }

    if (style === 'both') {
      const validRawDates = dateFields
        .filter(([, raw]) => typeof raw === 'string' && DATE_REGEX.test(raw.trim()))
        .map(([df, raw]) => [df, raw.trim()]);
      let hasDualWindowDate = false;
      for (const [df, raw] of validRawDates) {
        if (isBeforeGregorianIntro(raw, style)) {
          addError(
            relFromPublic,
            `${entityLabel}: calendarStyle="both" недопустим для ${df}="${raw}" (до введения григорианского календаря 15 октября 1582 г.). Используйте "julian".`,
          );
        } else if (!isModernGregorianEra(raw, style)) {
          hasDualWindowDate = true;
        }
      }
      if (validRawDates.length > 0 && !hasDualWindowDate) {
        addError(
          relFromPublic,
          `${entityLabel}: calendarStyle="both" недопустим, так как все указанные даты относятся к периоду после реформы 14 февраля 1918 г. Используйте "gregorian".`,
        );
      }
    } else {
      for (const [df, raw] of dateFields) {
        if (typeof raw !== 'string' || !DATE_REGEX.test(raw.trim())) continue;
        if (style === 'julian' && isModernGregorianEra(raw, style)) {
          addError(
            relFromPublic,
            `${entityLabel}: calendarStyle="julian" недопустим для ${df}="${raw}" (после реформы 14 февраля 1918 г.). Используйте "gregorian".`,
          );
        } else if (style === 'gregorian' && isBeforeGregorianIntro(raw, style)) {
          addError(
            relFromPublic,
            `${entityLabel}: calendarStyle="gregorian" недопустим для ${df}="${raw}" (до 15 октября 1582 г.). Используйте "julian".`,
          );
        }
      }
    }

    // ПСИ-предохранитель: дореволюционные российские карточки с точной датой в окне 1582–1918 не должны скрывать ст. ст. через "gregorian"
    const isWorldOrCampaignFile =
      relFromPublic.startsWith('data/world') || relFromPublic.startsWith('data/campaigns/');
    const isGlobalMacroEvent = record.id === '1914-ww1';
    if (
      !isWorldOrCampaignFile &&
      !isGlobalMacroEvent &&
      style === 'gregorian' &&
      isDateInDualCalendarWindow(record.startDate, style)
    ) {
      addWarning(
        relFromPublic,
        `${entityLabel}: российское событие с дореволюционной датой startDate="${record.startDate}" использует calendarStyle="gregorian" вместо "both" или "julian".`,
      );
    }
  } else if (
    isDateInDualCalendarWindow(record.startDate) ||
    isDateInDualCalendarWindow(record.endDate) ||
    isTransitionYearPreciseDate(record.startDate) ||
    isTransitionYearPreciseDate(record.endDate)
  ) {
    addWarning(
      relFromPublic,
      `${entityLabel}: точная дата в окне 1582–1918 гг. (включая переходные годы 1582 и 1918) не размечена полем calendarStyle.`,
    );
  }

  for (const [df, raw, expectedYear] of dateFields) {
    if (typeof raw !== 'string' || !DATE_REGEX.test(raw.trim()) || typeof expectedYear !== 'number') continue;
    const info = resolveUnifiedDateInfo(raw, style);
    if (info && info.unifiedYear !== expectedYear) {
      const yearField = df === 'startDate' ? 'startYear' : 'endYear';
      addWarning(
        relFromPublic,
        `${entityLabel}: расхождение года между ${yearField}=${expectedYear} и единым григорианским годом ${df}="${raw}" (${info.unifiedYear}, calendarStyle="${style ?? 'auto'}").`,
      );
    }
  }
}

function validateRecordSources(relFromPublic, entityLabel, record) {
  if (record.sources === undefined) return;
  if (!Array.isArray(record.sources)) {
    addError(relFromPublic, `${entityLabel}: поле "sources" должно быть массивом объектов.`);
    return;
  }
  const seenCitations = new Set();
  record.sources.forEach((src, sIdx) => {
    if (!isPlainObject(src)) {
      addError(relFromPublic, `${entityLabel}: sources[${sIdx}] должен быть объектом.`);
      return;
    }
    if (typeof src.type !== 'string' || !VALID_SOURCE_TYPES.has(src.type.trim())) {
      addError(
        relFromPublic,
        `${entityLabel}: sources[${sIdx}] имеет недопустимый type ("${src.type}"). Ожидается primary, document, historiography или reference.`,
      );
    }
    if (typeof src.citation !== 'string' || src.citation.trim().length < 6) {
      addError(
        relFromPublic,
        `${entityLabel}: sources[${sIdx}] должен содержать непустую библиографическую строку "citation".`,
      );
    } else {
      const norm = src.citation.trim().toLowerCase();
      if (seenCitations.has(norm)) {
        addWarning(relFromPublic, `${entityLabel}: дублирующийся источник в sources[${sIdx}].`);
      } else {
        seenCitations.add(norm);
      }
    }
    if (src.note !== undefined && (typeof src.note !== 'string' || !src.note.trim())) {
      addError(relFromPublic, `${entityLabel}: sources[${sIdx}].note должно быть непустой строкой.`);
    }
    if (src.url !== undefined && (typeof src.url !== 'string' || !HTTPS_URL_REGEX.test(src.url.trim()))) {
      addError(
        relFromPublic,
        `${entityLabel}: sources[${sIdx}].url ("${src.url}") должен быть корректным https:// URL.`,
      );
    }
  });
}

const TRUNCATED_PREREQ_REGEX =
  /(?:^|[\s(«])(?:им|ст|н|кн|обл|губ|р|о|оз|дер|св|ул|пр|см|ок|тыс|млн|[А-ЯЁ])\.?$/;
const VALID_ERA_YEAR_ENDING_REGEX = /(?:\d{3,4}\s+г\.|\d{3,4}[–-]\d{3,4}\s+гг\.|[IVX]+\s+в\.|[IVX]+[–-][IVX]+\s+вв\.)$/;

const CORE_SOURCE_REQUIRED_FILES = new Set([
  'data/rulers.json',
  'data/wars.json',
  'data/economics.json',
  'data/diplomacy.json',
  'data/world.json',
  'data/world_diplomacy.json',
  'data/world_economy.json',
  'data/world_science.json',
  'data/world_medicine.json',
  'data/world_literature.json',
  'data/world_arts_arch.json',
  'data/world_thought.json',
]);

function validatePrerequisitesIntegrity(relFromPublic, entityLabel, prerequisites) {
  const items = Array.isArray(prerequisites)
    ? prerequisites
    : typeof prerequisites === 'string'
      ? [prerequisites]
      : [];
  items.forEach((raw, idx) => {
    if (typeof raw !== 'string') return;
    const trimmed = raw.trim();
    if (!trimmed) return;
    const openParens = (trimmed.match(/\(/g) || []).length;
    const closeParens = (trimmed.match(/\)/g) || []).length;
    if (openParens > closeParens) {
      addWarning(
        relFromPublic,
        `${entityLabel}: prerequisites[${idx}] содержит незакрытую скобку («…${trimmed.slice(-28)}»).`,
      );
      return;
    }
    if (VALID_ERA_YEAR_ENDING_REGEX.test(trimmed)) return;
    if (TRUNCATED_PREREQ_REGEX.test(trimmed)) {
      addWarning(
        relFromPublic,
        `${entityLabel}: prerequisites[${idx}] выглядит оборванным на сокращении или инициале («…${trimmed.slice(-28)}»).`,
      );
    }
  });
}

const errors = [];
const warnings = [];
const styleNotes = [];

const STYLE_CLICHE_STEMS = [
  'триумф', 'грандиозн', 'легендарн', 'гениальн', 'величайш', 'блестящ',
  'сокрушительн', 'героическ', 'эпохальн', 'титаническ', 'феноменальн',
  'молниеносн', 'чудовищн', 'безупречн', 'беспрецедентн', 'жесточайш',
  'оглушительн', 'невиданн', 'потрясающ', 'невероятн', 'непревзойд',
  'блистательн', 'бессмертн', 'немеркнущ', 'величественн', 'мощнейш',
  'уникальн', 'кровав', 'катастрофическ', 'трагическ', 'агони', 'надлом',
  'сговор', 'позорн', 'унизительн', 'беспощадн', 'вероломн', 'шедевр',
  'подлинн', 'великолепн', 'редчайш', 'мгновенн', 'громово', 'громовы',
];
const STYLE_CLICHE_REGEX = new RegExp(`(?<![а-яё])(${STYLE_CLICHE_STEMS.join('|')})[а-яё]*`, 'gi');
const STYLE_WHITELIST_REGEX =
  /триумфальн[а-яё]*\s+(арк|ворот|колонн|площад)|кровав[а-яё]*\s+воскресень|сулейман[а-яё\sI()кануни]*великолепн|бессмерт(ие|ии|ию|ия)|б\.\s*в\.\s*громов[а-яё]*/i;

function addError(file, msg) {
  errors.push(`[ERROR] ${file}: ${msg}`);
}

function addWarning(file, msg) {
  warnings.push(`[WARN]  ${file}: ${msg}`);
}

function auditStyleText(file, entityLabel, fieldName, rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) return;
  const cleaned = rawText.replace(/«[^»]*»/g, '«…»');
  for (const m of cleaned.matchAll(STYLE_CLICHE_REGEX)) {
    const idx = m.index ?? 0;
    const ctx = cleaned.slice(Math.max(0, idx - 25), Math.min(cleaned.length, idx + m[0].length + 30));
    if (STYLE_WHITELIST_REGEX.test(ctx)) continue;
    styleNotes.push(`[STYLE] ${file} | ${entityLabel} (${fieldName}): «${m[0]}» — …${ctx.trim()}…`);
  }
}

function auditRecordAcademicStyle(file, entityLabel, record, isRuler = false) {
  if (isRuler) {
    auditStyleText(file, entityLabel, 'reignTitle', record.reignTitle);
    auditStyleText(file, entityLabel, 'reignThesis', record.reignThesis);
    auditStyleText(file, entityLabel, 'biography', record.biography);
    auditStyleText(file, entityLabel, 'legacy', record.legacy);
    if (Array.isArray(record.keyActions)) {
      record.keyActions.forEach((ka, idx) => {
        auditStyleText(file, entityLabel, `keyActions[${idx}].title`, ka?.title);
        auditStyleText(file, entityLabel, `keyActions[${idx}].summary`, ka?.summary);
      });
    }
    if (Array.isArray(record.innerCircle)) {
      record.innerCircle.forEach((ic, idx) => {
        auditStyleText(file, entityLabel, `innerCircle[${idx}].role`, ic?.role);
        auditStyleText(file, entityLabel, `innerCircle[${idx}].connection`, ic?.connection);
      });
    }
    if (Array.isArray(record.family)) {
      record.family.forEach((rel, idx) => {
        auditStyleText(file, entityLabel, `family[${idx}].title`, rel?.title);
        auditStyleText(file, entityLabel, `family[${idx}].note`, rel?.note);
      });
    }
    return;
  }
  for (const fld of ['title', 'subtitle', 'details', 'outcome']) {
    auditStyleText(file, entityLabel, fld, record[fld]);
  }
  if (isPlainObject(record.outcomesByScope)) {
    if (typeof record.outcomesByScope.russia === 'string') {
      auditStyleText(file, entityLabel, 'outcomesByScope.russia', record.outcomesByScope.russia);
    }
    if (typeof record.outcomesByScope.world === 'string') {
      auditStyleText(file, entityLabel, 'outcomesByScope.world', record.outcomesByScope.world);
    }
  }
  if (Array.isArray(record.prerequisites)) {
    record.prerequisites.forEach((p, idx) => auditStyleText(file, entityLabel, `prerequisites[${idx}]`, p));
  }
  if (Array.isArray(record.subEvents)) {
    record.subEvents.forEach((se, idx) => {
      auditStyleText(file, entityLabel, `subEvents[${idx}].title`, se?.title);
      auditStyleText(file, entityLabel, `subEvents[${idx}].text`, se?.text ?? se?.description);
    });
  }
  if (Array.isArray(record.linksTo)) {
    record.linksTo.forEach((lnk, idx) => auditStyleText(file, entityLabel, `linksTo[${idx}].label`, lnk?.label));
  }
  if (isPlainObject(record.literaryProfile)) {
    for (const [k, v] of Object.entries(record.literaryProfile)) {
      if (typeof v === 'string') {
        auditStyleText(file, entityLabel, `literaryProfile.${k}`, v);
      }
    }
  }
  if (isPlainObject(record.operationProfile)) {
    for (const fld of ['theater', 'strategicObjective', 'resultSummary', 'historiographyNote']) {
      if (typeof record.operationProfile[fld] === 'string') {
        auditStyleText(file, entityLabel, `operationProfile.${fld}`, record.operationProfile[fld]);
      }
    }
    if (Array.isArray(record.operationProfile.turningPoints)) {
      record.operationProfile.turningPoints.forEach((tp, idx) => {
        auditStyleText(file, entityLabel, `operationProfile.turningPoints[${idx}]`, tp);
      });
    }
    if (Array.isArray(record.operationProfile.belligerents)) {
      record.operationProfile.belligerents.forEach((b, idx) => {
        if (isPlainObject(b)) {
          auditStyleText(file, entityLabel, `operationProfile.belligerents[${idx}].side`, b.side);
          auditStyleText(file, entityLabel, `operationProfile.belligerents[${idx}].forces`, b.forces);
          auditStyleText(file, entityLabel, `operationProfile.belligerents[${idx}].casualties`, b.casualties);
        }
      });
    }
  }
}

function isPlainObject(v) {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v));
}

function parseYearsFromPeriod(periodStr) {
  const matches = String(periodStr || '').match(/\b(\d{3,4})\b/g);
  const nums = (matches || []).map(Number).filter((n) => n >= 100 && n <= 2100);
  if (nums.length === 0) return null;
  const startYear = nums[0];
  const endYear = nums.length > 1 ? Math.max(...nums) : startYear;
  return { startYear, endYear: Math.max(startYear, endYear) };
}

function main() {
  if (!fs.existsSync(DATA_DIR)) {
    console.error(`[FATAL] Директория данных не найдена: ${DATA_DIR}`);
    process.exit(1);
  }

  const manifestPath = path.join(DATA_DIR, 'sync.manifest.json');
  let manifest = null;
  const knownEraIds = new Set();

  if (!fs.existsSync(manifestPath)) {
    addError('data/sync.manifest.json', 'Файл манифеста отсутствует.');
  } else {
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (!isPlainObject(manifest)) {
        addError('data/sync.manifest.json', 'Корень файла должен быть JSON-объектом.');
      } else {
        if (Array.isArray(manifest.macroEras)) {
          manifest.macroEras.forEach((era, idx) => {
            if (!isPlainObject(era) || typeof era.id !== 'string' || !era.id.trim()) {
              addError('data/sync.manifest.json', `macroEras[${idx}] не содержит валидного id.`);
            } else {
              knownEraIds.add(era.id.trim());
            }
          });
        }
      }
    } catch (err) {
      addError('data/sync.manifest.json', `Ошибка синтаксиса JSON: ${err.message}`);
    }
  }

  const normalizeEntityAlias = (raw) =>
    String(raw || '')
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

  const validPersonEntityIds = new Set();
  const validPlaceEntityIds = new Set();

  // Валидация канонических справочников сущностей (public/data/entities/persons.json, places.json)
  const personsRel = 'data/entities/persons.json';
  const personsAbs = path.join(PUBLIC_DIR, personsRel);
  if (fs.existsSync(personsAbs)) {
    try {
      const parsedPersons = JSON.parse(fs.readFileSync(personsAbs, 'utf8'));
      if (!isPlainObject(parsedPersons) || parsedPersons.entityType !== 'persons' || !Array.isArray(parsedPersons.entities)) {
        addError(personsRel, 'Корневая структура должна содержать entityType="persons" и массив "entities".');
      } else {
        const seenCanonicalKeys = new Map();
        const seenWikidataIds = new Map();
        const seenAliases = new Map();
        parsedPersons.entities.forEach((ent, idx) => {
          if (!isPlainObject(ent)) {
            addError(personsRel, `entities[${idx}] должен быть объектом.`);
            return;
          }
          const id = typeof ent.id === 'string' ? ent.id.trim() : '';
          if (!id || !PERSON_ENTITY_ID_REGEX.test(id)) {
            addError(personsRel, `entities[${idx}].id ("${id}") должен соответствовать формату person-[a-z0-9-]+.`);
          } else if (validPersonEntityIds.has(id)) {
            addError(personsRel, `Дублирующийся person entity id "${id}".`);
          } else {
            validPersonEntityIds.add(id);
          }

          const canonicalKey = typeof ent.canonicalKey === 'string' ? ent.canonicalKey.trim() : '';
          if (!canonicalKey) {
            addError(personsRel, `Персона "${id || idx}": отсутствует обязательное поле "canonicalKey".`);
          } else if (seenCanonicalKeys.has(canonicalKey)) {
            addError(personsRel, `Дублирующийся canonicalKey "${canonicalKey}" у "${id}" и "${seenCanonicalKeys.get(canonicalKey)}".`);
          } else {
            seenCanonicalKeys.set(canonicalKey, id || String(idx));
          }

          const displayName = typeof ent.displayName === 'string' ? ent.displayName.trim() : '';
          if (!displayName) {
            addError(personsRel, `Персона "${id || idx}": отсутствует обязательное поле "displayName".`);
          }

          if (ent.wikidataId !== undefined) {
            const qid = typeof ent.wikidataId === 'string' ? ent.wikidataId.trim() : '';
            if (!WIKIDATA_QID_REGEX.test(qid)) {
              addError(personsRel, `Персона "${id || idx}": некорректный wikidataId "${ent.wikidataId}" (ожидается Q...).`);
            } else if (seenWikidataIds.has(qid)) {
              addError(personsRel, `Дублирующийся wikidataId "${qid}" у "${id}" и "${seenWikidataIds.get(qid)}".`);
            } else {
              seenWikidataIds.set(qid, id || String(idx));
            }
          }

          if (ent.lifeYears !== undefined) {
            if (!isPlainObject(ent.lifeYears)) {
              addError(personsRel, `Персона "${id || idx}": поле "lifeYears" должно быть объектом.`);
            } else {
              const { birth, death } = ent.lifeYears;
              if (birth !== undefined && (typeof birth !== 'number' || !Number.isFinite(birth))) {
                addError(personsRel, `Персона "${id || idx}": lifeYears.birth должно быть числом.`);
              }
              if (death !== undefined && (typeof death !== 'number' || !Number.isFinite(death))) {
                addError(personsRel, `Персона "${id || idx}": lifeYears.death должно быть числом.`);
              }
              if (typeof birth === 'number' && typeof death === 'number' && birth > death) {
                addError(personsRel, `Персона "${id || idx}": lifeYears.birth (${birth}) > lifeYears.death (${death}).`);
              }
            }
          }

          if (!Array.isArray(ent.roles) || ent.roles.length === 0) {
            addError(personsRel, `Персона "${id || idx}": поле "roles" должно быть непустым массивом.`);
          } else {
            ent.roles.forEach((role) => {
              if (typeof role !== 'string' || !VALID_PERSON_ROLES.has(role)) {
                addError(personsRel, `Персона "${id || idx}": неизвестная роль "${role}".`);
              }
            });
          }

          if (!Array.isArray(ent.aliases) || ent.aliases.length === 0) {
            addError(personsRel, `Персона "${id || idx}": поле "aliases" должно быть непустым массивом строк.`);
          } else {
            const localNorms = new Set();
            [displayName, ...ent.aliases].forEach((al) => {
              if (typeof al !== 'string' || !al.trim()) {
                addError(personsRel, `Персона "${id || idx}": пустой или нестроковый псевдоним в aliases.`);
                return;
              }
              const norm = normalizeEntityAlias(al);
              if (!norm || localNorms.has(norm)) return;
              localNorms.add(norm);
              if (seenAliases.has(norm)) {
                addError(
                  personsRel,
                  `Коллизия псевдонима "${al}" (норм. "${norm}") между "${id}" и "${seenAliases.get(norm)}".`,
                );
              } else {
                seenAliases.set(norm, id || String(idx));
              }
            });
          }
        });
      }
    } catch (err) {
      addError(personsRel, `Ошибка синтаксиса JSON: ${err.message}`);
    }
  }

  const placesRel = 'data/entities/places.json';
  const placesAbs = path.join(PUBLIC_DIR, placesRel);
  if (fs.existsSync(placesAbs)) {
    try {
      const parsedPlaces = JSON.parse(fs.readFileSync(placesAbs, 'utf8'));
      if (!isPlainObject(parsedPlaces) || parsedPlaces.entityType !== 'places' || !Array.isArray(parsedPlaces.entities)) {
        addError(placesRel, 'Корневая структура должна содержать entityType="places" и массив "entities".');
      } else {
        const seenWikidataIds = new Map();
        const seenAliases = new Map();
        parsedPlaces.entities.forEach((ent, idx) => {
          if (!isPlainObject(ent)) {
            addError(placesRel, `entities[${idx}] должен быть объектом.`);
            return;
          }
          const id = typeof ent.id === 'string' ? ent.id.trim() : '';
          if (!id || !PLACE_ENTITY_ID_REGEX.test(id)) {
            addError(placesRel, `entities[${idx}].id ("${id}") должен соответствовать формату place-[a-z0-9-]+.`);
          } else if (validPlaceEntityIds.has(id)) {
            addError(placesRel, `Дублирующийся place entity id "${id}".`);
          } else {
            validPlaceEntityIds.add(id);
          }

          const name = typeof ent.name === 'string' ? ent.name.trim() : '';
          if (!name) {
            addError(placesRel, `Топоним "${id || idx}": отсутствует обязательное поле "name".`);
          }

          if (ent.wikidataId !== undefined) {
            const qid = typeof ent.wikidataId === 'string' ? ent.wikidataId.trim() : '';
            if (!WIKIDATA_QID_REGEX.test(qid)) {
              addError(placesRel, `Топоним "${id || idx}": некорректный wikidataId "${ent.wikidataId}" (ожидается Q...).`);
            } else if (seenWikidataIds.has(qid)) {
              addError(placesRel, `Дублирующийся wikidataId "${qid}" у "${id}" и "${seenWikidataIds.get(qid)}".`);
            } else {
              seenWikidataIds.set(qid, id || String(idx));
            }
          }

          if (
            !Array.isArray(ent.coordinates) ||
            ent.coordinates.length !== 2 ||
            typeof ent.coordinates[0] !== 'number' ||
            typeof ent.coordinates[1] !== 'number' ||
            !Number.isFinite(ent.coordinates[0]) ||
            !Number.isFinite(ent.coordinates[1]) ||
            ent.coordinates[0] < -180 ||
            ent.coordinates[0] > 180 ||
            ent.coordinates[1] < -90 ||
            ent.coordinates[1] > 90
          ) {
            addError(placesRel, `Топоним "${id || idx}": coordinates должны быть парой [lon, lat] в пределах [-180..180, -90..90].`);
          }

          if (typeof ent.macroRegion !== 'string' || !VALID_PLACE_MACRO_REGIONS.has(ent.macroRegion)) {
            addError(placesRel, `Топоним "${id || idx}": недопустимый macroRegion "${ent.macroRegion}".`);
          }

          const collectedPlaceLabels = [name];
          if (!Array.isArray(ent.aliases) || ent.aliases.length === 0) {
            addError(placesRel, `Топоним "${id || idx}": поле "aliases" должно быть непустым массивом строк.`);
          } else {
            ent.aliases.forEach((al) => {
              if (typeof al !== 'string' || !al.trim()) {
                addError(placesRel, `Топоним "${id || idx}": пустой или нестроковый синоним в aliases.`);
              } else {
                collectedPlaceLabels.push(al.trim());
              }
            });
          }

          if (ent.historicalNames !== undefined) {
            if (!Array.isArray(ent.historicalNames)) {
              addError(placesRel, `Топоним "${id || idx}": поле "historicalNames" должно быть массивом.`);
            } else {
              ent.historicalNames.forEach((hn, hIdx) => {
                if (!isPlainObject(hn) || typeof hn.name !== 'string' || !hn.name.trim()) {
                  addError(placesRel, `Топоним "${id || idx}": historicalNames[${hIdx}] должен содержать непустое "name".`);
                  return;
                }
                if (
                  typeof hn.fromYear === 'number' &&
                  typeof hn.toYear === 'number' &&
                  hn.fromYear > hn.toYear
                ) {
                  addError(
                    placesRel,
                    `Топоним "${id || idx}": historicalNames[${hIdx}] fromYear (${hn.fromYear}) > toYear (${hn.toYear}).`,
                  );
                }
                collectedPlaceLabels.push(hn.name.trim());
              });
            }
          }

          const localNorms = new Set();
          collectedPlaceLabels.forEach((lbl) => {
            const norm = normalizeEntityAlias(lbl);
            if (!norm || localNorms.has(norm)) return;
            localNorms.add(norm);
            if (seenAliases.has(norm)) {
              addError(
                placesRel,
                `Коллизия топонима "${lbl}" (норм. "${norm}") между "${id}" и "${seenAliases.get(norm)}".`,
              );
            } else {
              seenAliases.set(norm, id || String(idx));
            }
          });
        });
      }
    } catch (err) {
      addError(placesRel, `Ошибка синтаксиса JSON: ${err.message}`);
    }
  }

  const moduleFiles = discoverTimelineModules(PUBLIC_DIR, manifest?.mountedFiles);
  const allBranchesById = new Map();
  const allNodesById = new Map();
  const allRulersById = new Map();
  const collectedLinks = [];
  const collectedNodes = [];
  const collectedRulerActionLinks = [];
  const collectedRulerFamilyLinks = [];
  const collectedCampaignParents = [];
  const syncTagsSet = new Set();
  const sourcesStats = { total: 0, withSources: 0, byFile: new Map() };
  let primaryExcerptCount = 0;
  let historiographyDebateCount = 0;

  const trackSourceCoverage = (relFromPublic, record) => {
    sourcesStats.total += 1;
    const hasSources = Array.isArray(record.sources) && record.sources.length > 0;
    if (hasSources) sourcesStats.withSources += 1;
    const entry = sourcesStats.byFile.get(relFromPublic) || { total: 0, withSources: 0 };
    entry.total += 1;
    if (hasSources) entry.withSources += 1;
    sourcesStats.byFile.set(relFromPublic, entry);
  };

  for (const { relFromPublic, data: parsed, parseError } of moduleFiles) {
    if (parseError) {
      addError(relFromPublic, `Ошибка синтаксиса JSON: ${parseError}`);
      continue;
    }

    if (!isPlainObject(parsed)) {
      addError(relFromPublic, 'Корень файла должен быть JSON-объектом.');
      continue;
    }

    if (typeof parsed.fileId !== 'string' || !parsed.fileId.trim()) {
      addError(relFromPublic, 'Отсутствует обязательное строковое поле "fileId".');
    }

    if (typeof parsed.path === 'string' && parsed.path.trim() !== relFromPublic) {
      addWarning(
        relFromPublic,
        `Поле "path" ("${parsed.path}") отличается от фактического пути ("${relFromPublic}").`,
      );
    }

    if (parsed.loadPolicy !== undefined) {
      if (typeof parsed.loadPolicy !== 'string' || !VALID_LOAD_POLICIES.has(parsed.loadPolicy)) {
        addError(
          relFromPublic,
          `Недопустимое значение loadPolicy ("${parsed.loadPolicy}"). Допустимы: eager, background, on_demand.`,
        );
      }
    }

    if (parsed.detailScope !== undefined) {
      if (typeof parsed.detailScope !== 'string' || !VALID_DETAIL_SCOPES.has(parsed.detailScope)) {
        addError(
          relFromPublic,
          `Недопустимое значение detailScope ("${parsed.detailScope}"). Допустимы: core, campaign.`,
        );
      }
    }

    if (parsed.campaignPack !== undefined) {
      if (!isPlainObject(parsed.campaignPack)) {
        addError(relFromPublic, 'Поле "campaignPack" должно быть объектом.');
      } else {
        const cp = parsed.campaignPack;
        const cpId = typeof cp.id === 'string' ? cp.id.trim() : '';
        if (!cpId) {
          addError(relFromPublic, 'campaignPack: отсутствует обязательное поле "id".');
        } else if (!TAG_FORMAT_REGEX.test(cpId)) {
          addError(relFromPublic, `campaignPack.id ("${cpId}") должен быть в формате kebab-case [a-z0-9-].`);
        }
        if (typeof cp.title !== 'string' || !cp.title.trim()) {
          addError(relFromPublic, 'campaignPack: отсутствует обязательное поле "title".');
        }
        if (typeof cp.yearFrom !== 'number' || typeof cp.yearTo !== 'number') {
          addError(relFromPublic, 'campaignPack: поля "yearFrom" и "yearTo" должны быть числами.');
        } else if (cp.yearTo < cp.yearFrom) {
          addError(
            relFromPublic,
            `campaignPack: yearTo (${cp.yearTo}) меньше yearFrom (${cp.yearFrom}).`,
          );
        }
        if (cp.parentEventId !== undefined) {
          if (typeof cp.parentEventId !== 'string' || !cp.parentEventId.trim()) {
            addError(relFromPublic, 'campaignPack.parentEventId должен быть непустой строкой.');
          } else {
            collectedCampaignParents.push({
              file: relFromPublic,
              campaignId: cpId || relFromPublic,
              parentEventId: cp.parentEventId.trim(),
            });
          }
        }
        if (parsed.loadPolicy !== 'on_demand') {
          addWarning(
            relFromPublic,
            'Модуль с campaignPack должен объявлять "loadPolicy": "on_demand", чтобы не нагружать стартовую загрузку атласа.',
          );
        }
      }
    } else if (parsed.detailScope === 'campaign') {
      addError(
        relFromPublic,
        'Модуль с detailScope="campaign" обязан объявлять объект "campaignPack" (id, title, yearFrom, yearTo).',
      );
    }

    const declaredBranches = [];
    if (parsed.branch !== undefined) {
      if (!isPlainObject(parsed.branch)) {
        addError(relFromPublic, 'Поле "branch" должно быть объектом.');
      } else {
        declaredBranches.push(parsed.branch);
      }
    }
    if (parsed.branches !== undefined) {
      if (!Array.isArray(parsed.branches)) {
        addError(relFromPublic, 'Поле "branches" должно быть массивом.');
      } else {
        declaredBranches.push(...parsed.branches);
      }
    }

    if (declaredBranches.length === 0) {
      addWarning(relFromPublic, 'Не объявлено ни одной ветки ("branch" или "branches"). События попадут в авто-ветку.');
    }

    declaredBranches.forEach((br, idx) => {
      const ctx = `branch[${idx}]`;
      if (!isPlainObject(br)) {
        addError(relFromPublic, `${ctx} должен быть объектом.`);
        return;
      }

      const id = typeof br.id === 'string' ? br.id.trim() : '';
      if (!id) {
        addError(relFromPublic, `${ctx}: отсутствует обязательное поле "id".`);
        return;
      }

      if (allBranchesById.has(id)) {
        addError(
          relFromPublic,
          `${ctx}: дублирующийся id ветки "${id}" (уже объявлен в ${allBranchesById.get(id).file}).`,
        );
      } else {
        allBranchesById.set(id, { ...br, id, file: relFromPublic });
      }

      for (const reqField of ['gitName', 'label', 'short', 'color']) {
        if (typeof br[reqField] !== 'string' || !br[reqField].trim()) {
          addError(relFromPublic, `Ветка "${id}": отсутствует обязательное поле "${reqField}".`);
        }
      }

      if (typeof br.color === 'string' && br.color.trim() && !HEX_COLOR_REGEX.test(br.color.trim())) {
        addError(relFromPublic, `Ветка "${id}": недопустимый цвет "${br.color}" — требуется строгий 6-значный HEX-формат (#RRGGBB).`);
      }

      if (
        br.badgeClass !== undefined &&
        (typeof br.badgeClass !== 'string' || !br.badgeClass.trim() || !SAFE_BADGE_CLASS_REGEX.test(br.badgeClass.trim()))
      ) {
        addError(relFromPublic, `Ветка "${id}": поле "badgeClass" содержит недопустимые символы.`);
      }

      if (br.category !== undefined && !VALID_CATEGORIES.has(br.category)) {
        addError(
          relFromPublic,
          `Ветка "${id}": недопустимая категория "${br.category}". Допустимы: ${Array.from(VALID_CATEGORIES).join(', ')}.`,
        );
      }

      if (br.parentBranchId !== undefined) {
        if (typeof br.parentBranchId !== 'string' || !br.parentBranchId.trim()) {
          addError(relFromPublic, `Ветка "${id}": "parentBranchId" должен быть непустой строкой.`);
        } else if (br.parentBranchId.trim() === id) {
          addError(relFromPublic, `Ветка "${id}": не может ссылаться сама на себя через parentBranchId.`);
        }
      }
    });

    const isRulers = Array.isArray(parsed.rulers);
    const isBranchNodes = Array.isArray(parsed.nodes);

    if (!isRulers && !isBranchNodes) {
      addError(relFromPublic, 'Файл должен содержать массив "nodes" (для тематических веток) или "rulers" (для правителей).');
      continue;
    }

    if (isRulers) {
      parsed.rulers.forEach((r, idx) => {
        if (!isPlainObject(r)) {
          addError(relFromPublic, `rulers[${idx}] должен быть объектом.`);
          return;
        }
        const rId = typeof r.id === 'string' ? r.id.trim() : '';
        if (!rId) {
          addError(relFromPublic, `rulers[${idx}]: отсутствует "id".`);
          return;
        }
        if (allRulersById.has(rId)) {
          addError(relFromPublic, `rulers[${idx}]: дублирующийся id "${rId}".`);
        } else {
          allRulersById.set(rId, relFromPublic);
        }

        if (typeof r.startYear !== 'number' || typeof r.endYear !== 'number') {
          addError(relFromPublic, `Правитель "${rId}": startYear и endYear должны быть числами.`);
        } else if (r.endYear < r.startYear) {
          addError(relFromPublic, `Правитель "${rId}": endYear (${r.endYear}) меньше startYear (${r.startYear}).`);
        }

        if (knownEraIds.size > 0 && r.eraId && !knownEraIds.has(r.eraId)) {
          addWarning(relFromPublic, `Правитель "${rId}": eraId "${r.eraId}" не найден в sync.manifest.json.`);
        }

        for (const df of ['startDate', 'endDate']) {
          if (r[df] !== undefined && (typeof r[df] !== 'string' || !DATE_REGEX.test(r[df].trim()))) {
            addError(relFromPublic, `Правитель "${rId}": неверный формат ${df} ("${r[df]}"). Ожидается YYYY, YYYY-MM или YYYY-MM-DD.`);
          }
        }

        validateRecordCalendarConsistency(relFromPublic, `Правитель "${rId}"`, r, r.startYear, r.endYear);
        validateRecordSources(relFromPublic, `Правитель "${rId}"`, r);
        trackSourceCoverage(relFromPublic, r);
        auditRecordAcademicStyle(relFromPublic, `Правитель "${rId}"`, r, true);

        if (r.center !== undefined && (typeof r.center !== 'string' || !r.center.trim())) {
          addError(relFromPublic, `Правитель "${rId}": поле "center" должно быть непустой строкой.`);
        }

        for (const optStr of ['lifeYears', 'dynastyOrTitle', 'biography', 'legacy']) {
          if (r[optStr] !== undefined && (typeof r[optStr] !== 'string' || !r[optStr].trim())) {
            addError(relFromPublic, `Правитель "${rId}": поле "${optStr}" должно быть непустой строкой.`);
          }
        }

        if (r.keyActions !== undefined) {
          if (!Array.isArray(r.keyActions)) {
            addError(relFromPublic, `Правитель "${rId}": поле "keyActions" должно быть массивом.`);
          } else {
            r.keyActions.forEach((ka, kIdx) => {
              if (!isPlainObject(ka) || typeof ka.title !== 'string' || !ka.title.trim() || typeof ka.summary !== 'string' || !ka.summary.trim()) {
                addError(relFromPublic, `Правитель "${rId}": keyActions[${kIdx}] должен содержать непустые "title" и "summary".`);
                return;
              }
              if (ka.eventId !== undefined) {
                if (typeof ka.eventId !== 'string' || !ka.eventId.trim()) {
                  addError(relFromPublic, `Правитель "${rId}": keyActions[${kIdx}].eventId должен быть непустой строкой.`);
                } else {
                  collectedRulerActionLinks.push({
                    file: relFromPublic,
                    rulerId: rId,
                    actionIndex: kIdx,
                    eventId: ka.eventId.trim(),
                  });
                }
              }
            });
          }
        }

        if (r.innerCircle !== undefined) {
          if (!Array.isArray(r.innerCircle)) {
            addError(relFromPublic, `Правитель "${rId}": поле "innerCircle" должно быть массивом.`);
          } else {
            r.innerCircle.forEach((ic, cIdx) => {
              if (
                !isPlainObject(ic) ||
                typeof ic.name !== 'string' ||
                !ic.name.trim() ||
                typeof ic.role !== 'string' ||
                !ic.role.trim() ||
                typeof ic.connection !== 'string' ||
                !ic.connection.trim()
              ) {
                addError(relFromPublic, `Правитель "${rId}": innerCircle[${cIdx}] должен содержать непустые "name", "role" и "connection".`);
                return;
              }
              if (!VALID_RULER_RELATION_TYPES.has(ic.relationType)) {
                addError(
                  relFromPublic,
                  `Правитель "${rId}": innerCircle[${cIdx}].relationType ("${ic.relationType}") недопустим. Ожидается: ${Array.from(VALID_RULER_RELATION_TYPES).join(', ')}.`,
                );
              }
            });
          }
        }

        if (r.family !== undefined) {
          if (!Array.isArray(r.family)) {
            addError(relFromPublic, `Правитель "${rId}": поле "family" должно быть массивом.`);
          } else {
            r.family.forEach((rel, fIdx) => {
              if (
                !isPlainObject(rel) ||
                typeof rel.name !== 'string' ||
                !rel.name.trim() ||
                typeof rel.relation !== 'string' ||
                !rel.relation.trim()
              ) {
                addError(
                  relFromPublic,
                  `Правитель "${rId}": family[${fIdx}] должен содержать непустые "name" и "relation".`,
                );
                return;
              }
              if (!VALID_RULER_KINSHIP_GROUPS.has(rel.group)) {
                addError(
                  relFromPublic,
                  `Правитель "${rId}": family[${fIdx}].group ("${rel.group}") недопустим. Ожидается: ${Array.from(VALID_RULER_KINSHIP_GROUPS).join(', ')}.`,
                );
              }
              if (rel.rulerId !== undefined) {
                if (typeof rel.rulerId !== 'string' || !rel.rulerId.trim()) {
                  addError(
                    relFromPublic,
                    `Правитель "${rId}": family[${fIdx}].rulerId должен быть непустой строкой.`,
                  );
                } else if (rel.rulerId.trim() === rId) {
                  addError(
                    relFromPublic,
                    `Правитель "${rId}": family[${fIdx}].rulerId не может ссылаться сам на себя.`,
                  );
                } else {
                  collectedRulerFamilyLinks.push({
                    file: relFromPublic,
                    rulerId: rId,
                    familyIndex: fIdx,
                    targetRulerId: rel.rulerId.trim(),
                  });
                }
              }
              for (const optField of ['lifeYears', 'title', 'note', 'personKey']) {
                if (rel[optField] !== undefined && (typeof rel[optField] !== 'string' || !rel[optField].trim())) {
                  addError(
                    relFromPublic,
                    `Правитель "${rId}": family[${fIdx}].${optField} должен быть непустой строкой.`,
                  );
                }
              }
            });
          }
        }
      });
    }

    if (isBranchNodes) {
      parsed.nodes.forEach((node, idx) => {
        if (!isPlainObject(node)) {
          addError(relFromPublic, `nodes[${idx}] должен быть объектом.`);
          return;
        }

        const nId = typeof node.id === 'string' ? node.id.trim() : '';
        if (!nId) {
          addError(relFromPublic, `nodes[${idx}]: отсутствует обязательное поле "id".`);
          return;
        }

        const parsedPeriod = parseYearsFromPeriod(node.period);
        const startYear = typeof node.startYear === 'number' ? node.startYear : parsedPeriod?.startYear;
        const endYear = typeof node.endYear === 'number' ? node.endYear : (parsedPeriod?.endYear ?? startYear);

        if (allNodesById.has(nId)) {
          addError(
            relFromPublic,
            `nodes[${idx}]: дублирующийся id узла "${nId}" (уже существует в ${allNodesById.get(nId).file}).`,
          );
        } else {
          allNodesById.set(nId, { file: relFromPublic, node, startYear, endYear });
        }

        for (const reqStr of ['title', 'subtitle', 'details', 'task', 'period', 'region', 'type']) {
          if (typeof node[reqStr] !== 'string' || !node[reqStr].trim()) {
            const level = reqStr === 'region' || reqStr === 'type' ? addWarning : addError;
            level(relFromPublic, `Узел "${nId}": пустое или отсутствующее поле "${reqStr}".`);
          }
        }

        if (typeof startYear !== 'number' || !Number.isFinite(startYear)) {
          addError(relFromPublic, `Узел "${nId}": невозможно определить startYear (укажите число "startYear" или год в "period").`);
        } else if (typeof endYear === 'number' && endYear < startYear) {
          addError(relFromPublic, `Узел "${nId}": endYear (${endYear}) меньше startYear (${startYear}).`);
        }

        for (const df of ['startDate', 'endDate']) {
          if (node[df] !== undefined) {
            if (typeof node[df] !== 'string' || !EDTF_DATE_REGEX.test(node[df].trim())) {
              addError(
                relFromPublic,
                `Узел "${nId}": неверный формат ${df} ("${node[df]}"). Используйте YYYY, YYYY-MM, YYYY-MM-DD или EDTF (~YYYY, [YYYY..YYYY]).`,
              );
            }
          }
        }

        if (node.dateCertainty !== undefined) {
          if (typeof node.dateCertainty !== 'string' || !VALID_DATE_CERTAINTIES.has(node.dateCertainty)) {
            addError(
              relFromPublic,
              `Узел "${nId}": недопустимое значение dateCertainty ("${node.dateCertainty}"). Ожидается exact, circa или interval.`,
            );
          }
        }

        if (node.earliestStartYear !== undefined) {
          if (typeof node.earliestStartYear !== 'number' || !Number.isFinite(node.earliestStartYear)) {
            addError(relFromPublic, `Узел "${nId}": поле earliestStartYear должно быть конечным числом.`);
          } else if (typeof startYear === 'number' && node.earliestStartYear > startYear) {
            addError(
              relFromPublic,
              `Узел "${nId}": earliestStartYear (${node.earliestStartYear}) больше startYear (${startYear}).`,
            );
          }
        }

        if (node.latestEndYear !== undefined) {
          if (typeof node.latestEndYear !== 'number' || !Number.isFinite(node.latestEndYear)) {
            addError(relFromPublic, `Узел "${nId}": поле latestEndYear должно быть конечным числом.`);
          } else if (typeof endYear === 'number' && node.latestEndYear < endYear) {
            addError(
              relFromPublic,
              `Узел "${nId}": latestEndYear (${node.latestEndYear}) меньше endYear (${endYear}).`,
            );
          }
        }

        validateRecordCalendarConsistency(relFromPublic, `Узел "${nId}"`, node, startYear, endYear);
        validateRecordSources(relFromPublic, `Узел "${nId}"`, node);
        trackSourceCoverage(relFromPublic, node);
        auditRecordAcademicStyle(relFromPublic, `Узел "${nId}"`, node, false);

        if (node.prerequisites !== undefined) {
          const isValidString = typeof node.prerequisites === 'string' && node.prerequisites.trim().length > 0;
          const isValidArray =
            Array.isArray(node.prerequisites) &&
            node.prerequisites.every((item) => typeof item === 'string' && item.trim().length > 0);
          if (!isValidString && !isValidArray) {
            addError(
              relFromPublic,
              `Узел "${nId}": поле "prerequisites" должно быть непустой строкой или массивом непустых строк.`,
            );
          } else {
            validatePrerequisitesIntegrity(relFromPublic, `Узел "${nId}"`, node.prerequisites);
          }
        }

        if (node.subEvents !== undefined) {
          if (!Array.isArray(node.subEvents)) {
            addError(relFromPublic, `Узел "${nId}": поле "subEvents" должно быть массивом.`);
          } else {
            node.subEvents.forEach((se, sIdx) => {
              const hasBodyText = typeof se?.text === 'string' || typeof se?.description === 'string';
              if (!isPlainObject(se) || typeof se.title !== 'string' || !hasBodyText) {
                addError(
                  relFromPublic,
                  `Узел "${nId}": subEvents[${sIdx}] должен содержать строковые "title" и "text" (или "description").`,
                );
              }
            });
          }
        }

        for (const tagField of ['syncTags', 'referenceTags']) {
          if (node[tagField] !== undefined) {
            if (!Array.isArray(node[tagField])) {
              addError(relFromPublic, `Узел "${nId}": поле "${tagField}" должно быть массивом строк.`);
            } else {
              node[tagField].forEach((tag) => {
                if (typeof tag !== 'string' || !tag.trim()) {
                  addError(relFromPublic, `Узел "${nId}": тег в ${tagField} должен быть непустой строкой.`);
                } else {
                  const trimmed = tag.trim();
                  if (!TAG_FORMAT_REGEX.test(trimmed)) {
                    addWarning(
                      relFromPublic,
                      `Узел "${nId}": тег "${trimmed}" в ${tagField} не соответствует строгому kebab-case (латиница [a-z0-9-]).`,
                    );
                  }
                  syncTagsSet.add(trimmed.toLowerCase());
                }
              });
            }
          }
        }

        if (node.personIds !== undefined) {
          if (!Array.isArray(node.personIds)) {
            addError(relFromPublic, `Узел "${nId}": поле "personIds" должно быть массивом строк.`);
          } else {
            node.personIds.forEach((pid) => {
              if (typeof pid !== 'string' || !PERSON_ENTITY_ID_REGEX.test(pid.trim())) {
                addError(relFromPublic, `Узел "${nId}": некорректный personId "${pid}".`);
              } else if (validPersonEntityIds.size > 0 && !validPersonEntityIds.has(pid.trim())) {
                addError(relFromPublic, `Узел "${nId}": personId "${pid}" отсутствует в data/entities/persons.json.`);
              }
            });
          }
        }

        if (node.placeIds !== undefined) {
          if (!Array.isArray(node.placeIds)) {
            addError(relFromPublic, `Узел "${nId}": поле "placeIds" должно быть массивом строк.`);
          } else {
            node.placeIds.forEach((plid) => {
              if (typeof plid !== 'string' || !PLACE_ENTITY_ID_REGEX.test(plid.trim())) {
                addError(relFromPublic, `Узел "${nId}": некорректный placeId "${plid}".`);
              } else if (validPlaceEntityIds.size > 0 && !validPlaceEntityIds.has(plid.trim())) {
                addError(relFromPublic, `Узел "${nId}": placeId "${plid}" отсутствует в data/entities/places.json.`);
              }
            });
          }
        }

        if (typeof node.campaignId === 'string' && node.campaignId.trim()) {
          const cid = node.campaignId.trim();
          if (!TAG_FORMAT_REGEX.test(cid)) {
            addWarning(
              relFromPublic,
              `Узел "${nId}": campaignId "${cid}" не соответствует строгому kebab-case (латиница [a-z0-9-]).`,
            );
          }
          syncTagsSet.add(cid.toLowerCase());
        }

        if (node.linksTo !== undefined) {
          if (!Array.isArray(node.linksTo)) {
            addError(relFromPublic, `Узел "${nId}": поле "linksTo" должно быть массивом.`);
          } else {
            node.linksTo.forEach((lnk, lIdx) => {
              if (!isPlainObject(lnk) || typeof lnk.targetId !== 'string' || !lnk.targetId.trim()) {
                addError(relFromPublic, `Узел "${nId}": linksTo[${lIdx}] должен содержать "targetId".`);
              } else {
                const linkType = typeof lnk.type === 'string' && lnk.type.trim() ? lnk.type.trim() : 'sync_context';
                if (lnk.type !== undefined && !VALID_LINK_TYPES.has(linkType)) {
                  addWarning(relFromPublic, `Узел "${nId}": нестандартный тип связи "${lnk.type}".`);
                }
                collectedLinks.push({
                  file: relFromPublic,
                  from: nId,
                  to: lnk.targetId.trim(),
                  type: linkType,
                  source: `linksTo[${lIdx}]`,
                });
              }
            });
          }
        }

        if (node.operationProfile !== undefined) {
          if (!isPlainObject(node.operationProfile)) {
            addError(relFromPublic, `Узел "${nId}": поле "operationProfile" должно быть объектом.`);
          } else {
            const op = node.operationProfile;
            if (op.belligerents !== undefined) {
              if (!Array.isArray(op.belligerents)) {
                addError(relFromPublic, `Узел "${nId}": operationProfile.belligerents должно быть массивом.`);
              } else {
                op.belligerents.forEach((b, bIdx) => {
                  if (!isPlainObject(b) || typeof b.side !== 'string' || !b.side.trim()) {
                    addError(
                      relFromPublic,
                      `Узел "${nId}": operationProfile.belligerents[${bIdx}] должен содержать непустую строку "side".`,
                    );
                  }
                  if (b && b.commanders !== undefined && !Array.isArray(b.commanders)) {
                    addError(
                      relFromPublic,
                      `Узел "${nId}": operationProfile.belligerents[${bIdx}].commanders должно быть массивом строк.`,
                    );
                  }
                });
              }
            }
            if (op.turningPoints !== undefined) {
              if (
                !Array.isArray(op.turningPoints) ||
                op.turningPoints.some((tp) => typeof tp !== 'string' || !tp.trim())
              ) {
                addError(
                  relFromPublic,
                  `Узел "${nId}": operationProfile.turningPoints должно быть массивом непустых строк.`,
                );
              }
            }
          }
        }

        if (node.outcomesByScope !== undefined) {
          if (!isPlainObject(node.outcomesByScope)) {
            addError(relFromPublic, `Узел "${nId}": поле "outcomesByScope" должно быть объектом.`);
          } else {
            const os = node.outcomesByScope;
            if (os.russia !== undefined && (typeof os.russia !== 'string' || !os.russia.trim())) {
              addError(relFromPublic, `Узел "${nId}": outcomesByScope.russia должно быть непустой строкой.`);
            }
            if (os.world !== undefined && (typeof os.world !== 'string' || !os.world.trim())) {
              addError(relFromPublic, `Узел "${nId}": outcomesByScope.world должно быть непустой строкой.`);
            }
            if (!os.russia && !os.world) {
              addError(
                relFromPublic,
                `Узел "${nId}": outcomesByScope должно содержать хотя бы одно из полей "russia" или "world".`,
              );
            }
          }
        }

        if (node.primaryExcerpt !== undefined) {
          if (!isPlainObject(node.primaryExcerpt)) {
            addError(relFromPublic, `Узел "${nId}": поле "primaryExcerpt" должно быть объектом.`);
          } else {
            const text = typeof node.primaryExcerpt.text === 'string' ? node.primaryExcerpt.text.trim() : '';
            const source = typeof node.primaryExcerpt.source === 'string' ? node.primaryExcerpt.source.trim() : '';
            if (!text) {
              addError(relFromPublic, `Узел "${nId}": primaryExcerpt.text должно быть непустой строкой.`);
            } else if (text.length > PRIMARY_EXCERPT_MAX_CHARS) {
              addError(
                relFromPublic,
                `Узел "${nId}": primaryExcerpt.text превышает лимит ${PRIMARY_EXCERPT_MAX_CHARS} символов (сейчас ${text.length}).`,
              );
            }
            if (source.length < 4) {
              addError(relFromPublic, `Узел "${nId}": primaryExcerpt.source должно содержать библиографическую ссылку.`);
            }
            if (text && text.length <= PRIMARY_EXCERPT_MAX_CHARS && source.length >= 4) {
              primaryExcerptCount += 1;
            }
          }
        }

        if (node.historiographyDebate !== undefined) {
          if (!Array.isArray(node.historiographyDebate) || node.historiographyDebate.length === 0) {
            addError(relFromPublic, `Узел "${nId}": поле "historiographyDebate" должно быть непустым массивом.`);
          } else {
            node.historiographyDebate.forEach((hd, hIdx) => {
              if (!isPlainObject(hd) || typeof hd.view !== 'string' || !hd.view.trim() || typeof hd.summary !== 'string' || !hd.summary.trim()) {
                addError(
                  relFromPublic,
                  `Узел "${nId}": historiographyDebate[${hIdx}] должен содержать непустые строковые поля "view" и "summary".`,
                );
              } else {
                auditStyleText(relFromPublic, `Узел "${nId}"`, `historiographyDebate[${hIdx}].view`, hd.view);
                auditStyleText(relFromPublic, `Узел "${nId}"`, `historiographyDebate[${hIdx}].summary`, hd.summary);
              }
            });
            historiographyDebateCount += 1;
          }
        }

        collectedNodes.push({ file: relFromPublic, id: nId, task: node.task });
      });

      if (parsed.crossLinks !== undefined) {
        if (!Array.isArray(parsed.crossLinks)) {
          addError(relFromPublic, 'Поле "crossLinks" должно быть массивом.');
        } else {
          parsed.crossLinks.forEach((lnk, lIdx) => {
            if (!isPlainObject(lnk) || typeof lnk.from !== 'string' || typeof lnk.to !== 'string') {
              addError(relFromPublic, `crossLinks[${lIdx}] должен содержать "from", "to" и "label".`);
            } else {
              const linkType = typeof lnk.type === 'string' && lnk.type.trim() ? lnk.type.trim() : 'sync_context';
              if (lnk.type !== undefined && !VALID_LINK_TYPES.has(linkType)) {
                addWarning(relFromPublic, `crossLinks[${lIdx}]: нестандартный тип связи "${lnk.type}".`);
              }
              collectedLinks.push({
                file: relFromPublic,
                from: lnk.from.trim(),
                to: lnk.to.trim(),
                type: linkType,
                source: `crossLinks[${lIdx}]`,
              });
            }
          });
        }
      }
    }
  }

  // Проверка иерархии веток (циклы — ошибка, отсутствующий внешний родитель — предупреждение)
  for (const [id, br] of allBranchesById.entries()) {
    if (br.parentBranchId) {
      const parentId = br.parentBranchId.trim();
      if (!allBranchesById.has(parentId)) {
        addWarning(br.file, `Ветка "${id}": родительская ветка "${parentId}" сейчас не найдена среди файлов в public/data/.`);
      } else {
        const visited = new Set([id]);
        let cur = allBranchesById.get(parentId);
        while (cur && cur.parentBranchId) {
          const nextParentId = cur.parentBranchId.trim();
          if (visited.has(nextParentId)) {
            addError(br.file, `Обнаружен цикл иерархии parentBranchId с участием ветки "${id}".`);
            break;
          }
          visited.add(nextParentId);
          cur = allBranchesById.get(nextParentId);
        }
      }
    }
  }

  // Проверка соответствия node.task объявленным веткам
  for (const item of collectedNodes) {
    if (!item.task) continue;
    const br = allBranchesById.get(item.task);
    if (!br) {
      addWarning(item.file, `Узел "${item.id}" ссылается на ветку "${item.task}", не объявленную в "branch"/"branches" (будет создана авто-ветка).`);
    } else if (br.isGroup) {
      addError(item.file, `Узел "${item.id}" привязан к группе "${item.task}" (isGroup: true). Привязывайте узлы к дочерним/листовым веткам.`);
    }
  }

  // Проверка целостности eventId в ключевых деяниях правителей
  for (const item of collectedRulerActionLinks) {
    if (!allNodesById.has(item.eventId)) {
      addError(
        item.file,
        `Правитель "${item.rulerId}": keyActions[${item.actionIndex}].eventId ссылается на несуществующий узел "${item.eventId}".`,
      );
    }
  }

  // Проверка целостности rulerId в родственных связях правителей
  for (const item of collectedRulerFamilyLinks) {
    if (!allRulersById.has(item.targetRulerId)) {
      addError(
        item.file,
        `Правитель "${item.rulerId}": family[${item.familyIndex}].rulerId ссылается на несуществующего правителя "${item.targetRulerId}".`,
      );
    }
  }

  // Проверка целостности parentEventId в пакетах кампаний
  for (const item of collectedCampaignParents) {
    if (!allNodesById.has(item.parentEventId)) {
      addError(
        item.file,
        `campaignPack "${item.campaignId}": parentEventId ссылается на несуществующий узел "${item.parentEventId}".`,
      );
    }
  }

  // Проверка путей явно зарегистрированных модулей
  if (manifest && Array.isArray(manifest.mountedFiles)) {
    const diskModuleRelPaths = new Set(moduleFiles.map((item) => item.relFromPublic));
    const mountedPaths = new Set();
    manifest.mountedFiles.forEach((entry, idx) => {
      if (!isPlainObject(entry) || typeof entry.path !== 'string' || !entry.path.trim()) {
        addError('data/sync.manifest.json', `manifest.mountedFiles[${idx}]: отсутствует корректное поле "path".`);
        return;
      }
      const norm = entry.path.trim().replace(/^(?:\.\/|\/)+/, '');
      if (mountedPaths.has(norm)) {
        addError('data/sync.manifest.json', `manifest.mountedFiles[${idx}]: дублирующийся путь "${norm}".`);
      }
      mountedPaths.add(norm);
      if (!diskModuleRelPaths.has(norm)) {
        addError('data/sync.manifest.json', `manifest.mountedFiles[${idx}]: файл "${norm}" не найден в public/data/.`);
      }
    });

  }

  // Проверка ссылок (manifest.crossLinks + локальные linksTo/crossLinks)
  if (manifest && Array.isArray(manifest.crossLinks)) {
    manifest.crossLinks.forEach((lnk, idx) => {
      if (isPlainObject(lnk) && typeof lnk.from === 'string' && typeof lnk.to === 'string') {
        const linkType = typeof lnk.type === 'string' && lnk.type.trim() ? lnk.type.trim() : 'sync_context';
        if (lnk.type !== undefined && !VALID_LINK_TYPES.has(linkType)) {
          addWarning('data/sync.manifest.json', `manifest.crossLinks[${idx}]: нестандартный тип связи "${lnk.type}".`);
        }
        collectedLinks.push({
          file: 'data/sync.manifest.json',
          from: lnk.from.trim(),
          to: lnk.to.trim(),
          type: linkType,
          source: `manifest.crossLinks[${idx}]`,
        });
        auditStyleText('data/sync.manifest.json', `crossLink "${lnk.id || idx}"`, 'label', lnk.label);
      }
    });
  }

  const CAUSAL_TYPES = new Set(['triggers', 'enables', 'causes', 'consequence']);
  const causalVectorPairs = new Map();

  for (const lnk of collectedLinks) {
    if (lnk.from === lnk.to) {
      addError(lnk.file, `Связь ${lnk.source}: узел "${lnk.from}" ссылается сам на себя.`);
      continue;
    }
    const fromExists = allNodesById.has(lnk.from);
    const toExists = allNodesById.has(lnk.to);
    if (!fromExists) {
      addWarning(lnk.file, `Висячая связь (${lnk.source}): исходный узел "${lnk.from}" не найден (пропускается на сайте).`);
    }
    if (!toExists) {
      addWarning(lnk.file, `Висячая связь (${lnk.source}): целевой узел "${lnk.to}" не найден (пропускается на сайте).`);
    }
    if (!fromExists || !toExists) {
      continue;
    }

    // Проверка согласованности кодирования календарных дат между связанными узлами для одной астрономической даты (JDN)
    const fromNodeObj = allNodesById.get(lnk.from)?.node;
    const toNodeObj = allNodesById.get(lnk.to)?.node;
    if (fromNodeObj && toNodeObj) {
      const fromStyle = fromNodeObj.calendarStyle;
      const toStyle = toNodeObj.calendarStyle;
      const fromIsJulianRaw = fromStyle === 'julian';
      const toIsJulianRaw = toStyle === 'julian';
      if (fromStyle && toStyle && fromIsJulianRaw !== toIsJulianRaw) {
        const fromDates = Array.from(
          new Set([fromNodeObj.startDate, fromNodeObj.endDate].filter((d) => typeof d === 'string')),
        );
        const toDates = Array.from(
          new Set([toNodeObj.startDate, toNodeObj.endDate].filter((d) => typeof d === 'string')),
        );
        for (const fd of fromDates) {
          const fInfo = resolveUnifiedDateInfo(fd, fromStyle);
          if (!fInfo?.inDualWindow || fInfo.jdn === null) continue;
          for (const td of toDates) {
            const tInfo = resolveUnifiedDateInfo(td, toStyle);
            if (!tInfo?.inDualWindow || tInfo.jdn === null) continue;
            if (fInfo.jdn === tInfo.jdn) {
              addWarning(
                lnk.file,
                `Несогласованное кодирование календарного стиля (${lnk.source}): связанные узлы "${lnk.from}" (${fd}, calendarStyle="${fromStyle}") и "${lnk.to}" (${td}, calendarStyle="${toStyle}") описывают одну дату (${fInfo.unifiedIso} н. ст.) в разных системах кодирования.`,
              );
            }
          }
        }
      }
    }

    // ПСИ-предохранитель: синхронные связи sync_context не могут соединять события с разрывом > 15 лет
    if (lnk.type === 'sync_context') {
      const fromMeta = allNodesById.get(lnk.from);
      const toMeta = allNodesById.get(lnk.to);
      if (
        typeof fromMeta?.startYear === 'number' &&
        typeof fromMeta?.endYear === 'number' &&
        typeof toMeta?.startYear === 'number' &&
        typeof toMeta?.endYear === 'number'
      ) {
        const gapYears = Math.max(
          0,
          Math.max(fromMeta.startYear, toMeta.startYear) - Math.min(fromMeta.endYear, toMeta.endYear),
        );
        if (gapYears > 15) {
          addWarning(
            lnk.file,
            `Несинхронная связь sync_context (${lnk.source}): "${lnk.from}" (${fromMeta.startYear}–${fromMeta.endYear}) и "${lnk.to}" (${toMeta.startYear}–${toMeta.endYear}) разделены интервалом ${gapYears} л. (> 15 лет). Используйте причинный или ретроспективный тип связи.`,
          );
        }
      }
    }

    if (!CAUSAL_TYPES.has(lnk.type)) {
      continue;
    }

    const causeId = lnk.type === 'consequence' ? lnk.to : lnk.from;
    const effectId = lnk.type === 'consequence' ? lnk.from : lnk.to;
    const causeEntry = allNodesById.get(causeId);
    const effectEntry = allNodesById.get(effectId);

    if (
      typeof causeEntry?.startYear === 'number' &&
      typeof causeEntry?.endYear === 'number' &&
      typeof effectEntry?.startYear === 'number' &&
      typeof effectEntry?.endYear === 'number'
    ) {
      if (effectEntry.endYear < causeEntry.startYear) {
        addError(
          lnk.file,
          `Хронологическая инверсия (${lnk.source}): причина "${causeId}" (${causeEntry.startYear}–${causeEntry.endYear}) полностью позже следствия "${effectId}" (${effectEntry.startYear}–${effectEntry.endYear}) [type=${lnk.type}].`,
        );
      } else if (effectEntry.startYear < causeEntry.startYear) {
        addWarning(
          lnk.file,
          `Перекрытие с ранним стартом следствия (${lnk.source}): причина "${causeId}" (${causeEntry.startYear}–${causeEntry.endYear}) начинается позже старта следствия "${effectId}" (${effectEntry.startYear}–${effectEntry.endYear}) [type=${lnk.type}]. Используйте sync_context или уточните вектор.`,
        );
      }
    }

    const pairKey = causeId < effectId ? `${causeId}|${effectId}` : `${effectId}|${causeId}`;
    const existingCausal = causalVectorPairs.get(pairKey);
    const curDesc = `${lnk.file} ${lnk.source} (${causeId} -> ${effectId}, ${lnk.type})`;
    if (existingCausal && existingCausal.causeId !== causeId) {
      addWarning(
        lnk.file,
        `Противоречивые встречные причинные связи между "${causeId}" и "${effectId}": ${existingCausal.desc} против ${curDesc}.`,
      );
    } else if (!existingCausal) {
      causalVectorPairs.set(pairKey, { causeId, effectId, desc: curDesc });
    }
  }

  // Проверка покрытия библиографическим аппаратом (sources)
  for (const coreFile of CORE_SOURCE_REQUIRED_FILES) {
    const st = sourcesStats.byFile.get(coreFile);
    if (st && st.withSources < st.total) {
      addWarning(
        coreFile,
        `Неполное библиографическое покрытие (sources): ${st.withSources}/${st.total} (для опорных веток требуется 100%).`,
      );
    }
  }
  const totalSourcesPct =
    sourcesStats.total > 0 ? Math.round((sourcesStats.withSources / sourcesStats.total) * 1000) / 10 : 100;
  if (totalSourcesPct < 85) {
    addWarning(
      'public/data',
      `Общее покрытие записей источниками (sources) составляет ${totalSourcesPct}% (${sourcesStats.withSources}/${sourcesStats.total}), ниже целевого порога 85%.`,
    );
  }

  console.log('=== Проверка модульных JSON-веток таймлайна ===');
  console.log(`Файлов проверено: ${moduleFiles.length}`);
  console.log(`Веток объявлено:  ${allBranchesById.size}`);
  console.log(`Событий (nodes):  ${allNodesById.size}`);
  console.log(`Правителей:       ${allRulersById.size}`);
  console.log(`Реестр сущностей: персон ${validPersonEntityIds.size}, мест ${validPlaceEntityIds.size}`);
  console.log(`Первоисточники / дискуссии: ${primaryExcerptCount} / ${historiographyDebateCount}`);
  console.log(`Библиография:     ${sourcesStats.withSources}/${sourcesStats.total} (${totalSourcesPct}%)`);
  console.log(`Активных тегов:   ${syncTagsSet.size > 0 ? Array.from(syncTagsSet).sort().join(', ') : 'нет'}`);
  console.log(`Ошибок: ${errors.length} | Предупреждений: ${warnings.length} | Стилистических замечаний (мягкий аудит): ${styleNotes.length}`);

  if (CHECK_STYLE && styleNotes.length > 0) {
    console.log('\nСтилистический аудит (--check-style, мягкий режим):');
    styleNotes.forEach((s) => console.log(`  ${s}`));
  }

  if (warnings.length > 0) {
    console.log('\nПредупреждения (не блокируют сайт благодаря изоляции):');
    warnings.forEach((w) => console.log(`  ${w}`));
  }

  if (errors.length > 0) {
    console.error('\nКритические ошибки схемы:');
    errors.forEach((e) => console.error(`  ${e}`));
    process.exit(1);
  }

  if (STRICT_MODE && warnings.length > 0) {
    console.error('\nРежим --strict: присутствуют предупреждения.');
    process.exit(1);
  }

  console.log('\n[OK] Проверка успешно пройдена.');
}

main();
