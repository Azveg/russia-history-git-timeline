import type { PersonDossier, SourceEntry, SourceEntryType } from '../types/timeline';

export type CitationFormat = 'gost' | 'bibtex';
export type DeepLinkKind = 'card' | 'ruler' | 'person' | 'era' | 'window' | 'campaign' | 'reading';

export interface CitationTarget {
  kind: DeepLinkKind;
  id: string;
  title: string;
  period?: string;
  sectionLabel: string;
  campaignPackId?: string;
}

export interface AggregatedSourceEntry extends SourceEntry {
  originLabel?: string;
  originCardId?: string;
}

const ATLAS_PUBLICATION_TITLE = 'Исторический атлас-хронограф России и мира (862–2000)';
const ATLAS_DB_VERSION = '2.3.0';

const CYRILLIC_TRANSLIT: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  е: 'e',
  ё: 'yo',
  ж: 'zh',
  з: 'z',
  и: 'i',
  й: 'y',
  к: 'k',
  л: 'l',
  м: 'm',
  н: 'n',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  у: 'u',
  ф: 'f',
  х: 'kh',
  ц: 'ts',
  ч: 'ch',
  ш: 'sh',
  щ: 'shch',
  ъ: '',
  ы: 'y',
  ь: '',
  э: 'e',
  ю: 'yu',
  я: 'ya',
};

export const SOURCE_TYPE_LABELS: Record<SourceEntryType, string> = {
  primary: 'Первоисточник',
  document: 'Документ и акт',
  historiography: 'Историография',
  reference: 'Справочное издание',
};

export function isPrimaryGroupSource(type: SourceEntryType): boolean {
  return type === 'primary' || type === 'document';
}

export function buildCanonicalDeepLink(
  kind: DeepLinkKind,
  id: string,
  options?: { campaignPackId?: string },
): string {
  const paramName = kind;
  const configuredSiteUrl =
    typeof import.meta !== 'undefined' && typeof import.meta.env?.VITE_SITE_URL === 'string'
      ? import.meta.env.VITE_SITE_URL.trim().replace(/\/+$/, '')
      : '';
  const baseUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}${window.location.pathname}`
      : configuredSiteUrl
        ? `${configuredSiteUrl}/`
        : '/';
  const params = new URLSearchParams();
  if (kind === 'card' && options?.campaignPackId?.trim()) {
    params.set('campaign', options.campaignPackId.trim());
  }
  params.set(paramName, id);
  return `${baseUrl}?${params.toString()}`;
}

const SAFE_PERMALINK_ID_RE = /^[A-Za-z0-9._-]+$/;

/**
 * Формирует URL для шеринга с персональными OpenGraph-метатегами и архивным превью (`/e/<id>/`, `/era/<id>/`, `/c/<id>/`).
 * Для узлов внутри кампаний и сущностей без статических страниц безопасно возвращает `buildCanonicalDeepLink`.
 */
export function buildSharePermalink(
  kind: DeepLinkKind,
  id: string,
  options?: { campaignPackId?: string; siteUrl?: string },
): string {
  const cleanId = id.trim();
  const hasCampaignContext = Boolean(options?.campaignPackId?.trim());
  const routePrefix =
    kind === 'card' && !hasCampaignContext
      ? 'e'
      : kind === 'era'
        ? 'era'
        : kind === 'campaign'
          ? 'c'
          : null;

  if (!routePrefix || !SAFE_PERMALINK_ID_RE.test(cleanId) || cleanId.includes('..')) {
    return buildCanonicalDeepLink(kind, id, options);
  }

  const configuredSiteUrl =
    options?.siteUrl?.trim().replace(/\/+$/, '') ||
    (typeof import.meta !== 'undefined' && typeof import.meta.env?.VITE_SITE_URL === 'string'
      ? import.meta.env.VITE_SITE_URL.trim().replace(/\/+$/, '')
      : '');

  let baseDir = '/';
  if (options?.siteUrl?.trim()) {
    baseDir = `${configuredSiteUrl}/`;
  } else if (typeof window !== 'undefined' && window.location?.origin) {
    const cleanPath = window.location.pathname.replace(/index\.html$/, '');
    const normalizedPath = cleanPath.endsWith('/') ? cleanPath : `${cleanPath}/`;
    baseDir = `${window.location.origin}${normalizedPath}`;
  } else if (configuredSiteUrl) {
    baseDir = `${configuredSiteUrl}/`;
  }

  return `${baseDir}${routePrefix}/${encodeURIComponent(cleanId)}/`;
}

export function formatAccessDateRu(date: Date = new Date()): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}.${mm}.${yyyy}`;
}

export function formatAccessDateIso(date: Date = new Date()): string {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${yyyy}-${mm}-${dd}`;
}

function escapeBibTeX(value: string): string {
  return value
    .replace(/\\/g, '\\textbackslash{}')
    .replace(/([{}#$%&_])/g, '\\$1')
    .replace(/–/g, '--')
    .replace(/—/g, '---');
}

function buildBibTeXKey(kind: DeepLinkKind, rawId: string): string {
  const lowered = rawId.trim().toLowerCase();
  let ascii = '';
  for (const ch of lowered) {
    if (CYRILLIC_TRANSLIT[ch] !== undefined) {
      ascii += CYRILLIC_TRANSLIT[ch];
    } else if (/[a-z0-9]/.test(ch)) {
      ascii += ch;
    } else {
      ascii += '_';
    }
  }
  const normalized = ascii.replace(/_+/g, '_').replace(/^_|_$/g, '').slice(0, 48) || 'entry';
  const prefix = kind === 'card' ? 'atlas' : `atlas_${kind}`;
  return normalized.startsWith(`${kind}_`) ? `atlas_${normalized}` : `${prefix}_${normalized}`;
}

/**
 * Формирует библиографическую ссылку по стандарту ГОСТ Р 7.0.100–2018 для электронного ресурса.
 */
export function formatGostCitation(target: CitationTarget, now: Date = new Date()): string {
  const cleanTitle = target.title.trim().replace(/\.+$/, '');
  const cleanPeriod = target.period?.trim();
  const titleWithPeriod =
    cleanPeriod && !cleanTitle.includes(cleanPeriod)
      ? `${cleanTitle} (${cleanPeriod})`
      : cleanTitle;
  const url = buildCanonicalDeepLink(target.kind, target.id, {
    campaignPackId: target.campaignPackId,
  });
  const accessDate = formatAccessDateRu(now);

  return `${titleWithPeriod}. — Текст : электронный // ${ATLAS_PUBLICATION_TITLE} : науч.-справ. электрон. изд. — Версия БД ${ATLAS_DB_VERSION}. — Раздел: ${target.sectionLabel}. — URL: ${url} (дата обращения: ${accessDate}).`;
}

/**
 * Формирует запись BibTeX (@misc) с транслитерированным ключом и каноническим Deep Link.
 */
export function formatBibTeXCitation(target: CitationTarget, now: Date = new Date()): string {
  const cleanTitle = target.title.trim().replace(/\.+$/, '');
  const cleanPeriod = target.period?.trim();
  const fullTitle =
    cleanPeriod && !cleanTitle.includes(cleanPeriod)
      ? `${cleanTitle} (${cleanPeriod})`
      : cleanTitle;
  const key = buildBibTeXKey(target.kind, target.id);
  const url = buildCanonicalDeepLink(target.kind, target.id, {
    campaignPackId: target.campaignPackId,
  });
  const isoDate = formatAccessDateIso(now);

  return [
    `@misc{${key},`,
    `  title        = {{${escapeBibTeX(fullTitle)}}},`,
    `  howpublished = {${escapeBibTeX(`${ATLAS_PUBLICATION_TITLE} : науч.-справ. электрон. изд., раздел «${target.sectionLabel}»`)}},`,
    `  year         = {${now.getFullYear()}},`,
    `  url          = {${url}},`,
    `  note         = {Версия БД ${ATLAS_DB_VERSION}; дата обращения: ${isoDate}}`,
    `}`,
  ].join('\n');
}

export function downloadBibTeXFile(target: CitationTarget, now: Date = new Date()): boolean {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return false;
  }
  try {
    const content = `${formatBibTeXCitation(target, now)}\n`;
    const key = buildBibTeXKey(target.kind, target.id);
    const blob = new Blob([content], { type: 'application/x-bibtex;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = `${key}.bib`;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 1000);
    return true;
  } catch {
    return false;
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback ниже для ограниченных iframe-контекстов
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Агрегирует источники для досье исторической персоны без дублирования данных:
 * сначала источники биографической карточки, затем уникальные источники из связанных событий.
 */
export function aggregatePersonSources(dossier: PersonDossier): AggregatedSourceEntry[] {
  const result: AggregatedSourceEntry[] = [];
  const seen = new Set<string>();

  const pushUnique = (
    src: SourceEntry,
    originLabel?: string,
    originCardId?: string,
  ) => {
    const norm = src.citation.trim().toLowerCase();
    if (!norm || seen.has(norm)) return;
    seen.add(norm);
    result.push({
      ...src,
      ...(originLabel ? { originLabel } : {}),
      ...(originCardId ? { originCardId } : {}),
    });
  };

  if (dossier.bioCard?.sources?.length) {
    for (const src of dossier.bioCard.sources) {
      pushUnique(src, 'Биографическая карточка', dossier.bioCard.id);
    }
  }

  for (const ev of dossier.events) {
    if (dossier.bioCard && ev.id === dossier.bioCard.id) continue;
    if (!ev.sources?.length) continue;
    for (const src of ev.sources) {
      pushUnique(src, `${ev.period} · ${ev.title}`, ev.id);
    }
  }

  for (const r of dossier.rulers) {
    if (!r.sources?.length) continue;
    const isSameRuler =
      r.ruler.toLowerCase().includes(dossier.displayName.toLowerCase()) ||
      dossier.displayName.toLowerCase().includes(r.shortRuler.toLowerCase());
    if (!isSameRuler) continue;
    for (const src of r.sources) {
      pushUnique(src, `Правление: ${r.shortRuler} (${r.reignPeriod})`);
    }
  }

  return result;
}
