/**
 * 프로필(PR-01) 픽스처 (F18). 백엔드 profile · profile-history · profile-warning.graphqls 모양.
 * `profile(memberId)` 하나가 기본 정보 · 잔디 · 경고 · 팀별 경고 · 판정 이력을 모두 준다(중첩 필드).
 * 판정 이력의 커서(after)는 중첩 인자라 요청 변수(ctx.vars.after)에서 읽는다.
 */
import { addDays } from '@/shared/lib/kst';
import { backend, backendError, type BackendCtx } from '../backend';
import { PERSONAS, type TestPersona } from '../personas';
import { installActivityLog } from './activityLog';
import { githubFx, type GitHubFx } from './github';

/** onHold = 저장된 보류 주(서버는 IN_PROGRESS로 준다, 인증일 · 기록글 null). 이번 주 진행 중 행은 false */
export type ProfileWeek = {
  weekStart: string;
  weekEnd: string;
  result: 'PASS' | 'FAIL' | 'EXEMPT' | 'EXCLUDED' | 'IN_PROGRESS';
  verifiedDays: number | null;
  recordCount: number | null;
  /** 제외 주의 사유 — 첫 참가만 FIRST_WEEK, 이용 정지 주는 null */
  skipReason: 'FIRST_WEEK' | null;
  onHold: boolean;
};
export type ProfileFx = {
  id: string;
  nickname: string;
  githubLogin: string;
  profileImageUrl: string | null;
  postCount: number;
  commentCount: number;
  /** joinedOn = GitHub 가입일. 없으면 null(모름) */
  grass: { from: string; to: string; joinedOn?: string | null; fetchedAt: string; days: { date: string; count: number }[] } | null;
  /** 백엔드 ProfileGrassStatus. 없으면 grass 유무로 OK · NOT_LOADED */
  grassStatus?: 'OK' | 'NOT_LOADED' | 'IDENTITY_MISMATCH' | 'CONTRIBUTIONS_HIDDEN';
  /** 내 잔디를 뒤에서 새로 받는 중 (백엔드 #135). 없으면 false */
  grassRefreshing?: boolean;
  warning: { onHold: boolean; warningCount: number | null; penaltyTarget: boolean | null };
  teams: ProfileTeamFx[];
  teamWarnings: { onHold: boolean; teams: { name: string; count: number }[] };
  history: ProfileWeek[];
  /** 보는 사람의 팀마다 초대 상태 (흐름문구 29-3 ①). 없으면 빈 목록, 내 프로필이면 서버가 null */
  inviteOptions?: InviteOptionFx[];
  /** GitHub 구역 (백엔드 #126). 없으면 OK · 빈 목록 */
  github?: GitHubFx;
};
/** 소속 팀 카드 (백엔드 profile.graphqls ProfileTeam). isLeader는 이 프로필의 회원 기준 */
export type ProfileTeamFx = { id: string; name: string; description: string | null; imageUrl: string | null; memberCount: number; isLeader: boolean; weekSummary: { passCount: number } };
export type InviteOptionFx = { teamId: string; teamName: string; invited: boolean; myInvitationId: string | null };

const week = (weekStart: string, result: ProfileWeek['result'], verifiedDays: number | null, recordCount: number | null, skipReason: ProfileWeek['skipReason'] = null): ProfileWeek => ({
  weekStart,
  weekEnd: addDays(weekStart, 6),
  result,
  verifiedDays,
  recordCount,
  skipReason,
  onHold: false,
});

/** 저장된 보류 주 — 서버 모양: IN_PROGRESS · onHold true · 인증일 · 기록글 null (profile-history.graphqls) */
const heldWeek = (weekStart: string): ProfileWeek => ({ ...week(weekStart, 'IN_PROGRESS', null, null), onHold: true });

/** 1년치 잔디 (오늘 오전 6시 갱신) */
const grassYear = () => ({
  from: '2025-10-02',
  to: '2026-10-01',
  fetchedAt: '2026-10-01T06:00:00',
  days: Array.from({ length: 365 }, (_, i) => ({ date: addDays('2025-10-02', i), count: i % 3 === 0 ? 2 : i % 7 === 0 ? 5 : 0 })),
});

/** 본인 바로 채움 직후의 짧은 범위 — 지난 주 월요일(9/21) ~ 오늘 (QA 1-4 '짧은 범위') */
export const grassShort = () => ({
  from: '2026-09-21',
  to: '2026-10-01',
  fetchedAt: '2026-10-01T10:00:00',
  days: Array.from({ length: 11 }, (_, i) => ({ date: addDays('2026-09-21', i), count: i === 1 ? 3 : i === 8 ? 8 : 0 })),
});

/** 소속 팀 하나. 값을 주지 않으면 팀장이 아닌 4명 팀, 이번 주 통과 3명 */
export const profileTeam = (id: string, name: string, o: Partial<ProfileTeamFx> = {}): ProfileTeamFx => ({
  id,
  name,
  description: '매주 하나씩 만들고 함께 돌아봐요.',
  imageUrl: null,
  memberCount: 4,
  isLeader: false,
  weekSummary: { passCount: 3 },
  ...o,
});

const base = (p: TestPersona) => ({ id: p.id, nickname: p.nickname, githubLogin: p.githubLogin, profileImageUrl: p.profileImageUrl });

/** 한동관(1) · 김철수(2) · 서연(5) · 박지훈(6) — 목업 W-14 값 (서연은 Q-04 팀 잃음) */
export function profiles(): Record<string, ProfileFx> {
  return {
    '1': {
      ...base(PERSONAS.member),
      postCount: 12,
      commentCount: 34,
      grass: grassYear(),
      warning: { onHold: false, warningCount: 1, penaltyTarget: false },
      teams: [profileTeam('1', '사이드 프로젝트 A팀', { isLeader: true })],
      teamWarnings: { onHold: false, teams: [{ name: '사이드 프로젝트 A팀', count: 1 }, { name: '비공개 팀', count: 1 }] },
      history: [
        week('2026-09-28', 'IN_PROGRESS', 2, 1),
        week('2026-09-21', 'PASS', 4, 1),
        week('2026-09-14', 'FAIL', 1, 0),
        week('2026-09-07', 'EXEMPT', null, null),
        week('2026-08-31', 'PASS', 3, 2),
        week('2026-08-24', 'EXCLUDED', null, null, 'FIRST_WEEK'),
      ],
    },
    '2': {
      ...base(PERSONAS.plain),
      postCount: 5,
      commentCount: 8,
      grass: grassYear(),
      warning: { onHold: false, warningCount: 0, penaltyTarget: false },
      teams: [profileTeam('1', '사이드 프로젝트 A팀')],
      teamWarnings: { onHold: false, teams: [] },
      history: [week('2026-09-28', 'IN_PROGRESS', 3, 1), week('2026-09-21', 'PASS', 4, 2), week('2026-09-14', 'PASS', 3, 1)],
    },
    // 서연 — 이번 주 수요일에 마지막 팀을 잃음(Q-04 B). 이번 주가 판정 대상이라 '진행 중' 행만 있다(지난 판정 없음)
    '5': {
      ...base(PERSONAS.noteam),
      postCount: 0,
      commentCount: 0,
      grass: grassYear(),
      warning: { onHold: false, warningCount: 0, penaltyTarget: false },
      teams: [],
      teamWarnings: { onHold: false, teams: [] },
      history: [week('2026-09-28', 'IN_PROGRESS', 2, 1)],
    },
    '6': {
      ...base(PERSONAS.penalty),
      postCount: 1,
      commentCount: 0,
      grass: grassYear(),
      warning: { onHold: false, warningCount: 3, penaltyTarget: true },
      // 박지훈의 소속 팀은 비공개 팀뿐 → 서버가 공개 팀만 준다
      teams: [],
      teamWarnings: { onHold: false, teams: [{ name: '비공개 팀', count: 3 }, { name: '사이드 프로젝트 A팀', count: 2 }] },
      history: [week('2026-09-28', 'IN_PROGRESS', 0, 0), week('2026-09-21', 'FAIL', 0, 0)],
    },
  };
}

export { week as profileWeek, heldWeek as profileHeldWeek };

/**
 * profile(memberId) — 없는 회원은 NOT_FOUND. 판정 이력은 20개씩(첫 페이지 맨 위 이번 주 IN_PROGRESS는 세지 않음, 보류 주는 센다)
 * onTeamWeeks: 소속 팀의 이번 주 요약을 묻는 조회(프로필 본문과 따로 온다)에 답하기 전에 부른다 — 늦추거나 실패시킬 때
 */
export function installProfiles(all: Record<string, ProfileFx> = profiles(), onTeamWeeks?: () => void | Promise<void>) {
  backend.on('profile', async ({ memberId }: Record<string, unknown>, ctx: BackendCtx) => {
    if (ctx.query.includes('weekSummary')) await onTeamWeeks?.();
    const p = all[String(memberId)];
    if (!p) throw backendError('NOT_FOUND');
    const after = typeof ctx.vars.after === 'string' ? Number(ctx.vars.after) : 0;
    const isThisWeek = (h: ProfileWeek) => h.result === 'IN_PROGRESS' && !h.onHold;
    const progress = p.history.filter(isThisWeek);
    const done = p.history.filter((h) => !isThisWeek(h));
    const page = done.slice(after, after + 20);
    const { history: _h, ...rest } = p;
    return {
      ...rest,
      grass: p.grass ? { ...p.grass, joinedOn: p.grass.joinedOn ?? null } : null,
      grassStatus: p.grassStatus ?? (p.grass ? 'OK' : 'NOT_LOADED'),
      grassRefreshing: p.grassRefreshing ?? false,
      github: p.github ?? githubFx(),
      isMine: ctx.viewer?.id === p.id,
      inviteOptions: ctx.viewer?.id === p.id ? null : (p.inviteOptions ?? []),
      judgmentHistory: { items: after ? page : [...progress, ...page], nextCursor: after + 20 < done.length ? String(after + 20) : null },
    };
  });
  // 활동 내역 카드 (흐름문구 28-13 U1) — 본인 myActivityLog · 남 memberActivityLog
  installActivityLog();
  return all;
}
