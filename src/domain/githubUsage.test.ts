import { hoursOf, usageFx } from '@/test/fixtures/githubUsage';
import {
  chartTitle,
  currentText,
  dayPeakTexts,
  dayText,
  hourRangeText,
  noneText,
  peakText,
  slotSentence,
  toUsageView,
  usageIndexAt,
  usageLabels,
  usageLevel,
  usageLines,
  usageNotes,
  usageNotice,
  usageNumber,
  usageRatio,
} from './githubUsage';

// 흐름문구 51-8의 문장들. 지금은 2027-01-02(토) 오후 3시대, 몫은 3,000. 시간대 셋에서 모두 같아야 한다(#17)
const NOW = '01-02 15';
const view = (o: Parameters<typeof usageFx>[0] = {}) => toUsageView(usageFx(o), '2000-01-01T00:00:00');
const noticeText = (o: Parameters<typeof usageFx>[0]) => {
  const n = usageNotice(view(o));
  return n && [n.lead, n.rest].filter(Boolean).join(' ');
};
const zeros = { b: 0, g: 0, r: 0 };

describe('상태의 경계 (51-2)', () => {
  it.each([
    [0, 3000, 'ok'],
    [1800, 3000, 'ok'],
    [1801, 3000, 'warn'],
    [2999, 3000, 'warn'],
    [3000, 3000, 'full'],
    [3012, 3000, 'full'],
    [60, 100, 'ok'],
    [61, 100, 'warn'],
    // 몫이 나누어떨어지지 않아도 서버와 같은 식
    [4, 7, 'ok'],
    [5, 7, 'warn'],
    [0, 0, null],
    [37, 0, null],
  ] as const)('#1 %i번 / 몫 %i → %s', (used, budget, level) => {
    expect(usageLevel(used, budget)).toBe(level);
  });

  it('#1 3,012는 그대로 적고 막대는 끝에서 멈춘다', () => {
    const v = view({ set: { [NOW]: 3012 } });
    expect(usageNumber(v.current?.value)).toBe('3,012');
    expect(usageRatio(3012, v)).toBe(1);
    expect(usageRatio(1500, v)).toBe(0.5);
  });

  it('기준선: 몫과 그 60%. 소수는 버리고, 몫이 0이면 가장 많은 수 하나', () => {
    expect(usageLines(view())).toEqual([
      { value: 3000, ratio: 1 },
      { value: 1800, ratio: 0.6 },
    ]);
    expect(usageLines(view({ budget: 7, rest: 1 }))[1]!.value).toBe(4);
    expect(usageLines(view({ budget: 0, rest: zeros, set: { '01-02 06': { g: 417, r: 2 } } }))).toEqual([{ value: 419, ratio: 1 }]);
  });

  it('몫이 0이고 7일이 모두 0번이면(또는 응답이 비면) 선이 없다. 몫이 있으면 모두 0번이어도 그대로다', () => {
    expect(usageLines(view({ budget: 0, rest: zeros }))).toEqual([]);
    expect(usageLines(toUsageView({ hourlyBudget: 0, hours: [] }, '2027-01-02T15:20:00+09:00'))).toEqual([]);
    expect(usageLines(view({ rest: zeros })).map((l) => l.value)).toEqual([3000, 1800]);
  });
});

describe('시간 폭 (51-3)', () => {
  it.each([
    [0, '오전 0시 ~ 1시'],
    [9, '오전 9시 ~ 10시'],
    [11, '오전 11시 ~ 오후 12시'],
    [12, '오후 12시 ~ 1시'],
    [21, '오후 9시 ~ 10시'],
    [23, '오후 11시 ~ 오전 0시'],
  ])('#16 %i시 → %s', (hour, text) => {
    expect(hourRangeText(hour)).toBe(text);
  });

  it('#16 오후 11시에 다 쓰면 오전 0시까지', () => {
    const v = view({ now: '2027-01-02T23', set: { '01-02 23': 3000 } });
    expect(currentText(v)).toBe('오후 11시 ~ 오전 0시. 오전 0시까지 자동 갱신과 [새로고침]을 쉬어요.');
    expect(usageNotice(v)?.rest).toBe('오전 0시까지 자동 갱신과 [새로고침]을 쉬어요.');
  });
});

describe('달력 7일로 묶기 (51-3)', () => {
  it('#8 오늘을 낀 7일, 오늘부터 거꾸로. 맨 앞의 덜 찬 하루는 가장 많은 수에도 알림에도 들지 않는다', () => {
    const o = { set: hoursOf('12-26', 16, 23, 3000) };
    const v = view(o);
    expect(v.days.map(dayText)).toEqual(['1/2 토', '1/1 금', '12/31 목', '12/30 수', '12/29 화', '12/28 월', '12/27 일']);
    expect(v.days.map((d) => d.isToday)).toEqual([true, false, false, false, false, false, false]);
    expect(v.peak?.value).toBe(10);
    expect(v.missingHours).toBe(0);
    expect(noticeText(o)).toBeNull();
  });

  it('밤 11시에는 168시간이 딱 7일이다', () => {
    const v = view({ now: '2027-01-02T23' });
    expect(v.days.map((d) => d.slots.length)).toEqual(Array(7).fill(24));
    expect(v.missingHours).toBe(0);
  });

  it('오전 0시: 오늘은 한 시간뿐이고 나머지 23시간은 아직 오지 않았다', () => {
    const v = view({ now: '2027-01-02T00' });
    expect(v.days[0]!.cells).toEqual([
      { kind: 'slot', hour: 0, index: 0 },
      { kind: 'future', hour: 1, length: 23 },
    ]);
    expect(v.missingHours).toBe(0);
  });

  it('서버 차례와 상관없이 가장 최근 시간이 이번 시간이다', () => {
    const fx = usageFx({ set: { [NOW]: 476 } });
    expect(toUsageView({ ...fx, hours: [...fx.hours].reverse() }, '2000-01-01T00:00:00').current).toMatchObject({ date: '2027-01-02', hour: 15, value: 476 });
  });

  it('#10 오늘 오후 1 ~ 3시만 있으면 기록 없는 시간이 157시간', () => {
    const v = view({ rest: null, set: hoursOf('01-02', 13, 15, 50) });
    expect(v.missingHours).toBe(157);
    expect(v.days.map((d) => d.peak?.hour ?? null)).toEqual([13, null, null, null, null, null, null]);
    expect(v.days[1]!.cells).toEqual([{ kind: 'none', hour: 0, length: 24 }]);
    expect(v.days[0]!.cells).toEqual([
      { kind: 'none', hour: 0, length: 13 },
      { kind: 'slot', hour: 13, index: 0 },
      { kind: 'slot', hour: 14, index: 1 },
      { kind: 'slot', hour: 15, index: 2 },
      { kind: 'future', hour: 16, length: 8 },
    ]);
    expect(usageNotes(v)[0]).toBe('기록이 없는 시간이 157시간 있어요. 기록을 시작하기 전이거나 서버가 꺼져 있던 때예요.');
  });

  it('#11 · #12 이어진 기록 없음은 한 칸. 다섯 시간부터 글자가 들어간다', () => {
    const day = view({ set: { ...hoursOf('12-31', 1, 8, null), ...hoursOf('12-31', 12, 12, null) } }).days[2]!;
    expect(day.cells.filter((c) => c.kind !== 'slot')).toEqual([
      { kind: 'none', hour: 1, length: 8 },
      { kind: 'none', hour: 12, length: 1 },
    ]);
    expect(day.slots).toHaveLength(15);
    expect([1, 4, 5, 24].map(noneText)).toEqual(['—', '—', '기록 없음', '기록 없음']);
  });
});

describe('가장 많이 쓴 시간 (51-3)', () => {
  it.each([
    ['#9 어제와 그제가 같으면 최근 날', { '01-01 21': 1240, '12-31 21': 1240 }, '1월 1일 금요일 오후 9시 ~ 10시'],
    ['#9 같은 날이면 이른 시간', { '01-01 20': 1240, '01-01 21': 1240 }, '1월 1일 금요일 오후 8시 ~ 9시'],
    ['오래된 날이 더 많으면 그날', { '12-27 21': 1241, '01-01 21': 1240 }, '12월 27일 일요일 오후 9시 ~ 10시'],
  ])('%s', (_name, set, text) => {
    expect(peakText(view({ set }))).toBe(text);
  });

  it('#13 모두 0이면 넉넉함이고, 오늘의 가장 이른 시간을 가리킨다', () => {
    const v = view({ rest: 0 });
    expect(peakText(v)).toBe('최근 7일에 쓴 시간이 없어요.');
    expect(v.peak).toMatchObject({ date: '2027-01-02', hour: 0, level: 'ok' });
    expect(dayPeakTexts(v.days[0]!.peak!)).toEqual({ hour: '', count: '0번' });
  });
});

describe('알림 고르기 (51-1)', () => {
  it.each([
    ['#2 넉넉함', { [NOW]: 476, '01-01 21': 1240 }, null],
    ['#3 지금 빠듯함', { [NOW]: 2140 }, 'GitHub 호출 몫이 빠듯해요. 이번 시간에 3,000번 중 2,140번을 썼어요.'],
    ['#4 지금 다 씀', { [NOW]: 3000 }, '이번 시간의 GitHub 호출 몫을 다 썼어요. 오후 4시까지 자동 갱신과 [새로고침]을 쉬어요.'],
    ['#5 7일에 다 씀 — 빠듯하기만 한 시간은 세지 않는다', { '01-01 21': 3000, '01-01 22': 3012, '01-01 20': 2385 }, '최근 7일에 GitHub 호출 몫을 다 쓴 시간이 2번 있었어요.'],
    ['#6 7일에 빠듯했음', { '01-01 21': 2385, '01-01 20': 1906 }, '최근 7일에 GitHub 호출 몫이 빠듯한 시간이 2번 있었어요. 가장 많을 때 3,000번 중 2,385번을 썼어요.'],
    ['#7 지금이 먼저', { [NOW]: 2140, '01-01 21': 3000 }, 'GitHub 호출 몫이 빠듯해요. 이번 시간에 3,000번 중 2,140번을 썼어요.'],
  ])('%s', (_name, set, text) => {
    expect(noticeText({ set })).toBe(text);
  });

  it('몫이 0이면 아무리 많이 불러도 없다', () => {
    expect(noticeText({ budget: 0, set: { [NOW]: 9000 } })).toBeNull();
  });
});

describe('글', () => {
  it('#2 · #4 첫째 숫자 아래', () => {
    expect(currentText(view({ set: { [NOW]: 476 } }))).toBe('오후 3시 ~ 4시. 2,524번 남았어요.');
    expect(currentText(view({ set: { [NOW]: 2140 } }))).toBe('오후 3시 ~ 4시. 몫을 아끼려고 잔디를 새로 받는 간격을 늘렸어요.');
    expect(currentText(view({ set: { [NOW]: 3000 } }))).toBe('오후 3시 ~ 4시. 오후 4시까지 자동 갱신과 [새로고침]을 쉬어요.');
  });

  it('막대 읽기 이름과 제목', () => {
    const day = view({ set: { '01-01 21': { b: 1240, g: 1116, r: 174 } } }).days[1]!;
    expect(slotSentence(day.slots[21]!)).toBe('1월 1일 금요일 오후 9시 ~ 10시, 몫에서 1,240번 · GraphQL 1,116번 · REST 174번');
    expect(chartTitle(day)).toBe('1월 1일 금요일, 한 시간마다');
  });

  it('#14 몫 0: 실제로 부른 수로 견주고 몫을 말하지 않는다', () => {
    const v = view({ budget: 0, rest: { g: 5, r: 1 }, set: { [NOW]: { b: 900, g: 30, r: 7 }, '01-02 06': { g: 417, r: 2 } } });
    expect(v.current).toMatchObject({ value: 37, level: null });
    expect(v.scale).toBe(419);
    expect(currentText(v)).toBe('오후 3시 ~ 4시');
    expect(slotSentence(v.peak!)).toBe('1월 2일 토요일 오전 6시 ~ 7시, GraphQL 417번 · REST 2번');
    expect(usageLabels(v)).toMatchObject({ current: '이번 시간에 부른 수', peak: '최근 7일 중 가장 많이 부른 시간', days: '날마다 가장 많이 부른 시간', unit: '번' });
    expect(usageNotes(v)).toEqual(['GraphQL과 REST는 실제로 부른 수예요. 아침 일괄 갱신과 월요일 판정도 들어 있어요.']);
  });

  it('#15 몫 0, 모두 0', () => {
    const v = view({ budget: 0, rest: zeros });
    expect(peakText(v)).toBe('최근 7일에 부른 시간이 없어요.');
    expect(v.scale).toBe(1);
  });

  it('응답이 비었으면 앱의 시계로 오늘을 정하고 숫자는 —', () => {
    const v = toUsageView({ hourlyBudget: 3000, hours: [] }, '2027-01-02T15:20:00+09:00');
    expect(v.days[0]).toMatchObject({ date: '2027-01-02', isToday: true, peak: null });
    expect(v.missingHours).toBe(160);
    expect([usageNumber(v.current?.value), currentText(v), peakText(v)]).toEqual(['—', '기록 없음', '기록 없음']);
    expect(usageNotice(v)).toBeNull();
  });
});

describe('문지르는 자리 → 시간', () => {
  const slots = [0, 9, 10, 15].map((hour) => ({ hour }));
  it.each([
    ['왼쪽 밖', -50, 0],
    ['그 시간 위', 95, 1],
    ['기록 없는 자리는 가까운 쪽', 40, 0],
    ['기록 없는 자리는 가까운 쪽', 60, 1],
    ['오지 않은 시간은 마지막 기록', 230, 3],
  ])('%s', (_name, x, index) => {
    expect(usageIndexAt(x, 240, slots)).toBe(index);
  });
  it('폭을 모르면 마지막', () => {
    expect(usageIndexAt(10, 0, slots)).toBe(3);
  });
});
