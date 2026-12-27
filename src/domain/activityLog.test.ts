import { describe, expect, it } from 'vitest';
import { addDays } from '@/shared/lib/kst';
import {
  type ActivityLogInput,
  type ActivityMonthInput,
  columnCount,
  countText,
  monthTicksShort,
  periodRangeText,
  slotCounts,
  slotIndexAt,
  slotKindText,
  slotSentence,
  slotTitle,
  summarySentence,
  tickLabels,
  toActivityView,
  totalParts,
} from './activityLog';

/** 이번 주 — 오늘까지는 날마다 다른 값. 오늘 뒤에는 서버가 주지 않는 값(100)을 넣어 합계에 섞이지 않는지 본다 */
function week(from: string, today: string, o: Partial<ActivityLogInput> = {}): ActivityLogInput {
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(from, i);
    const future = date > today;
    return { date, contributionCount: future ? 100 : i + 1, recordCount: future ? 100 : i % 3, commentCount: future ? 100 : i % 5 };
  });
  return { period: 'THIS_WEEK', from, to: addDays(from, 6), today, days, months: [], grassStatus: 'OK', joinedOn: null, grassUpdatedAt: `${today}T06:00:00`, ...o };
}

/** 올해 1월 ~ today의 달. 달마다 기여 100 + 월, 기록글 · 댓글 1 */
function year(today: string, patch: Record<number, Partial<ActivityMonthInput>> = {}, o: Partial<ActivityLogInput> = {}): ActivityLogInput {
  const y = today.slice(0, 4);
  const months = Array.from({ length: Number(today.slice(5, 7)) }, (_, i) => ({
    month: `${y}-${String(i + 1).padStart(2, '0')}`,
    contributionCount: 101 + i,
    unknownDays: 0,
    recordCount: 1,
    commentCount: 1,
    ...patch[i + 1],
  }));
  return { period: 'THIS_YEAR', from: `${y}-01-01`, to: today, today, days: [], months, grassStatus: 'OK', joinedOn: null, grassUpdatedAt: `${today}T06:00:00`, ...o };
}

describe('올해 (흐름문구 28-15)', () => {
  it('Y1: 1월 ~ 이번 달만 칸이 있고 기간은 서버 from · today. 자리는 늘 열둘이다(16-12 ②)', () => {
    const dec = year('2026-12-22');
    expect(toActivityView(dec).slots).toHaveLength(12);
    expect(periodRangeText(dec)).toBe('1/1 ~ 오늘(12/22)');
    const mar = toActivityView(year('2026-03-09'));
    expect(mar.slots.map((d) => d.key)).toEqual(['2026-01', '2026-02', '2026-03']);
    expect(mar.nowIndex).toBe(2);
    expect(columnCount(mar)).toBe(12);
  });

  it('Y2: 이번 달만 오늘까지 — 열 이름 · 고른 줄 첫 줄', () => {
    const view = toActivityView(year('2026-12-22', { 10: { contributionCount: 208, recordCount: 6, commentCount: 14 }, 12: { contributionCount: 102, recordCount: 3, commentCount: 8 } }));
    expect(slotSentence(view.slots[11]!)).toBe('12월, 오늘까지, 기여 102회, 기록글 3개, 댓글 8개');
    expect(slotTitle(view.slots[11]!)).toBe('12월 · 오늘까지');
    expect(slotSentence(view.slots[9]!)).toBe('10월, 기여 208회, 기록글 6개, 댓글 14개');
    expect(slotTitle(view.slots[9]!)).toBe('10월');
  });

  it('Y3: 1,000부터 쉼표 — 합계 · 칸 · 요약, 999는 그대로. 주도 같다', () => {
    expect([999, 1000, 13920].map(countText)).toEqual(['999', '1,000', '13,920']);
    const log = year('2026-02-10', { 1: { contributionCount: 1200 }, 2: { contributionCount: 184, commentCount: 2310 } });
    const view = toActivityView(log);
    expect(totalParts(view)).toEqual(['GitHub 기여 1,384회', '기록글 2개', '댓글 2,311개']);
    expect(slotCounts(view.slots[0]!)[0]).toBe('기여 1,200회');
    expect(summarySentence(log, view)).toBe('1월 1일부터 오늘까지 GitHub 기여 1,384회, 기록글 2개, 댓글 2,311개. 가장 많은 달은 2월이에요.');
    const base = week('2026-09-28', '2026-10-04');
    const w = { ...base, days: base.days.map((d) => ({ ...d, contributionCount: 1000 })) };
    expect(totalParts(toActivityView(w))[0]).toBe('GitHub 기여 7,000회');
    expect(slotSentence(toActivityView(w).slots[0]!)).toContain('기여 1,000회');
  });

  it('Y4: 모르는 달은 기여 없음이 아니다. 0에 모르는 날이 남으면 기여 0회 + 못 불러온 날 N일 뺌', () => {
    const view = toActivityView(
      year('2026-12-22', { 3: { contributionCount: null, unknownDays: 31 }, 4: { contributionCount: 0 }, 5: { contributionCount: 0, unknownDays: 3 }, 11: { contributionCount: 176, unknownDays: 3 } }),
    );
    expect(slotSentence(view.slots[2]!)).toBe('3월, 잔디 못 불러옴, 기록글 1개, 댓글 1개');
    expect(view.slots[2]!.values.contribution).toBeNull();
    expect(slotKindText('contribution', view.slots[3]!)).toBe('기여 없음');
    expect(slotSentence(view.slots[4]!)).toBe('5월, 기여 0회, 못 불러온 날 3일 뺌, 기록글 1개, 댓글 1개');
    expect(slotSentence(view.slots[10]!)).toBe('11월, 기여 176회, 못 불러온 날 3일 뺌, 기록글 1개, 댓글 1개');
    // '고른 달' 줄에는 넣지 않는다(320에서 꽉 찬다)
    expect(slotCounts(view.slots[10]!)).toEqual(['기여 176회', '기록글 1개', '댓글 1개']);
    expect(view.unknownDays).toBe(37);
  });

  it('GitHub 가입 전: 가입한 달보다 앞선 달이고 기여 0일 때만. 가입한 달부터는 기여 없음 (사용자 결정 2026-12-27)', () => {
    const zero = { contributionCount: 0 };
    const patch = { 1: zero, 2: { contributionCount: 4 }, 3: zero, 4: zero };
    const view = toActivityView(year('2026-04-09', patch, { joinedOn: '2026-03-12' }));
    expect(view.slots.map((d) => slotKindText('contribution', d))).toEqual(['GitHub 가입 전', '기여 4회', '기여 없음', '기여 없음']);
    expect(slotSentence(view.slots[0]!)).toBe('1월, GitHub 가입 전, 기록글 1개, 댓글 1개');
    expect(slotCounts(view.slots[0]!)).toEqual(['GitHub 가입 전', '기록글 1개', '댓글 1개']);
    // 합계 · 가장 큰 달은 가입일과 상관없다
    const unknownJoin = toActivityView(year('2026-04-09', patch));
    expect([view.totals, view.peaks, view.unknownDays]).toEqual([unknownJoin.totals, unknownJoin.peaks, unknownJoin.unknownDays]);
    // 가입일을 모르면 지금처럼 기여 없음
    expect(unknownJoin.slots.map((d) => slotKindText('contribution', d))).toEqual(['기여 없음', '기여 4회', '기여 없음', '기여 없음']);
  });

  it('GitHub 가입 전: 못 불러온 것이 먼저다 — 모르는 달, 모르는 날이 남은 달, 잔디가 OK가 아닐 때', () => {
    const view = toActivityView(
      year('2026-05-09', { 1: { contributionCount: null, unknownDays: 31 }, 2: { contributionCount: 0, unknownDays: 3 } }, { joinedOn: '2026-05-01' }),
    );
    expect(slotKindText('contribution', view.slots[0]!)).toBe('잔디 못 불러옴');
    expect(slotSentence(view.slots[1]!)).toBe('2월, 기여 0회, 못 불러온 날 3일 뺌, 기록글 1개, 댓글 1개');
    const failed = toActivityView(year('2026-05-09', { 1: { contributionCount: 0 } }, { joinedOn: '2026-05-01', grassStatus: 'FAILED' }));
    expect(slotKindText('contribution', failed.slots[0]!)).toBe('잔디 못 불러옴');
  });

  it('GitHub 가입 전: [일주일]은 날로 나눈다. 가입한 날부터 기여 없음, 오늘 뒤는 그대로', () => {
    const base = week('2026-09-28', '2026-10-01', { joinedOn: '2026-09-30' });
    const counts = [0, 2, 0, 0, 0, 0, 0];
    const view = toActivityView({ ...base, days: base.days.map((d, i) => ({ ...d, contributionCount: counts[i]! })) });
    expect(view.slots.slice(0, 4).map((d) => slotKindText('contribution', d))).toEqual(['GitHub 가입 전', '기여 2회', '기여 없음', '기여 없음']);
    expect(view.slots.slice(4).every((d) => d.isFuture && !d.beforeJoin)).toBe(true);
    // 이번 주보다 뒤에 가입했을 수는 없지만, 오지 않은 날은 가입 전이 아니다
    expect(slotSentence(toActivityView({ ...base, joinedOn: '2026-12-01' }).slots[5]!)).toContain('아직 오지 않은 날');
  });

  it('Y5: 오늘이 아직 캐시에 없으면(기준 시각이 어제) 오늘 하루는 모르는 날로 세지 않는다', () => {
    const yesterday = { grassUpdatedAt: '2026-12-21T23:50:00' };
    const onlyToday = toActivityView(year('2026-12-22', { 12: { unknownDays: 1 } }, yesterday));
    expect(onlyToday.unknownDays).toBe(0);
    expect(slotSentence(onlyToday.slots[11]!)).not.toContain('뺌');
    const more = toActivityView(year('2026-12-22', { 12: { unknownDays: 3 } }, yesterday));
    expect(more.unknownDays).toBe(2);
    expect(slotSentence(more.slots[11]!)).toContain('못 불러온 날 2일 뺌');
    // 오늘 받았으면 그대로 센다
    expect(toActivityView(year('2026-12-22', { 12: { unknownDays: 3 } })).unknownDays).toBe(3);
  });

  it('Y6 · Y12: 1월 1일이면 칸 하나 · 가장 많은 달을 말하지 않는다', () => {
    const log = year('2027-01-01');
    const view = toActivityView(log);
    expect(view.slots.map((d) => d.key)).toEqual(['2027-01']);
    expect(view.nowIndex).toBe(0);
    expect(periodRangeText(log)).toBe('1/1 ~ 오늘(1/1)');
    expect(summarySentence(log, view)).toBe('1월 1일부터 오늘까지 GitHub 기여 101회, 기록글 1개, 댓글 1개.');
  });

  it('Y10: 잔디가 OK가 아니면 숫자가 와도 기여는 모두 모름, 모르는 날 문장은 없다. 가장 많은 달은 기록글 · 댓글로', () => {
    for (const grassStatus of ['FAILED', 'IDENTITY_MISMATCH'] as const) {
      const log = year('2026-03-09', { 2: { recordCount: 5, unknownDays: 28 } }, { grassStatus });
      const view = toActivityView(log);
      expect(view.totals).toEqual({ contribution: null, record: 7, comment: 3 });
      expect(view.slots.every((d) => d.contributionUnknown && d.values.contribution === null)).toBe(true);
      expect(view.unknownDays).toBe(0);
      expect(summarySentence(log, view)).toBe('1월 1일부터 오늘까지 GitHub 기여는 불러오지 못했어요. 기록글 7개, 댓글 3개. 가장 많은 달은 2월이에요.');
    }
  });

  it('Y16: 매달 1일 새벽 — 이번 달만 모름, 앞 달은 그대로, 모르는 날 0', () => {
    const view = toActivityView(year('2026-12-01', { 12: { contributionCount: null, unknownDays: 1 } }, { grassUpdatedAt: '2026-11-30T23:50:00' }));
    expect(view.slots[11]!.contributionUnknown).toBe(true);
    expect(view.slots[10]!.values.contribution).toBe(111);
    expect(view.unknownDays).toBe(0);
  });

  it('0건: 모두 0일 때만. 아는 날이 하나도 없으면 0건이 아니고 합계도 0이 아니라 모름', () => {
    const zero = { contributionCount: 0, recordCount: 0, commentCount: 0 };
    const log = year('2026-02-02', { 1: zero, 2: zero });
    expect(toActivityView(log).empty).toBe(true);
    expect(summarySentence(log, toActivityView(log))).toBe('올해에는 아직 활동이 없어요.');
    const unknown = toActivityView(year('2027-01-01', { 1: { ...zero, contributionCount: null, unknownDays: 1 } }, { grassUpdatedAt: '2026-12-31T23:50:00' }));
    expect(unknown.empty).toBe(false);
    expect(unknown.totals.contribution).toBeNull();
  });

  it('눈금: 넓으면 모두 N월, 좁으면 첫 달만 1월. 한 자리가 12월 폭 + 10보다 좁을 때(16-12 ②), 재기 전(0)에는 모두 N월', () => {
    const view = toActivityView(year('2026-12-22'));
    expect(tickLabels(view)).toEqual(Array.from({ length: 12 }, (_, i) => `${i + 1}월`));
    expect(tickLabels(view, true)).toEqual(['1월', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']);
    const label = 26;
    expect(monthTicksShort(36 * 12 - 8, 8, label)).toBe(false);
    expect(monthTicksShort(36 * 12 - 9, 8, label)).toBe(true);
    expect(monthTicksShort(0, 8, label)).toBe(false);
    expect(monthTicksShort(254, 4, 0)).toBe(false);
  });
});

describe('이번 주', () => {
  it('눈금은 요일 7개, 합계는 오늘까지만', () => {
    const view = toActivityView(week('2026-09-28', '2026-10-01'));
    expect(tickLabels(view, true)).toEqual(['월', '화', '수', '목', '금', '토', '일']);
    expect(columnCount(view)).toBe(7);
    expect(view.totals).toEqual({ contribution: 10, record: 3, comment: 6 });
    expect(slotCounts(view.slots[4]!)).toEqual(['아직 오지 않은 날']);
  });

  it('Y5: 모르는 날 수에 오늘은 넣지 않는다', () => {
    const base = week('2026-09-28', '2026-10-01');
    const unknown = (...at: number[]) => toActivityView({ ...base, days: base.days.map((d, i) => (at.includes(i) ? { ...d, contributionCount: null } : d)) });
    expect(unknown(3).unknownDays).toBe(0);
    expect(slotCounts(unknown(3).slots[3]!)).toEqual(['잔디 못 불러옴', '기록글 없음', '댓글 3개']);
    expect(unknown(0, 1, 3).unknownDays).toBe(2);
    expect(unknown(0, 1, 3).totals.contribution).toBe(3);
  });

  it('잔디를 못 불러오면 기여만 모름(null)', () => {
    const failed = toActivityView(week('2026-09-28', '2026-10-01', { grassStatus: 'FAILED' }));
    expect(failed.totals).toEqual({ contribution: null, record: 3, comment: 6 });
  });
});

describe('고른 칸 (28-14 · 28-15 ②)', () => {
  // 폭 254 · 간격 4 · 열두 자리(320 화면) — 한 달 258 / 12 = 21.5px, 이번 달 = 9월
  const at = (x: number, last = 8) => slotIndexAt(x, 254, 4, 12, last);
  const center = (i: number) => (i + 0.5) * 21.5 - 2;

  it('열 가운데와 그 둘레는 그 칸, 두 열의 한가운데를 넘으면 다음 칸', () => {
    for (let i = 0; i <= 8; i += 1) expect(at(center(i))).toBe(i);
    expect(at(center(4) + 10)).toBe(4);
    expect(at(center(4) + 11.5)).toBe(5);
  });

  it('왼쪽 밖은 첫 칸, 오른쪽 밖 · 오지 않은 자리는 이번 달. 폭을 모르면 이번 달', () => {
    expect(at(-50)).toBe(0);
    expect(at(center(11))).toBe(8);
    expect(at(999)).toBe(8);
    expect(slotIndexAt(10, 0, 4, 12, 8)).toBe(8);
  });
});
