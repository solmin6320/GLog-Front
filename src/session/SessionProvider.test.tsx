import type { ApolloClient } from '@apollo/client';
import { ApolloProvider } from '@apollo/client/react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { parse } from 'graphql';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApolloClient } from '@/shared/api/client';
import { fakeFetch, gqlErrorResponse, jsonResponse, networkFailure } from '@/shared/api/fakeFetch.testutil';
import { tokenStore } from '@/shared/api/tokenStore';
import { useClock, useIsAdmin, useSession } from './hooks';
import { SessionProvider } from './SessionProvider';
import type { Session, SessionStatus } from './types';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock('@/shared/ui', () => ({ useToast: () => toast }));

/** 이 탭에서 로그인을 시작해 둔 상태 — 교환마다 하나씩 쓴다 */
const startedLogin = () => sessionStorage.setItem('glog.login.verifier', 'v'.repeat(43));

const CLOCK = { __typename: 'ServerClock', now: '2026-10-01T10:00:00+09:00', currentWeekStart: '2026-09-28', currentWeekEnd: '2026-10-04' };
const me = (status: string, hasTeam = true) => ({
  __typename: 'Me',
  id: '1',
  status,
  role: 'ADMIN',
  hasTeam,
  pendingInvitationCount: 2,
  suspendedAt: status === 'SUSPENDED' ? '2026-12-22T18:49:00' : null,
  suspendReason: status === 'SUSPENDED' ? '광고 글을 되풀이해서 올렸어요.' : null,
  member: { __typename: 'Member', id: '1', nickname: '한동관', githubLogin: 'handong-gwan', profileImageUrl: null },
});

type Srv = {
  /** 'UNKNOWN_STATUS' = 회원 상태가 아닌 값 (모르는 값 방어 확인용) */
  meStatus: 'ACTIVE' | 'SUSPENDED' | 'UNKNOWN_STATUS';
  sessionError: string | null;
  sessionNetworkFail: boolean;
  /** SessionQuery를 HTTP 500으로 */
  session500: boolean;
  exchange: (code: string) => Response;
  other: () => Response;
  calls: string[];
};

function setup(opts: { token?: string; configure?: (srv: Srv) => void } = {}) {
  if (opts.token) tokenStore.set(opts.token);
  const srv: Srv = {
    meStatus: 'ACTIVE',
    sessionError: null,
    sessionNetworkFail: false,
    session500: false,
    exchange: () => jsonResponse({ data: { exchangeLoginCode: { __typename: 'AuthPayload', status: 'ACTIVE', accessToken: 'tok', expiresAt: null } } }),
    other: () => jsonResponse({ data: { clock: CLOCK } }),
    calls: [],
  };
  opts.configure?.(srv);
  const fetch = fakeFetch(({ operationName, variables, headers }) => {
    srv.calls.push(operationName);
    switch (operationName) {
      case 'SessionQuery':
        if (srv.sessionNetworkFail) return networkFailure();
        if (srv.session500) return new Response('Internal Server Error', { status: 500 });
        if (srv.sessionError) return gqlErrorResponse(srv.sessionError, {}, { clock: CLOCK, me: null });
        return jsonResponse({ data: { clock: CLOCK, me: headers.get('authorization') ? me(srv.meStatus) : null } });
      case 'SessionExchangeLoginCode':
        return srv.exchange(String(variables.code));
      case 'SessionLogout':
        return jsonResponse({ data: { logout: true } });
      default:
        return srv.other();
    }
  });
  const client = createApolloClient({ uri: 'http://test/graphql', fetch });
  const history: [SessionStatus, string | null][] = [];
  const ref: { current: Session | null; isAdmin: boolean } = { current: null, isAdmin: false };

  function Probe() {
    const s = useSession();
    ref.current = s;
    ref.isAdmin = useIsAdmin();
    history.push([s.status, s.viewer?.nickname ?? null]);
    return (
      <div>
        <span data-testid="status">{s.status}</span>
        <span data-testid="hasTeam">{String(s.viewer?.hasTeam ?? '-')}</span>
        {s.clock && <ClockProbe />}
      </div>
    );
  }
  function ClockProbe() {
    return <span data-testid="today">{useClock().today}</span>;
  }

  render(
    <ApolloProvider client={client}>
      <SessionProvider>
        <Probe />
      </SessionProvider>
    </ApolloProvider>,
  );
  const session = () => {
    if (!ref.current) throw new Error('not rendered');
    return ref.current;
  };
  const count = (op: string) => srv.calls.filter((c) => c === op).length;
  return { srv, client: client as ApolloClient, history, session, ref, count };
}

const status = () => screen.getByTestId('status').textContent;

describe('SessionProvider', () => {
  beforeEach(() => {
    toast.error.mockReset();
    toast.info.mockReset();
    startedLogin();
  });

  it('토큰이 없으면 바로 ANONYMOUS, 시계는 받아 둔다', async () => {
    const { history } = setup();
    expect(history[0]?.[0]).toBe('ANONYMOUS');
    await waitFor(() => expect(screen.getByTestId('today').textContent).toBe('2026-10-01'));
    expect(status()).toBe('ANONYMOUS');
    expect(history.some(([s]) => s === 'LOADING')).toBe(false);
  });

  it('토큰이 있으면 LOADING → me.status, viewer · clock 매핑', async () => {
    const { history, session, ref } = setup({ token: 'tok' });
    expect(history[0]?.[0]).toBe('LOADING');
    await waitFor(() => expect(status()).toBe('ACTIVE'));
    expect(session().viewer).toEqual({
      id: '1',
      memberId: '1',
      nickname: '한동관',
      githubLogin: 'handong-gwan',
      profileImageUrl: null,
      role: 'ADMIN',
      hasTeam: true,
      pendingInvitationCount: 2,
      suspendedAt: null,
      suspendReason: null,
    });
    expect(session().clock).toEqual({ now: '2026-10-01T10:00:00+09:00', today: '2026-10-01', currentWeekStart: '2026-09-28', currentWeekEnd: '2026-10-04' });
    expect(ref.isAdmin).toBe(true);
  });

  it('SUSPENDED 상태를 그대로 쓴다', async () => {
    const { srv, session } = setup({ token: 'tok' });
    await waitFor(() => expect(status()).toBe('ACTIVE'));
    srv.meStatus = 'SUSPENDED';
    await act(async () => {
      expect(await session().refresh()).toBe('SUSPENDED');
    });
    expect(status()).toBe('SUSPENDED');
    expect(session().viewer?.githubLogin).toBe('handong-gwan');
    expect(session().viewer?.suspendedAt).toBe('2026-12-22T18:49:00');
    expect(session().viewer?.suspendReason).toBe('광고 글을 되풀이해서 올렸어요.');
  });

  it('me.status가 모르는 값이면 상태를 바꾸지 않고 INTERNAL로 reject한다 (가드 사이 왕복 방지)', async () => {
    const { srv, session } = setup({ token: 'tok' });
    await waitFor(() => expect(status()).toBe('ACTIVE'));
    srv.meStatus = 'UNKNOWN_STATUS';
    await act(async () => {
      await expect(session().refresh()).rejects.toEqual({ code: 'INTERNAL', category: 'server' });
    });
    expect(status()).toBe('ACTIVE');
  });

  it('시작할 때 me.status가 모르는 값이면 서버 오류 화면 (ERROR · server), 토큰은 남긴다', async () => {
    const { session } = setup({ token: 'tok', configure: (srv) => (srv.meStatus = 'UNKNOWN_STATUS') });
    await waitFor(() => expect(status()).toBe('ERROR'));
    expect(session().failure).toBe('server');
    expect(tokenStore.get()).toBe('tok');
  });

  it('completeLogin: 같은 code는 한 번만 교환한다 (StrictMode)', async () => {
    const { session, count } = setup();
    await waitFor(() => expect(screen.getByTestId('today')).toBeInTheDocument());
    const s = session();
    let a!: Promise<SessionStatus>;
    let b!: Promise<SessionStatus>;
    await act(async () => {
      a = s.completeLogin('mock-member');
      b = s.completeLogin('mock-member');
      expect(b).toBe(a);
      expect(await a).toBe('ACTIVE');
    });
    expect(await b).toBe('ACTIVE');
    expect(count('SessionExchangeLoginCode')).toBe(1);
    expect(tokenStore.get()).toBe('tok');
    expect(status()).toBe('ACTIVE');
    expect(session().completeLogin).toBe(s.completeLogin); // 정체성 유지 (effect deps)

    // 끝난 뒤에는 새로 시작한 로그인만 교환한다. 시작하지 않았으면 서버에 묻지 않고 거절
    await expect(session().completeLogin('mock-member')).rejects.toEqual({ code: 'LOGIN_CODE_INVALID', category: 'validation' });
    expect(count('SessionExchangeLoginCode')).toBe(1);
    startedLogin();
    await act(async () => {
      await session().completeLogin('mock-member');
    });
    expect(count('SessionExchangeLoginCode')).toBe(2);
  });

  it('completeLogin: 정지(토큰 없음) → SUSPENDED, viewer 없음', async () => {
    const { srv, session } = setup();
    srv.exchange = () =>
      jsonResponse({ data: { exchangeLoginCode: { __typename: 'AuthPayload', status: 'SUSPENDED', accessToken: null, expiresAt: null } } });
    await act(async () => {
      expect(await session().completeLogin('mock-suspended')).toBe('SUSPENDED');
    });
    expect(status()).toBe('SUSPENDED');
    expect(session().viewer).toBeNull();
    expect(tokenStore.get()).toBeNull();
  });

  it('completeLogin: 토큰 없이 모르는 상태 → INTERNAL로 reject, 상태는 그대로', async () => {
    const { srv, session } = setup();
    await waitFor(() => expect(status()).toBe('ANONYMOUS'));
    srv.exchange = () =>
      jsonResponse({ data: { exchangeLoginCode: { __typename: 'AuthPayload', status: 'UNKNOWN_STATUS', accessToken: null, expiresAt: null } } });
    await act(async () => {
      await expect(session().completeLogin('mock-unknown')).rejects.toEqual({ code: 'INTERNAL', category: 'server' });
    });
    expect(status()).toBe('ANONYMOUS');
  });

  it('completeLogin: 잘못된 code → LOGIN_CODE_INVALID로 reject, 만료 토스트 없음', async () => {
    const { srv, session } = setup();
    srv.exchange = () => gqlErrorResponse('LOGIN_CODE_INVALID', { classification: 'BAD_REQUEST' });
    await act(async () => {
      await expect(session().completeLogin('bad')).rejects.toEqual({ code: 'LOGIN_CODE_INVALID', category: 'validation' });
    });
    expect(status()).toBe('ANONYMOUS');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('signOut: logout → 토큰 삭제 → ANONYMOUS와 viewer null이 한 번에', async () => {
    const { history, session, count } = setup({ token: 'tok' });
    await waitFor(() => expect(status()).toBe('ACTIVE'));
    await act(async () => {
      await session().signOut();
    });
    expect(count('SessionLogout')).toBe(1);
    expect(tokenStore.get()).toBeNull();
    expect(status()).toBe('ANONYMOUS');
    expect(session().viewer).toBeNull();
    const firstActive = history.findIndex(([s]) => s === 'ACTIVE');
    const after = history.slice(firstActive);
    expect(after.some(([s, nick]) => s === 'ANONYMOUS' && nick !== null)).toBe(false);
    expect(after.some(([s, nick]) => s === 'ACTIVE' && nick === null)).toBe(false);
  });

  it('만료: 동시에 401이 여러 개 와도 토큰 폐기 · ANONYMOUS · 토스트 1번', async () => {
    const { srv, client } = setup({ token: 'tok' });
    await waitFor(() => expect(status()).toBe('ACTIVE'));
    srv.other = () => gqlErrorResponse('UNAUTHENTICATED', { classification: 'UNAUTHORIZED' });
    await act(async () => {
      await Promise.all([
        client.query({ query: parse('query Other1 { clock { now } }'), fetchPolicy: 'network-only' }).catch(() => undefined),
        client.query({ query: parse('query Other2 { clock { now } }'), fetchPolicy: 'network-only' }).catch(() => undefined),
      ]);
    });
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith('로그인이 만료됐어요. 다시 로그인해 주세요.');
    expect(tokenStore.get()).toBeNull();
    expect(status()).toBe('ANONYMOUS');
  });

  it('시작할 때 토큰이 만료돼 있으면 ANONYMOUS + 만료 토스트', async () => {
    setup({ token: 'stale', configure: (srv) => (srv.sessionError = 'UNAUTHENTICATED') });
    await waitFor(() => expect(status()).toBe('ANONYMOUS'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(tokenStore.get()).toBeNull();
  });

  it("다른 요청이 ACCOUNT_SUSPENDED면 'status-changed' → 재조회 → SUSPENDED", async () => {
    const { srv, client } = setup({ token: 'tok' });
    await waitFor(() => expect(status()).toBe('ACTIVE'));
    srv.meStatus = 'SUSPENDED';
    srv.other = () => gqlErrorResponse('ACCOUNT_SUSPENDED', { classification: 'FORBIDDEN' });
    await act(async () => {
      await client.query({ query: parse('query Other3 { clock { now } }'), fetchPolicy: 'network-only' }).catch(() => undefined);
    });
    await waitFor(() => expect(status()).toBe('SUSPENDED'));
  });

  describe('쓰는 중에 정지됐을 때 (흐름문구 40-6)', () => {
    const suspendedCall = (client: ApolloClient, name: string) =>
      client.query({ query: parse(`query ${name} { clock { now } }`), fetchPolicy: 'network-only' }).catch(() => undefined);

    it('한꺼번에 여러 요청이 막혀도 me는 한 번만 묻는다', async () => {
      const { srv, client, count } = setup({ token: 'tok' });
      await waitFor(() => expect(status()).toBe('ACTIVE'));
      const before = count('SessionQuery');
      srv.meStatus = 'SUSPENDED';
      srv.other = () => gqlErrorResponse('ACCOUNT_SUSPENDED', { classification: 'FORBIDDEN' });
      await act(async () => {
        await Promise.all([suspendedCall(client, 'S1'), suspendedCall(client, 'S2'), suspendedCall(client, 'S3')]);
      });
      await waitFor(() => expect(status()).toBe('SUSPENDED'));
      expect(count('SessionQuery') - before).toBe(1);
      expect(toast.error).not.toHaveBeenCalled();
    });

    it.each(['network', 'server'] as const)('me 재조회가 실패(%s)해도 SUSPENDED — 아이디는 남고 사유 · 시각만 없다, 토큰은 남긴다', async (kind) => {
      const { srv, client, session } = setup({ token: 'tok' });
      await waitFor(() => expect(status()).toBe('ACTIVE'));
      if (kind === 'network') srv.sessionNetworkFail = true;
      else srv.session500 = true;
      srv.other = () => gqlErrorResponse('ACCOUNT_SUSPENDED', { classification: 'FORBIDDEN' });
      await act(async () => {
        await suspendedCall(client, 'S4');
      });
      await waitFor(() => expect(status()).toBe('SUSPENDED'));
      expect(session().viewer).toMatchObject({ githubLogin: 'handong-gwan', suspendedAt: null, suspendReason: null });
      expect(session().failure).toBeNull();
      expect(tokenStore.get()).toBe('tok');
      expect(toast.error).not.toHaveBeenCalled();
    });

    it('me를 묻는 사이 로그아웃했으면 재조회가 실패해도 정지로 바꾸지 않는다', async () => {
      const { srv, client, session } = setup({ token: 'tok' });
      await waitFor(() => expect(status()).toBe('ACTIVE'));
      srv.sessionNetworkFail = true;
      srv.other = () => gqlErrorResponse('ACCOUNT_SUSPENDED', { classification: 'FORBIDDEN' });
      await act(async () => {
        const call = suspendedCall(client, 'S5');
        await session().signOut();
        await call;
      });
      expect(status()).toBe('ANONYMOUS');
    });

    it('회원 값이 든 캐시를 비우고, 풀린 뒤에는 viewer가 다시 캐시를 따라간다', async () => {
      const { srv, client, session } = setup({ token: 'tok' });
      await waitFor(() => expect(status()).toBe('ACTIVE'));
      const Secret = parse('query Secret { member(id: "9") { id nickname } }');
      client.writeQuery({ query: Secret, data: { member: { __typename: 'Member', id: '9', nickname: '옛 값' } } });
      srv.meStatus = 'SUSPENDED';
      await act(async () => {
        await session().refresh();
      });
      expect(status()).toBe('SUSPENDED');
      await waitFor(() => expect(client.readQuery({ query: Secret })).toBeNull());
      expect(session().viewer?.suspendReason).toBe('광고 글을 되풀이해서 올렸어요.');

      srv.meStatus = 'ACTIVE';
      await act(async () => {
        await session().refresh();
      });
      expect(status()).toBe('ACTIVE');
      expect(session().viewer?.suspendReason).toBeNull();
      srv.other = () => jsonResponse({ data: { me: { __typename: 'Me', id: '1', hasTeam: false } } });
      await act(async () => {
        await client.query({ query: parse('query After { me { id hasTeam } }'), fetchPolicy: 'network-only' });
      });
      await waitFor(() => expect(screen.getByTestId('hasTeam').textContent).toBe('false'));
    });
  });

  it('viewer는 캐시를 따라간다 — 다른 쿼리가 me.hasTeam을 다시 받으면 바뀐다', async () => {
    const { srv, client } = setup({ token: 'tok' });
    await waitFor(() => expect(screen.getByTestId('hasTeam').textContent).toBe('true'));
    srv.other = () => jsonResponse({ data: { me: { __typename: 'Me', id: '1', hasTeam: false } } });
    await act(async () => {
      await client.query({ query: parse('query Other4 { me { id hasTeam } }'), fetchPolicy: 'network-only' });
    });
    await waitFor(() => expect(screen.getByTestId('hasTeam').textContent).toBe('false'));
  });

  it('refresh 연결 실패 → NETWORK로 reject, 상태는 그대로', async () => {
    const { srv, session } = setup({ token: 'tok' });
    await waitFor(() => expect(status()).toBe('ACTIVE'));
    srv.sessionNetworkFail = true;
    await act(async () => {
      await expect(session().refresh()).rejects.toEqual({ code: 'NETWORK', category: 'network' });
    });
    expect(status()).toBe('ACTIVE');
  });

  // QA 결함 1: 시작 조회가 실패해도 로그인 화면으로 보내지 않는다 (화면정의서 5절 E-51 · E-52)
  it('시작 조회가 연결 실패면 ERROR · network (빈 화면 · 로그인 화면이 아니다), 토큰은 남긴다', async () => {
    const { history, session } = setup({ token: 'tok', configure: (srv) => (srv.sessionNetworkFail = true) });
    expect(history[0]?.[0]).toBe('LOADING');
    await waitFor(() => expect(status()).toBe('ERROR'));
    expect(session().failure).toBe('network');
    expect(session().viewer).toBeNull();
    expect(tokenStore.get()).toBe('tok');
    expect(toast.error).not.toHaveBeenCalled();
    expect(history.some(([s]) => s === 'ANONYMOUS')).toBe(false);
  });

  it('시작 조회가 HTTP 500이면 ERROR · server, 토큰은 남긴다', async () => {
    const { session } = setup({ token: 'tok', configure: (srv) => (srv.session500 = true) });
    await waitFor(() => expect(status()).toBe('ERROR'));
    expect(session().failure).toBe('server');
    expect(tokenStore.get()).toBe('tok');
  });

  it('ERROR에서 다시 시도(refresh) 성공 → ACTIVE, failure는 비운다', async () => {
    const { srv, session } = setup({ token: 'tok', configure: (srv) => (srv.sessionNetworkFail = true) });
    await waitFor(() => expect(status()).toBe('ERROR'));
    srv.sessionNetworkFail = false;
    await act(async () => {
      await expect(session().refresh()).resolves.toBe('ACTIVE');
    });
    expect(status()).toBe('ACTIVE');
    expect(session().failure).toBeNull();
    expect(session().viewer?.githubLogin).toBe('handong-gwan');
  });

  it('ERROR에서 다시 시도가 또 실패하면 ERROR 그대로, 분류만 이번 실패로 바뀐다', async () => {
    const { srv, session } = setup({ token: 'tok', configure: (srv) => (srv.sessionNetworkFail = true) });
    await waitFor(() => expect(status()).toBe('ERROR'));
    srv.sessionNetworkFail = false;
    srv.session500 = true;
    await act(async () => {
      await expect(session().refresh()).rejects.toEqual({ code: 'INTERNAL', category: 'server' });
    });
    expect(status()).toBe('ERROR');
    expect(session().failure).toBe('server');
    expect(tokenStore.get()).toBe('tok');
  });

  it('ERROR에서 다시 시도했는데 토큰이 만료됐으면 ANONYMOUS (로그인 화면)', async () => {
    const { srv, session } = setup({ token: 'tok', configure: (srv) => (srv.sessionNetworkFail = true) });
    await waitFor(() => expect(status()).toBe('ERROR'));
    srv.sessionNetworkFail = false;
    srv.sessionError = 'UNAUTHENTICATED';
    await act(async () => {
      await session()
        .refresh()
        .catch(() => undefined);
    });
    await waitFor(() => expect(status()).toBe('ANONYMOUS'));
    expect(session().failure).toBeNull();
    expect(tokenStore.get()).toBeNull();
  });

  it('beginLogin: 백엔드 GitHub OAuth 시작 주소 + code_challenge', async () => {
    const { session } = setup();
    expect(await session().beginLogin()).toMatch(/^http:\/\/localhost:8080\/oauth2\/authorization\/github\?code_challenge=[A-Za-z0-9_-]{43}$/);
  });
});
