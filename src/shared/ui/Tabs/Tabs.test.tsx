import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, vi } from 'vitest';
import { fakeAnimate } from '@/test/animate';
import { Tabs } from './Tabs';

// 관리자 탭 가로 스크롤 표시 (QA 2026-12-08 U5, design-a visual 10-2절)
const ITEMS = ['대시보드', '경고 복구 · 벌칙', '회원 · 관리자 권한', '면제 관리', '공지 관리', '게시물 관리'].map((label, i) => ({
  to: `/admin/${i}`,
  label,
}));
// 375 실측과 비슷한 배치: 탭 폭 90 · 간격 4, 보이는 폭 328
const LEFT = (i: number) => i * 94;
function layout(view = 328) {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(view);
  vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(LEFT(6));
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(90);
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
    const i = ITEMS.findIndex((t) => t.label === this.textContent);
    return i < 0 ? 0 : LEFT(i);
  });
}
const nav = () => screen.getByRole('navigation', { name: '관리자 메뉴' });
const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Tabs items={ITEMS} ariaLabel="관리자 메뉴" />
    </MemoryRouter>,
  );

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Tabs 넘침', () => {
  it('지금 탭이 오른쪽 밖이면 보이게 스크롤(오른쪽 끝 + 32, 최댓값으로 자름)하고, 넘친 쪽을 표시한다', () => {
    layout();
    renderAt('/admin/4'); // 공지 관리: 376~466
    expect(nav().scrollLeft).toBe(466 - 328 + 32);
    expect(nav()).toHaveAttribute('data-more', 'both');
  });

  it('마지막 탭이면 끝까지 밀고 왼쪽만 표시', () => {
    layout();
    renderAt('/admin/5');
    expect(nav().scrollLeft).toBe(LEFT(6) - 328);
    expect(nav()).toHaveAttribute('data-more', 'left');
  });

  it('첫 탭이면 0, 오른쪽만 표시', () => {
    layout();
    renderAt('/admin/0');
    expect(nav().scrollLeft).toBe(0);
    expect(nav()).toHaveAttribute('data-more', 'right');
  });

  // 폭 390 /admin/exemptions: 화면 안에는 들지만 오른쪽 20이 흐림 32에 들어갔다 (시각규격 10-2절 U5)
  it('지금 탭이 화면 안이어도 오른쪽 흐림에 걸치면 흐림 밖으로 민다', () => {
    layout(386); // 면제 관리: 282~372, 흐림 354~386
    renderAt('/admin/3');
    expect(nav().scrollLeft).toBe(372 - 386 + 32);
  });

  it('오른쪽 흐림에 닿지 않으면 밀지 않는다', () => {
    layout(404); // 흐림 372~404
    renderAt('/admin/3');
    expect(nav().scrollLeft).toBe(0);
  });

  it('왼쪽 흐림에 걸친 탭으로 가면 흐림 밖으로 민다', async () => {
    layout();
    renderAt('/admin/5');
    expect(nav().scrollLeft).toBe(LEFT(6) - 328); // 236
    fireEvent.click(screen.getByRole('link', { name: '면제 관리' })); // 282: 왼쪽 흐림 236~268 밖
    expect(nav().scrollLeft).toBe(236);
    nav().scrollLeft = 260;
    fireEvent.scroll(nav());
    fireEvent.click(screen.getByRole('link', { name: '회원 · 관리자 권한' })); // 188
    expect(nav().scrollLeft).toBe(188 - 32);
  });

  it('첫 탭 · 끝 탭에서는 흐림이 없는 쪽이라 끝까지 붙는다', () => {
    layout();
    renderAt('/admin/5');
    expect(nav().scrollLeft).toBe(236);
    fireEvent.click(screen.getByRole('link', { name: '대시보드' }));
    expect(nav().scrollLeft).toBe(0);
    expect(nav()).toHaveAttribute('data-more', 'right');
    fireEvent.click(screen.getByRole('link', { name: '게시물 관리' }));
    expect(nav().scrollLeft).toBe(236);
    expect(nav()).toHaveAttribute('data-more', 'left');
  });

  it('탭을 고르면 스크롤은 바로 밀리고 새 탭의 밑줄만 미끄러져 온다. 배지가 늦게 와도 움직이지 않는다 (시각규격 38절 2항)', () => {
    layout();
    const { calls, restore } = fakeAnimate();
    const ui = (count?: number) => (
      <MemoryRouter initialEntries={['/admin/0']}>
        <Tabs items={ITEMS.map((t, i) => (i === 1 ? { ...t, count } : t))} ariaLabel="관리자 메뉴" />
      </MemoryRouter>
    );
    const { rerender } = render(ui());
    rerender(ui(3));
    expect(calls).toHaveLength(0);
    const last = screen.getByRole('link', { name: '게시물 관리' });
    fireEvent.click(last);
    expect(nav().scrollLeft).toBe(LEFT(6) - 328);
    expect(calls.map((c) => [c.el, c.options.pseudoElement])).toEqual([[last, '::after']]);
    restore();
  });

  it('넘치지 않으면 표시가 없다', () => {
    renderAt('/admin/0');
    expect(nav()).not.toHaveAttribute('data-more');
  });
});

// 숫자 배지는 탭보다 늦게 온다 — 탭 줄이 52 늘어나 끝 탭이 화면 밖으로 밀렸다 (시각규격 27절 4항)
describe('Tabs 숫자 배지가 늦게 올 때', () => {
  const WIDE = 52;
  type Item = { to: string; label: string; count?: number };
  let view = 328;
  /** 탭마다 더하는 폭 — 웹 글꼴이 오기 전의 글자는 폭이 다르다 */
  let font = 0;
  let resized: () => void = () => undefined;
  /** 배지가 붙은 탭은 52 넓다. 브라우저처럼 scrollLeft는 끝을 넘지 못하고, 넘으면 잘린 채 남는다 */
  function liveLayout() {
    view = 328;
    font = 0;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(cb: () => void) {
          resized = cb;
        }
        observe() {}
        disconnect() {}
      },
    );
    const widthOf = (li: Element) => 90 + font + (li.querySelector('[aria-hidden="true"]') ? WIDE : 0);
    const rows = () => [...document.querySelectorAll('nav li')];
    const total = () => rows().reduce((sum, li) => sum + widthOf(li) + 4, 0);
    let left = 0;
    const clamp = (v: number) => Math.max(0, Math.min(v, total() - view));
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => view);
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(total);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      return this.parentElement ? widthOf(this.parentElement) : 0;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
      const all = rows();
      return all.slice(0, all.indexOf(this.parentElement!)).reduce((sum, li) => sum + widthOf(li) + 4, 0);
    });
    vi.spyOn(Element.prototype, 'scrollLeft', 'get').mockImplementation(() => (left = clamp(left)));
    vi.spyOn(Element.prototype, 'scrollLeft', 'set').mockImplementation((v) => {
      left = clamp(v);
    });
  }
  const withCount = (count?: number): Item[] => ITEMS.map((t, i) => (i === 1 ? { ...t, count } : t));
  const ui = (items: Item[]) => (
    <MemoryRouter initialEntries={['/admin/5']}>
      <Tabs items={items} ariaLabel="관리자 메뉴" />
    </MemoryRouter>
  );
  const END = LEFT(6) - 328;
  /** 사람이 손으로 민다 — 브라우저는 자리가 바뀌면 scroll을 알린다 */
  const push = (left: number) => {
    nav().scrollLeft = left;
    fireEvent.scroll(nav());
  };

  it('배지가 와서 줄이 늘어나도 끝 탭이 온전히 보인다', () => {
    liveLayout();
    const { rerender } = render(ui(withCount()));
    expect(nav().scrollLeft).toBe(END);
    rerender(ui(withCount(3)));
    expect(nav().scrollLeft).toBe(END + WIDE);
    expect(nav()).toHaveAttribute('data-more', 'left');
  });

  it('배지가 없어졌다가 다시 와도 맞춘다', () => {
    liveLayout();
    const { rerender } = render(ui(withCount(3)));
    rerender(ui(withCount(0)));
    expect(nav().scrollLeft).toBe(END);
    rerender(ui(withCount(1)));
    expect(nav().scrollLeft).toBe(END + WIDE);
  });

  it('화면이 넓어졌다 좁아져 자리가 잘린 뒤에도 맞춘다', () => {
    liveLayout();
    const { rerender } = render(ui(withCount()));
    for (view of [400, 328]) window.dispatchEvent(new Event('resize'));
    expect(nav().scrollLeft).toBe(END - 72);
    rerender(ui(withCount(3)));
    expect(nav().scrollLeft).toBe(END + WIDE);
  });

  // 실측 375: 192에 맞춘 뒤 글꼴이 와서 190으로 당겨지고, 배지가 오면 끝 탭이 52만큼 잘렸다
  it.each([5, -5])('웹 글꼴이 늦게 와서 줄 폭이 바뀐 뒤(탭마다 %i) 배지가 와도 맞춘다', (before) => {
    liveLayout();
    font = before;
    const { rerender } = render(ui(withCount()));
    expect(nav().scrollLeft).toBe(END + before * 6);
    font = 0;
    resized();
    expect(nav().scrollLeft).toBe(END);
    rerender(ui(withCount(3)));
    expect(nav().scrollLeft).toBe(END + WIDE);
  });

  it('글꼴로 줄이 짧아진 것을 알기 전에 배지가 와도 맞춘다', () => {
    liveLayout();
    font = 5;
    const { rerender } = render(ui(withCount()));
    font = 0;
    // 브라우저가 당긴 자리를 알리는 scroll이 먼저 와도 사람이 민 것으로 보지 않는다
    expect(nav().scrollLeft).toBe(END);
    fireEvent.scroll(nav());
    rerender(ui(withCount(3)));
    expect(nav().scrollLeft).toBe(END + WIDE);
  });

  it('사람이 손으로 민 자리는 글꼴이 와도 되돌리지 않는다', () => {
    liveLayout();
    font = 5;
    const { rerender } = render(ui(withCount()));
    push(40);
    font = 0;
    resized();
    rerender(ui(withCount(3)));
    expect(nav().scrollLeft).toBe(40);
  });

  it('사람이 손으로 민 자리는 배지가 와도 되돌리지 않는다. 넘친 쪽 표시만 다시 잰다', () => {
    liveLayout();
    const { rerender } = render(ui(withCount()));
    push(0);
    rerender(ui(withCount(3)));
    expect(nav().scrollLeft).toBe(0);
    expect(nav()).toHaveAttribute('data-more', 'right');
  });

  it('숫자가 그대로면 다시 그려도 자리를 건드리지 않는다', () => {
    liveLayout();
    const { rerender } = render(ui(withCount(3)));
    push(40);
    rerender(ui(withCount(3)));
    expect(nav().scrollLeft).toBe(40);
  });
});
