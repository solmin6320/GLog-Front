import { describe, expect, it } from 'vitest';
import { addDays } from '@/shared/lib/kst';
import { type ActivityLogInput, daysInMonth, monthTicksStaggered, tickLabels, toActivityView } from './activityLog';

/** from ~ to, 오늘까지는 날마다 다른 값. 오늘 뒤에는 서버가 주지 않는 값(100)을 넣어 합계에 섞이지 않는지 본다 */
function log(from: string, to: string, today: string, o: Partial<ActivityLogInput> = {}): ActivityLogInput {
  const days = [];
  for (let d = from, i = 1; d <= to; d = addDays(d, 1), i += 1) {
    const future = d > today;
    days.push({ date: d, contributionCount: future ? 100 : i, recordCount: future ? 100 : i % 3, commentCount: future ? 100 : i % 5 });
  }
  return { period: 'THIS_MONTH', from, to, today, days, grassStatus: 'OK', ...o };
}

const MONTHS = [
  ['2027-02', 28],
  ['2028-02', 29],
  ['2026-11', 30],
  ['2026-12', 31],
] as const;

describe('한 달 눈금 (사용자 지시 2026-12-22)', () => {
  it.each(MONTHS)('%s: 1일부터 말일(%i일)까지 빠짐없이 — 오늘 옆 눈금도 숨기지 않는다', (month, n) => {
    const view = toActivityView(log(`${month}-01`, `${month}-${n}`, `${month}-14`));
    expect(tickLabels(view)).toEqual(Array.from({ length: n }, (_, i) => String(i + 1)));
    expect(daysInMonth(`${month}-14`)).toBe(n);
  });

  it('일주일은 요일 7개 그대로', () => {
    const view = toActivityView(log('2026-09-28', '2026-10-04', '2026-10-01', { period: 'THIS_WEEK' }));
    expect(tickLabels(view)).toEqual(['월', '화', '수', '목', '금', '토', '일']);
  });

  it('두 줄 여부는 실제 열 폭으로 — 오늘 테두리(좌우 4)와 옆 숫자 사이에 2가 남으면 한 줄, 재기 전(0)에는 한 줄', () => {
    const label = 15;
    // 열 한 벌 21 = 15 + 4 + 2
    expect(monthTicksStaggered(21 * 31 - 2, label, 31)).toBe(false);
    expect(monthTicksStaggered(21 * 31 - 3, label, 31)).toBe(true);
    // 같은 폭이라도 날이 적은 달은 열이 넓다
    expect(monthTicksStaggered(21 * 31 - 3, label, 28)).toBe(false);
    expect(monthTicksStaggered(0, label, 31)).toBe(false);
    expect(monthTicksStaggered(254, 0, 31)).toBe(false);
  });
});

describe('한 달 합계 = 1일부터 오늘까지 날마다의 값을 모두 더한 값', () => {
  const sumTo = (today: number, f: (i: number) => number) => Array.from({ length: today }, (_, i) => f(i + 1)).reduce((a, b) => a + b, 0);

  it.each(MONTHS)('%s (%i일): 첫날 · 가운데 · 말일이 오늘일 때', (month, n) => {
    for (const today of [1, 14, n]) {
      const view = toActivityView(log(`${month}-01`, `${month}-${n}`, `${month}-${String(today).padStart(2, '0')}`));
      expect(view.days).toHaveLength(n);
      expect(view.totals).toEqual({ contribution: sumTo(today, (i) => i), record: sumTo(today, (i) => i % 3), comment: sumTo(today, (i) => i % 5) });
    }
  });

  it('기여를 모르는 날은 빼고 더하고 날 수를 알린다. 잔디를 못 불러오면 기여만 모름(null)', () => {
    const base = log('2026-12-01', '2026-12-31', '2026-12-14');
    const partial = toActivityView({ ...base, days: base.days.map((d, i) => (i < 3 ? { ...d, contributionCount: null } : d)) });
    expect(partial.totals.contribution).toBe(sumTo(14, (i) => i) - 6);
    expect(partial.unknownDays).toBe(3);
    const failed = toActivityView({ ...base, grassStatus: 'FAILED' });
    expect(failed.totals).toEqual({ contribution: null, record: sumTo(14, (i) => i % 3), comment: sumTo(14, (i) => i % 5) });
  });
});
