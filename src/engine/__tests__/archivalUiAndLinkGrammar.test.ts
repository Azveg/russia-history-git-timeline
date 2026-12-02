import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getLinkVisualGrammar, LINK_GRAMMAR_LEGEND_ITEMS } from '../../utils/linkGrammar';
import { formatCardToMarkdown } from '../../utils/markdownExport';
import type { BranchDefinition, EnrichedEvent } from '../../types/timeline';

const SRC_DIR = path.resolve(process.cwd(), 'src');

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(SRC_DIR, relPath), 'utf8');
}

describe('Archival Dossier Presentation & Link Visual Grammar (v2.5.1 Part 3)', () => {
  it('maps link types to exact stroke grammar (solid for triggers/causes, dashed for enables, dotted for references)', () => {
    for (const causalType of ['triggers', 'causes', 'consequence', 'TRIGGERS']) {
      const g = getLinkVisualGrammar(causalType);
      expect(g.style).toBe('solid');
      expect(g.svgDashArray).toBeUndefined();
      expect(g.borderStyleClass).toBe('border-solid');
    }

    const enables = getLinkVisualGrammar('enables');
    expect(enables.style).toBe('dashed');
    expect(enables.svgDashArray).toBe('6 3');
    expect(enables.borderStyleClass).toBe('border-dashed');

    for (const refType of ['references', 'about_event', 'inspired_by', 'depicts', 'depicted_by']) {
      const g = getLinkVisualGrammar(refType);
      expect(g.style).toBe('dotted');
      expect(g.svgDashArray).toBe('2 3');
      expect(g.borderStyleClass).toBe('border-dotted');
    }

    const ctx = getLinkVisualGrammar('sync_context');
    expect(ctx.style).toBe('dashed');
    expect(ctx.svgDashArray).toBe('4 3');

    expect(LINK_GRAMMAR_LEGEND_ITEMS.map((item) => item.type)).toEqual([
      'triggers',
      'enables',
      'references',
    ]);
  });

  it('enforces zero inline style={...}, zero border-l-4, Cormorant italic quotes, and collapsible controls in archival UI', () => {
    const guardedComponents = [
      'components/ArchivalSourceAndDebateSection.tsx',
      'components/LinkStrokeIndicator.tsx',
      'components/CardDetailModal.tsx',
      'components/timeline/TimelineLiveReader.tsx',
      'components/CampaignCausalTracerModal.tsx',
    ];

    for (const rel of guardedComponents) {
      const src = readSrc(rel);
      expect(/\bstyle\s*=\s*\{/.test(src), `Inline style detected in ${rel}`).toBe(false);
      expect(/\bborder-l-4\b/.test(src), `border-l-4 detected in ${rel}`).toBe(false);
    }

    const archivalSrc = readSrc('components/ArchivalSourceAndDebateSection.tsx');
    expect(archivalSrc).toContain('Голос источника');
    expect(archivalSrc).toContain('Дискуссии в историографии');
    expect(archivalSrc).toContain('font-serif italic');
    expect(archivalSrc).toContain('aria-expanded={isExcerptOpen}');
    expect(archivalSrc).toContain('aria-expanded={isDebateOpen}');

    const cardModalSrc = readSrc('components/CardDetailModal.tsx');
    expect(cardModalSrc).toContain('<ArchivalSourceAndDebateSection');
    expect(cardModalSrc).toContain('<LinkGrammarLegend');
    expect(cardModalSrc).toContain('<LinkStrokeIndicator');

    const liveReaderSrc = readSrc('components/timeline/TimelineLiveReader.tsx');
    expect(liveReaderSrc).toContain('<ArchivalSourceAndDebateSection');
    expect(liveReaderSrc).toContain('<LinkGrammarLegend');
    expect(liveReaderSrc).toContain('<LinkStrokeIndicator');

    const streamRowSrc = readSrc('components/timeline/TimelineStreamRow.tsx');
    expect(streamRowSrc).toContain('getLinkVisualGrammar');
    expect(streamRowSrc).toContain('strokeDasharray={busGrammar.svgDashArray}');
  });

  it('includes primaryExcerpt and historiographyDebate in Markdown card export', () => {
    const branch: BranchDefinition = {
      id: 'REFORMS_ECO',
      gitName: 'economy/reforms',
      label: 'Экономика, право и госреформы',
      short: 'reforms',
      sourceFile: 'data/economics.json',
      description: '',
      color: '#10b981',
      badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
      isMilitary: false,
    };

    const card: EnrichedEvent = {
      id: '1861-reform-emancipation',
      startYear: 1861,
      endYear: 1874,
      period: '1861–1874',
      title: 'Великие реформы Александра II',
      subtitle: 'Отмена крепостного права и системное обновление институтов',
      details: 'Комплекс реформ 1860–1870-х гг.',
      task: 'REFORMS_ECO',
      region: 'Российская империя',
      type: 'Государственная реформа',
      primaryExcerpt: {
        text: '«Крепостное право отменяется навсегда...»',
        source: 'Манифест 19 февраля 1861 г. // ПСЗРИ. Т. 36.',
      },
      historiographyDebate: [
        { view: 'Школа А', summary: 'Мирный системный поворот.' },
        { view: 'Школа Б', summary: 'Компромисс с сохранением общины.' },
      ],
      sourceFile: 'data/economics.json',
      detailScope: 'core',
      seq: 1,
      activeFrom: 1861,
      activeTo: 1874,
      startPrecision: { year: 1861, sortKey: 18610000, precision: 'year' },
      activeStartPrecision: { year: 1861, sortKey: 18610000, precision: 'year' },
      endPrecision: { year: 1874, sortKey: 18740000, precision: 'year' },
      isAtomic: false,
      duration: 13,
      eraId: 'ERA_8',
      eraRoman: 'VIII',
      eraTitle: 'Эпоха Великих реформ',
      overlappingRulers: [],
      ruler: 'Александр II',
      reignPeriod: '1855–1881',
      prerequisitesList: [],
      concurrentEvents: [],
      explicitLinks: [],
      retrospectiveLinks: [],
    };

    const md = formatCardToMarkdown({
      card,
      branch,
      parentBranch: null,
      era: null,
      allEventsById: new Map([[card.id, card]]),
      branchesById: new Map([[branch.id, branch]]),
    });

    expect(md.content).toContain('## Голос источника');
    expect(md.content).toContain('> *«Крепостное право отменяется навсегда...»*');
    expect(md.content).toContain('## Дискуссии в историографии');
    expect(md.content).toContain('- **Школа А:** Мирный системный поворот.');
  });
});
