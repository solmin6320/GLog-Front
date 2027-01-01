/**
 * 팀 영역 가짜 백엔드 응답 (F18). 응답은 백엔드 스키마 모양(team.graphqls · team-board.graphqls · team-post.graphqls)이다.
 * `serveTeams(world)`가 조회 필드(myTeams · team · teamBoard · teamMembers · teamInviteCode · sentTeamInvitations ·
 * teamPosts · receivedTeamInvitations · adminTeams)를 등록하고, 응답은 늘 world를 그때그때 읽는다.
 * 권한은 백엔드(#110 · #144)와 같다: 공개 팀의 teamBoard는 회원 누구나 보고 나머지는 팀원만 쓴다. 시스템 관리자는 소속과 상관없이 team · teamBoard · teamMembers · teamInviteCode ·
 * sentTeamInvitations를 쓰고, 팀 글 관리(teamPosts)에는 관리자 예외가 없다.
 * 뮤테이션은 테스트가 직접 `backend.on(...)`으로 등록하고, 그 안에서 world를 바꿔 다시 조회한 결과를 정한다.
 *
 *   const world = teamWorld();
 *   serveTeams(world);
 *   backend.on('leaveTeam', ({ teamId }, ctx) => leaveTeamAs(world, teamId, ctx));
 */
import { backend, backendError, type BackendCtx } from '@/test/backend';
import { PERSONAS, brief } from '@/test/personas';

export type Person = { id: string; nickname: string; githubLogin: string; profileImageUrl: string | null };

/** 테스트 페르소나 + 팀에만 나오는 회원 (목업 v2 인물) */
export const PEOPLE: Record<string, Person> = {
  '1': brief(PERSONAS.member),
  '2': brief(PERSONAS.plain),
  '3': { id: '3', nickname: '이영희', githubLogin: 'younghee-lee', profileImageUrl: null },
  '4': { id: '4', nickname: '박민수', githubLogin: 'minsu-park', profileImageUrl: null },
  '5': brief(PERSONAS.noteam),
  '6': brief(PERSONAS.penalty),
  '7': { id: '7', nickname: '문지아', githubLogin: 'jia-moon', profileImageUrl: null },
  '8': { id: '8', nickname: '강민호', githubLogin: 'minho-kang', profileImageUrl: null },
};
const person = (id: string): Person => PEOPLE[id] ?? { id, nickname: `회원${id}`, githubLogin: `member-${id}`, profileImageUrl: null };

/** 현황판 한 줄 (TeamBoardMember에서 days를 뺀 값). days는 인증일 수로 만든다 */
export type BoardRowFx = {
  memberId: string;
  verifiedDays: number | null;
  recordCount: number;
  warningCount: number | null;
  status: 'PASS' | 'NOT_YET' | 'FAIL' | 'EXCLUDED';
  /** 없으면 PEOPLE의 사진 */
  profileImageUrl?: string | null;
};
export type BoardPostFx = { id: string; type: 'TROUBLESHOOTING' | 'DEVLOG'; title: string; authorId: string; createdAt: string; isRecord?: boolean };
/** invitedById = 보낸 사람(팀장 또는 관리자). 없으면 그 팀의 지금 팀장 (서버가 예전 초대를 채우는 방식) */
export type SentFx = { id: string; inviteeId: string; createdAt: string; invitedById?: string };
export type TeamPostFx = { id: string; type: 'TROUBLESHOOTING' | 'DEVLOG'; title: string; authorId: string; createdAt: string };

export type TeamFx = {
  id: string;
  name: string;
  /** 팀 소개. 없으면 null */
  description?: string | null;
  /** 팀 이미지 주소. 없으면 null */
  imageUrl?: string | null;
  isPublic: boolean;
  leaderId: string;
  /** 참가 순서. 팀장도 포함 */
  memberIds: string[];
  /** 보는 회원의 안 읽은 채팅 수. 없으면 0 — 지금 팀원이 아니면 늘 null */
  unreadChatCount?: number;
  /** 이용이 정지된 팀원 — 목록에는 그대로 나오고(서버가 상태를 싣지 않는다) 팀장을 이어받지 못한다 */
  suspendedIds?: string[];
  inviteCode: string;
  /** 레포 연결 상한. 없으면 20. 연결과 채널은 fixtures/repoLinks.ts */
  repoLinkLimit?: number;
  /** 이 팀 카테고리의 유효 경고가 남은 사람이 있다(옛 팀원 포함) → 팀장의 deleteTeam은 TEAM_HAS_ACTIVE_WARNINGS */
  hasActiveWarnings?: boolean;
  weekSummary?: { passCount: number; failCount: number; notYetCount: number };
  board?: { grassFetchedAt: string | null; rows: BoardRowFx[]; recentPosts: BoardPostFx[] };
  sent?: SentFx[];
  posts?: TeamPostFx[];
  /** 만든 시각 (adminTeams). 없으면 2026-09-01 */
  createdAt?: string;
};
/** inviterId = 그 팀의 지금 팀장(서버 inviter), invitedById = 실제로 보낸 사람(없으면 inviterId) */
export type ReceivedFx = { id: string; teamId: string; teamName: string; inviterId: string; invitedById?: string; createdAt: string };
export type TeamWorld = { teams: TeamFx[]; received: Record<string, ReceivedFx[]> };

/** 이번 주 (TEST_NOW = 2026-10-01 목) */
export const WEEK_START = '2026-09-28';
const WEEK = ['2026-09-28', '2026-09-29', '2026-09-30', '2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04'];
const TODAY_INDEX = 3;

/** 24자리 16진 글 id (MongoDB ObjectId 꼴) */
export const postId = (n: number) => `65f0a1b2c3d4e5f6a7b8${String(n).padStart(4, '0')}`;

/** 사이드 프로젝트 A팀 (목업 W-09 · W-10): 팀장 한동관, 팀원 김철수 · 이영희 · 박민수 */
export function teamA(): TeamFx {
  return {
    id: '1',
    name: '사이드 프로젝트 A팀',
    isPublic: true,
    leaderId: '1',
    memberIds: ['1', '2', '3', '4'],
    inviteCode: 'JD7K-Q2MA',
    weekSummary: { passCount: 1, failCount: 0, notYetCount: 3 },
    board: {
      grassFetchedAt: '2026-10-01T06:00:00+09:00',
      rows: [
        { memberId: '1', verifiedDays: 2, recordCount: 1, warningCount: 1, status: 'NOT_YET' },
        { memberId: '2', verifiedDays: 4, recordCount: 2, warningCount: 0, status: 'PASS' },
        { memberId: '3', verifiedDays: 0, recordCount: 0, warningCount: 2, status: 'NOT_YET' },
        { memberId: '4', verifiedDays: 4, recordCount: 0, warningCount: 0, status: 'NOT_YET' },
      ],
      recentPosts: [
        { id: postId(1), type: 'DEVLOG', title: '배포 파이프라인 정리', authorId: '2', createdAt: '2026-10-01T08:30:00+09:00' },
        { id: postId(2), type: 'DEVLOG', title: '로그인 화면 다듬기', authorId: '2', createdAt: '2026-09-30T21:10:00+09:00' },
        { id: postId(3), type: 'TROUBLESHOOTING', title: 'Redis TTL이 적용되지 않던 문제', authorId: '1', createdAt: '2026-09-29T22:15:00+09:00' },
        { id: postId(4), type: 'DEVLOG', title: '팀 현황판 표 만들기', authorId: '4', createdAt: '2026-09-27T20:00:00+09:00' },
        { id: postId(5), type: 'TROUBLESHOOTING', title: 'CORS 설정이 안 먹던 문제', authorId: '3', createdAt: '2026-09-25T19:40:00+09:00' },
      ],
    },
    sent: [{ id: '21', inviteeId: '5', createdAt: '2026-09-30T12:00:00+09:00' }],
    posts: [
      { id: postId(1), type: 'DEVLOG', title: '배포 파이프라인 정리', authorId: '2', createdAt: '2026-10-01T08:30:00+09:00' },
      { id: postId(3), type: 'TROUBLESHOOTING', title: 'Redis TTL이 적용되지 않던 문제', authorId: '1', createdAt: '2026-09-29T22:15:00+09:00' },
    ],
  };
}

/** 한동관이 팀원(비팀장)인 비공개 팀 */
export function teamAlgo(): TeamFx {
  return { id: '2', name: '알고리즘 스터디', isPublic: false, leaderId: '7', memberIds: ['7', '1'], inviteCode: 'ALG0-STDY' };
}

/** 웹 프로젝트 B팀: 한동관 · 서연은 비소속 */
export function teamB(): TeamFx {
  return {
    id: '3',
    name: '웹 프로젝트 B팀',
    isPublic: true,
    leaderId: '8',
    memberIds: ['8', '6'],
    inviteCode: 'WB3N-7KQX',
    board: {
      grassFetchedAt: '2026-10-01T06:00:00+09:00',
      rows: [
        { memberId: '8', verifiedDays: 3, recordCount: 1, warningCount: 0, status: 'PASS' },
        { memberId: '6', verifiedDays: 1, recordCount: 0, warningCount: 1, status: 'NOT_YET' },
      ],
      recentPosts: [],
    },
  };
}

/** 클라우드 인프라 스터디 (비공개, 팀장 문지아) */
export function teamCloud(): TeamFx {
  return { id: '6', name: '클라우드 인프라 스터디', isPublic: false, leaderId: '7', memberIds: ['7'], inviteCode: 'CLD6-INFR' };
}

/** 기본 세계: A팀 · 알고리즘 스터디 · B팀 · 클라우드 + 한동관이 받은 초대 2건(최신순) */
export function teamWorld(): TeamWorld {
  return {
    teams: [teamA(), teamAlgo(), teamB(), teamCloud()],
    received: {
      '1': [
        { id: '41', teamId: '6', teamName: '클라우드 인프라 스터디', inviterId: '7', createdAt: '2026-09-30T18:00:00+09:00' },
        { id: '42', teamId: '3', teamName: '웹 프로젝트 B팀', inviterId: '8', createdAt: '2026-09-29T11:00:00+09:00' },
      ],
    },
  };
}

/* ---------------- 백엔드 모양으로 바꾸기 ---------------- */

const viewerId = (ctx: BackendCtx) => {
  if (!ctx.viewer) throw backendError('UNAUTHENTICATED');
  return ctx.viewer.id;
};

export const findTeam = (w: TeamWorld, id: unknown) => w.teams.find((t) => t.id === String(id));

const isAdmin = (ctx: BackendCtx) => ctx.viewer?.role === 'ADMIN';

/**
 * 팀원 · 팀장 (+ adminToo면 시스템 관리자). 그 밖의 비소속은 FORBIDDEN, 없는 팀은 관리자도 NOT_FOUND
 */
function memberTeam(w: TeamWorld, id: unknown, ctx: BackendCtx, adminToo = true) {
  const t = findTeam(w, id);
  if (!t) throw backendError('NOT_FOUND');
  if (!t.memberIds.includes(viewerId(ctx)) && !(adminToo && isAdmin(ctx))) throw backendError('FORBIDDEN');
  return t;
}
/** 현황판을 볼 수 있는 팀: 공개 팀은 회원 누구나, 비공개 팀은 팀원 · 관리자만 (백엔드 #144 requireBoardViewer) */
function boardTeam(w: TeamWorld, id: unknown, ctx: BackendCtx) {
  viewerId(ctx);
  const t = findTeam(w, id);
  return t?.isPublic ? t : memberTeam(w, id, ctx);
}
/** 팀장 (+ adminToo면 시스템 관리자) */
function leaderTeam(w: TeamWorld, id: unknown, ctx: BackendCtx, adminToo = true) {
  const t = memberTeam(w, id, ctx, adminToo);
  if (t.leaderId !== viewerId(ctx) && !(adminToo && isAdmin(ctx))) throw backendError('FORBIDDEN');
  return t;
}

/** 팀장이 나가면 이어받을 사람: 가장 먼저 들어온 ACTIVE 팀원. 없으면 undefined (백엔드 LeaderSuccession과 같은 규칙) */
const successorOf = (t: TeamFx) => t.memberIds.find((id) => id !== t.leaderId && !t.suspendedIds?.includes(id));

/** team.graphqls Team (+ weekSummary). nextLeader는 그 팀 팀장과 시스템 관리자에게만 값이 있다 */
export const toBackendTeam = (t: TeamFx, viewer: string, admin = false) => ({
  id: t.id,
  name: t.name,
  description: t.description ?? null,
  imageUrl: t.imageUrl ?? null,
  isPublic: t.isPublic,
  repoLinkLimit: t.repoLinkLimit ?? 20,
  leader: person(t.leaderId),
  isLeader: t.leaderId === viewer,
  nextLeader: (t.leaderId === viewer || admin) && successorOf(t) ? person(successorOf(t)!) : null,
  memberCount: t.memberIds.length,
  // 팀원이 아닌 시스템 관리자는 null (team.graphqls)
  joinedAt: t.memberIds.includes(viewer) ? '2026-09-01T10:00:00+09:00' : null,
  unreadChatCount: t.memberIds.includes(viewer) ? (t.unreadChatCount ?? 0) : null,
  createdAt: t.createdAt ?? '2026-09-01T10:00:00+09:00',
  weekSummary: { weekStart: WEEK_START, ...(t.weekSummary ?? { passCount: 0, failCount: 0, notYetCount: t.memberIds.length }) },
});

/** 팀장이 맨 앞, 나머지는 참가한 순서 */
const orderedMembers = (t: TeamFx) => [t.leaderId, ...t.memberIds.filter((id) => id !== t.leaderId)];

function boardDays(r: BoardRowFx) {
  return WEEK.map((date, i) => {
    const past = i <= TODAY_INDEX;
    const hasRecord = past && r.recordCount > 0 && i === 0;
    const grass = r.verifiedDays === null ? null : past && i < r.verifiedDays;
    return { date, hasGrass: past ? grass : false, hasRecord, verified: grass === null ? (hasRecord ? true : null) : grass || hasRecord };
  });
}

function toBoard(t: TeamFx, viewer: string) {
  const board = t.board ?? { grassFetchedAt: '2026-10-01T06:00:00+09:00', rows: [], recentPosts: [] };
  const rows = orderedMembers(t).map(
    (id) => board.rows.find((r) => r.memberId === id) ?? { memberId: id, verifiedDays: 0, recordCount: 0, warningCount: 0, status: 'NOT_YET' as const },
  );
  return {
    teamName: t.name,
    teamDescription: t.description ?? null,
    teamIsPublic: t.isPublic,
    imageUrl: t.imageUrl ?? null,
    weekStart: WEEK_START,
    weekEnd: WEEK[6],
    grassFetchedAt: board.grassFetchedAt,
    grassNotLoaded: rows.some((r) => r.verifiedDays === null),
    members: rows.map((r) => ({ profileImageUrl: person(r.memberId).profileImageUrl, ...r, nickname: person(r.memberId).nickname, githubLogin: person(r.memberId).githubLogin, isMe: r.memberId === viewer, days: boardDays(r) })),
    recentPosts: board.recentPosts.map((p) => ({ id: p.id, type: p.type, title: p.title, createdAt: p.createdAt, isRecord: p.isRecord ?? true, author: person(p.authorId) })),
  };
}

/** 팀 영역 조회 필드를 모두 등록한다. 응답은 매번 world를 다시 읽는다 */
export function serveTeams(w: TeamWorld) {
  // 팀 관리의 레포 연결 구역이 함께 묻는다. 채널은 0개다 — 있는 팀은 serveRepoLinks · serveChat으로 덮는다
  if (!backend.has('teamChannels')) backend.on('teamChannels', []);
  // 그 팀 팀장만, 관리자도 예외 없다 (team-repo-link.graphqls)
  backend.on('teamRepoLinks', ({ teamId }, ctx) => {
    leaderTeam(w, teamId, ctx, false);
    return [];
  });
  backend
    .on('myTeams', (_a, ctx) => {
      const me = viewerId(ctx);
      return w.teams.filter((t) => t.memberIds.includes(me)).map((t) => toBackendTeam(t, me));
    })
    .on('team', ({ id }, ctx) => toBackendTeam(memberTeam(w, id, ctx), viewerId(ctx), isAdmin(ctx)))
    .on('teamBoard', ({ teamId }, ctx) => toBoard(boardTeam(w, teamId, ctx), viewerId(ctx)))
    .on('teamMembers', ({ teamId }, ctx) => ({
      items: orderedMembers(memberTeam(w, teamId, ctx)).map((id) => ({ ...person(id), isLeader: id === findTeam(w, teamId)?.leaderId, joinedAt: '2026-09-01T10:00:00+09:00' })),
      nextCursor: null,
    }))
    .on('teamInviteCode', ({ teamId }, ctx) => leaderTeam(w, teamId, ctx).inviteCode)
    .on('sentTeamInvitations', ({ teamId }, ctx) => ({
      items: (leaderTeam(w, teamId, ctx).sent ?? []).map((s) => sentInvitation(findTeam(w, teamId)!, s)),
      nextCursor: null,
    }))
    // 팀 글 관리는 그 팀 팀장만, 관리자도 예외 없다 (team-post.graphqls)
    .on('teamPosts', ({ teamId }, ctx) => ({
      items: (leaderTeam(w, teamId, ctx, false).posts ?? []).map((p) => ({ ...p, author: person(p.authorId) })),
      nextCursor: null,
    }))
    .on('receivedTeamInvitations', (_a, ctx) => ({
      items: (w.received[viewerId(ctx)] ?? []).map((i) => ({
        id: i.id,
        teamId: i.teamId,
        teamName: i.teamName,
        inviter: person(i.inviterId),
        invitedBy: person(i.invitedById ?? i.inviterId),
        createdAt: i.createdAt,
      })),
      nextCursor: null,
    }))
    // 관리자 전체 팀 (Q-18): 관리자만, 최근 만든 순, 한 쪽에 다 준다. 쪽을 나누는 시험은 이 필드를 직접 덮는다
    .on('adminTeams', (_a, ctx) => {
      viewerId(ctx);
      if (!isAdmin(ctx)) throw backendError('FORBIDDEN');
      return { items: [...w.teams].reverse().map(adminTeam), nextCursor: null };
    });
}

/** 보낸 초대 한 건 (team.graphqls SentTeamInvitation) */
export const sentInvitation = (t: TeamFx, s: SentFx) => ({
  id: s.id,
  createdAt: s.createdAt,
  invitee: person(s.inviteeId),
  invitedBy: person(s.invitedById ?? t.leaderId),
});

/** 관리자 전체 팀 한 줄 (team.graphqls AdminTeam) */
export const adminTeam = (t: TeamFx) => ({
  id: t.id,
  name: t.name,
  leader: person(t.leaderId),
  memberCount: t.memberIds.length,
  isPublic: t.isPublic,
  createdAt: t.createdAt ?? '2026-09-01T10:00:00+09:00',
});

/** 뮤테이션 응답용: 그 팀을 지금 시청자 기준 Team 모양으로 */
export const teamAs = (w: TeamWorld, id: unknown, ctx: BackendCtx) => toBackendTeam(findTeam(w, id)!, viewerId(ctx), isAdmin(ctx));

/** leaveTeam: 팀장이 나가면 이어받을 사람에게 넘기고, 없으면 LEADER_LAST_MEMBER. 없어진 팀은 NOT_FOUND */
export function leaveTeamAs(w: TeamWorld, teamId: unknown, ctx: BackendCtx): true {
  const me = viewerId(ctx);
  const t = memberTeam(w, teamId, ctx, false);
  if (t.leaderId === me) {
    const next = successorOf(t);
    if (!next) throw backendError('LEADER_LAST_MEMBER');
    t.leaderId = next;
  }
  t.memberIds = t.memberIds.filter((id) => id !== me);
  return true;
}

/** 받은 초대 하나를 정리한다 (수락 · 거절 · 실패 모두 초대는 지워진다) */
export function dropInvitation(w: TeamWorld, viewer: string, invitationId: unknown) {
  w.received[viewer] = (w.received[viewer] ?? []).filter((i) => i.id !== String(invitationId));
}
