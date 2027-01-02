import { addDays, kstPartsOf, weekdayLabel, type DateString, type DateTimeString } from '@/shared/lib/kst';
import { formatMDW, formatMonthDay, hourLabel } from '@/shared/lib/format';

/**
 * 관리자 대시보드의 GitHub 호출 기록 (AD-01, 흐름문구 51절 · 기능명세서 9장, 사용자 결정 2027-01-02 '날마다 한 줄').
 * 서버는 최근 168시간을 주고 여기서 오늘을 낀 달력 7일(KST)로 묶는다. 몫은 한 시간마다 새로 세므로 하루 합계가 아니라
 * 가장 많이 쓴 한 시간을 본다. '오늘' · '이번 시간'은 서버가 준 가장 최근 시간으로 정한다 — 브라우저 시계를 쓰지 않는다.
 */

export type UsageHourInput = { hour: string; budgetCalls: number; graphqlCalls: number; restCalls: number };
export type UsageInput = { hourlyBudget: number; hours: readonly UsageHourInput[] };

/** 넉넉함 · 빠듯함(남은 몫 40% 미만) · 다 씀. 서버가 갱신 간격을 늘리고 쉬는 경계와 같다 (기능명세서 5장) */
export type UsageLevel = 'ok' | 'warn' | 'full';

const DAYS = 7;
const HOURS = 24;
/** 남은 몫이 이 비율(%)보다 적으면 빠듯함 */
const WARN_PERCENT = 40;
/** 기록 없는 시간이 이만큼 이어져야 '기록 없음' 글자가 칸에 들어간다. 짧으면 '—' (시각규격 41-5) */
const NONE_LABEL_MIN = 5;

/** 서버와 같은 식: (몫 − 쓴 수) × 100 < 몫 × 40. 몫이 0이면 상태가 없다 */
export function usageLevel(used: number, budget: number): UsageLevel | null {
  if (budget <= 0) return null;
  if (used >= budget) return 'full';
  return (budget - used) * 100 < budget * WARN_PERCENT ? 'warn' : 'ok';
}

/** 기록이 있는 한 시간 */
export type UsageSlot = {
  date: DateString;
  /** KST 0 ~ 23 */
  hour: number;
  budgetCalls: number;
  graphqlCalls: number;
  restCalls: number;
  /** 견주는 수 — 몫에서 쓴 수. 몫이 0이면 실제로 부른 수(GraphQL + REST) */
  value: number;
  level: UsageLevel | null;
};

/** 하루 24칸을 왼쪽부터. 기록 없음 · 아직 오지 않은 시간은 이어진 만큼 한 칸으로 붙인다 */
export type UsageCell =
  | { kind: 'slot'; hour: number; /** day.slots에서의 자리 */ index: number }
  | { kind: 'none'; hour: number; length: number }
  | { kind: 'future'; hour: number; length: number };

export type UsageDay = {
  date: DateString;
  isToday: boolean;
  /** 기록이 있는 시간, 이른 시간부터 */
  slots: UsageSlot[];
  cells: UsageCell[];
  /** 그날 가장 많이 쓴 시간(같으면 이른 시간). 기록이 하나도 없으면 null */
  peak: UsageSlot | null;
};

export type UsageView = {
  /** 0이면 배지 · 비율 · 알림 · 기준선이 없다 */
  budget: number;
  /** 막대가 끝까지 차는 수 — 몫. 몫이 0이면 7일에서 가장 많은 수(적어도 1) */
  scale: number;
  /** 이번 시간. 응답이 비었을 때만 null */
  current: UsageSlot | null;
  /** 7일 중 가장 많이 쓴 시간(같으면 최근 날, 같은 날이면 이른 시간). 응답이 비었을 때만 null */
  peak: UsageSlot | null;
  /** 오늘부터 거꾸로 7일 */
  days: UsageDay[];
  /** 7일에서 기록이 없는 시간 수 */
  missingHours: number;
};

/** 앞에 있는 것을 먼저 고른다 */
const busiest = (slots: readonly UsageSlot[]) => slots.reduce<UsageSlot | null>((best, s) => (best === null || s.value > best.value ? s : best), null);

function toDay(date: DateString, byHour: ReadonlyMap<number, UsageSlot> | undefined, lastHour: number): UsageDay {
  const slots: UsageSlot[] = [];
  const cells: UsageCell[] = [];
  for (let hour = 0; hour < HOURS; hour += 1) {
    const slot = byHour?.get(hour);
    if (slot) {
      cells.push({ kind: 'slot', hour, index: slots.length });
      slots.push(slot);
      continue;
    }
    const kind = hour > lastHour ? 'future' : 'none';
    const before = cells.at(-1);
    if (before && before.kind === kind) before.length += 1;
    else cells.push({ kind, hour, length: 1 });
  }
  return { date, isToday: lastHour < HOURS, slots, cells, peak: busiest(slots) };
}

/** now는 응답이 비었을 때만 쓴다 — 서버는 답하기 전에 이번 시간을 적으므로 보통은 비지 않는다 (흐름문구 51-6) */
export function toUsageView({ hourlyBudget, hours }: UsageInput, now: DateTimeString): UsageView {
  const byDay = new Map<DateString, Map<number, UsageSlot>>();
  let current: UsageSlot | null = null;
  for (const h of hours) {
    const { date, hour } = kstPartsOf(h.hour);
    const value = hourlyBudget > 0 ? h.budgetCalls : h.graphqlCalls + h.restCalls;
    const slot: UsageSlot = { date, hour, budgetCalls: h.budgetCalls, graphqlCalls: h.graphqlCalls, restCalls: h.restCalls, value, level: usageLevel(value, hourlyBudget) };
    if (!byDay.has(date)) byDay.set(date, new Map());
    byDay.get(date)!.set(hour, slot);
    if (!current || date > current.date || (date === current.date && hour > current.hour)) current = slot;
  }
  const { date: today, hour: nowHour } = current ?? kstPartsOf(now);
  // 168시간은 날짜로 8일에 걸친다. 맨 앞의 덜 찬 하루는 숫자와 알림 모두에서 뺀다
  const days = Array.from({ length: DAYS }, (_, i) => toDay(addDays(today, -i), byDay.get(addDays(today, -i)), i === 0 ? nowHour : HOURS));
  const peak = busiest(days.flatMap((d) => (d.peak ? [d.peak] : [])));
  const missingHours = days.reduce((n, d) => n + d.cells.reduce((m, c) => m + (c.kind === 'none' ? c.length : 0), 0), 0);
  return { budget: hourlyBudget, scale: hourlyBudget > 0 ? hourlyBudget : Math.max(1, peak?.value ?? 0), current, peak, days, missingHours };
}

/** 막대 길이 0 ~ 1. 몫을 넘은 시간은 끝에서 멈춘다 */
export const usageRatio = (value: number, view: Pick<UsageView, 'scale'>) => Math.min(1, value / view.scale);

/** 그래프의 가로선: 몫(위 끝)과 넉넉함의 끝(40% 남는 수). 몫이 0이면 가장 많은 수 하나이고, 그것도 0이면 견줄 것이 없어 선이 없다 */
export function usageLines({ budget, scale, peak }: Pick<UsageView, 'budget' | 'scale' | 'peak'>): { value: number; ratio: number }[] {
  const top = { value: scale, ratio: 1 };
  if (budget <= 0) return peak && peak.value > 0 ? [top] : [];
  const value = Math.floor((budget * (100 - WARN_PERCENT)) / 100);
  return [top, { value, ratio: value / budget }];
}

/** 그래프 폭에서 가장 가까운 기록 있는 시간의 자리(day.slots) — 기록 없음 · 오지 않은 시간은 건너뛴다. 거리가 같으면 이른 시간 */
export function usageIndexAt(x: number, width: number, slots: readonly Pick<UsageSlot, 'hour'>[]): number {
  if (width <= 0) return Math.max(0, slots.length - 1);
  const at = (x / width) * HOURS - 0.5;
  let best = 0;
  slots.forEach((s, i) => {
    if (Math.abs(s.hour - at) < Math.abs(slots[best]!.hour - at)) best = i;
  });
  return best;
}

/* ---------- 글 ---------- */

const num = (n: number) => n.toLocaleString('ko-KR');
const times = (n: number) => `${num(n)}번`;
const hourText = (hour: number) => hourLabel(hour % HOURS, 0);

/** '오후 9시 ~ 10시' · 앞뒤의 오전 · 오후가 다르면 둘 다: '오전 11시 ~ 오후 12시' · '오후 11시 ~ 오전 0시' */
export function hourRangeText(hour: number): string {
  const from = hourText(hour);
  const to = hourText(hour + 1);
  return from.slice(0, 2) === to.slice(0, 2) ? `${from} ~ ${to.slice(3)}` : `${from} ~ ${to}`;
}

/** '1월 1일 금요일' */
const longDate = (date: DateString) => `${formatMonthDay(date)} ${weekdayLabel(date)}요일`;

export const USAGE_LEVEL_LABEL: Record<UsageLevel, string> = { ok: '넉넉함', warn: '빠듯함', full: '다 씀' };

export const USAGE_COPY = {
  title: 'GitHub 호출 기록',
  period: '최근 7일',
  today: '오늘',
  none: '기록 없음',
  pickGroup: '고른 시간',
  prev: '이전 시간',
  next: '다음 시간',
  chartHint: '왼쪽 · 오른쪽 화살표로 시간을 옮겨요.',
  failed: 'GitHub 호출 기록을 불러오지 못했어요.',
  retry: '다시 시도',
  goToRecord: '기록 보기',
} as const;

/** 몫이 0이면 '쓴'이 아니라 '부른' */
export function usageLabels({ budget }: Pick<UsageView, 'budget'>) {
  const on = budget > 0;
  return {
    current: on ? '이번 시간에 쓴 몫' : '이번 시간에 부른 수',
    peak: on ? '최근 7일 중 가장 많이 쓴 시간' : '최근 7일 중 가장 많이 부른 시간',
    days: on ? '날마다 가장 많이 쓴 시간' : '날마다 가장 많이 부른 시간',
    unit: on ? `/ ${times(budget)}` : '번',
    about: on
      ? [
          '몫은 서버가 잔디와 프로필, 레포를 새로 받으려고 한 시간에 GitHub를 부를 수 있는 횟수예요.',
          '다 쓰면 다음 시간까지 자동 갱신과 [새로고침]을 쉬어요.',
          '아침 일괄 갱신과 월요일 판정은 쉬지 않아요.',
        ]
      : ['지금은 몫이 0이라 자동 갱신과 [새로고침]을 꺼 둔 상태예요.', '실제로 부른 수만 보여요.'],
  };
}

/** 큰 숫자. 응답이 비었으면 '—' */
export const usageNumber = (n: number | undefined) => (n === undefined ? '—' : num(n));

/** 첫째 숫자 아래 */
export function currentText({ current, budget }: Pick<UsageView, 'current' | 'budget'>): string {
  if (!current) return USAGE_COPY.none;
  const range = hourRangeText(current.hour);
  if (current.level === null) return range;
  if (current.level === 'full') return `${range}. ${hourText(current.hour + 1)}까지 자동 갱신과 [새로고침]을 쉬어요.`;
  if (current.level === 'warn') return `${range}. 몫을 아끼려고 잔디를 새로 받는 간격을 늘렸어요.`;
  return `${range}. ${times(budget - current.value)} 남았어요.`;
}

/** 둘째 숫자 아래 */
export function peakText({ peak, budget }: Pick<UsageView, 'peak' | 'budget'>): string {
  if (!peak) return USAGE_COPY.none;
  if (peak.value === 0) return `최근 7일에 ${budget > 0 ? '쓴' : '부른'} 시간이 없어요.`;
  return slotTitleText(peak);
}

/** '1월 1일 금요일 오후 9시 ~ 10시' */
const slotTitleText = (s: UsageSlot) => `${longDate(s.date)} ${hourRangeText(s.hour)}`;

/** 날 줄: '1/2 토' · '오후 3시' · '476번'. 0번인 날은 시간을 비운다 */
export const dayText = (day: UsageDay) => formatMDW(day.date);
export const dayPeakTexts = (peak: UsageSlot) => ({ hour: peak.value > 0 ? hourText(peak.hour) : '', count: times(peak.value) });

/** '1월 1일 금요일, 한 시간마다' */
export const chartTitle = (day: UsageDay) => `${longDate(day.date)}, 한 시간마다`;

/** 고른 시간 둘째 줄: '몫에서 1,240번'(몫이 0이면 null) · 'GraphQL 1,116번 · REST 174번' */
export function slotCounts(slot: UsageSlot): { budget: string | null; calls: string } {
  return { budget: slot.level === null ? null : `몫에서 ${times(slot.budgetCalls)}`, calls: `GraphQL ${times(slot.graphqlCalls)} · REST ${times(slot.restCalls)}` };
}

/** 막대 읽기 이름 */
export function slotSentence(slot: UsageSlot): string {
  const { budget, calls } = slotCounts(slot);
  return `${slotTitleText(slot)}, ${budget ? `${budget} · ` : ''}${calls}`;
}

/** 그래프 눈금 — 여섯 시간마다 */
export const USAGE_TICKS = [0, 6, 12, 18].map(hourText);

/** 기록 없음 칸에 보이는 글자 */
export const noneText = (length: number) => (length >= NONE_LABEL_MIN ? USAGE_COPY.none : '—');

/** 아래 안내 */
export function usageNotes({ budget, missingHours }: Pick<UsageView, 'budget' | 'missingHours'>): string[] {
  const calls =
    budget > 0
      ? 'GraphQL과 REST는 실제로 부른 수예요. 몫에 들지 않는 아침 일괄 갱신과 월요일 판정도 들어 있어서 몫에서 쓴 수보다 많을 수 있어요.'
      : 'GraphQL과 REST는 실제로 부른 수예요. 아침 일괄 갱신과 월요일 판정도 들어 있어요.';
  return missingHours > 0 ? [`기록이 없는 시간이 ${missingHours}시간 있어요. 기록을 시작하기 전이거나 서버가 꺼져 있던 때예요.`, calls] : [calls];
}

/** 위쪽 알림 — 굵은 첫 문장과 이어지는 문장 */
export type UsageNotice = { lead: string; rest: string | null };

/** 위에서부터 먼저 맞는 것 하나 (흐름문구 51-1): 지금 다 씀 → 지금 빠듯함 → 7일에 다 씀 → 7일에 빠듯했음. 넉넉하거나 몫이 0이면 null */
export function usageNotice({ budget, current, peak, days }: UsageView): UsageNotice | null {
  if (!current || !peak) return null;
  if (current.level === 'full') {
    return { lead: '이번 시간의 GitHub 호출 몫을 다 썼어요.', rest: `${hourText(current.hour + 1)}까지 자동 갱신과 [새로고침]을 쉬어요.` };
  }
  if (current.level === 'warn') {
    return { lead: 'GitHub 호출 몫이 빠듯해요.', rest: `이번 시간에 ${times(budget)} 중 ${times(current.value)}을 썼어요.` };
  }
  const count = (level: UsageLevel) => days.reduce((n, d) => n + d.slots.filter((s) => s.level === level).length, 0);
  const full = count('full');
  if (full > 0) return { lead: `최근 7일에 GitHub 호출 몫을 다 쓴 시간이 ${full}번 있었어요.`, rest: null };
  const warn = count('warn');
  if (warn > 0) {
    return { lead: `최근 7일에 GitHub 호출 몫이 빠듯한 시간이 ${warn}번 있었어요.`, rest: `가장 많을 때 ${times(budget)} 중 ${times(peak.value)}을 썼어요.` };
  }
  return null;
}
