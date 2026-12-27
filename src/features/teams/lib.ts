/**
 * 팀 영역 표시 도우미 (표시용 문구 · 배지만 — 판정은 서버 값 그대로).
 * POST_TYPE_LABEL · requestStatusBadge는 다른 영역에서도 쓰면 domain으로 올릴 후보다.
 */
import { toBadge, type BadgeSpec } from '@/domain/badges';
import { LIMITS, validateOptionalText } from '@/shared/lib/validators';

/** 팀 설명 — 팀 만들기(TM-02)와 팀 이름 · 설명 수정(TM-06)이 같은 검사를 쓴다 */
export const validateTeamDescription = validateOptionalText('팀 설명', LIMITS.teamDescription);

/** 팀 이미지 칸에서 고른 것. preview는 미리 보기 주소(data:)다. 저장할 때까지 서버는 모른다 */
export type TeamImagePick = { kind: 'keep' } | { kind: 'set'; blob: Blob; preview: string } | { kind: 'remove' };
export const KEEP_IMAGE: TeamImagePick = { kind: 'keep' };

/** 문구를 문장으로 나눈다 — <Sentences>에 넣어 문장째 줄을 바꾼다 */
export const sentencesOf = (text: string): string[] => (text.match(/[^.]+\./g) ?? [text]).map((t) => t.trim());

/** 글 말머리 (TM-05 ⑦ · TM-06 ⑧) */
export function postTypeLabel(type: string): string {
  if (type === 'TROUBLESHOOTING') return '트러블슈팅';
  if (type === 'DEVLOG') return '개발일지';
  return '글';
}

/**
 * TM-05 ⑥ 상태 칸 라벨 덮어쓰기. 진행 중인 주는 통과 / 아직 / 제외 세 값만 쓴다 (ACC-TM05-06 · 07).
 * 첫 참가 · 면제처럼 판정에서 빠지는 주는 사유와 상관없이 '제외'.
 */
export function boardStatusLabel(status: string): string | undefined {
  return status === 'EXCLUDED' || status === 'EXEMPT' ? '제외' : undefined;
}

/** TM-08 ⑤ 요청 상태 라벨 (A2 2-7: 대기 중 · 승인됨 · 거절됨). 색 · 아이콘은 공통 배지를 따른다 */
const REQUEST_LABEL: Record<string, string> = { PENDING: '대기 중', APPROVED: '승인됨', REJECTED: '거절됨' };

export function requestStatusBadge(status: string): BadgeSpec | null {
  const spec = toBadge({ kind: 'exemptionRequest', status });
  const label = REQUEST_LABEL[status];
  return spec && label ? { ...spec, label } : null;
}

const PUBLIC_BOARD = '회원 누구나 팀 현황판에서 팀원의 인증 상태와 경고 수를 볼 수 있어요.';

/** 팀 확인 다이얼로그 · 안내 문구 (화면설계서 TM-05 · TM-06 · FC-05, 해요체) */
export const TEAM_COPY = {
  leaveDone: '팀에서 나왔어요.',
  /** [팀 나가기] 확인창 — 팀원 본문이자 팀장 본문의 뒤쪽 (흐름문구 30-4) */
  leaveNote: ['나가도 받은 경고는 그대로 남아요.', '이번 주 판정은 이 팀 소속으로 해요.'],
  /** 팀장이 나갈 때 (흐름문구 30-3 ~ 30-5). 이름은 서버 Team.nextLeader */
  leaveTakeover: (nickname: string) => `${nickname}님이 팀장을 이어받아요.`,
  leaderLeaveDone: (nickname: string) => `팀에서 나왔어요. ${nickname}님이 팀장이 됐어요.`,
  leaderLeaveHint: (nickname: string) => [
    `나가면 가장 먼저 들어온 ${nickname}님이 팀장이 돼요.`,
    '다른 팀원에게 넘기려면 팀원 목록에서 [팀장 넘기기]를 눌러 주세요.',
  ],
  leaveAlone: ['혼자 있는 팀은 나갈 수 없어요.', '팀 삭제만 할 수 있어요.'],
  /** 팀원은 있는데 이어받을 사람이 없다. 이용 정지라는 말은 하지 않는다 (흐름문구 40-8). TM-06 상자 · 토스트가 함께 쓴다 */
  leaveNoSuccessor: '팀장을 이어받을 수 있는 팀원이 없어 지금은 나갈 수 없어요.',
  joined: '팀에 참가했어요.',
  declined: '거절했어요.',
  invited: '초대를 보냈어요.',
  inviteCanceled: '초대를 취소했어요.',
  /** [취소](TM-06 ③) · [초대 취소](PR-01)에서 NOT_FOUND — 그새 수락 · 거절됐거나 닫힌 초대 (흐름문구 29-12 ①) */
  inviteEnded: '이미 끝난 초대예요.',
  /** TM-06 ③ 내가 보내지 않은 초대의 셋째 칸 (흐름문구 25-3 ② W6) */
  sentBy: (nickname: string) => `${nickname} 님이 보냄`,
  kicked: '추방했어요.',
  transferred: '팀장을 넘겼어요.',
  /** 정지 사실을 다른 회원에게 말하지 않는다 (흐름문구 40-8) */
  transferUnavailable: '지금은 팀장을 넘길 수 없는 회원이에요.',
  /** TM-06 [팀장 넘기기] 확인창 본문 — 관리자가 아닌 팀장 */
  transferBody: '넘기면 되돌릴 수 없어요.',
  /** 같은 확인창 본문 — 관리자(팀장이어도) (흐름문구 25-2 ⑤ W5 · 26-5 G1) */
  transferBodyAdmin: '지금 팀장은 팀원이 돼요.',
  visibilityChanged: '공개 설정을 바꿨어요.',
  /** 팀 이미지 칸 — TM-02 · TM-06이 같다 (흐름문구 47-4). 실패 문구는 domain/messages.ts의 teamImageRetry · teamImageLater */
  imageHint: ['png · jpg · webp 이미지를 올릴 수 있어요.', '가운데만 네모로 잘려 보여요.'],
  imageTypeOnly: 'png · jpg · webp 이미지만 올릴 수 있어요.',
  imageOpening: ['이미지를 여는 중이에요.'],
  imageUploading: ['올리는 중이에요.'],
  imageAfterCreate: ['팀을 만들면 올라가요.'],
  imageAfterSave: ['[저장]을 누르면 올라가요.'],
  imageWillChange: ['[저장]을 누르면 바뀌어요.'],
  imageWillRemove: ['[저장]을 누르면 지워져요.', '지운 이미지는 되돌릴 수 없어요.'],
  /** TM-02 완료 화면의 이미지 줄 */
  createdImageUploading: '팀 이미지를 올리는 중이에요.',
  createdImageUploaded: '팀 이미지를 올렸어요.',
  createdImageFailed: '팀은 만들었어요.',
  /** TM-06에서 이미지만 실패했을 때 앞에 붙는다 */
  infoSaved: '이름 · 설명은 저장했어요.',
  deleted: '팀을 삭제했어요.',
  requested: '요청을 보냈어요.',
  /** TM-08 [취소] (흐름문구 46-2 · 46-3). 승인된 것은 취소하면 그 주 판정을 받으므로 창이 다르다 */
  exemptionCancelLabel: (nickname: string, week: string) => `취소: ${nickname} ${week} 면제 요청`,
  cancelPending: { title: '면제 요청을 취소할까요?', body: '요청이 목록에서 사라져요.', confirm: '요청 취소', done: '요청을 취소했어요.' },
  cancelApproved: { title: '승인된 면제를 취소할까요?', confirm: '면제 취소', done: '면제를 취소했어요.' },
  /** 전체 면제 기간과 겹치면 취소해도 판정에서 빠지므로 앞 문장을 뺀다 */
  cancelApprovedBody: (nickname: string, week: string, overlaps: boolean) => [
    ...(overlaps ? [] : [`취소하면 ${nickname}님은 그 주(${week}) 판정을 받아요.`]),
    '요청은 목록에서 사라져요.',
  ],
  cancelGone: '이미 취소된 요청이에요.',
  cancelTooLate: '판정이 끝났거나 거절된 요청은 취소할 수 없어요.',
  cancelNotMine: '요청한 사람만 취소할 수 있어요.',
  /** E-16 (TM-06에서 ALREADY_TEAM_MEMBER) */
  alreadyInTeam: '이미 팀에 있는 회원이에요.',
  /** E-17 (TM-04에서 ALREADY_TEAM_MEMBER) */
  alreadyJoinedInvitation: '이미 참가한 팀이에요. 초대는 정리했어요.',
  /** E-44 */
  overlapsExemptionPeriod: '이 주간은 이미 면제 기간이에요. 따로 승인하지 않아도 돼요.',
  /** TM-06 ⑦ [팀 삭제] 앞 설명 */
  deleteWarning: ['되돌릴 수 없어요.', '글은 남지만 팀 이름은 사라져요.'],
  /** TM-06 ④ 팀원이 나뿐일 때 */
  noOthers: ['아직 팀원이 없어요.', '초대코드를 알려주거나 아이디로 초대해 보세요.'],
  /** TM-06 ⑦ · TM-02 ③ 공개 설정 (흐름문구 45-7). 무엇이 보이는지 알고 정하게 경고 수까지 적는다 */
  visibilityHint: [
    '프로필과 게시글에 팀 이름이 보여요.',
    PUBLIC_BOARD,
    '끄면 이름을 숨기고, 현황판은 팀원과 관리자만 볼 수 있어요.',
    '글은 그대로 전체 공개예요.',
  ],
  publicChoice: ['프로필과 게시글에 팀 이름이 보여요.', PUBLIC_BOARD],
  privateChoice: ['팀 이름을 숨겨요.', '현황판은 팀원과 관리자만 볼 수 있어요.', '글은 그대로 전체 공개예요.'],
  /** TM-05 맨 아래, 공개 팀일 때만 보는 사람 모두에게 (흐름문구 45-7) */
  publicBoardNote: '공개 팀이라 회원 누구나 이 현황판을 볼 수 있어요.',
  /** TM-06 ⑧ 비고 */
  deleteAskAdmin: '삭제는 관리자에게 문의해 주세요.',
  /** 보는 사람이 관리자일 때 (관리자는 글 상세에서 바로 지운다) */
  deleteAsAdmin: '관리자라서 글 상세 화면에서 바로 삭제할 수 있어요.',
  /** TM-05 표 아래 각주. 문장마다 하나씩 — 문장 단위 줄바꿈 (시각규격 16-6) */
  boardNote: ['경고는 이 팀에서 받은 것만 세요.', '“아직”은 주가 끝나지 않아 만회할 수 있다는 뜻이에요.'],
  /** TM-05 표 아래 — 경고 '확인 중'(판정 보류가 남은 팀원)이 하나라도 있을 때만 앞 문장 뒤에 덧붙인다 (흐름문구 20-3) */
  warningOnHoldNote: '경고 “확인 중”은 판정 확인이 끝나면 숫자로 보여 드려요.',
} as const;

/**
 * 팀 잃음 안내 (Q-04, 디자인_흐름문구 19-4 ①) — 이번 주에 하루라도 팀에 있었는데 지금은 팀이 없는 회원(조합 B).
 * 홈 카드와 주간 활동 ④ 아래쪽 조각(TeamLostBody, components/Teamless.tsx)이 이 상수 하나를 쓴다(동일성 ①).
 * 함수와 함께 있어야 해서 Teamless.tsx가 아니라 여기에 둔다(react-refresh: 컴포넌트 파일은 컴포넌트만 내보낸다). 잃은 방법(탈퇴 · 추방 · 팀 삭제)을 프론트는 몰라서
 * 경고가 남는지는 말하지 않고 "판정한다"까지만 말한다.
 */
export const TEAM_LOST_COPY = {
  title: '지금 소속된 팀이 없어요',
  /** 본문 1 — 이번 주 판정이 남았을 때만(NOT_YET · CONDITION_MET). 첫 주(E-36) · 면제(E-46) · 이용 정지가 있던 주(40-7)는 배너가 대신 말한다 */
  judgedThisWeek: '이번 주는 팀에 있었던 주라 월요일에 판정해요.',
  nextWeek: '다음 주에도 팀이 없으면 판정하지 않아요.',
  /** 본문 3 — 첫 참가 주 · 면제 주 · 이용 정지가 있던 주에는 뺀다(teamLostLines) */
  rejoin: '팀에 다시 참가하면 그 주부터 판정해요.',
} as const;

export type LiveLike = { status: string; skipReason?: string | null } | null | undefined;

/**
 * 이번 주가 '팀 없음'으로 판정에서 빠진 주인가 (bridge: 이번 주 inTeam=false → EXCLUDED/NO_TEAM).
 * inTeam은 "그 주에 하루라도 팀 소속"이라 지금 소속(세션 hasTeam)과 다를 수 있다 — 두 값을 함께 봐서 A · B · C · D를 가른다(19-2).
 */
export function isNoTeamWeek(live: LiveLike): boolean {
  return live?.status === 'EXCLUDED' && live.skipReason === 'NO_TEAM';
}

/**
 * 팀 잃음 본문 줄들. 본문 1은 이번 주 판정이 남았을 때만(NOT_YET · CONDITION_MET).
 * 본문 3은 첫 참가 주(FIRST_WEEK) · 면제 주(EXEMPT) · 이용 정지가 있던 주(SUSPENDED, 흐름문구 40-7)이면 뺀다 — 같은 주에 다시 참가해도 그 주는 판정하지 않아서
 * '그 주부터 판정해요'가 틀린 말이 된다 (백엔드 K3 답 · 사용자 결정 2026-12-10).
 */
export function teamLostLines(live: LiveLike): string[] {
  const judged = live?.status === 'NOT_YET' || live?.status === 'CONDITION_MET';
  const notJudgedEvenIfRejoin = live?.status === 'EXEMPT' || live?.skipReason === 'FIRST_WEEK' || live?.skipReason === 'SUSPENDED';
  return [
    ...(judged ? [TEAM_LOST_COPY.judgedThisWeek] : []),
    TEAM_LOST_COPY.nextWeek,
    ...(notJudgedEvenIfRejoin ? [] : [TEAM_LOST_COPY.rejoin]),
  ];
}
