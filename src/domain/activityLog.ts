import { parseDate, weekdayLabel } from '@/shared/lib/kst';
import { formatMD, formatMDW, formatMonthDay, formatWeekRange } from '@/shared/lib/format';

/**
 * 활동 내역 그래프 (CM-01 ⑥ · PR-01, 흐름문구 28절 · 33절 W2~W8 · 시각규격 16-5).
 * 세는 일은 서버가 한다. 여기서는 받은 날들을 더하고(아는 날만, 28-7), 문장 · 눈금 · 가장 큰 날만 고른다.
 * '오늘'은 서버 today로만 정한다 — 브라우저 시계를 쓰지 않는다(28-10 T10).
 */

export type ActivityPeriod = 'THIS_WEEK' | 'THIS_MONTH';
export type ActivityGrassStatus = 'OK' | 'FAILED' | 'IDENTITY_MISMATCH';
export type ActivityDayInput = { date: string; contributionCount: number | null; recordCount: number; commentCount: number };
export type ActivityLogInput = {
  period: ActivityPeriod;
  from: string;
  to: string;
  today: string;
  days: readonly ActivityDayInput[];
  grassStatus: ActivityGrassStatus;
};

export type ActivityKind = 'contribution' | 'record' | 'comment';

/** 줄 순서 GitHub 기여 → 기록글 → 댓글 (16-5 V1). 단위는 0절 어휘: 기여 '회', 글 · 댓글 '개' */
export const ACTIVITY_KINDS: readonly { key: ActivityKind; name: string; short: string; unit: string }[] = [
  { key: 'contribution', name: 'GitHub 기여', short: '기여', unit: '회' },
  { key: 'record', name: '기록글', short: '기록글', unit: '개' },
  { key: 'comment', name: '댓글', short: '댓글', unit: '개' },
];

/** 문구 (흐름문구 28-5 · 33절 W3 · W4 · W6) */
export const ACTIVITY_COPY = {
  title: { THIS_WEEK: '이번 주 활동 내역', THIS_MONTH: '이번 달 활동 내역' } satisfies Record<ActivityPeriod, string>,
  /** 전환 버튼 묶음 이름 · 글자 (사용자 결정) */
  periodGroup: '활동 내역 기간',
  periodLabel: { THIS_WEEK: '일주일', THIS_MONTH: '한 달' } satisfies Record<ActivityPeriod, string>,
  /** W6 */
  chartGroup: '날짜별 활동',
  chartHint: '왼쪽 · 오른쪽 화살표로 날짜를 옮겨요.',
  /** '고른 날' 줄 (사용자 결정 2026-12-22: 휴대폰에서 문지르기 + 이전 · 다음 버튼) */
  dayGroup: '고른 날',
  prevDay: '이전 날',
  nextDay: '다음 날',
  empty: { THIS_WEEK: '이번 주에는 아직 활동이 없어요.', THIS_MONTH: '이번 달에는 아직 활동이 없어요.' } satisfies Record<ActivityPeriod, string>,
  partialUnknown: (n: number) => `잔디를 못 불러온 날 ${n}일은 빼고 셌어요.`,
  failed: '활동 내역을 불러오지 못했어요.',
  retry: '다시 시도',
  loading: '불러오는 중이에요.',
  /** W4: 보이는 '자세히' + 숨김 ', {카드 제목}' */
  more: '자세히',
  moreSuffix: (period: ActivityPeriod) => `, ${ACTIVITY_COPY.title[period]}`,
  /** W3 [자세히] 대화상자 */
  tableHead: ['날짜', 'GitHub 기여', '기록글', '댓글'] as const,
  today: '오늘',
  unknown: '잔디 못 불러옴',
  detailNote: ['오늘까지의 활동이에요.', '지운 글 · 댓글은 세지 않아요.'] as const,
  future: '아직 오지 않은 날',
  /** 28-6 기여를 모를 때 그 자리 */
  contributionFailed: 'GitHub 기여는 불러오지 못했어요.',
} as const;

/** 날 하나의 상태 */
export type DayView = {
  date: string;
  isToday: boolean;
  isFuture: boolean;
  /** 기여를 모르는 날(잔디 못 불러옴). 오늘 뒤는 false */
  contributionUnknown: boolean;
  values: Record<ActivityKind, number | null>;
};

export type ActivityView = {
  period: ActivityPeriod;
  days: DayView[];
  /** 종류별 합계 — 기여를 모르면(잔디 FAILED · IDENTITY_MISMATCH) null('—') */
  totals: Record<ActivityKind, number | null>;
  /** 줄마다 가장 큰 날 (값이 0보다 클 때만, 같으면 앞선 날) */
  peaks: Record<ActivityKind, { index: number; value: number } | null>;
  /** 줄마다 축의 최댓값(막대 높이 36의 기준) */
  maxima: Record<ActivityKind, number>;
  /** 잔디는 정상인데 오늘까지 중 기여를 모르는 날 수 (28-4 '일부 날만 모름') */
  unknownDays: number;
  /** 오늘까지 세 종류 모두 0 (기여를 모르면 아니다 — '모름'은 0이 아니다) */
  empty: boolean;
  todayIndex: number;
};

const grassKnown = (s: ActivityGrassStatus) => s === 'OK';

export function toActivityView(log: ActivityLogInput): ActivityView {
  const known = grassKnown(log.grassStatus);
  const days: DayView[] = log.days.map((d) => {
    const isFuture = d.date > log.today;
    const contributionUnknown = !isFuture && (!known || d.contributionCount === null);
    return {
      date: d.date,
      isToday: d.date === log.today,
      isFuture,
      contributionUnknown,
      values: {
        contribution: isFuture || contributionUnknown ? null : d.contributionCount,
        record: isFuture ? null : d.recordCount,
        comment: isFuture ? null : d.commentCount,
      },
    };
  });
  const sum = (k: ActivityKind) => days.reduce((n, d) => n + (d.values[k] ?? 0), 0);
  const totals = {
    contribution: known ? sum('contribution') : null,
    record: sum('record'),
    comment: sum('comment'),
  };
  const peakOf = (k: ActivityKind) => {
    let best: { index: number; value: number } | null = null;
    days.forEach((d, index) => {
      const v = d.values[k];
      if (v !== null && v > 0 && (!best || v > best.value)) best = { index, value: v };
    });
    return best as { index: number; value: number } | null;
  };
  const peaks = { contribution: peakOf('contribution'), record: peakOf('record'), comment: peakOf('comment') };
  const maxima = {
    contribution: peaks.contribution?.value ?? 0,
    record: peaks.record?.value ?? 0,
    comment: peaks.comment?.value ?? 0,
  };
  const unknownDays = known ? days.filter((d) => d.contributionUnknown).length : 0;
  const empty = known && unknownDays < days.filter((d) => !d.isFuture).length && totals.contribution === 0 && totals.record === 0 && totals.comment === 0;
  const todayIndex = Math.max(
    0,
    days.findIndex((d) => d.isToday),
  );
  return { period: log.period, days, totals, peaks, maxima, unknownDays, empty, todayIndex };
}

/** 합계 한 칸 글자: '18회' · '2개' · 모르면 '—' */
export function totalText(kind: ActivityKind, total: number | null): string {
  if (total === null) return '—';
  const k = ACTIVITY_KINDS.find((x) => x.key === kind);
  return `${total}${k?.unit ?? ''}`;
}

/** 합계 줄 'GitHub 기여 N회 · 기록글 N개 · 댓글 N개' 조각 (모르면 'GitHub 기여 —', 28-5) */
export function totalParts(view: Pick<ActivityView, 'totals'>): string[] {
  return ACTIVITY_KINDS.map((k) => `${k.name} ${totalText(k.key, view.totals[k.key])}`);
}

/** 기간 글자 (33절 W2): 이번 주 '12/7 ~ 12/13'(홈 ②와 같은 꼴), 이번 달 '12월' */
export function periodRangeText(period: ActivityPeriod, from: string): string {
  if (period === 'THIS_WEEK') return formatWeekRange(from);
  return `${new Date(parseDate(from)).getUTCMonth() + 1}월`;
}

const longDate = (d: string) => `${formatMonthDay(d)} ${weekdayLabel(d)}요일`;

/** 툴팁 · 화면 읽기에서 한 종류 (28-5 · 33절 W8): '기여 1회' · '기록글 없음' · 모르는 기여 '잔디 못 불러옴' */
export function dayKindText(kind: ActivityKind, day: DayView): string {
  const k = ACTIVITY_KINDS.find((x) => x.key === kind)!;
  if (kind === 'contribution' && day.contributionUnknown) return ACTIVITY_COPY.unknown;
  const v = day.values[kind] ?? 0;
  return v > 0 ? `${k.short} ${v}${k.unit}` : `${k.short} 없음`;
}

/**
 * '날 하나' 문장 (28-5) — 열 버튼의 이름.
 * `12월 10일 수요일, 기여 9회, 기록글 1개, 댓글 2개` · 오늘은 날짜 뒤 ', 오늘' · 오늘 뒤는 `12월 20일 일요일, 아직 오지 않은 날`
 */
export function daySentence(day: DayView): string {
  if (day.isFuture) return `${longDate(day.date)}, ${ACTIVITY_COPY.future}`;
  return [longDate(day.date), ...(day.isToday ? [ACTIVITY_COPY.today] : []), ...ACTIVITY_KINDS.map((k) => dayKindText(k.key, day))].join(', ');
}

/** 툴팁 첫 줄: '12월 10일 수요일' (오늘이면 ' · 오늘', 16-5) */
export function dayTipTitle(day: DayView): string {
  return day.isToday ? `${longDate(day.date)} · ${ACTIVITY_COPY.today}` : longDate(day.date);
}

/** '고른 날' 둘째 줄: '기여 12회 · 기록글 1개 · 댓글 2개' — 툴팁 · 열 이름과 같은 글자. 오늘 뒤는 '아직 오지 않은 날' */
export function dayCountsText(day: DayView): string {
  return day.isFuture ? ACTIVITY_COPY.future : ACTIVITY_KINDS.map((k) => dayKindText(k.key, day)).join(' · ');
}

/**
 * 손가락 자리에서 가장 가까운 날 (문지르기 · 누르기). x는 열 자리 왼쪽 끝에서 잰 px.
 * 왼쪽 밖은 첫날, 오른쪽 밖과 아직 오지 않은 날은 오늘(lastIndex)에 붙는다
 */
export function dayIndexAt(x: number, width: number, gap: number, count: number, lastIndex: number): number {
  if (width <= 0 || count <= 0) return lastIndex;
  // 열 가운데 = (i + 0.5) × (열 + 간격) - 간격 / 2
  const nearest = Math.round((x + gap / 2) / ((width + gap) / count) - 0.5);
  return Math.max(0, Math.min(lastIndex, nearest));
}

/**
 * 화면 읽기 요약 (28-6). 모두 0이면 0건 문장. 기여를 모르면 'GitHub 기여 N회,' 자리를 'GitHub 기여는 불러오지 못했어요.'로 바꾸고
 * '가장 많은 날'은 기록글 · 댓글로 정한다(합이 0이면 문장을 붙이지 않는다).
 * - 이번 주: '12월 7일 월요일부터 12월 13일 일요일까지 …'
 * - 이번 달: '12월 1일부터 오늘까지 …'
 */
export function summarySentence(log: Pick<ActivityLogInput, 'period' | 'from' | 'to'>, view: ActivityView): string {
  if (view.empty) return ACTIVITY_COPY.empty[view.period];
  const range = log.period === 'THIS_WEEK' ? `${longDate(log.from)}부터 ${longDate(log.to)}까지` : `${formatMonthDay(log.from)}부터 오늘까지`;
  const rest = `기록글 ${view.totals.record ?? 0}개, 댓글 ${view.totals.comment ?? 0}개.`;
  const counts = view.totals.contribution === null ? `${ACTIVITY_COPY.contributionFailed} ${rest}` : `GitHub 기여 ${view.totals.contribution}회, ${rest}`;
  const busiest = busiestDay(view);
  return busiest ? `${range} ${counts} 가장 많은 날은 ${longDate(busiest)}이에요.` : `${range} ${counts}`;
}

/** 세 종류 합이 가장 큰 날 (같으면 이른 날, 28-6). 모르는 기여는 더하지 않는다 */
export function busiestDay(view: ActivityView): string | null {
  let best: { date: string; total: number } | null = null;
  for (const d of view.days) {
    if (d.isFuture) continue;
    const total = (d.values.contribution ?? 0) + (d.values.record ?? 0) + (d.values.comment ?? 0);
    if (total > 0 && (!best || total > best.total)) best = { date: d.date, total };
  }
  return best?.date ?? null;
}

/**
 * 날짜 눈금 (16-5 V2 · V4). 주 = 요일 7개. 달 = 1일부터 말일까지 모두 — 몇 개만 보이면 일주일씩 묶은 그래프로 읽힌다
 * (사용자 지시 2026-12-22)
 */
export function tickLabels(view: ActivityView): string[] {
  return view.days.map((d) => (view.period === 'THIS_WEEK' ? weekdayLabel(d.date) : String(new Date(parseDate(d.date)).getUTCDate())));
}

/** 그 날이 든 달의 날 수 (28 ~ 31) */
export function daysInMonth(date: string): number {
  const d = new Date(parseDate(date));
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
}

/** 달 그래프의 열 간격(px) — activityLog.module.css `.month --gap`과 같은 값 */
const MONTH_GAP = 2;
/** 오늘 표시 테두리의 좌우 안쪽 여백(px) — `.tick > span` padding과 같은 값 */
const TODAY_PAD = 4;
/** 숫자 사이에 적어도 남길 틈(px) */
const TICK_SPACE = 2;

/**
 * 달 눈금을 두 줄(홀수 날 위 · 짝수 날 아래)로 엇갈릴지 — 창 폭이 아니라 실제 열 폭으로 정한다.
 * 오늘 테두리가 옆 두 자리 숫자와 닿지 않을 만큼 열이 넓으면 한 줄이다. 아직 재지 못했으면(0) 한 줄
 */
export function monthTicksStaggered(plotWidth: number, labelWidth: number, days: number): boolean {
  if (plotWidth <= 0 || labelWidth <= 0) return false;
  return (plotWidth + MONTH_GAP) / days < labelWidth + TODAY_PAD + TICK_SPACE;
}

/** [자세히] 표 날짜 칸 '12/10 수' (33절 W3) */
export const detailDateText = (d: string) => formatMDW(d);

/** (테스트 · 표용) 'M/D' */
export const shortDate = (d: string) => formatMD(d);
