import fs from 'node:fs';
import path from 'node:path';
import type {
  RepositorySnapshot,
  SnapshotCampaignPack,
  SnapshotEvent,
  SnapshotMacroEra,
} from './seoSnapshot.ts';

export type StaticPermalinkKind = 'event' | 'era' | 'campaign';

export interface PermalinkCardDescriptor {
  kind: StaticPermalinkKind;
  routePrefix: 'e' | 'era' | 'c';
  id: string;
  spaQueryParam: 'card' | 'era' | 'campaign';
  kicker: string;
  period: string;
  title: string;
  subtitle: string;
  description: string;
  accentColor: string;
  secondaryMeta: string;
  outcome?: string;
  primaryExcerpt?: {
    text: string;
    source: string;
    date?: string;
  };
  startYear: number;
  endYear: number;
  region?: string;
}

export interface StaticPermalinksWriteSummary {
  totalPages: number;
  eventPages: number;
  eraPages: number;
  campaignPages: number;
  svgCards: number;
  pngCards: number;
}

const SAFE_SLUG_RE = /^[A-Za-z0-9._-]+$/;
const SAFE_HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const DEFAULT_ACCENT_COLOR = '#f59e0b';

export function isSafePermalinkSlug(id: string): boolean {
  const clean = id.trim();
  return (
    clean.length > 0 &&
    clean.length <= 120 &&
    SAFE_SLUG_RE.test(clean) &&
    clean !== '.' &&
    clean !== '..' &&
    !clean.includes('..')
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeSiteUrl(siteUrl?: string): string {
  if (!siteUrl) return '';
  return siteUrl.trim().replace(/\/+$/, '');
}

function resolveAbsoluteOrRelative(relPath: string, depthPrefix: string, siteUrl?: string): string {
  const cleanRel = relPath.replace(/^\.\//, '').replace(/^\/+/, '');
  const base = normalizeSiteUrl(siteUrl);
  return base ? `${base}/${cleanRel}` : `${depthPrefix}${cleanRel}`;
}

function sanitizeColor(color?: string): string {
  if (color && SAFE_HEX_COLOR_RE.test(color.trim())) {
    return color.trim();
  }
  return DEFAULT_ACCENT_COLOR;
}

function truncateAtWord(text: string, maxLength: number): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) return normalized;
  const slice = normalized.slice(0, maxLength - 1);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxLength * 0.55) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[.,;:—–-]+$/, '').trim()}…`;
}

export function wrapSvgLines(text: string, maxCharsPerLine: number, maxLines: number): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean || maxLines <= 0) return [];

  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
      continue;
    }

    if (lines.length === maxLines - 1) {
      const remaining = [current, ...words.slice(i)].filter(Boolean).join(' ');
      lines.push(truncateAtWord(remaining, maxCharsPerLine));
      return lines;
    }

    if (current) {
      lines.push(current);
      current = word.length > maxCharsPerLine ? truncateAtWord(word, maxCharsPerLine) : word;
    } else {
      lines.push(truncateAtWord(word, maxCharsPerLine));
      current = '';
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  return lines;
}

function buildEventDescriptor(ev: SnapshotEvent): PermalinkCardDescriptor {
  const descParts = [
    ev.subtitle || ev.outcome || ev.type,
    `${ev.branchLabel}${ev.region ? ` · ${ev.region}` : ''}`,
  ].filter(Boolean);

  return {
    kind: 'event',
    routePrefix: 'e',
    id: ev.id,
    spaQueryParam: 'card',
    kicker: ev.branchLabel || 'Историческое событие',
    period: ev.period,
    title: ev.title,
    subtitle: ev.subtitle || ev.outcome || ev.type,
    description: truncateAtWord(descParts.join(' — '), 185),
    accentColor: sanitizeColor(ev.branchColor),
    secondaryMeta: [ev.type, ev.region].filter(Boolean).join(' · '),
    outcome: ev.outcome,
    primaryExcerpt: ev.primaryExcerpt,
    startYear: ev.startYear,
    endYear: ev.endYear,
    region: ev.region,
  };
}

function buildEraDescriptor(era: SnapshotMacroEra, snapshot: RepositorySnapshot): PermalinkCardDescriptor {
  const eraEventsCount = snapshot.events.filter(
    (ev) => ev.endYear >= era.startYear && ev.startYear <= era.endYear,
  ).length;
  const eraRulersCount = snapshot.rulers.filter(
    (r) => r.endYear >= era.startYear && r.startYear <= era.endYear,
  ).length;
  const kicker = era.roman ? `Макро-период ${era.roman}` : 'Макро-период истории';

  return {
    kind: 'era',
    routePrefix: 'era',
    id: era.id,
    spaQueryParam: 'era',
    kicker,
    period: era.period,
    title: era.title,
    subtitle: era.thesis,
    description: truncateAtWord(
      `${era.thesis} Охват среза: ${eraEventsCount} событий и ${eraRulersCount} правлений (${era.period}).`,
      185,
    ),
    accentColor: '#f59e0b',
    secondaryMeta: `${eraEventsCount} событий · ${eraRulersCount} правлений`,
    startYear: era.startYear,
    endYear: era.endYear,
    region: 'Россия и мировой контекст',
  };
}

function buildCampaignDescriptor(pack: SnapshotCampaignPack): PermalinkCardDescriptor {
  const period = `${pack.yearFrom}–${pack.yearTo}`;
  const metaParts = [
    `${pack.branchCount} вет.`,
    `${pack.eventCount} узлов`,
    'многоветвевая кампания',
  ];

  return {
    kind: 'campaign',
    routePrefix: 'c',
    id: pack.id,
    spaQueryParam: 'campaign',
    kicker: 'Военная кампания · Архивный пакет',
    period,
    title: pack.title,
    subtitle: pack.description,
    description: truncateAtWord(
      `${pack.description} (${pack.branchCount} ветвей, ${pack.eventCount} узлов, ${period}).`,
      185,
    ),
    accentColor: '#f59e0b',
    secondaryMeta: metaParts.join(' · '),
    startYear: pack.yearFrom,
    endYear: pack.yearTo,
    region: 'Театры военных действий и дипломатия',
  };
}

export function collectStaticPermalinkDescriptors(
  snapshot: RepositorySnapshot,
): PermalinkCardDescriptor[] {
  const descriptors: PermalinkCardDescriptor[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (desc: PermalinkCardDescriptor) => {
    if (!isSafePermalinkSlug(desc.id)) return;
    // Защита от коллизий на регистронезависимых ФС (macOS/Windows)
    const fsKey = `${desc.routePrefix}/${desc.id.toLowerCase()}`;
    if (seenKeys.has(fsKey)) return;
    seenKeys.add(fsKey);
    descriptors.push(desc);
  };

  for (const era of snapshot.macroEras) {
    pushUnique(buildEraDescriptor(era, snapshot));
  }

  for (const pack of snapshot.campaigns) {
    pushUnique(buildCampaignDescriptor(pack));
  }

  for (const ev of snapshot.events) {
    pushUnique(buildEventDescriptor(ev));
  }

  return descriptors;
}

/**
 * Генерирует векторную архивную OpenGraph-карточку (1200×630) в палитре проекта (#050811 / #0b1325 / amber)
 * без внешних шрифтов и сетевых запросов.
 */
export function buildArchivalOgSvg(
  desc: PermalinkCardDescriptor,
  horizon: { minYear: number; maxYear: number } = { minYear: 862, maxYear: 2000 },
): string {
  const titleLines = wrapSvgLines(desc.title, 34, 3);
  const subtitleLines = wrapSvgLines(desc.subtitle, 62, 2);
  const accent = sanitizeColor(desc.accentColor);
  const kickerText = truncateAtWord(desc.kicker.toUpperCase(), 48);
  const secondaryText = truncateAtWord(desc.secondaryMeta, 64);

  const titleStartY = 234;
  const titleLineHeight = 58;
  const titleSvg = titleLines
    .map(
      (line, idx) =>
        `<text x="96" y="${titleStartY + idx * titleLineHeight}" fill="#f8fafc" font-family="Georgia, 'Times New Roman', serif" font-size="48" font-weight="700" letter-spacing="-0.4">${escapeXml(line)}</text>`,
    )
    .join('\n  ');

  const subtitleStartY = titleStartY + Math.max(1, titleLines.length) * titleLineHeight + 24;
  const subtitleSvg = subtitleLines
    .map(
      (line, idx) =>
        `<text x="96" y="${subtitleStartY + idx * 34}" fill="#cbd5e1" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="24" font-weight="400">${escapeXml(line)}</text>`,
    )
    .join('\n  ');

  // Позиция исторической отметки на декоративной шкале 862–2000
  const span = Math.max(1, horizon.maxYear - horizon.minYear);
  const startRatio = Math.max(0, Math.min(1, (desc.startYear - horizon.minYear) / span));
  const endRatio = Math.max(startRatio, Math.min(1, (desc.endYear - horizon.minYear) / span));
  const railX = 96;
  const railW = 1008;
  const markerX = Math.round(railX + startRatio * railW);
  const markerEndX = Math.round(railX + endRatio * railW);
  const markerSpanW = Math.max(14, markerEndX - markerX);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" role="img" aria-label="${escapeXml(`${desc.title} (${desc.period})`)}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#050811"/>
      <stop offset="55%" stop-color="#091122"/>
      <stop offset="100%" stop-color="#0b1325"/>
    </linearGradient>
    <linearGradient id="accentLine" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${accent}"/>
      <stop offset="100%" stop-color="#f59e0b" stop-opacity="0.25"/>
    </linearGradient>
  </defs>

  <rect width="1200" height="630" fill="url(#bg)"/>

  <!-- Тонкая архивная рамка -->
  <rect x="44" y="40" width="1112" height="550" rx="22" fill="#0b1325" fill-opacity="0.86" stroke="#1e293b" stroke-width="2"/>
  <rect x="44" y="40" width="1112" height="4" rx="2" fill="url(#accentLine)"/>

  <!-- Декоративная вертикальная нить Git-графа справа -->
  <g opacity="0.24" stroke="#334155" stroke-width="2" fill="none">
    <line x1="1064" y1="90" x2="1064" y2="500"/>
    <line x1="1096" y1="130" x2="1096" y2="470" stroke="${accent}"/>
    <path d="M1064 160 C1064 195 1096 195 1096 230" stroke="${accent}"/>
    <circle cx="1064" cy="160" r="6" fill="#050811" stroke="#cbd5e1" stroke-width="2.5"/>
    <circle cx="1096" cy="230" r="7" fill="${accent}"/>
    <circle cx="1064" cy="360" r="5" fill="#050811" stroke="#94a3b8" stroke-width="2"/>
  </g>

  <!-- Надстрока: период и категория -->
  <text x="96" y="122" fill="${accent}" font-family="'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace" font-size="26" font-weight="700">${escapeXml(desc.period)}</text>
  <text x="96" y="162" fill="#94a3b8" font-family="'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace" font-size="16" font-weight="600" letter-spacing="1.4">${escapeXml(kickerText)}</text>

  <!-- Заголовок и тезис -->
  ${titleSvg}
  ${subtitleSvg}

  <!-- Временная шкала горизонта и подвал карточки -->
  <line x1="${railX}" y1="504" x2="${railX + railW}" y2="504" stroke="#1e293b" stroke-width="3" stroke-linecap="round"/>
  <rect x="${markerX}" y="499" width="${markerSpanW}" height="10" rx="5" fill="${accent}"/>
  <circle cx="${markerX}" cy="504" r="7" fill="#050811" stroke="${accent}" stroke-width="3"/>

  <text x="96" y="548" fill="#f59e0b" font-family="'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace" font-size="16" font-weight="700" letter-spacing="1">ИСТОРИЧЕСКИЙ АТЛАС-ХРОНОГРАФ · ${horizon.minYear}–${horizon.maxYear}</text>
  <text x="1104" y="548" text-anchor="end" fill="#94a3b8" font-family="'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace" font-size="15">${escapeXml(secondaryText)}</text>
</svg>
`;
}

export function buildPermalinkStylesheet(): string {
  return `:root {
  color-scheme: dark;
}
* {
  box-sizing: border-box;
}
body {
  margin: 0;
  min-height: 100vh;
  background: #050811;
  color: #f1f5f9;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  line-height: 1.55;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 16px;
}
.permalink-shell {
  width: 100%;
  max-width: 820px;
  background: #0b1325;
  border: 1px solid rgba(51, 65, 85, 0.8);
  border-radius: 18px;
  padding: 28px;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.55);
}
.permalink-meta {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 13px;
  color: #94a3b8;
  display: flex;
  flex-wrap: wrap;
  gap: 8px 14px;
  margin: 0 0 12px;
}
.permalink-period {
  color: #fbbf24;
  font-weight: 700;
}
.permalink-title {
  margin: 0 0 12px;
  font-family: Georgia, "Times New Roman", serif;
  font-size: clamp(24px, 4vw, 36px);
  line-height: 1.2;
  color: #ffffff;
}
.permalink-subtitle {
  margin: 0 0 16px;
  font-size: 16px;
  color: #cbd5e1;
}
.permalink-outcome {
  margin: 0 0 18px;
  padding-top: 14px;
  border-top: 1px solid rgba(51, 65, 85, 0.65);
  font-size: 14px;
  color: #e2e8f0;
}
.permalink-quote {
  margin: 0 0 18px;
  padding: 12px 16px;
  background: rgba(15, 23, 42, 0.7);
  border-top: 1px solid rgba(245, 158, 11, 0.35);
  border-bottom: 1px solid rgba(51, 65, 85, 0.65);
  font-family: Georgia, "Times New Roman", serif;
  font-style: italic;
  color: #e2e8f0;
}
.permalink-quote cite {
  display: block;
  margin-top: 6px;
  font-style: normal;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  color: #94a3b8;
}
.permalink-preview {
  margin: 0 0 20px;
}
.permalink-preview img {
  display: block;
  width: 100%;
  height: auto;
  border-radius: 12px;
  border: 1px solid rgba(51, 65, 85, 0.75);
}
.permalink-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px 18px;
  padding-top: 14px;
  border-top: 1px solid rgba(51, 65, 85, 0.65);
}
.permalink-cta {
  display: inline-block;
  padding: 10px 18px;
  border-radius: 10px;
  background: #f59e0b;
  color: #050811;
  font-weight: 700;
  font-size: 14px;
  text-decoration: none;
}
.permalink-cta:hover {
  background: #fbbf24;
}
.permalink-home {
  color: #94a3b8;
  font-size: 13px;
  text-decoration: underline;
  text-underline-offset: 4px;
}
.permalink-home:hover {
  color: #f8fafc;
}
`;
}

/**
 * Внешний строгий CSP-совместимый скрипт мгновенного перехода со статической OG-страницы
 * `/e/<id>/`, `/era/<id>/`, `/c/<id>/` в интерактивное SPA (с сохранением доп. параметров вроде `?view=bands` и `?embed=1`).
 */
export function buildPermalinkRedirectScript(): string {
  return `(function () {
  var searchParams = new URLSearchParams(window.location.search);
  if (searchParams.get('no_redirect') === '1' || searchParams.get('static') === '1') return;
  var anchor = document.getElementById('permalink-target');
  if (!anchor || !(anchor instanceof HTMLAnchorElement)) return;
  var target = new URL(anchor.href, window.location.href);
  if (target.origin !== window.location.origin) return;
  searchParams.forEach(function (value, key) {
    if (!target.searchParams.has(key)) {
      target.searchParams.set(key, value);
    }
  });
  if (window.location.hash) {
    target.hash = window.location.hash;
  }
  window.location.replace(target.href);
})();
`;
}

function buildPermalinkJsonLd(
  desc: PermalinkCardDescriptor,
  canonicalUrl: string,
  pngImageUrl: string,
  svgImageUrl: string,
  siteUrl?: string,
): string {
  const normalizedBase = normalizeSiteUrl(siteUrl);
  const startIso = String(desc.startYear).padStart(4, '0');
  const endIso = String(desc.endYear).padStart(4, '0');

  const payload: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': desc.kind === 'campaign' ? 'Dataset' : 'Article',
    headline: `${desc.title} (${desc.period})`,
    name: desc.title,
    description: desc.description,
    inLanguage: 'ru',
    image: [pngImageUrl, svgImageUrl],
    ...(canonicalUrl ? { url: canonicalUrl, mainEntityOfPage: canonicalUrl } : {}),
    temporalCoverage: `${startIso}/${endIso}`,
    isPartOf: {
      '@type': 'Dataset',
      name: 'Исторический атлас-хронограф (862–2000)',
      ...(normalizedBase ? { url: `${normalizedBase}/` } : {}),
    },
  };

  if (desc.kind === 'event') {
    payload.about = {
      '@type': 'Event',
      name: desc.title,
      startDate: startIso,
      endDate: endIso,
      ...(desc.region
        ? {
            location: {
              '@type': 'Place',
              name: desc.region,
            },
          }
        : {}),
    };
  }

  return JSON.stringify(payload, null, 2).replace(/<\//g, '<\\/');
}

export function buildStaticPermalinkHtml(
  desc: PermalinkCardDescriptor,
  options: {
    snapshot: RepositorySnapshot;
    siteUrl?: string;
    ogPngExists?: boolean;
  },
): string {
  const { snapshot, siteUrl, ogPngExists = false } = options;
  const relRoute = `${desc.routePrefix}/${encodeURIComponent(desc.id)}/`;
  const canonicalUrl = normalizeSiteUrl(siteUrl) ? `${normalizeSiteUrl(siteUrl)}/${relRoute}` : '';
  const svgRelPath = `og/${desc.routePrefix}/${encodeURIComponent(desc.id)}.svg`;
  const pngRelPath = ogPngExists
    ? `og/${desc.routePrefix}/${encodeURIComponent(desc.id)}.png`
    : 'og-image.png?v=2';

  const svgAbsoluteOrRel = resolveAbsoluteOrRelative(svgRelPath, '../../', siteUrl);
  const pngAbsoluteOrRel = resolveAbsoluteOrRelative(pngRelPath, '../../', siteUrl);
  const spaHref = `../../?${desc.spaQueryParam}=${encodeURIComponent(desc.id)}`;

  const fullTitle = `${desc.title} (${desc.period}) — Исторический атлас-хронограф`;
  const ogTitle = `${desc.title} (${desc.period})`;
  const imageAlt = `${desc.title} (${desc.period}) · ${desc.kicker}`;
  const jsonLd = buildPermalinkJsonLd(desc, canonicalUrl, pngAbsoluteOrRel, svgAbsoluteOrRel, siteUrl);

  const canonicalTags = canonicalUrl
    ? [
        `    <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
        `    <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
        `    <meta name="twitter:url" content="${escapeHtml(canonicalUrl)}" />`,
      ].join('\n')
    : '';

  const quoteHtml = desc.primaryExcerpt?.text
    ? [
        `      <blockquote class="permalink-quote">`,
        `        <p>«${escapeHtml(desc.primaryExcerpt.text)}»</p>`,
        `        <cite>${escapeHtml(desc.primaryExcerpt.source)}${desc.primaryExcerpt.date ? ` (${escapeHtml(desc.primaryExcerpt.date)})` : ''}</cite>`,
        `      </blockquote>`,
      ].join('\n')
    : '';

  const outcomeHtml = desc.outcome
    ? `      <p class="permalink-outcome"><strong>Итог:</strong> ${escapeHtml(desc.outcome)}</p>`
    : '';

  return `<!doctype html>
<html lang="ru">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'none';"
    />
    <meta name="theme-color" content="#050811" />
    <meta name="referrer" content="strict-origin-when-cross-origin" />
    <title>${escapeHtml(fullTitle)}</title>
    <meta name="description" content="${escapeHtml(desc.description)}" />
    <meta property="og:type" content="article" />
    <meta property="og:locale" content="ru_RU" />
    <meta property="og:site_name" content="Исторический атлас-хронограф" />
    <meta property="og:title" content="${escapeHtml(ogTitle)}" />
    <meta property="og:description" content="${escapeHtml(desc.description)}" />
    <meta property="og:image" content="${escapeHtml(pngAbsoluteOrRel)}" />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${escapeHtml(imageAlt)}" />
    <meta property="og:image" content="${escapeHtml(svgAbsoluteOrRel)}" />
    <meta property="og:image:type" content="image/svg+xml" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(ogTitle)}" />
    <meta name="twitter:description" content="${escapeHtml(desc.description)}" />
    <meta name="twitter:image" content="${escapeHtml(pngAbsoluteOrRel)}" />
${canonicalTags ? `${canonicalTags}\n` : ''}    <link rel="icon" type="image/svg+xml" href="../../favicon.svg?v=2" />
    <link rel="stylesheet" href="../../permalink.css" />
    <script type="application/ld+json">
${jsonLd}
    </script>
    <script src="../../permalink-redirect.js" defer></script>
  </head>
  <body>
    <main class="permalink-shell">
      <p class="permalink-meta">
        <span class="permalink-period">${escapeHtml(desc.period)}</span>
        <span>${escapeHtml(desc.kicker)}</span>
        ${desc.secondaryMeta ? `<span>${escapeHtml(desc.secondaryMeta)}</span>` : ''}
      </p>
      <h1 class="permalink-title">${escapeHtml(desc.title)}</h1>
      <p class="permalink-subtitle">${escapeHtml(desc.subtitle)}</p>
      <figure class="permalink-preview">
        <img src="../../${escapeHtml(svgRelPath)}" alt="${escapeHtml(imageAlt)}" width="1200" height="630" />
      </figure>
${quoteHtml ? `${quoteHtml}\n` : ''}${outcomeHtml ? `${outcomeHtml}\n` : ''}      <div class="permalink-actions">
        <a id="permalink-target" class="permalink-cta" href="${escapeHtml(spaHref)}">Открыть в интерактивном хронографе →</a>
        <a class="permalink-home" href="../../">Ко всей хронологии (${snapshot.minYear}–${snapshot.maxYear})</a>
      </div>
    </main>
  </body>
</html>
`;
}

/**
 * Записывает статические HTML-точки входа (`/e/<id>/`, `/era/<id>/`, `/c/<id>/`),
 * архивные OG SVG-карточки (`og/<kind>/<id>.svg`) и общие ресурсы (`permalink.css`, `permalink-redirect.js`)
 * напрямую в `distDir` на этапе `writeBundle`, не засоряя таблицу ассетов Rollup/Rolldown и precache Service Worker.
 */
export function writeStaticPermalinksToDist(options: {
  distDir: string;
  snapshot: RepositorySnapshot;
  siteUrl?: string;
  rasterizeSvgToPng?: (svg: string, desc: PermalinkCardDescriptor) => Uint8Array | null;
}): StaticPermalinksWriteSummary {
  const { distDir, snapshot, siteUrl, rasterizeSvgToPng } = options;
  const descriptors = collectStaticPermalinkDescriptors(snapshot);
  const horizon = { minYear: snapshot.minYear, maxYear: snapshot.maxYear };

  fs.mkdirSync(distDir, { recursive: true });
  fs.writeFileSync(path.join(distDir, 'permalink.css'), buildPermalinkStylesheet(), 'utf8');
  fs.writeFileSync(path.join(distDir, 'permalink-redirect.js'), buildPermalinkRedirectScript(), 'utf8');

  for (const prefix of ['e', 'era', 'c'] as const) {
    fs.mkdirSync(path.join(distDir, 'og', prefix), { recursive: true });
  }

  let eventPages = 0;
  let eraPages = 0;
  let campaignPages = 0;
  let svgCards = 0;
  let pngCards = 0;

  for (const desc of descriptors) {
    const svg = buildArchivalOgSvg(desc, horizon);
    const svgPath = path.join(distDir, 'og', desc.routePrefix, `${desc.id}.svg`);
    fs.writeFileSync(svgPath, svg, 'utf8');
    svgCards += 1;

    let ogPngExists = false;
    if (rasterizeSvgToPng) {
      const pngBuffer = rasterizeSvgToPng(svg, desc);
      if (pngBuffer && pngBuffer.length > 0) {
        fs.writeFileSync(path.join(distDir, 'og', desc.routePrefix, `${desc.id}.png`), pngBuffer);
        ogPngExists = true;
        pngCards += 1;
      }
    }

    const html = buildStaticPermalinkHtml(desc, {
      snapshot,
      siteUrl,
      ogPngExists,
    });
    const pageDir = path.join(distDir, desc.routePrefix, desc.id);
    fs.mkdirSync(pageDir, { recursive: true });
    fs.writeFileSync(path.join(pageDir, 'index.html'), html, 'utf8');

    if (desc.kind === 'event') eventPages += 1;
    else if (desc.kind === 'era') eraPages += 1;
    else campaignPages += 1;
  }

  return {
    totalPages: descriptors.length,
    eventPages,
    eraPages,
    campaignPages,
    svgCards,
    pngCards,
  };
}
