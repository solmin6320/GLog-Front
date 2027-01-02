/**
 * AD-01 ②-3 면제 관리 표시 규칙 (순수 함수 · 문구). 경고 수 · 소급 여부는 서버 값만 그린다.
 */
import type {
  AdminExemptionsApprovalPreviewQueryQuery,
  AdminExemptionsPeriodPreviewQueryQuery,
  AdminExemptionsPeriodsQueryQuery,
  AdminExemptionsRequestsQueryQuery,
} from '@/gql/graphql';
import { toBadge } from '@/domain/badges';
import { formatWeekRange } from '@/shared/lib/format';
import { addDays, type DateString } from '@/shared/lib/kst';

export type PeriodRow = AdminExemptionsPeriodsQueryQuery['exemptionPeriods']['nodes'][number];
export type RequestRow = AdminExemptionsRequestsQueryQuery['personalExemptionRequests']['nodes'][number];
export type PeriodPreview = AdminExemptionsPeriodPreviewQueryQuery['exemptionPeriodPreview'];
export type ApprovalPreview = NonNullable<AdminExemptionsApprovalPreviewQueryQuery['personalExemptionApprovalPreview']>;

/** 면제 기간 사유 · 거절 사유 최대 길이 (schema ExemptionPeriodInput.reason · rejectPersonalExemption.reason) */
export const PERIOD_REASON_MAX = 200;
export const REJECT_REASON_MAX = 500;

export const COPY = {
  title: '면제 관리',
  pending: (n: number) => `대기 중인 요청 ${n}건`,
  register: '면제 기간 등록',

  periodsTitle: '전체 면제 기간',
  /** ACC-ADM-04 '전체 회원 적용' 안내 */
  periodsHint: '모든 회원에게 적용 · 주 단위',
  /** E-45 */
  retroNote: [
    '지난 주간을 등록하거나 지우면 그 주 이후 모든 주차의 연속 통과와 경고 차감이 다시 계산돼요.',
    '반영 전에 재계산 미리보기를 보여 드려요.',
  ],
  pastWeek: '지난 주간',

  requestsTitle: '개인 면제 요청',
  /** 기능명세서 7장 — 판정은 사람 단위라 모든 팀에 적용. ACC-ADM-07 — 팀 이름은 보이지 않는다 */
  requestsHint: '승인하면 그 회원이 속한 모든 팀에서 그 주 판정이 빠져요. 요청한 팀 이름은 표시하지 않아요.',
  /** E-44 */
  overlaps: '이 주간은 이미 면제 기간이에요. 따로 승인하지 않아도 돼요.',

  /** 5-4-9 · ACC-ADM-11 */
  emptyAll: '면제 기간과 대기 중인 요청이 없어요.',
  showHandled: '처리한 요청 보기',
  emptyPeriods: '등록된 면제 기간이 없어요.',
  emptyRequests: '대기 중인 요청이 없어요.',
  emptyApproved: '승인한 요청이 없어요.',
  emptyRejected: '거절한 요청이 없어요.',

  created: '등록했어요.',
  updated: '저장했어요.',
  deleted: '삭제했어요.',
  approved: '승인했어요.',
  rejected: '거절했어요.',
  duplicate: '이미 면제 기간으로 등록된 주간이에요.',
  gone: '이미 처리됐거나 없는 항목이에요.',

  /** 영향 미리보기형 (공통 요소) */
  previewFailed: '미리보기를 불러오지 못했어요.',
  createLead: ['판정이 끝난 주간이에요.', '그 주 이후 모든 주차의 연속 통과와 경고 차감이 다시 계산돼요.'],
  deleteLead: ['이 주의 판정이 면제 전 결과로 돌아가요.', '그 주 이후 모든 주차의 연속 통과와 경고 차감도 다시 계산돼요.'],
  moveLead: ['앞의 주는 면제 전 결과로 돌아가고, 새 주는 면제가 돼요.', '그 뒤 모든 주차의 연속 통과와 경고 차감도 다시 계산돼요.'],
  /** 옛 주에서는 아무도 바뀌지 않을 때 */
  moveNewOnlyLead: ['새 주는 면제가 돼요.', '그 뒤 모든 주차의 연속 통과와 경고 차감도 다시 계산돼요.'],
  /** 아직 끝나지 않은 주를 지울 때 */
  deletePlain: '삭제하면 이 주도 평소처럼 판정해요.',
  /** E-45 (M-14 해요체) */
  approveRetroLead: '이 회원의 이후 경고가 다시 계산돼요. 진행할까요?',
  affected: (n: number) => (n > 0 ? `판정이 바뀌는 회원 ${n}명` : '판정이 바뀌는 회원이 없어요.'),
  entersPenalty: (n: number) => `새로 벌칙 대상이 되는 회원이 ${n}명 있어요.`,
  moved: (n: number) => (n > 0 ? `경고 수나 벌칙 대상이 바뀌는 회원 ${n}명` : '경고 수나 벌칙 대상이 바뀌는 회원은 없어요.'),
  showRest: (n: number) => `경고가 그대로인 회원 ${n}명 보기`,
  hideRest: '접기',
  /** E-58 · E-59 */
  frozen: ['이미 벌칙을 이행한 주간이에요.', '기록만 고치고 경고 수는 그대로 둬요.'],
} as const;

/* ---------- 면제 기간 미리보기 ---------- */

type PeriodImpactRow = PeriodPreview['changes'][number];
type Judgment = PeriodImpactRow['judgments'][number];
const judgmentLabel = (status: Judgment['after']) => toBadge({ kind: 'judgment', status, context: 'admin' })?.label ?? status;

/** '면제 → 미달', 주가 둘이면 '9/7 ~ 9/13 면제 → 미달' */
export const judgmentChangeText = (j: Judgment, withWeek: boolean): string =>
  `${withWeek ? `${formatWeekRange(j.weekStart)} ` : ''}${judgmentLabel(j.before)} → ${judgmentLabel(j.after)}`;

/** '통과로 9명 · 미달로 3명'. 그 주에 바뀌는 회원이 없으면 null */
export function judgmentCounts(changes: readonly PeriodImpactRow[], weekStart: DateString): string | null {
  const after = changes.flatMap((c) => c.judgments.filter((j) => j.weekStart === weekStart).map((j) => j.after));
  const parts = (['PASS', 'FAIL', 'EXEMPT'] as const)
    .map((status) => ({ status, n: after.filter((x) => x === status).length }))
    .filter((x) => x.n > 0)
    .map((x) => `${judgmentLabel(x.status)}로 ${x.n}명`);
  return parts.length > 0 ? parts.join(' · ') : null;
}

/** '면제로 남는 회원 4명: 처음부터 면제 3명 · 개인 면제 1명'. 없으면 null */
export function keptText({ keptNotJudged, keptPersonal }: Pick<PeriodPreview, 'keptNotJudged' | 'keptPersonal'>): string | null {
  const total = keptNotJudged + keptPersonal;
  if (total === 0) return null;
  const parts = [keptNotJudged > 0 ? `처음부터 면제 ${keptNotJudged}명` : null, keptPersonal > 0 ? `개인 면제 ${keptPersonal}명` : null];
  return `면제로 남는 회원 ${total}명: ${parts.filter(Boolean).join(' · ')}`;
}

/** 보류 중인 주가 있으면 경고 수를 비교할 수 없다 */
const isUnknown = (c: PeriodImpactRow) => c.warningCountBefore === null || c.warningCountAfter === null;
const entersPenalty = (c: PeriodImpactRow) => c.penaltyChange === 'ENTER';

/**
 * 서버는 판정이 바뀌는 회원을 모두 준다. 경고 수나 벌칙 대상까지 바뀌는 회원(moved)만 세고, 비교할 수 없는 회원은 줄만 남긴다.
 * rows = 보일 줄(벌칙 대상 진입 → 서버 차례 → 보류), rest = 경고가 그대로인 회원
 */
export function splitImpacts(changes: readonly PeriodImpactRow[]) {
  const known = changes.filter((c) => !isUnknown(c));
  const isMoved = (c: PeriodImpactRow) => c.warningCountBefore !== c.warningCountAfter || c.penaltyChange !== 'NONE';
  const moved = known.filter(isMoved);
  const rows = [...moved.filter(entersPenalty), ...moved.filter((c) => !entersPenalty(c)), ...changes.filter(isUnknown)];
  return { movedCount: moved.length, enterCount: changes.filter(entersPenalty).length, rows, rest: known.filter((c) => !isMoved(c)) };
}

/** 고를 수 있는 주: 지난 8주 ~ 앞으로 16주 (월 ~ 일 단위만, ACC-ADM-04) */
export const WEEKS_BACK = 8;
export const WEEKS_AHEAD = 16;

/**
 * 주 선택지. 서버 clock의 이번 주 기준이다. 수정 중인 기간의 주가 범위 밖이어도 빠지지 않게 include로 넣는다.
 * '지난 주간' 표시는 안내일 뿐이고, 판정이 끝났는지(소급)는 미리보기의 isRetroactive가 정한다.
 */
export function weekOptions(currentWeekStart: DateString, include?: DateString): { value: string; label: string }[] {
  const weeks = new Set<string>();
  for (let i = -WEEKS_BACK; i <= WEEKS_AHEAD; i++) weeks.add(addDays(currentWeekStart, i * 7));
  if (include) weeks.add(include);
  return [...weeks].sort().map((w) => ({
    value: w,
    label: `${formatWeekRange(w)}${w === currentWeekStart ? ' (이번 주)' : w < currentWeekStart ? ` (${COPY.pastWeek})` : ''}`,
  }));
}

/** ACC-ADM-07 "{요청 팀장} → {대상 회원}" */
export function requestLine(r: Pick<RequestRow, 'requestedBy' | 'member'>): string {
  return `${r.requestedBy.nickname} → ${r.member.nickname}`;
}

/**
 * 면제 기간 · 개인 면제를 반영한 뒤 다시 부를 쿼리 (요구사항 S-8). 이 화면에 떠 있는 것만 적는다 —
 * 소급으로 바뀌는 대시보드 판정은 기본 정책(cache-and-network)이라 다시 열 때 새로 받는다.
 */
export function exemptionsRefetch(): string[] {
  return ['AdminExemptionsPeriodsQuery', 'AdminExemptionsRequestsQuery', 'AdminExemptionsSummaryQuery', 'AdminLayoutCountsQuery'];
}
