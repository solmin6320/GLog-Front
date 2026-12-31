import { useState } from 'react';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { PagedList } from '@/shared/api';
import { useWeekSteps } from './useWeekSteps';

type List = PagedList<unknown, number>;

/** 서버가 가진 주 수만큼 받은 목록을 흉내 낸다. ask()가 서버 요청, answer(n)이 답이다 */
function setup(received: number, hasMore = false) {
  const ask = vi.fn();
  const { result } = renderHook(() => {
    const [state, setState] = useState<Partial<List>>({ nodes: Array.from({ length: received }, (_, i) => i), hasMore });
    const list: List = { nodes: [], totalCount: null, hasMore: false, loadingMore: false, loadMoreError: false, loading: false, error: undefined, data: {}, refetch: () => undefined, ...state, loadMore: () => { ask(); setState((s) => ({ ...s, loadingMore: true, loadMoreError: false })); } };
    return { shown: useWeekSteps(list), setState };
  });
  const more = () => act(() => result.current.shown.loadMore());
  const answer = (total: number, more = false) => act(() => result.current.setState({ nodes: Array.from({ length: total }, (_, i) => i), hasMore: more, loadingMore: false }));
  const fail = () => act(() => result.current.setState((s) => ({ ...s, loadingMore: false, loadMoreError: true })));
  const at = () => [result.current.shown.nodes.length, result.current.shown.hasMore] as const;
  return { ask, more, answer, fail, at, result };
}

describe('useWeekSteps — 판정 목록 4주씩', () => {
  it.each([
    [0, [[0, false]]],
    [1, [[1, false]]],
    [4, [[4, false]]],
    [5, [[4, true], [5, false]]],
    [8, [[4, true], [8, false]]],
    [9, [[4, true], [8, true], [9, false]]],
  ] as const)('%i주: 4주씩 늘고, 다 보이면 [더 보기]가 없다. 서버에는 묻지 않는다', (weeks, steps) => {
    const t = setup(weeks);
    steps.forEach((step, i) => {
      if (i > 0) t.more();
      expect(t.at()).toEqual(step);
    });
    expect(t.ask).not.toHaveBeenCalled();
  });

  it('최신 주부터 보인다', () => {
    const t = setup(9);
    t.more();
    expect(t.result.current.shown.nodes).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  });

  it('받은 20주를 다 보인 다음에만 묻고, 답이 오면 4주를 더 보인다', () => {
    const t = setup(20, true);
    for (const n of [8, 12, 16, 20]) {
      t.more();
      expect(t.at()).toEqual([n, true]);
    }
    expect(t.ask).not.toHaveBeenCalled();
    t.more();
    expect(t.ask).toHaveBeenCalledTimes(1);
    expect(t.at()).toEqual([20, true]);
    expect(t.result.current.shown.loadingMore).toBe(true);
    t.answer(25);
    expect(t.at()).toEqual([24, true]);
    t.more();
    expect(t.at()).toEqual([25, false]);
    expect(t.ask).toHaveBeenCalledTimes(1);
  });

  it('첫 쪽이 19주면 16주에서 물어 20주로 채운다 — 3주만 늘지 않는다', () => {
    const t = setup(19, true);
    for (let i = 0; i < 3; i++) t.more();
    expect(t.at()).toEqual([16, true]);
    t.more();
    expect(t.ask).toHaveBeenCalledTimes(1);
    expect(t.at()).toEqual([16, true]);
    t.answer(39, true);
    expect(t.at()).toEqual([20, true]);
  });

  it('남은 것이 4주보다 적으면 있는 만큼', () => {
    const t = setup(19, true);
    for (let i = 0; i < 4; i++) t.more();
    t.answer(19);
    expect(t.at()).toEqual([19, false]);
  });

  it('묻지 못하면 보이던 줄은 그대로이고, 다시 누르면 같은 4주를 다시 묻는다', () => {
    const t = setup(20, true);
    for (let i = 0; i < 5; i++) t.more();
    t.fail();
    expect(t.at()).toEqual([20, true]);
    expect(t.result.current.shown.loadMoreError).toBe(true);
    t.more();
    expect(t.ask).toHaveBeenCalledTimes(2);
    t.answer(40, true);
    expect(t.at()).toEqual([24, true]);
  });

  it('기다리는 동안 다시 눌러도 한 번만 묻고 단계를 건너뛰지 않는다', () => {
    const t = setup(20, true);
    for (let i = 0; i < 7; i++) t.more();
    expect(t.ask).toHaveBeenCalledTimes(1);
    t.answer(40, true);
    expect(t.at()).toEqual([24, true]);
  });
});
