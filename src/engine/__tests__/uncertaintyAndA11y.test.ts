import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parsePreciseDate } from '../calendar/jdnCalendar';
import {
  buildNodeTopologyDescription,
  computePinchZoomFactor,
  getBandPatternOverlayClass,
  getBranchRailPatternDash,
} from '../../utils/a11yTopology';
import type { EnrichedEvent } from '../../types/timeline';

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..');

function makeEventStub(overrides?: Partial<EnrichedEvent>): EnrichedEvent {
  return {
    id: 'ev-a11y-1',
    title: 'Тильзитский мир',
    subtitle: 'Мирный договор России и Франции',
    details: 'Договор, заключённый Александром I и Наполеоном.',
    period: '1807',
    startYear: 1807,
    endYear: 1807,
    activeFrom: 1807,
    activeTo: 1807,
    startPrecision: parsePreciseDate('1807-07-07', 1807, false, { calendarStyle: 'both' }),
    activeStartPrecision: parsePreciseDate('1807-07-07', 1807, false, { calendarStyle: 'both' }),
    endPrecision: parsePreciseDate('1807-07-07', 1807, true, { calendarStyle: 'both' }),
    isAtomic: true,
    duration: 0,
    task: 'DIPLOMACY_TREATIES',
    region: 'Тильзит',
    type: 'Договор',
    seq: 0,
    sourceFile: 'data/diplomacy.json',
    detailScope: 'core',
    eraId: 'ERA_6',
    eraRoman: 'VI',
    eraTitle: 'Российская империя XIX в.',
    overlappingRulers: [],
    ruler: '',
    reignPeriod: '',
    prerequisitesList: [],
    concurrentEvents: [],
    concurrentCount: 12,
    explicitLinks: [],
    retrospectiveLinks: [],
    ...overrides,
  } as EnrichedEvent;
}

describe('v2.6.0 Part 2 · EDTF Uncertainty UI, Pinch-to-Zoom, WCAG Patterns & A11y Topology', () => {
  it('generates concise Russian screen-reader topology descriptions for aria-describedby', () => {
    const base = makeEventStub();
    const ev = makeEventStub({
      period: 'ок. 945',
      startYear: 945,
      endYear: 945,
      dateCertainty: 'circa',
      explicitLinks: [
        {
          id: 'l1',
          from: 'ev-prev',
          to: 'ev-a11y-1',
          otherId: 'ev-prev',
          direction: 'incoming',
          type: 'triggers',
          label: 'Причина',
          targetEvent: base,
        },
        {
          id: 'l2',
          from: 'ev-a11y-1',
          to: 'ev-next',
          otherId: 'ev-next',
          direction: 'outgoing',
          type: 'enables',
          label: 'Следствие',
          targetEvent: base,
        },
      ],
    });

    const desc = buildNodeTopologyDescription({
      event: ev,
      branchLabel: 'Дипломатия и договоры',
      durationLabel: '1 год',
    });

    expect(desc).toContain('Ветка «Дипломатия и договоры»');
    expect(desc).toContain('период ок. 945 (ок.)');
    expect(desc).toContain('1 год');
    expect(desc).toContain('связей: 2 (входящих: 1, исходящих: 1)');
    expect(desc).toContain('параллельных процессов эпохи: 12');
  });

  it('provides distinct WCAG rail dash patterns and band texture overlays', () => {
    const railPatterns = [0, 1, 2, 3, 4, 5, 6].map((idx) => getBranchRailPatternDash(idx));
    expect(railPatterns[0]).toBeUndefined();
    expect(new Set(railPatterns.slice(1)).size).toBe(6);

    const bandClasses = [0, 1, 2, 3, 4, 5].map((idx) => getBandPatternOverlayClass(idx));
    expect(bandClasses[0]).toBe('');
    expect(new Set(bandClasses.slice(1)).size).toBe(5);
  });

  it('computes safe pinch-to-zoom scale factors and filters jitter', () => {
    expect(computePinchZoomFactor(100, 102)).toBeNull();
    expect(computePinchZoomFactor(0, 100)).toBeNull();

    const zoomIn = computePinchZoomFactor(100, 140);
    expect(zoomIn).not.toBeNull();
    expect(zoomIn!).toBeLessThan(1);

    const zoomOut = computePinchZoomFactor(140, 100);
    expect(zoomOut).not.toBeNull();
    expect(zoomOut!).toBeGreaterThan(1);

    expect(computePinchZoomFactor(100, 500)).toBe(0.55);
    expect(computePinchZoomFactor(500, 100)).toBe(1.85);
  });

  it('wires EDTF fades, pinch-to-zoom, WCAG patterns and aria-describedby across UI components', () => {
    const overlapCode = fs.readFileSync(
      path.join(ROOT_DIR, 'src/components/OverlapMapSection.tsx'),
      'utf8',
    );
    expect(overlapCode).toContain('data-date-certainty');
    expect(overlapCode).toContain('getEventUncertaintyJdnWindow');
    expect(overlapCode).toContain('computePinchZoomFactor');
    expect(overlapCode).toContain('getBandPatternOverlayClass');
    expect(overlapCode).toContain('touchmove');

    const topBarCode = fs.readFileSync(
      path.join(ROOT_DIR, 'src/components/TopControlBar.tsx'),
      'utf8',
    );
    expect(topBarCode).toContain('Паттерны линий (WCAG)');
    expect(topBarCode).toContain('onToggleLinePatterns');

    const streamRowCode = fs.readFileSync(
      path.join(ROOT_DIR, 'src/components/timeline/TimelineStreamRow.tsx'),
      'utf8',
    );
    expect(streamRowCode).toContain('aria-describedby={`node-topology-${ev.id}`}');
    expect(streamRowCode).toContain('buildNodeTopologyDescription');
    expect(streamRowCode).toContain('getBranchRailPatternDash');
  });

  it('reaches >= 55% exact YYYY-MM-DD coverage across core JSON branch modules', () => {
    const dataDir = path.join(ROOT_DIR, 'public/data');
    const files = fs
      .readdirSync(dataDir)
      .filter(
        (fn) =>
          fn.endsWith('.json') &&
          fn !== 'sync.manifest.json' &&
          fn !== 'rulers.json' &&
          fn !== 'modules.index.json' &&
          fn !== 'timeline.prebuilt.json',
      );

    let totalNodes = 0;
    let dayExactNodes = 0;
    let circaNodes = 0;

    for (const fn of files) {
      const parsed = JSON.parse(fs.readFileSync(path.join(dataDir, fn), 'utf8')) as {
        nodes?: Array<{ startDate?: string; dateCertainty?: string }>;
      };
      for (const node of parsed.nodes ?? []) {
        totalNodes += 1;
        if (typeof node.startDate === 'string' && /^\d{3,4}-\d{2}-\d{2}$/.test(node.startDate.trim())) {
          dayExactNodes += 1;
        }
        if (node.dateCertainty === 'circa') {
          circaNodes += 1;
        }
      }
    }

    expect(totalNodes).toBeGreaterThan(700);
    expect(dayExactNodes / totalNodes).toBeGreaterThanOrEqual(0.55);
    expect(circaNodes).toBeGreaterThanOrEqual(5);
  });
});
