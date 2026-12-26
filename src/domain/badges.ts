/**
 * 상태 배지 매핑 (계약서 2-1 · 설계서 6-1).
 * 화면은 enum 문자열을 직접 비교하지 않고 이 함수로 라벨 · 색 · 아이콘을 얻는다.
 * 색 + 아이콘 + 글자 3중 표기를 여기서 보장한다. 모르는 값은 null(배지 숨김).
 */

export type BadgeIcon = 'check' | 'x' | 'half' | 'minus' | 'ring' | 'clock' | 'alert' | 'lock' | 'file' | 'shield' | 'users';
export type BadgeTone = 'ok' | 'bad' | 'info' | 'mute' | 'warn' | 'solid' | 'dark' | 'line';
export type BadgeSpec = { tone: BadgeTone; icon: BadgeIcon | null; label: string };
export type BadgeArgs =
  | { kind: 'judgment'; status: string; skipReason?: string | null; context: 'member' | 'profile' | 'admin'; label?: string }
  | { kind: 'live'; status: string; skipReason?: string | null; label?: string }
  | { kind: 'progress' }
  | { kind: 'warning'; standing: string }
  | { kind: 'penalty' }
  | { kind: 'exemptionRequest'; status: string }
  | { kind: 'teamRole'; role: string }
  | { kind: 'visibility'; isPublic: boolean }
  | { kind: 'memberStatus'; status: string }
  | { kind: 'record'; count?: number }
  | { kind: 'notRecord' }
  | { kind: 'corrected' };

const spec = (tone: BadgeTone, icon: BadgeIcon | null, label: string): BadgeSpec => ({ tone, icon, label });

/**
 * EXCLUDED 사유별 라벨 — 판정 · 진행 중 공용.
 * '이용 정지'는 본인(주간 활동 · 지난 판정)과 관리자에게만 쓴다. 남도 보는 프로필 · 팀 현황판은 '제외' (흐름문구 40-7 · 40-8)
 */
function excluded(skipReason: string | null | undefined, showSuspended: boolean): BadgeSpec {
  if (skipReason === 'FIRST_WEEK') return spec('mute', 'minus', '첫 참가');
  if (skipReason === 'NO_TEAM') return spec('mute', 'minus', '팀 없음');
  if (skipReason === 'SUSPENDED' && showSuspended) return spec('mute', 'minus', '이용 정지');
  return spec('mute', 'minus', '제외');
}

function judgment(a: Extract<BadgeArgs, { kind: 'judgment' }>): BadgeSpec | null {
  switch (a.status) {
    case 'PASS':
      return spec('ok', 'check', '통과');
    case 'FAIL':
      return spec('bad', 'x', '미달'); // 프로필도 '미달' (QA 2026-12-08 C2, design-b 5944f92)
    case 'EXEMPT':
      return spec('info', 'half', '면제');
    case 'EXCLUDED':
      return excluded(a.skipReason, a.context !== 'profile');
    case 'HOLD':
      // M-05: 회원에게는 '보류' 대신 '확인 중'
      return a.context === 'admin' ? spec('warn', 'clock', '보류') : spec('mute', 'clock', '확인 중');
    default:
      return null;
  }
}

function live(a: Extract<BadgeArgs, { kind: 'live' }>): BadgeSpec | null {
  switch (a.status) {
    case 'CONDITION_MET':
      return spec('ok', 'check', '통과');
    case 'NOT_YET':
      return spec('mute', 'ring', '아직');
    case 'EXEMPT':
      return spec('info', 'half', '면제');
    case 'EXCLUDED':
      return excluded(a.skipReason, false);
    default:
      return null;
  }
}

function withLabel(s: BadgeSpec | null, label: string | undefined): BadgeSpec | null {
  return s && label ? { ...s, label } : s;
}

export function toBadge(a: BadgeArgs): BadgeSpec | null {
  switch (a.kind) {
    case 'judgment':
      return withLabel(judgment(a), a.label);
    case 'live':
      return withLabel(live(a), a.label);
    case 'progress':
      return spec('mute', 'clock', '진행 중');
    case 'warning':
      if (a.standing === 'ACTIVE') return spec('warn', 'alert', '유효');
      if (a.standing === 'DEDUCTED') return spec('ok', 'check', '차감됨');
      if (a.standing === 'FULFILLED') return spec('mute', 'check', '이행 완료');
      return null;
    case 'penalty':
      return spec('solid', 'alert', '벌칙 대상');
    // 관리자 면제 관리의 말: 대기 · 승인함 · 거절함 (화면정의서 AD-01 면제 관리, [요청 상태] 필터와 같음 — 사용자 결정 2026-12-10).
    // 팀 화면은 보는 사람이 달라 '대기 중 · 승인됨 · 거절됨'(화면정의서 TM-08 ⑤)으로 teams/lib.ts가 라벨만 바꿔 쓴다
    case 'exemptionRequest':
      if (a.status === 'PENDING') return spec('mute', 'clock', '대기');
      if (a.status === 'APPROVED') return spec('ok', 'check', '승인함');
      if (a.status === 'REJECTED') return spec('bad', 'x', '거절함');
      return null;
    case 'teamRole':
      return a.role === 'LEADER' ? spec('dark', null, '팀장') : null;
    case 'visibility':
      return a.isPublic ? spec('line', null, '공개') : spec('line', 'lock', '비공개');
    // 회원의 지금 상태(관리자 회원 관리). '이용 중'은 배지 없이 글자. 판정 표의 회색 '이용 정지'(그 주를 판정하지 않음)와 다르다 (시각규격 27절 1항)
    case 'memberStatus':
      return a.status === 'SUSPENDED' ? spec('bad', 'lock', '이용 정지') : null;
    case 'record':
      return spec('mute', 'file', a.count === undefined ? '기록글' : `기록글 ${a.count}개`);
    case 'notRecord':
      return spec('mute', null, '인증 미포함');
    case 'corrected':
      return spec('info', 'shield', '정정됨');
    default:
      return null;
  }
}
