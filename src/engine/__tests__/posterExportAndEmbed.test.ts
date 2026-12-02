import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  POSTER_DIMENSIONS,
  buildArchivalPosterSvg,
  formatPosterDisplayUrl,
  sanitizePosterFilename,
  wrapPosterLines,
} from '../../utils/posterExport';
import {
  buildEmbedIframeSnippet,
  buildEmbedUrl,
  parseEmbedModeParam,
  stripEmbedParamFromUrl,
} from '../../utils/embedCode';

const ROOT_DIR = process.cwd();

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

describe('Client-side archival poster exporter (1200x630 & 1080x1350, ADR-032)', () => {
  it('defines exact landscape (1200x630) and portrait (1080x1350) dimensions and safe filenames', () => {
    expect(POSTER_DIMENSIONS.landscape).toEqual({ width: 1200, height: 630, label: '1200×630' });
    expect(POSTER_DIMENSIONS.portrait).toEqual({ width: 1080, height: 1350, label: '1080×1350' });

    expect(sanitizePosterFilename('event-1861-reform', 'landscape', 'png')).toBe(
      'event-1861-reform-1200x630.png',
    );
    expect(sanitizePosterFilename('Северная война!', 'portrait', 'svg')).toBe(
      'atlas-poster-1080x1350.svg',
    );
    expect(sanitizePosterFilename('era-ERA_5', 'portrait', 'svg')).toBe('era-era_5-1080x1350.svg');
  });

  it('formats human-readable node URLs and wraps long Russian lines with ellipsis', () => {
    expect(
      formatPosterDisplayUrl(
        'https://azveg.github.io/russia-history-git-timeline/e/1861-reform-emancipation/',
      ),
    ).toBe('azveg.github.io/russia-history-git-timeline/e/1861-reform-emancip…');

    expect(formatPosterDisplayUrl('/?compare=era:ERA_4~era:ERA_6')).toBe(
      '/?compare=era:ERA_4~era:ERA_6',
    );

    const wrapped = wrapPosterLines(
      'Судебная, земская, военная и крестьянская реформы Александра II в Российской империи',
      28,
      3,
    );
    expect(wrapped.length).toBe(3);
    expect(wrapped.every((line) => line.length <= 28)).toBe(true);
    expect(wrapped[2].endsWith('…')).toBe(true);
  });

  it('renders valid XML-escaped archival SVG posters in both 1200x630 and 1080x1350 without external assets', () => {
    const samplePayload = {
      filenameSlug: 'event-1861-reform',
      kicker: 'Экономика & реформы <тест>',
      period: '1861–1874',
      title: 'Великие реформы Александра II & «Манифест 19 февраля»',
      subtitle: 'Отмена крепостного права, создание земств и гласного суда присяжных',
      quote: {
        text: 'Осени себя крестным знамением, православный народ <проверка>',
        source: 'Манифест 19 февраля 1861 г.',
      },
      highlights: ['Итог: освобождение более 22 млн помещичьих крестьян'],
      stats: [
        { label: 'Событий', value: '14' },
        { label: 'Связей', value: '9' },
      ],
      accentColor: '#10b981',
      shareUrl: 'https://atlas.example/e/1861-reform-emancipation/',
      horizon: {
        minYear: 862,
        maxYear: 2000,
        startYear: 1861,
        endYear: 1874,
      },
    };

    const landscapeSvg = buildArchivalPosterSvg(samplePayload, 'landscape');
    expect(landscapeSvg).toContain('width="1200" height="630"');
    expect(landscapeSvg).toContain('#050811');
    expect(landscapeSvg).toContain('#0b1325');
    expect(landscapeSvg).toContain('#10b981');
    expect(landscapeSvg).toContain('atlas.example/e/1861-reform-emancipation');
    expect(landscapeSvg).toContain('&amp;');
    expect(landscapeSvg).not.toContain('<тест>');
    expect(landscapeSvg.replace('xmlns="http://www.w3.org/2000/svg"', '')).not.toMatch(
      /https?:\/\//i,
    );

    const portraitSvg = buildArchivalPosterSvg(samplePayload, 'portrait');
    expect(portraitSvg).toContain('width="1080" height="1350"');
    expect(portraitSvg).toContain('Манифест 19 февраля 1861 г.');
    expect(portraitSvg).toContain('&lt;проверка&gt;');
    expect(portraitSvg).toContain('atlas.example/e/1861-reform-emancipation');
    expect(portraitSvg).not.toContain('https://');

    // Verify CSP-safe data: URL rasterization (not blob: in img.src)
    const posterSrc = readSrc('src/utils/posterExport.ts');
    expect(posterSrc).toContain('data:image/svg+xml;charset=utf-8,');
    expect(posterSrc).toContain("canvas.toBlob((pngBlob) =>");
  });

  it('wires compact poster export menu into DossierModalHeader and all 7 dossier/tracer modals with zero inline styles', () => {
    const headerSrc = readSrc('src/components/DossierModalHeader.tsx');
    expect(headerSrc).toContain('posterPayload');
    expect(headerSrc).toContain('PNG · 1200×630');
    expect(headerSrc).toContain('PNG · 1080×1350');
    expect(headerSrc).toContain('SVG · 1200×630');
    expect(headerSrc).toContain('SVG · 1080×1350');
    expect(headerSrc).not.toMatch(/\bstyle\s*=\s*\{/);

    for (const modalRel of [
      'src/components/CardDetailModal.tsx',
      'src/components/EraSummaryModal.tsx',
      'src/components/PeriodSummaryModal.tsx',
      'src/components/WindowSummaryModal.tsx',
      'src/components/ComparePeriodsModal.tsx',
      'src/components/PersonDossierModal.tsx',
      'src/components/CampaignCausalTracerModal.tsx',
    ]) {
      const src = readSrc(modalRel);
      expect(src).toContain('posterPayload=');
    }
  });
});

describe('Embed mode (?embed=1) over ?view=graph|bands|chronicle & iframe snippet generator (ADR-032)', () => {
  it('parses embed parameter and builds clean embed URLs preserving slice state while stripping modal params', () => {
    expect(parseEmbedModeParam('1')).toBe(true);
    expect(parseEmbedModeParam('true')).toBe(true);
    expect(parseEmbedModeParam('TRUE')).toBe(true);
    expect(parseEmbedModeParam('0')).toBe(false);
    expect(parseEmbedModeParam(null)).toBe(false);
    expect(parseEmbedModeParam(undefined)).toBe(false);

    const embedBands = buildEmbedUrl(
      'https://atlas.example/?from=1855&to=1881&branches=overview&card=1861-reform-emancipation#section',
      { displayMode: 'bands' },
    );
    expect(embedBands).toBe(
      'https://atlas.example/?from=1855&to=1881&branches=overview&view=bands&embed=1',
    );

    const embedGraph = buildEmbedUrl(
      'https://atlas.example/?from=1700&to=1725&view=chronicle&era=ERA_5',
      { displayMode: 'graph' },
    );
    expect(embedGraph).toBe('https://atlas.example/?from=1700&to=1725&embed=1');

    expect(
      stripEmbedParamFromUrl('https://atlas.example/?from=1855&to=1881&view=bands&embed=1'),
    ).toBe('https://atlas.example/?from=1855&to=1881&view=bands');
  });

  it('generates escaped, lazy-loaded iframe snippets with strict referrer policy', () => {
    const snippet = buildEmbedIframeSnippet('https://atlas.example/?view=bands&embed=1', {
      height: 640,
      title: 'Срез "Великие реформы" <1855–1881>',
    });

    expect(snippet).toContain('<iframe src="https://atlas.example/?view=bands&amp;embed=1"');
    expect(snippet).toContain('width="100%" height="640"');
    expect(snippet).toContain('loading="lazy"');
    expect(snippet).toContain('referrerpolicy="strict-origin-when-cross-origin"');
    expect(snippet).toContain('&quot;Великие реформы&quot; &lt;1855–1881&gt;');
  });

  it('hides TopControlBar and page chrome in App.tsx when ?embed=1 is active and exposes EmbedCodePopover without inline styles', () => {
    const appSrc = readSrc('src/App.tsx');
    const gitTimelineSrc = readSrc('src/components/GitTimeline.tsx');
    const popoverSrc = readSrc('src/components/timeline/EmbedCodePopover.tsx');
    const invariantsSrc = readSrc('scripts/verify-agent-invariants.mjs');

    expect(popoverSrc).not.toMatch(/\bstyle\s*=\s*\{/);
    expect(popoverSrc).toContain('Код для встраивания');
    expect(popoverSrc).toContain('Скопировать iframe');
    expect(invariantsSrc).toContain('src/components/timeline/EmbedCodePopover.tsx');

    expect(appSrc).toContain("parseEmbedModeParam(initialParams.get('embed'))");
    expect(appSrc).toContain("document.documentElement.style.setProperty('--top-bar-height', '0px')");
    expect(appSrc).toContain('{!isEmbedMode && (');
    expect(appSrc).toContain('isEmbedMode={isEmbedMode}');
    expect(appSrc).toContain('Открыть полный интерактивный атлас ↗');

    expect(gitTimelineSrc).toContain('<EmbedCodePopover');
    expect(gitTimelineSrc).toContain('Полный атлас');
  });
});
