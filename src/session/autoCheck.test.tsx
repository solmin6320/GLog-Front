/**
 * 저절로 하는 조회 (흐름문구 43-4 · 43-11 G8 · G9 · G14 · G23). 시간은 가짜 타이머로 잰다.
 * 토큰 하나가 회원 하나다: 'a1' · 'a2' → 회원 1, 'b1' → 회원 2.
 */
import { ApolloProvider } from '@apollo/client/react';
import { act, render, screen } from '@testing-library/react';
import { parse } from 'graphql';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApolloClient } from '@/shared/api/client';
import { writeAs } from '@/shared/api/sessionIdentity';
import { fakeFetch, gqlErrorResponse, jsonResponse, networkFailure } from '@/shared/api/fakeFetch.testutil';
import '@/shared/api/realtime';
import { tokenStore } from '@/shared/api/tokenStore';
import { realtime } from '@/test/realtime';
import { AUTO_CHECK_INTERVAL_MS, useAutoCheck, useAutoCheckReplacement } from './autoCheck';
import { useSession } from './hooks';
import { SessionProvider } from './SessionProvider';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock('@/shared/ui', () => ({ useToast: () => toast }));

const S = 1000;
const memberOf = (auth: string | null) => (auth?.startsWith('Bearer a') ? '1' : auth?.startsWith('Bearer b') ? '2' : null);

let visibility: DocumentVisibilityState = 'visible';
let online = true;
const setVisible = (v: boolean) => {
  visibility = v ? 'visible' : 'hidden';
  document.dispatchEvent(new Event('visibilitychange'));
};
const setOnline = (v: boolean) => {
  online = v;
  window.dispatchEvent(new Event(v ? 'online' : 'offline'));
};

function setup({ token = 'a1', replace }: { token?: string | null; replace?: () => Promise<unknown> } = {}) {
  if (token) tokenStore.set(token);
  const srv = {
    /** 회원 → 상태 */
    status: { '1': 'ACTIVE', '2': 'ACTIVE' } as Record<string, string>,
    /** 만료된 토큰 */
    dead: new Set<string>(),
    pingFails: false,
    /** 이 약속이 끝날 때까지 답을 붙잡는다. 답의 내용은 물은 때 정해진다 */
    gate: null as Promise<void> | null,
    calls: [] as { op: string; auth: string | null }[],
  };
  const clock = () => ({ __typename: 'ServerClock', now: new Date().toISOString(), currentWeekStart: '2026-09-28', currentWeekEnd: '2026-10-04' });
  const fetch = fakeFetch(({ operationName: op, headers }) => {
    const auth = headers.get('authorization');
    srv.calls.push({ op, auth });
    if (auth && srv.dead.has(auth.replace('Bearer ', ''))) {
      const expired = gqlErrorResponse('UNAUTHENTICATED', {}, { clock: clock(), me: null });
      return srv.gate ? srv.gate.then(() => expired) : expired;
    }
    const id = memberOf(auth);
    const status = id ? srv.status[id] : undefined;
    if (op === 'SessionPingQuery') {
      if (srv.pingFails) return networkFailure();
      return jsonResponse({ data: { clock: clock(), me: id ? { __typename: 'Me', id, status } : null } });
    }
    if (op === 'SessionQuery') {
      const me = id && {
        __typename: 'Me', id, status, role: 'MEMBER', hasTeam: true, pendingInvitationCount: 0, suspendedAt: null, suspendReason: null,
        member: { __typename: 'Member', id, nickname: `회원${id}`, githubLogin: `gh${id}`, profileImageUrl: null },
      };
      return jsonResponse({ data: { clock: clock(), me } });
    }
    return jsonResponse({ data: { saved: `회원${id}` } });
  });
  const client = createApolloClient({ uri: 'http://test/graphql', fetch });
  const ref: { answered: () => void } = { answered: () => undefined };
  function Probe({ replaced }: { replaced: boolean }) {
    const s = useSession();
    ref.answered = useAutoCheck().answered;
    useAutoCheckReplacement(replaced, replace ?? (() => Promise.resolve()));
    return <span data-testid="s">{`${s.status} ${s.viewer?.nickname ?? '-'} ${s.accountSwitches} ${s.clock?.today ?? ''}`}</span>;
  }
  const tree = (replaced: boolean) => (
    <ApolloProvider client={client}>
      <SessionProvider>
        <Probe replaced={replaced} />
      </SessionProvider>
    </ApolloProvider>
  );
  const view = render(tree(!!replace));
  return {
    srv,
    client,
    ref,
    setReplaced: (on: boolean) => view.rerender(tree(on)),
    pings: () => srv.calls.filter((c) => c.op === 'SessionPingQuery').length,
  };
}

const shown = () => screen.getByTestId('s').textContent;
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('저절로 하는 조회', () => {
  beforeEach(() => {
    visibility = 'visible';
    online = true;
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-01T10:00:00+09:00'));
    for (const f of Object.values(toast)) f.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it('간격은 2분 10초', () => expect(AUTO_CHECK_INTERVAL_MS).toBe(130 * S));

  it('G9: 답을 받고 2분에는 0번, 2분 10초에 한 번. 그 답부터 다시 센다', async () => {
    const { pings } = setup();
    await wait(0);
    expect(shown()).toContain('ACTIVE 회원1');
    await wait(120 * S);
    expect(pings()).toBe(0);
    await wait(10 * S);
    expect(pings()).toBe(1);
    await wait(129 * S);
    expect(pings()).toBe(1);
    await wait(1 * S);
    expect(pings()).toBe(2);
  });

  it('G9: 로그인하지 않았거나 이용 정지면 0번', async () => {
    const { pings } = setup({ token: null });
    await wait(300 * S);
    expect(pings()).toBe(0);
  });

  it('G8: 숨으면 10분이 지나도 0번, 다시 보이면 바로 1번. 5초 안에 되풀이해도 1번', async () => {
    const { pings } = setup();
    await wait(0);
    setVisible(false);
    await wait(600 * S);
    expect(pings()).toBe(0);
    setVisible(true);
    await wait(0);
    expect(pings()).toBe(1);
    for (let i = 0; i < 3; i += 1) {
      setVisible(false);
      await wait(500);
      setVisible(true);
      await wait(500);
    }
    expect(pings()).toBe(1);
    // 건너뛴 뒤에도 간격은 마지막 답부터 이어진다
    await wait(127 * S);
    expect(pings()).toBe(2);
  });

  it('G23: 오프라인이면 0번 · 토스트 0개, 연결되면 바로 1번', async () => {
    const { pings } = setup();
    await wait(0);
    setOnline(false);
    await wait(300 * S);
    expect(pings()).toBe(0);
    setOnline(true);
    await wait(0);
    expect(pings()).toBe(1);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('실패는 화면에 알리지 않고 한 번으로 센다', async () => {
    const { srv, pings } = setup();
    await wait(0);
    srv.pingFails = true;
    await wait(130 * S);
    expect(pings()).toBe(1);
    expect(shown()).toContain('ACTIVE 회원1');
    expect([...toast.error.mock.calls, ...toast.info.mock.calls]).toEqual([]);
    await wait(130 * S);
    expect(pings()).toBe(2);
  });

  it('대신하는 화면이 있으면 그 조회가 돌고 가벼운 조회는 0번. 화면을 떠나면 마지막 답부터 이어서 센다', async () => {
    const run = vi.fn(() => Promise.resolve());
    const { pings, ref, setReplaced } = setup({ replace: run });
    await wait(0); // 간격은 로그인 확인의 답부터 센다 — 답을 먼저 받는다
    expect(shown()).toContain('ACTIVE 회원1');
    await wait(129 * S);
    expect(run).not.toHaveBeenCalled();
    await wait(1 * S);
    expect(run).toHaveBeenCalledTimes(1);
    await wait(60 * S);
    act(() => ref.answered()); // 화면이 다른 길로 답을 받음
    await wait(100 * S);
    expect(run).toHaveBeenCalledTimes(1);
    setReplaced(false);
    await wait(29 * S);
    expect(pings()).toBe(0);
    await wait(1 * S);
    expect(pings()).toBe(1);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('만료 → 로그인 화면 상태 + 만료 토스트 한 번, 더 묻지 않는다', async () => {
    const { srv, pings } = setup();
    await wait(0);
    srv.dead.add('a1');
    await wait(130 * S);
    expect(shown()).toContain('ANONYMOUS');
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith('로그인이 만료됐어요. 다시 로그인해 주세요.');
    expect(tokenStore.get()).toBeNull();
    await wait(300 * S);
    expect(pings()).toBe(1);
  });

  it('G14: status가 SUSPENDED(오류 없음) → 정지, 토스트 0개, 토큰은 남고 더 묻지 않는다', async () => {
    const { srv, pings } = setup();
    await wait(0);
    srv.status['1'] = 'SUSPENDED';
    await wait(130 * S);
    expect(shown()).toContain('SUSPENDED 회원1');
    expect([...toast.error.mock.calls, ...toast.info.mock.calls]).toEqual([]);
    expect(tokenStore.get()).toBe('a1');
    await wait(300 * S);
    expect(pings()).toBe(1);
  });

  it('다른 탭에서 로그아웃(토큰 없음) → 로그인 화면 상태, 서버를 부르지 않고 토스트도 없다', async () => {
    const { pings } = setup();
    await wait(0);
    tokenStore.clear();
    await wait(130 * S);
    expect(shown()).toContain('ANONYMOUS');
    expect(pings()).toBe(0);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('묻는 사이 다른 탭이 새로 로그인하면, 옛 토큰의 만료 답으로 새 로그인을 지우지 않는다', async () => {
    const { srv } = setup();
    await wait(0);
    srv.dead.add('a1');
    let release = () => undefined as void;
    srv.gate = new Promise((r) => (release = r));
    await wait(130 * S);
    tokenStore.set('a2');
    release();
    await wait(1);
    expect(srv.calls.filter((c) => c.op === 'SessionPingQuery').map((c) => c.auth)).toEqual(['Bearer a1', 'Bearer a2']);
    expect(tokenStore.get()).toBe('a2');
    expect(shown()).toContain('ACTIVE 회원1');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('G22: 다른 탭에서 다른 회원으로 로그인 → 캐시를 비우고 새 회원으로, 안내 토스트 한 번', async () => {
    const { client } = setup();
    // 실시간 연결이 이어진 뒤다 — 연결하기 전이면 연결이 먼저 누구인지 묻는다(49-17, realtimeHub.ts)
    await wait(0);
    await wait(2 * S);
    await vi.dynamicImportSettled();
    await wait(1 * S);
    expect(realtime.tokens).toEqual(['Bearer a1']);
    const Secret = parse('query Secret { member(id: "9") { id nickname } }');
    client.writeQuery({ query: Secret, data: { member: { __typename: 'Member', id: '9', nickname: '앞 회원이 보던 값' } } });
    tokenStore.set('b1');
    // 처음 답에서 2분 10초 (위에서 3초가 갔다)
    await wait(127 * S);
    // 캐시를 비우는 다음 틱(가짜 시계로 1ms 뒤)까지는 앞 회원도 새 회원도 보이지 않는다
    expect(shown()).toContain('LOADING - 1');
    expect(toast.info).not.toHaveBeenCalled();
    await wait(1);
    expect(shown()).toContain('ACTIVE 회원2 1');
    expect(client.readQuery({ query: Secret })).toBeNull();
    expect(toast.info).toHaveBeenCalledTimes(1);
    expect(toast.info).toHaveBeenCalledWith('다른 탭에서 로그인한 계정으로 바꿨어요.');
  });

  it('G21: 자정을 넘기면 화면의 오늘도 새 날이 된다', async () => {
    vi.setSystemTime(new Date('2026-10-01T23:59:00+09:00'));
    setup();
    await wait(0);
    expect(shown()).toContain('2026-10-01');
    await wait(130 * S);
    expect(shown()).toContain('2026-10-02');
  });
});

describe('다른 회원의 토큰으로는 아무것도 보내지 않는다', () => {
  beforeEach(() => {
    vi.useRealTimers();
    for (const f of Object.values(toast)) f.mockReset();
  });
  const Save = parse('mutation Save { saved }');
  const ready = () => vi.waitFor(() => expect(shown()).toContain('ACTIVE 회원1'));

  it('다른 탭이 다른 회원으로 로그인한 직후의 저장: 먼저 누구인지 묻고, 저장은 보내지 않는다', async () => {
    const { srv, client } = setup();
    await ready();
    tokenStore.set('b1');
    await act(async () => {
      await expect(client.mutate({ mutation: Save })).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    });
    expect(srv.calls.filter((c) => c.op === 'Save')).toEqual([]);
    expect(srv.calls.filter((c) => c.op === 'SessionPingQuery')).toEqual([{ op: 'SessionPingQuery', auth: 'Bearer b1' }]);
    await vi.waitFor(() => expect(shown()).toContain('ACTIVE 회원2'));
  });

  it('같은 회원이 다시 로그인한 것이면 새 토큰으로 보낸다. 여러 요청이 한꺼번에 와도 한 번만 묻는다', async () => {
    const { srv, client } = setup();
    await ready();
    tokenStore.set('a2');
    await act(async () => {
      await Promise.all([client.mutate({ mutation: Save }), client.mutate({ mutation: Save })]);
    });
    expect(srv.calls.filter((c) => c.op === 'Save').map((c) => c.auth)).toEqual(['Bearer a2', 'Bearer a2']);
    expect(srv.calls.filter((c) => c.op === 'SessionPingQuery')).toHaveLength(1);
    expect(shown()).toContain('ACTIVE 회원1 0');
  });

  it('쓴 회원을 실은 저장은 이 탭의 회원이 바뀐 뒤에 보내지 않는다 — 지금 회원의 토큰이 확인된 것이어도', async () => {
    const { srv, client } = setup();
    await ready();
    tokenStore.set('b1');
    await act(async () => {
      await client.mutate({ mutation: Save }).catch(() => undefined);
    });
    await vi.waitFor(() => expect(shown()).toContain('ACTIVE 회원2'));
    await act(async () => {
      await expect(client.mutate({ mutation: Save, context: writeAs('1') })).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    });
    expect(srv.calls.filter((c) => c.op === 'Save')).toEqual([]);
    await act(async () => void (await client.mutate({ mutation: Save, context: writeAs('2') })));
    expect(srv.calls.filter((c) => c.op === 'Save').map((c) => c.auth)).toEqual(['Bearer b1']);
  });

  it('확인하는 사이 저장소가 또 다른 회원으로 바뀌어도, 확인한 토큰으로만 보낸다', async () => {
    const { srv, client } = setup();
    await ready();
    tokenStore.set('a2');
    await act(async () => {
      const saving = client.mutate({ mutation: Save });
      await vi.waitFor(() => expect(srv.calls.some((c) => c.op === 'SessionPingQuery')).toBe(true));
      tokenStore.set('b1');
      await saving;
    });
    expect(srv.calls.filter((c) => c.op === 'Save').map((c) => c.auth)).toEqual(['Bearer a2']);
  });

  it('누구인지 확인하지 못하면(연결 끊김) 보내지 않고 연결 오류로 끝난다. 화면은 그대로', async () => {
    const { srv, client } = setup();
    await ready();
    srv.pingFails = true;
    tokenStore.set('a2');
    await act(async () => {
      await expect(client.mutate({ mutation: Save })).rejects.toMatchObject({ code: 'NETWORK' });
    });
    expect(srv.calls.filter((c) => c.op === 'Save')).toEqual([]);
    expect(shown()).toContain('ACTIVE 회원1');
  });

  it('다른 탭에서 로그아웃했으면 보내지 않는다', async () => {
    const { srv, client } = setup();
    await ready();
    tokenStore.clear();
    await act(async () => {
      await expect(client.mutate({ mutation: Save })).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    });
    expect(srv.calls.filter((c) => c.op === 'Save')).toEqual([]);
    expect(shown()).toContain('ANONYMOUS');
  });
});
