import { act, render, screen } from '@testing-library/react';
import { appError } from './errors';
import { useRecheck } from './useRecheck';

const S = 1000;
let visibility: DocumentVisibilityState = 'visible';
const setVisible = (v: boolean) => {
  visibility = v ? 'visible' : 'hidden';
  act(() => void document.dispatchEvent(new Event('visibilitychange')));
};
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

function Screen({ refreshing = true, resetKey, max, ask }: { refreshing?: boolean; resetKey?: string; max?: number; ask: () => Promise<boolean> }) {
  const { asked, done } = useRecheck({ refreshing, resetKey, max, ask });
  return <p>{`${asked}번 ${done ? '그침' : '잇는 중'}`}</p>;
}
const state = () => screen.getByText(/번/).textContent;

// 흐름문구 41-21 ① — 잔디 쪽의 같은 규칙은 features/grass/grassLive.test.tsx
describe('useRecheck', () => {
  beforeEach(() => {
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('refreshing이 false면 묻지 않는다', async () => {
    const ask = vi.fn(() => Promise.resolve(true));
    render(<Screen refreshing={false} ask={ask} />);
    await wait(60 * S);
    expect(ask).not.toHaveBeenCalled();
    expect(state()).toBe('0번 그침');
  });

  it('늘 true면 2초 뒤, 그 뒤 3초마다 5번 묻고 그친다', async () => {
    const ask = vi.fn(() => Promise.resolve(true));
    render(<Screen ask={ask} />);
    expect(state()).toBe('0번 잇는 중');
    const at: number[] = [];
    for (let s = 1; s <= 40; s += 1) {
      await wait(S);
      if (ask.mock.calls.length > at.length) at.push(s);
      if (s === 5) expect(state()).toBe('2번 잇는 중');
    }
    expect(at).toEqual([2, 5, 8, 11, 14]);
    expect(state()).toBe('5번 그침');
  });

  it('max를 주면 그만큼만 묻는다. 간격은 같다', async () => {
    const ask = vi.fn(() => Promise.resolve(true));
    render(<Screen max={2} ask={ask} />);
    await wait(2 * S);
    expect(state()).toBe('1번 잇는 중');
    await wait(3 * S);
    expect(state()).toBe('2번 그침');
    await wait(60 * S);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('새 답이 false면 그친다', async () => {
    const ask = vi.fn(() => Promise.resolve(false));
    render(<Screen ask={ask} />);
    await wait(60 * S);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(state()).toBe('1번 그침');
  });

  it('실패는 한 번으로 세고 잇는다. 빈도 제한이면 바로 그친다', async () => {
    const ask = vi.fn(() => Promise.resolve(true)).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockRejectedValueOnce(appError('RATE_LIMITED'));
    render(<Screen ask={ask} />);
    await wait(2 * S);
    expect(state()).toBe('1번 잇는 중');
    await wait(60 * S);
    expect(ask).toHaveBeenCalledTimes(2);
    expect(state()).toBe('2번 그침');
  });

  it('앞 답이 오기 전에는 다음을 묻지 않는다', async () => {
    let answer: (v: boolean) => void = () => undefined;
    const ask = vi.fn(() => new Promise<boolean>((r) => (answer = r)));
    render(<Screen ask={ask} />);
    await wait(30 * S);
    expect(ask).toHaveBeenCalledTimes(1);
    answer(true);
    await wait(3 * S);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('탭이 숨은 동안 0번, 돌아오면 남은 횟수만', async () => {
    const ask = vi.fn(() => Promise.resolve(true));
    render(<Screen ask={ask} />);
    await wait(5 * S);
    expect(ask).toHaveBeenCalledTimes(2);
    setVisible(false);
    await wait(60 * S);
    expect(ask).toHaveBeenCalledTimes(2);
    setVisible(true);
    await wait(60 * S);
    expect(ask).toHaveBeenCalledTimes(5);
  });

  it('resetKey가 바뀌면 새로 세고, 화면을 떠나면 그친다', async () => {
    const ask = vi.fn(() => Promise.resolve(true));
    const { rerender, unmount } = render(<Screen resetKey="a" ask={ask} />);
    await wait(60 * S);
    expect(ask).toHaveBeenCalledTimes(5);
    rerender(<Screen resetKey="b" ask={ask} />);
    expect(state()).toBe('0번 잇는 중');
    await wait(2 * S);
    expect(ask).toHaveBeenCalledTimes(6);
    unmount();
    await wait(60 * S);
    expect(ask).toHaveBeenCalledTimes(6);
  });
});
