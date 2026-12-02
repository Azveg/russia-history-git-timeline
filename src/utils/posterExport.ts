export type PosterAspectFormat = 'landscape' | 'portrait';
export type PosterFileFormat = 'png' | 'svg';

export interface PosterDimensions {
  width: number;
  height: number;
  label: string;
}

export const POSTER_DIMENSIONS: Record<PosterAspectFormat, PosterDimensions> = {
  landscape: {
    width: 1200,
    height: 630,
    label: '1200×630',
  },
  portrait: {
    width: 1080,
    height: 1350,
    label: '1080×1350',
  },
};

export interface PosterStatItem {
  label: string;
  value: string;
}

export interface PosterExportPayload {
  filenameSlug: string;
  kicker: string;
  period: string;
  title: string;
  subtitle: string;
  quote?: {
    text: string;
    source: string;
  };
  highlights?: string[];
  stats?: PosterStatItem[];
  accentColor?: string;
  shareUrl: string;
  horizon?: {
    minYear?: number;
    maxYear?: number;
    startYear?: number;
    endYear?: number;
  };
}

const SAFE_HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const DEFAULT_ACCENT = '#f59e0b';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizeColor(raw?: string): string {
  if (raw && SAFE_HEX_COLOR_RE.test(raw.trim())) {
    return raw.trim();
  }
  return DEFAULT_ACCENT;
}

function truncateWords(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  const slice = clean.slice(0, maxChars - 1);
  const lastSpace = slice.lastIndexOf(' ');
  const cut = lastSpace >= Math.floor(maxChars * 0.55) ? slice.slice(0, lastSpace) : slice;
  return `${cut.replace(/[.,;:—–-]+$/, '').trim()}…`;
}

export function wrapPosterLines(text: string, maxCharsPerLine: number, maxLines: number): string[] {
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
      const rest = [current, ...words.slice(i)].filter(Boolean).join(' ');
      lines.push(truncateWords(rest, maxCharsPerLine));
      return lines;
    }

    if (current) {
      lines.push(current);
      current = word.length > maxCharsPerLine ? truncateWords(word, maxCharsPerLine) : word;
    } else {
      lines.push(truncateWords(word, maxCharsPerLine));
      current = '';
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  return lines;
}

export function formatPosterDisplayUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return 'исторический-атлас-хронограф';
  try {
    const parsed = new URL(trimmed, 'https://atlas.local');
    const host = parsed.hostname === 'atlas.local' ? '' : parsed.host;
    const pathAndQuery = `${parsed.pathname}${parsed.search}`.replace(/\/+$/, '');
    const combined = `${host}${pathAndQuery || '/'}`;
    return truncateWords(combined, 66);
  } catch {
    return truncateWords(trimmed.replace(/^https?:\/\//i, ''), 66);
  }
}

export function sanitizePosterFilename(slug: string, aspect: PosterAspectFormat, ext: PosterFileFormat): string {
  const normalized = slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64) || 'atlas-poster';
  const suffix = aspect === 'portrait' ? '1080x1350' : '1200x630';
  return `${normalized}-${suffix}.${ext}`;
}

/**
 * Генерирует автономный музейно-архивный постер в формате SVG (`1200×630` или `1080×1350`)
 * без внешних шрифтов и сетевых ссылок (совместим со строгим CSP `img-src 'self' data:` и `<canvas>`).
 */
export function buildArchivalPosterSvg(
  payload: PosterExportPayload,
  aspect: PosterAspectFormat,
): string {
  const { width, height } = POSTER_DIMENSIONS[aspect];
  const accent = sanitizeColor(payload.accentColor);
  const minYear = payload.horizon?.minYear ?? 862;
  const maxYear = payload.horizon?.maxYear ?? 2000;
  const displayUrl = formatPosterDisplayUrl(payload.shareUrl);
  const kicker = truncateWords(payload.kicker.toUpperCase(), aspect === 'portrait' ? 46 : 56);

  if (aspect === 'landscape') {
    const titleLines = wrapPosterLines(payload.title, 34, 3);
    const subtitleLines = wrapPosterLines(payload.subtitle, 62, 2);
    const stats = (payload.stats ?? []).slice(0, 3);
    const highlightLine =
      stats.length === 0 && payload.highlights && payload.highlights.length > 0
        ? truncateWords(payload.highlights[0], 78)
        : '';

    const titleStartY = 222;
    const titleStep = 54;
    const titleSvg = titleLines
      .map(
        (line, idx) =>
          `<text x="92" y="${titleStartY + idx * titleStep}" fill="#f8fafc" font-family="Georgia, 'Times New Roman', serif" font-size="45" font-weight="700" letter-spacing="-0.3">${escapeXml(line)}</text>`,
      )
      .join('\n  ');

    const subtitleStartY = titleStartY + Math.max(1, titleLines.length) * titleStep + 18;
    const subtitleSvg = subtitleLines
      .map(
        (line, idx) =>
          `<text x="92" y="${subtitleStartY + idx * 32}" fill="#cbd5e1" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="22">${escapeXml(line)}</text>`,
      )
      .join('\n  ');

    const extraY = subtitleStartY + subtitleLines.length * 32 + 22;
    const statsSvg =
      stats.length > 0
        ? stats
            .map((st, idx) => {
              const boxX = 92 + idx * 240;
              return [
                `<rect x="${boxX}" y="${Math.min(430, extraY - 18)}" width="224" height="54" rx="10" fill="#070d1b" stroke="#1e293b" stroke-width="1.5"/>`,
                `<text x="${boxX + 16}" y="${Math.min(430, extraY - 18) + 22}" fill="#94a3b8" font-family="'JetBrains Mono', ui-monospace, Menlo, monospace" font-size="12">${escapeXml(truncateWords(st.label, 22))}</text>`,
                `<text x="${boxX + 16}" y="${Math.min(430, extraY - 18) + 42}" fill="${accent}" font-family="'JetBrains Mono', ui-monospace, Menlo, monospace" font-size="16" font-weight="700">${escapeXml(truncateWords(st.value, 20))}</text>`,
              ].join('\n  ');
            })
            .join('\n  ')
        : highlightLine
          ? `<text x="92" y="${Math.min(468, extraY + 10)}" fill="#e2e8f0" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="18">${escapeXml(highlightLine)}</text>`
          : '';

    const span = Math.max(1, maxYear - minYear);
    const sYear = payload.horizon?.startYear ?? minYear;
    const eYear = payload.horizon?.endYear ?? sYear;
    const sRatio = Math.max(0, Math.min(1, (sYear - minYear) / span));
    const eRatio = Math.max(sRatio, Math.min(1, (eYear - minYear) / span));
    const railX = 92;
    const railW = 1016;
    const mX = Math.round(railX + sRatio * railW);
    const mW = Math.max(14, Math.round(railX + eRatio * railW) - mX);

    return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(`${payload.title} (${payload.period})`)}">
  <defs>
    <linearGradient id="posterBgL" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#050811"/>
      <stop offset="55%" stop-color="#091122"/>
      <stop offset="100%" stop-color="#0b1325"/>
    </linearGradient>
    <linearGradient id="posterTopL" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${accent}"/>
      <stop offset="100%" stop-color="#f59e0b" stop-opacity="0.2"/>
    </linearGradient>
  </defs>

  <rect width="${width}" height="${height}" fill="url(#posterBgL)"/>
  <rect x="40" y="36" width="1120" height="558" rx="22" fill="#0b1325" fill-opacity="0.88" stroke="#1e293b" stroke-width="2"/>
  <rect x="40" y="36" width="1120" height="4" rx="2" fill="url(#posterTopL)"/>

  <g opacity="0.24" stroke="#334155" stroke-width="2" fill="none">
    <line x1="1068" y1="86" x2="1068" y2="486"/>
    <line x1="1100" y1="126" x2="1100" y2="456" stroke="${accent}"/>
    <path d="M1068 156 C1068 192 1100 192 1100 228" stroke="${accent}"/>
    <circle cx="1068" cy="156" r="6" fill="#050811" stroke="#cbd5e1" stroke-width="2.5"/>
    <circle cx="1100" cy="228" r="7" fill="${accent}"/>
  </g>

  <text x="92" y="116" fill="${accent}" font-family="'JetBrains Mono', ui-monospace, Menlo, monospace" font-size="25" font-weight="700">${escapeXml(payload.period)}</text>
  <text x="92" y="154" fill="#94a3b8" font-family="'JetBrains Mono', ui-monospace, Menlo, monospace" font-size="15" font-weight="600" letter-spacing="1.3">${escapeXml(kicker)}</text>

  ${titleSvg}
  ${subtitleSvg}
  ${statsSvg}

  <line x1="${railX}" y1="506" x2="${railX + railW}" y2="506" stroke="#1e293b" stroke-width="3" stroke-linecap="round"/>
  <rect x="${mX}" y="501" width="${mW}" height="10" rx="5" fill="${accent}"/>
  <circle cx="${mX}" cy="506" r="7" fill="#050811" stroke="${accent}" stroke-width="3"/>

  <text x="92" y="552" fill="#f59e0b" font-family="'JetBrains Mono', ui-monospace, Menlo, monospace" font-size="15" font-weight="700" letter-spacing="0.8">ИСТОРИЧЕСКИЙ АТЛАС-ХРОНОГРАФ · ${minYear}–${maxYear}</text>
  <text x="1108" y="552" text-anchor="end" fill="#94a3b8" font-family="'JetBrains Mono', ui-monospace, Menlo, monospace" font-size="14">${escapeXml(displayUrl)}</text>
</svg>
`;
  }

  // Portrait 1080×1350 (4:5 музейный вертикальный постер)
  const titleLines = wrapPosterLines(payload.title, 26, 4);
  const subtitleLines = wrapPosterLines(payload.subtitle, 46, 4);
  const quoteLines = payload.quote?.text ? wrapPosterLines(`«${payload.quote.text}»`, 46, 4) : [];
  const highlights = (payload.highlights ?? []).slice(0, 3);
  const stats = (payload.stats ?? []).slice(0, 4);

  let cursorY = 256;
  const titleStep = 64;
  const titleSvg = titleLines
    .map((line, idx) => {
      const y = cursorY + idx * titleStep;
      return `<text x="88" y="${y}" fill="#f8fafc" font-family="Georgia, 'Times New Roman', serif" font-size="52" font-weight="700" letter-spacing="-0.4">${escapeXml(line)}</text>`;
    })
    .join('\n  ');

  cursorY += Math.max(1, titleLines.length) * titleStep + 26;
  const subtitleSvg = subtitleLines
    .map((line, idx) => {
      const y = cursorY + idx * 38;
      return `<text x="88" y="${y}" fill="#cbd5e1" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" font-size="26">${escapeXml(line)}</text>`;
    })
    .join('\n  ');
  cursorY += subtitleLines.length * 38 + 36;

  let quoteSvg = '';
  if (quoteLines.length > 0 && cursorY < 960) {
    const boxH = quoteLines.length * 34 + 66;
    const qText = quoteLines
      .map(
        (line, idx) =>
          `<text x="116" y="${cursorY + 38 + idx * 34}" fill="#f1f5f9" font-family="Georgia, 'Times New Roman', serif" font-style="italic" font-size="23">${escapeXml(line)}</text>`,
      )
      .join('\n  ');
    const qSource = payload.quote?.source
      ? `<text x="116" y="${cursorY + boxH - 18}" fill="#94a3b8" font-family="'JetBrains Mono', ui-monospace, Menlo, monospace" font-size="14">— ${escapeXml(truncateWords(payload.quote.source, 56))}</text>`
      : '';
    quoteSvg = [
      `<rect x="88" y="${cursorY}" width="904" height="${boxH}" rx="14" fill="#070d1b" stroke="#1e293b" stroke-width="1.5"/>`,
      `<rect x="88" y="${cursorY}" width="4" height="${boxH}" rx="2" fill="${accent}"/>`,
      qText,
      qSource,
    ].join('\n  ');
    cursorY += boxH + 30;
  }

  let highlightsSvg = '';
  if (highlights.length > 0 && cursorY < 1040) {
    const blocks: string[] = [];
    for (const item of highlights) {
      if (cursorY > 1060) break;
      const wrapped = wrapPosterLines(item, 48, 2);
      blocks.push(
        `<circle cx="98" cy="${cursorY - 7}" r="4.5" fill="${accent}"/>`,
        ...wrapped.map(
          (line, lIdx) =>
            `<text x="116" y="${cursorY + lIdx * 32}" fill="#e2e8f0" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="22">${escapeXml(line)}</text>`,
        ),
      );
      cursorY += wrapped.length * 32 + 18;
    }
    highlightsSvg = blocks.join('\n  ');
  }

  let statsSvg = '';
  if (stats.length > 0 && cursorY < 1110) {
    const cardW = 440;
    const cardH = 74;
    const topY = Math.min(1010, cursorY);
    statsSvg = stats
      .map((st, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const x = 88 + col * (cardW + 24);
        const y = topY + row * (cardH + 16);
        return [
          `<rect x="${x}" y="${y}" width="${cardW}" height="${cardH}" rx="12" fill="#070d1b" stroke="#1e293b" stroke-width="1.5"/>`,
          `<text x="${x + 20}" y="${y + 28}" fill="#94a3b8" font-family="'JetBrains Mono', ui-monospace, Menlo, monospace" font-size="14">${escapeXml(truncateWords(st.label, 28))}</text>`,
          `<text x="${x + 20}" y="${y + 55}" fill="${accent}" font-family="'JetBrains Mono', ui-monospace, Menlo, monospace" font-size="22" font-weight="700">${escapeXml(truncateWords(st.value, 24))}</text>`,
        ].join('\n  ');
      })
      .join('\n  ');
  }

  const span = Math.max(1, maxYear - minYear);
  const sYear = payload.horizon?.startYear ?? minYear;
  const eYear = payload.horizon?.endYear ?? sYear;
  const sRatio = Math.max(0, Math.min(1, (sYear - minYear) / span));
  const eRatio = Math.max(sRatio, Math.min(1, (eYear - minYear) / span));
  const railX = 88;
  const railW = 904;
  const mX = Math.round(railX + sRatio * railW);
  const mW = Math.max(16, Math.round(railX + eRatio * railW) - mX);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(`${payload.title} (${payload.period})`)}">
  <defs>
    <linearGradient id="posterBgP" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#050811"/>
      <stop offset="55%" stop-color="#091122"/>
      <stop offset="100%" stop-color="#0b1325"/>
    </linearGradient>
    <linearGradient id="posterTopP" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="${accent}"/>
      <stop offset="100%" stop-color="#f59e0b" stop-opacity="0.2"/>
    </linearGradient>
  </defs>

  <rect width="${width}" height="${height}" fill="url(#posterBgP)"/>
  <rect x="40" y="40" width="1000" height="1270" rx="26" fill="#0b1325" fill-opacity="0.88" stroke="#1e293b" stroke-width="2"/>
  <rect x="40" y="40" width="1000" height="5" rx="2.5" fill="url(#posterTopP)"/>

  <text x="88" y="132" fill="${accent}" font-family="'JetBrains Mono', ui-monospace, Menlo, monospace" font-size="30" font-weight="700">${escapeXml(payload.period)}</text>
  <text x="88" y="176" fill="#94a3b8" font-family="'JetBrains Mono', ui-monospace, Menlo, monospace" font-size="17" font-weight="600" letter-spacing="1.5">${escapeXml(kicker)}</text>

  ${titleSvg}
  ${subtitleSvg}
  ${quoteSvg}
  ${highlightsSvg}
  ${statsSvg}

  <line x1="${railX}" y1="1196" x2="${railX + railW}" y2="1196" stroke="#1e293b" stroke-width="3" stroke-linecap="round"/>
  <rect x="${mX}" y="1191" width="${mW}" height="10" rx="5" fill="${accent}"/>
  <circle cx="${mX}" cy="1196" r="8" fill="#050811" stroke="${accent}" stroke-width="3"/>

  <text x="88" y="1244" fill="#f59e0b" font-family="'JetBrains Mono', ui-monospace, Menlo, monospace" font-size="17" font-weight="700" letter-spacing="0.9">ИСТОРИЧЕСКИЙ АТЛАС-ХРОНОГРАФ · ${minYear}–${maxYear}</text>
  <text x="88" y="1276" fill="#94a3b8" font-family="'JetBrains Mono', ui-monospace, Menlo, monospace" font-size="15">${escapeXml(displayUrl)}</text>
</svg>
`;
}

function triggerBlobDownload(blob: Blob, filename: string): boolean {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return false;
  try {
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 1500);
    return true;
  } catch {
    return false;
  }
}

export function downloadPosterSvg(
  payload: PosterExportPayload,
  aspect: PosterAspectFormat,
): boolean {
  const svg = buildArchivalPosterSvg(payload, aspect);
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  return triggerBlobDownload(blob, sanitizePosterFilename(payload.filenameSlug, aspect, 'svg'));
}

/**
 * Клиентское растрирование SVG → PNG через `data:image/svg+xml;charset=utf-8,...`
 * (полностью совместимо со строгим CSP `img-src 'self' data:` без `blob:` в `img-src`).
 */
export function rasterizePosterSvgToPngBlob(
  svg: string,
  width: number,
  height: number,
): Promise<Blob | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#050811';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob((pngBlob) => {
          resolve(pngBlob);
        }, 'image/png');
      } catch {
        resolve(null);
      }
    };

    img.onerror = () => {
      resolve(null);
    };

    img.src = dataUrl;
  });
}

export async function downloadPoster(
  payload: PosterExportPayload,
  aspect: PosterAspectFormat,
  format: PosterFileFormat,
): Promise<boolean> {
  if (format === 'svg') {
    return downloadPosterSvg(payload, aspect);
  }
  const { width, height } = POSTER_DIMENSIONS[aspect];
  const svg = buildArchivalPosterSvg(payload, aspect);
  const pngBlob = await rasterizePosterSvgToPngBlob(svg, width, height);
  if (!pngBlob) return false;
  return triggerBlobDownload(pngBlob, sanitizePosterFilename(payload.filenameSlug, aspect, 'png'));
}
