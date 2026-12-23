import { describe, expect, it } from 'vitest';
import { daysLeftToPass, deductionText, groupJudgmentWeeks, isConclusionUnknown, isUnloadedFail, liveProgressSentences, liveProgressText } from './weekly';

describe('daysLeftToPass', () => {
  it('max(0, needed − v)', () => {
    expect(daysLeftToPass(0)).toBe(3);
    expect(daysLeftToPass(2)).toBe(1);
    expect(daysLeftToPass(3)).toBe(0);
    expect(daysLeftToPass(5)).toBe(0);
    expect(daysLeftToPass(null)).toBe(3);
    expect(daysLeftToPass(undefined, 2)).toBe(2);
  });
});

describe('liveProgressText (CM-01 ③ · AC-01 ④)', () => {
  const live = (status: string, verifiedDaysNeeded = 0, recordsNeeded = 0) => ({ status, verifiedDaysNeeded, recordsNeeded });

  it('CONDITION_MET', () => {
    expect(liveProgressText(live('CONDITION_MET'))).toBe('이번 주 조건을 채웠어요. 월요일 판정에서 확정돼요.');
  });

  it('NOT_YET — 인증일 · 기록글 부족 조합', () => {
    expect(liveProgressText(live('NOT_YET', 1, 0))).toBe('아직 통과 전이에요. 1일 더 인증하면 통과!');
    expect(liveProgressText(live('NOT_YET', 0, 1))).toBe('기록글 1개를 쓰면 통과!');
    expect(liveProgressText(live('NOT_YET', 2, 1))).toBe('아직 통과 전이에요. 2일 더 인증하고 기록글 1개를 쓰면 통과!');
  });

  it('잔디를 필수 조건처럼 말하지 않는다', () => {
    expect(liveProgressText(live('NOT_YET', 3, 1))).not.toMatch(/잔디/);
  });

  it('EXEMPT · EXCLUDED · 모르는 값 · null', () => {
    expect(liveProgressText(live('EXEMPT'))).toBe('이번 주는 면제예요.');
    expect(liveProgressText(live('EXCLUDED'))).toBeNull();
    expect(liveProgressText(live('SOMETHING_NEW'))).toBeNull();
    expect(liveProgressText(null)).toBeNull();
  });
});

describe('isConclusionUnknown (흐름문구 42-2 P-U1 = A)', () => {
  it('인증일 null인 NOT_YET · CONDITION_MET만 참 — 0일(잔디 정상) · 면제 · 제외 주는 거짓', () => {
    const week = (verifiedDays: number | null, status: string | null) => ({ verifiedDays, live: status ? { status } : null });
    expect(isConclusionUnknown(week(null, 'NOT_YET'))).toBe(true);
    expect(isConclusionUnknown(week(null, 'CONDITION_MET'))).toBe(true);
    expect(isConclusionUnknown(week(0, 'NOT_YET'))).toBe(false);
    expect(isConclusionUnknown(week(null, 'EXEMPT'))).toBe(false);
    expect(isConclusionUnknown(week(null, 'EXCLUDED'))).toBe(false);
    expect(isConclusionUnknown(week(null, null))).toBe(false);
  });
});

describe('deductionText (E-41)', () => {
  it('n주 남았어요 · 없으면 숨김', () => {
    expect(deductionText(1)).toBe('다음 차감까지 1주 남았어요.');
    expect(deductionText(2)).toBe('다음 차감까지 2주 남았어요.');
    expect(deductionText(0)).toBeNull();
    expect(deductionText(null)).toBeNull();
    expect(deductionText(undefined)).toBeNull();
  });
});

describe('groupJudgmentWeeks (2-2 · Q5)', () => {
  const row = (weekStart: string, status: string, skipReason: string | null = null, o: Record<string, unknown> = {}) => ({
    id: weekStart,
    weekStart,
    status,
    skipReason,
    verifiedDays: null,
    recordCount: null,
    corrected: false,
    ...o,
  });
  const shape = (rows: ReturnType<typeof row>[]) =>
    groupJudgmentWeeks(rows).map((g) => [g.firstWeekStart, g.lastWeekStart, g.weeks.length]);

  it('이어진 같은 제외 주(팀 없음) 5개를 한 행으로 — 최신 주가 먼저 온다', () => {
    const rows = ['2026-11-30', '2026-11-23', '2026-11-16', '2026-11-09', '2026-11-02'].map((w) => row(w, 'EXCLUDED', 'NO_TEAM'));
    expect(shape(rows)).toEqual([['2026-11-02', '2026-11-30', 5]]);
  });

  it('통과 · 미달 · 확인 중은 묶지 않는다', () => {
    const rows = [row('2026-11-30', 'PASS', null, { verifiedDays: 3, recordCount: 1 }), row('2026-11-23', 'HOLD'), row('2026-11-16', 'HOLD')];
    expect(shape(rows)).toEqual([
      ['2026-11-30', '2026-11-30', 1],
      ['2026-11-23', '2026-11-23', 1],
      ['2026-11-16', '2026-11-16', 1],
    ]);
  });

  // 흐름문구 25-4: 묶음 조건은 같은 skipReason이 아니라 같은 결과 글자(배지 이름)
  it('T11 같은 "면제"는 사유(면제 기간 · 기한 지남 · 개인 면제)가 달라도 한 행', () => {
    const rows = [row('2026-11-30', 'EXEMPT', 'EXEMPTION_PERIOD'), row('2026-11-23', 'EXEMPT', 'LOOKUP_EXPIRED'), row('2026-11-16', 'EXEMPT', 'PERSONAL_EXEMPTION')];
    expect(shape(rows)).toEqual([['2026-11-16', '2026-11-30', 3]]);
  });

  it('T11 제외는 사유마다 글자가 달라(첫 참가 · 팀 없음) 따로', () => {
    const rows = [row('2026-11-30', 'EXCLUDED', 'NO_TEAM'), row('2026-11-23', 'EXCLUDED', 'FIRST_WEEK'), row('2026-11-16', 'EXEMPT', 'LOOKUP_EXPIRED')];
    expect(shape(rows)).toEqual([
      ['2026-11-30', '2026-11-30', 1],
      ['2026-11-23', '2026-11-23', 1],
      ['2026-11-16', '2026-11-16', 1],
    ]);
  });

  it('이어진 이용 정지 주는 한 행, 첫 참가 주와는 따로 (흐름문구 40-7)', () => {
    const rows = [row('2026-11-30', 'EXCLUDED', 'SUSPENDED'), row('2026-11-23', 'EXCLUDED', 'SUSPENDED'), row('2026-11-16', 'EXCLUDED', 'FIRST_WEEK')];
    expect(shape(rows)).toEqual([
      ['2026-11-23', '2026-11-30', 2],
      ['2026-11-16', '2026-11-16', 1],
    ]);
  });

  it('주가 끊기거나 · 사유가 다르거나 · 정정됐거나 · 값이 있으면 나눈다', () => {
    const rows = [
      row('2026-11-30', 'EXEMPT'),
      row('2026-11-23', 'EXEMPT'),
      row('2026-11-09', 'EXEMPT'), // 11/16 빠짐
      row('2026-11-02', 'EXCLUDED', 'FIRST_WEEK'),
      row('2026-10-26', 'EXCLUDED', null),
      row('2026-10-19', 'EXCLUDED', null, { corrected: true }),
      row('2026-10-12', 'EXCLUDED', null, { verifiedDays: 0 }),
    ];
    expect(shape(rows)).toEqual([
      ['2026-11-23', '2026-11-30', 2],
      ['2026-11-09', '2026-11-09', 1],
      ['2026-11-02', '2026-11-02', 1],
      ['2026-10-26', '2026-10-26', 1],
      ['2026-10-19', '2026-10-19', 1],
      ['2026-10-12', '2026-10-12', 1],
    ]);
  });
});

describe("isUnloadedFail (흐름문구 25-5 — 인증일 '—' 미달 각주를 붙일 행)", () => {
  it.each([
    [{ status: 'FAIL', verifiedDays: null, corrected: false }, true],
    [{ status: 'FAIL', verifiedDays: null }, true],
    [{ status: 'FAIL', verifiedDays: null, corrected: true }, false],
    [{ status: 'FAIL', verifiedDays: 1, corrected: false }, false],
    [{ status: 'HOLD', verifiedDays: null, corrected: false }, false],
    [{ status: 'EXEMPT', verifiedDays: null, corrected: false }, false],
  ])('%o → %s', (r, expected) => {
    expect(isUnloadedFail(r)).toBe(expected);
  });
});

describe('liveProgressSentences (시각규격 16-6 문장 단위 줄바꿈)', () => {
  const live = (status: string, verifiedDaysNeeded = 0, recordsNeeded = 0) => ({ status, verifiedDaysNeeded, recordsNeeded });
  it('문장마다 나누고, 이으면 liveProgressText와 글자가 같다', () => {
    const cases = [live('CONDITION_MET'), live('NOT_YET', 1, 1), live('NOT_YET', 1, 0), live('NOT_YET', 0, 1), live('NOT_YET'), live('EXEMPT'), live('EXCLUDED')];
    for (const c of cases) expect(liveProgressSentences(c)?.join(' ') ?? null).toBe(liveProgressText(c));
    expect(liveProgressSentences(live('NOT_YET', 1, 0))).toEqual(['아직 통과 전이에요.', '1일 더 인증하면 통과!']);
    expect(liveProgressSentences(live('CONDITION_MET'))).toEqual(['이번 주 조건을 채웠어요.', '월요일 판정에서 확정돼요.']);
    expect(liveProgressSentences(null)).toBeNull();
  });
});
