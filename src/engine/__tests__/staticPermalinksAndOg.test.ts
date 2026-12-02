import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  buildArchivalOgSvg,
  buildPermalinkRedirectScript,
  buildPermalinkStylesheet,
  buildSitemapXml,
  buildStaticPermalinkHtml,
  collectRepositorySnapshot,
  collectStaticPermalinkDescriptors,
  isSafePermalinkSlug,
  wrapSvgLines,
  writeStaticPermalinksToDist,
} from '../../../scripts/seoSnapshot';
import {
  buildServiceWorkerScript,
  filterPrecacheAssetPaths,
} from '../../../scripts/buildServiceWorker';
import { buildSharePermalink } from '../../utils/citation';

const ROOT_DIR = process.cwd();

describe('Build-time static permalinks (/e/, /era/, /c/) & archival OG cards (ADR-031)', () => {
  it('collects descriptors for all core events, macro-eras, and campaign packs without leaking campaign nodes into core events', () => {
    const snapshot = collectRepositorySnapshot(ROOT_DIR);
    expect(snapshot.macroEras.length).toBeGreaterThanOrEqual(11);
    expect(snapshot.events.length).toBeGreaterThanOrEqual(700);
    expect(snapshot.campaigns.some((c) => c.id === 'ww1')).toBe(true);

    const ww1Pack = snapshot.campaigns.find((c) => c.id === 'ww1')!;
    expect(ww1Pack.branchCount).toBe(7);
    expect(ww1Pack.eventCount).toBeGreaterThan(20);
    // Campaign nodes must remain isolated from core snapshot.events (ADR-011)
    expect(snapshot.events.some((ev) => ev.id.startsWith('ww1-'))).toBe(false);

    const descriptors = collectStaticPermalinkDescriptors(snapshot);
    const eventDescs = descriptors.filter((d) => d.kind === 'event');
    const eraDescs = descriptors.filter((d) => d.kind === 'era');
    const campaignDescs = descriptors.filter((d) => d.kind === 'campaign');

    expect(eraDescs.length).toBe(snapshot.macroEras.length);
    expect(campaignDescs.length).toBe(snapshot.campaigns.length);
    expect(eventDescs.length).toBe(snapshot.events.length);
    expect(descriptors.length).toBeGreaterThanOrEqual(790);
  });

  it('validates safe URL route slugs and wraps long Russian SVG text gracefully', () => {
    expect(isSafePermalinkSlug('1861-reform-emancipation')).toBe(true);
    expect(isSafePermalinkSlug('ERA_5')).toBe(true);
    expect(isSafePermalinkSlug('ww1')).toBe(true);
    expect(isSafePermalinkSlug('../etc/passwd')).toBe(false);
    expect(isSafePermalinkSlug('bad/slug')).toBe(false);
    expect(isSafePermalinkSlug('with spaces')).toBe(false);
    expect(isSafePermalinkSlug('')).toBe(false);

    const lines = wrapSvgLines(
      'Отмена крепостного права в Российской империи и начало эпохи Великих реформ Александра II',
      30,
      3,
    );
    expect(lines.length).toBe(3);
    expect(lines.every((line) => line.length <= 30)).toBe(true);
    expect(lines[2].endsWith('…')).toBe(true);
  });

  it('generates well-formed, XML-escaped archival 1200x630 SVG OG cards in the museum palette', () => {
    const svg = buildArchivalOgSvg(
      {
        kind: 'event',
        routePrefix: 'e',
        id: 'sample-xss-check',
        spaQueryParam: 'card',
        kicker: 'Экономика & реформы <test>',
        period: '1861',
        title: 'Манифест «О всеобщей вольности» & <реформа>',
        subtitle: 'Освобождение крестьян "де-юре" и создание выкупного механизма',
        description: 'Описание',
        accentColor: '#10b981',
        secondaryMeta: 'Реформа · Российская империя',
        startYear: 1861,
        endYear: 1861,
      },
      { minYear: 862, maxYear: 2000 },
    );

    expect(svg).toContain('width="1200" height="630"');
    expect(svg).toContain('#050811');
    expect(svg).toContain('#0b1325');
    expect(svg).toContain('#f59e0b');
    expect(svg).toContain('#10b981');
    expect(svg).toContain('&amp;');
    expect(svg).toContain('&lt;реформа&gt;');
    expect(svg).not.toContain('<реформа>');
    expect(svg.replace('xmlns="http://www.w3.org/2000/svg"', '')).not.toMatch(/https?:\/\//i);
  });

  it('generates strict-CSP static landing HTML with per-entity OG tags, escaped JSON-LD, and zero inline style/script', () => {
    const snapshot = collectRepositorySnapshot(ROOT_DIR);
    const descriptors = collectStaticPermalinkDescriptors(snapshot);
    const emancipation = descriptors.find((d) => d.id === '1861-reform-emancipation') ?? descriptors.find((d) => d.kind === 'event')!;
    const era = descriptors.find((d) => d.kind === 'era')!;
    const campaign = descriptors.find((d) => d.kind === 'campaign')!;

    for (const desc of [emancipation, era, campaign]) {
      const html = buildStaticPermalinkHtml(desc, {
        snapshot,
        siteUrl: 'https://azveg.github.io/russia-history-git-timeline',
      });

      expect(html).toContain(`<title>${desc.title} (${desc.period}) — Исторический атлас-хронограф</title>`);
      expect(html).toContain(`property="og:title" content="${desc.title} (${desc.period})"`);
      expect(html).toContain('property="og:image" content="https://azveg.github.io/russia-history-git-timeline/og-image.png?v=2"');
      expect(html).toContain(`property="og:image" content="https://azveg.github.io/russia-history-git-timeline/og/${desc.routePrefix}/${desc.id}.svg"`);
      expect(html).toContain(`rel="canonical" href="https://azveg.github.io/russia-history-git-timeline/${desc.routePrefix}/${desc.id}/"`);
      expect(html).toContain('name="twitter:card" content="summary_large_image"');
      expect(html).toContain('script-src \'self\'; style-src \'self\'');
      expect(html).not.toContain('unsafe-inline');
      expect(html).toContain('name="referrer" content="strict-origin-when-cross-origin"');
      expect(html).toContain('<script src="../../permalink-redirect.js" defer></script>');
      expect(html).toContain('<link rel="stylesheet" href="../../permalink.css" />');
      expect(html).not.toMatch(/\sstyle="/i);
      // JSON-LD must parse cleanly and never contain unescaped closing script tags
      const ldMatch = html.match(/<script type="application\/ld\+json">\n([\s\S]*?)\n\s*<\/script>/);
      expect(ldMatch).not.toBeNull();
      const parsedLd = JSON.parse(ldMatch![1]);
      expect(parsedLd['@context']).toBe('https://schema.org');
      expect(parsedLd.name).toBe(desc.title);
    }
  });

  it('redirects browsers safely via permalink-redirect.js on nested GitHub Pages and custom domains while respecting ?no_redirect=1', () => {
    const script = buildPermalinkRedirectScript();
    const css = buildPermalinkStylesheet();
    expect(css).toContain('#050811');
    expect(css).toContain('.permalink-shell');

    const runRedirect = (currentUrl: string, anchorHref: string): string | null => {
      const loc = new URL(currentUrl);
      let redirected: string | null = null;
      class Anchor {
        href = new URL(anchorHref, loc).href;
      }
      const anchor = new Anchor();
      runInNewContext(script, {
        URL,
        URLSearchParams,
        HTMLAnchorElement: Anchor,
        document: {
          getElementById: (id: string) => (id === 'permalink-target' ? anchor : null),
        },
        window: {
          location: {
            href: loc.href,
            origin: loc.origin,
            pathname: loc.pathname,
            search: loc.search,
            hash: loc.hash,
            replace: (nextHref: string) => {
              redirected = nextHref;
            },
          },
        },
      });
      return redirected;
    };

    expect(
      runRedirect(
        'https://azveg.github.io/russia-history-git-timeline/e/1861-reform-emancipation/',
        '../../?card=1861-reform-emancipation',
      ),
    ).toBe('https://azveg.github.io/russia-history-git-timeline/?card=1861-reform-emancipation');

    expect(
      runRedirect(
        'https://atlas.example/era/ERA_5/?view=bands&embed=1#top',
        '../../?era=ERA_5',
      ),
    ).toBe('https://atlas.example/?era=ERA_5&view=bands&embed=1#top');

    // Static inspection opt-out
    expect(
      runRedirect(
        'https://atlas.example/c/ww1/?no_redirect=1',
        '../../?campaign=ww1',
      ),
    ).toBeNull();

    // Cross-origin redirect must be blocked
    expect(
      runRedirect(
        'https://atlas.example/e/1861-reform-emancipation/',
        'https://evil.example/?card=1861-reform-emancipation',
      ),
    ).toBeNull();
  });

  it('writes complete static permalink tree and optional PNG previews quickly into dist without polluting Service Worker precache', () => {
    const snapshot = collectRepositorySnapshot(ROOT_DIR);
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-permalinks-'));
    try {
      const started = Date.now();
      const summary = writeStaticPermalinksToDist({
        distDir: tmpDir,
        snapshot,
        siteUrl: 'https://example.org/atlas',
        rasterizeSvgToPng: (_svg, desc) =>
          desc.id === 'ERA_1' ? new Uint8Array([0x89, 0x50, 0x4e, 0x47]) : null,
      });
      const elapsedMs = Date.now() - started;

      expect(summary.totalPages).toBeGreaterThanOrEqual(790);
      expect(summary.eraPages).toBe(snapshot.macroEras.length);
      expect(summary.campaignPages).toBe(snapshot.campaigns.length);
      expect(summary.svgCards).toBe(summary.totalPages);
      expect(summary.pngCards).toBe(1);
      expect(elapsedMs).toBeLessThan(4000);

      expect(fs.existsSync(path.join(tmpDir, 'permalink.css'))).toBe(true);
      expect(fs.existsSync(path.join(tmpDir, 'permalink-redirect.js'))).toBe(true);
      expect(fs.existsSync(path.join(tmpDir, 'era', 'ERA_1', 'index.html'))).toBe(true);
      expect(fs.existsSync(path.join(tmpDir, 'og', 'era', 'ERA_1.svg'))).toBe(true);
      expect(fs.existsSync(path.join(tmpDir, 'og', 'era', 'ERA_1.png'))).toBe(true);
      expect(fs.existsSync(path.join(tmpDir, 'c', 'ww1', 'index.html'))).toBe(true);

      // When per-entity PNG exists, HTML og:image upgrades to it automatically
      const era1Html = fs.readFileSync(path.join(tmpDir, 'era', 'ERA_1', 'index.html'), 'utf8');
      expect(era1Html).toContain('https://example.org/atlas/og/era/ERA_1.png');

      // Sitemap lists clean static permalink routes for eras, campaigns, and all core events
      const sitemap = buildSitemapXml(snapshot, 'https://example.org/atlas', '2026-12-02');
      expect(sitemap).toContain('<loc>https://example.org/atlas/era/ERA_1/</loc>');
      expect(sitemap).toContain('<loc>https://example.org/atlas/c/ww1/</loc>');
      expect(sitemap).toContain('<loc>https://example.org/atlas/e/1861-reform-emancipation/</loc>');
      const urlCount = (sitemap.match(/<url>/g) ?? []).length;
      expect(urlCount).toBeGreaterThanOrEqual(800);
    } finally {
      fs.rmSync(tmpDir, { force: true, recursive: true });
    }

    // Service Worker precache must ignore static permalinks & OG files and never overwrite cached index.html
    const precache = filterPrecacheAssetPaths([
      'assets/index-abc.js',
      'permalink.css',
      'permalink-redirect.js',
      'e/1861-reform-emancipation/index.html',
      'era/ERA_1/index.html',
      'c/ww1/index.html',
      'og/e/1861-reform-emancipation.svg',
    ]);
    expect(precache).toContain('./assets/index-abc.js');
    expect(precache.some((p) => p.includes('permalink') || p.includes('/e/') || p.includes('og/'))).toBe(false);

    const swScript = buildServiceWorkerScript({
      buildDataHash: 'test-hash',
      bundleAssetPaths: ['assets/index-abc.js'],
    });
    expect(swScript).toContain('isStaticPermalinkNav');
  });

  it('builds share permalinks for core events, eras, and campaigns while preserving query fallback for campaign cards and rulers', () => {
    expect(
      buildSharePermalink('card', '1861-reform-emancipation', {
        siteUrl: 'https://azveg.github.io/russia-history-git-timeline',
      }),
    ).toBe('https://azveg.github.io/russia-history-git-timeline/e/1861-reform-emancipation/');

    expect(
      buildSharePermalink('era', 'ERA_5', {
        siteUrl: 'https://azveg.github.io/russia-history-git-timeline',
      }),
    ).toBe('https://azveg.github.io/russia-history-git-timeline/era/ERA_5/');

    expect(
      buildSharePermalink('campaign', 'ww1', {
        siteUrl: 'https://azveg.github.io/russia-history-git-timeline',
      }),
    ).toBe('https://azveg.github.io/russia-history-git-timeline/c/ww1/');

    const campaignCard = buildSharePermalink('card', 'ww1-fr-marne', {
      campaignPackId: 'ww1',
    });
    expect(campaignCard).toContain('?campaign=ww1&card=ww1-fr-marne');

    const rulerLink = buildSharePermalink('ruler', 'peter-1');
    expect(rulerLink).toContain('?ruler=peter-1');

    // Verify Vite config wires both writeBundle and dev server middleware
    const viteConfigSrc = fs.readFileSync(path.join(ROOT_DIR, 'vite.config.ts'), 'utf8');
    expect(viteConfigSrc).toContain('writeStaticPermalinksToDist');
    expect(viteConfigSrc).toContain('writeBundle(');
    expect(viteConfigSrc).toContain('/permalink-redirect.js');
  });
});
