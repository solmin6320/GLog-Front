import { describe, expect, it } from 'vitest';
import { addDays } from '@/shared/lib/kst';
import { type ActivityLogInput, dayCountsText, dayIndexAt, daysInMonth, monthTicksStaggered, tickLabels, toActivityView } from './activityLog';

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

describe('고른 날 (사용자 결정 2026-12-22)', () => {
  // 폭 254 · 간격 2 · 31열(320 화면) — 하루 256 / 31 = 8.26px
  const at = (x: number, last = 16) => dayIndexAt(x, 254, 2, 31, last);
  const center = (i: number) => ((i + 0.5) * 256) / 31 - 1;

  it('열 가운데와 그 둘레는 그 날, 두 열의 한가운데를 넘으면 다음 날', () => {
    for (let i = 0; i <= 16; i += 1) expect(at(center(i))).toBe(i);
    expect(at(center(4) + 4.0)).toBe(4);
    expect(at(center(4) + 4.3)).toBe(5);
  });

  it('왼쪽 밖은 첫날, 오른쪽 밖 · 오지 않은 날은 오늘. 폭을 모르면 오늘', () => {
    expect(at(-50)).toBe(0);
    expect(at(center(25))).toBe(16);
    expect(at(999)).toBe(16);
    expect(at(999, 30)).toBe(30);
    expect(dayIndexAt(10, 0, 2, 31, 16)).toBe(16);
  });

  it('둘째 줄 글자: 0은 없음, 모르는 기여는 잔디 못 불러옴, 오늘 뒤는 아직 오지 않은 날', () => {
    const base = log('2026-12-01', '2026-12-31', '2026-12-03');
    const view = toActivityView({ ...base, days: base.days.map((d, i) => (i === 1 ? { ...d, contributionCount: null, commentCount: 0 } : d)) });
    expect(view.days.slice(0, 4).map(dayCountsText)).toEqual([
      '기여 1회 · 기록글 1개 · 댓글 1개',
      '잔디 못 불러옴 · 기록글 2개 · 댓글 없음',
      '기여 3회 · 기록글 없음 · 댓글 3개',
      '아직 오지 않은 날',
    ]);
  });
});
