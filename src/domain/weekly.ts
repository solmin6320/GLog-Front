import { toBadge } from './badges';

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
  return liveProgressSentences(live)?.join(' ') ?? null;
}

/**
 * liveProgressText를 문장 단위로 (시각규격 16-6 '문장 단위 줄바꿈'). 홈 결론이 문장마다 `.sent`로 감싸 넘치면 문장째 다음 줄로 보낸다.
 * 마침표로 자르지 않고 문장을 따로 둔다('10/8(목).' 같은 글자에서 틀리지 않게)
 */
export function liveProgressSentences(live: LiveInput | null): readonly string[] | null {
  if (!live) return null;
  switch (live.status) {
    case 'CONDITION_MET':
      return ['이번 주 조건을 채웠어요.', '월요일 판정에서 확정돼요.'];
    case 'NOT_YET': {
      const days = Math.max(0, live.verifiedDaysNeeded);
      const records = Math.max(0, live.recordsNeeded);
      if (days > 0 && records > 0) return ['아직 통과 전이에요.', `${days}일 더 인증하고 기록글 ${records}개를 쓰면 통과!`];
      if (days > 0) return ['아직 통과 전이에요.', `${days}일 더 인증하면 통과!`];
      if (records > 0) return [`기록글 ${records}개를 쓰면 통과!`];
      return ['아직 통과 전이에요.'];
    }
    case 'EXEMPT':
      return ['이번 주는 면제예요.'];
    default:
      return null;
  }
}

/**
 * 잔디를 몰라 이번 주 결론을 낼 수 없는가 (흐름문구 42-2 P-U1 = A, PM 판단 2026-12-22). 홈 · 주간 활동이 함께 쓴다(동일성 ①).
 * 인증일이 null이면 며칠 남았는지 알 수 없다 — 남은 날 수(verifiedDaysNeeded)는 null을 0일로 본 값이라 문장에 쓰지 않고, 배너만 까닭을 말한다.
 * 면제 주 · 판정 제외 주의 결론 규칙은 그대로다(false)
 */
export function isConclusionUnknown(week: { verifiedDays?: number | null; live?: { status: string } | null }): boolean {
  const status = week.live?.status;
  return week.verifiedDays == null && (status === 'NOT_YET' || status === 'CONDITION_MET');
}

/** E-41 "다음 차감까지 n주 남았어요." — 서버가 null을 주면(벌칙 대상 · 경고 0) 숨긴다 */
/** 경고 0회 문장 — 홈 · 내 경고 · 프로필이 같은 문장을 쓴다 (동일성 ①, design-b flow-copy 12절 C12 6c50b72) */
export const NO_WARNING_TEXT = '받은 경고가 없어요. 잘하고 있어요.';

export function deductionText(weeksUntilDeduction: number | null | undefined): string | null {
  if (weeksUntilDeduction == null || weeksUntilDeduction <= 0) return null;
  return `다음 차감까지 ${weeksUntilDeduction}주 남았어요.`;
}

/**
 * 인증일 · 기록글이 비어 있는 미달 주의 각주 (흐름문구 25-5 W8). 주간 활동 지난 판정 · 프로필 주간 판정 이력이 같은 문장을 쓴다(동일성 ①).
 * 내 경고 이력은 칸 이름('사유')에 맞춘 문장이다(activity/copy.ts WARNINGS_COPY.failUnloadedNote, 사용자 결정 2026-12-12).
 * 원인(아이디 변경 · 재로그인 안 함)은 쓰지 않는다 — 사용자 탓 금지. 관리자 표 문장은 admin/dashboard/model.ts COPY.failUnloadedNote.
 * 문장마다 하나씩 — 문장 단위 줄바꿈 (시각규격 16-6)
 */
export const FAIL_UNLOADED_NOTE = ["인증일이 '—'인 미달 주는 잔디를 끝내 불러오지 못한 주예요.", '잘못된 결과라면 관리자에게 문의해 주세요.'] as const;

/**
 * 각주를 붙일 행인가: 미달 · 인증일 null · 정정 없음 (흐름문구 25-5).
 * 서버에서 이런 주는 아이디 불일치 보류가 조회 한도(62일)를 넘겨 미달로 확정한 주다(judgment.graphqls).
 * 정정으로 미달이 된 면제 주도 숫자가 비어 있을 수 있어 정정 행은 뺀다 — 정정 여부를 주지 않는 화면(프로필 · 경고 이력)은 corrected를 넘기지 않는다
 */
export function isUnloadedFail(r: { status: string; verifiedDays?: number | null; corrected?: boolean | null }): boolean {
  return r.status === 'FAIL' && r.verifiedDays == null && !r.corrected;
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

/** 결과 칸 배지 글자. 회원 화면 기준 — 묶는 행(제외 · 면제)은 맥락에 따라 글자가 바뀌지 않는다 */
const badgeLabel = (r: JudgmentRowInput) => toBadge({ kind: 'judgment', status: r.status, skipReason: r.skipReason, context: 'member' })?.label ?? r.status;

function weekBefore(weekStart: string): string {
  const t = Date.parse(`${weekStart}T00:00:00Z`) - 7 * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/**
 * 이어진 같은 제외 · 면제 주를 한 행으로 묶는다 (QA 2026-12-05 2-2, 사용자 결정 Q5 = A · flow-copy 2-2).
 * 조건(모두 참): 주차가 끊기지 않음 · 같은 결과 글자(배지 이름) · 인증일 · 기록글 둘 다 null · 정정 없음.
 * 같은 '면제'는 사유(면제 기간 · 개인 면제 · 기한 지남 LOOKUP_EXPIRED)가 달라도 한 행이다. 제외는 사유마다 글자가 달라(첫 참가 · 팀 없음 · 이용 정지 · 제외) 나뉜다 (흐름문구 25-4).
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
      badgeLabel(r) === badgeLabel(prev) &&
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
