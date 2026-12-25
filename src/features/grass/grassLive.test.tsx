/** 내 잔디 화면의 저절로 하는 조회 (흐름문구 43-11 G1 ~ G7 · G10). 홈처럼 조회 둘(주간 · 활동 내역)을 가진 화면으로 본다 */
import { ApolloProvider, useQuery } from '@apollo/client/react';
import { act, render, screen } from '@testing-library/react';
import { parse } from 'graphql';
import { AutoCheckContext, useAutoCheckScheduler } from '@/session/autoCheck';
import { createApolloClient } from '@/shared/api/client';
import { fakeFetch, gqlErrorResponse, jsonResponse, networkFailure } from '@/shared/api/fakeFetch.testutil';
import { grassManualRefresh } from './grassLive';
import { useGrassLive } from './useGrassLive';

const S = 1000;
const Week = parse('query Week { myWeek { asOf grassRefreshing } }');
const Log = parse('query Log($period: String!) { myLog(period: $period) { total grassRefreshing } }');
const History = parse('query History { history }');

/** 실패 넷: 연결 끊김 · 서버 오류 · 앞단의 429(본문에 코드 없음) · 서버의 RATE_LIMITED(200) */
type Failure = 'fail' | 'server' | '429' | 'RATE_LIMITED';
type Answer = { value: string; refreshing: boolean } | Failure;
let visibility: DocumentVisibilityState = 'visible';
const setVisible = (v: boolean) => {
  visibility = v ? 'visible' : 'hidden';
  document.dispatchEvent(new Event('visibilitychange'));
};
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** 캐시에 쓴 값은 Apollo가 다음 틱(ObservableQuery.scheduleNotify의 setTimeout 0 — 가짜 시계로 1ms)에 화면으로 보낸다 */
const paint = () => wait(1);

function setup(o: { week: (n: number) => Answer; log?: (n: number) => Answer; enabled?: boolean }) {
  const calls: string[] = [];
  const ping = vi.fn(() => Promise.resolve());
  const loadingSeen: boolean[] = [];
  const fetch = fakeFetch(({ operationName: op, variables }) => {
    calls.push(op === 'Log' ? `Log:${String(variables.period)}` : op);
    const n = calls.filter((c) => c.startsWith(op)).length;
    if (op === 'History') return jsonResponse({ data: { history: `이력${n}` } });
    const a = op === 'Week' ? o.week(n) : (o.log ?? (() => ({ value: '합계', refreshing: false })))(n);
    if (a === 'fail') return networkFailure();
    if (a === 'server') return new Response('', { status: 502 });
    if (a === '429') return new Response('', { status: 429 });
    if (a === 'RATE_LIMITED') return gqlErrorResponse('RATE_LIMITED', { retryAfterSeconds: 30 });
    return jsonResponse({
      data:
        op === 'Week'
          ? { myWeek: { __typename: 'WeekActivity', asOf: a.value, grassRefreshing: a.refreshing } }
          : { myLog: { __typename: 'ActivityLog', total: a.value, grassRefreshing: a.refreshing } },
    });
  });
  const client = createApolloClient({ uri: 'http://test/graphql', fetch });

  function Screen({ period }: { period: string }) {
    const week = useQuery<{ myWeek: { asOf: string } }>(Week);
    const log = useQuery<{ myLog: { total: string } }>(Log, { variables: { period } });
    const history = useQuery<{ history: string }>(History);
    const asOf = week.data?.myWeek.asOf ?? null;
    const { announcement } = useGrassLive({ enabled: o.enabled ?? true, asOf });
    loadingSeen.push(week.loading || log.loading);
    return (
      <>
        <p data-testid="week">{asOf ?? '뼈대'}</p>
        <p data-testid="log">{log.data?.myLog.total ?? '뼈대'}</p>
        <p data-testid="history">{history.data?.history}</p>
        <p data-testid="error">{week.error || log.error ? '오류' : ''}</p>
        <p data-testid="live">{announcement}</p>
      </>
    );
  }
  function App({ period }: { period: string }) {
    const api = useAutoCheckScheduler(true, ping);
    return (
      <AutoCheckContext.Provider value={api}>
        <Screen period={period} />
      </AutoCheckContext.Provider>
    );
  }
  const tree = (period: string) => (
    <ApolloProvider client={client}>
      <App period={period} />
    </ApolloProvider>
  );
  const view = render(tree('YEAR'));
  return {
    calls,
    ping,
    loadingSeen,
    setPeriod: (p: string) => view.rerender(tree(p)),
    count: (prefix: string) => calls.filter((c) => c.startsWith(prefix)).length,
  };
}

const text = (id: string) => screen.getByTestId(id).textContent;
const OLD = '오늘 오전 9시 12분 기준';
const NEW = '오늘 오후 3시 12분 기준';

describe('useGrassLive', () => {
  beforeEach(() => {
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('G1 · G10: true(옛 값) → 2초 뒤 한 번 더 → false(새 값)면 그친다. 뼈대가 없고, 화면 읽기는 한 번', async () => {
    const { count, loadingSeen } = setup({ week: (n) => (n < 2 ? { value: OLD, refreshing: true } : { value: NEW, refreshing: false }) });
    await wait(0);
    expect(text('week')).toBe(OLD);
    const seen = loadingSeen.length;
    await wait(1999);
    expect(count('Week')).toBe(1);
    await wait(1);
    expect(count('Week')).toBe(2);
    await paint();
    expect(text('week')).toBe(NEW);
    expect(text('live')).toBe('잔디를 새로 불러왔어요. 오늘 오후 3시 12분 기준이에요.');
    expect(loadingSeen.slice(seen)).not.toContain(true);
    await wait(60 * S);
    expect(count('Week')).toBe(2);
  });

  it('G2: 첫 답이 false면 다시 조회하지 않고 2분 10초 뒤 한 번. 그때 기준 시각이 바뀌어도 읽지 않는다', async () => {
    const { count, ping } = setup({ week: (n) => ({ value: n < 2 ? OLD : NEW, refreshing: false }) });
    await wait(129 * S);
    expect(count('Week')).toBe(1);
    await wait(1 * S);
    expect(count('Week')).toBe(2);
    await paint();
    expect(text('week')).toBe(NEW);
    expect(text('live')).toBe('');
    expect(ping).not.toHaveBeenCalled();
  });

  it('G3: 늘 true면 2초 뒤 · 그 뒤 3초마다 5번 뒤 그친다. 마지막 답부터 2분 10초 뒤 다시', async () => {
    const { count } = setup({ week: () => ({ value: OLD, refreshing: true }) });
    await wait(0);
    const at: number[] = [];
    for (let s = 1; s <= 30; s += 1) {
      await wait(S);
      if (count('Week') > at.length + 1) at.push(s);
    }
    expect(at).toEqual([2, 5, 8, 11, 14]);
    expect(text('error')).toBe('');
    expect(text('live')).toBe('');
    await wait((14 + 129 - 30) * S);
    expect(count('Week')).toBe(6);
    await wait(1 * S);
    expect(count('Week')).toBe(7);
  });

  it('G4: 저절로 한 조회가 실패해도 값이 그대로고 오류가 없다. 다음에 다시 묻는다', async () => {
    const { count } = setup({ week: (n) => (n === 1 ? { value: OLD, refreshing: true } : n === 2 ? 'fail' : { value: NEW, refreshing: false }) });
    await wait(0);
    await wait(2 * S);
    expect(count('Week')).toBe(2);
    expect(text('week')).toBe(OLD);
    expect(text('error')).toBe('');
    await wait(3 * S);
    expect(count('Week')).toBe(3);
    await paint();
    expect(text('week')).toBe(NEW);
  });

  it('43-5: 한쪽이 실패하고 다른 쪽이 false면 다 받은 것이 아니다 — 남은 횟수로 함께 다시 묻고, 계속 실패해도 5번에서 그친다', async () => {
    const { count } = setup({ week: (n) => (n === 1 ? { value: OLD, refreshing: true } : 'fail'), log: () => ({ value: '합계', refreshing: false }) });
    await wait(60 * S);
    expect(count('Week')).toBe(6);
    expect(count('Log')).toBe(6);
    expect(text('week')).toBe(OLD);
    expect(text('error')).toBe('');
  });

  it.each(['429', 'RATE_LIMITED'] as const)('다시 조회가 %s를 받으면 남은 횟수를 쓰지 않고 그친다. 2분 10초 조회는 그대로 돌고, 말하지 않는다', async (limited) => {
    const { count } = setup({ week: (n) => (n === 2 ? limited : { value: OLD, refreshing: true }), log: () => ({ value: '합계', refreshing: true }) });
    await wait(0);
    await wait(2 * S);
    expect(count('Week')).toBe(2);
    await wait(129 * S);
    expect(count('Week')).toBe(2); // 다른 조회(활동 내역)가 true여도 잇지 않는다
    expect(count('Log')).toBe(2);
    expect(text('week')).toBe(OLD);
    expect(text('error')).toBe('');
    expect(text('live')).toBe('');
    await wait(1 * S);
    expect(count('Week')).toBe(3);
    await wait(60 * S); // 막힌 것이 풀렸으면 다시 5번을 센다
    expect(count('Week')).toBe(8);
  });

  it('2분 10초 조회가 429를 받아도 다시 조회를 시작하지 않는다', async () => {
    const { count } = setup({ week: (n) => (n === 2 ? '429' : { value: OLD, refreshing: false }), log: (n) => ({ value: '합계', refreshing: n === 2 }) });
    await wait(130 * S);
    expect(count('Week')).toBe(2);
    await wait(129 * S);
    expect(count('Week')).toBe(2);
    await wait(1 * S);
    expect(count('Week')).toBe(3);
  });

  it('서버 오류는 지금처럼 한 번으로 세고 남은 횟수로 잇는다', async () => {
    const { count } = setup({ week: (n) => (n === 1 ? { value: OLD, refreshing: true } : 'server') });
    await wait(60 * S);
    expect(count('Week')).toBe(6);
  });

  it('G5: 한쪽만 true여도 둘 다 함께 다시 묻고, 합쳐 5번을 넘지 않는다. 이력은 다시 묻지 않는다', async () => {
    const { count } = setup({ week: () => ({ value: OLD, refreshing: false }), log: () => ({ value: '합계', refreshing: true }) });
    await wait(60 * S);
    expect(count('Week')).toBe(6);
    expect(count('Log')).toBe(6);
    expect(count('History')).toBe(1);
  });

  it('G7: 받는 중에 [새로고침]을 누르면 그치고, 실패하면 남은 횟수로 잇고, 성공하면 끝난다', async () => {
    const { count } = setup({ week: () => ({ value: OLD, refreshing: true }) });
    await wait(0);
    await wait(2 * S); // 1번 씀
    act(() => grassManualRefresh.begin());
    await wait(20 * S);
    expect(count('Week')).toBe(2);
    act(() => grassManualRefresh.end(false));
    await wait(60 * S); // 남은 4번
    expect(count('Week')).toBe(6);
    act(() => {
      grassManualRefresh.begin();
      grassManualRefresh.end(true);
    });
    await wait(129 * S);
    expect(count('Week')).toBe(6);
    await wait(1 * S);
    expect(count('Week')).toBe(7);
  });

  it('G8: 숨으면 다시 조회도 멈춘다. 돌아오면 바로 한 번이고 다시 5번을 센다. 읽지 않는다', async () => {
    const { count } = setup({ week: (n) => ({ value: n < 3 ? OLD : NEW, refreshing: true }) });
    await wait(0);
    setVisible(false);
    await wait(600 * S);
    expect(count('Week')).toBe(1);
    setVisible(true);
    await wait(0);
    expect(count('Week')).toBe(2);
    await wait(60 * S);
    expect(count('Week')).toBe(7);
    expect(text('week')).toBe(NEW);
    expect(text('live')).toBe('');
  });

  it('5초 안에 숨었다 돌아오면 새로 묻지 않고 남은 다시 조회를 잇는다', async () => {
    const { count } = setup({ week: () => ({ value: OLD, refreshing: true }) });
    await wait(1 * S);
    setVisible(false);
    await wait(1 * S);
    setVisible(true);
    await wait(2 * S);
    expect(count('Week')).toBe(1);
    await wait(60 * S);
    expect(count('Week')).toBe(6);
  });

  it('활동 내역은 지금 고른 기간만 다시 묻는다', async () => {
    const { calls, setPeriod } = setup({ week: () => ({ value: OLD, refreshing: false }) });
    await wait(0);
    setPeriod('WEEK');
    await wait(0);
    calls.length = 0;
    await wait(130 * S);
    expect(calls).toEqual(['Week', 'Log:WEEK']);
  });

  it('꺼져 있으면(남의 프로필 · 지난 주) 다시 묻지 않고 가벼운 조회가 돈다', async () => {
    const { count, ping } = setup({ week: () => ({ value: OLD, refreshing: true }), enabled: false });
    await wait(130 * S);
    expect(count('Week')).toBe(1);
    expect(ping).toHaveBeenCalledTimes(1);
  });
});
