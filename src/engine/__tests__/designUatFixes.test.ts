import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getPreferredScrollBehavior, isApplePlatform } from '../../utils/scrollBehavior';

const ROOT = process.cwd();

function readWorkspaceFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

describe('Design & UX UAT remediation invariants (P0/P1/P2)', () => {
  it('enables viewport-fit=cover, archive surface tokens, scrollbar-gutter, and full prefers-reduced-motion', () => {
    const html = readWorkspaceFile('index.html');
    const css = readWorkspaceFile('src/index.css');

    expect(html).toContain('viewport-fit=cover');
    expect(css).toContain('--color-archive-canvas');
    expect(css).toContain('--color-archive-panel');
    expect(css).toContain('--text-2xs');
    expect(css).toContain('scrollbar-gutter: stable');
    expect(css).toContain('scroll-behavior: auto !important');
    expect(css).toContain('.scroll-fade-x');
    expect(css).toContain('min-height: 100dvh');
  });

  it('uses dvh and overscroll-contain across dossier modals and removes nonexistent animate-fade-in', () => {
    const modals = [
      'src/components/CardDetailModal.tsx',
      'src/components/EraSummaryModal.tsx',
      'src/components/WindowSummaryModal.tsx',
      'src/components/PeriodSummaryModal.tsx',
      'src/components/PersonDossierModal.tsx',
      'src/components/ComparePeriodsModal.tsx',
      'src/components/CampaignCausalTracerModal.tsx',
      'src/components/CampaignCatalogModal.tsx',
      'src/components/CommandPaletteModal.tsx',
    ];

    for (const file of modals) {
      const content = readWorkspaceFile(file);
      expect(content, `${file} should not use legacy max-h-[...vh]`).not.toMatch(/max-h-\[\d+vh\]/);
      expect(content, `${file} should use dvh`).toMatch(/max-h-\[\d+dvh\]/);
      expect(content, `${file} should contain overscroll-contain`).toContain('overscroll-contain');
      expect(content, `${file} should not reference undefined animate-fade-in`).not.toContain('animate-fade-in');
    }
  });

  it('implements keyboard scrollIntoView and WAI-ARIA listbox semantics in CommandPaletteModal', () => {
    const palette = readWorkspaceFile('src/components/CommandPaletteModal.tsx');

    expect(palette).toContain('data-palette-idx');
    expect(palette).toContain("scrollIntoView({ block: 'nearest' })");
    expect(palette).toContain('role="combobox"');
    expect(palette).toContain('role="listbox"');
    expect(palette).toContain('role="option"');
    expect(palette).toContain('aria-activedescendant');
  });

  it('fixes TimelineLiveReader focus button state, double scroll cap, and safe-area sheet', () => {
    const reader = readWorkspaceFile('src/components/timeline/TimelineLiveReader.tsx');

    expect(reader).not.toContain('max-h-[52vh]');
    expect(reader).toContain('max-h-[82dvh]');
    expect(reader).toContain('env(safe-area-inset-bottom)');
    expect(reader).toContain("isFocused ? 'В фокусе' : 'Фокус'");
    expect(reader).toContain('aria-pressed={isFocused}');
  });

  it('eliminates duplicate macro-region selects from FilterPanel and lifts toast above mobile reader bar', () => {
    const filterPanel = readWorkspaceFile('src/components/FilterPanel.tsx');
    const appTsx = readWorkspaceFile('src/App.tsx');

    expect(filterPanel).not.toContain('aria-label="Фильтр по макрорегиону"');
    expect(appTsx).toContain('env(safe-area-inset-bottom)');
    expect(appTsx).toContain('role="status"');
    expect(appTsx).toContain('aria-live="polite"');
  });

  it('expands touch hitboxes on OverlapMapSection scrubber handles and makes branch labels sticky', () => {
    const overlap = readWorkspaceFile('src/components/OverlapMapSection.tsx');

    expect(overlap).toContain('before:-inset-x-3');
    expect(overlap).toContain('sticky left-0 z-20');
  });

  it('makes EraAnalyticalProfileSection SVG histogram keyboard-accessible and fixes TopControlBar View dialog role', () => {
    const analytical = readWorkspaceFile('src/components/EraAnalyticalProfileSection.tsx');
    const topBar = readWorkspaceFile('src/components/TopControlBar.tsx');

    expect(analytical).toContain('role="button"');
    expect(analytical).toContain('tabIndex={0}');
    expect(analytical).toContain('onKeyDown=');
    expect(topBar).toContain('aria-label="Настройки отображения ленты"');
    expect(topBar).not.toContain('role="menuitemcheckbox"');
  });

  it('provides safe scrollBehavior and platform helpers', () => {
    expect(['auto', 'smooth']).toContain(getPreferredScrollBehavior());
    expect(typeof isApplePlatform()).toBe('boolean');
  });
});
