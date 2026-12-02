import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  WORKSPACE_MODE_META,
  WORKSPACE_MODE_ORDER,
  parseTimelineDisplayModeParam,
  resolveWorkspaceModeFromHotkey,
  serializeTimelineDisplayModeParam,
} from '../../components/timeline/timelineChronicleModel';
import {
  parseTimelineDisplayModeParam as parseFromUrlSync,
  serializeTimelineDisplayModeParam as serializeFromUrlSync,
} from '../../hooks/useTimelineUrlSync';

const ROOT = process.cwd();

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Workspace 3-mode URL serialization and metadata (ADR-028)', () => {
  it('round-trips graph, bands, and chronicle modes safely', () => {
    expect(parseTimelineDisplayModeParam(null)).toBe('graph');
    expect(parseTimelineDisplayModeParam(undefined)).toBe('graph');
    expect(parseTimelineDisplayModeParam('')).toBe('graph');
    expect(parseTimelineDisplayModeParam('graph')).toBe('graph');
    expect(parseTimelineDisplayModeParam('unknown')).toBe('graph');
    expect(parseTimelineDisplayModeParam('bands')).toBe('bands');
    expect(parseTimelineDisplayModeParam(' BANDS ')).toBe('bands');
    expect(parseTimelineDisplayModeParam('chronicle')).toBe('chronicle');
    expect(parseTimelineDisplayModeParam('Chronicle')).toBe('chronicle');

    expect(serializeTimelineDisplayModeParam('graph')).toBeNull();
    expect(serializeTimelineDisplayModeParam(undefined)).toBeNull();
    expect(serializeTimelineDisplayModeParam('bands')).toBe('bands');
    expect(serializeTimelineDisplayModeParam('chronicle')).toBe('chronicle');

    // Re-exported from useTimelineUrlSync for consistent URL contract
    expect(parseFromUrlSync('bands')).toBe('bands');
    expect(serializeFromUrlSync('bands')).toBe('bands');
  });

  it('defines the approved concise labels, subtitles, and 1/2/3 hotkeys', () => {
    expect(WORKSPACE_MODE_ORDER).toEqual(['graph', 'bands', 'chronicle']);
    expect(WORKSPACE_MODE_META.graph.label).toBe('Граф связей');
    expect(WORKSPACE_MODE_META.graph.hotkey).toBe('1');
    expect(WORKSPACE_MODE_META.bands.label).toBe('Карта полос');
    expect(WORKSPACE_MODE_META.bands.hotkey).toBe('2');
    expect(WORKSPACE_MODE_META.chronicle.label).toBe('Хроника');
    expect(WORKSPACE_MODE_META.chronicle.hotkey).toBe('3');

    for (const mode of WORKSPACE_MODE_ORDER) {
      expect(WORKSPACE_MODE_META[mode].subtitle.trim().length).toBeGreaterThan(12);
    }
  });
});

describe('Workspace 1/2/3 keyboard hotkey guard (ADR-028)', () => {
  it('maps 1, 2, 3 to graph, bands, chronicle outside inputs when no modal is open', () => {
    expect(resolveWorkspaceModeFromHotkey({ key: '1', target: { tagName: 'DIV' } }, false)).toBe('graph');
    expect(resolveWorkspaceModeFromHotkey({ key: '2', target: { tagName: 'BUTTON' } }, false)).toBe('bands');
    expect(resolveWorkspaceModeFromHotkey({ key: '3', target: null }, false)).toBe('chronicle');
    expect(resolveWorkspaceModeFromHotkey({ key: '4', target: null }, false)).toBeNull();
    expect(resolveWorkspaceModeFromHotkey({ key: 'Escape', target: null }, false)).toBeNull();
  });

  it('ignores hotkeys inside editable fields, with modifier keys, or when a modal is open', () => {
    expect(resolveWorkspaceModeFromHotkey({ key: '1', target: { tagName: 'INPUT' } }, false)).toBeNull();
    expect(resolveWorkspaceModeFromHotkey({ key: '2', target: { tagName: 'textarea' } }, false)).toBeNull();
    expect(resolveWorkspaceModeFromHotkey({ key: '3', target: { tagName: 'SELECT' } }, false)).toBeNull();
    expect(
      resolveWorkspaceModeFromHotkey({ key: '2', target: { tagName: 'DIV', isContentEditable: true } }, false),
    ).toBeNull();

    expect(resolveWorkspaceModeFromHotkey({ key: '1', ctrlKey: true }, false)).toBeNull();
    expect(resolveWorkspaceModeFromHotkey({ key: '2', metaKey: true }, false)).toBeNull();
    expect(resolveWorkspaceModeFromHotkey({ key: '3', altKey: true }, false)).toBeNull();
    expect(resolveWorkspaceModeFromHotkey({ key: '2', shiftKey: true }, false)).toBeNull();
    expect(resolveWorkspaceModeFromHotkey({ key: '2', defaultPrevented: true }, false)).toBeNull();

    expect(resolveWorkspaceModeFromHotkey({ key: '1' }, true)).toBeNull();
    expect(resolveWorkspaceModeFromHotkey({ key: '2' }, true)).toBeNull();
    expect(resolveWorkspaceModeFromHotkey({ key: '3' }, true)).toBeNull();
  });
});

describe('Single Active Canvas, WorkspaceHeaderBar, and Live Reader bridges (ADR-028)', () => {
  it('keeps WorkspaceHeaderBar and TimelineLiveReader free of inline style={...} and guarded by invariants', () => {
    const headerSrc = readSrc('src/components/timeline/WorkspaceHeaderBar.tsx');
    const readerSrc = readSrc('src/components/timeline/TimelineLiveReader.tsx');
    const invariantsSrc = readSrc('scripts/verify-agent-invariants.mjs');

    expect(headerSrc).not.toMatch(/\bstyle\s*=\s*\{/);
    expect(readerSrc).not.toMatch(/\bstyle\s*=\s*\{/);
    expect(headerSrc).toContain('role="tablist"');
    expect(headerSrc).toContain('role="tab"');
    expect(invariantsSrc).toContain('src/components/timeline/WorkspaceHeaderBar.tsx');

    expect(readerSrc).toContain('Показать в Графе ↓');
    expect(readerSrc).toContain('Срез на полосах →');
    expect(readerSrc).toContain('Паспорт →');
  });

  it('decouples OverlapMapSection from FilterPanel and unmounts inactive canvases in App and GitTimeline', () => {
    const appSrc = readSrc('src/App.tsx');
    const gitTimelineSrc = readSrc('src/components/GitTimeline.tsx');
    const overlapSrc = readSrc('src/components/OverlapMapSection.tsx');
    const streamRowSrc = readSrc('src/components/timeline/TimelineStreamRow.tsx');
    const chronicleSrc = readSrc('src/components/timeline/TimelineChronicleView.tsx');

    expect(appSrc).toContain("const showOverlapMatrix = displayMode === 'bands';");
    expect(appSrc).not.toContain('const showOverlapMatrix = !isFiltersCollapsed;');
    expect(appSrc).toContain('renderBandsCanvas={renderBandsCanvas}');
    expect(appSrc).toContain('resolveWorkspaceModeFromHotkey');
    // OverlapMapSection is rendered strictly via renderBandsCanvas, not stacked above <main>
    expect(appSrc.match(/<OverlapMapSection/g)?.length).toBe(1);

    expect(gitTimelineSrc).toContain('<WorkspaceHeaderBar');
    expect(gitTimelineSrc).toContain("displayMode === 'bands'");
    expect(gitTimelineSrc).toContain("displayMode === 'graph'\n        ? precomputeTimelineLayout");
    expect(gitTimelineSrc).toContain('onShowInGraph={handleShowInGraph}');
    expect(gitTimelineSrc).toContain('onShowInBands={handleShowInBands}');
    expect(gitTimelineSrc).toContain('onOpenEraInBands={handleOpenEraInBands}');

    expect(overlapSrc).toContain('selectedEventId');
    expect(overlapSrc).toContain('onSelectEvent');
    expect(overlapSrc).toContain('onDoubleClick');
    expect(overlapSrc).toContain('onShowInGraph');

    expect(streamRowSrc).toContain('Срез на полосах →');
    expect(chronicleSrc).toContain('Срез на полосах →');
  });
});

describe('3-zone control deduplication, 2-section Analysis drawer, and ActiveFilterStrip (ADR-029)', () => {
  it('keeps ActiveFilterStrip free of inline styles and guards it in verify-agent-invariants', () => {
    const stripSrc = readSrc('src/components/ActiveFilterStrip.tsx');
    const invariantsSrc = readSrc('scripts/verify-agent-invariants.mjs');

    expect(stripSrc).not.toMatch(/\bstyle\s*=\s*\{/);
    expect(stripSrc).toContain('Активные фильтры:');
    expect(invariantsSrc).toContain('src/components/ActiveFilterStrip.tsx');
  });

  it('refactors FilterPanel into a collapsed-by-default 2-section drawer without duplicate search/zoom/bands controls', () => {
    const filterSrc = readSrc('src/components/FilterPanel.tsx');
    const dashboardSrc = readSrc('src/components/DashboardHeader.tsx');

    expect(filterSrc).toContain('if (!isAdvancedExpanded)');
    expect(filterSrc).toContain('<ActiveFilterStrip');
    expect(filterSrc).toContain('Фильтры связей и сюжетов');
    expect(filterSrc).toContain('Спецрежимы');
    expect(filterSrc).not.toContain('Карта полос');
    expect(filterSrc).not.toContain('Досье окна');
    expect(filterSrc).not.toContain('Горячие узлы:');
    expect(filterSrc).not.toMatch(/\bstyle\s*=\s*\{/);

    expect(dashboardSrc).toContain('atlas-welcome-dismissed-v1');
    expect(dashboardSrc).toContain('С чего начать:');
  });

  it('removes duplicated zoom/window/region controls from OverlapMapSection and GitTimeline and adapts TopControlBar View popover', () => {
    const overlapSrc = readSrc('src/components/OverlapMapSection.tsx');
    const gitTimelineSrc = readSrc('src/components/GitTimeline.tsx');
    const topBarSrc = readSrc('src/components/TopControlBar.tsx');

    expect(overlapSrc).toContain('isExpanded && !embeddedInWorkspace && onOpenWindowModal');
    expect(overlapSrc).toContain('{!embeddedInWorkspace && (');
    expect(gitTimelineSrc).not.toContain('getMacroRegionOption');

    expect(topBarSrc).toContain('WORKSPACE_MODE_META[displayMode]');
    expect(topBarSrc).toContain('Записи без точного дня');
    expect(topBarSrc).toContain('xl:flex-row');
    expect(topBarSrc).toContain('aria-label="Настройки отображения ленты"');
  });
});

describe('Editorial TimelineStreamRow v3 card anatomy («Событие в центре», ADR-030)', () => {
  it('removes AlertTriangle banners and all inline style={...} from EVENT_COMMIT cards', () => {
    const rowSrc = readSrc('src/components/timeline/TimelineStreamRow.tsx');
    const cardSectionStart = rowSrc.indexOf('{isCompact ? (');
    const cardSectionEnd = rowSrc.indexOf("} else if (item.rowType === 'EVENT_END'");
    expect(cardSectionStart).toBeGreaterThan(-1);
    expect(cardSectionEnd).toBeGreaterThan(cardSectionStart);

    const cardSection = rowSrc.slice(cardSectionStart, cardSectionEnd);
    expect(cardSection).not.toMatch(/\bstyle\s*=\s*\{/);
    expect(rowSrc).not.toContain('AlertTriangle');
    expect(cardSection).not.toContain('borderLeftWidth');
    expect(cardSection).not.toContain('Скрыто связей:');
  });

  it('uses 3-level hierarchy with untruncated h4 title, richness markers, and progressive action disclosure', () => {
    const rowSrc = readSrc('src/components/timeline/TimelineStreamRow.tsx');
    const gitTimelineSrc = readSrc('src/components/GitTimeline.tsx');

    // Detailed card title is never squeezed with sm:truncate
    const h4Match = rowSrc.match(/<h4\s+className="([^"]+)"/);
    expect(h4Match).not.toBeNull();
    expect(h4Match?.[1]).toContain('line-clamp-2');
    expect(h4Match?.[1]).not.toContain('sm:truncate');

    // v2.5.2.2: graph cards keep only unique «К концу / К началу» navigation; all reader duplicates removed
    const cardSectionStart = rowSrc.indexOf('{isCompact ? (');
    const cardSectionEnd = rowSrc.indexOf("} else if (item.rowType === 'EVENT_END'");
    const cardSection = rowSrc.slice(cardSectionStart, cardSectionEnd);

    expect(cardSection).toContain('К концу');
    expect(rowSrc).toContain('К началу');
    expect(cardSection).not.toContain('Источник');
    expect(cardSection).not.toContain('Дискуссии');
    expect(cardSection).not.toContain('На полосах');
    expect(cardSection).not.toContain('Кампания →');
    expect(cardSection).not.toContain('Паспорт →');
    expect(cardSection).not.toContain('Фокус');
    expect(cardSection).not.toContain('absolute right-');

    // Compact single-line overline & two-column graph width budget (v2.5.2.1)
    expect(cardSection).toContain(
      'flex flex-nowrap items-center gap-x-1.5 font-mono text-[11px] text-slate-400 min-w-0 overflow-hidden whitespace-nowrap',
    );
    expect(gitTimelineSrc).toContain('TWO_COLUMN_GRAPH_MAX_SVG_WIDTH');
    expect(gitTimelineSrc).toContain('xl:grid-cols-[minmax(0,1fr)_352px]');

    expect(gitTimelineSrc).toContain('isSelectedForReader=');
    expect(gitTimelineSrc).toContain('onShowInBands={handleShowInBands}');
    expect(gitTimelineSrc).toContain('onOpenCampaign={onOpenCampaign}');
  });
});

describe('Bands slice UX fixes: unified ruler/event preview, popover scroll isolation, and TopControlBar non-overlap', () => {
  it('routes single-click on rulers in OverlapMapSection to TimelineLiveReader and double-click / arrow to PeriodSummaryModal', () => {
    const overlapSrc = readSrc('src/components/OverlapMapSection.tsx');
    const readerSrc = readSrc('src/components/timeline/TimelineLiveReader.tsx');
    const gitTimelineSrc = readSrc('src/components/GitTimeline.tsx');
    const appSrc = readSrc('src/App.tsx');

    expect(overlapSrc).toContain('selectedRulerId');
    expect(overlapSrc).toContain('onSelectRuler');
    expect(overlapSrc).toContain('onDoubleClick={() => onOpenPeriodModal(r.id)}');
    expect(overlapSrc).toContain('Открыть полное досье правления');

    expect(readerSrc).toContain('selectedRuler');
    expect(readerSrc).toContain('Живая читалка выбранного правления');
    expect(readerSrc).toContain('Досье →');
    expect(readerSrc).toContain('Окно правления');
    expect(readerSrc).not.toMatch(/\bstyle\s*=\s*\{/);

    expect(gitTimelineSrc).toContain('selectedReaderRulerId');
    expect(gitTimelineSrc).toContain('handleSelectReaderRuler');
    expect(appSrc).toContain('selectedRulerId={selectedRulerId}');
    expect(appSrc).toContain('onSelectRuler={onSelectRuler}');
  });

  it('isolates wheel and overscroll chaining strictly inside the pinned scanline popover', () => {
    const scrollUtilSrc = readSrc('src/utils/scrollIsolation.ts');
    const overlapSrc = readSrc('src/components/OverlapMapSection.tsx');

    expect(scrollUtilSrc).toContain('export function usePopoverScrollContainment');
    expect(scrollUtilSrc).toContain('{ passive: false }');
    expect(overlapSrc).toContain('usePopoverScrollContainment');
    expect(overlapSrc).toContain('pinnedSlicePopoverRef');
    expect(overlapSrc).toContain('pinnedSliceBodyRef');
    expect(overlapSrc).toContain('overflow-y-auto overscroll-contain');
  });

  it('prevents TopControlBar filter overlap on any time window by relocating custom year inputs to EraSelectorPopover and bounding breadcrumb width', () => {
    const topBarSrc = readSrc('src/components/TopControlBar.tsx');
    const eraPopoverSrc = readSrc('src/components/EraSelectorPopover.tsx');

    // Overflowing 2xl inline window box removed from TopControlBar and moved into EraSelectorPopover
    expect(topBarSrc).not.toContain('hidden 2xl:flex');
    expect(topBarSrc).toContain('xl:shrink-0');
    expect(topBarSrc).toContain('xl:flex-1');
    expect(topBarSrc).toContain('xl:max-w-[228px]');
    expect(topBarSrc).toContain('xl:flex-row');

    expect(eraPopoverSrc).toContain('aria-label="Год начала"');
    expect(eraPopoverSrc).toContain('aria-label="Год окончания"');
    expect(eraPopoverSrc).toContain('onShiftWindow');
  });

  it('aligns all page-level horizontal containers to the same max-w-7xl 2xl:max-w-[1440px] grid (v2.5.2.3)', () => {
    const appSrc = readSrc('src/App.tsx');
    const topBarSrc = readSrc('src/components/TopControlBar.tsx');
    const dashboardSrc = readSrc('src/components/DashboardHeader.tsx');
    const pwaBannerSrc = readSrc('src/components/PwaStatusBanner.tsx');

    expect(appSrc).toMatch(/<main[\s\S]{0,120}max-w-7xl 2xl:max-w-\[1440px\]/);
    expect(topBarSrc).toContain('max-w-7xl 2xl:max-w-[1440px]');
    expect(dashboardSrc).toContain('max-w-7xl 2xl:max-w-[1440px]');
    expect(pwaBannerSrc).toContain('max-w-7xl 2xl:max-w-[1440px]');
    // No orphaned max-w-7xl without 2xl:max-w-[1440px] in App.tsx
    const bareMaxW7xl = appSrc.match(/max-w-7xl(?!\s+2xl:max-w-\[1440px\])/g);
    expect(bareMaxW7xl).toBeNull();
  });
});
