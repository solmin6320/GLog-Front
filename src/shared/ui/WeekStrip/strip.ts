import { formatMonthDay } from '@/shared/lib/format';
import { weekdayLabel } from '@/shared/lib/kst';

/** DayActivity 모양 그대로 */
export type StripDay = {
  date: string;
  grassLevel?: number | null;
  grassCount?: number | null;
  /**
   * 그날 잔디를 모른다(지난 주 grassAvailable=false 등). 기여 없음(--h0)과 다르게 "잔디 못 불러옴" 칸으로 그린다
   * (QA 1-5 · 9절 ③, design-a visual 6-1절 · design-b flow-copy 1-5절). 판정 결과가 있는 주에는 주지 않는다.
   */
  grassUnknown?: boolean;
  hasRecord: boolean;
  recordCount?: number | null;
  verified: boolean;
  isToday: boolean;
  isFuture: boolean;
};

const clampLevel = (n: number) => Math.max(0, Math.min(4, Math.round(n)));

/** 칸 색 단계. 단계를 모르는 지난 주(null)인데 잔디가 있으면 fallbackLevel(M-17). */
export function levelOf(d: StripDay, fallbackLevel: number): number {
  if (d.isFuture) return 0;
  if (d.grassLevel != null) return clampLevel(d.grassLevel);
  if ((d.grassCount ?? 0) > 0) return clampLevel(fallbackLevel);
  return 0;
}

/** "9월 29일 화요일, 기여 1회, 기록글 1개, 인증됨" */
export function stripDayText(d: StripDay): string {
  const date = `${formatMonthDay(d.date)} ${weekdayLabel(d.date)}요일`;
  if (d.isFuture) return `${date}, 아직 오지 않은 날`;
  const parts = [date];
  if (d.isToday) parts.push('오늘');
  if (d.grassUnknown) parts.push('잔디 못 불러옴');
  else if (d.grassCount != null && d.grassCount > 0) parts.push(`기여 ${d.grassCount}회`);
  // 하루의 양은 "기여"로 말한다 — 수를 알면 "기여 N회", 단계만 알면(지난 주) "기여 있음", 없으면 "기여 없음" (QA 3-3)
  else if (d.grassLevel != null && d.grassLevel > 0) parts.push('기여 있음');
  else parts.push('기여 없음');
  if (d.hasRecord) parts.push(d.recordCount ? `기록글 ${d.recordCount}개` : '기록글 있음');
  else parts.push('기록글 없음');
  // 잔디를 모르면 기록글 없는 날의 인증 여부도 알 수 없다 (design-b flow-copy 1-5절)
  parts.push(d.verified ? '인증됨' : d.grassUnknown ? '인증 알 수 없음' : '인증 안 됨');
  return parts.join(', ');
}
