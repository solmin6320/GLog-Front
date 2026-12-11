/**
 * 주간 표시용 산술 (요구사항 5-1 · A2 2-2 B표 · 2-4). 판정은 서버가 한다 — 여기서는 문구만 고른다.
 * 잔디를 필수 조건처럼 쓰지 않는다: "{n}일 더 인증하면"(○) / "잔디 {n}칸 더"(✕) (A2 2-6).
 */

/** 통과까지 남은 인증일 max(0, needed − v) */
export function daysLeftToPass(verifiedDays: number | null | undefined, needed = 3): number {
  return Math.max(0, needed - (verifiedDays ?? 0));
}

type LiveInput = { status: string; verifiedDaysNeeded: number; recordsNeeded: number };

/**
 * 이번 주 진행 안내 (CM-01 ③ · AC-01 ④).
 * CONDITION_MET · NOT_YET(인증일 · 기록글 부족 조합) · EXEMPT. EXCLUDED와 모르는 값은 null(③ 숨김, 배너가 대신한다).
 */
export function liveProgressText(live: LiveInput | null): string | null {
  if (!live) return null;
  switch (live.status) {
    case 'CONDITION_MET':
      return '이번 주 조건을 채웠어요. 월요일 판정에서 확정돼요.';
    case 'NOT_YET': {
      const days = Math.max(0, live.verifiedDaysNeeded);
      const records = Math.max(0, live.recordsNeeded);
      if (days > 0 && records > 0) return `아직 통과 전이에요. ${days}일 더 인증하고 기록글 ${records}개를 쓰면 통과!`;
      if (days > 0) return `아직 통과 전이에요. ${days}일 더 인증하면 통과!`;
      if (records > 0) return `기록글 ${records}개를 쓰면 통과!`;
      return '아직 통과 전이에요.';
    }
    case 'EXEMPT':
      return '이번 주는 면제예요.';
    default:
      return null;
  }
}

/** E-41 "다음 차감까지 n주 남았어요." — 서버가 null을 주면(벌칙 대상 · 경고 0) 숨긴다 */
/** 경고 0회 문장 — 홈 · 내 경고 · 프로필이 같은 문장을 쓴다 (동일성 ①, design-b flow-copy 12절 C12 6c50b72) */
export const NO_WARNING_TEXT = '받은 경고가 없어요. 잘하고 있어요.';

export function deductionText(weeksUntilDeduction: number | null | undefined): string | null {
  if (weeksUntilDeduction == null || weeksUntilDeduction <= 0) return null;
  return `다음 차감까지 ${weeksUntilDeduction}주 남았어요.`;
}

/** 지난 판정 한 행 (AC-01 ⑤) — 묶기에 필요한 값만 */
export type JudgmentRowInput = {
  id: string;
  weekStart: string;
  status: string;
  skipReason?: string | null;
  verifiedDays?: number | null;
  recordCount?: number | null;
  corrected?: boolean | null;
};

/** 묶음 행. weeks는 원래 행(최신 주가 먼저), firstWeekStart는 가장 오래된 주의 월요일 */
export type JudgmentGroup<R extends JudgmentRowInput> = { key: string; weeks: R[]; firstWeekStart: string; lastWeekStart: string };

const GROUPABLE = new Set(['EXCLUDED', 'EXEMPT']);

function canGroup(r: JudgmentRowInput): boolean {
  return GROUPABLE.has(r.status) && r.verifiedDays == null && r.recordCount == null && !r.corrected;
}

function weekBefore(weekStart: string): string {
  const t = Date.parse(`${weekStart}T00:00:00Z`) - 7 * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/**
 * 이어진 같은 제외 · 면제 주를 한 행으로 묶는다 (QA 2026-12-05 2-2, 사용자 결정 Q5 = A · flow-copy 2-2).
 * 조건(모두 참): 주차가 끊기지 않음 · 같은 status · 같은 skipReason · 인증일 · 기록글 둘 다 null · 정정 없음.
 * 통과 · 미달 · 확인 중은 주마다 값 · 의미가 달라 묶지 않는다. rows는 서버 순서(최신 주 먼저)라고 본다.
 * 페이지를 더 불러와 이어 붙인 목록에 다시 쓰면, 다음 쪽 첫 행이 앞 묶음과 이어질 때 함께 묶인다.
 */
export function groupJudgmentWeeks<R extends JudgmentRowInput>(rows: readonly R[]): JudgmentGroup<R>[] {
  const groups: JudgmentGroup<R>[] = [];
  for (const r of rows) {
    const last = groups.at(-1);
    const prev = last?.weeks.at(-1);
    if (
      last &&
      prev &&
      canGroup(prev) &&
      canGroup(r) &&
      r.status === prev.status &&
      (r.skipReason ?? null) === (prev.skipReason ?? null) &&
      r.weekStart === weekBefore(prev.weekStart)
    ) {
      last.weeks.push(r);
      last.firstWeekStart = r.weekStart;
      continue;
    }
    groups.push({ key: r.id, weeks: [r], firstWeekStart: r.weekStart, lastWeekStart: r.weekStart });
  }
  return groups;
}
