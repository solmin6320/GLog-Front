import { addDays } from '@/shared/lib/kst';
/**
 * 브리지 변환 단위 테스트. backend.ts의 callBackend · ask를 가짜로 바꿔
 * (가) 백엔드로 보낸 쿼리 · 변수와 (나) 프론트 계약 모양으로 바꾼 결과를 본다.
 */
import type * as BackendModule from './backend';
import type { GqlResult } from './backend';
import { BRIDGED, isBridged, runBridged } from './operations';

type Vars = Record<string, unknown>;
type Reply = GqlResult<Record<string, unknown>> | ((vars: Vars, query: string) => GqlResult<Record<string, unknown>>);

const fake = vi.hoisted(() => {
  const routes = new Map<string, unknown>();
  const calls: { field: string; query: string; vars: Record<string, unknown>; auth: string | null }[] = [];
  /** 첫 선택 집합의 첫 필드 = 루트 필드 (쿼리 머리의 변수 선언은 { 앞에 있다) */
  const rootOf = (query: string) => /\{\s*(\w+)/.exec(query)?.[1] ?? '';
  return { routes, calls, rootOf };
});

vi.mock('./backend', async (importOriginal) => {
  const actual = await importOriginal<typeof BackendModule>();
  const callBackend = async (query: string, vars: Record<string, unknown>, auth: string | null) => {
    const field = fake.rootOf(query);
    fake.calls.push({ field, query, vars, auth });
    const r = fake.routes.get(field) as Reply | undefined;
    if (!r) throw new Error(`no fake for ${field}`);
    return typeof r === 'function' ? r(vars, query) : r;
  };
  const ask = async (query: string, vars: Record<string, unknown>, auth: string | null) => {
    const r = await callBackend(query, vars, auth);
    if (r.errors?.length || !r.data) throw new actual.BridgeError(r.errors ?? [{ message: 'empty response', extensions: { code: 'INTERNAL' } }]);
    return r.data;
  };
  return { ...actual, callBackend, ask };
});

const AUTH = 'Bearer x';
const ok = (data: Record<string, unknown>): GqlResult<Record<string, unknown>> => ({ data });
const fail = (code: string, message = code): GqlResult<Record<string, unknown>> => ({
  data: null,
  errors: [{ message, extensions: { code, classification: 'BAD_REQUEST' } }],
});
const on = (field: string, reply: Reply) => fake.routes.set(field, reply);
const callsOf = (field: string) => fake.calls.filter((c) => c.field === field);

const ME = { id: '1', githubLogin: 'hdg', nickname: '한동관', profileImageUrl: null, status: 'ACTIVE', role: 'ADMIN' };
const brief = (id: string, nickname: string) => ({ id, nickname, githubLogin: `gh${id}` });

/** loadViewer · SessionQuery · TeamListQuery 모두 `{ me ...`로 시작한다 → 합친 모양으로 답한다 */
function onMe(me: Record<string, unknown> = ME, myTeams: unknown[] = [], invitations: unknown[] = []) {
  on('me', ok({ me, myTeams, receivedTeamInvitations: { items: invitations } }));
}

beforeEach(() => {
  fake.routes.clear();
  fake.calls.length = 0;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-01T10:00:00+09:00'));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('runBridged · isBridged', () => {
  it('BRIDGED에 없는 연산은 isBridged가 false', () => {
    expect(isBridged('NoSuchQuery')).toBe(false);
    expect(isBridged(null)).toBe(false);
    expect(isBridged(undefined)).toBe(false);
    expect(isBridged('')).toBe(false);
    expect(isBridged('SessionQuery')).toBe(true);
  });

  it('BridgeError가 아닌 예외는 INTERNAL로 감싼다', async () => {
    on('notices', () => {
      throw new TypeError('boom');
    });
    const r = await runBridged('NoticeListQuery', {}, AUTH);
    expect(r).toEqual({ data: null, errors: [{ message: 'TypeError: boom', extensions: { code: 'INTERNAL' } }] });
  });

  it('백엔드에 닿지 못하면(BackendUnreachable) 감싸지 않고 던진다 → 화면은 네트워크 오류', async () => {
    const { BackendUnreachable } = await import('./backend');
    on('notices', () => {
      throw new BackendUnreachable('Failed to fetch');
    });
    await expect(runBridged('NoticeListQuery', {}, AUTH)).rejects.toBeInstanceOf(BackendUnreachable);
  });

  it('백엔드 오류는 { data: null, errors } 그대로', async () => {
    on('notices', fail('UNAUTHENTICATED', '로그인 필요'));
    const r = await runBridged('NoticeListQuery', {}, AUTH);
    expect(r.data).toBeNull();
    expect(r.errors).toEqual([{ message: '로그인 필요', extensions: { code: 'UNAUTHENTICATED', classification: 'BAD_REQUEST' } }]);
  });

  it('authorization 헤더 값을 백엔드 호출에 그대로 넘긴다', async () => {
    on('notices', ok({ notices: { items: [], nextCursor: null } }));
    await runBridged('NoticeListQuery', {}, AUTH);
    expect(callsOf('notices')[0]!.auth).toBe(AUTH);
  });
});

describe('팀 오류 코드 별칭 (TEAM_ERROR_ALIASES)', () => {
  it.each([
    ['TEAM_CODE_NOT_FOUND', 'INVITE_CODE_NOT_FOUND'],
    ['TEAM_ALREADY_JOINED', 'ALREADY_TEAM_MEMBER'],
    ['INVITATION_ALREADY_JOINED', 'ALREADY_TEAM_MEMBER'],
    ['INVITEE_ALREADY_MEMBER', 'ALREADY_TEAM_MEMBER'],
    ['LEADER_LAST_MEMBER', 'LAST_MEMBER'],
    ['EXEMPTION_REQUEST_DUPLICATE', 'EXEMPTION_DUPLICATE'],
  ])('%s → %s (메시지 · 다른 extensions는 그대로)', async (backendCode, frontCode) => {
    on('joinTeamByCode', fail(backendCode, '원문 메시지'));
    const r = await runBridged('TeamJoinByInviteCode', { code: 'ABC123' }, AUTH);
    expect(r.data).toBeNull();
    expect(r.errors).toEqual([{ message: '원문 메시지', extensions: { code: frontCode, classification: 'BAD_REQUEST' } }]);
  });

  it('팀 삭제 TEAM_HAS_ACTIVE_WARNINGS는 화면 계약 코드와 이름이 같아 그대로 넘긴다', async () => {
    const msg = '경고가 남아 있는 팀은 삭제할 수 없어요. 시스템 관리자에게 요청해 주세요.';
    on('deleteTeam', fail('TEAM_HAS_ACTIVE_WARNINGS', msg));
    const r = await runBridged('TeamDelete', { teamId: '3' }, AUTH);
    expect(r.data).toBeNull();
    expect(r.errors).toEqual([{ message: msg, extensions: { code: 'TEAM_HAS_ACTIVE_WARNINGS', classification: 'BAD_REQUEST' } }]);
  });

  it('별칭에 없는 코드는 바꾸지 않는다', async () => {
    on('joinTeamByCode', fail('FORBIDDEN'));
    const r = await runBridged('TeamJoinByInviteCode', { code: 'ABC123' }, AUTH);
    expect(r.errors?.[0]?.extensions?.code).toBe('FORBIDDEN');
  });

  it('오류가 여러 개면 각각 바꾼다', async () => {
    on('leaveTeam', {
      data: null,
      errors: [
        { message: 'a', extensions: { code: 'LEADER_LAST_MEMBER' } },
        { message: 'b', extensions: { code: 'VALIDATION_ERROR' } },
        { message: 'c' },
      ],
    });
    const r = await runBridged('TeamLeave', { teamId: '3' }, AUTH);
    expect(r.errors).toEqual([
      { message: 'a', extensions: { code: 'LAST_MEMBER' } },
      { message: 'b', extensions: { code: 'VALIDATION_ERROR' } },
      { message: 'c' },
    ]);
  });

  it('팀 연산이 아니면(askTeam을 거치지 않으면) 별칭을 쓰지 않는다', async () => {
    on('notices', fail('TEAM_CODE_NOT_FOUND'));
    const r = await runBridged('NoticeListQuery', {}, AUTH);
    expect(r.errors?.[0]?.extensions?.code).toBe('TEAM_CODE_NOT_FOUND');
  });

  it('성공하면 코드 · 변수를 보내고 Team으로 바꾼다', async () => {
    on(
      'joinTeamByCode',
      ok({ joinTeamByCode: { id: '3', name: '알고리즘', description: null, isPublic: true, isLeader: false, memberCount: 4, joinedAt: '2026-10-01T10:00:00+09:00' } }),
    );
    const r = await runBridged('TeamJoinByInviteCode', { code: 'ABC123' }, AUTH);
    expect(callsOf('joinTeamByCode')[0]!.vars).toEqual({ code: 'ABC123' });
    expect(r.data).toEqual({
      joinTeamByInviteCode: { __typename: 'Team', id: '3', name: '알고리즘', description: null, isPublic: true, viewerRole: 'MEMBER', memberCount: 4 },
    });
  });
});

describe('글 · 댓글 삭제: 작성자 삭제가 FORBIDDEN이면 관리자 삭제로', () => {
  describe.each([
    ['PostDelete', 'deletePost', 'adminDeletePost', 'adminDeletePost(postId: $id)'],
    ['AdminPostsDeletePost', 'deletePost', 'adminDeletePost', 'adminDeletePost(postId: $id)'],
    ['PostDeleteComment', 'deleteComment', 'adminDeleteComment', 'adminDeleteComment(commentId: $id)'],
    ['AdminPostsDeleteComment', 'deleteComment', 'adminDeleteComment', 'adminDeleteComment(commentId: $id)'],
  ])('%s', (op, authorField, adminField, adminSnippet) => {
    it('작성자 삭제가 되면 관리자 삭제를 부르지 않는다', async () => {
      on(authorField, ok({ [authorField]: true }));
      const r = await runBridged(op, { id: 'p1' }, AUTH);
      expect(r).toEqual({ data: { [authorField]: true } });
      expect(callsOf(authorField)[0]!.vars).toEqual({ id: 'p1' });
      expect(callsOf(adminField)).toHaveLength(0);
    });

    it('FORBIDDEN이면 같은 id로 관리자 삭제를 한 번 부른다', async () => {
      on(authorField, fail('FORBIDDEN'));
      on(adminField, ok({ [adminField]: true }));
      const r = await runBridged(op, { id: 'p1' }, AUTH);
      expect(r).toEqual({ data: { [authorField]: true } });
      const admin = callsOf(adminField);
      expect(admin).toHaveLength(1);
      expect(admin[0]!.query).toEqual(expect.stringContaining(adminSnippet));
      expect(admin[0]!.vars).toEqual({ id: 'p1' });
    });

    it('관리자 삭제도 실패하면 그 오류를 돌려준다', async () => {
      on(authorField, fail('FORBIDDEN'));
      on(adminField, fail('FORBIDDEN', '관리자 아님'));
      const r = await runBridged(op, { id: 'p1' }, AUTH);
      expect(r.data).toBeNull();
      expect(r.errors?.[0]?.message).toBe('관리자 아님');
    });

    it.each(['NOT_FOUND', 'POST_DELETED', 'INTERNAL_ERROR'])('%s는 다시 시도하지 않고 그대로 돌려준다', async (code) => {
      on(authorField, fail(code));
      const r = await runBridged(op, { id: 'p1' }, AUTH);
      expect(r.data).toBeNull();
      expect(r.errors?.[0]?.extensions?.code).toBe(code);
      expect(callsOf(adminField)).toHaveLength(0);
    });
  });
});

describe('헤더 회원 검색 (HeaderMemberSearchQuery, 흐름문구 29-9 T15)', () => {
  it('검색어 · 5명을 searchMembers에 넘기고 받은 순서 그대로 Member로 바꾼다', async () => {
    const rows = [
      { id: '7', nickname: '김하늘', githubLogin: 'kim', profileImageUrl: 'https://x/7' },
      { id: '3', nickname: '김철수', githubLogin: 'kimcs', profileImageUrl: null },
    ];
    on('searchMembers', ok({ searchMembers: rows }));
    const r = await runBridged('HeaderMemberSearchQuery', { query: 'kim' }, AUTH);
    expect(callsOf('searchMembers')[0]!.vars).toEqual({ query: 'kim', first: 5 });
    expect(r.data).toEqual({ searchMembers: rows.map((m) => ({ __typename: 'Member', ...m })) });
  });

  it('서버 오류는 그대로 넘긴다', async () => {
    on('searchMembers', fail('INVALID_INPUT'));
    const r = await runBridged('HeaderMemberSearchQuery', { query: 'a' }, AUTH);
    expect(r.data).toBeNull();
  });
});

describe('게시판 많이 쓰인 태그 (PostTagsQuery)', () => {
  const tags = (n: number) => Array.from({ length: n }, (_, i) => ({ tag: `t${i}`, count: n - i }));

  it('지금 탭의 type을 백엔드 popularTags(type)에 넘기고 10개 · TagCount로 바꾼다', async () => {
    on('popularTags', ok({ popularTags: tags(12) }));
    const r = await runBridged('PostTagsQuery', { type: 'DEVLOG' }, AUTH);
    const call = callsOf('popularTags')[0]!;
    expect(call.vars).toEqual({ type: 'DEVLOG' });
    expect(call.query).toMatch(/popularTags\(type: \$type\)/);
    const out = (r.data as { popularTags: { __typename: string; tag: string }[] }).popularTags;
    expect(out).toHaveLength(10);
    expect(out[0]).toEqual({ __typename: 'TagCount', tag: 't0', count: 12 });
  });

  it('type이 없으면 null로 보낸다 (서버 규칙: 두 종류 전체)', async () => {
    on('popularTags', ok({ popularTags: [] }));
    await runBridged('PostTagsQuery', {}, AUTH);
    expect(callsOf('popularTags')[0]!.vars).toEqual({ type: null });
  });
});

describe('관리자 주간 판정 (AdminDashboardWeekQuery)', () => {
  const page = (items: unknown[] = []) =>
    ok({
      adminJudgments: {
        weekStart: '2026-09-21',
        weekEnd: '2026-09-27',
        executedAt: '2026-09-28T00:10:00+09:00',
        passCount: 5,
        failCount: 2,
        exemptCount: 1,
        firstWeekCount: 1,
        holdCount: 1,
        nextCursor: null,
        items,
      },
    });

  it.each([
    [{ filter: 'FAIL' }, 'FAIL_ONLY'],
    [{ filter: 'HOLD' }, 'HOLD_ONLY'],
    [{ filter: 'ALL' }, 'ALL'],
    [{}, 'ALL'],
  ])('필터 %o → %s', async (vars, backendFilter) => {
    on('adminJudgments', page());
    await runBridged('AdminDashboardWeekQuery', vars, AUTH);
    const c = callsOf('adminJudgments')[0]!;
    expect(c.query).toEqual(expect.stringContaining('adminJudgments(weekStart: $w, keyword: $k, filter: $f, after: $a)'));
    expect(c.vars).toEqual({ w: null, k: null, f: backendFilter, a: null });
  });

  it('검색어는 keyword로, 빈 검색어는 null로 보낸다', async () => {
    on('adminJudgments', page());
    await runBridged('AdminDashboardWeekQuery', { weekStart: '2026-09-21', search: '김', after: 'c9', filter: 'FAIL' }, AUTH);
    await runBridged('AdminDashboardWeekQuery', { search: '' }, AUTH);
    const [first, second] = callsOf('adminJudgments');
    expect(first!.vars).toEqual({ w: '2026-09-21', k: '김', f: 'FAIL_ONLY', a: 'c9' });
    expect(second!.vars.k).toBeNull();
  });

  it('보류 행은 hold:{memberId}:{weekStart} id를 받고, 나머지는 judgmentId 그대로', async () => {
    const row = (over: Record<string, unknown>) => ({
      judgmentId: 'j0',
      member: brief('0', '누구'),
      status: 'PASS',
      skipReason: null,
      holdReason: null,
      verifiedDays: 5,
      recordCount: 2,
      warningCount: 0,
      corrected: false,
      manualHold: false,
      ...over,
    });
    on(
      'adminJudgments',
      page([
        row({ judgmentId: 'j1', member: brief('2', '김철수'), status: 'FAIL', warningCount: 3, corrected: true }),
        row({ judgmentId: 'ignored', member: brief('7', '보류'), status: 'HOLD', holdReason: 'GRASS_FETCH_FAILED', warningCount: null }),
        row({ judgmentId: 'ignored2', member: brief('8', '불일치'), status: 'HOLD', holdReason: 'IDENTITY_MISMATCH' }),
      ]),
    );
    const r = await runBridged('AdminDashboardWeekQuery', {}, AUTH);
    const week = (r.data as { adminJudgmentWeek: Record<string, unknown> }).adminJudgmentWeek;
    expect(week.counts).toEqual({ __typename: 'JudgmentCounts', pass: 5, fail: 2, exempt: 1, firstWeek: 1, hold: 1 });
    const rows = (week.rows as { nodes: Record<string, unknown>[]; totalCount: number; pageInfo: unknown });
    expect(rows.totalCount).toBe(3);
    expect(rows.pageInfo).toEqual({ __typename: 'PageInfo', hasNextPage: false, endCursor: null });
    expect(rows.nodes[0]).toEqual({
      __typename: 'AdminJudgmentRow',
      judgment: {
        __typename: 'WeeklyJudgment',
        id: 'j1',
        weekStart: '2026-09-21',
        weekEnd: '2026-09-27',
        status: 'FAIL',
        skipReason: null,
        holdReason: null,
        verifiedDays: 5,
        recordCount: 2,
        corrected: true,
      },
      member: { __typename: 'Member', profileImageUrl: null, id: '2', nickname: '김철수', githubLogin: 'gh2' },
      activeWarningCount: 3,
      isPenaltyTarget: true,
      canRetry: false,
      canCorrect: true,
    });
    // R7 (흐름문구 20-9): 서버 warningCount null(보류가 남아 계산 전)은 0으로 바꾸지 않고, 벌칙 대상도 말하지 않는다
    expect(rows.nodes[1]).toMatchObject({
      judgment: { id: 'hold:7:2026-09-21', status: 'HOLD', holdReason: 'GRASS_FETCH_FAILED' },
      activeWarningCount: null,
      isPenaltyTarget: false,
      canRetry: true,
      canCorrect: false,
    });
    expect(rows.nodes[2]).toMatchObject({ judgment: { id: 'hold:8:2026-09-21' }, canRetry: false, canCorrect: false });
  });

  it('대시보드 요약의 보류 목록도 같은 hold id · 주 끝 날짜를 만든다', async () => {
    on(
      'adminDashboardSummary',
      ok({
        adminDashboardSummary: { judgedWeekStart: '2026-09-21', failedMembers: 3, penaltyTargets: 1, pendingExemptions: 4 },
        adminJudgmentHolds: {
          items: [
            { member: brief('7', '보류'), weekStart: '2026-09-14', reason: 'GRASS_FETCH_FAILED', retriesExhausted: false },
            { member: brief('8', '불일치'), weekStart: '2026-09-21', reason: 'IDENTITY_MISMATCH', retriesExhausted: true },
          ],
          totalCount: 2,
        },
      }),
    );
    const r = await runBridged('AdminDashboardSummaryQuery', {}, AUTH);
    expect(r.data).toMatchObject({
      adminDashboardSummary: {
        latestWeekFailCount: 3,
        latestJudgedWeekStart: '2026-09-21',
        penaltyTargetCount: 1,
        pendingExemptionRequestCount: 4,
        heldJudgmentCount: 2,
      },
      heldJudgments: [
        { judgment: { id: 'hold:7:2026-09-14', weekStart: '2026-09-14', weekEnd: '2026-09-20', status: 'HOLD', holdReason: 'GRASS_FETCH_FAILED' }, canRetry: true },
        { judgment: { id: 'hold:8:2026-09-21', weekEnd: '2026-09-27' }, canRetry: false },
      ],
    });
  });
});

describe('보류 재시도 (AdminDashboardRerunHeld)', () => {
  it('hold id를 회원 · 주로 풀어 retryJudgmentHold를 한 건씩 부르고 결과를 센다', async () => {
    on('retryJudgmentHold', (vars) => ok({ retryJudgmentHold: { status: vars.m === '7' ? 'PASS' : 'HOLD' } }));
    const r = await runBridged('AdminDashboardRerunHeld', { judgmentIds: ['hold:7:2026-09-21', 'hold:8:2026-09-14'] }, AUTH);
    const calls = callsOf('retryJudgmentHold');
    expect(calls.map((c) => c.vars)).toEqual([
      { m: '7', w: '2026-09-21' },
      { m: '8', w: '2026-09-14' },
    ]);
    expect(calls[0]!.query).toEqual(expect.stringContaining('retryJudgmentHold(memberId: $m, weekStart: $w)'));
    expect(r.data).toEqual({ rerunHeldJudgments: { __typename: 'RerunResult', processedCount: 1, stillHeldCount: 1 } });
  });

  it('R11 행: resolved가 아니라 돌려받은 status로 센다 — 그 사이 다른 관리자가 풀어 건너뛴 건(PASS · resolved false)은 처리됨', async () => {
    on('retryJudgmentHold', ok({ retryJudgmentHold: { status: 'PASS', resolved: false } }));
    const r = await runBridged('AdminDashboardRerunHeld', { judgmentIds: ['hold:7:2026-09-21'] }, AUTH);
    expect(callsOf('retryJudgmentHold')[0]!.query).toEqual(expect.stringContaining('{ status }'));
    expect(r.data).toEqual({ rerunHeldJudgments: { __typename: 'RerunResult', processedCount: 1, stillHeldCount: 0 } });
  });

  it('id 목록이 없으면 retryAllJudgmentHolds 한 번', async () => {
    on('retryAllJudgmentHolds', ok({ retryAllJudgmentHolds: { resolved: 3, stillHold: 2, failed: 0 } }));
    const r = await runBridged('AdminDashboardRerunHeld', { judgmentIds: null }, AUTH);
    expect(callsOf('retryAllJudgmentHolds')).toHaveLength(1);
    expect(callsOf('retryJudgmentHold')).toHaveLength(0);
    expect(r.data).toEqual({ rerunHeldJudgments: { __typename: 'RerunResult', processedCount: 3, stillHeldCount: 2 } });
  });

  it('R11 전체: 돌리다 오류 난 건(failed)도 보류로 남아 아직 보류인 수에 더한다', async () => {
    on('retryAllJudgmentHolds', ok({ retryAllJudgmentHolds: { attempted: 2, resolved: 0, stillHold: 1, failed: 1 } }));
    const r = await runBridged('AdminDashboardRerunHeld', { judgmentIds: null }, AUTH);
    expect(callsOf('retryAllJudgmentHolds')[0]!.query).toEqual(expect.stringContaining('resolved stillHold failed'));
    expect(r.data).toEqual({ rerunHeldJudgments: { __typename: 'RerunResult', processedCount: 0, stillHeldCount: 2 } });
  });

  it('빈 목록이면 아무것도 부르지 않고 0 · 0 (전체 재시도로 바뀌지 않는다)', async () => {
    const r = await runBridged('AdminDashboardRerunHeld', { judgmentIds: [] }, AUTH);
    expect(fake.calls).toHaveLength(0);
    expect(r.data).toEqual({ rerunHeldJudgments: { __typename: 'RerunResult', processedCount: 0, stillHeldCount: 0 } });
  });

  it('형식이 틀린 id는 서버에 보내지 않는다 — 전부 틀리면 INVALID_INPUT 오류', async () => {
    on('retryJudgmentHold', ok({ retryJudgmentHold: { status: 'PASS' } }));
    const r = await runBridged('AdminDashboardRerunHeld', { judgmentIds: ['j123', 'hold:7:2026-09-21:x'] }, AUTH);
    expect(callsOf('retryJudgmentHold')).toHaveLength(0);
    expect(r.errors?.[0]?.extensions?.code).toBe('INVALID_INPUT');
  });

  it('형식이 틀린 id가 섞여 있으면 그 건만 남은 보류로 세고 나머지는 처리한다', async () => {
    on('retryJudgmentHold', ok({ retryJudgmentHold: { status: 'PASS' } }));
    const r = await runBridged('AdminDashboardRerunHeld', { judgmentIds: ['hold:7:2026-09-21', 'j123'] }, AUTH);
    expect(callsOf('retryJudgmentHold').map((c) => c.vars)).toEqual([{ m: '7', w: '2026-09-21' }]);
    expect(r.data).toEqual({ rerunHeldJudgments: { __typename: 'RerunResult', processedCount: 1, stillHeldCount: 1 } });
  });

  it('중간에 실패해도 멈추지 않고 끝까지 돌며, 앞서 처리된 건수를 돌려준다', async () => {
    on('retryJudgmentHold', (vars) => (vars.m === '8' ? fail('INTERNAL_ERROR') : ok({ retryJudgmentHold: { status: 'PASS' } })));
    const r = await runBridged('AdminDashboardRerunHeld', { judgmentIds: ['hold:7:2026-09-21', 'hold:8:2026-09-21', 'hold:9:2026-09-21'] }, AUTH);
    expect(callsOf('retryJudgmentHold')).toHaveLength(3);
    expect(r.errors).toBeUndefined();
    expect(r.data).toEqual({ rerunHeldJudgments: { __typename: 'RerunResult', processedCount: 2, stillHeldCount: 1 } });
  });

  it('모든 건이 오류면 첫 오류를 그대로 돌려준다', async () => {
    on('retryJudgmentHold', fail('INTERNAL_ERROR'));
    const r = await runBridged('AdminDashboardRerunHeld', { judgmentIds: ['hold:7:2026-09-21', 'hold:8:2026-09-21'] }, AUTH);
    expect(callsOf('retryJudgmentHold')).toHaveLength(2);
    expect(r.data).toBeNull();
    expect(r.errors?.[0]?.extensions?.code).toBe('INTERNAL_ERROR');
  });
});

describe('판정 정정', () => {
  const impact = { onHold: false, warningCountBefore: 2, warningCountAfter: 3, entersPenalty: true, leavesPenalty: false, recordOnly: false, affectedWeeks: 2 };

  it('미리보기: judgmentId · 새 결과를 보내고 currentStatus를 basis로 돌려준다', async () => {
    on('previewJudgmentCorrection', ok({ previewJudgmentCorrection: { member: brief('2', '김철수'), currentStatus: 'PASS', impact } }));
    const r = await runBridged('AdminDashboardCorrectionPreviewQuery', { judgmentId: 'j1', newStatus: 'FAIL' }, AUTH);
    const c = callsOf('previewJudgmentCorrection')[0]!;
    expect(c.query).toEqual(expect.stringContaining('previewJudgmentCorrection(judgmentId: $j, status: $s)'));
    expect(c.vars).toEqual({ j: 'j1', s: 'FAIL' });
    expect(r.data).toEqual({
      judgmentCorrectionPreview: {
        __typename: 'RecalcPreview',
        member: { __typename: 'Member', profileImageUrl: null, id: '2', nickname: '김철수', githubLogin: 'gh2' },
        warningCountBefore: 2,
        warningCountAfter: 3,
        penaltyChange: 'ENTER',
        affectedWeekCount: 2,
        frozenByFulfillment: false,
        restoresWithoutCategory: false,
        basis: 'PASS',
      },
    });
  });

  it('미리보기: 벌칙 해제는 RELEASE, 보류 중(onHold)은 경고 수 null(0이 아님, 20-4-2), recordOnly는 frozenByFulfillment', async () => {
    on(
      'previewJudgmentCorrection',
      ok({
        previewJudgmentCorrection: {
          member: brief('2', '김철수'),
          currentStatus: 'FAIL',
          impact: { ...impact, onHold: true, warningCountBefore: null, warningCountAfter: null, entersPenalty: false, leavesPenalty: true, recordOnly: true },
        },
      }),
    );
    const r = await runBridged('AdminDashboardCorrectionPreviewQuery', { judgmentId: 'j1', newStatus: 'PASS' }, AUTH);
    expect(r.data).toMatchObject({
      judgmentCorrectionPreview: { warningCountBefore: null, warningCountAfter: null, penaltyChange: 'RELEASE', frozenByFulfillment: true, basis: 'FAIL' },
    });
  });

  it('반영: expectedBasis를 expectedStatus로 보낸다', async () => {
    on('correctJudgment', ok({ correctJudgment: { judgmentId: 'j1', member: brief('2', '김철수'), status: 'FAIL' } }));
    const r = await runBridged(
      'AdminDashboardCorrectJudgment',
      { input: { judgmentId: 'j1', newStatus: 'FAIL', reason: '기록 누락', expectedBasis: 'PASS' } },
      AUTH,
    );
    const c = callsOf('correctJudgment')[0]!;
    expect(c.query).toEqual(expect.stringContaining('correctJudgment(input: $in)'));
    expect(c.vars).toEqual({ in: { judgmentId: 'j1', status: 'FAIL', reason: '기록 누락', expectedStatus: 'PASS' } });
    expect(r.data).toEqual({
      correctJudgment: {
        __typename: 'RecalcPayload',
        member: { __typename: 'Member', profileImageUrl: null, id: '2', nickname: '김철수', githubLogin: 'gh2' },
        judgment: { __typename: 'WeeklyJudgment', id: 'j1', status: 'FAIL', skipReason: null, corrected: true },
      },
    });
  });

  it('반영: expectedBasis가 없으면 expectedStatus는 null', async () => {
    on('correctJudgment', ok({ correctJudgment: { judgmentId: 'j1', member: brief('2', '김철수'), status: 'PASS' } }));
    await runBridged('AdminDashboardCorrectJudgment', { input: { judgmentId: 'j1', newStatus: 'PASS', reason: 'r' } }, AUTH);
    expect((callsOf('correctJudgment')[0]!.vars.in as Vars).expectedStatus).toBeNull();
  });

  it('반영: 기준이 바뀌었다는 백엔드 오류(JUDGMENT_CHANGED)는 화면 계약의 PREVIEW_STALE로 바꾼다', async () => {
    on('correctJudgment', fail('JUDGMENT_CHANGED'));
    const r = await runBridged('AdminDashboardCorrectJudgment', { input: { judgmentId: 'j1', newStatus: 'PASS', reason: 'r', expectedBasis: 'FAIL' } }, AUTH);
    expect(r.errors?.[0]?.extensions?.code).toBe('PREVIEW_STALE');
  });

  it('경고 복구: 이미 처리됨(ALREADY_HANDLED)은 NOT_FOUND로 바꾼다 (화면이 목록을 다시 읽고 창을 닫는다)', async () => {
    on('restoreWarning', fail('ALREADY_HANDLED'));
    const r = await runBridged('AdminWarningsRestoreWarning', { warningId: '71' }, AUTH);
    expect(r.errors?.[0]?.extensions?.code).toBe('NOT_FOUND');
  });
});

describe('세션', () => {
  it('토큰이 없으면 백엔드를 부르지 않고 me: null + 지금 시각 기준 clock', async () => {
    const r = await runBridged('SessionQuery', {}, null);
    expect(fake.calls).toHaveLength(0);
    expect(r.data).toEqual({
      clock: { __typename: 'ServerClock', now: '2026-10-01T01:00:00.000Z', currentWeekStart: '2026-09-28', currentWeekEnd: '2026-10-04' },
      me: null,
    });
  });

  it('ACTIVE면 팀 유무 · 받은 초대 수를 더 묻는다', async () => {
    onMe();
    on('myTeams', ok({ myTeams: [{ id: '3' }], receivedTeamInvitations: { items: [{ id: 'i1' }, { id: 'i2' }] } }));
    const r = await runBridged('SessionQuery', {}, AUTH);
    expect(callsOf('me')[0]!.query).toEqual(expect.stringContaining('me { id githubLogin nickname profileImageUrl status role suspendedAt suspendReason }'));
    expect((r.data as { me: unknown }).me).toEqual({
      __typename: 'Me',
      id: '1',
      status: 'ACTIVE',
      role: 'ADMIN',
      hasTeam: true,
      pendingInvitationCount: 2,
      suspendedAt: null,
      suspendReason: null,
      member: { __typename: 'Member', id: '1', nickname: '한동관', githubLogin: 'hdg', profileImageUrl: null },
    });
  });

  it('ACTIVE인데 팀이 없으면 hasTeam false', async () => {
    onMe();
    on('myTeams', ok({ myTeams: [], receivedTeamInvitations: { items: [] } }));
    const r = await runBridged('SessionQuery', {}, AUTH);
    expect((r.data as { me: Record<string, unknown> }).me).toMatchObject({ hasTeam: false, pendingInvitationCount: 0 });
  });

  it('SUSPENDED면 팀 · 초대를 묻지 않고 false · 0', async () => {
    onMe({ ...ME, id: '11', status: 'SUSPENDED', role: 'MEMBER', suspendedAt: '2026-12-22T18:49:00', suspendReason: '사유' });
    const r = await runBridged('SessionQuery', {}, AUTH);
    expect(callsOf('myTeams')).toHaveLength(0);
    expect((r.data as { me: Record<string, unknown> }).me).toMatchObject({ id: '11', status: 'SUSPENDED', role: 'MEMBER', hasTeam: false, pendingInvitationCount: 0, suspendedAt: '2026-12-22T18:49:00', suspendReason: '사유' });
  });
});

describe('저절로 하는 가벼운 조회 (SessionPingQuery)', () => {
  const CLOCK = { __typename: 'ServerClock', now: '2026-10-01T01:00:00.000Z', currentWeekStart: '2026-09-28', currentWeekEnd: '2026-10-04' };

  it('me { id status }만 묻고, 팀 · 초대는 묻지 않는다', async () => {
    on('me', ok({ me: { id: '1', status: 'ACTIVE' } }));
    const r = await runBridged('SessionPingQuery', {}, AUTH);
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]).toMatchObject({ query: '{ me { id status } }', auth: AUTH });
    expect(r.data).toEqual({ clock: CLOCK, me: { __typename: 'Me', id: '1', status: 'ACTIVE' } });
  });

  it('이용 정지: 오류가 아니라 status SUSPENDED', async () => {
    on('me', ok({ me: { id: '11', status: 'SUSPENDED' } }));
    const r = await runBridged('SessionPingQuery', {}, AUTH);
    expect(r).toEqual({ data: { clock: CLOCK, me: { __typename: 'Me', id: '11', status: 'SUSPENDED' } } });
  });

  it('토큰 만료: UNAUTHENTICATED 오류를 그대로', async () => {
    on('me', { data: null, errors: [{ message: '로그인 필요', extensions: { code: 'UNAUTHENTICATED', classification: 'UNAUTHORIZED' } }] });
    const r = await runBridged('SessionPingQuery', {}, AUTH);
    expect(r).toEqual({ data: null, errors: [{ message: '로그인 필요', extensions: { code: 'UNAUTHENTICATED', classification: 'UNAUTHORIZED' } }] });
  });

  it('토큰 없음: SessionQuery처럼 백엔드를 부르지 않고 me: null', async () => {
    const r = await runBridged('SessionPingQuery', {}, null);
    expect(fake.calls).toHaveLength(0);
    expect(r.data).toEqual({ clock: CLOCK, me: null });
  });
});

describe('로그인 코드 교환 (SessionExchangeLoginCode)', () => {
  it('계정 상태 오류는 데이터로 바꾸지 않고 서버 오류 그대로 넘긴다', async () => {
    on('exchangeAuthCode', fail('ACCOUNT_SUSPENDED'));
    const r = await runBridged('SessionExchangeLoginCode', { code: 'c0de', codeVerifier: 'v3rifier' }, null);
    expect(callsOf('exchangeAuthCode')[0]!.vars).toEqual({ code: 'c0de', codeVerifier: 'v3rifier' });
    expect(r).toEqual({ data: null, errors: [{ message: 'ACCOUNT_SUSPENDED', extensions: { code: 'ACCOUNT_SUSPENDED', classification: 'BAD_REQUEST' } }] });
  });

  it('성공하면 expiresIn(초)을 지금 기준 expiresAt으로 바꾼다', async () => {
    on('exchangeAuthCode', ok({ exchangeAuthCode: { accessToken: 'tok', expiresIn: 3600, me: ME } }));
    const r = await runBridged('SessionExchangeLoginCode', { code: 'c0de' }, null);
    expect(r.data).toEqual({
      exchangeLoginCode: {
        __typename: 'AuthPayload',
        status: 'ACTIVE',
        accessToken: 'tok',
        expiresAt: '2026-10-01T02:00:00.000Z',
        me: {
          __typename: 'Me',
          id: '1',
          status: 'ACTIVE',
          role: 'ADMIN',
          hasTeam: false,
          pendingInvitationCount: 0,
          suspendedAt: null,
          suspendReason: null,
          member: { __typename: 'Member', id: '1', nickname: '한동관', githubLogin: 'hdg', profileImageUrl: null },
        },
      },
    });
  });

  it('만료 · 재사용 코드: 서버 AUTH_CODE_INVALID → 화면 계약 LOGIN_CODE_INVALID (E-05 · E-06)', async () => {
    on('exchangeAuthCode', fail('AUTH_CODE_INVALID'));
    const r = await runBridged('SessionExchangeLoginCode', { code: 'x' }, null);
    expect(r.errors?.[0]?.extensions?.code).toBe('LOGIN_CODE_INVALID');
  });

  it('다른 오류는 그대로', async () => {
    on('exchangeAuthCode', fail('INVALID_AUTH_CODE'));
    const r = await runBridged('SessionExchangeLoginCode', { code: 'x' }, null);
    expect(r.errors?.[0]?.extensions?.code).toBe('INVALID_AUTH_CODE');
  });
});

describe('팀 목록 (TeamListQuery)', () => {
  it('isLeader → viewerRole, weekSummary → currentWeekSummary, 초대 수', async () => {
    onMe(
      { id: '1' },
      [
        { id: '3', name: '알고리즘', imageUrl: 'https://img/3', isPublic: true, isLeader: true, memberCount: 5, weekSummary: { passCount: 2, notYetCount: 3 } },
        { id: '4', name: '비밀', imageUrl: null, isPublic: false, isLeader: false, memberCount: 2, weekSummary: { passCount: 0, notYetCount: 2 } },
      ],
      [{ id: 'i1' }],
    );
    const r = await runBridged('TeamListQuery', {}, AUTH);
    expect(callsOf('me')[0]!.query).toEqual(expect.stringContaining('myTeams { id name imageUrl isPublic isLeader memberCount weekSummary { passCount notYetCount } }'));
    expect(r.data).toEqual({
      me: { __typename: 'Me', id: '1', pendingInvitationCount: 1 },
      myTeams: [
        { __typename: 'Team', id: '3', name: '알고리즘', imageUrl: 'https://img/3', isPublic: true, viewerRole: 'LEADER', memberCount: 5, currentWeekSummary: { __typename: 'TeamWeekSummary', passCount: 2, notYetCount: 3 } },
        { __typename: 'Team', id: '4', name: '비밀', imageUrl: null, isPublic: false, viewerRole: 'MEMBER', memberCount: 2, currentWeekSummary: { __typename: 'TeamWeekSummary', passCount: 0, notYetCount: 2 } },
      ],
    });
  });
});

describe('팀 이미지 (흐름문구 47-1)', () => {
  it('TeamCreateImageUpload: 형식 · 크기를 보내고 주소와 헤더를 그대로 돌려준다', async () => {
    const headers = [{ name: 'content-type', value: 'image/png' }, { name: 'if-none-match', value: '*' }];
    on('createTeamImageUpload', ok({ createTeamImageUpload: { uploadId: 'u1', uploadUrl: 'https://s3/a?X=1', requiredHeaders: headers } }));
    const r = await runBridged('TeamCreateImageUpload', { teamId: '3', contentType: 'image/png', size: 700 }, AUTH);
    expect(callsOf('createTeamImageUpload')[0]!.vars).toEqual({ t: '3', c: 'image/png', s: 700 });
    expect(r.data).toEqual({
      createTeamImageUpload: {
        __typename: 'TeamImageUpload',
        uploadId: 'u1',
        uploadUrl: 'https://s3/a?X=1',
        requiredHeaders: headers.map((h) => ({ __typename: 'TeamImageUploadHeader', ...h })),
      },
    });
  });

  it('TeamSetImage · TeamRemoveImage는 바뀐 주소만 돌려준다', async () => {
    on('setTeamImage', ok({ setTeamImage: { id: '3', imageUrl: 'https://img/new' } }));
    on('removeTeamImage', ok({ removeTeamImage: { id: '3', imageUrl: null } }));
    expect((await runBridged('TeamSetImage', { teamId: '3', uploadId: 'u1' }, AUTH)).data).toEqual({ setTeamImage: { __typename: 'Team', id: '3', imageUrl: 'https://img/new' } });
    expect(callsOf('setTeamImage')[0]!.vars).toEqual({ t: '3', u: 'u1' });
    expect((await runBridged('TeamRemoveImage', { teamId: '3' }, AUTH)).data).toEqual({ removeTeamImage: { __typename: 'Team', id: '3', imageUrl: null } });
  });

  it.each(['TEAM_IMAGE_INVALID', 'TEAM_IMAGE_UPLOAD_EXPIRED', 'TEAM_IMAGE_UNAVAILABLE'])('%s는 코드 그대로 지나간다', async (code) => {
    on('setTeamImage', fail(code));
    const r = await runBridged('TeamSetImage', { teamId: '3', uploadId: 'u1' }, AUTH);
    expect(r.data).toBeNull();
    expect(r.errors?.[0]?.extensions?.code).toBe(code);
  });
});

describe('게시판 목록 (PostListQuery)', () => {
  const post = (over: Record<string, unknown> = {}) => ({
    id: 'p1',
    authorId: '2',
    author: { id: '2', nickname: '김철수', profileImageUrl: null },
    teamId: '3',
    teamName: '알고리즘',
    type: 'TROUBLESHOOTING',
    title: '빌드 실패',
    sections: { problem: '문제', cause: null, solution: '해결', did: null, learned: null },
    tags: ['vite'],
    isRecord: true,
    createdAt: '2026-09-30T10:00:00+09:00',
    updatedAt: '2026-09-30T10:00:00+09:00',
    commentCount: 2,
    ...over,
  });

  it('필터 · 커서를 posts 인자로 보내고 nextCursor를 pageInfo로', async () => {
    on('posts', ok({ posts: { items: [], nextCursor: 'n2', totalCount: 21 } }));
    onMe({ id: '1', role: 'MEMBER' });
    const r = await runBridged('PostListQuery', { filter: { type: 'DEVLOG', tag: 'react', query: '훅' }, after: 'n1' }, AUTH);
    const c = callsOf('posts')[0]!;
    expect(c.query).toEqual(expect.stringContaining('posts(type: $type, tag: $tag, q: $q, after: $after)'));
    expect(c.vars).toEqual({ type: 'DEVLOG', tag: 'react', q: '훅', after: 'n1' });
    expect(r.data).toEqual({
      posts: { __typename: 'PostConnection', nodes: [], pageInfo: { __typename: 'PageInfo', hasNextPage: true, endCursor: 'n2' }, totalCount: 21 },
    });
  });

  it('필터가 비면 TROUBLESHOOTING · null, 마지막 쪽은 hasNextPage false', async () => {
    on('posts', ok({ posts: { items: [], nextCursor: null, totalCount: 0 } }));
    onMe({ id: '1', role: 'MEMBER' });
    const r = await runBridged('PostListQuery', { filter: {} }, AUTH);
    expect(callsOf('posts')[0]!.vars).toEqual({ type: 'TROUBLESHOOTING', tag: null, q: null, after: null });
    expect((r.data as { posts: { pageInfo: unknown } }).posts.pageInfo).toEqual({ __typename: 'PageInfo', hasNextPage: false, endCursor: null });
  });

  it('건수는 검색어가 있을 때만 묻는다 — 서버가 글을 모두 읽어 센다 (부하 측정 2026-12-26)', async () => {
    on('posts', ok({ posts: { items: [], nextCursor: null } }));
    onMe({ id: '1', role: 'MEMBER' });
    const plain = await runBridged('PostListQuery', { filter: { type: 'DEVLOG', tag: 'react' } }, AUTH);
    expect((plain.data as { posts: { totalCount: unknown } }).posts.totalCount).toBeNull();
    await runBridged('PostListQuery', { filter: { type: 'DEVLOG', query: '훅' } }, AUTH);
    const [first, second] = callsOf('posts');
    expect(first!.query).not.toContain('totalCount');
    expect(second!.query).toContain('totalCount');
  });

  it('글 노드: 섹션 배열 · 권한 · 수정 안 한 글의 updatedAt null', async () => {
    on('posts', ok({ posts: { items: [post(), post({ id: 'p2', authorId: '5', author: { id: '5', nickname: '서연', profileImageUrl: null }, teamId: null, teamName: null, updatedAt: '2026-09-30T11:00:00+09:00' })], nextCursor: null, totalCount: 2 } }));
    // 보는 사람: 일반 회원 1, 팀 3의 팀장
    onMe({ id: '1', role: 'MEMBER' }, [{ id: '3', isLeader: true }]);
    const r = await runBridged('PostListQuery', { filter: {} }, AUTH);
    const [a, b] = (r.data as { posts: { nodes: Record<string, unknown>[] } }).posts.nodes;
    expect(a).toEqual({
      __typename: 'Post',
      id: 'p1',
      type: 'TROUBLESHOOTING',
      title: '빌드 실패',
      sections: [
        { __typename: 'PostSection', key: 'PROBLEM', body: '문제' },
        { __typename: 'PostSection', key: 'CAUSE', body: null },
        { __typename: 'PostSection', key: 'SOLUTION', body: '해결' },
      ],
      tags: ['vite'],
      author: { __typename: 'Member', id: '2', nickname: '김철수', profileImageUrl: null },
      publicTeam: { __typename: 'Team', id: '3', name: '알고리즘' },
      isRecord: true,
      inFinalizedWeek: false,
      createdAt: '2026-09-30T10:00:00+09:00',
      updatedAt: null,
      commentCount: 2,
      viewerCanEdit: true,
      viewerCanDelete: false,
      viewerIsAuthor: false,
      editTeamId: '3',
    });
    expect(b).toMatchObject({ publicTeam: null, updatedAt: '2026-09-30T11:00:00+09:00', viewerCanEdit: false, viewerCanDelete: false, editTeamId: null });
  });

  it('관리자는 남의 글도 viewerCanDelete', async () => {
    on('posts', ok({ posts: { items: [post({ teamId: null, teamName: null })], nextCursor: null, totalCount: 1 } }));
    onMe({ id: '1', role: 'ADMIN' });
    const r = await runBridged('PostListQuery', { filter: {} }, AUTH);
    expect((r.data as { posts: { nodes: Record<string, unknown>[] } }).posts.nodes[0]).toMatchObject({ viewerCanEdit: false, viewerCanDelete: true });
  });
});

describe('공지 목록 (NoticeListQuery)', () => {
  it('after를 보내고 Notice · pageInfo로 바꾼다', async () => {
    const n = { id: 'n1', title: '규칙', content: '본문', isPinned: true, isSystem: true, systemKey: 'GRASS_RULES', createdAt: '2026-09-01T00:00:00+09:00', updatedAt: null };
    on('notices', ok({ notices: { items: [n], nextCursor: 'c2' } }));
    const r = await runBridged('NoticeListQuery', { after: 'c1' }, AUTH);
    const c = callsOf('notices')[0]!;
    expect(c.query).toEqual(expect.stringContaining('notices(after: $after)'));
    expect(c.query).toEqual(expect.stringContaining('isSystem systemKey'));
    expect(c.vars).toEqual({ after: 'c1' });
    expect(r.data).toEqual({
      notices: { __typename: 'NoticeConnection', nodes: [{ __typename: 'Notice', ...n }], pageInfo: { __typename: 'PageInfo', hasNextPage: true, endCursor: 'c2' } },
    });
  });

  it('AdminNoticesQuery도 같은 변환을 쓴다', () => {
    expect(BRIDGED.AdminNoticesQuery).toBe(BRIDGED.NoticeListQuery);
  });
});

describe('내 경고 (WarningsQuery)', () => {
  const hist = (weekStart: string, categories: string[] = ['알고리즘']) => ({
    weekStart,
    weekEnd: '2026-09-27',
    verifiedDays: 2,
    recordCount: 0,
    categories,
    status: 'ACTIVE',
  });

  it('보류 중(onHold: 경고 수 · 벌칙 null)이면 isOnHold로 알리고 숫자는 0 · false, 이력은 커서를 끝까지 따라간다', async () => {
    on('myWarningSummary', ok({ myWarningSummary: { onHold: true, warningCount: null, streak: null, penaltyTarget: null } }));
    on('myWarningHistory', (vars) =>
      vars.after === 'c2'
        ? ok({ myWarningHistory: { items: [hist('2026-09-07', ['비공개 팀', '삭제된 팀'])], nextCursor: null } })
        : ok({ myWarningHistory: { onHold: true, items: [hist('2026-09-21')], nextCursor: 'c2' } }),
    );
    const r = await runBridged('WarningsQuery', {}, AUTH);
    const calls = callsOf('myWarningHistory');
    expect(calls[0]!.query).toEqual(expect.stringContaining('myWarningHistory { onHold items'));
    expect(calls.map((c) => c.vars)).toEqual([{}, { after: 'c2' }]);
    const w = (r.data as { myWarnings: { state: unknown; history: unknown[] } }).myWarnings;
    expect(callsOf('myWarningSummary')[0]!.query).toEqual(expect.stringContaining('onHold'));
    expect(w.state).toEqual({ __typename: 'WarningState', isOnHold: true, activeCount: 0, isPenaltyTarget: false, consecutivePasses: 0, weeksUntilDeduction: null, byCategory: [] });
    expect(w.history).toEqual([
      {
        __typename: 'WarningRecord',
        id: '2026-09-21',
        weekStart: '2026-09-21',
        weekEnd: '2026-09-27',
        verifiedDays: 2,
        recordCount: 0,
        categories: [{ __typename: 'TeamLabel', kind: 'PUBLIC', name: '알고리즘' }],
        standing: 'ACTIVE',
      },
      expect.objectContaining({
        id: '2026-09-07',
        categories: [
          { __typename: 'TeamLabel', kind: 'PRIVATE', name: null },
          { __typename: 'TeamLabel', kind: 'DELETED', name: null },
        ],
      }),
    ]);
  });

  it('경고가 있으면 남은 차감 주 = 2 - 연속 통과, 벌칙 대상이면 null', async () => {
    on('myWarningHistory', ok({ myWarningHistory: { onHold: false, items: [], nextCursor: null } }));
    on('myWarningSummary', ok({ myWarningSummary: { warningCount: 2, streak: 1, penaltyTarget: false } }));
    const a = await runBridged('WarningsQuery', {}, AUTH);
    expect((a.data as { myWarnings: { state: unknown } }).myWarnings.state).toMatchObject({ activeCount: 2, consecutivePasses: 1, weeksUntilDeduction: 1 });
    on('myWarningSummary', ok({ myWarningSummary: { warningCount: 3, streak: 0, penaltyTarget: true } }));
    const b = await runBridged('WarningsQuery', {}, AUTH);
    expect((b.data as { myWarnings: { state: unknown } }).myWarnings.state).toMatchObject({ activeCount: 3, isPenaltyTarget: true, weeksUntilDeduction: null });
  });
});

describe('잔디 인정 규칙 공지 번호 (HomeQuery · WeeklyQuery · ProfileQuery)', () => {
  const WEEK = { weekStart: '2026-09-28', weekEnd: '2026-10-04', currentWeek: true, inTeam: true, days: [], verifiedDays: 0, recordCount: 0, requiredVerifiedDays: 3, requiredRecordCount: 1, passExpected: false, grassAvailable: true, grassFetchedAt: null, grassRefreshing: false, banner: null, judgment: null };
  const PROFILE = { id: '1', nickname: '한동관', githubLogin: 'hdg', profileImageUrl: null, postCount: 0, commentCount: 0, grass: null, grassRefreshing: false, warning: { onHold: false, warningCount: 0, penaltyTarget: false }, teams: [], teamWarnings: { onHold: false, teams: [] }, inviteOptions: null };
  const noticeError = (code: string) => ({ message: code, path: ['systemNotice'], extensions: { code, classification: 'INTERNAL_ERROR' } });
  const ruleOf = (r: { data: unknown }) => (r.data as { grassRuleNotice: unknown }).grassRuleNotice;

  describe.each([
    ['HomeQuery', {}, 'myWeeklyActivity', { myWeeklyActivity: WEEK }, 2],
    ['WeeklyQuery', { weekStart: '2026-09-28' }, 'myWeeklyActivity', { myWeeklyActivity: WEEK }, 1],
    ['ProfileQuery', { id: '1' }, 'profile', { profile: PROFILE }, 1],
  ] as const)('%s', (op, vars, field, main, requests) => {
    beforeEach(() => on('myWarningSummary', ok({ myWarningSummary: { onHold: false, warningCount: 0, streak: 0, penaltyTarget: false } })));

    it('본 조회와 한 요청에 키로 묻는다 — 공지 목록을 따로 부르지 않는다', async () => {
      on(field, ok({ ...main, systemNotice: { id: '2' } }));
      expect(ruleOf(await runBridged(op, vars, AUTH))).toEqual({ __typename: 'Notice', id: '2' });
      expect(callsOf(field)[0]!.query).toContain('systemNotice(key: GRASS_RULES) { id }');
      expect(fake.calls).toHaveLength(requests);
    });

    it('아직 없거나(null) 번호만 실패하면 번호 없이 준다. 실패를 기억하지 않아 다음에는 받는다', async () => {
      on(field, ok({ ...main, systemNotice: null }));
      expect(ruleOf(await runBridged(op, vars, AUTH))).toBeNull();
      on(field, { data: { ...main, systemNotice: null }, errors: [noticeError('INTERNAL_ERROR')] });
      const failed = await runBridged(op, vars, AUTH);
      expect(failed.errors).toBeUndefined();
      expect(ruleOf(failed)).toBeNull();
      on(field, ok({ ...main, systemNotice: { id: '2' } }));
      expect(ruleOf(await runBridged(op, vars, AUTH))).toEqual({ __typename: 'Notice', id: '2' });
    });

    it.each(['UNAUTHENTICATED', 'ACCOUNT_SUSPENDED'])('%s는 번호 자리에서 나도 전체 실패로 올린다 → 세션이 다룬다', async (code) => {
      on(field, { data: { ...main, systemNotice: null }, errors: [noticeError(code)] });
      const r = await runBridged(op, vars, AUTH);
      expect(r.data).toBeNull();
      expect(r.errors?.[0]?.extensions?.code).toBe(code);
    });

    it('본 조회의 실패 · path 없는 오류(429 등)는 전체 실패, 연결 끊김은 던진다', async () => {
      const mainError = { message: 'x', path: [field], extensions: { code: 'INTERNAL_ERROR' } };
      on(field, { data: null, errors: [noticeError('INTERNAL_ERROR'), mainError] });
      expect(await runBridged(op, vars, AUTH)).toEqual({ data: null, errors: [noticeError('INTERNAL_ERROR'), mainError] });
      on(field, fail('RATE_LIMITED'));
      expect((await runBridged(op, vars, AUTH)).errors?.[0]?.extensions?.code).toBe('RATE_LIMITED');
      const { BackendUnreachable } = await import('./backend');
      on(field, () => {
        throw new BackendUnreachable('Failed to fetch');
      });
      await expect(runBridged(op, vars, AUTH)).rejects.toBeInstanceOf(BackendUnreachable);
    });

    it('부를 때마다 그 요청의 토큰으로 새로 묻는다 — 앞 회원의 답을 쓰지 않는다', async () => {
      on(field, ok({ ...main, systemNotice: { id: '2' } }));
      await runBridged(op, vars, AUTH);
      on(field, ok({ ...main, systemNotice: { id: '9' } }));
      expect(ruleOf(await runBridged(op, vars, 'Bearer other'))).toEqual({ __typename: 'Notice', id: '9' });
      expect(callsOf(field).map((c) => c.auth)).toEqual([AUTH, 'Bearer other']);
    });
  });
});

describe('프로필 (ProfileQuery)', () => {
  it('memberId로 묻고 잔디 단계 · 팀별 경고 라벨 · 보는 사람 기준 팀 역할로 바꾼다', async () => {
    on(
      'profile',
      ok({
        profile: {
          id: '2',
          nickname: '김철수',
          githubLogin: 'kim',
          profileImageUrl: null,
          postCount: 4,
          commentCount: 7,
          grass: { from: '2026-09-29', to: '2026-10-01', joinedOn: null, fetchedAt: '2026-10-01T09:00:00+09:00', totalContributions: 13, days: [{ date: '2026-09-29', count: 0 }, { date: '2026-09-30', count: 3 }, { date: '2026-10-01', count: 10 }] },
          warning: { onHold: false, warningCount: 2, penaltyTarget: false },
          teams: [
            { id: '3', name: '알고리즘', description: '하루 한 문제', memberCount: 4, isLeader: true },
            { id: '5', name: '남의 팀', description: null, memberCount: 1, isLeader: false },
          ],
          teamWarnings: { onHold: false, teams: [{ name: '알고리즘', count: 1 }, { name: '비공개 팀', count: 1 }] },
        },
        systemNotice: { id: 'rule' },
      }),
    );
    onMe({ id: '1', role: 'MEMBER' }, [{ id: '3', isLeader: true }, { id: '4', isLeader: false }]);
    const r = await runBridged('ProfileQuery', { id: '2' }, AUTH);
    const c = callsOf('profile')[0]!;
    expect(c.query).toEqual(expect.stringContaining('profile(memberId: $id)'));
    expect(c.vars).toEqual({ id: '2' });
    const m = (r.data as { member: Record<string, unknown> }).member;
    expect(m).toMatchObject({ id: '2', nickname: '김철수', githubLogin: 'kim', postCount: 4, commentCount: 7 });
    expect(m.grassCalendar).toEqual({
      __typename: 'GrassCalendar',
      status: 'OK',
      updatedAt: '2026-10-01T09:00:00+09:00',
      from: '2026-09-29', // 받은 범위의 첫 날 — 총 기여 줄 기간에 쓴다 (1-4 짧은 범위)
      joinedOn: null, // 전체 이력 캐시가 없어 가입일을 모른다
      totalContributions: 13,
      days: [
        { __typename: 'GrassDay', date: '2026-09-29', count: 0, level: 0 },
        { __typename: 'GrassDay', date: '2026-09-30', count: 3, level: 2 },
        { __typename: 'GrassDay', date: '2026-10-01', count: 10, level: 4 },
      ],
      privateContributionSuspected: false,
    });
    expect(m.warningState).toEqual({
      __typename: 'WarningState',
      isOnHold: false,
      activeCount: 2,
      isPenaltyTarget: false,
      consecutivePasses: 0,
      weeksUntilDeduction: null,
      byCategory: [
        { __typename: 'CategoryWarningCount', label: { __typename: 'TeamLabel', kind: 'PUBLIC', name: '알고리즘' }, count: 1 },
        { __typename: 'CategoryWarningCount', label: { __typename: 'TeamLabel', kind: 'PRIVATE', name: null }, count: 1 },
      ],
    });
    expect(m.publicTeams).toEqual([
      { __typename: 'ProfileTeam', isLeader: true, team: { __typename: 'Team', id: '3', name: '알고리즘', description: '하루 한 문제', memberCount: 4 } },
      { __typename: 'ProfileTeam', isLeader: false, team: { __typename: 'Team', id: '5', name: '남의 팀', description: null, memberCount: 1 } },
    ]);
    expect((r.data as { grassRuleNotice: unknown }).grassRuleNotice).toEqual({ __typename: 'Notice', id: 'rule' });
    // 이번 주 요약은 비울 수 없는 칸이라 함께 물으면 실패가 프로필 전체로 번진다 (흐름문구 47-2)
    expect(c.query).not.toContain('weekSummary');
  });

  it('소속 팀의 이번 주 통과는 따로 묻는다 (ProfileTeamWeeksQuery)', async () => {
    on('profile', ok({ profile: { id: '2', teams: [{ id: '3', weekSummary: { passCount: 0 } }, { id: '5', weekSummary: { passCount: 2 } }] } }));
    const r = await runBridged('ProfileTeamWeeksQuery', { id: '2' }, AUTH);
    expect(callsOf('profile')[0]!.vars).toEqual({ id: '2' });
    expect(r).toEqual({
      data: {
        member: {
          __typename: 'Member',
          id: '2',
          publicTeamWeeks: [
            { __typename: 'ProfileTeamWeek', teamId: '3', passCount: 0 },
            { __typename: 'ProfileTeamWeek', teamId: '5', passCount: 2 },
          ],
        },
      },
    });
  });

  it('잔디를 못 받았으면(grass null) FAILED · 빈 달력, 보류 중 경고 수는 0', async () => {
    on(
      'profile',
      ok({
        profile: {
          id: '6',
          nickname: '박지훈',
          githubLogin: 'park',
          profileImageUrl: null,
          postCount: 0,
          commentCount: 0,
          grass: null,
          warning: { onHold: true, warningCount: null, penaltyTarget: null },
          teams: [],
          teamWarnings: { onHold: true, teams: [] },
        },
      }),
    );
    onMe({ id: '1', role: 'MEMBER' });
    const r = await runBridged('ProfileQuery', { id: '6' }, AUTH);
    const m = (r.data as { member: Record<string, unknown> }).member;
    expect(m.grassCalendar).toMatchObject({ status: 'FAILED', updatedAt: null, totalContributions: 0, days: [] });
    expect(m.warningState).toMatchObject({ activeCount: 0, isPenaltyTarget: false, byCategory: [] });
    expect((r.data as { grassRuleNotice: unknown }).grassRuleNotice).toBeNull();
  });

  it('D2: 전체 이력 캐시(가입일부터 여러 해)는 최근 365일로 자른다 — 달력 칸 · 총 기여 · from이 같은 구간', async () => {
    // 2024-10-02 ~ 2026-10-01 (730일), 날마다 1회
    const days = Array.from({ length: 730 }, (_, i) => ({ date: addDays('2024-10-02', i), count: 1 }));
    on(
      'profile',
      ok({
        profile: {
          id: '2', nickname: '김철수', githubLogin: 'kim', profileImageUrl: null, postCount: 0, commentCount: 0,
          grass: { from: '2024-10-02', to: '2026-10-01', joinedOn: '2024-10-02', fetchedAt: '2026-10-01T06:00:00+09:00', days },
          warning: { onHold: false, warningCount: 0, penaltyTarget: false },
          teams: [],
          teamWarnings: { onHold: false, teams: [] },
        },
      }),
    );
    onMe({ id: '1', role: 'MEMBER' });
    const r = await runBridged('ProfileQuery', { id: '2' }, AUTH);
    const g = (r.data as { member: { grassCalendar: { from: string; joinedOn: string | null; totalContributions: number; days: { date: string }[] } } }).member.grassCalendar;
    // 가입일은 자르지 않고 서버 값 그대로
    expect(g.joinedOn).toBe('2024-10-02');
    expect(g.days).toHaveLength(365);
    expect(g.days[0]!.date).toBe('2025-10-02');
    expect(g.from).toBe('2025-10-02');
    expect(g.totalContributions).toBe(365);
  });
});

describe('잔디 [새로고침] (GrassRefresh · 흐름문구 27절 · 백엔드 #115 · #117)', () => {
  it('refreshMyGrass를 부르고 두 시각을 받은 그대로 넘긴다', async () => {
    on('refreshMyGrass', ok({ refreshMyGrass: { fetchedAt: '2026-10-01T09:59:00', nextAvailableAt: '2026-10-01T10:09:00' } }));
    const r = await runBridged('GrassRefresh', {}, AUTH);
    expect(callsOf('refreshMyGrass')[0]!.query).toEqual(expect.stringContaining('mutation { refreshMyGrass { fetchedAt nextAvailableAt } }'));
    expect(callsOf('refreshMyGrass')[0]!.auth).toBe(AUTH);
    expect(r).toEqual({
      data: { refreshMyGrass: { __typename: 'GrassRefreshResult', fetchedAt: '2026-10-01T09:59:00', nextAvailableAt: '2026-10-01T10:09:00' } },
    });
  });

  it('TOO_SOON의 extensions(retryAfterSeconds · reason)는 그대로 화면에 넘긴다', async () => {
    const extensions = { code: 'GRASS_REFRESH_TOO_SOON', classification: 'BAD_REQUEST', retryAfterSeconds: 24000, reason: 'JUDGMENT_PROTECTION' };
    on('refreshMyGrass', { data: null, errors: [{ message: 'too soon', extensions }] });
    const r = await runBridged('GrassRefresh', {}, AUTH);
    expect(r).toEqual({ data: null, errors: [{ message: 'too soon', extensions }] });
  });

  it('프로필 grassStatus IDENTITY_MISMATCH는 잔디가 있어도 E-08 상태로, 그 밖은 grass 유무로 OK · FAILED', async () => {
    const profile = (grassStatus: string, grass: unknown) => ({
      profile: {
        id: '1', nickname: '한동관', githubLogin: 'hdg', profileImageUrl: null, postCount: 0, commentCount: 0,
        grass, grassStatus,
        warning: { onHold: false, warningCount: 0, penaltyTarget: false },
        teams: [],
        teamWarnings: { onHold: false, teams: [] },
      },
    });
    const grass = { from: '2026-09-29', to: '2026-10-01', fetchedAt: '2026-10-01T06:00:00', days: [{ date: '2026-09-29', count: 1 }] };
    onMe({ id: '1', role: 'MEMBER' });
    const statusOf = async (grassStatus: string, g: unknown) => {
      on('profile', ok(profile(grassStatus, g)));
      const r = await runBridged('ProfileQuery', { id: '1' }, AUTH);
      return (r.data as { member: { grassCalendar: { status: string; updatedAt: string | null } } }).member.grassCalendar;
    };
    expect(await statusOf('IDENTITY_MISMATCH', grass)).toMatchObject({ status: 'IDENTITY_MISMATCH', updatedAt: '2026-10-01T06:00:00' });
    expect(await statusOf('IDENTITY_MISMATCH', null)).toMatchObject({ status: 'IDENTITY_MISMATCH', updatedAt: null });
    expect(await statusOf('NOT_LOADED', null)).toMatchObject({ status: 'FAILED' });
    expect(await statusOf('OK', grass)).toMatchObject({ status: 'OK' });
    expect(await statusOf('CONTRIBUTIONS_HIDDEN', grass)).toMatchObject({ status: 'OK' });
    expect(callsOf('profile')[0]!.query).toEqual(expect.stringContaining('grassStatus'));
  });
});

describe('관리자 건수 (QA 2026-12-05 1-8)', () => {
  const summary = { judgedWeekStart: '2026-09-21', failedMembers: 2, penaltyTargets: 3, pendingExemptions: 25 };

  it('레이아웃 배지 · 면제 탭 요약 · 대시보드가 같은 서버 adminDashboardSummary에서 온다 — 목록 건수 · 고정 0을 쓰지 않는다', async () => {
    expect(BRIDGED.AdminLayoutCountsQuery).toBe(BRIDGED.AdminDashboardSummaryQuery);
    expect(BRIDGED.AdminExemptionsSummaryQuery).toBe(BRIDGED.AdminDashboardSummaryQuery);
    on('adminDashboardSummary', ok({ adminDashboardSummary: summary, adminJudgmentHolds: { items: [], totalCount: 4 } }));
    const r = await runBridged('AdminLayoutCountsQuery', {}, AUTH);
    expect((r.data as { adminDashboardSummary: unknown }).adminDashboardSummary).toEqual({
      __typename: 'AdminDashboardSummary',
      latestWeekFailCount: 2,
      latestJudgedWeekStart: '2026-09-21',
      penaltyTargetCount: 3,
      pendingExemptionRequestCount: 25,
      heldJudgmentCount: 4,
    });
    expect(callsOf('personalExemptionRequests')).toHaveLength(0);
  });

  it('총건수를 주지 않는 목록: 첫 쪽이고 다음 쪽이 없을 때만 건수, 그 밖에는 null(모름)', async () => {
    const reply = (nextCursor: string | null) => ok({ adminPosts: { items: [], nextCursor } });
    on('adminPosts', reply('c2'));
    const first = await runBridged('AdminPostsQuery', {}, AUTH);
    const total = (d: unknown) => Object.values(d as Record<string, { totalCount: unknown }>)[0]!.totalCount;
    expect(total(first.data)).toBeNull();
    on('adminPosts', reply(null));
    expect(total((await runBridged('AdminPostsQuery', {}, AUTH)).data)).toBe(0);
    expect(total((await runBridged('AdminPostsQuery', { after: 'c2' }, AUTH)).data)).toBeNull();
  });
});

// 흐름문구 20-9 R1 ~ R3: 서버 IN_PROGRESS는 이번 주(onHold false)와 저장된 보류 주(onHold true) 둘이다 — onHold로 가른다(사용자 결정 2026-12-10)
describe('프로필 판정 이력 (ProfileHistoryQuery · F-R1)', () => {
  const w = (weekStart: string, result: string, verifiedDays: number | null, recordCount: number | null, onHold = false, skipReason: string | null = null) => ({
    weekStart,
    weekEnd: addDays(weekStart, 6),
    result,
    verifiedDays,
    recordCount,
    skipReason,
    onHold,
  });
  const history = (items: unknown[], nextCursor: string | null = null) => ok({ profile: { judgmentHistory: { items, nextCursor } } });
  type Hist = { member: { currentWeek: Record<string, unknown> | null; judgmentHistory: { nodes: Record<string, unknown>[] } } };

  it('R1: 이번 주 행만 currentWeek, 지난 보류 주(11-23 꼴)는 버리지 않고 HOLD · 인증일 · 기록글 null', async () => {
    on('profile', history([w('2026-09-28', 'IN_PROGRESS', 2, 0), w('2026-09-21', 'PASS', 4, 1), w('2026-09-14', 'IN_PROGRESS', null, null, true), w('2026-09-07', 'FAIL', 1, 0)]));
    const r = await runBridged('ProfileHistoryQuery', { id: '2' }, AUTH);
    expect(callsOf('profile')[0]!.query).toEqual(expect.stringContaining('onHold'));
    const m = (r.data as Hist).member;
    expect(m.currentWeek).toEqual({ __typename: 'WeekActivity', weekStart: '2026-09-28', verifiedDays: 2, recordCount: 0 });
    expect(m.judgmentHistory.nodes.map((n) => [n.weekStart, n.status])).toEqual([
      ['2026-09-21', 'PASS'],
      ['2026-09-14', 'HOLD'],
      ['2026-09-07', 'FAIL'],
    ]);
    expect(m.judgmentHistory.nodes[1]).toMatchObject({ status: 'HOLD', skipReason: null, verifiedDays: null, recordCount: null });
  });

  it('R2: 이번 주 행 없이 지난 보류 주가 맨 위면 currentWeek null, 그 주는 HOLD(진행 중이 아님)', async () => {
    on('profile', history([w('2026-09-21', 'IN_PROGRESS', null, null, true), w('2026-09-14', 'PASS', 3, 1)]));
    const m = ((await runBridged('ProfileHistoryQuery', { id: '2' }, AUTH)).data as Hist).member;
    expect(m.currentWeek).toBeNull();
    expect(m.judgmentHistory.nodes.map((n) => n.status)).toEqual(['HOLD', 'PASS']);
  });

  it('R3: 둘째 페이지의 보류 주도 HOLD로 남고, currentWeek는 첫 페이지의 이번 주 행을 유지한다', async () => {
    on('profile', (vars) =>
      vars.after
        ? history([w('2026-05-04', 'IN_PROGRESS', null, null, true), w('2026-04-27', 'PASS', 3, 1)])
        : history([w('2026-09-28', 'IN_PROGRESS', 1, 1), w('2026-09-21', 'PASS', 3, 1)], 'c20'),
    );
    const m = ((await runBridged('ProfileHistoryQuery', { id: '2', after: 'c20' }, AUTH)).data as Hist).member;
    expect(m.currentWeek).toMatchObject({ weekStart: '2026-09-28' });
    expect(m.judgmentHistory.nodes.map((n) => [n.weekStart, n.status])).toEqual([
      ['2026-05-04', 'HOLD'],
      ['2026-04-27', 'PASS'],
    ]);
  });

  it('M14: 제외 주 사유는 서버 값 그대로 — 첫 참가만 FIRST_WEEK, 이용 정지 주는 null을 첫 참가로 채우지 않는다 (흐름문구 40-7)', async () => {
    on('profile', history([w('2026-09-21', 'EXCLUDED', null, null), w('2026-09-14', 'EXCLUDED', null, null, false, 'FIRST_WEEK'), w('2026-09-07', 'EXEMPT', null, null)]));
    const m = ((await runBridged('ProfileHistoryQuery', { id: '2' }, AUTH)).data as Hist).member;
    expect(callsOf('profile')[0]!.query).toEqual(expect.stringContaining('skipReason'));
    expect(m.judgmentHistory.nodes.map((n) => [n.status, n.skipReason])).toEqual([
      ['EXCLUDED', null],
      ['EXCLUDED', 'FIRST_WEEK'],
      ['EXEMPT', null],
    ]);
  });

  it('B-R5: 이번 주에 면제가 승인돼 EXEMPT로 오면 진행 중 줄 없이 이력 행 면제(수치 null)', async () => {
    on('profile', history([w('2026-09-28', 'EXEMPT', null, null), w('2026-09-21', 'PASS', 3, 1)]));
    const m = ((await runBridged('ProfileHistoryQuery', { id: '2' }, AUTH)).data as Hist).member;
    expect(m.currentWeek).toBeNull();
    expect(m.judgmentHistory.nodes[0]).toMatchObject({ weekStart: '2026-09-28', status: 'EXEMPT', verifiedDays: null, recordCount: null });
  });
});

// 흐름문구 20-9 R5: 팀 현황판 경고 null(보류가 남아 계산 전)을 0으로 바꾸지 않는다 (F-R2)
describe('팀 현황판 경고 (TeamBoardQuery · F-R2)', () => {
  it('R5: 서버 warningCount null → teamWarningCount null, 숫자 0은 0 그대로', async () => {
    const member = (memberId: string, warningCount: number | null) => ({
      memberId,
      nickname: `회원${memberId}`,
      isMe: false,
      verifiedDays: 3,
      recordCount: 1,
      warningCount,
      status: 'PASS',
      days: [],
    });
    on(
      'teamBoard',
      ok({
        teamBoard: { weekStart: '2026-09-28', weekEnd: '2026-10-04', grassFetchedAt: null, members: [member('2', null), member('3', 0)], recentPosts: [] },
      }),
    );
    const r = await runBridged('TeamBoardQuery', { id: '1' }, AUTH);
    const rows = (r.data as { team: { currentWeekBoard: { rows: { teamWarningCount: number | null }[] } } }).team.currentWeekBoard.rows;
    expect(rows.map((x) => x.teamWarningCount)).toEqual([null, 0]);
  });
});

// Q-04 T15: 이번 주 inTeam = "그 주에 하루라도 팀 소속"(백엔드 PM 2026-12-10). 지금 소속(myTeams)은 보지 않는다
describe('이번 주 판정 상태 (toWeek · Q-04)', () => {
  const week = (o: Record<string, unknown>) => ({
    weekStart: '2026-09-28',
    weekEnd: '2026-10-04',
    currentWeek: true,
    inTeam: true,
    days: [],
    verifiedDays: 2,
    recordCount: 1,
    requiredVerifiedDays: 3,
    requiredRecordCount: 1,
    passExpected: false,
    grassAvailable: true,
    grassFetchedAt: '2026-10-01T06:00:00+09:00',
    banner: null,
    judgment: null,
    ...o,
  });
  const liveOf = async (o: Record<string, unknown>) => {
    on('myWeeklyActivity', ok({ myWeeklyActivity: week(o) }));
    const r = await runBridged('WeeklyQuery', { weekStart: null }, AUTH);
    return (r.data as { myWeek: { live: { status: string; skipReason: string | null } } }).myWeek.live;
  };

  it('inTeam=true · banner null · passExpected false → NOT_YET (myTeams를 묻지 않는다)', async () => {
    expect(await liveOf({})).toMatchObject({ status: 'NOT_YET', skipReason: null, verifiedDaysNeeded: 1, recordsNeeded: 0 });
    expect(callsOf('myTeams')).toHaveLength(0);
    expect(fake.calls.some((c) => c.query.includes('myTeams'))).toBe(false);
  });

  it('inTeam=true · passExpected true → CONDITION_MET', async () => {
    expect(await liveOf({ passExpected: true })).toMatchObject({ status: 'CONDITION_MET', skipReason: null });
  });

  it.each([true, false, null])('M15: banner SUSPENDED_WEEK → passExpected %s여도 EXCLUDED/SUSPENDED (흐름문구 40-7)', async (passExpected) => {
    expect(await liveOf({ banner: 'SUSPENDED_WEEK', passExpected })).toMatchObject({ status: 'EXCLUDED', skipReason: 'SUSPENDED' });
  });

  it('inTeam=false → EXCLUDED/NO_TEAM (판정 대상 아님) — 이용 정지가 겹쳐도 팀 없음이 먼저(M15-4)', async () => {
    expect(await liveOf({ inTeam: false, passExpected: null })).toMatchObject({ status: 'EXCLUDED', skipReason: 'NO_TEAM' });
    expect(await liveOf({ inTeam: false, banner: 'SUSPENDED_WEEK' })).toMatchObject({ status: 'EXCLUDED', skipReason: 'NO_TEAM' });
  });
});

// 백엔드 #110 (d3fcdc1) 반영 — 흐름문구 25절
describe('백엔드 #110: 관리자 경로 · 초대한 사람 · 기한 지난 면제', () => {
  const backendTeam = (o: Record<string, unknown>) => ({
    id: '3',
    name: '웹 프로젝트 B팀',
    description: '함께 만드는 웹',
    isPublic: false,
    isLeader: false,
    memberCount: 2,
    joinedAt: null,
    ...o,
  });

  it.each([
    [{ isLeader: true, joinedAt: '2026-09-01T10:00:00+09:00' }, 'LEADER'],
    [{ isLeader: false, joinedAt: '2026-09-01T10:00:00+09:00' }, 'MEMBER'],
    [{ isLeader: false, joinedAt: null }, null],
  ])('팀 범위: %o → viewerRole %s (팀원이 아닌 관리자는 joinedAt null → 비소속)', async (o, role) => {
    on('team', ok({ team: backendTeam(o) }));
    const r = await runBridged('TeamScopeQuery', { id: '3' }, AUTH);
    expect(callsOf('team')[0]!.query).toEqual(expect.stringContaining('joinedAt'));
    expect(callsOf('team')[0]!.query).toEqual(expect.stringContaining('nextLeader { id nickname githubLogin profileImageUrl }'));
    expect(r.data).toEqual({
      team: { __typename: 'Team', id: '3', name: '웹 프로젝트 B팀', description: '함께 만드는 웹', isPublic: false, viewerRole: role, memberCount: 2, nextLeader: null },
    });
  });

  const NEXT = { id: '6', nickname: '박지훈', githubLogin: 'jihoon-park', profileImageUrl: 'https://avatars.githubusercontent.com/u/6?v=4' };

  it('흐름문구 30-11 T8 팀 범위의 nextLeader → TeamPerson(현황판의 Member와 캐시를 나눈다)', async () => {
    on('team', ok({ team: backendTeam({ isLeader: true, nextLeader: NEXT }) }));
    const r = await runBridged('TeamScopeQuery', { id: '3' }, AUTH);
    expect(r.data).toMatchObject({ team: { viewerRole: 'LEADER', nextLeader: { __typename: 'TeamPerson', ...NEXT } } });
  });

  // 흐름문구 45-1 · 백엔드 #144: 공개 팀은 team이 막혀도 teamBoard가 열린다
  const board = (o: Record<string, unknown> = {}) => ({
    teamName: '웹 프로젝트 B팀',
    teamDescription: '함께 만드는 웹',
    teamIsPublic: true,
    members: [{ memberId: '8' }, { memberId: '6' }],
    ...o,
  });

  it('팀 범위: team이 FORBIDDEN이면 teamBoard로 채운다 — 내 역할은 비소속, 사람 수는 팀원 수', async () => {
    on('team', fail('FORBIDDEN'));
    on('teamBoard', ok({ teamBoard: board() }));
    const r = await runBridged('TeamScopeQuery', { id: '3' }, AUTH);
    expect(callsOf('teamBoard').map((c) => c.vars)).toEqual([{ id: '3' }]);
    expect(r.data).toEqual({
      team: { __typename: 'Team', id: '3', name: '웹 프로젝트 B팀', description: '함께 만드는 웹', isPublic: true, viewerRole: null, memberCount: 2, nextLeader: null },
    });
  });

  it('팀 범위: 비공개 팀(teamBoard도 FORBIDDEN)은 FORBIDDEN 그대로, 그새 지워졌으면 null', async () => {
    on('team', fail('FORBIDDEN'));
    on('teamBoard', fail('FORBIDDEN'));
    expect((await runBridged('TeamScopeQuery', { id: '3' }, AUTH)).errors?.[0]?.extensions?.code).toBe('FORBIDDEN');
    on('teamBoard', fail('NOT_FOUND'));
    expect((await runBridged('TeamScopeQuery', { id: '3' }, AUTH)).data).toEqual({ team: null });
  });

  it.each(['NOT_FOUND', 'INTERNAL_ERROR', 'UNAUTHENTICATED', 'RATE_LIMITED'])('팀 범위: team이 %s이면 teamBoard를 묻지 않는다', async (code) => {
    on('team', fail(code));
    on('teamBoard', ok({ teamBoard: board() }));
    await runBridged('TeamScopeQuery', { id: '3' }, AUTH);
    expect(callsOf('teamBoard')).toHaveLength(0);
  });

  it('팀 범위: 연결이 끊겨도 teamBoard를 묻지 않는다', async () => {
    on('team', () => {
      throw new TypeError('Failed to fetch');
    });
    on('teamBoard', ok({ teamBoard: board() }));
    await runBridged('TeamScopeQuery', { id: '3' }, AUTH).catch(() => undefined);
    expect(callsOf('teamBoard')).toHaveLength(0);
  });

  it('흐름문구 30-11 T8 팀장 leaveTeam 성공 → 나간 팀 id', async () => {
    on('leaveTeam', ok({ leaveTeam: true }));
    const r = await runBridged('TeamLeave', { teamId: '3' }, AUTH);
    expect(callsOf('leaveTeam')[0]!.vars).toEqual({ t: '3' });
    expect(r.data).toEqual({ leaveTeam: '3' });
  });

  it('팀장 넘기기 응답에도 새 nextLeader를 싣는다', async () => {
    on('transferTeamLeadership', ok({ transferTeamLeadership: backendTeam({ isLeader: true, nextLeader: NEXT }) }));
    on('teamInviteCode', ok({ teamInviteCode: 'WB3N-7KQX' }));
    const r = await runBridged('TeamTransferLeadership', { teamId: '3', memberId: '1' }, AUTH);
    expect(r.data).toMatchObject({ transferLeadership: { nextLeader: { __typename: 'TeamPerson', ...NEXT } } });
  });

  it('현황판: teamName · teamDescription · teamIsPublic을 Team 머리 값으로', async () => {
    on(
      'teamBoard',
      ok({
        teamBoard: {
          teamName: '웹 프로젝트 B팀',
          teamDescription: null,
          teamIsPublic: true,
          weekStart: '2026-09-28',
          weekEnd: '2026-10-04',
          grassFetchedAt: null,
          members: [],
          recentPosts: [],
        },
      }),
    );
    const r = await runBridged('TeamBoardQuery', { id: '3' }, AUTH);
    expect(callsOf('teamBoard')[0]!.query).toEqual(expect.stringContaining('teamName teamDescription teamIsPublic'));
    expect(r.data).toMatchObject({ team: { id: '3', name: '웹 프로젝트 B팀', description: null, isPublic: true } });
  });

  it('T9 받은 초대: invitedBy(실제로 보낸 사람)를 읽고 inviter(지금 팀장)는 묻지 않는다', async () => {
    on(
      'me',
      ok({
        me: { id: '2' },
        receivedTeamInvitations: { items: [{ id: '41', teamId: '6', teamName: '클라우드', invitedBy: { id: '1', nickname: '한동관' }, createdAt: '2026-09-30T18:00:00+09:00' }] },
      }),
    );
    const r = await runBridged('TeamInvitationsQuery', {}, AUTH);
    expect(callsOf('me')[0]!.query).not.toEqual(expect.stringContaining('inviter'));
    expect(r.data).toMatchObject({ myInvitations: [{ id: '41', invitedBy: { __typename: 'Member', id: '1', nickname: '한동관' } }] });
  });

  it('29-9 T15 프로필: inviteOptions를 그대로 넘기고, 내 프로필의 null은 null', async () => {
    const base = {
      id: '2', nickname: '김철수', githubLogin: 'kim', profileImageUrl: null, postCount: 0, commentCount: 0, grass: null,
      warning: { onHold: false, warningCount: 0, penaltyTarget: false }, teams: [], teamWarnings: { onHold: false, teams: [] },
    };
    onMe();
    const options = [{ teamId: '3', teamName: '알고리즘', invited: true, myInvitationId: '41' }, { teamId: '4', teamName: '웹', invited: false, myInvitationId: null }];
    on('profile', ok({ profile: { ...base, inviteOptions: options } }));
    const other = await runBridged('ProfileQuery', { id: '2' }, AUTH);
    expect(callsOf('profile')[0]!.query).toEqual(expect.stringContaining('inviteOptions { teamId teamName invited myInvitationId }'));
    expect(other.data).toMatchObject({ member: { inviteOptions: options.map((o) => ({ __typename: 'ProfileInviteOption', ...o })) } });
    on('profile', ok({ profile: { ...base, inviteOptions: null } }));
    expect((await runBridged('ProfileQuery', { id: '1' }, AUTH)).data).toMatchObject({ member: { inviteOptions: null } });
  });

  it('29-9 T15 프로필 초대: 아이디가 아니라 memberId로 보내고, INVITEE_ALREADY_MEMBER는 ALREADY_TEAM_MEMBER', async () => {
    const sent = { id: '21', createdAt: '2026-09-30T12:00:00+09:00', invitee: brief('5', '서연'), invitedBy: { id: '2', nickname: '김철수' } };
    on('inviteToTeam', ok({ inviteToTeam: sent }));
    const r = await runBridged('ProfileInviteToTeam', { teamId: '1', memberId: '5' }, AUTH);
    const call = callsOf('inviteToTeam')[0]!;
    expect(call.query).toEqual(expect.stringContaining('inviteToTeam(teamId: $teamId, memberId: $memberId)'));
    expect(call.vars).toEqual({ teamId: '1', memberId: '5' });
    expect(r.data).toMatchObject({ inviteMember: { __typename: 'SentInvitation', id: '21', invitedBy: { id: '2', nickname: '김철수' } } });
    on('inviteToTeam', fail('INVITEE_ALREADY_MEMBER'));
    const refused = await runBridged('ProfileInviteToTeam', { teamId: '1', memberId: '5' }, AUTH);
    expect((refused as { errors: { extensions: { code: string } }[] }).errors[0]!.extensions.code).toBe('ALREADY_TEAM_MEMBER');
  });

  it('T10 보낸 초대 · 초대하기: invitedBy를 SentInvitation으로 넘긴다', async () => {
    const sent = { id: '21', createdAt: '2026-09-30T12:00:00+09:00', invitee: brief('5', '서연'), invitedBy: { id: '1', nickname: '한동관' } };
    on('inviteToTeam', ok({ inviteToTeam: sent }));
    const r = await runBridged('TeamInviteMember', { teamId: '1', githubLogin: 'gh5' }, AUTH);
    expect(callsOf('inviteToTeam')[0]!.query).toEqual(expect.stringContaining('invitedBy { id nickname }'));
    expect(r.data).toEqual({
      inviteMember: {
        __typename: 'SentInvitation',
        id: '21',
        createdAt: '2026-09-30T12:00:00+09:00',
        invitee: { __typename: 'Member', ...brief('5', '서연') },
        invitedBy: { __typename: 'Member', id: '1', nickname: '한동관' },
      },
    });
  });

  it.each([
    [ok({ teamInviteCode: 'WB3N-7KQX' }), 'WB3N-7KQX'],
    [fail('FORBIDDEN'), null],
  ])('T6 팀장 넘기기 뒤 초대코드는 서버 권한대로 (관리자는 계속 보고 넘긴 팀장은 못 본다)', async (codeReply, code) => {
    on('transferTeamLeadership', ok({ transferTeamLeadership: backendTeam({}) }));
    on('teamInviteCode', codeReply);
    const r = await runBridged('TeamTransferLeadership', { teamId: '3', memberId: '6' }, AUTH);
    expect(r.data).toMatchObject({ transferLeadership: { id: '3', viewerRole: null, inviteCode: code } });
  });

  it('T1 · T2 전체 팀: adminTeams → AdminTeamConnection (다음 쪽이 있으면 총건수 모름)', async () => {
    const row = { id: '6', name: '클라우드 인프라 스터디', isPublic: false, memberCount: 1, createdAt: '2026-09-01T10:00:00+09:00', leader: { id: '7', nickname: '문지아' } };
    on('adminTeams', (vars) => ok({ adminTeams: { items: [row], nextCursor: vars.a ? null : 'c1' } }));
    const first = await runBridged('AdminTeamsQuery', { first: 20 }, AUTH);
    expect(callsOf('adminTeams')[0]!.vars).toEqual({ a: null });
    expect(first.data).toEqual({
      adminTeams: {
        __typename: 'AdminTeamConnection',
        nodes: [{ __typename: 'AdminTeamRow', ...row, leader: { __typename: 'Member', id: '7', nickname: '문지아' } }],
        pageInfo: { __typename: 'PageInfo', hasNextPage: true, endCursor: 'c1' },
        totalCount: null,
      },
    });
    const next = await runBridged('AdminTeamsQuery', { first: 20, after: 'c1' }, AUTH);
    expect(callsOf('adminTeams')[1]!.vars).toEqual({ a: 'c1' });
    expect(next.data).toMatchObject({ adminTeams: { pageInfo: { hasNextPage: false, endCursor: null } } });
  });

  it('GitHub 호출 기록: adminGitHubUsage를 서버 값 그대로 넘긴다', async () => {
    const usage = { hourlyBudget: 3000, hours: [{ hour: '2027-01-02T15:00:00', budgetCalls: 476, graphqlCalls: 430, restCalls: 96 }] };
    on('adminGitHubUsage', () => ok({ adminGitHubUsage: usage }));
    const r = await runBridged('AdminGitHubUsageQuery', {}, AUTH);
    expect(r.data).toEqual({
      adminGitHubUsage: { __typename: 'AdminGitHubUsage', hourlyBudget: 3000, hours: [{ __typename: 'AdminGitHubUsageHour', ...usage.hours[0] }] },
    });
  });

  it('T11 LOOKUP_EXPIRED 면제는 지난 판정 · 관리자 표에 그대로 넘어간다', async () => {
    on(
      'myJudgmentHistory',
      ok({
        myJudgmentHistory: {
          items: [{ weekStart: '2026-07-06', weekEnd: '2026-07-12', status: 'EXEMPT', skipReason: 'LOOKUP_EXPIRED', holdReason: null, verifiedDays: null, recordCount: null, corrected: false }],
          nextCursor: null,
        },
      }),
    );
    const r = await runBridged('WeeklyHistoryQuery', { memberId: '1' }, AUTH);
    expect(r.data).toMatchObject({ member: { judgmentHistory: { nodes: [{ status: 'EXEMPT', skipReason: 'LOOKUP_EXPIRED' }] } } });
  });
});
