/**
 * 브리지: 화면 연산(프론트 계약) → 백엔드 GraphQL 호출 → 프론트 계약 모양으로 되돌리기.
 * 여기 없는 연산은 목이 그대로 받는다(핸들러가 isBridged로 가른다).
 */
import { addDays, kstDateOf, mondayOf } from '@/shared/lib/kst';
import { ask, BackendUnreachable, BridgeError, callBackend } from './backend';
import { CHAT_BRIDGED } from './chat';
import { NOTIFICATION_BRIDGED } from './notifications';

type Vars = Record<string, unknown>;
type Auth = string | null;
type Op = (vars: Vars, auth: Auth) => Promise<Record<string, unknown>>;

const nowIso = () => new Date().toISOString();
const todayKst = () => kstDateOf(nowIso());

function clock() {
  const now = nowIso();
  const start = mondayOf(kstDateOf(now));
  return { __typename: 'ServerClock', now, currentWeekStart: start, currentWeekEnd: addDays(start, 6) };
}

type BackendMe = { id: string; githubLogin: string; nickname: string; profileImageUrl: string | null; status: 'ACTIVE' | 'SUSPENDED'; role: 'MEMBER' | 'ADMIN'; suspendedAt?: string | null; suspendReason?: string | null };

function toMe(me: BackendMe, hasTeam: boolean, pendingInvitationCount: number) {
  return {
    __typename: 'Me',
    id: me.id,
    status: me.status,
    role: me.role,
    hasTeam,
    pendingInvitationCount,
    // 정지 시각은 받은 그대로 넘긴다(오프셋 없는 KST, parseServerDateTime이 읽는다)
    suspendedAt: me.suspendedAt ?? null,
    suspendReason: me.suspendReason ?? null,
    member: { __typename: 'Member', id: me.id, nickname: me.nickname, githubLogin: me.githubLogin, profileImageUrl: me.profileImageUrl },
  };
}

/* ---------------- 세션 ---------------- */

const sessionQuery: Op = async (_v, auth) => {
  if (!auth) return { clock: clock(), me: null };
  const { me } = await ask<{ me: BackendMe }>(`{ me { id githubLogin nickname profileImageUrl status role suspendedAt suspendReason } }`, {}, auth);
  if (me.status !== 'ACTIVE') return { clock: clock(), me: toMe(me, false, 0) };
  const extra = await ask<{ myTeams: { id: string }[]; receivedTeamInvitations: { items: { id: string }[] } }>(
    `{ myTeams { id } receivedTeamInvitations { items { id } } }`,
    {},
    auth,
  );
  return { clock: clock(), me: toMe(me, extra.myTeams.length > 0, extra.receivedTeamInvitations.items.length) };
};

/** 저절로 하는 가벼운 조회 — 누구인지 · 상태만 (흐름문구 43-4). 정지 회원에게도 정상으로 온다(status SUSPENDED) */
const sessionPingQuery: Op = async (_v, auth) => {
  if (!auth) return { clock: clock(), me: null };
  const { me } = await ask<{ me: Pick<BackendMe, 'id' | 'status'> }>(`{ me { id status } }`, {}, auth);
  return { clock: clock(), me: { __typename: 'Me', id: me.id, status: me.status } };
};

const exchangeLoginCode: Op = async ({ code, codeVerifier }, auth) => {
  const r = await callBackend<{ exchangeAuthCode: { accessToken: string; expiresIn: number; me: BackendMe } }>(
    `mutation($code: String!, $codeVerifier: String) { exchangeAuthCode(code: $code, codeVerifier: $codeVerifier) { accessToken expiresIn me { id githubLogin nickname profileImageUrl status role } } }`,
    { code, codeVerifier: codeVerifier ?? null },
    auth,
  );
  // 만료 · 재사용 코드: 서버 AUTH_CODE_INVALID = 화면 계약 LOGIN_CODE_INVALID(E-05 · E-06). 이름만 다르다 (src/test/backend.ts:47 ErrorCode)
  if (r.errors?.length) {
    throw new BridgeError(r.errors.map((x) => (x.extensions?.code === 'AUTH_CODE_INVALID' ? { ...x, extensions: { ...x.extensions, code: 'LOGIN_CODE_INVALID' } } : x)));
  }
  if (!r.data) throw new BridgeError([]);
  const p = r.data.exchangeAuthCode;
  return {
    exchangeLoginCode: {
      __typename: 'AuthPayload',
      status: p.me.status,
      accessToken: p.accessToken,
      expiresAt: new Date(Date.now() + p.expiresIn * 1000).toISOString(),
      me: toMe(p.me, false, 0),
    },
  };
};

const logout: Op = async () => ({ logout: true });

/* ---------------- 주간 활동 ---------------- */

type BackendDay = { date: string; hasGrass: boolean | null; grassCount: number | null; hasRecord: boolean; recordCount: number | null };
type BackendJudgment = {
  status: string;
  skipReason: string | null;
  holdReason: string | null;
  verifiedDays: number | null;
  recordCount: number | null;
  corrected: boolean;
  judgedAt: string | null;
};
type BackendWeek = {
  weekStart: string;
  weekEnd: string;
  currentWeek: boolean;
  /**
   * 그 주에 하루라도 팀 소속이었는가 (이번 주는 월요일 00시부터 지금까지). false면 그 주는 판정 대상이 아니다.
   * 지금 소속(myTeams · 세션 hasTeam)과 다를 수 있다 — 주 중간에 마지막 팀을 잃은 회원은 이번 주 true · myTeams 0개 (Q-04, 백엔드 PM 2026-12-10)
   */
  inTeam: boolean;
  days: BackendDay[];
  verifiedDays: number | null;
  recordCount: number;
  requiredVerifiedDays: number;
  requiredRecordCount: number;
  passExpected: boolean | null;
  grassAvailable: boolean;
  grassFetchedAt: string | null;
  /** 뒤에서 새로 받는 중이라 옛 값일 수 있다 (백엔드 #135, 흐름문구 43-1 F2) */
  grassRefreshing: boolean;
  /** 서버가 위에서부터 하나만 준다. SUSPENDED_WEEK = 이번 주에 하루라도 이용 정지(판정 제외 SUSPENDED와 같은 기준, 백엔드 #129) */
  banner: 'SUSPENDED_WEEK' | 'CONTRIBUTIONS_HIDDEN' | 'GRASS_NOT_LOADED' | 'FIRST_WEEK' | 'EXEMPTION_WEEK' | null;
  judgment: BackendJudgment | null;
};

const WEEK_FIELDS = `weekStart weekEnd currentWeek inTeam verifiedDays recordCount requiredVerifiedDays requiredRecordCount
  passExpected grassAvailable grassFetchedAt grassRefreshing banner
  days { date hasGrass grassCount hasRecord recordCount }
  judgment { status skipReason holdReason verifiedDays recordCount corrected judgedAt }`;

/** 잔디 개수 → 0~4 단계 (목업 heat()의 h0~h4) */
function levelOf(count: number | null): number | null {
  if (count === null) return null;
  if (count <= 0) return 0;
  if (count <= 2) return 1;
  if (count <= 5) return 2;
  if (count <= 9) return 3;
  return 4;
}

/** 인증일인가. 기록글이 있으면 잔디와 상관없이 인증, 없는데 잔디를 모르면 null(알 수 없음) */
function verifiedOf(hasGrass: boolean | null, hasRecord: boolean): boolean | null {
  if (hasRecord || hasGrass === true) return true;
  return hasGrass === null ? null : false;
}

function toWeek(w: BackendWeek) {
  const today = todayKst();
  const needDays = Math.max(0, w.requiredVerifiedDays - (w.verifiedDays ?? 0));
  const needRecords = Math.max(0, w.requiredRecordCount - w.recordCount);
  let live = null;
  if (w.currentWeek) {
    // 이번 주 inTeam = 그 주에 하루라도 소속 (myTeams와 다를 수 있다). false = 판정 대상 아님 → NO_TEAM.
    // true면 지금 팀이 없어도 아래 규칙대로 판정 상태를 만든다 — 화면이 세션 hasTeam과 함께 봐서 '팀 잃음'(Q-04 B)을 가른다
    if (!w.inTeam) live = { status: 'EXCLUDED', skipReason: 'NO_TEAM' };
    // 제외 · 면제 주는 배너로만 가른다 — passExpected는 이 주에도 참 · 거짓이 그대로 온다 (흐름문구 40-7)
    else if (w.banner === 'SUSPENDED_WEEK') live = { status: 'EXCLUDED', skipReason: 'SUSPENDED' };
    else if (w.banner === 'FIRST_WEEK') live = { status: 'EXCLUDED', skipReason: 'FIRST_WEEK' };
    else if (w.banner === 'EXEMPTION_WEEK') live = { status: 'EXEMPT', skipReason: 'EXEMPTION_PERIOD' };
    else live = { status: w.passExpected ? 'CONDITION_MET' : 'NOT_YET', skipReason: null };
    live = { __typename: 'LiveWeekState', ...live, verifiedDaysNeeded: needDays, recordsNeeded: needRecords };
  }
  return {
    __typename: 'WeekActivity',
    weekStart: w.weekStart,
    weekEnd: w.weekEnd,
    isCurrentWeek: w.currentWeek,
    days: w.days.map((d) => ({
      __typename: 'DayActivity',
      date: d.date,
      grassCount: d.grassCount,
      grassLevel: levelOf(d.grassCount),
      // null(잔디 모름)은 null로 넘긴다 — false로 바꾸면 '기여 없음'처럼 보인다 (QA 2026-12-05 1-5)
      hasGrass: d.hasGrass,
      recordCount: d.recordCount,
      hasRecord: d.hasRecord,
      verified: verifiedOf(d.hasGrass, d.hasRecord),
      isFuture: d.date > today,
      isToday: d.date === today,
    })),
    // 서버 값 그대로. 잔디를 모르는 주는 null('—'). B3 우회(날짜별로 다시 세기)는 지웠다 — 백엔드 회귀 테스트로
    // 서버 값이 (hasGrass || hasRecord)인 날 수와 같음을 확인했고, 다시 세면 null(모름)이 기록글 수로 바뀐다 (QA 1-5, B3)
    verifiedDays: w.verifiedDays,
    recordCount: w.recordCount,
    live,
    judgment: w.judgment
      ? { __typename: 'WeeklyJudgment', id: `${w.weekStart}`, weekStart: w.weekStart, weekEnd: w.weekEnd, ...w.judgment }
      : null,
    grassStatus: w.grassAvailable ? 'OK' : 'FAILED',
    grassUpdatedAt: w.grassFetchedAt,
    grassRefreshing: w.grassRefreshing,
    privateContributionSuspected: w.banner === 'CONTRIBUTIONS_HIDDEN',
  };
}

/**
 * 잔디 인정 규칙 공지의 번호 — E-39 [설정 방법]이 갈 곳. 본 조회와 **한 요청에** 묶어 묻는다(askWithGrassRule):
 * 저절로 하는 조회(흐름문구 43-4)마다 나가므로 따로 부르면 요청이 하나씩 는다.
 * 공지 목록에서 isSystem으로 찾지 않는다 — 고정 공지가 둘(레포 보기와 저작권)이라 다른 공지가 먼저 잡힌다.
 */
const GRASS_RULE_NOTICE = 'systemNotice(key: GRASS_RULES) { id }';
/** 이 코드는 공지 번호만의 실패가 아니라 회원의 상태다 — 세션이 다루게 그대로 올린다 */
const SESSION_CODES = new Set(['UNAUTHENTICATED', 'ACCOUNT_SUSPENDED']);

/**
 * GRASS_RULE_NOTICE를 묶은 조회. 공지 번호만 실패하면 번호 없이(null) 돌려준다 — [설정 방법]이 공지 목록으로 간다.
 * 본 조회의 실패 · 세션 오류 · 연결 끊김은 ask와 같이 던진다
 */
async function askWithGrassRule<T>(query: string, variables: Vars, auth: Auth) {
  const r = await callBackend<T & { systemNotice?: { id: string } | null }>(query, variables, auth);
  const fatal = r.errors?.some((e) => !Array.isArray(e.path) || e.path[0] !== 'systemNotice' || SESSION_CODES.has(e.extensions?.code ?? ''));
  if (!r.data || fatal) throw new BridgeError(r.errors ?? [{ message: 'empty response', extensions: { code: 'INTERNAL' } }]);
  const rule = r.data.systemNotice;
  return { data: r.data as T, grassRuleNotice: rule ? { __typename: 'Notice', id: rule.id } : null };
}

async function loadWeek(weekStart: unknown, auth: Auth) {
  const { data, grassRuleNotice } = await askWithGrassRule<{ myWeeklyActivity: BackendWeek }>(
    `query($weekStart: String) { myWeeklyActivity(weekStart: $weekStart) { ${WEEK_FIELDS} } ${GRASS_RULE_NOTICE} }`,
    { weekStart: weekStart ?? null },
    auth,
  );
  return { myWeek: toWeek(data.myWeeklyActivity), grassRuleNotice };
}

type BackendWarning = { warningCount: number | null; streak: number | null; penaltyTarget: boolean | null };
async function loadWarningState(auth: Auth) {
  const { myWarningSummary: s } = await ask<{ myWarningSummary: BackendWarning & { onHold: boolean } }>(
    `{ myWarningSummary { onHold warningCount streak penaltyTarget } }`,
    {},
    auth,
  );
  // 판정 보류가 남아 있으면 서버가 숫자를 주지 않는다(null) — 0으로 두되 isOnHold로 화면이 숫자 대신 '확인 중'을 그린다
  const onHold = s.onHold;
  const active = onHold ? 0 : (s.warningCount ?? 0);
  const penalty = onHold ? false : (s.penaltyTarget ?? false);
  const streak = onHold ? 0 : (s.streak ?? 0);
  return {
    __typename: 'WarningState',
    isOnHold: onHold,
    activeCount: active,
    isPenaltyTarget: penalty,
    consecutivePasses: streak,
    weeksUntilDeduction: onHold || penalty || active === 0 ? null : Math.max(0, 2 - streak),
    byCategory: [],
  };
}

const homeQuery: Op = async (_v, auth) => {
  const [{ myWeek, grassRuleNotice }, state] = await Promise.all([loadWeek(null, auth), loadWarningState(auth)]);
  return {
    clock: clock(),
    myWeek,
    myWarnings: { __typename: 'MyWarnings', state, history: [] },
    grassRuleNotice,
  };
};

const homeNoticesQuery: Op = async (_v, auth) => {
  const { notices } = await ask<{ notices: { items: BackendNotice[] } }>(`{ notices { items { ${NOTICE_FIELDS} } } }`, {}, auth);
  const items = notices.items.map((n) => ({ __typename: 'Notice', ...n }));
  return {
    notices: {
      __typename: 'NoticeConnection',
      nodes: items.slice(0, 3),
      pageInfo: { __typename: 'PageInfo', hasNextPage: items.length > 3, endCursor: null },
    },
  };
};

const weeklyQuery: Op = async ({ weekStart }, auth) => {
  const { myWeek, grassRuleNotice } = await loadWeek(weekStart, auth);
  return { clock: clock(), myWeek, grassRuleNotice };
};

const weeklyHistoryQuery: Op = async ({ memberId, after }, auth) => {
  const { myJudgmentHistory: h } = await ask<{
    myJudgmentHistory: { items: (BackendJudgment & { weekStart: string; weekEnd: string })[]; nextCursor: string | null };
  }>(
    `query($after: String) { myJudgmentHistory(after: $after) { items { weekStart weekEnd status skipReason holdReason verifiedDays recordCount corrected } nextCursor } }`,
    { after: after ?? null },
    auth,
  );
  return {
    member: {
      __typename: 'Member',
      id: memberId,
      judgmentHistory: {
        __typename: 'WeeklyJudgmentConnection',
        nodes: h.items.map((i) => ({ __typename: 'WeeklyJudgment', id: i.weekStart, ...i })),
        pageInfo: { __typename: 'PageInfo', hasNextPage: h.nextCursor !== null, endCursor: h.nextCursor },
      },
    },
  };
};

/* ---------------- 팀 목록 ---------------- */

const teamListQuery: Op = async (_v, auth) => {
  const d = await ask<{
    me: { id: string };
    myTeams: { id: string; name: string; imageUrl: string | null; isPublic: boolean; isLeader: boolean; memberCount: number; weekSummary: { passCount: number; notYetCount: number } }[];
    receivedTeamInvitations: { items: { id: string }[] };
  }>(
    `{ me { id } myTeams { id name imageUrl isPublic isLeader memberCount weekSummary { passCount notYetCount } } receivedTeamInvitations { items { id } } }`,
    {},
    auth,
  );
  return {
    me: { __typename: 'Me', id: d.me.id, pendingInvitationCount: d.receivedTeamInvitations.items.length },
    myTeams: d.myTeams.map((t) => ({
      __typename: 'Team',
      id: t.id,
      name: t.name,
      imageUrl: t.imageUrl,
      isPublic: t.isPublic,
      viewerRole: t.isLeader ? 'LEADER' : 'MEMBER',
      memberCount: t.memberCount,
      currentWeekSummary: { __typename: 'TeamWeekSummary', passCount: t.weekSummary.passCount, notYetCount: t.weekSummary.notYetCount },
    })),
  };
};

/* ---------------- 게시판 ---------------- */

type BackendPost = {
  id: string;
  authorId: string;
  author: { id: string; nickname: string; profileImageUrl: string | null };
  teamId: string | null;
  teamName: string | null;
  type: 'TROUBLESHOOTING' | 'DEVLOG';
  title: string;
  sections: Record<string, string | null>;
  tags: string[];
  isRecord: boolean;
  createdAt: string;
  updatedAt: string;
  commentCount: number;
};
type BackendComment = { id: string; authorId: string; author: BackendPost['author']; content: string; createdAt: string; updatedAt: string };
type Viewer = { id: string; role: string; leaderTeamIds: Set<string>; teamIds: Set<string> };

const POST_FIELDS = `id authorId author { id nickname profileImageUrl } teamId teamName type title tags isRecord createdAt updatedAt commentCount
  sections { problem cause solution did learned }`;
const COMMENT_FIELDS = `id authorId author { id nickname profileImageUrl } content createdAt updatedAt`;

const SECTION_KEYS: Record<BackendPost['type'], string[]> = {
  TROUBLESHOOTING: ['problem', 'cause', 'solution'],
  DEVLOG: ['did', 'learned'],
};

async function loadViewer(auth: Auth): Promise<Viewer> {
  const d = await ask<{ me: { id: string; role: string }; myTeams: { id: string; isLeader: boolean }[] }>(
    `{ me { id role } myTeams { id isLeader } }`,
    {},
    auth,
  );
  return {
    id: d.me.id,
    role: d.me.role,
    leaderTeamIds: new Set(d.myTeams.filter((t) => t.isLeader).map((t) => t.id)),
    teamIds: new Set(d.myTeams.map((t) => t.id)),
  };
}

const publicTeamOf = (p: BackendPost) =>
  p.teamId && p.teamName ? { __typename: 'Team', id: p.teamId, name: p.teamName } : null;
const memberOf = (a: BackendPost['author']) => ({ __typename: 'Member', ...a });
const canEdit = (v: Viewer, authorId: string, teamId: string | null) =>
  v.id === authorId || (teamId !== null && v.leaderTeamIds.has(teamId));

function toSections(p: BackendPost) {
  return SECTION_KEYS[p.type].map((k) => ({ __typename: 'PostSection', key: k.toUpperCase(), body: p.sections[k] ?? null }));
}

/** 프론트 PostSectionInput[] → 백엔드 PostSectionsInput 객체 */
function sectionsInput(list: unknown): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const s of (list as { key: string; body?: string | null }[]) ?? []) out[s.key.toLowerCase()] = s.body ?? null;
  return out;
}

function toPostNode(p: BackendPost, v: Viewer) {
  return {
    __typename: 'Post',
    id: p.id,
    type: p.type,
    title: p.title,
    sections: toSections(p),
    tags: p.tags,
    author: memberOf(p.author),
    publicTeam: publicTeamOf(p),
    isRecord: p.isRecord,
    // E-28: 서버에 필드가 없다. 작성일(createdAt, KST)의 주가 이번 주보다 앞이면 끝난 주로 본다 (판정 전 월요일 새벽 · 보류 주는 구분 못 함)
    inFinalizedWeek: mondayOf(p.createdAt.slice(0, 10)) < mondayOf(todayKst()),
    createdAt: p.createdAt,
    updatedAt: p.updatedAt === p.createdAt ? null : p.updatedAt,
    commentCount: p.commentCount,
    viewerCanEdit: canEdit(v, p.authorId, p.teamId),
    // 작성자, 또는 관리자(관리자 삭제 adminDeletePost)
    viewerCanDelete: v.id === p.authorId || v.role === 'ADMIN',
    viewerIsAuthor: v.id === p.authorId,
    editTeamId: p.teamId && v.teamIds.has(p.teamId) ? p.teamId : null,
  };
}

function toCommentNode(c: BackendComment, p: Pick<BackendPost, 'teamId'>, v: Viewer) {
  return {
    __typename: 'Comment',
    id: c.id,
    content: c.content,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt === c.createdAt ? null : c.updatedAt,
    author: memberOf(c.author),
    viewerCanEdit: canEdit(v, c.authorId, p.teamId),
    viewerCanDelete: v.id === c.authorId || v.role === 'ADMIN',
  };
}

const pageInfo = (next: string | null) => ({ __typename: 'PageInfo', hasNextPage: next !== null, endCursor: next });

type Filter = { type?: BackendPost['type'] | null; tag?: string | null; query?: string | null };
const postsArgs = (f: Filter) => ({ type: f.type ?? 'TROUBLESHOOTING', tag: f.tag ?? null, q: f.query ?? null });

const postListQuery: Op = async ({ filter, after }, auth) => {
  const f = filter as Filter;
  // 건수를 세려고 서버가 그 종류의 글을 모두 읽는다. 화면은 검색 결과 안내에만 쓴다 (부하 측정 2026-12-26)
  const total = f.query ? 'totalCount' : '';
  const [d, v] = await Promise.all([
    ask<{ posts: { items: BackendPost[]; nextCursor: string | null; totalCount?: number } }>(
      `query($type: PostType!, $tag: String, $q: String, $after: String) {
        posts(type: $type, tag: $tag, q: $q, after: $after) { items { ${POST_FIELDS} } nextCursor ${total} } }`,
      { ...postsArgs(f), after: after ?? null },
      auth,
    ),
    loadViewer(auth),
  ]);
  return {
    posts: {
      __typename: 'PostConnection',
      nodes: d.posts.items.map((p) => toPostNode(p, v)),
      pageInfo: pageInfo(d.posts.nextCursor),
      totalCount: d.posts.totalCount ?? null,
    },
  };
};

const postTypeCountsQuery: Op = async ({ filter }, auth) => {
  const f = filter as Filter;
  const count = async (type: BackendPost['type']) =>
    (
      await ask<{ posts: { totalCount: number } }>(
        `query($type: PostType!, $tag: String, $q: String) { posts(type: $type, tag: $tag, q: $q) { totalCount } }`,
        postsArgs({ ...f, type }),
        auth,
      )
    ).posts.totalCount;
  const [troubleshooting, devlog] = await Promise.all([count('TROUBLESHOOTING'), count('DEVLOG')]);
  return { postTypeCounts: { __typename: 'PostTypeCounts', troubleshooting, devlog } };
};

/** 종류(type)를 그대로 넘긴다. 생략하면 서버가 두 종류 전체로 센다 */
const postTagsQuery: Op = async ({ type }, auth) => {
  const { popularTags } = await ask<{ popularTags: { tag: string; count: number }[] }>(
    `query($type: PostType) { popularTags(type: $type) { tag count } }`,
    { type: type ?? null },
    auth,
  );
  return { popularTags: popularTags.slice(0, 10).map((t) => ({ __typename: 'TagCount', ...t })) };
};

/** 글 한 건 조회. 삭제된 글 → DeletedPost, 없는 글 → null (프론트 계약) */
async function lookupPost(id: unknown, auth: Auth, after: unknown = null) {
  const r = await callBackend<{ post: BackendPost & { comments: { items: BackendComment[]; nextCursor: string | null } } }>(
    `query($id: ID!, $after: String) { post(id: $id) { ${POST_FIELDS} comments(after: $after) { items { ${COMMENT_FIELDS} } nextCursor } } }`,
    { id, after },
    auth,
  );
  const code = r.errors?.[0]?.extensions?.code;
  if (code === 'POST_DELETED') return { post: { __typename: 'DeletedPost', id: String(id), deletedAt: null } };
  if (code === 'NOT_FOUND') return { post: null };
  if (r.errors?.length || !r.data) throw new BridgeError(r.errors ?? []);
  const v = await loadViewer(auth);
  const p = r.data.post;
  return {
    post: {
      ...toPostNode(p, v),
      comments: {
        __typename: 'CommentConnection',
        nodes: p.comments.items.map((c) => toCommentNode(c, p, v)),
        pageInfo: pageInfo(p.comments.nextCursor),
        totalCount: p.commentCount,
      },
    },
  };
}

const postDetailQuery: Op = ({ id, after }, auth) => lookupPost(id, auth, after);
const postEditorPostQuery: Op = ({ id }, auth) => lookupPost(id, auth);

const postEditorTeamsQuery: Op = async (_v, auth) => {
  const { myTeams } = await ask<{ myTeams: { id: string; name: string; isPublic: boolean }[] }>(
    `{ myTeams { id name isPublic } }`,
    {},
    auth,
  );
  return { clock: clock(), myTeams: myTeams.map((t) => ({ __typename: 'Team', ...t })) };
};

const postWrite =
  (mode: 'create' | 'update'): Op =>
  async (vars, auth) => {
    const i = vars.input as { type?: string; title: string; sections: unknown; tags: string[]; teamId?: string | null };
    const input = {
      ...(mode === 'create' ? { type: i.type } : {}),
      title: i.title,
      sections: sectionsInput(i.sections),
      tags: i.tags,
      teamId: i.teamId ?? null,
    };
    const field = mode === 'create' ? 'createPost' : 'updatePost';
    const d = await ask<Record<string, BackendPost>>(
      mode === 'create'
        ? `mutation($input: CreatePostInput!) { createPost(input: $input) { ${POST_FIELDS} } }`
        : `mutation($id: ID!, $input: UpdatePostInput!) { updatePost(id: $id, input: $input) { ${POST_FIELDS} } }`,
      mode === 'create' ? { input } : { id: vars.id, input },
      auth,
    );
    const v = await loadViewer(auth);
    return { [field]: toPostNode(d[field]!, v) };
  };

/** 작성자는 deletePost, 남의 글이면(FORBIDDEN) 관리자 삭제로 한 번 더 */
const postDelete: Op = async ({ id }, auth) => {
  const r = await callBackend<{ deletePost: boolean }>(`mutation($id: ID!) { deletePost(id: $id) }`, { id }, auth);
  if (r.errors?.[0]?.extensions?.code === 'FORBIDDEN') {
    const a = await ask<{ adminDeletePost: boolean }>(`mutation($id: ID!) { adminDeletePost(postId: $id) }`, { id }, auth);
    return { deletePost: a.adminDeletePost };
  }
  if (r.errors?.length || !r.data) throw new BridgeError(r.errors ?? []);
  return { deletePost: r.data.deletePost };
};

const commentWrite =
  (kind: 'add' | 'update'): Op =>
  async (vars, auth) => {
    const d = await ask<Record<string, BackendComment>>(
      kind === 'add'
        ? `mutation($postId: ID!, $content: String!) { createComment(postId: $postId, content: $content) { ${COMMENT_FIELDS} } }`
        : `mutation($id: ID!, $content: String!) { updateComment(id: $id, content: $content) { ${COMMENT_FIELDS} } }`,
      vars,
      auth,
    );
    const c = d[kind === 'add' ? 'createComment' : 'updateComment']!;
    return {
      [kind === 'add' ? 'addComment' : 'updateComment']: {
        __typename: 'Comment',
        id: c.id,
        content: c.content,
        createdAt: c.createdAt,
        updatedAt: c.updatedAt === c.createdAt ? null : c.updatedAt,
      },
    };
  };

const commentDelete: Op = async ({ id }, auth) => {
  const r = await callBackend<{ deleteComment: boolean }>(`mutation($id: ID!) { deleteComment(id: $id) }`, { id }, auth);
  if (r.errors?.[0]?.extensions?.code === 'FORBIDDEN') {
    const a = await ask<{ adminDeleteComment: boolean }>(`mutation($id: ID!) { adminDeleteComment(commentId: $id) }`, { id }, auth);
    return { deleteComment: a.adminDeleteComment };
  }
  if (r.errors?.length || !r.data) throw new BridgeError(r.errors ?? []);
  return { deleteComment: r.data.deleteComment };
};

/**
 * 서버가 총건수를 주지 않는 목록의 totalCount. 다음 쪽이 없으면 받은 건수가 곧 총건수이고, 있으면 모른다(null).
 * 첫 페이지 건수(최대 20)를 총건수처럼 보이지 않게 한다 (QA 2026-12-05 1-8, flow-copy 1-8).
 */
function knownTotal(items: readonly unknown[], nextCursor: string | null, after: unknown): number | null {
  // 두 번째 쪽부터는 받은 건수가 그 쪽 건수일 뿐이다. 더 보기는 totalCount를 새 값으로 덮어쓰므로 모름으로 둔다
  return after == null && nextCursor === null ? items.length : null;
}

/* ---------------- 프로필 ---------------- */

type BackendProfile = {
  id: string;
  nickname: string;
  githubLogin: string;
  profileImageUrl: string | null;
  postCount: number;
  commentCount: number;
  /** joinedOn = GitHub 가입일. 전체 이력 캐시가 없으면 null */
  grass: { from: string; to: string; joinedOn: string | null; fetchedAt: string; days: { date: string; count: number }[] } | null;
  /** 내 잔디를 뒤에서 새로 받는 중. 남의 프로필은 늘 false (백엔드 #135) */
  grassRefreshing: boolean;
  /** 백엔드 ProfileGrassStatus. 화면은 IDENTITY_MISMATCH(E-08)만 따로 본다 — 나머지는 grass 유무로 OK · FAILED */
  grassStatus?: 'OK' | 'NOT_LOADED' | 'IDENTITY_MISMATCH' | 'CONTRIBUTIONS_HIDDEN';
  warning: { onHold: boolean; warningCount: number | null; penaltyTarget: boolean | null };
  /** isLeader는 이 프로필의 회원 기준 (profile.graphqls ProfileTeam) */
  teams: { id: string; name: string; description: string | null; imageUrl: string | null; memberCount: number; isLeader: boolean }[];
  teamWarnings: { onHold: boolean; teams: { name: string; count: number }[] };
  /** 내 프로필이면 null (profile.graphqls inviteOptions) */
  inviteOptions?: { teamId: string; teamName: string; invited: boolean; myInvitationId: string | null }[] | null;
};

/** GitHub처럼 그 사람의 최댓값 대비 4단계 (0은 0단계) */
function relativeLevel(count: number, days: { count: number }[]): number {
  if (count <= 0) return 0;
  const max = days.reduce((m, d) => Math.max(m, d.count), 0);
  return Math.max(1, Math.min(4, Math.ceil((count / max) * 4)));
}

const labelKind = (name: string) => (name === '비공개 팀' ? 'PRIVATE' : name === '삭제된 팀' ? 'DELETED' : 'PUBLIC');

/**
 * 프로필 잔디를 화면 계약의 '최근 12개월'로 자른다 (QA 2026-12-08 D2).
 * 백엔드 profile.grass는 두 캐시 중 하나다(GLog-Backend ProfileService.grass):
 * - 전체 이력 캐시: from = GitHub 가입일 → 여러 해 (GrassHistoryCacheService.refresh)
 * - 매일 캐시: from = 지난 주 월요일 → 8~14일 (GrassCacheService.defaultFrom)
 * 그대로 넘기면 달력이 여러 해를 그리고 총 기여가 모든 해의 합이 된다. 마지막 날 기준 365일(GrassHeatmap과 같은 칸)만 남긴다.
 */
const GRASS_WINDOW_DAYS = 365;
function lastYearGrass(g: { from: string; to: string; days: { date: string; count: number }[] }) {
  const windowStart = addDays(g.to, -(GRASS_WINDOW_DAYS - 1));
  const days = g.days.filter((d) => d.date >= windowStart);
  return { from: g.from > windowStart ? g.from : windowStart, days };
}

const profileQuery: Op = async ({ id }, auth) => {
  const { data, grassRuleNotice } = await askWithGrassRule<{ profile: BackendProfile }>(
    `query($id: ID!) { profile(memberId: $id) {
      id nickname githubLogin profileImageUrl postCount commentCount
      grass { from to joinedOn fetchedAt days { date count } }
      grassStatus grassRefreshing
      warning { onHold warningCount penaltyTarget }
      teams { id name description imageUrl memberCount isLeader }
      teamWarnings { onHold teams { name count } }
      inviteOptions { teamId teamName invited myInvitationId } }
      ${GRASS_RULE_NOTICE} }`,
    { id },
    auth,
  );
  const p = data.profile;
  const year = p.grass ? lastYearGrass(p.grass) : null;
  return {
    clock: clock(),
    member: {
      __typename: 'Member',
      id: p.id,
      nickname: p.nickname,
      githubLogin: p.githubLogin,
      profileImageUrl: p.profileImageUrl,
      postCount: p.postCount,
      commentCount: p.commentCount,
      grassCalendar: {
        __typename: 'GrassCalendar',
        // IDENTITY_MISMATCH(E-08)는 서버 상태 그대로 — 잔디 [새로고침]이 이 상태에서 사라지고 [다시 로그인]이 보인다(흐름문구 27-2).
        // CONTRIBUTIONS_HIDDEN(E-39)은 아직 잇지 않았다(privateContributionSuspected false 그대로)
        status: p.grassStatus === 'IDENTITY_MISMATCH' ? 'IDENTITY_MISMATCH' : p.grass ? 'OK' : 'FAILED',
        updatedAt: p.grass?.fetchedAt ?? null,
        grassRefreshing: p.grassRefreshing,
        from: year?.from ?? null,
        joinedOn: p.grass?.joinedOn ?? null,
        // 배포 서버에는 총합 필드가 없어 날짜별 기여 수를 더한다 — 달력과 같은 최근 365일만
        totalContributions: (year?.days ?? []).reduce((sum, g) => sum + g.count, 0),
        days: (year?.days ?? []).map((g) => ({ __typename: 'GrassDay', date: g.date, count: g.count, level: relativeLevel(g.count, year?.days ?? []) })),
        privateContributionSuspected: false,
      },
      warningState: {
        __typename: 'WarningState',
        // 판정 보류가 남아 있으면 경고 합계 · 팀별 경고를 서버가 계산하지 않는다 (profile.graphqls ProfileWarning.onHold)
        isOnHold: p.warning.onHold || p.teamWarnings.onHold,
        activeCount: p.warning.warningCount ?? 0,
        isPenaltyTarget: p.warning.penaltyTarget ?? false,
        consecutivePasses: 0,
        weeksUntilDeduction: null,
        byCategory: p.teamWarnings.teams.map((t) => ({
          __typename: 'CategoryWarningCount',
          label: { __typename: 'TeamLabel', kind: labelKind(t.name), name: labelKind(t.name) === 'PUBLIC' ? t.name : null },
          count: t.count,
        })),
      },
      publicTeams: p.teams.map((t) => ({
        __typename: 'ProfileTeam',
        isLeader: t.isLeader,
        team: { __typename: 'Team', id: t.id, name: t.name, description: t.description, imageUrl: t.imageUrl, memberCount: t.memberCount },
      })),
      inviteOptions: p.inviteOptions?.map((o) => ({ __typename: 'ProfileInviteOption', ...o })) ?? null,
    },
    grassRuleNotice,
  };
};

/** 소속 팀 카드의 '이번 주 통과'. 서버의 weekSummary는 비울 수 없는 칸이라 프로필과 한 조회에 넣으면 실패가 프로필 전체로 번진다 (흐름문구 47-2) */
const profileTeamWeeksQuery: Op = async ({ id }, auth) => {
  const { profile } = await ask<{ profile: { id: string; teams: { id: string; weekSummary: { passCount: number } }[] } }>(
    `query($id: ID!) { profile(memberId: $id) { id teams { id weekSummary { passCount } } } }`,
    { id },
    auth,
  );
  return {
    member: {
      __typename: 'Member',
      id: profile.id,
      publicTeamWeeks: profile.teams.map((t) => ({ __typename: 'ProfileTeamWeek', teamId: t.id, passCount: t.weekSummary.passCount })),
    },
  };
};

/* ---------------- 프로필 GitHub 구역 (흐름문구 38절 · 백엔드 #126) ---------------- */

type BackendGitHubRepo = {
  nameWithOwner: string;
  name: string;
  url: string;
  description: string | null;
  primaryLanguage: string | null;
  languageColor: string | null;
  stargazerCount: number;
  forkCount: number;
  isFork: boolean;
  /** 전체 레포에만 고른다 — 고정한 레포에는 날짜를 보이지 않는다(38-3) */
  pushedAt?: string | null;
  /** 고정한 레포에만 고른다 — 조직 레포면 사이트 안에서 연다 (백엔드 #151) */
  ownerIsOrganization?: boolean;
};
type BackendGitHub = {
  status: 'OK' | 'NOT_LOADED' | 'IDENTITY_MISMATCH';
  fetchedAt: string | null;
  /** 뒤에서 다시 받는 중 (백엔드 #166) */
  refreshing: boolean;
  repositoryCount: number | null;
  repositories: BackendGitHubRepo[];
  pinnedRepositories: BackendGitHubRepo[];
  organizationsStatus: 'OK' | 'NO_PERMISSION' | 'ERROR' | 'NOT_LOADED';
  organizations: { login: string; url: string; avatarUrl: string | null }[];
  projectsStatus: 'OK' | 'NO_PERMISSION' | 'ERROR' | 'NOT_LOADED';
  projectCount: number | null;
  projects: { title: string; url: string; shortDescription: string | null; closed: boolean; updatedAt: string }[];
};
const GITHUB_REPO = 'nameWithOwner name url description primaryLanguage languageColor stargazerCount forkCount isFork';

/** 프로필 조회와 따로 부른다 — 한 요청으로 묶으면 백엔드 복잡도 한도(50)를 넘는다. 값은 서버 차례 그대로 */
const profileGitHubQuery: Op = async ({ id }, auth) => {
  const { profile } = await ask<{ profile: { id: string; nickname: string; github: BackendGitHub } }>(
    `query($id: ID!) { profile(memberId: $id) { id nickname github {
      status fetchedAt refreshing repositoryCount
      repositories { ${GITHUB_REPO} pushedAt }
      pinnedRepositories { ${GITHUB_REPO} ownerIsOrganization }
      organizationsStatus organizations { login url avatarUrl }
      projectsStatus projectCount projects { title url shortDescription closed updatedAt } } } }`,
    { id },
    auth,
  );
  const g = profile.github;
  return {
    member: {
      __typename: 'Member',
      id: profile.id,
      nickname: profile.nickname,
      github: {
        __typename: 'ProfileGitHub',
        ...g,
        repositories: g.repositories.map((r) => ({ __typename: 'GitHubRepository', ...r })),
        pinnedRepositories: g.pinnedRepositories.map((r) => ({ __typename: 'GitHubRepository', ...r })),
        organizations: g.organizations.map((o) => ({ __typename: 'GitHubOrganization', ...o })),
        projects: g.projects.map((p) => ({ __typename: 'GitHubProject', ...p })),
      },
    },
  };
};

/* ---------------- 헤더 회원 검색 (흐름문구 29절 · 백엔드 #122) ---------------- */

/** 순서 · 대상(활성 회원만)은 서버가 정한다 — 받은 그대로 넘긴다 */
const headerMemberSearchQuery: Op = async ({ query, first }, auth) => {
  const { searchMembers } = await ask<{ searchMembers: { id: string; nickname: string; githubLogin: string; profileImageUrl: string | null }[] }>(
    `query($query: String!, $first: Int) { searchMembers(query: $query, first: $first) { id nickname githubLogin profileImageUrl } }`,
    { query, first: first ?? 5 },
    auth,
  );
  return { searchMembers: searchMembers.map((m) => ({ __typename: 'Member', ...m })) };
};

/* ---------------- 잔디 [새로고침] (흐름문구 27절 · 백엔드 #115 · #117) ---------------- */

/**
 * refreshMyGrass — 두 시각은 다른 연산(grassFetchedAt 등)처럼 받은 그대로 넘긴다(오프셋 없는 KST, parseServerDateTime이 읽는다).
 * 오류(GRASS_REFRESH_TOO_SOON의 extensions.retryAfterSeconds · reason 포함)는 ask가 그대로 BridgeError로 넘긴다
 */
const refreshMyGrass: Op = async (_v, auth) => {
  const { refreshMyGrass: r } = await ask<{ refreshMyGrass: { fetchedAt: string; nextAvailableAt: string } }>(
    `mutation { refreshMyGrass { fetchedAt nextAvailableAt } }`,
    {},
    auth,
  );
  return { refreshMyGrass: { __typename: 'GrassRefreshResult', fetchedAt: r.fetchedAt, nextAvailableAt: r.nextAvailableAt } };
};

/* ---------------- 활동 내역 (흐름문구 28절 · 28-15 · 백엔드 #125 · #133) ---------------- */

type BackendActivityLog = {
  period: 'THIS_WEEK' | 'THIS_YEAR';
  from: string;
  to: string;
  today: string;
  /** THIS_YEAR면 빈 목록 */
  days: { date: string; contributionCount: number | null; recordCount: number; commentCount: number }[];
  /** THIS_WEEK면 빈 목록 */
  months: { month: string; contributionCount: number | null; unknownDays: number; recordCount: number; commentCount: number }[];
  grassStatus: 'OK' | 'NOT_LOADED' | 'IDENTITY_MISMATCH' | 'CONTRIBUTIONS_HIDDEN';
  contributionsHidden: boolean;
  /** GitHub 가입일 (profile.grass.joinedOn과 같은 값). 모르면 null */
  joinedOn: string | null;
  grassFetchedAt: string | null;
  /** 내 것만 묻는다 — 남의 것은 늘 false라 고르지 않는다 (백엔드 #135) */
  grassRefreshing?: boolean;
};
const ACTIVITY_LOG_FIELDS =
  'period from to today days { date contributionCount recordCount commentCount } months { month contributionCount unknownDays recordCount commentCount } grassStatus contributionsHidden joinedOn grassFetchedAt';

/**
 * 백엔드 ActivityLog → 화면 계약 ActivityLog.
 * grassStatus는 백엔드 ProfileGrassStatus다: NOT_LOADED(캐시 없음) = 화면 FAILED(E-32), CONTRIBUTIONS_HIDDEN은 따로 오는
 * contributionsHidden이 같은 뜻이라 잔디 상태로는 OK다(기여 수는 받은 그대로 그린다, 28-4).
 * 남의 것은 아이디 변경을 '못 불러옴'과 같게 보인다(28-7 · 1-4 남의 프로필 규칙) — 서버가 그대로 주어도 화면 계약에서 가린다
 */
function toActivityLog(a: BackendActivityLog, own: boolean) {
  const grassStatus =
    a.grassStatus === 'NOT_LOADED' ? 'FAILED' : a.grassStatus === 'IDENTITY_MISMATCH' ? (own ? 'IDENTITY_MISMATCH' : 'FAILED') : 'OK';
  return {
    __typename: 'ActivityLog',
    period: a.period,
    from: a.from,
    to: a.to,
    today: a.today,
    days: a.days.map((d) => ({ __typename: 'ActivityLogDay', ...d })),
    months: a.months.map((m) => ({ __typename: 'ActivityLogMonth', ...m })),
    grassStatus,
    contributionsHidden: a.contributionsHidden,
    joinedOn: a.joinedOn,
    grassUpdatedAt: a.grassFetchedAt,
    grassRefreshing: a.grassRefreshing ?? false,
  };
}

const myActivityLogQuery: Op = async ({ period }, auth) => {
  const { myActivityLog } = await ask<{ myActivityLog: BackendActivityLog }>(
    `query($period: ActivityPeriod!) { myActivityLog(period: $period) { ${ACTIVITY_LOG_FIELDS} grassRefreshing } }`,
    { period },
    auth,
  );
  return { clock: clock(), myActivityLog: toActivityLog(myActivityLog, true) };
};

const memberActivityLogQuery: Op = async ({ memberId, period }, auth) => {
  const { memberActivityLog } = await ask<{ memberActivityLog: BackendActivityLog }>(
    `query($memberId: ID!, $period: ActivityPeriod!) { memberActivityLog(memberId: $memberId, period: $period) { ${ACTIVITY_LOG_FIELDS} } }`,
    { memberId, period },
    auth,
  );
  return { memberActivityLog: toActivityLog(memberActivityLog, false) };
};

type BackendProfileWeek = {
  weekStart: string;
  weekEnd: string;
  result: string;
  verifiedDays: number | null;
  recordCount: number | null;
  /** 첫 참가 주만 FIRST_WEEK. 이용 정지로 제외된 주 · 면제 주는 사유 없이 null (profile-history.graphqls) */
  skipReason: string | null;
  onHold: boolean;
};
const PROFILE_WEEK = 'weekStart weekEnd result verifiedDays recordCount skipReason onHold';

const profileHistoryQuery: Op = async ({ id, after }, auth) => {
  const { profile } = await ask<{ profile: { judgmentHistory: { items: BackendProfileWeek[]; nextCursor: string | null } } }>(
    `query($id: ID!, $after: String) { profile(memberId: $id) { judgmentHistory(after: $after) { items { ${PROFILE_WEEK} } nextCursor } } }`,
    { id, after: after ?? null },
    auth,
  );
  const items = profile.judgmentHistory.items;
  // 서버 IN_PROGRESS는 두 가지다 (흐름문구 20-5, onHold로 가름 — 사용자 결정 2026-12-10)
  // - 이번 주 진행 중 행(onHold false): 첫 페이지 맨 위에만 하나 → 첫 줄 '진행 중'(currentWeek)
  // - 저장된 보류 주(onHold true): 버리지 않고 이력의 HOLD 행('확인 중')으로 넘긴다. 다음 페이지에서도 같다
  // 다음 페이지를 붙일 때 currentWeek가 null로 덮여 '진행 중' 줄이 사라지지 않게 첫 페이지를 한 번 더 본다
  const isCurrentWeek = (i: BackendProfileWeek) => i.result === 'IN_PROGRESS' && !i.onHold;
  const firstPage = after
    ? (
        await ask<{ profile: { judgmentHistory: { items: BackendProfileWeek[] } } }>(
          `query($id: ID!) { profile(memberId: $id) { judgmentHistory { items { ${PROFILE_WEEK} } } } }`,
          { id },
          auth,
        )
      ).profile.judgmentHistory.items
    : items;
  const current = firstPage.find(isCurrentWeek);
  const rows = items.filter((i) => !isCurrentWeek(i));
  return {
    member: {
      __typename: 'Member',
      id,
      currentWeek: current
        ? { __typename: 'WeekActivity', weekStart: current.weekStart, verifiedDays: current.verifiedDays, recordCount: current.recordCount }
        : null,
      judgmentHistory: {
        __typename: 'WeeklyJudgmentConnection',
        nodes: rows.map((r) => ({
          __typename: 'WeeklyJudgment',
          id: r.weekStart,
          weekStart: r.weekStart,
          // 여기 남은 IN_PROGRESS는 보류 주뿐이다 → 화면 계약 HOLD. 인증일 · 기록글은 서버 값(null) 그대로
          status: r.result === 'IN_PROGRESS' ? 'HOLD' : r.result,
          // 서버 값 그대로 — 사유가 null인 제외 주는 '제외'로 보인다. 화면이 추측해 채우지 않는다 (흐름문구 40-7)
          skipReason: r.skipReason,
          verifiedDays: r.verifiedDays,
          recordCount: r.recordCount,
        })),
        pageInfo: pageInfo(profile.judgmentHistory.nextCursor),
      },
    },
  };
};

/* ---------------- 팀 만들기 · 참가 · 받은 초대 ---------------- */

type BackendTeam = {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  isPublic: boolean;
  isLeader: boolean;
  memberCount: number;
  joinedAt: string | null;
};
const TEAM_FIELDS = 'id name description imageUrl isPublic isLeader memberCount joinedAt';
type BackendNextLeader = { id: string; nickname: string; githubLogin: string; profileImageUrl: string | null };
/** 팀장이 나가면 이어받을 사람 (흐름문구 30-2). 순서는 서버만 정한다 */
const NEXT_LEADER = 'nextLeader { id nickname githubLogin profileImageUrl }';
const toNextLeader = (p: BackendNextLeader | null | undefined) =>
  p ? { __typename: 'TeamPerson', id: p.id, nickname: p.nickname, githubLogin: p.githubLogin, profileImageUrl: p.profileImageUrl } : null;
/**
 * 내 역할: 팀장 → LEADER, 참가 시각이 있으면 MEMBER, 없으면 비소속(null).
 * 서버는 팀원이 아닌 시스템 관리자에게도 팀을 주고 그때 joinedAt이 null이다 (team.graphqls, Q-18)
 */
const viewerRoleOf = (t: Pick<BackendTeam, 'isLeader' | 'joinedAt'>) => (t.isLeader ? 'LEADER' : t.joinedAt ? 'MEMBER' : null);
const toTeam = (t: BackendTeam) => ({
  __typename: 'Team',
  id: t.id,
  name: t.name,
  description: t.description,
  imageUrl: t.imageUrl,
  isPublic: t.isPublic,
  viewerRole: viewerRoleOf(t),
  memberCount: t.memberCount,
});

/** 백엔드 오류 코드 → 화면 계약 코드 (같은 뜻, 이름만 다름) */
const TEAM_ERROR_ALIASES: Record<string, string> = {
  TEAM_CODE_NOT_FOUND: 'INVITE_CODE_NOT_FOUND',
  TEAM_ALREADY_JOINED: 'ALREADY_TEAM_MEMBER',
  INVITATION_ALREADY_JOINED: 'ALREADY_TEAM_MEMBER',
  INVITEE_ALREADY_MEMBER: 'ALREADY_TEAM_MEMBER',
  LEADER_LAST_MEMBER: 'LAST_MEMBER',
  EXEMPTION_REQUEST_DUPLICATE: 'EXEMPTION_DUPLICATE',
  ALREADY_HANDLED: 'CONFLICT',
};
async function askTeam<T>(query: string, vars: Record<string, unknown>, auth: Auth): Promise<T> {
  try {
    return await ask<T>(query, vars, auth);
  } catch (e) {
    if (e instanceof BridgeError) {
      throw new BridgeError(
        e.errors.map((err) => {
          const code = err.extensions?.code;
          return code && TEAM_ERROR_ALIASES[code] ? { ...err, extensions: { ...err.extensions, code: TEAM_ERROR_ALIASES[code] } } : err;
        }),
      );
    }
    throw e;
  }
}

const teamInvitationsQuery: Op = async (_v, auth) => {
  const d = await ask<{
    me: { id: string };
    receivedTeamInvitations: {
      items: { id: string; teamId: string; teamName: string; invitedBy: { id: string; nickname: string }; createdAt: string }[];
    };
  }>(`{ me { id } receivedTeamInvitations { items { id teamId teamName invitedBy { id nickname } createdAt } } }`, {}, auth);
  const items = d.receivedTeamInvitations.items;
  return {
    me: { __typename: 'Me', id: d.me.id, pendingInvitationCount: items.length },
    myInvitations: items.map((i) => ({
      __typename: 'ReceivedInvitation',
      id: i.id,
      createdAt: i.createdAt,
      team: { __typename: 'Team', id: i.teamId, name: i.teamName },
      // 실제로 보낸 사람(팀장 또는 관리자). 예전 초대는 서버가 현재 팀장으로 채운다 (Q-20, 흐름문구 25-3 ①)
      invitedBy: { __typename: 'Member', id: i.invitedBy.id, nickname: i.invitedBy.nickname },
    })),
  };
};

const teamRespondInvitation: Op = async ({ invitationId, accept }, auth) => {
  if (accept) {
    const d = await askTeam<{ acceptTeamInvitation: BackendTeam }>(
      `mutation($id: ID!) { acceptTeamInvitation(invitationId: $id) { ${TEAM_FIELDS} } }`,
      { id: invitationId },
      auth,
    );
    return { respondInvitation: { __typename: 'RespondInvitationPayload', invitationId, team: toTeam(d.acceptTeamInvitation) } };
  }
  await askTeam<{ declineTeamInvitation: boolean }>(`mutation($id: ID!) { declineTeamInvitation(invitationId: $id) }`, { id: invitationId }, auth);
  return { respondInvitation: { __typename: 'RespondInvitationPayload', invitationId, team: null } };
};

const teamCreate: Op = async ({ input }, auth) => {
  const i = input as { name: string; description?: string | null; isPublic: boolean };
  const d = await askTeam<{ createTeam: { team: BackendTeam; inviteCode: string } }>(
    `mutation($input: CreateTeamInput!) { createTeam(input: $input) { inviteCode team { ${TEAM_FIELDS} } } }`,
    { input: { name: i.name, description: i.description ?? null, isPublic: i.isPublic } },
    auth,
  );
  return { createTeam: { __typename: 'CreateTeamPayload', inviteCode: d.createTeam.inviteCode, team: toTeam(d.createTeam.team) } };
};

const teamJoinByInviteCode: Op = async ({ code }, auth) => {
  const d = await askTeam<{ joinTeamByCode: BackendTeam }>(`mutation($code: String!) { joinTeamByCode(code: $code) { ${TEAM_FIELDS} } }`, { code }, auth);
  return { joinTeamByInviteCode: toTeam(d.joinTeamByCode) };
};

/* ---------------- 팀 범위 · 팀 현황판 ---------------- */

/**
 * 팀원이 아닌 회원이 보는 공개 팀. 서버는 이때 team을 FORBIDDEN으로 막고 teamBoard만 연다(백엔드 #144, 흐름문구 45-1).
 * teamBoard로 같은 기본 정보를 채우고 내 역할은 비소속(null)이다. 비공개 팀이면 teamBoard도 FORBIDDEN이라 그대로 던진다.
 */
async function publicTeamForOutsider(id: unknown, auth: Auth) {
  const r = await callBackend<{
    teamBoard: { teamName: string; teamDescription: string | null; teamIsPublic: boolean; imageUrl: string | null; members: { memberId: string }[] };
  }>(`query($id: ID!) { teamBoard(teamId: $id) { teamName teamDescription teamIsPublic imageUrl members { memberId } } }`, { id }, auth);
  if (r.errors?.[0]?.extensions?.code === 'NOT_FOUND') return null;
  if (r.errors?.length || !r.data) throw new BridgeError(r.errors ?? []);
  const b = r.data.teamBoard;
  return {
    __typename: 'Team',
    id,
    name: b.teamName,
    description: b.teamDescription,
    imageUrl: b.imageUrl,
    isPublic: b.teamIsPublic,
    viewerRole: null,
    memberCount: b.members.length,
    nextLeader: null,
  };
}

/** 팀 기본 정보. 없는 팀은 화면 계약대로 team: null(E-53). FORBIDDEN일 때만 공개 팀인지 한 번 더 묻는다 — 다른 오류에는 묻지 않는다 */
const teamScopeQuery: Op = async ({ id }, auth) => {
  const r = await callBackend<{ team: BackendTeam & { nextLeader: BackendNextLeader | null } }>(
    `query($id: ID!) { team(id: $id) { ${TEAM_FIELDS} ${NEXT_LEADER} } }`,
    { id },
    auth,
  );
  const code = r.errors?.[0]?.extensions?.code;
  if (code === 'NOT_FOUND') return { team: null };
  if (code === 'FORBIDDEN') return { team: await publicTeamForOutsider(id, auth) };
  if (r.errors?.length || !r.data) throw new BridgeError(r.errors ?? []);
  return { team: { ...toTeam(r.data.team), nextLeader: toNextLeader(r.data.team.nextLeader) } };
};

type BoardMember = {
  memberId: string;
  nickname: string;
  profileImageUrl: string | null;
  isMe: boolean;
  days: { date: string; hasGrass: boolean | null; hasRecord: boolean; verified: boolean | null }[];
  verifiedDays: number | null;
  recordCount: number;
  warningCount: number | null;
  status: 'PASS' | 'NOT_YET' | 'FAIL' | 'EXCLUDED';
};
const BOARD_STATUS: Record<BoardMember['status'], string> = { PASS: 'CONDITION_MET', NOT_YET: 'NOT_YET', FAIL: 'NOT_YET', EXCLUDED: 'EXCLUDED' };

const teamBoardQuery: Op = async ({ id }, auth) => {
  const r = await callBackend<{
    teamBoard: {
      teamName: string;
      teamDescription: string | null;
      teamIsPublic: boolean;
      imageUrl: string | null;
      weekStart: string;
      weekEnd: string;
      grassFetchedAt: string | null;
      members: BoardMember[];
      recentPosts: { id: string; type: string; title: string; createdAt: string; author: { id: string; nickname: string } }[];
    };
  }>(
    `query($id: ID!) { teamBoard(teamId: $id) {
      teamName teamDescription teamIsPublic imageUrl weekStart weekEnd grassFetchedAt
      members { memberId nickname profileImageUrl isMe verifiedDays recordCount warningCount status days { date hasGrass hasRecord verified } }
      recentPosts { id type title createdAt author { id nickname } } } }`,
    { id },
    auth,
  );
  if (r.errors?.[0]?.extensions?.code === 'NOT_FOUND') return { team: null };
  if (r.errors?.length || !r.data) throw new BridgeError(r.errors ?? []);
  const b = r.data.teamBoard;
  const today = todayKst();
  return {
    team: {
      __typename: 'Team',
      id,
      // 머리 값: team 조회와 같은 서버 값이다 (흐름문구 25-2 ⑥ · 동일성 ③)
      name: b.teamName,
      isPublic: b.teamIsPublic,
      description: b.teamDescription,
      imageUrl: b.imageUrl,
      currentWeekBoard: {
        __typename: 'TeamWeekBoard',
        weekStart: b.weekStart,
        weekEnd: b.weekEnd,
        grassUpdatedAt: b.grassFetchedAt,
        rows: b.members.map((m) => ({
          __typename: 'TeamWeekRow',
          member: { __typename: 'Member', id: m.memberId, nickname: m.nickname, profileImageUrl: m.profileImageUrl },
          isViewer: m.isMe,
          days: m.days.map((d) => ({
            __typename: 'DayActivity',
            date: d.date,
            grassCount: null,
            grassLevel: d.hasGrass ? 3 : d.hasGrass === false ? 0 : null,
            hasGrass: d.hasGrass,
            recordCount: null,
            hasRecord: d.hasRecord,
            // 서버도 '둘 다 없는데 잔디를 모르면 null'이다 — 모름을 '인증 안 됨'으로 바꾸지 않는다 (QA 1-5)
            verified: d.verified,
            isFuture: d.date > today,
            isToday: d.date === today,
          })),
          verifiedDays: m.verifiedDays,
          recordCount: m.recordCount,
          // null = 판정 보류가 남아 계산 전 → 화면 '확인 중'. 0으로 바꾸면 '경고 없음'으로 읽힌다 (흐름문구 20-3, F-R2)
          teamWarningCount: m.warningCount,
          status: BOARD_STATUS[m.status],
          grassStatus: m.verifiedDays === null ? 'FAILED' : 'OK',
        })),
      },
      recentPosts: b.recentPosts.map((p) => ({
        __typename: 'Post',
        id: p.id,
        type: p.type,
        title: p.title,
        createdAt: p.createdAt,
        author: { __typename: 'Member', id: p.author.id, nickname: p.author.nickname },
      })),
    },
  };
};

/* ---------------- 팀 관리 · 나가기 · 삭제 · 개인 면제 요청 ---------------- */

type BackendTeamMember = { id: string; nickname: string; githubLogin: string; profileImageUrl: string | null; isLeader: boolean; joinedAt: string };
const TEAM_MEMBER_FIELDS = 'id nickname githubLogin profileImageUrl isLeader joinedAt';

const toMembership = (m: BackendTeamMember) => ({
  __typename: 'TeamMembership',
  role: m.isLeader ? 'LEADER' : 'MEMBER',
  joinedAt: m.joinedAt,
  member: { __typename: 'Member', id: m.id, nickname: m.nickname, githubLogin: m.githubLogin, profileImageUrl: m.profileImageUrl },
});

/** 팀원 전체 (커서를 끝까지 따라간다) */
async function loadTeamMembers(teamId: unknown, auth: Auth): Promise<BackendTeamMember[]> {
  const all: BackendTeamMember[] = [];
  let after: string | null = null;
  for (let i = 0; i < 20; i += 1) {
    const d: { teamMembers: { items: BackendTeamMember[]; nextCursor: string | null } } = await askTeam(
      `query($id: ID!, $after: String) { teamMembers(teamId: $id, after: $after) { items { ${TEAM_MEMBER_FIELDS} } nextCursor } }`,
      { id: teamId, after },
      auth,
    );
    all.push(...d.teamMembers.items);
    after = d.teamMembers.nextCursor;
    if (!after) break;
  }
  return all;
}

type BackendSentInvitation = {
  id: string;
  createdAt: string;
  invitee: { id: string; nickname: string; githubLogin: string };
  invitedBy: { id: string; nickname: string };
};
const SENT_INVITATION_FIELDS = 'id createdAt invitee { id nickname githubLogin } invitedBy { id nickname }';
/** 보낸 초대. invitedBy = 실제로 보낸 팀원 · 팀장 또는 관리자 (Q-20, 흐름문구 25-3 ② · 29-3 ⑤) */
const toSentInvitation = (i: BackendSentInvitation) => ({
  __typename: 'SentInvitation',
  id: i.id,
  createdAt: i.createdAt,
  invitee: { __typename: 'Member', ...i.invitee },
  invitedBy: { __typename: 'Member', ...i.invitedBy },
});

const teamManageQuery: Op = async ({ id }, auth) => {
  const [members, code, sent] = await Promise.all([
    loadTeamMembers(id, auth),
    askTeam<{ teamInviteCode: string }>(`query($id: ID!) { teamInviteCode(teamId: $id) }`, { id }, auth),
    askTeam<{ sentTeamInvitations: { items: BackendSentInvitation[] } }>(
      `query($id: ID!) { sentTeamInvitations(teamId: $id) { items { ${SENT_INVITATION_FIELDS} } } }`,
      { id },
      auth,
    ),
  ]);
  return {
    team: {
      __typename: 'Team',
      id,
      inviteCode: code.teamInviteCode,
      memberCount: members.length,
      members: members.map(toMembership),
      pendingInvitations: sent.sentTeamInvitations.items.map(toSentInvitation),
    },
  };
};

/** 팀 글 관리 — 글만 (최신순은 서버가 정한다) */
const teamManagedContentsQuery: Op = async ({ id, after }, auth) => {
  const d = await askTeam<{ teamPosts: { items: { id: string; type: string; title: string; createdAt: string; author: { id: string; nickname: string } }[]; nextCursor: string | null } }>(
    `query($id: ID!, $a: String) { teamPosts(teamId: $id, after: $a) { items { id type title createdAt author { id nickname } } nextCursor } }`,
    { id, a: after ?? null },
    auth,
  );
  const { items, nextCursor } = d.teamPosts;
  return {
    team: {
      __typename: 'Team',
      id,
      managedContents: {
        __typename: 'ContentRowConnection',
        nodes: items.map((p) => ({
          __typename: 'ContentRow',
          kind: 'POST',
          targetId: p.id,
          postId: p.id,
          postType: p.type,
          title: p.title,
          createdAt: p.createdAt,
          author: { __typename: 'Member', ...p.author },
        })),
        pageInfo: pageInfo(nextCursor),
        totalCount: knownTotal(items, nextCursor, after),
      },
    },
  };
};

const teamInviteMember: Op = async ({ teamId, githubLogin }, auth) => {
  const d = await askTeam<{ inviteToTeam: BackendSentInvitation }>(
    `mutation($teamId: ID!, $login: String!) { inviteToTeam(teamId: $teamId, githubLogin: $login) { ${SENT_INVITATION_FIELDS} } }`,
    { teamId, login: githubLogin },
    auth,
  );
  return { inviteMember: toSentInvitation(d.inviteToTeam) };
};

/** 프로필 [팀에 초대] — 아이디는 그사이 바뀔 수 있어 회원 id로 보낸다 (흐름문구 29-5 · 29-12 B2) */
const profileInviteToTeam: Op = async ({ teamId, memberId }, auth) => {
  const d = await askTeam<{ inviteToTeam: BackendSentInvitation }>(
    `mutation($teamId: ID!, $memberId: ID!) { inviteToTeam(teamId: $teamId, memberId: $memberId) { ${SENT_INVITATION_FIELDS} } }`,
    { teamId, memberId },
    auth,
  );
  return { inviteMember: toSentInvitation(d.inviteToTeam) };
};

const teamCancelInvitation: Op = async ({ invitationId }, auth) =>
  ({ cancelInvitation: (await askTeam<{ cancelTeamInvitation: boolean }>(`mutation($id: ID!) { cancelTeamInvitation(invitationId: $id) }`, { id: invitationId }, auth)).cancelTeamInvitation });

const teamKickMember: Op = async ({ teamId, memberId }, auth) => {
  await askTeam(`mutation($t: ID!, $m: ID!) { kickTeamMember(teamId: $t, memberId: $m) }`, { t: teamId, m: memberId }, auth);
  // 내보낸 사람이 이어받을 사람이었을 수 있다 — 팀원 목록과 함께 바꿔 옛 이름이 남지 않게 한다
  const [members, d] = await Promise.all([
    loadTeamMembers(teamId, auth),
    askTeam<{ team: { nextLeader: BackendNextLeader | null } }>(`query($t: ID!) { team(id: $t) { ${NEXT_LEADER} } }`, { t: teamId }, auth),
  ]);
  return {
    kickMember: {
      __typename: 'Team',
      id: teamId,
      memberCount: members.length,
      members: members.map(toMembership),
      nextLeader: toNextLeader(d.team.nextLeader),
    },
  };
};

const teamTransferLeadership: Op = async ({ teamId, memberId }, auth) => {
  const d = await askTeam<{ transferTeamLeadership: BackendTeam & { nextLeader: BackendNextLeader | null } }>(
    `mutation($t: ID!, $m: ID!) { transferTeamLeadership(teamId: $t, newLeaderId: $m) { ${TEAM_FIELDS} ${NEXT_LEADER} } }`,
    { t: teamId, m: memberId },
    auth,
  );
  // 넘긴 팀장은 초대코드를 볼 권한을 잃고, 관리자는 그대로 본다 (흐름문구 25-2 ⑤) — 서버에 다시 물어 권한대로 채운다
  const code = await callBackend<{ teamInviteCode: string }>(`query($t: ID!) { teamInviteCode(teamId: $t) }`, { t: teamId }, auth);
  return {
    transferLeadership: {
      ...toTeam(d.transferTeamLeadership),
      nextLeader: toNextLeader(d.transferTeamLeadership.nextLeader),
      inviteCode: code.errors?.length ? null : (code.data?.teamInviteCode ?? null),
    },
  };
};

const teamSetVisibility: Op = async ({ teamId, isPublic }, auth) => {
  const d = await askTeam<{ updateTeam: BackendTeam }>(
    `mutation($t: ID!, $p: Boolean!) { updateTeam(teamId: $t, input: { isPublic: $p }) { ${TEAM_FIELDS} } }`,
    { t: teamId, p: isPublic },
    auth,
  );
  // 비공개로 바꾸면 이미지 주소가 새로 생긴다 — 함께 받지 않으면 끊긴 옛 주소가 남는다 (흐름문구 47-6)
  return { setTeamVisibility: { __typename: 'Team', id: d.updateTeam.id, isPublic: d.updateTeam.isPublic, imageUrl: d.updateTeam.imageUrl } };
};

/* 팀 이미지 (흐름문구 47-1). 오류 코드는 이름이 화면과 같아 그대로 지나간다 */

const teamCreateImageUpload: Op = async ({ teamId, contentType, size }, auth) => {
  const d = await askTeam<{ createTeamImageUpload: { uploadId: string; uploadUrl: string; requiredHeaders: { name: string; value: string }[] } }>(
    `mutation($t: ID!, $c: String!, $s: Int!) { createTeamImageUpload(teamId: $t, contentType: $c, size: $s) { uploadId uploadUrl requiredHeaders { name value } } }`,
    { t: teamId, c: contentType, s: size },
    auth,
  );
  const u = d.createTeamImageUpload;
  return {
    createTeamImageUpload: {
      __typename: 'TeamImageUpload',
      uploadId: u.uploadId,
      uploadUrl: u.uploadUrl,
      requiredHeaders: u.requiredHeaders.map((h) => ({ __typename: 'TeamImageUploadHeader', name: h.name, value: h.value })),
    },
  };
};

const teamSetImage: Op = async ({ teamId, uploadId }, auth) => {
  const d = await askTeam<{ setTeamImage: Pick<BackendTeam, 'id' | 'imageUrl'> }>(
    `mutation($t: ID!, $u: ID!) { setTeamImage(teamId: $t, uploadId: $u) { id imageUrl } }`,
    { t: teamId, u: uploadId },
    auth,
  );
  return { setTeamImage: { __typename: 'Team', id: d.setTeamImage.id, imageUrl: d.setTeamImage.imageUrl } };
};

const teamRemoveImage: Op = async ({ teamId }, auth) => {
  const d = await askTeam<{ removeTeamImage: Pick<BackendTeam, 'id' | 'imageUrl'> }>(
    `mutation($t: ID!) { removeTeamImage(teamId: $t) { id imageUrl } }`,
    { t: teamId },
    auth,
  );
  return { removeTeamImage: { __typename: 'Team', id: d.removeTeamImage.id, imageUrl: d.removeTeamImage.imageUrl } };
};

/* 레포 연결 (흐름문구 49-24 · 35-4). 채널은 폼과 줄의 고르기가 함께 쓴다 */

type BackendRepoLink = { id: string; repoFullName: string; channel: { id: string; name: string }; webhookUrl: string; webhookSecret: string };
const REPO_LINK_FIELDS = 'id repoFullName channel { id name } webhookUrl webhookSecret';
const toRepoLink = (l: BackendRepoLink) => ({ __typename: 'TeamRepoLink', ...l, channel: { __typename: 'TeamRepoLinkChannel', ...l.channel } });

const teamRepoLinksQuery: Op = async ({ teamId }, auth) => {
  const d = await askTeam<{ teamRepoLinks: BackendRepoLink[]; team: { id: string; repoLinkLimit: number }; teamChannels: { id: string; name: string }[] }>(
    `query($t: ID!) { teamRepoLinks(teamId: $t) { ${REPO_LINK_FIELDS} } team(id: $t) { id repoLinkLimit } teamChannels(teamId: $t) { id name } }`,
    { t: teamId },
    auth,
  );
  return { teamRepoLinks: d.teamRepoLinks.map(toRepoLink), team: { __typename: 'Team', ...d.team }, teamChannels: d.teamChannels.map((c) => ({ __typename: 'ChatChannel', ...c })) };
};

const teamLinkRepo: Op = async ({ teamId, repoFullName, channelId }, auth) => {
  const d = await askTeam<{ linkTeamRepo: BackendRepoLink }>(
    `mutation($t: ID!, $r: String!, $c: ID!) { linkTeamRepo(teamId: $t, repoFullName: $r, channelId: $c) { ${REPO_LINK_FIELDS} } }`,
    { t: teamId, r: repoFullName, c: channelId },
    auth,
  );
  return { linkTeamRepo: toRepoLink(d.linkTeamRepo) };
};

const teamChangeRepoChannel: Op = async ({ linkId, channelId }, auth) => {
  const d = await askTeam<{ changeTeamRepoChannel: BackendRepoLink }>(
    `mutation($l: ID!, $c: ID!) { changeTeamRepoChannel(linkId: $l, channelId: $c) { ${REPO_LINK_FIELDS} } }`,
    { l: linkId, c: channelId },
    auth,
  );
  return { changeTeamRepoChannel: toRepoLink(d.changeTeamRepoChannel) };
};

const teamRegenerateRepoSecret: Op = async ({ linkId }, auth) => {
  const d = await askTeam<{ regenerateTeamRepoSecret: BackendRepoLink }>(`mutation($l: ID!) { regenerateTeamRepoSecret(linkId: $l) { ${REPO_LINK_FIELDS} } }`, { l: linkId }, auth);
  return { regenerateTeamRepoSecret: toRepoLink(d.regenerateTeamRepoSecret) };
};

const teamUnlinkRepo: Op = ({ linkId }, auth) => askTeam(`mutation($l: ID!) { unlinkTeamRepo(linkId: $l) }`, { l: linkId }, auth);

/**
 * 팀 이름 · 설명 (흐름문구 44-7). isPublic은 싣지 않는다 — 옛 공개 값이 그새 바뀐 값을 덮지 않게. 설명을 지울 때는 null이 아니라 빈 글자다.
 * 서버는 거절한 칸을 주지 않는다. 이름이 비었다는 코드(TEAM_NAME_REQUIRED)만 이름 칸으로 가른다
 */
const teamUpdateInfo: Op = async ({ teamId, name, description }, auth) => {
  try {
    const d = await askTeam<{ updateTeam: BackendTeam }>(
      `mutation($t: ID!, $n: String!, $d: String!) { updateTeam(teamId: $t, input: { name: $n, description: $d }) { id name description } }`,
      { t: teamId, n: name, d: description },
      auth,
    );
    const t = d.updateTeam;
    return { updateTeamInfo: { __typename: 'Team', id: t.id, name: t.name, description: t.description } };
  } catch (e) {
    if (e instanceof BridgeError) {
      throw new BridgeError(
        e.errors.map((x) => (x.extensions?.code === 'TEAM_NAME_REQUIRED' ? { ...x, extensions: { ...x.extensions, code: 'VALIDATION_FAILED', field: 'name' } } : x)),
      );
    }
    throw e;
  }
};

/** 팀장이 지울 때 유효 경고가 남은 팀이면 TEAM_HAS_ACTIVE_WARNINGS(409) — 화면 계약 코드와 이름이 같아 별칭 없이 그대로 넘긴다 */
const teamDelete: Op = async ({ teamId }, auth) => {
  await askTeam(`mutation($t: ID!) { deleteTeam(teamId: $t) }`, { t: teamId }, auth);
  return { deleteTeam: teamId };
};

/** 팀장이 나가면 서버가 nextLeader에게 넘긴다. 이어받을 사람이 없으면 LEADER_LAST_MEMBER → LAST_MEMBER */
const teamLeave: Op = async ({ teamId }, auth) => {
  await askTeam(`mutation($t: ID!) { leaveTeam(teamId: $t) }`, { t: teamId }, auth);
  return { leaveTeam: teamId };
};

type BackendExemption = {
  id: string;
  member: { id: string; nickname: string };
  weekStart: string;
  weekEnd: string;
  status: string;
  rejectReason: string | null;
  overlapsExemptionPeriod: boolean;
  canCancel: boolean;
  createdAt: string;
};
const EXEMPTION_FIELDS = 'id member { id nickname } weekStart weekEnd status rejectReason overlapsExemptionPeriod canCancel createdAt';
const toExemption = (e: BackendExemption) => ({ __typename: 'PersonalExemptionRequest', ...e, member: { __typename: 'Member', ...e.member } });

const teamExemptionQuery: Op = async ({ id }, auth) => {
  const [members, mine] = await Promise.all([
    loadTeamMembers(id, auth),
    askTeam<{ myPersonalExemptionRequests: { items: BackendExemption[] } }>(`{ myPersonalExemptionRequests { items { ${EXEMPTION_FIELDS} } } }`, {}, auth),
  ]);
  // 서버는 팀 구분 없이 내가 보낸 요청을 준다 → 지금 이 팀 팀원 대상만 보여 준다
  const inTeam = new Set(members.map((m) => m.id));
  return {
    team: {
      __typename: 'Team',
      id,
      members: members.map((m) => ({ __typename: 'TeamMembership', role: m.isLeader ? 'LEADER' : 'MEMBER', member: { __typename: 'Member', id: m.id, nickname: m.nickname } })),
      exemptionRequests: mine.myPersonalExemptionRequests.items.filter((e) => inTeam.has(e.member.id)).map(toExemption),
    },
  };
};

const teamRequestExemption: Op = async ({ input }, auth) => {
  const i = input as { teamId: string; memberId: string; weekStart: string; reason: string };
  const d = await askTeam<{ requestPersonalExemption: BackendExemption }>(
    `mutation($t: ID!, $m: ID!, $w: String!, $r: String!) { requestPersonalExemption(teamId: $t, memberId: $m, weekStart: $w, reason: $r) { ${EXEMPTION_FIELDS} } }`,
    { t: i.teamId, m: i.memberId, w: i.weekStart, r: i.reason },
    auth,
  );
  return { requestPersonalExemption: toExemption(d.requestPersonalExemption) };
};

/** 그새 거절됐거나 판정이 확정됨(ALREADY_HANDLED) → CONFLICT */
const teamCancelExemption: Op = async ({ id }, auth) => {
  await askTeam(`mutation($id: ID!) { cancelPersonalExemption(id: $id) }`, { id }, auth);
  return { cancelPersonalExemption: id };
};

/* ---------------- 관리자: 대시보드 · 경고 · 면제 · 게시물 ---------------- */

type Brief = { id: string; nickname: string; githubLogin?: string; profileImageUrl?: string | null };
type Impact = {
  onHold: boolean;
  warningCountBefore: number | null;
  warningCountAfter: number | null;
  entersPenalty: boolean;
  leavesPenalty: boolean;
  recordOnly: boolean;
  affectedWeeks: number;
};
const BRIEF = 'id nickname githubLogin profileImageUrl';
const IMPACT = 'onHold warningCountBefore warningCountAfter entersPenalty leavesPenalty recordOnly affectedWeeks';
const briefOf = (m: Brief) => ({ __typename: 'Member', profileImageUrl: null, githubLogin: '', ...m });
const teamLabel = (t: { id: string; name: string }) => ({ __typename: 'AdminTeamLabel', teamId: t.id, name: t.name, isPublic: true, isDeleted: false });
const cursorPage = (next: string | null) => pageInfo(next);

/** 서버 영향값 → 화면 RecalcPreview. 보류 중(onHold)이면 서버가 경고 수를 비교하지 않아 둘 다 null로 둔다 (흐름문구 20-4-2) */
const toPreview = (member: Brief, i: Impact, basis: string | null = null) => ({
  __typename: 'RecalcPreview',
  member: briefOf(member),
  warningCountBefore: i.onHold ? null : i.warningCountBefore,
  warningCountAfter: i.onHold ? null : i.warningCountAfter,
  penaltyChange: i.entersPenalty ? 'ENTER' : i.leavesPenalty ? 'RELEASE' : 'NONE',
  affectedWeekCount: i.affectedWeeks,
  frozenByFulfillment: i.recordOnly,
  restoresWithoutCategory: false,
  basis,
});
const recalcPayload = (member: Brief) => ({ __typename: 'RecalcPayload', member: briefOf(member), judgment: null });

/** 보류 건은 서버가 판정 id를 주지 않아 회원 · 주로 id를 만든다 (재시도에 그대로 쓴다) */
const holdId = (memberId: string, weekStart: string) => `hold:${memberId}:${weekStart}`;
/** hold:{회원}:{주} → { memberId, weekStart }. 형식이 틀리면 null */
export function parseHoldId(id: string): { memberId: string; weekStart: string } | null {
  const m = /^hold:(\d+):(\d{4}-\d{2}-\d{2})$/.exec(id);
  return m ? { memberId: m[1]!, weekStart: m[2]! } : null;
}
const weekEndOf = (weekStart: string) => addDays(weekStart, 6);

type BackendHold = { member: Brief; weekStart: string; reason: string; retriesExhausted: boolean };

const adminDashboardSummaryQuery: Op = async (_v, auth) => {
  type Summary = { judgedWeekStart: string; failedMembers: number; penaltyTargets: number; pendingExemptions: number };
  const d = await ask<{ adminDashboardSummary: Summary; adminJudgmentHolds: { items: BackendHold[]; totalCount: number } }>(
    `{ adminDashboardSummary { judgedWeekStart failedMembers penaltyTargets pendingExemptions }
       adminJudgmentHolds { items { member { ${BRIEF} } weekStart reason retriesExhausted } totalCount } }`,
    {},
    auth,
  );
  const s = d.adminDashboardSummary;
  return {
    adminDashboardSummary: {
      __typename: 'AdminDashboardSummary',
      latestWeekFailCount: s.failedMembers,
      latestJudgedWeekStart: s.judgedWeekStart,
      penaltyTargetCount: s.penaltyTargets,
      pendingExemptionRequestCount: s.pendingExemptions,
      heldJudgmentCount: d.adminJudgmentHolds.totalCount,
    },
    heldJudgments: d.adminJudgmentHolds.items.map((h) => ({
      __typename: 'AdminJudgmentRow',
      judgment: { __typename: 'WeeklyJudgment', id: holdId(h.member.id, h.weekStart), weekStart: h.weekStart, weekEnd: weekEndOf(h.weekStart), status: 'HOLD', holdReason: h.reason },
      member: briefOf(h.member),
      canRetry: h.reason !== 'IDENTITY_MISMATCH',
    })),
  };
};

type BackendJudgmentRow = {
  judgmentId: string;
  member: Brief;
  status: string;
  skipReason: string | null;
  holdReason: string | null;
  verifiedDays: number | null;
  recordCount: number | null;
  warningCount: number | null;
  corrected: boolean;
  manualHold: boolean;
};

const adminDashboardWeekQuery: Op = async ({ weekStart, filter, search, after }, auth) => {
  type Page = {
    weekStart: string;
    weekEnd: string;
    executedAt: string | null;
    passCount: number;
    failCount: number;
    exemptCount: number;
    firstWeekCount: number;
    holdCount: number;
    items: BackendJudgmentRow[];
    nextCursor: string | null;
  };
  const backendFilter = filter === 'FAIL' ? 'FAIL_ONLY' : filter === 'HOLD' ? 'HOLD_ONLY' : 'ALL';
  const d = await ask<{ adminJudgments: Page }>(
    `query($w: String, $k: String, $f: AdminJudgmentFilter, $a: String) {
      adminJudgments(weekStart: $w, keyword: $k, filter: $f, after: $a) {
        weekStart weekEnd executedAt passCount failCount exemptCount firstWeekCount holdCount nextCursor
        items { judgmentId member { ${BRIEF} } status skipReason holdReason verifiedDays recordCount warningCount corrected manualHold } } }`,
    { w: weekStart ?? null, k: search || null, f: backendFilter, a: after ?? null },
    auth,
  );
  const p = d.adminJudgments;
  return {
    adminJudgmentWeek: {
      __typename: 'AdminJudgmentWeek',
      weekStart: p.weekStart,
      weekEnd: p.weekEnd,
      executedAt: p.executedAt,
      counts: { __typename: 'JudgmentCounts', pass: p.passCount, fail: p.failCount, exempt: p.exemptCount, firstWeek: p.firstWeekCount, hold: p.holdCount },
      rows: {
        __typename: 'AdminJudgmentConnection',
        nodes: p.items.map((r) => ({
          __typename: 'AdminJudgmentRow',
          judgment: {
            __typename: 'WeeklyJudgment',
            id: r.status === 'HOLD' ? holdId(r.member.id, p.weekStart) : r.judgmentId,
            weekStart: p.weekStart,
            weekEnd: p.weekEnd,
            status: r.status,
            skipReason: r.skipReason,
            holdReason: r.holdReason,
            verifiedDays: r.verifiedDays,
            recordCount: r.recordCount,
            corrected: r.corrected,
          },
          member: briefOf(r.member),
          // null = 보류 주가 남아 계산 전 → 화면 '보류'. 계산 전 값으로 벌칙을 말하지 않는다 (흐름문구 20-4, F-R3)
          activeWarningCount: r.warningCount,
          isPenaltyTarget: r.warningCount !== null && r.warningCount >= 3,
          canRetry: r.status === 'HOLD' && r.holdReason !== 'IDENTITY_MISMATCH',
          canCorrect: r.status !== 'HOLD',
        })),
        pageInfo: cursorPage(p.nextCursor),
        totalCount: knownTotal(p.items, p.nextCursor, after),
      },
    },
  };
};

/** AD-01 ⑧ 전체 팀 (Q-18). 서버 adminTeams: 삭제되지 않은 팀, 최근 만든 순 20개. 비공개 팀도 실제 이름 */
type BackendAdminTeam = { id: string; name: string; isPublic: boolean; memberCount: number; createdAt: string; leader: { id: string; nickname: string } };

const adminTeamsQuery: Op = async ({ after }, auth) => {
  const d = await ask<{ adminTeams: { items: BackendAdminTeam[]; nextCursor: string | null } }>(
    `query($a: String) { adminTeams(after: $a) { items { id name isPublic memberCount createdAt leader { id nickname } } nextCursor } }`,
    { a: after ?? null },
    auth,
  );
  const p = d.adminTeams;
  return {
    adminTeams: {
      __typename: 'AdminTeamConnection',
      nodes: p.items.map((t) => ({ __typename: 'AdminTeamRow', ...t, leader: { __typename: 'Member', ...t.leader } })),
      pageInfo: cursorPage(p.nextCursor),
      totalCount: knownTotal(p.items, p.nextCursor, after),
    },
  };
};

/** AD-01 GitHub 호출 기록 (기능명세서 9장). 서버 모양 그대로 — 묶기 · 상태는 src/domain/githubUsage.ts */
type BackendUsage = { hourlyBudget: number; hours: { hour: string; budgetCalls: number; graphqlCalls: number; restCalls: number }[] };

const adminGitHubUsageQuery: Op = async (_v, auth) => {
  const d = await ask<{ adminGitHubUsage: BackendUsage }>(
    `{ adminGitHubUsage { hourlyBudget hours { hour budgetCalls graphqlCalls restCalls } } }`,
    {},
    auth,
  );
  const u = d.adminGitHubUsage;
  return {
    adminGitHubUsage: {
      __typename: 'AdminGitHubUsage',
      hourlyBudget: u.hourlyBudget,
      hours: u.hours.map((h) => ({ __typename: 'AdminGitHubUsageHour', ...h })),
    },
  };
};

const adminCorrectionPreview: Op = async ({ judgmentId, newStatus }, auth) => {
  const d = await ask<{ previewJudgmentCorrection: { member: Brief; currentStatus: string; impact: Impact } }>(
    `query($j: ID!, $s: AdminCorrectionStatus!) { previewJudgmentCorrection(judgmentId: $j, status: $s) { member { ${BRIEF} } currentStatus impact { ${IMPACT} } } }`,
    { j: judgmentId, s: newStatus },
    auth,
  );
  const p = d.previewJudgmentCorrection;
  // basis = 미리보기 때 본 현재 결과. 반영 때 expectedStatus로 돌려준다
  return { judgmentCorrectionPreview: toPreview(p.member, p.impact, p.currentStatus) };
};

const adminCorrectJudgment: Op = async ({ input }, auth) => {
  const i = input as { judgmentId: string; newStatus: string; reason: string; expectedBasis?: string | null };
  let d: { correctJudgment: { judgmentId: string; member: Brief; status: string } };
  try {
    d = await ask(
      `mutation($in: JudgmentCorrectionInput!) { correctJudgment(input: $in) { judgmentId member { ${BRIEF} } status } }`,
      { in: { judgmentId: i.judgmentId, status: i.newStatus, reason: i.reason, expectedStatus: i.expectedBasis ?? null } },
      auth,
    );
  } catch (e) {
    // 서버의 "그 사이 판정이 바뀜"(JUDGMENT_CHANGED) = 화면 계약의 PREVIEW_STALE (미리보기를 다시 받는다)
    if (e instanceof BridgeError && e.errors.some((x) => x.extensions?.code === 'JUDGMENT_CHANGED')) {
      throw new BridgeError(e.errors.map((x) => (x.extensions?.code === 'JUDGMENT_CHANGED' ? { ...x, extensions: { ...x.extensions, code: 'PREVIEW_STALE' } } : x)));
    }
    throw e;
  }
  const c = d.correctJudgment;
  return {
    correctJudgment: {
      ...recalcPayload(c.member),
      judgment: { __typename: 'WeeklyJudgment', id: c.judgmentId, status: c.status, skipReason: null, corrected: true },
    },
  };
};

const adminRerunHeld: Op = async ({ judgmentIds }, auth) => {
  const ids = (judgmentIds as string[] | null) ?? null;
  if (!ids) {
    const d = await ask<{ retryAllJudgmentHolds: { resolved: number; stillHold: number; failed: number } }>(
      `mutation { retryAllJudgmentHolds { resolved stillHold failed } }`,
      {},
      auth,
    );
    const r = d.retryAllJudgmentHolds;
    // 돌리다 오류 난 건(failed)도 보류로 남는다 → 아직 보류인 수에 더한다 (흐름문구 20-6)
    return { rerunHeldJudgments: { __typename: 'RerunResult', processedCount: r.resolved, stillHeldCount: r.stillHold + r.failed } };
  }
  // 한 건씩 다시 판정한다. 중간에 실패해도 멈추지 않고, 앞서 처리된 건수를 버리지 않는다.
  // 형식이 틀린 보류 id(hold:{회원}:{주} 아님)는 서버에 보내지 않고 실패로 센다
  let processedCount = 0;
  let stillHeldCount = 0;
  let firstError: BridgeError | null = null;
  for (const id of ids) {
    const parsed = parseHoldId(id);
    if (!parsed) {
      stillHeldCount += 1;
      firstError ??= new BridgeError([{ message: `bad hold id: ${id}`, extensions: { code: 'INVALID_INPUT' } }]);
      continue;
    }
    try {
      const d = await ask<{ retryJudgmentHold: { status: string } }>(
        `mutation($m: ID!, $w: String!) { retryJudgmentHold(memberId: $m, weekStart: $w) { status } }`,
        { m: parsed.memberId, w: parsed.weekStart },
        auth,
      );
      // resolved가 아니라 돌려받은 결과로 센다: 다른 관리자가 그 사이 풀었으면 서버는 건너뛰고(resolved false)
      // 확정 결과를 준다 — 그 건은 보류가 아니다 (흐름문구 20-6)
      if (d.retryJudgmentHold.status === 'HOLD') stillHeldCount += 1;
      else processedCount += 1;
    } catch (e) {
      if (!(e instanceof BridgeError)) throw e;
      stillHeldCount += 1;
      firstError ??= e;
    }
  }
  // 한 건도 처리하지 못하고 오류만 났으면 그 오류를 그대로 알린다. 하나라도 처리했으면 결과를 돌려준다
  if (firstError && processedCount === 0 && stillHeldCount === ids.length && ids.length > 0) {
    const allFailed = firstError;
    throw allFailed;
  }
  return { rerunHeldJudgments: { __typename: 'RerunResult', processedCount, stillHeldCount } };
};

const adminPenaltyTargetsQuery: Op = async (_v, auth) => {
  type Target = { member: Brief; warningCount: number; reachedWeek: string; teams: { id: string; name: string }[] };
  const d = await ask<{ adminPenaltyTargets: { items: Target[] } }>(
    `{ adminPenaltyTargets { items { member { ${BRIEF} } warningCount reachedWeek teams { id name } } } }`,
    {},
    auth,
  );
  return {
    penaltyTargets: d.adminPenaltyTargets.items.map((t) => ({
      __typename: 'PenaltyTarget',
      member: briefOf(t.member),
      activeWarningCount: t.warningCount,
      reachedWeekStart: t.reachedWeek,
      reachedAt: null,
      teams: t.teams.map(teamLabel),
    })),
  };
};

const adminDeletedWarningsQuery: Op = async ({ after }, auth) => {
  type Deleted = { warningId: string; member: Brief; weekStart: string; deleteReason: string; deletedAt: string; restoreTeams: { id: string; name: string }[] };
  const d = await ask<{ adminDeletedWarnings: { items: Deleted[]; nextCursor: string | null } }>(
    `query($a: String) { adminDeletedWarnings(after: $a) { items { warningId member { ${BRIEF} } weekStart deleteReason deletedAt restoreTeams { id name } } nextCursor } }`,
    { a: after ?? null },
    auth,
  );
  const p = d.adminDeletedWarnings;
  return {
    deletedWarnings: {
      __typename: 'DeletedWarningConnection',
      nodes: p.items.map((w) => ({
        __typename: 'DeletedWarning',
        id: w.warningId,
        member: briefOf(w.member),
        weekStart: w.weekStart,
        weekEnd: weekEndOf(w.weekStart),
        deleteReason: w.deleteReason,
        deletedAt: w.deletedAt,
        restoreCategories: w.restoreTeams.map(teamLabel),
      })),
      pageInfo: cursorPage(p.nextCursor),
      totalCount: knownTotal(p.items, p.nextCursor, after),
    },
  };
};

const adminRestorePreview: Op = async ({ warningId }, auth) => {
  const d = await ask<{ previewWarningRestore: { member: Brief; teamDeleted: boolean; impact: Impact } }>(
    `query($w: ID!) { previewWarningRestore(warningId: $w) { member { ${BRIEF} } teamDeleted impact { ${IMPACT} } } }`,
    { w: warningId },
    auth,
  );
  const p = d.previewWarningRestore;
  return { restoreWarningPreview: { ...toPreview(p.member, p.impact), restoresWithoutCategory: p.teamDeleted } };
};

/** 백엔드 오류 코드를 화면 계약 코드로 바꿔 다시 던진다 */
async function askAliased<T>(aliases: Record<string, string>, query: string, vars: Record<string, unknown>, auth: Auth): Promise<T> {
  try {
    return await ask<T>(query, vars, auth);
  } catch (e) {
    if (!(e instanceof BridgeError)) throw e;
    throw new BridgeError(e.errors.map((x) => (x.extensions?.code && aliases[x.extensions.code] ? { ...x, extensions: { ...x.extensions, code: aliases[x.extensions.code] } } : x)));
  }
}

const adminRestoreWarning: Op = async ({ warningId }, auth) => {
  // 이미 복구된 경고(ALREADY_HANDLED) = 화면 계약의 "그 경고가 없어짐"(NOT_FOUND): 목록을 다시 읽고 창을 닫는다
  const d = await askAliased<{ restoreWarning: { member: Brief } }>(
    { ALREADY_HANDLED: 'NOT_FOUND' },
    `mutation($w: ID!) { restoreWarning(warningId: $w) { member { ${BRIEF} } } }`,
    { w: warningId },
    auth,
  );
  return { restoreWarning: recalcPayload(d.restoreWarning.member) };
};

const adminFulfillPenalty: Op = async ({ memberId }, auth) => {
  const d = await ask<{ fulfillPenalty: { member: Brief } }>(`mutation($m: ID!) { fulfillPenalty(memberId: $m) { member { ${BRIEF} } } }`, { m: memberId }, auth);
  return { fulfillPenalty: recalcPayload(d.fulfillPenalty.member) };
};

type BackendPeriod = { id: string; weekStart: string; weekEnd: string; reason: string };
const PERIOD_FIELDS = 'id weekStart weekEnd reason';
/** 같은 주가 이미 있음: 서버 EXEMPTION_PERIOD_DUPLICATE = 화면 계약 EXEMPTION_DUPLICATE (그 자리 안내) */
const PERIOD_ALIASES = { EXEMPTION_PERIOD_DUPLICATE: 'EXEMPTION_DUPLICATE' };
const toPeriod = (p: BackendPeriod) => ({ __typename: 'ExemptionPeriod', ...p, isPast: p.weekEnd < todayKst() });

const adminPeriodsQuery: Op = async ({ after }, auth) => {
  const d = await ask<{ exemptionPeriods: { items: BackendPeriod[]; nextCursor: string | null } }>(
    `query($a: String) { exemptionPeriods(after: $a) { items { ${PERIOD_FIELDS} } nextCursor } }`,
    { a: after ?? null },
    auth,
  );
  return { exemptionPeriods: { __typename: 'ExemptionPeriodConnection', nodes: d.exemptionPeriods.items.map(toPeriod), pageInfo: cursorPage(d.exemptionPeriods.nextCursor) } };
};

type RetroPreview = { weekStart: string; retroactive: boolean; items: { member: Brief; currentStatus: string; impact: Impact }[] };
const RETRO_FIELDS = `weekStart retroactive items { member { ${BRIEF} } currentStatus impact { ${IMPACT} } }`;

type PeriodChange = { weekStart: string; currentStatus: string; newStatus: string };
type PeriodChangePreview = { items: { member: Brief; changes: PeriodChange[]; impact: Impact }[]; keptNotJudged: number; keptPersonal: number };

const toPeriodImpact = (member: Brief, changes: PeriodChange[], impact: Impact) => {
  const { warningCountBefore, warningCountAfter, penaltyChange, frozenByFulfillment } = toPreview(member, impact);
  return {
    __typename: 'ExemptionPeriodImpact',
    member: briefOf(member),
    judgments: changes.map((c) => ({ __typename: 'JudgmentStatusChange', weekStart: c.weekStart, before: c.currentStatus, after: c.newStatus })),
    warningCountBefore,
    warningCountAfter,
    penaltyChange,
    frozenByFulfillment,
  };
};

/** 등록은 previewExemptionPeriod, 이미 있는 기간을 옮기거나(weekStart) 지우는(weekStart 없음) 것은 previewExemptionPeriodChange */
const adminPeriodPreview: Op = async ({ periodId, weekStart }, auth) => {
  if (periodId == null) {
    const d = await ask<{ previewExemptionPeriod: RetroPreview }>(`query($w: String!) { previewExemptionPeriod(weekStart: $w) { ${RETRO_FIELDS} } }`, { w: weekStart }, auth);
    const p = d.previewExemptionPeriod;
    return {
      exemptionPeriodPreview: {
        __typename: 'ExemptionPeriodPreview',
        isRetroactive: p.retroactive,
        changes: p.items.map((c) => toPeriodImpact(c.member, [{ weekStart: p.weekStart, currentStatus: c.currentStatus, newStatus: 'EXEMPT' }], c.impact)),
        keptNotJudged: 0,
        keptPersonal: 0,
        basis: null,
      },
    };
  }
  const d = await askAliased<{ previewExemptionPeriodChange: PeriodChangePreview }>(
    PERIOD_ALIASES,
    `query($id: ID!, $w: String) { previewExemptionPeriodChange(id: $id, weekStart: $w) { items { member { ${BRIEF} } changes { weekStart currentStatus newStatus } impact { ${IMPACT} } } keptNotJudged keptPersonal } }`,
    { id: periodId, w: weekStart ?? null },
    auth,
  );
  const { items, keptNotJudged, keptPersonal } = d.previewExemptionPeriodChange;
  return {
    exemptionPeriodPreview: {
      __typename: 'ExemptionPeriodPreview',
      isRetroactive: items.length + keptNotJudged + keptPersonal > 0,
      changes: items.map((c) => toPeriodImpact(c.member, c.changes, c.impact)),
      keptNotJudged,
      keptPersonal,
      basis: null,
    },
  };
};

const periodWrite =
  (kind: 'create' | 'update'): Op =>
  async ({ id, input }, auth) => {
    const i = input as { weekStart: string; reason: string };
    const field = kind === 'create' ? 'createExemptionPeriod' : 'updateExemptionPeriod';
    const d = await askAliased<Record<string, BackendPeriod>>(
      PERIOD_ALIASES,
      kind === 'create'
        ? `mutation($in: ExemptionPeriodInput!) { createExemptionPeriod(input: $in) { ${PERIOD_FIELDS} } }`
        : `mutation($id: ID!, $in: ExemptionPeriodInput!) { updateExemptionPeriod(id: $id, input: $in) { ${PERIOD_FIELDS} } }`,
      { id, in: { weekStart: i.weekStart, reason: i.reason } },
      auth,
    );
    return { [field]: toPeriod(d[field]!) };
  };

const adminDeletePeriod: Op = async ({ id }, auth) => {
  const d = await ask<{ deleteExemptionPeriod: boolean }>(`mutation($id: ID!) { deleteExemptionPeriod(id: $id) }`, { id }, auth);
  return { deleteExemptionPeriod: d.deleteExemptionPeriod };
};

type BackendRequest = BackendExemption & { requester: Brief; reason: string; respondedAt: string | null };
const REQUEST_FIELDS = `${EXEMPTION_FIELDS} requester { ${BRIEF} } reason respondedAt`;
const toRequest = (e: BackendRequest) => ({
  ...toExemption(e),
  member: briefOf(e.member),
  requestedBy: briefOf(e.requester),
  isRetroactive: e.weekStart < mondayOf(todayKst()),
});

const adminRequestsQuery: Op = async ({ status, after }, auth) => {
  const d = await ask<{ personalExemptionRequests: { items: BackendRequest[]; nextCursor: string | null } }>(
    `query($s: PersonalExemptionStatus, $a: String) { personalExemptionRequests(status: $s, after: $a) { items { ${REQUEST_FIELDS} } nextCursor } }`,
    { s: status ?? 'PENDING', a: after ?? null },
    auth,
  );
  const p = d.personalExemptionRequests;
  return {
    personalExemptionRequests: {
      __typename: 'PersonalExemptionRequestConnection',
      nodes: p.items.map(toRequest),
      pageInfo: cursorPage(p.nextCursor),
      totalCount: knownTotal(p.items, p.nextCursor, after),
    },
  };
};

const adminApprovalPreview: Op = async ({ requestId }, auth) => {
  const d = await ask<{ previewPersonalExemptionApproval: RetroPreview }>(
    `query($id: ID!) { previewPersonalExemptionApproval(id: $id) { ${RETRO_FIELDS} } }`,
    { id: requestId },
    auth,
  );
  // 아직 판정 안 된 주면 영향이 없다 → 화면은 null이면 미리보기를 건너뛴다
  const c = d.previewPersonalExemptionApproval.items[0];
  return { personalExemptionApprovalPreview: c ? toPreview(c.member, c.impact) : null };
};

const requestAction =
  (kind: 'approve' | 'reject'): Op =>
  async ({ requestId, reason }, auth) => {
    const field = kind === 'approve' ? 'approvePersonalExemption' : 'rejectPersonalExemption';
    const d = await ask<Record<string, BackendRequest>>(
      kind === 'approve'
        ? `mutation($id: ID!) { approvePersonalExemption(id: $id) { ${REQUEST_FIELDS} } }`
        : `mutation($id: ID!, $r: String!) { rejectPersonalExemption(id: $id, reason: $r) { ${REQUEST_FIELDS} } }`,
      { id: requestId, r: reason },
      auth,
    );
    return { [field]: toRequest(d[field]!) };
  };

type BackendAdminPost = { kind: 'POST' | 'COMMENT'; id: string; postId: string; title: string; content: string | null; author: Brief; createdAt: string };

const adminPostsQuery: Op = async ({ filter, search, after }, auth) => {
  const backendFilter = filter === 'POST' ? 'POSTS' : filter === 'COMMENT' ? 'COMMENTS' : 'ALL';
  const d = await ask<{ adminPosts: { items: BackendAdminPost[]; nextCursor: string | null } }>(
    `query($f: AdminPostFilter, $k: String, $a: String) { adminPosts(filter: $f, keyword: $k, after: $a) { items { kind id postId title content author { ${BRIEF} } createdAt } nextCursor } }`,
    { f: backendFilter, k: search || null, a: after ?? null },
    auth,
  );
  const p = d.adminPosts;
  return {
    adminContents: {
      __typename: 'ContentRowConnection',
      nodes: p.items.map((c) => ({
        __typename: 'ContentRow',
        kind: c.kind,
        targetId: c.id,
        postId: c.postId,
        // 서버 목록에 글 종류가 없다. 화면은 이 값을 쓰지 않는다
        postType: 'TROUBLESHOOTING',
        title: c.kind === 'COMMENT' && c.content ? c.content : c.title,
        author: briefOf(c.author),
        createdAt: c.createdAt,
      })),
      pageInfo: cursorPage(p.nextCursor),
      totalCount: knownTotal(p.items, p.nextCursor, after),
    },
  };
};

/* ---------------- 회원 관리 (기능명세서 9장 '회원 관리', 흐름문구 40-3 · 40-4) ---------------- */

type BackendAdminMember = {
  id: string;
  githubLogin: string;
  nickname: string;
  profileImageUrl: string | null;
  status: 'ACTIVE' | 'SUSPENDED';
  role: 'MEMBER' | 'ADMIN';
  createdAt: string;
  suspendedAt: string | null;
  suspendReason: string | null;
};
const ADMIN_MEMBER_FIELDS = 'id githubLogin nickname profileImageUrl status role createdAt suspendedAt suspendReason';
const toAdminMember = ({ nickname, githubLogin, profileImageUrl, ...m }: BackendAdminMember) => ({
  __typename: 'AdminMemberRow',
  ...m,
  member: { __typename: 'Member', id: m.id, nickname, githubLogin, profileImageUrl },
});

/** 검색어의 '@'는 서버가 뗀다. status가 없으면 모든 상태 */
const adminMembersQuery: Op = async ({ status, search, after }, auth) => {
  const d = await ask<{ adminMembers: { items: BackendAdminMember[]; nextCursor: string | null } }>(
    `query($q: String, $s: MemberStatus, $a: String) { adminMembers(query: $q, status: $s, after: $a) { items { ${ADMIN_MEMBER_FIELDS} } nextCursor } }`,
    { q: search || null, s: status ?? null, a: after ?? null },
    auth,
  );
  const p = d.adminMembers;
  return { adminMembers: { __typename: 'AdminMemberConnection', nodes: p.items.map(toAdminMember), pageInfo: cursorPage(p.nextCursor) } };
};

const suspendMember: Op = async ({ memberId, reason }, auth) => {
  try {
    const d = await ask<{ suspendMember: BackendAdminMember }>(
      `mutation($id: ID!, $r: String!) { suspendMember(memberId: $id, reason: $r) { ${ADMIN_MEMBER_FIELDS} } }`,
      { id: memberId, r: reason },
      auth,
    );
    return { suspendMember: toAdminMember(d.suspendMember) };
  } catch (e) {
    // 빈 사유(REASON_REQUIRED) = 화면 계약의 사유 칸 오류. 긴 사유(INVALID_INPUT)와 문구가 달라 칸 이름으로 가른다
    if (e instanceof BridgeError) {
      throw new BridgeError(
        e.errors.map((x) => (x.extensions?.code === 'REASON_REQUIRED' ? { ...x, extensions: { ...x.extensions, code: 'VALIDATION_FAILED', field: 'reason' } } : x)),
      );
    }
    throw e;
  }
};

const memberAction =
  (field: 'unsuspendMember' | 'promoteMemberToAdmin'): Op =>
  async ({ memberId }, auth) => {
    const d = await ask<Record<string, BackendAdminMember>>(`mutation($id: ID!) { ${field}(memberId: $id) { ${ADMIN_MEMBER_FIELDS} } }`, { id: memberId }, auth);
    return { [field]: toAdminMember(d[field]!) };
  };

/* ---------------- 공지 · 내 경고 ---------------- */

type BackendNotice = { id: string; title: string; content: string; isPinned: boolean; isSystem: boolean; systemKey: 'GRASS_RULES' | 'REPO_COPYRIGHT' | null; createdAt: string; updatedAt: string | null };
const NOTICE_FIELDS = 'id title content isPinned isSystem systemKey createdAt updatedAt';

/** 공지 목록 (고정 먼저 · 최신순, 서버 정렬 그대로) */
const noticeListQuery: Op = async ({ after }, auth) => {
  const { notices } = await ask<{ notices: { items: BackendNotice[]; nextCursor: string | null } }>(
    `query($after: String) { notices(after: $after) { items { ${NOTICE_FIELDS} } nextCursor } }`,
    { after: after ?? null },
    auth,
  );
  return {
    notices: {
      __typename: 'NoticeConnection',
      nodes: notices.items.map((n) => ({ __typename: 'Notice', ...n })),
      pageInfo: pageInfo(notices.nextCursor),
    },
  };
};

/** 공지 하나. 없는 공지는 화면 계약대로 null(404) */
const noticeDetailQuery: Op = async ({ id }, auth) => {
  const r = await callBackend<{ notice: BackendNotice }>(`query($id: ID!) { notice(id: $id) { ${NOTICE_FIELDS} } }`, { id }, auth);
  if (r.errors?.[0]?.extensions?.code === 'NOT_FOUND') return { notice: null };
  if (r.errors?.length || !r.data) throw new BridgeError(r.errors ?? []);
  return { notice: { __typename: 'Notice', ...r.data.notice } };
};

const noticeWrite =
  (mode: 'create' | 'update'): Op =>
  async ({ id, input }, auth) => {
    const i = input as { title: string; content: string; isPinned?: boolean };
    const field = mode === 'create' ? 'createNotice' : 'updateNotice';
    const d = await ask<Record<string, BackendNotice>>(
      mode === 'create'
        ? `mutation($input: NoticeInput!) { createNotice(input: $input) { ${NOTICE_FIELDS} } }`
        : `mutation($id: ID!, $input: NoticeInput!) { updateNotice(id: $id, input: $input) { ${NOTICE_FIELDS} } }`,
      { id, input: { title: i.title, content: i.content, isPinned: i.isPinned ?? false } },
      auth,
    );
    return { [field]: { __typename: 'Notice', ...d[field]! } };
  };

const noticeDelete: Op = async ({ id }, auth) =>
  ({ deleteNotice: (await ask<{ deleteNotice: boolean }>(`mutation($id: ID!) { deleteNotice(id: $id) }`, { id }, auth)).deleteNotice });

const noticeSetPinned: Op = async ({ id, pinned }, auth) => {
  const d = await ask<{ setNoticePinned: { id: string; isPinned: boolean } }>(
    `mutation($id: ID!, $p: Boolean!) { setNoticePinned(id: $id, isPinned: $p) { id isPinned } }`,
    { id, p: pinned },
    auth,
  );
  return { setNoticePinned: { __typename: 'Notice', ...d.setNoticePinned } };
};

const labelOfCategory = (name: string) => ({
  __typename: 'TeamLabel',
  kind: labelKind(name),
  name: labelKind(name) === 'PUBLIC' ? name : null,
});

/** 내 경고 · 벌칙 (AC-02): 요약 + 이력. 이력은 끝까지 따라가 한 목록으로 */
const warningsQuery: Op = async (_v, auth) => {
  const [state, first] = await Promise.all([
    loadWarningState(auth),
    ask<{ myWarningHistory: { onHold: boolean; items: { weekStart: string; weekEnd: string; verifiedDays: number | null; recordCount: number | null; categories: string[]; status: string }[]; nextCursor: string | null } }>(
      `{ myWarningHistory { onHold items { weekStart weekEnd verifiedDays recordCount categories status } nextCursor } }`,
      {},
      auth,
    ),
  ]);
  const items = [...first.myWarningHistory.items];
  let after = first.myWarningHistory.nextCursor;
  for (let i = 0; after && i < 10; i += 1) {
    const next: { myWarningHistory: { items: typeof items; nextCursor: string | null } } = await ask(
      `query($after: String) { myWarningHistory(after: $after) { items { weekStart weekEnd verifiedDays recordCount categories status } nextCursor } }`,
      { after },
      auth,
    );
    items.push(...next.myWarningHistory.items);
    after = next.myWarningHistory.nextCursor;
  }
  return {
    myWarnings: {
      __typename: 'MyWarnings',
      state,
      history: items.map((w) => ({
        __typename: 'WarningRecord',
        id: w.weekStart,
        weekStart: w.weekStart,
        weekEnd: w.weekEnd,
        verifiedDays: w.verifiedDays,
        recordCount: w.recordCount,
        categories: w.categories.map(labelOfCategory),
        standing: w.status,
      })),
    },
  };
};

/* ---------------- 레포 보기 (PR-03, 흐름문구 41절) ---------------- */

type BackendRepositoryInfo = {
  fetchedAt: string;
  homepageUrl: string | null;
  topics: string[];
  stargazerCount: number;
  forkCount: number;
  pushedAt: string | null;
  languages: { totalBytes: number; items: { name: string; color: string | null; bytes: number }[] } | null;
  releases: { totalCount: number; latest: { tagName: string; url: string; publishedAt: string | null } | null } | null;
  deployments: { latest: { environment: string; state: 'SUCCESS' | 'FAILURE' | 'IN_PROGRESS' | 'INACTIVE' | 'UNKNOWN'; updatedAt: string } | null } | null;
};

type BackendRepositoryView = {
  status: 'OK' | 'NOT_LOADED' | 'IDENTITY_MISMATCH';
  name: string;
  nameWithOwner: string | null;
  url: string | null;
  fetchedAt: string | null;
  defaultBranch: string | null;
  commitSha: string | null;
  entries: { name: string; type: 'FILE' | 'DIRECTORY' | 'SYMLINK' | 'SUBMODULE'; size: number | null }[];
  entriesTruncated: boolean;
  readme: { path: string; text: string; truncated: boolean } | null;
  licenseFileName: string | null;
  refreshing: boolean;
};

/** repositoryViewQuery와 나눠 묻는다 — 합치면 복잡도 51로 한도 50을 넘어 레포 보기가 통째로 거절된다 */
const repositoryInfoQuery: Op = async ({ memberId, name }, auth) => {
  const { repositoryInfo: info } = await ask<{ repositoryInfo: BackendRepositoryInfo | null }>(
    `query($memberId: ID!, $name: String!) { repositoryInfo(memberId: $memberId, name: $name) {
      fetchedAt homepageUrl topics stargazerCount forkCount pushedAt
      languages { totalBytes items { name color bytes } }
      releases { totalCount latest { tagName url publishedAt } }
      deployments { latest { environment state updatedAt } } } }`,
    { memberId, name },
    auth,
  );
  return { repositoryInfo: info && infoOf(info) };
};

const infoOf = ({ languages, releases, deployments, ...info }: BackendRepositoryInfo) => ({
  __typename: 'RepositoryInfo',
  ...info,
  languages: languages && { __typename: 'RepositoryLanguages', ...languages, items: languages.items.map((l) => ({ __typename: 'RepositoryLanguage', ...l })) },
  releases: releases && { __typename: 'RepositoryReleases', ...releases, latest: releases.latest && { __typename: 'RepositoryRelease', ...releases.latest } },
  deployments: deployments && { __typename: 'RepositoryDeployments', latest: deployments.latest && { __typename: 'RepositoryDeployment', ...deployments.latest } },
});

const repositoryViewQuery: Op = async ({ memberId, name }, auth) => {
  const { repositoryView: v } = await ask<{ repositoryView: BackendRepositoryView }>(
    `query($memberId: ID!, $name: String!) { repositoryView(memberId: $memberId, name: $name) {
      status name nameWithOwner url fetchedAt defaultBranch commitSha entriesTruncated licenseFileName refreshing
      entries { name type size }
      readme { path text truncated } } }`,
    { memberId, name },
    auth,
  );
  return {
    repositoryView: {
      __typename: 'RepositoryView',
      ...v,
      entries: v.entries.map((e) => ({ __typename: 'RepositoryEntry', ...e })),
      readme: v.readme ? { __typename: 'RepositoryReadme', ...v.readme } : null,
    },
  };
};

/** github를 함께 묻는 까닭: 이 조회가 서버의 빈 프로필 캐시를 뒤에서 채운다 — 아직 못 불러온 레포가 조금 뒤에 풀린다 (41-6) */
const repositoryAboutQuery: Op = async ({ memberId, name }, auth) => {
  const { profile: p } = await ask<{ profile: { nickname: string; github: { repositories: { name: string; description: string | null; isFork: boolean }[] } } }>(
    `query($memberId: ID!) { profile(memberId: $memberId) { nickname github { repositories { name description isFork } } } }`,
    { memberId },
    auth,
  );
  const repo = p.github.repositories.find((r) => r.name === name);
  return { repositoryAbout: { __typename: 'RepositoryAbout', nickname: p.nickname, description: repo?.description ?? null, isFork: repo?.isFork ?? null } };
};

const githubMembersQuery: Op = async ({ githubIds }, auth) => {
  const { membersByGithubIds: found } = await ask<{ membersByGithubIds: { githubId: string; memberId: string }[] }>(
    `query($githubIds: [ID!]!) { membersByGithubIds(githubIds: $githubIds) { githubId memberId } }`,
    { githubIds },
    auth,
  );
  return { githubMembers: found.map((m) => ({ __typename: 'GithubMember', ...m })) };
};

const repositoryCopyrightNoticeQuery: Op = async (_v, auth) => {
  const { systemNotice: n } = await ask<{ systemNotice: { id: string } | null }>(`{ systemNotice(key: REPO_COPYRIGHT) { id } }`, {}, auth);
  return { repositoryCopyrightNotice: n ? { __typename: 'Notice', id: n.id } : null };
};

export const BRIDGED: Record<string, Op> = {
  SessionQuery: sessionQuery,
  SessionPingQuery: sessionPingQuery,
  SessionExchangeLoginCode: exchangeLoginCode,
  SessionLogout: logout,
  HomeQuery: homeQuery,
  HomeNoticesQuery: homeNoticesQuery,
  WeeklyQuery: weeklyQuery,
  WeeklyHistoryQuery: weeklyHistoryQuery,
  TeamListQuery: teamListQuery,
  TeamInvitationsQuery: teamInvitationsQuery,
  NoticeListQuery: noticeListQuery,
  NoticeDetailQuery: noticeDetailQuery,
  AdminNoticesQuery: noticeListQuery,
  AdminNoticesEditorQuery: noticeDetailQuery,
  AdminNoticesCreate: noticeWrite('create'),
  AdminNoticesUpdate: noticeWrite('update'),
  AdminNoticesDelete: noticeDelete,
  AdminNoticesSetPinned: noticeSetPinned,
  WarningsQuery: warningsQuery,
  TeamManageQuery: teamManageQuery,
  TeamManagedContentsQuery: teamManagedContentsQuery,
  TeamInviteMember: teamInviteMember,
  TeamCancelInvitation: teamCancelInvitation,
  TeamKickMember: teamKickMember,
  TeamTransferLeadership: teamTransferLeadership,
  TeamSetVisibility: teamSetVisibility,
  TeamUpdateInfo: teamUpdateInfo,
  TeamCreateImageUpload: teamCreateImageUpload,
  TeamSetImage: teamSetImage,
  TeamRemoveImage: teamRemoveImage,
  TeamRepoLinksQuery: teamRepoLinksQuery,
  TeamLinkRepo: teamLinkRepo,
  TeamChangeRepoChannel: teamChangeRepoChannel,
  TeamRegenerateRepoSecret: teamRegenerateRepoSecret,
  TeamUnlinkRepo: teamUnlinkRepo,
  TeamDelete: teamDelete,
  TeamLeave: teamLeave,
  TeamExemptionQuery: teamExemptionQuery,
  TeamRequestExemption: teamRequestExemption,
  TeamCancelExemption: teamCancelExemption,
  TeamScopeQuery: teamScopeQuery,
  TeamBoardQuery: teamBoardQuery,
  TeamRespondInvitation: teamRespondInvitation,
  TeamCreate: teamCreate,
  TeamJoinByInviteCode: teamJoinByInviteCode,
  PostListQuery: postListQuery,
  PostTypeCountsQuery: postTypeCountsQuery,
  PostTagsQuery: postTagsQuery,
  PostDetailQuery: postDetailQuery,
  PostEditorPostQuery: postEditorPostQuery,
  PostEditorTeamsQuery: postEditorTeamsQuery,
  PostCreate: postWrite('create'),
  PostUpdate: postWrite('update'),
  PostDelete: postDelete,
  PostAddComment: commentWrite('add'),
  PostUpdateComment: commentWrite('update'),
  PostDeleteComment: commentDelete,
  ProfileQuery: profileQuery,
  ProfileTeamWeeksQuery: profileTeamWeeksQuery,
  ProfileGitHubQuery: profileGitHubQuery,
  ProfileHistoryQuery: profileHistoryQuery,
  HeaderMemberSearchQuery: headerMemberSearchQuery,
  ProfileInviteToTeam: profileInviteToTeam,
  GrassRefresh: refreshMyGrass,
  ActivityLogQuery: myActivityLogQuery,
  MemberActivityLogQuery: memberActivityLogQuery,
  // 배지 · 탭 · 대시보드 요약이 모두 서버 adminDashboardSummary 한 곳에서 온다. 셋은 Apollo 캐시의 같은 객체
  // (ROOT_QUERY.adminDashboardSummary, id 없음)에 쓰므로, 출처가 다르면 마지막에 돈 쿼리 값으로 화면마다 숫자가 바뀐다 (1-8, 동일성 ③)
  AdminLayoutCountsQuery: adminDashboardSummaryQuery,
  AdminDashboardSummaryQuery: adminDashboardSummaryQuery,
  AdminDashboardWeekQuery: adminDashboardWeekQuery,
  AdminTeamsQuery: adminTeamsQuery,
  AdminGitHubUsageQuery: adminGitHubUsageQuery,
  AdminDashboardCorrectionPreviewQuery: adminCorrectionPreview,
  AdminDashboardCorrectJudgment: adminCorrectJudgment,
  AdminDashboardRerunHeld: adminRerunHeld,
  AdminWarningsPenaltyTargetsQuery: adminPenaltyTargetsQuery,
  AdminWarningsDeletedQuery: adminDeletedWarningsQuery,
  AdminWarningsRestorePreviewQuery: adminRestorePreview,
  AdminWarningsRestoreWarning: adminRestoreWarning,
  AdminWarningsFulfillPenalty: adminFulfillPenalty,
  AdminExemptionsPeriodsQuery: adminPeriodsQuery,
  AdminExemptionsPeriodPreviewQuery: adminPeriodPreview,
  AdminExemptionsCreatePeriod: periodWrite('create'),
  AdminExemptionsUpdatePeriod: periodWrite('update'),
  AdminExemptionsDeletePeriod: adminDeletePeriod,
  AdminExemptionsRequestsQuery: adminRequestsQuery,
  AdminExemptionsSummaryQuery: adminDashboardSummaryQuery,
  AdminExemptionsApprovalPreviewQuery: adminApprovalPreview,
  AdminExemptionsApprove: requestAction('approve'),
  AdminExemptionsReject: requestAction('reject'),
  AdminPostsQuery: adminPostsQuery,
  AdminPostsDeletePost: postDelete,
  AdminPostsDeleteComment: commentDelete,
  AdminMembersQuery: adminMembersQuery,
  AdminMembersSuspend: suspendMember,
  AdminMembersUnsuspend: memberAction('unsuspendMember'),
  AdminMembersPromote: memberAction('promoteMemberToAdmin'),
  RepoViewQuery: repositoryViewQuery,
  RepoAboutQuery: repositoryAboutQuery,
  RepoInfoQuery: repositoryInfoQuery,
  RepoContributorMembersQuery: githubMembersQuery,
  RepoCopyrightNoticeQuery: repositoryCopyrightNoticeQuery,
  ...CHAT_BRIDGED,
  ...NOTIFICATION_BRIDGED,
};

export const isBridged = (operationName: string | null | undefined): operationName is string =>
  !!operationName && operationName in BRIDGED;

/** 브리지 실행. 백엔드 오류는 { data: null, errors } 그대로 돌려준다 */
export async function runBridged(operationName: string, variables: Vars, auth: Auth) {
  try {
    return { data: await BRIDGED[operationName]!(variables, auth) };
  } catch (e) {
    if (e instanceof BridgeError) return { data: null, errors: e.errors };
    // 서버에 닿지 못함 → 전송 계층 오류로 넘겨 화면이 "인터넷 연결" 안내를 띄우게 한다
    if (e instanceof BackendUnreachable) throw e;
    return { data: null, errors: [{ message: String(e), extensions: { code: 'INTERNAL' } }] };
  }
}
