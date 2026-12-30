/**
 * 대시보드 표시 규칙 (순수 함수). 판정 · 경고 계산은 서버 값만 쓴다 — 여기서는 라벨 · 문구 · 주차 목록만 만든다.
 */
import type {
  AdminDashboardCorrectionPreviewQueryQuery,
  AdminDashboardSummaryQueryQuery,
  AdminDashboardWeekQueryQuery,
  AdminJudgmentFilter,
  CorrectableJudgmentStatus,
  PenaltyChange,
} from '@/gql/graphql';
import { formatMD, formatWeekRange } from '@/shared/lib/format';
import { addDays } from '@/shared/lib/kst';
import type { AdminResultParam } from '@/shared/lib/paths';
import { WARNING_COMPARE_ON_HOLD } from '../warnings/model';

export type JudgmentRow = AdminDashboardWeekQueryQuery['adminJudgmentWeek']['rows']['nodes'][number];
export type HeldRow = AdminDashboardSummaryQueryQuery['heldJudgments'][number];
export type DashboardSummary = AdminDashboardSummaryQueryQuery['adminDashboardSummary'];
export type CorrectionPreview = AdminDashboardCorrectionPreviewQueryQuery['judgmentCorrectionPreview'];

/** 판정 목록 한 번에 20행 (E-57) */
export const JUDGMENT_PAGE_SIZE = 20;
/** ⑧ 전체 팀 한 쪽 (서버 adminTeams 20개) */
export const TEAMS_PAGE_SIZE = 20;
/** 주차 셀렉트: 이번 주 + 지난 12주 */
export const PAST_WEEK_OPTIONS = 12;
/** 정정 사유 최대 길이 (DB 1-14 VARCHAR(500), ACC-FIX-06) */
export const CORRECTION_REASON_MAX = 500;
/** ⑨ 보류 안내에 이름을 보여 주는 최대 수 */
export const HELD_NAMES_MAX = 5;

export const RESULT_FILTER: Record<AdminResultParam, AdminJudgmentFilter> = { all: 'ALL', fail: 'FAIL', hold: 'HOLD' };

export const RESULT_OPTIONS: { value: AdminResultParam; label: string }[] = [
  { value: 'all', label: '전체' },
  { value: 'fail', label: '미달만' },
  { value: 'hold', label: '보류만' },
];

/** 정정으로 만들 수 있는 결과 3종 (기능명세서 7장 — '제외' 없음, Q-05) */
const CORRECTABLE: readonly CorrectableJudgmentStatus[] = ['PASS', 'FAIL', 'EXEMPT'];

/**
 * 지금 결과에서 고를 수 있는 정정 결과. 같은 결과는 빼고, 제외(첫 참가 · 팀 없음 · 이용 정지)는 면제로만 바꾼다 —
 * 그 밖은 서버가 JUDGMENT_NOT_CORRECTABLE로 거절한다 (화면설계서 ②-0 정정 가드 · EX-AD01-03, 흐름문구 40-7)
 */
export function correctableTo(status: JudgmentRow['judgment']['status']): readonly CorrectableJudgmentStatus[] {
  return status === 'EXCLUDED' ? ['EXEMPT'] : CORRECTABLE.filter((s) => s !== status);
}

export const CORRECT_TO_LABEL: Record<CorrectableJudgmentStatus, string> = {
  PASS: '통과로 정정',
  FAIL: '미달로 정정',
  EXEMPT: '면제로 정정',
};

export const PENALTY_CHANGE_LABEL: Record<PenaltyChange, string> = { RELEASE: '해제', ENTER: '진입', NONE: '변화 없음' };

export const COPY = {
  /** AD-01 ⑩ 안내 (W-15) */
  previewHint: ['아직 아무것도 바뀌지 않았어요.', '아래 버튼을 눌러야 반영돼요.'],
  /** E-58 (M-14 해요체) */
  frozen: ['이미 벌칙을 이행한 주간이에요.', '기록만 고치고 경고 수는 그대로 둬요.'],
  /** E-50 (M-14 해요체) */
  released: '이 회원은 벌칙 대상에서 빠져요.',
  entered: '이 회원은 벌칙 대상이 돼요.',
  corrected: '정정했어요.',
  notCorrectable: '보류 중인 판정은 정정할 수 없어요.',
  notCorrectableNow: '이 판정은 지금 정정할 수 없어요.',
  /** E-32 관리자 문구 */
  heldApi: 'GitHub 응답 실패로 아직 판정하지 못했어요.',
  /** E-08 관리자 문구 (AD-01 ⑨) */
  heldIdentity: '본인이 다시 로그인해야 풀려요.',
  /** 5-4-9 */
  noTasks: '지금 처리할 일이 없어요.',
  emptyWeek: '이 주간의 판정 결과가 없어요.',
  emptyFiltered: '조건에 맞는 판정이 없어요.',
  /** AD-01 ④ 표 아래 — 누적 경고가 '보류'(서버 null)인 행이 있을 때만 (흐름문구 20-4) */
  warningOnHoldNote: '누적 경고 ‘보류’는 보류된 주가 풀린 뒤에 계산돼요.',
  /**
   * AD-01 ④ 표 아래 — 인증일이 '—'인(서버 null) 정정 없는 미달이 있을 때만 (흐름문구 25-5 W9).
   * 보류 사유 '본인 재로그인 필요'(⑥)와 같은 말로 잇는다
   */
  failUnloadedNote: "인증일이 '—'인 미달은 본인 재로그인을 기다리다 기한이 지난 주예요. 필요하면 [정정]으로 바꿀 수 있어요.",
  /** ⑧ 전체 팀 (흐름문구 25-2 ② W1 · W3 · W4) */
  teamsTitle: '전체 팀',
  emptyTeams: '아직 만든 팀이 없어요.',
  /** ⑧ 오류 — ① 처리 대기 요약 오류와 같은 꼴 (시각규격 10-7 7항 Q3 = A) */
  teamsFailed: '전체 팀을 불러오지 못했어요.',
  manageTeamLabel: (teamName: string) => `팀 관리: ${teamName}`,
} as const;

/**
 * E-49 (M-14 해요체): '경고가 3개에서 2개로 바뀌어요.' / 같으면 '경고 수는 2개 그대로예요.'
 * 보류(서버 onHold, 둘 다 null)면 비교하지 않는다는 문장 (흐름문구 20-4-2)
 */
export function warningChangeText(before: number | null, after: number | null): string {
  if (before === null || after === null) return WARNING_COMPARE_ON_HOLD;
  return before === after ? `경고 수는 ${after}개 그대로예요.` : `경고가 ${before}개에서 ${after}개로 바뀌어요.`;
}

export function penaltyChangeText(change: PenaltyChange): string | null {
  if (change === 'RELEASE') return COPY.released;
  if (change === 'ENTER') return COPY.entered;
  return null;
}

/** '9/21 ~ 9/27 (지난 주)' */
export function weekOptionLabel(weekStart: string, currentWeekStart: string): string {
  const range = formatWeekRange(weekStart);
  if (weekStart === currentWeekStart) return `${range} (이번 주)`;
  if (weekStart === addDays(currentWeekStart, -7)) return `${range} (지난 주)`;
  return range;
}

/** 이번 주 + 지난 12주(최신순). 범위 밖의 주(가장 최근 판정 주 · URL로 고른 주)는 끼워 넣는다. 미래 주는 뺀다 */
export function weekOptions(currentWeekStart: string, include: (string | null | undefined)[] = []): { value: string; label: string }[] {
  const weeks = new Set<string>();
  for (let i = 0; i <= PAST_WEEK_OPTIONS; i += 1) weeks.add(addDays(currentWeekStart, -7 * i));
  for (const w of include) if (w && w <= currentWeekStart) weeks.add(w);
  return [...weeks].sort((a, b) => b.localeCompare(a)).map((w) => ({ value: w, label: weekOptionLabel(w, currentWeekStart) }));
}

/** ⑤ 두 번째 카드 라벨 (M-07): 가장 최근 판정 주가 지난 주면 '지난 주 미달', 아니면 '9/14 주 미달' */
export function failKpiLabel(latestJudgedWeekStart: string | null | undefined, currentWeekStart: string): string {
  if (!latestJudgedWeekStart || latestJudgedWeekStart === addDays(currentWeekStart, -7)) return '지난 주 미달';
  return `${formatMD(latestJudgedWeekStart)} 주 미달`;
}

/**
 * 판정이 아직 없는 주의 안내 (5-4-9). 이번 주는 '다음 월요일 오전에 실행'.
 * 지난 주는 이번 주 월요일 오전에 판정하므로, 오늘이 그 월요일일 때만 '월요일 오전에 실행'이고(요일은 브라우저 시계 추정이라 '오늘'이라고 쓰지 않는다, QA 1-7) 화요일부터는 결과 없음이다.
 */
export function notExecutedText(weekStart: string, currentWeekStart: string, today: string): string {
  if (weekStart === currentWeekStart) return '이번 주 판정은 다음 월요일 오전에 실행돼요.';
  if (weekStart === addDays(currentWeekStart, -7) && today === currentWeekStart) return '지난 주 판정은 월요일 오전에 실행돼요.';
  return COPY.emptyWeek;
}

export type RerunScope = 'one' | 'all';
export type RerunToast = { tone: 'success' | 'info'; message: string };

/**
 * 보류 재시도 결과 토스트 (E-35, 흐름문구 20-6 · 시각규격 10-5 5항).
 * p = 이번에 확정된 수, h = 아직 보류인 수. p > 0이면 success, 아니면 info(실패가 아니라 '다시 봤지만 아직').
 * '다시 판정할 수 있는 보류가 없어요.'는 대상이 정말 없을 때(0, 0)만이다. 전부 오류는 bridge가 던져 오류 토스트가 된다
 */
export function rerunToast(p: number, h: number, scope: RerunScope): RerunToast {
  if (p > 0) return { tone: 'success', message: h > 0 ? `${p}명 처리했어요. ${h}명은 아직 보류예요.` : `${p}명 처리했어요.` };
  if (h > 0) {
    const still = scope === 'one' ? '아직 보류예요.' : `${h}명은 아직 보류예요.`;
    return { tone: 'info', message: `${still} 보류 목록에서 사유를 확인해 주세요.` };
  }
  return { tone: 'info', message: '다시 판정할 수 있는 보류가 없어요.' };
}

/** 인증일 · 기록글 칸 ('—' = 면제 · 제외 · 보류) */
export const daysText = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${n}일`);
export const recordsText = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${n}개`);
