import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  formatCompactEraOptionLabel,
  formatCompactRulerOptionLabel,
} from '../../components/ComparePeriodsModal';
import { resolveMacroEras } from '../../engine/timelineEngine';
import type { MacroEra, RulerPeriod } from '../../types/timeline';

describe('ComparePeriodsModal compact dropdown option labels', () => {
  it('formats standard and chronicle-annotated rulers as Name (years) without reignTitle', () => {
    expect(
      formatCompactRulerOptionLabel({
        shortRuler: 'Рюрик',
        ruler: 'Рюрик',
        reignPeriod: '862–879 (по ПВЛ)',
        startYear: 862,
        endYear: 879,
      }),
    ).toBe('Рюрик (862–879)');

    expect(
      formatCompactRulerOptionLabel({
        shortRuler: 'Петр I',
        ruler: 'Пётр I Алексеевич',
        reignPeriod: '1682–1725',
        startYear: 1682,
        endYear: 1725,
      }),
    ).toBe('Петр I (1682–1725)');
  });

  it('formats single-year reigns cleanly and strips redundant trailing years from shortRuler', () => {
    expect(
      formatCompactRulerOptionLabel({
        shortRuler: 'Временное правительство',
        ruler: 'Временное правительство',
        reignPeriod: '1917 (март — окт. ст. ст. / нояб. н. ст.)',
        startYear: 1917,
        endYear: 1917,
      }),
    ).toBe('Временное правительство (1917)');

    expect(
      formatCompactRulerOptionLabel({
        shortRuler: 'Земское правительство (1612–1613)',
        ruler: 'Земское правительство',
        reignPeriod: '1612–1613 (нояб. 1612 — февр./март 1613)',
        startYear: 1612,
        endYear: 1613,
      }),
    ).toBe('Земское правительство (1612–1613)');

    expect(
      formatCompactRulerOptionLabel({
        shortRuler: 'Г. Маленков (1953)',
        ruler: 'Г. М. Маленков',
        reignPeriod: '1953 (март–сентябрь)',
        startYear: 1953,
        endYear: 1953,
      }),
    ).toBe('Г. Маленков (1953)');

    expect(
      formatCompactRulerOptionLabel({
        shortRuler: 'Поздний Киев (до 1240)',
        ruler: 'Поздний Киев',
        reignPeriod: '1212–1240',
        startYear: 1212,
        endYear: 1240,
      }),
    ).toBe('Поздний Киев (1212–1240)');
  });

  it('formats macro-eras as ShortTitle (period) without repeating full era.title', () => {
    const resolved = resolveMacroEras([
      {
        id: 'ERA_5',
        roman: 'V',
        period: '1682–1725',
        startYear: 1682,
        endYear: 1725,
        shortTitle: 'Петровские преобразования',
        title: 'Период V: Эпоха петровских преобразований',
        thesis: 'Тезис',
      },
    ]);

    expect(formatCompactEraOptionLabel(resolved[0])).toBe('Петровские преобразования (1682–1725)');
  });

  it('produces compact, duplicate-free labels across all rulers and macro-eras in dataset', () => {
    const rulersData = JSON.parse(
      readFileSync(resolve(process.cwd(), 'public/data/rulers.json'), 'utf8'),
    ) as { rulers: RulerPeriod[] };
    const manifestData = JSON.parse(
      readFileSync(resolve(process.cwd(), 'public/data/sync.manifest.json'), 'utf8'),
    ) as { macroEras: MacroEra[] };

    for (const ruler of rulersData.rulers) {
      const label = formatCompactRulerOptionLabel(ruler);
      expect(label).not.toContain('—');
      expect(label).not.toContain('((');
      expect(label).not.toContain('))');
      expect(label).not.toContain('по ПВЛ');
      expect(label.length).toBeLessThanOrEqual(48);
    }

    const resolvedEras = resolveMacroEras(manifestData.macroEras);
    for (const era of resolvedEras) {
      const label = formatCompactEraOptionLabel(era);
      expect(label).not.toContain(' · ');
      expect(label).not.toContain('Период ');
      expect(label).toContain(`(${era.period})`);
    }
  });
});
