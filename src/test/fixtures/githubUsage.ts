import { addDays } from '@/shared/lib/kst';

/** 서버 adminGitHubUsage의 한 시간. 수 하나만 주면 몫에서 쓴 수이고 GraphQL은 그만큼, REST는 0이다 */
export type UsageHourFx = number | { b?: number; g?: number; r?: number } | null;

/**
 * 서버 응답 모양 — 지금부터 거꾸로 168시간, 최신 순, 오프셋 없는 KST 시각. null인 시간(기록 없음)은 빠진다.
 * set의 열쇠는 'MM-DD HH'(예: '01-01 21'). 적지 않은 시간은 rest
 */
export function usageFx({
  now = '2027-01-02T15',
  budget = 3000,
  rest = 10,
  set = {},
}: { now?: string; budget?: number; rest?: UsageHourFx; set?: Record<string, UsageHourFx> } = {}) {
  const [today = '', nowHour = '0'] = now.split('T');
  const hours = [];
  for (let i = 0; i < 168; i += 1) {
    const at = Number(nowHour) - i;
    const date = addDays(today, Math.floor(at / 24));
    const hh = String(((at % 24) + 24) % 24).padStart(2, '0');
    const key = `${date.slice(5)} ${hh}`;
    const v = key in set ? set[key]! : rest;
    if (v === null) continue;
    const { b = 0, g = b, r = 0 } = typeof v === 'number' ? { b: v } : v;
    hours.push({ hour: `${date}T${hh}:00:00`, budgetCalls: b, graphqlCalls: g, restCalls: r });
  }
  return { hourlyBudget: budget, hours };
}

/** 'MM-DD'의 from ~ to시를 모두 v로 */
export const hoursOf = (day: string, from: number, to: number, v: UsageHourFx): Record<string, UsageHourFx> =>
  Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [`${day} ${String(from + i).padStart(2, '0')}`, v]));
