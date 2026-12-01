import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildTimelineModuleIndex } from '../../../scripts/buildTimelineModuleIndex';
import { buildSitemapXml, collectRepositorySnapshot } from '../../../scripts/seoSnapshot';
import { buildCanonicalDeepLink, formatGostCitation } from '../../utils/citation';
import { buildCanonicalPageUrl } from '../../utils/seoMeta';
import {
  clearTimelineRepositoryCache,
  fetchTimelineRepository,
  hydrateRemainingTimelineModules,
  loadCampaignPackModules,
} from '../repository/timelineRepository';
import { extractRulersFromStore, getEnrichedEvents } from '../timelineEngine';

const ROOT_DIR = process.cwd();
const PUBLIC_DIR = path.resolve(ROOT_DIR, 'public');

afterEach(() => {
  clearTimelineRepositoryCache();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('Enterprise UAT / GitHub Pages acceptance fixes (ADR-018)', () => {
  it('P0-01: pins SHA-512 integrity on 100% of lockfile packages and keeps CI install read-only', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8')) as {
      version: string;
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    const lock = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package-lock.json'), 'utf8')) as {
      version: string;
      packages: Record<
        string,
        {
          version?: string;
          resolved?: string;
          integrity?: string;
          inBundle?: boolean;
          link?: boolean;
          dependencies?: Record<string, string>;
          devDependencies?: Record<string, string>;
        }
      >;
    };

    expect(pkg.version).toBe('2.3.0');
    expect(lock.version).toBe('2.3.0');
    expect(lock.packages[''].dependencies).toEqual(pkg.dependencies);
    expect(lock.packages[''].devDependencies).toEqual(pkg.devDependencies);

    const sha512Re = /^sha512-[A-Za-z0-9+/]{86}==$/;
    const unpinned = Object.entries(lock.packages).filter(
      ([loc, entry]) =>
        loc &&
        !entry.inBundle &&
        !entry.link &&
        (!entry.resolved?.startsWith('https://registry.npmjs.org/') ||
          !sha512Re.test(entry.integrity ?? '')),
    );
    expect(unpinned).toEqual([]);

    const ciScript = fs.readFileSync(path.join(ROOT_DIR, 'scripts/install-ci-dependencies.sh'), 'utf8');
    expect(ciScript).toContain('npm run sync:lock-integrity -- --check');
    expect(ciScript).not.toContain('mktemp');
    expect(ciScript).not.toMatch(/npm run sync:lock-integrity\s*$/m);
  });

  it('P0-02: preserves failed on_demand campaign module paths and reloads with cache: "reload" on retry', async () => {
    const index = buildTimelineModuleIndex(PUBLIC_DIR);
    const failTarget = 'data/campaigns/ww1/germany.json';
    let failGermany = true;
    const seenCacheModes: Array<{ path: string; cache?: RequestCache }> = [];

    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const cleaned = String(input).split('?')[0].replace(/^\.\//, '').replace(/^\/+/, '');
      seenCacheModes.push({ path: cleaned, cache: init?.cache });

      if (cleaned === 'data/modules.index.json') {
        return Response.json(index);
      }
      if (cleaned === failTarget && failGermany) {
        return new Response('Service Unavailable', { status: 503 });
      }
      const fullPath = path.join(PUBLIC_DIR, cleaned);
      if (!fs.existsSync(fullPath)) {
        return new Response('Not found', { status: 404 });
      }
      return new Response(fs.readFileSync(fullPath, 'utf8'), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    vi.stubGlobal('fetch', mockFetch);

    await fetchTimelineRepository({ progressive: true });
    const partialCampaign = await loadCampaignPackModules('ww1');
    expect(partialCampaign).not.toBeNull();
    expect(partialCampaign!.loadedCampaignIds).not.toContain('ww1');
    expect(partialCampaign!.failedCampaignIds).toContain('ww1');
    expect(partialCampaign!.failedModulePaths).toContain(failTarget);

    failGermany = false;
    seenCacheModes.length = 0;
    const recoveredCampaign = await loadCampaignPackModules('ww1');
    expect(recoveredCampaign).not.toBeNull();
    expect(recoveredCampaign!.loadedCampaignIds).toContain('ww1');
    expect(recoveredCampaign!.failedCampaignIds).toEqual([]);
    expect(recoveredCampaign!.failedModulePaths).not.toContain(failTarget);
    expect(seenCacheModes).toEqual([{ path: failTarget, cache: 'reload' }]);
  });

  it('P0-02 & P1-05: preserves campaign context in canonical deep links and page canonical URLs', () => {
    const campaignCardUrl = buildCanonicalDeepLink('card', 'ww1-fr-marne', {
      campaignPackId: 'ww1',
    });
    expect(campaignCardUrl).toContain('campaign=ww1');
    expect(campaignCardUrl).toContain('card=ww1-fr-marne');

    const gost = formatGostCitation(
      {
        kind: 'card',
        id: 'ww1-fr-marne',
        title: 'Битва на Марне',
        period: '5–12 сентября 1914',
        sectionLabel: 'раздел «Франция (Западный фронт)»',
        campaignPackId: 'ww1',
      },
      new Date('2026-11-30T12:00:00Z'),
    );
    expect(gost).toContain('campaign=ww1&card=ww1-fr-marne');

    expect(
      buildCanonicalPageUrl('?era=ERA_5&from=1682&to=1725&branches=all', 'https://example.org/atlas/'),
    ).toBe('https://example.org/atlas/?era=ERA_5');
    expect(
      buildCanonicalPageUrl('?campaign=ww1&card=ww1-fr-marne&search=марна', 'https://example.org/atlas/'),
    ).toBe('https://example.org/atlas/?campaign=ww1&card=ww1-fr-marne');
    expect(
      buildCanonicalPageUrl('?window=1700-1721&region=europe', 'https://example.org/atlas/'),
    ).toBe('https://example.org/atlas/?window=1700-1721');
  });

  it('P0-03: enforces read-only branch catalog CI and hardened Pages deploy workflow', () => {
    const syncWorkflow = fs.readFileSync(
      path.join(ROOT_DIR, '.github/workflows/sync-branch-catalog.yml'),
      'utf8',
    );
    expect(syncWorkflow).not.toContain('contents: write');
    expect(syncWorkflow).not.toContain('git push');
    expect(syncWorkflow).not.toContain('[skip ci]');
    expect(syncWorkflow).toContain('npm run sync:catalog:check');

    const deployWorkflow = fs.readFileSync(
      path.join(ROOT_DIR, '.github/workflows/deploy.yml'),
      'utf8',
    );
    expect(deployWorkflow).toContain("endsWith(github.event.repository.name, '.github.io')");
    expect(deployWorkflow).toContain("*.map");
  });

  it('P1-01: keeps concurrentCount and concurrentEvents of core 1914–1918 events invariant when WWI campaign loads', async () => {
    const index = buildTimelineModuleIndex(PUBLIC_DIR);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const cleaned = String(input).split('?')[0].replace(/^\.\//, '').replace(/^\/+/, '');
        if (cleaned === 'data/modules.index.json') return Response.json(index);
        return new Response(fs.readFileSync(path.join(PUBLIC_DIR, cleaned), 'utf8'), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );

    await fetchTimelineRepository({ progressive: false });
    const beforeSnap = await hydrateRemainingTimelineModules({ priority: true });
    const rulers = extractRulersFromStore(beforeSnap!.manifest, beforeSnap!.files);
    const enrichedBefore = getEnrichedEvents(beforeSnap!.manifest, beforeSnap!.files, rulers);
    const ww1CoreBefore = enrichedBefore.find((e) => e.id === '1914-ww1')!;

    const afterSnap = await loadCampaignPackModules('ww1');
    const enrichedAfter = getEnrichedEvents(afterSnap!.manifest, afterSnap!.files, rulers);
    const ww1CoreAfter = enrichedAfter.find((e) => e.id === '1914-ww1')!;

    expect(ww1CoreAfter.concurrentCount).toBe(ww1CoreBefore.concurrentCount);
    expect(ww1CoreAfter.concurrentEvents.map((e) => e.id)).toEqual(
      ww1CoreBefore.concurrentEvents.map((e) => e.id),
    );
    expect(ww1CoreAfter.concurrentEvents.some((e) => e.detailScope === 'campaign')).toBe(false);
  });

  it('P1-05: aligns manifest and SEO metadata to 862–2000 (v2.3.0, ADR-019) and generates rich XML sitemap', () => {
    const snapshot = collectRepositorySnapshot(ROOT_DIR);
    expect(snapshot.minYear).toBe(862);
    expect(snapshot.maxYear).toBe(2000);
    expect(snapshot.schemaVersion).toBe('2.3.0');
    expect(snapshot.campaignIds).toContain('ww1');

    const xml = buildSitemapXml(snapshot, 'https://example.org/atlas', '2026-11-30');
    expect(xml).toContain('<loc>https://example.org/atlas/</loc>');
    expect(xml).toContain('<loc>https://example.org/atlas/?era=ERA_1</loc>');
    expect(xml).toContain('<loc>https://example.org/atlas/?campaign=ww1</loc>');
    expect(xml).toContain('?ruler=');
    expect(xml).toContain('?card=');
  });
});
