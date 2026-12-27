import { kstDateOf, parseDate, weekdayLabel } from '@/shared/lib/kst';
import { formatMD, formatMDW, formatMonthDay, formatWeekRange } from '@/shared/lib/format';

/**
 * 활동 내역 그래프 (CM-01 ⑥ · PR-01, 흐름문구 28절 · 28-14 · 28-15 · 33절 W2~W8 · 시각규격 16-5 · 16-12).
 * [일주일]은 날마다, [올해]는 달마다 한 칸(slot)이다. 세는 일은 서버가 한다. 여기서는 받은 칸을 더하고(아는 것만, 28-7),
 * 문장 · 눈금 · 가장 큰 칸만 고른다. '오늘' · '이번 달' · 해는 서버 today로만 정한다 — 브라우저 시계를 쓰지 않는다(28-10 T10 · 28-15 ④).
 */

export type ActivityPeriod = 'THIS_WEEK' | 'THIS_YEAR';
export type ActivityGrassStatus = 'OK' | 'FAILED' | 'IDENTITY_MISMATCH';
type Counts = { contributionCount: number | null; recordCount: number; commentCount: number };
export type ActivityDayInput = Counts & { date: string };
/** month 'yyyy-MM'. unknownDays = 그 달에서 오늘까지 중 잔디 캐시에 없는 날 수(오늘 포함) */
export type ActivityMonthInput = Counts & { month: string; unknownDays: number };
export type ActivityLogInput = {
  period: ActivityPeriod;
  from: string;
  to: string;
  today: string;
  /** THIS_YEAR면 빈 목록 */
  days: readonly ActivityDayInput[];
  /** 1월 ~ 이번 달. THIS_WEEK면 빈 목록 */
  months: readonly ActivityMonthInput[];
  grassStatus: ActivityGrassStatus;
  /** GitHub 가입일 'yyyy-MM-dd'. 모르면 null — 가입 전을 나누지 않는다 */
  joinedOn: string | null;
  grassUpdatedAt: string | null;
};

export type ActivityKind = 'contribution' | 'record' | 'comment';

/** 줄 순서 GitHub 기여 → 기록글 → 댓글 (16-5 V1). 단위는 0절 어휘: 기여 '회', 글 · 댓글 '개' */
export const ACTIVITY_KINDS: readonly { key: ActivityKind; name: string; short: string; unit: string }[] = [
  { key: 'contribution', name: 'GitHub 기여', short: '기여', unit: '회' },
  { key: 'record', name: '기록글', short: '기록글', unit: '개' },
  { key: 'comment', name: '댓글', short: '댓글', unit: '개' },
];

/** 기간마다 다른 글자 (28-5 · 28-14 · 28-15 ①⑤) */
type PeriodCopy = {
  /** 카드 · [자세히] 제목 */
  title: string;
  /** 전환 버튼 */
  label: string;
  empty: string;
  /** 그래프 묶음 이름 · 키 안내 (W6) */
  chartGroup: string;
  chartHint: string;
  /** '고른 날' · '고른 달' 줄 묶음 이름과 버튼 이름 */
  pickGroup: string;
  prev: string;
  next: string;
  /** [자세히] 표 첫 칸 머리 */
  tableHead: string;
  /** 오늘 · 이번 달 칸에 붙는 말 */
  now: string;
};
const PERIOD_COPY: Record<ActivityPeriod, PeriodCopy> = {
  THIS_WEEK: {
    title: '이번 주 활동 내역',
    label: '일주일',
    empty: '이번 주에는 아직 활동이 없어요.',
    chartGroup: '날짜별 활동',
    chartHint: '왼쪽 · 오른쪽 화살표로 날짜를 옮겨요.',
    pickGroup: '고른 날',
    prev: '이전 날',
    next: '다음 날',
    tableHead: '날짜',
    now: '오늘',
  },
  THIS_YEAR: {
    title: '올해 활동 내역',
    label: '올해',
    empty: '올해에는 아직 활동이 없어요.',
    chartGroup: '달별 활동',
    chartHint: '왼쪽 · 오른쪽 화살표로 달을 옮겨요.',
    pickGroup: '고른 달',
    prev: '이전 달',
    next: '다음 달',
    tableHead: '달',
    now: '오늘까지',
  },
};

/** 표에서 좁으면 두 조각 사이에서만 꺾인다. 1년 잔디와 같은 말 (사용자 결정 2026-12-27) */
const BEFORE_JOIN = ['GitHub', '가입 전'] as const;

/** 문구 (흐름문구 28-5 · 28-15 · 33절 W3 · W4) */
export const ACTIVITY_COPY = {
  period: PERIOD_COPY,
  /** 전환 버튼 묶음 이름 (사용자 결정) */
  periodGroup: '활동 내역 기간',
  partialUnknown: (n: number) => `잔디를 못 불러온 날 ${n}일은 빼고 셌어요.`,
  /** 일부 날만 모르는 달 (28-15 ③). 표에서 좁으면 두 조각 사이에서만 꺾인다(16-12 ⑥) */
  partialMonth: (n: number) => ['못 불러온 날', `${n}일 뺌`] as const,
  failed: '활동 내역을 불러오지 못했어요.',
  retry: '다시 시도',
  loading: '불러오는 중이에요.',
  /** W4: 보이는 '자세히' + 숨김 ', {카드 제목}' */
  more: '자세히',
  moreSuffix: (period: ActivityPeriod) => `, ${PERIOD_COPY[period].title}`,
  unknown: '잔디 못 불러옴',
  beforeJoin: BEFORE_JOIN.join(' '),
  beforeJoinParts: BEFORE_JOIN,
  detailNote: ['오늘까지의 활동이에요.', '지운 글 · 댓글은 세지 않아요.'] as const,
  future: '아직 오지 않은 날',
  /** 28-6 기여를 모를 때 그 자리 */
  contributionFailed: 'GitHub 기여는 불러오지 못했어요.',
} as const;

/** 막대 한 칸 — 하루 또는 한 달 */
export type SlotView = {
  /** 하루 'yyyy-MM-dd' · 한 달 'yyyy-MM' */
  key: string;
  period: ActivityPeriod;
  /** 오늘 · 이번 달 */
  isNow: boolean;
  /** 오늘 뒤의 날 ([일주일]만 — 오지 않은 달은 칸이 없다) */
  isFuture: boolean;
  /** 기여를 모르는 칸(잔디 못 불러옴). 오늘 뒤는 false */
  contributionUnknown: boolean;
  /** GitHub 가입 전인 날 · 가입한 달보다 앞선 달이고 기여가 0. 가입한 달은 평소대로다 */
  beforeJoin: boolean;
  /** 기여를 아는 달에서 빼고 센 날 수. 아직 캐시에 없는 오늘은 세지 않는다. 하루면 0 */
  unknownDays: number;
  values: Record<ActivityKind, number | null>;
};

export type ActivityView = {
  period: ActivityPeriod;
  slots: SlotView[];
  /** 종류별 합계 — 기여를 모르면(잔디 FAILED · IDENTITY_MISMATCH, 아는 날이 하나도 없음) null('—') */
  totals: Record<ActivityKind, number | null>;
  /** 줄마다 가장 큰 칸 (값이 0보다 클 때만, 같으면 앞선 칸) */
  peaks: Record<ActivityKind, { index: number; value: number } | null>;
  /** 줄마다 축의 최댓값(막대 높이 36의 기준) */
  maxima: Record<ActivityKind, number>;
  /** 카드 아래 문장의 N — 잔디는 정상인데 기여를 모르는 날 수. 오늘은 넣지 않는다 (28-15 ③) */
  unknownDays: number;
  /** 오늘까지 세 종류 모두 0 (기여를 모르면 아니다 — '모름'은 0이 아니다) */
  empty: boolean;
  /** 오늘 · 이번 달 칸 */
  nowIndex: number;
};

/** 칸 이름은 'yyyy-MM-dd' 또는 'yyyy-MM' — 가입일을 같은 길이로 잘라 견준다. 모르는 날이 남은 달은 못 불러온 것이 먼저다 */
const isBeforeJoin = (key: string, contribution: number | null, unknownDays: number, joinedOn: string | null) =>
  joinedOn !== null && contribution === 0 && unknownDays === 0 && key < joinedOn.slice(0, key.length);

function daySlots(log: ActivityLogInput, known: boolean): SlotView[] {
  return log.days.map((d) => {
    const isFuture = d.date > log.today;
    const contributionUnknown = !isFuture && (!known || d.contributionCount === null);
    const contribution = isFuture || contributionUnknown ? null : d.contributionCount;
    return {
      key: d.date,
      period: 'THIS_WEEK',
      isNow: d.date === log.today,
      isFuture,
      contributionUnknown,
      beforeJoin: isBeforeJoin(d.date, contribution, 0, log.joinedOn),
      unknownDays: 0,
      values: {
        contribution,
        record: isFuture ? null : d.recordCount,
        comment: isFuture ? null : d.commentCount,
      },
    };
  });
}

/** 오늘이 아직 잔디 캐시에 없는가 — 마지막으로 받은 날(KST)이 today보다 앞 (28-15 ③) */
const todayNotFetched = (log: ActivityLogInput) => log.grassUpdatedAt !== null && kstDateOf(log.grassUpdatedAt) < log.today;

/** 그 달에서 모르는 날 수 — 이번 달이고 오늘이 아직 캐시에 없으면 오늘 하루를 뺀다 */
function unknownBeforeToday(m: ActivityMonthInput, log: ActivityLogInput): number {
  return m.month === log.today.slice(0, 7) && todayNotFetched(log) ? Math.max(0, m.unknownDays - 1) : m.unknownDays;
}

function monthSlots(log: ActivityLogInput, known: boolean): SlotView[] {
  return log.months.map((m) => {
    const contributionUnknown = !known || m.contributionCount === null;
    const contribution = contributionUnknown ? null : m.contributionCount;
    const unknownDays = contributionUnknown ? 0 : unknownBeforeToday(m, log);
    return {
      key: m.month,
      period: 'THIS_YEAR',
      isNow: m.month === log.today.slice(0, 7),
      isFuture: false,
      contributionUnknown,
      beforeJoin: isBeforeJoin(m.month, contribution, unknownDays, log.joinedOn),
      unknownDays,
      values: { contribution, record: m.recordCount, comment: m.commentCount },
    };
  });
}

export function toActivityView(log: ActivityLogInput): ActivityView {
  const known = log.grassStatus === 'OK';
  const slots = log.period === 'THIS_YEAR' ? monthSlots(log, known) : daySlots(log, known);
  const sum = (k: ActivityKind) => slots.reduce((n, d) => n + (d.values[k] ?? 0), 0);
  const totals = {
    contribution: slots.some((d) => d.values.contribution !== null) ? sum('contribution') : null,
    record: sum('record'),
    comment: sum('comment'),
  };
  const peakOf = (k: ActivityKind) => {
    let best: { index: number; value: number } | null = null;
    slots.forEach((d, index) => {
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
  let unknownDays = 0;
  if (known) {
    unknownDays =
      log.period === 'THIS_YEAR'
        ? log.months.reduce((n, m) => n + unknownBeforeToday(m, log), 0)
        : slots.filter((d) => d.contributionUnknown && !d.isNow).length;
  }
  const empty = totals.contribution === 0 && totals.record === 0 && totals.comment === 0;
  const nowIndex = Math.max(
    0,
    slots.findIndex((d) => d.isNow),
  );
  return { period: log.period, slots, totals, peaks, maxima, unknownDays, empty, nowIndex };
}

/** 숫자는 모두 1,000부터 쉼표 (28-15 ①) — 프로필 잔디 '1,234회'와 같은 꼴 */
export const countText = (n: number) => n.toLocaleString('ko-KR');

const kindOf = (kind: ActivityKind) => ACTIVITY_KINDS.find((x) => x.key === kind)!;

/** 합계 한 칸 · 표 한 칸 글자: '1,384회' · '2개' · 모르면 '—' */
export function totalText(kind: ActivityKind, total: number | null): string {
  return total === null ? '—' : `${countText(total)}${kindOf(kind).unit}`;
}

/** 합계 줄 'GitHub 기여 N회 · 기록글 N개 · 댓글 N개' 조각 (모르면 'GitHub 기여 —', 28-5) */
export function totalParts(view: Pick<ActivityView, 'totals'>): string[] {
  return ACTIVITY_KINDS.map((k) => `${k.name} ${totalText(k.key, view.totals[k.key])}`);
}

/** 기간 글자: 이번 주 '12/7 ~ 12/13'(33절 W2) · 올해 '1/1 ~ 오늘(12/22)'(28-15 ①) */
export function periodRangeText(log: Pick<ActivityLogInput, 'period' | 'from' | 'today'>): string {
  return log.period === 'THIS_WEEK' ? formatWeekRange(log.from) : `${formatMD(log.from)} ~ 오늘(${formatMD(log.today)})`;
}

const longDate = (d: string) => `${formatMonthDay(d)} ${weekdayLabel(d)}요일`;
const monthNumber = (month: string) => new Date(parseDate(`${month.slice(0, 7)}-01`)).getUTCMonth() + 1;
const monthName = (month: string) => `${monthNumber(month)}월`;

/** 칸 이름: '12월 10일 수요일' · '12월' */
const slotName = (slot: SlotView) => (slot.period === 'THIS_WEEK' ? longDate(slot.key) : monthName(slot.key));

/**
 * 말풍선 · 화면 읽기에서 한 종류 (28-5 · 33절 W8): '기여 1회' · '기록글 없음' · 모르는 기여 '잔디 못 불러옴' · 'GitHub 가입 전'.
 * 모르는 날이 남은 달의 0은 '기여 없음'이 아니라 '기여 0회' — 추정을 사실로 말하지 않는다 (28-15 ③)
 */
export function slotKindText(kind: ActivityKind, slot: SlotView): string {
  const k = kindOf(kind);
  if (kind === 'contribution' && slot.contributionUnknown) return ACTIVITY_COPY.unknown;
  if (kind === 'contribution' && slot.beforeJoin) return ACTIVITY_COPY.beforeJoin;
  const v = slot.values[kind] ?? 0;
  return v > 0 || (kind === 'contribution' && slot.unknownDays > 0) ? `${k.short} ${countText(v)}${k.unit}` : `${k.short} 없음`;
}

/**
 * 칸 하나의 문장 — 열 버튼의 이름 (28-5 · 28-15 ⑥).
 * - 날: `12월 10일 수요일, 기여 9회, 기록글 1개, 댓글 2개` · 오늘은 날짜 뒤 ', 오늘' · 오늘 뒤는 `12월 20일 일요일, 아직 오지 않은 날`
 * - 달: `12월, 오늘까지, 기여 102회, 기록글 3개, 댓글 8개` · 일부 모르면 기여 뒤 ', 못 불러온 날 3일 뺌'
 */
export function slotSentence(slot: SlotView): string {
  if (slot.isFuture) return `${slotName(slot)}, ${ACTIVITY_COPY.future}`;
  const kinds = ACTIVITY_KINDS.flatMap((k) => {
    const text = slotKindText(k.key, slot);
    return k.key === 'contribution' && slot.unknownDays > 0 ? [text, ACTIVITY_COPY.partialMonth(slot.unknownDays).join(' ')] : [text];
  });
  return [slotName(slot), ...(slot.isNow ? [PERIOD_COPY[slot.period].now] : []), ...kinds].join(', ');
}

/** 말풍선 · 고른 줄 첫 줄: '12월 10일 수요일'(오늘이면 ' · 오늘') · '10월'(이번 달이면 ' · 오늘까지') */
export function slotTitle(slot: SlotView): string {
  return slot.isNow ? `${slotName(slot)} · ${PERIOD_COPY[slot.period].now}` : slotName(slot);
}

/** 고른 줄 둘째 줄 조각: '기여 12회' · '기록글 1개' · '댓글 2개' — 말풍선 · 열 이름과 같은 글자. 오늘 뒤는 '아직 오지 않은 날' */
export function slotCounts(slot: SlotView): string[] {
  return slot.isFuture ? [ACTIVITY_COPY.future] : ACTIVITY_KINDS.map((k) => slotKindText(k.key, slot));
}

/** 그래프의 자리 수 — 주는 7, 올해는 늘 열두 자리에 이번 달까지만 그린다(달이 바뀌어도 막대 폭 · 자리가 그대로, 16-12 ②) */
export const columnCount = (view: Pick<ActivityView, 'period' | 'slots'>) => (view.period === 'THIS_YEAR' ? 12 : view.slots.length);

/**
 * 손가락 자리에서 가장 가까운 칸 (문지르기 · 누르기). x는 열 자리 왼쪽 끝에서 잰 px, columns는 자리 수.
 * 왼쪽 밖은 첫 칸, 오른쪽 밖과 아직 오지 않은 날 · 달은 오늘 · 이번 달(lastIndex)에 붙는다
 */
export function slotIndexAt(x: number, width: number, gap: number, columns: number, lastIndex: number): number {
  if (width <= 0 || columns <= 0) return lastIndex;
  // 열 가운데 = (i + 0.5) × (열 + 간격) - 간격 / 2
  const nearest = Math.round((x + gap / 2) / ((width + gap) / columns) - 0.5);
  return Math.max(0, Math.min(lastIndex, nearest));
}

/**
 * 화면 읽기 요약 (28-6 · 28-15 ⑥). 모두 0이면 0건 문장. 기여를 모르면 'GitHub 기여 N회,' 자리를 'GitHub 기여는 불러오지 못했어요.'로 바꾸고
 * '가장 많은 날 · 달'은 기록글 · 댓글로 정한다(합이 0이면 문장을 붙이지 않는다). 1월에는 달이 하나뿐이라 '가장 많은 달'이 없다.
 * - 이번 주: '12월 7일 월요일부터 12월 13일 일요일까지 …'
 * - 올해: '1월 1일부터 오늘까지 …'
 */
export function summarySentence(log: Pick<ActivityLogInput, 'from' | 'to'>, view: ActivityView): string {
  if (view.empty) return PERIOD_COPY[view.period].empty;
  const week = view.period === 'THIS_WEEK';
  const range = week ? `${longDate(log.from)}부터 ${longDate(log.to)}까지` : `${formatMonthDay(log.from)}부터 오늘까지`;
  const rest = `기록글 ${totalText('record', view.totals.record)}, 댓글 ${totalText('comment', view.totals.comment)}.`;
  const counts =
    view.totals.contribution === null
      ? `${ACTIVITY_COPY.contributionFailed} ${rest}`
      : `GitHub 기여 ${totalText('contribution', view.totals.contribution)}, ${rest}`;
  const busiest = view.slots.length > 1 ? busiestSlot(view) : null;
  return busiest ? `${range} ${counts} 가장 많은 ${week ? '날' : '달'}은 ${slotName(busiest)}이에요.` : `${range} ${counts}`;
}

/** 세 종류 합이 가장 큰 칸 (같으면 앞선 칸, 28-6). 모르는 기여는 더하지 않는다 */
export function busiestSlot(view: ActivityView): SlotView | null {
  let best: { slot: SlotView; total: number } | null = null;
  for (const slot of view.slots) {
    const total = (slot.values.contribution ?? 0) + (slot.values.record ?? 0) + (slot.values.comment ?? 0);
    if (total > 0 && (!best || total > best.total)) best = { slot, total };
  }
  return best?.slot ?? null;
}

/** 눈금: 주 = 요일 7개 · 올해 = '1월' ~ 이번 달. 좁으면(short) 첫 달만 '월'을 붙인다 — '1월' '2' … (16-12 ②) */
export function tickLabels(view: Pick<ActivityView, 'slots'>, short = false): string[] {
  return view.slots.map((d, i) => {
    if (d.period === 'THIS_WEEK') return weekdayLabel(d.key);
    return short && i > 0 ? String(monthNumber(d.key)) : monthName(d.key);
  });
}

/** 이번 달 테두리의 좌우 안쪽 여백(양쪽 8) + 옆 눈금과의 틈(2) */
const MONTH_TICK_ROOM = 10;

/**
 * 달 눈금을 숫자만 쓸지 — 창 폭이 아니라 실제 그래프 폭으로 정한다: 한 자리가 '12월'(700) 폭 + 10보다 좁으면 숫자만.
 * 아직 재지 못했으면(0) 모두 '월'
 */
export function monthTicksShort(plotWidth: number, gap: number, labelWidth: number): boolean {
  if (plotWidth <= 0 || labelWidth <= 0) return false;
  return (plotWidth + gap) / 12 < labelWidth + MONTH_TICK_ROOM;
}

/** [자세히] 표 첫 칸: '12/10 수'(33절 W3) · '12월' */
export const detailSlotText = (slot: SlotView) => (slot.period === 'THIS_WEEK' ? formatMDW(slot.key) : monthName(slot.key));
