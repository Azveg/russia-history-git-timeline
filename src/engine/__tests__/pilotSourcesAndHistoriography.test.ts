import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { discoverTimelineModules } from '../../../scripts/timelineModules.mjs';
import {
  buildCommandSearchIndex,
  getEnrichedEvents,
  resolveMacroEras,
  sanitizeTimelineNode,
  searchCommandIndex,
} from '../timelineEngine.ts';
import type { BranchFile, RulerPeriod, SyncManifest, TimelineDataFile } from '../../types/timeline';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');
const MANIFEST_PATH = path.join(PUBLIC_DIR, 'data/sync.manifest.json');

const STYLE_CLICHE_STEMS = [
  'триумф',
  'грандиозн',
  'легендарн',
  'гениальн',
  'величайш',
  'блестящ',
  'сокрушительн',
  'героическ',
  'эпохальн',
  'титаническ',
  'феноменальн',
  'молниеносн',
  'чудовищн',
  'безупречн',
  'беспрецедентн',
  'жесточайш',
  'оглушительн',
  'невиданн',
  'потрясающ',
  'невероятн',
  'непревзойд',
  'блистательн',
  'бессмертн',
  'немеркнущ',
  'величественн',
  'мощнейш',
  'уникальн',
  'кровав',
  'катастрофическ',
  'трагическ',
  'агони',
  'надлом',
  'сговор',
  'позорн',
  'унизительн',
  'беспощадн',
  'вероломн',
  'шедевр',
  'подлинн',
  'великолепн',
  'редчайш',
  'мгновенн',
  'громово',
  'громовы',
];
const STYLE_CLICHE_REGEX = new RegExp(`(?<![а-яё])(${STYLE_CLICHE_STEMS.join('|')})[а-яё]*`, 'i');

describe('Pilot Primary Sources & Historiography Debate Corpus (v2.5.1 Part 2)', () => {
  it('ships 50 verified milestones across IX–XX centuries with primaryExcerpt (<= 280 chars) and >= 2 neutral debate schools', () => {
    const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')) as SyncManifest;
    const discovered = discoverTimelineModules(PUBLIC_DIR, manifest.mountedFiles);

    const pilotNodes: Array<{
      id: string;
      startYear: number;
      file: string;
      primaryExcerpt: { text: string; source: string };
      historiographyDebate: Array<{ view: string; summary: string }>;
    }> = [];

    for (const mod of discovered) {
      expect(mod.parseError).toBeFalsy();
      const data = mod.data as Record<string, unknown>;
      if (!Array.isArray(data.nodes)) continue;

      for (const rawNode of data.nodes as Array<Record<string, unknown>>) {
        const hasExcerpt = rawNode.primaryExcerpt !== undefined;
        const hasDebate = rawNode.historiographyDebate !== undefined;
        if (!hasExcerpt && !hasDebate) continue;

        expect(hasExcerpt, `Node ${String(rawNode.id)} missing primaryExcerpt`).toBe(true);
        expect(hasDebate, `Node ${String(rawNode.id)} missing historiographyDebate`).toBe(true);

        const pe = rawNode.primaryExcerpt as { text?: unknown; source?: unknown };
        expect(typeof pe.text).toBe('string');
        expect(typeof pe.source).toBe('string');
        const text = (pe.text as string).trim();
        const source = (pe.source as string).trim();
        expect(text.length, `${String(rawNode.id)} primaryExcerpt too short`).toBeGreaterThanOrEqual(10);
        expect(text.length, `${String(rawNode.id)} primaryExcerpt exceeds 280 chars`).toBeLessThanOrEqual(280);
        expect(source.length, `${String(rawNode.id)} primaryExcerpt source missing`).toBeGreaterThanOrEqual(4);

        const hd = rawNode.historiographyDebate as Array<{ view?: unknown; summary?: unknown }>;
        expect(Array.isArray(hd)).toBe(true);
        expect(hd.length, `${String(rawNode.id)} needs >= 2 historiographical positions`).toBeGreaterThanOrEqual(2);

        const viewsSeen = new Set<string>();
        for (const entry of hd) {
          expect(typeof entry.view).toBe('string');
          expect(typeof entry.summary).toBe('string');
          const view = (entry.view as string).trim();
          const summary = (entry.summary as string).trim();
          expect(view.length).toBeGreaterThanOrEqual(4);
          expect(summary.length).toBeGreaterThanOrEqual(20);
          expect(viewsSeen.has(view.toLowerCase())).toBe(false);
          viewsSeen.add(view.toLowerCase());

          for (const fieldVal of [view, summary]) {
            const withoutQuotes = fieldVal.replace(/«[^»]*»/g, '«…»');
            expect(
              STYLE_CLICHE_REGEX.test(withoutQuotes),
              `Non-neutral cliché in ${String(rawNode.id)}: ${fieldVal}`,
            ).toBe(false);
          }
        }

        pilotNodes.push({
          id: String(rawNode.id),
          startYear: Number(rawNode.startYear),
          file: mod.relFromPublic,
          primaryExcerpt: { text, source },
          historiographyDebate: hd as Array<{ view: string; summary: string }>,
        });
      }
    }

    expect(pilotNodes.length).toBeGreaterThanOrEqual(50);

    // Check full IX–XX century coverage across all 11 canonical macro-eras
    const eras = resolveMacroEras(manifest.macroEras);
    const coveredEraIds = new Set<string>();
    for (const node of pilotNodes) {
      expect(node.startYear).toBeGreaterThanOrEqual(862);
      expect(node.startYear).toBeLessThanOrEqual(2000);
      const era = eras.find((e) => node.startYear >= e.startYear && node.startYear <= e.endYear);
      if (era) coveredEraIds.add(era.id);
    }
    expect(coveredEraIds.size).toBe(eras.length);
  });

  it('sanitizes, preserves in EnrichedEvent, and indexes primaryExcerpt & historiographyDebate in command search', () => {
    const clean = sanitizeTimelineNode({
      id: '1113-test-node',
      startYear: 1113,
      endYear: 1113,
      period: '1113',
      title: 'Тестовый узел летописи',
      subtitle: 'Проверка санитизации',
      details: 'Базовое описание.',
      task: 'WRITERS_WORKS',
      region: 'Киев',
      type: 'Летопись',
      primaryExcerpt: {
        text: '  «Се повести временных лет...»  ',
        source: '  Повесть временных лет // ПСРЛ. Т. 1.  ',
      },
      historiographyDebate: [
        { view: '  Школа А ', summary: ' Аргумент первой школы о происхождении текста. ' },
        { view: ' Школа Б ', summary: ' Аргумент второй школы о летописной компиляции. ' },
        { view: '   ', summary: 'Пустой заголовок должен отфильтровываться' },
      ],
    });

    expect(clean?.primaryExcerpt).toEqual({
      text: '«Се повести временных лет...»',
      source: 'Повесть временных лет // ПСРЛ. Т. 1.',
    });
    expect(clean?.historiographyDebate).toEqual([
      { view: 'Школа А', summary: 'Аргумент первой школы о происхождении текста.' },
      { view: 'Школа Б', summary: 'Аргумент второй школы о летописной компиляции.' },
    ]);

    const malformed = sanitizeTimelineNode({
      id: '1114-test-empty',
      startYear: 1114,
      endYear: 1114,
      period: '1114',
      title: 'Пустые поля',
      subtitle: '',
      details: '',
      task: 'WRITERS_WORKS',
      region: 'Киев',
      type: 'Событие',
      primaryExcerpt: { text: '   ', source: 'Источник' },
      historiographyDebate: [],
    });
    expect(malformed?.primaryExcerpt).toBeUndefined();
    expect(malformed?.historiographyDebate).toBeUndefined();

    // Index search integration check on real enriched node
    const writersFile = JSON.parse(
      fs.readFileSync(path.join(PUBLIC_DIR, 'data/writers_works.json'), 'utf8'),
    ) as BranchFile;
    const manifest: SyncManifest = {
      project: 'test',
      schemaVersion: '2.0.0',
      timeAxis: { minYear: 862, maxYear: 2000, resolution: 'year', overlapRule: 'inclusive' },
      mountedFiles: [
        {
          fileId: writersFile.fileId,
          path: 'data/writers_works.json',
          role: 'thematic_branch',
          branchIds: ['WRITERS_WORKS'],
          title: 'Литература',
          enabled: true,
        },
      ],
      macroEras: [],
      crossLinks: [],
    };
    const filesMap: Record<string, TimelineDataFile> = { 'data/writers_works.json': writersFile };
    const rulers: RulerPeriod[] = [];
    const enriched = getEnrichedEvents(manifest, filesMap, rulers);
    const pvl = enriched.find((ev) => ev.id === '1113-povest-vremennykh-let');
    expect(pvl?.primaryExcerpt?.text).toContain('Се повести временных лет');
    expect(pvl?.historiographyDebate?.length).toBeGreaterThanOrEqual(2);

    const searchIndex = buildCommandSearchIndex({
      eras: [],
      rulers,
      events: enriched,
      personDossiers: new Map(),
      campaignPacks: [],
      branches: [],
    });
    const groups = searchCommandIndex(searchIndex, 'антинорманнистский');
    const hits = groups.flatMap((g) => g.items);
    expect(hits.some((h) => h.targetId === '1113-povest-vremennykh-let')).toBe(true);
  });
});
