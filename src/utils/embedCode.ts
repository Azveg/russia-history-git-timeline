import {
  serializeTimelineDisplayModeParam,
  type TimelineDisplayMode,
} from '../components/timeline/timelineChronicleModel';

const MODAL_ONLY_PARAMS = ['card', 'ruler', 'person', 'era', 'window', 'compare'] as const;

export function parseEmbedModeParam(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const clean = raw.trim().toLowerCase();
  return clean === '1' || clean === 'true';
}

/**
 * Формирует чистый URL для встраивания (`?embed=1`) поверх активного режима `?view=graph|bands|chronicle`,
 * сохраняя срез лет, выбранные ветки, регион, сюжет и цепочку, но убирая открытые модальные окна.
 */
export function buildEmbedUrl(
  currentHref: string,
  options?: {
    displayMode?: TimelineDisplayMode;
  },
): string {
  const parsed = new URL(currentHref, 'https://atlas.local');
  for (const modalKey of MODAL_ONLY_PARAMS) {
    parsed.searchParams.delete(modalKey);
  }

  if (options?.displayMode) {
    const serializedView = serializeTimelineDisplayModeParam(options.displayMode);
    if (serializedView) {
      parsed.searchParams.set('view', serializedView);
    } else {
      parsed.searchParams.delete('view');
    }
  }

  parsed.searchParams.set('embed', '1');
  parsed.hash = '';

  if (parsed.hostname === 'atlas.local') {
    return `${parsed.pathname}?${parsed.searchParams.toString()}`;
  }
  return parsed.toString();
}

/**
 * Формирует ссылку для выхода из встроенного виджета в полный интерактивный атлас (без `embed=1`).
 */
export function stripEmbedParamFromUrl(currentHref: string): string {
  const parsed = new URL(currentHref, 'https://atlas.local');
  parsed.searchParams.delete('embed');
  const query = parsed.searchParams.toString();
  if (parsed.hostname === 'atlas.local') {
    return `${parsed.pathname}${query ? `?${query}` : ''}${parsed.hash}`;
  }
  return parsed.toString();
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildEmbedIframeSnippet(
  embedUrl: string,
  options?: {
    title?: string;
    height?: number;
  },
): string {
  const safeHeight = Math.max(360, Math.min(1400, Math.round(options?.height ?? 640)));
  const safeTitle =
    options?.title?.trim() || 'Исторический атлас-хронограф — интерактивный срез';

  return `<iframe src="${escapeHtmlAttr(embedUrl)}" width="100%" height="${safeHeight}" style="border:1px solid #1e293b;border-radius:16px;background:#050811;" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" title="${escapeHtmlAttr(safeTitle)}"></iframe>`;
}
