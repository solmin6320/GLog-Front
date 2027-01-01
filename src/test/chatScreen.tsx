/**
 * 채팅 화면(CT-01)의 테스트 도구. 실제 라우트를 띄우고 네트워크 · 웹소켓 · 브라우저의 자리 재기만 가짜다. 시계는 모두 가짜다.
 * jsdom은 자리를 재지 않으므로 메시지 목록의 줄 높이 · 칸 높이를 여기서 정한다(줄 40, 날짜 · 새 메시지 줄 30, 위 줄 40).
 */
import { act, screen, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { vi } from 'vitest';
import { quiet, settle } from './grassLive';
import { renderRoute, type RenderRouteOptions } from './render';

/** 기기의 폭과 누르는 방식. 화면이 쓰는 미디어 조건만 답한다 */
export function setDevice({ width = 1280, touch = false, reduced = true }: { width?: number; touch?: boolean; reduced?: boolean } = {}) {
  vi.spyOn(window, 'matchMedia').mockImplementation(
    (query) =>
      ({
        matches: query.includes('pointer: coarse')
          ? touch
          : query.includes('prefers-reduced-motion')
            ? reduced
            : query.includes('max-width')
              ? width <= Number(/max-width:\s*([\d.]+)px/.exec(query)![1])
              : query.includes('min-width')
                ? width >= Number(/min-width:\s*([\d.]+)px/.exec(query)![1])
                : query.includes('hover: hover') && !touch,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
}

export const scroller = () => document.querySelector<HTMLElement>('.room:not(.thread) .scroll')!;
/** 답글 칸의 목록 */
export const threadScroller = () => document.querySelector<HTMLElement>('.thread .scroll')!;
const BLOCKS = '.more, .moreBelow, .day, .fresh, .count, .none, .msg';
const heightOf = (el: Element) => (el.matches('.day, .fresh, .count') ? 30 : 40);
const blocksIn = (el: Element) => Array.from(el.querySelectorAll(BLOCKS));

/** 메시지 목록에 높이를 준다. view를 바꾸면 칸이 낮아지거나 높아진 것이다. extra는 폭이 좁아져 늘어난 줄의 높이 */
export function fakeLayout(view = 400) {
  const layout = { view, extra: (_el: Element) => 0, resized: () => undefined as void };
  const tall = (el: Element) => heightOf(el) + layout.extra(el);
  const tops = new WeakMap<Element, number>();
  const list = (el: Element) => el.matches('.scroll');
  const full = (el: Element) => blocksIn(el).reduce((n, b) => n + tall(b), 0);
  const own = (name: 'scrollHeight' | 'clientHeight', get: (el: Element) => number) => {
    const was = Object.getOwnPropertyDescriptor(Element.prototype, name)!;
    vi.spyOn(Element.prototype, name, 'get').mockImplementation(function (this: Element) {
      return list(this) ? get(this) : (was.get!.call(this) as number);
    });
  };
  own('clientHeight', () => layout.view);
  own('scrollHeight', (el) => Math.max(full(el), layout.view));
  const maxOf = (el: Element) => Math.max(0, full(el) - layout.view);
  vi.spyOn(Element.prototype, 'scrollTop', 'get').mockImplementation(function (this: Element) {
    return Math.min(tops.get(this) ?? 0, list(this) ? maxOf(this) : 0);
  });
  vi.spyOn(Element.prototype, 'scrollTop', 'set').mockImplementation(function (this: Element, to: number) {
    tops.set(this, Math.max(0, Math.min(to, list(this) ? maxOf(this) : 0)));
  });
  const rect = Element.prototype.getBoundingClientRect;
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (list(this)) return new DOMRect(0, 0, 600, layout.view);
    const box = this.closest('.scroll');
    if (!box || !this.matches(BLOCKS)) return rect.call(this);
    // 대화는 아래에, 답글은 위에 붙는다
    let top = box.closest('.thread') ? 0 : Math.max(0, layout.view - full(box));
    for (const b of blocksIn(box)) {
      if (b === this) break;
      top += tall(b);
    }
    return new DOMRect(0, top - box.scrollTop, 600, tall(this));
  });
  // 크기가 바뀐 것을 알리는 때를 테스트가 정한다
  const watchers = new Set<() => void>();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private readonly cb: () => void;
      constructor(cb: () => void) {
        this.cb = () => cb();
      }
      observe() {
        watchers.add(this.cb);
      }
      unobserve() {}
      disconnect() {
        watchers.delete(this.cb);
      }
    },
  );
  layout.resized = () => act(() => watchers.forEach((w) => w()));
  return layout;
}

/** 회원이 스크롤을 옮긴다 */
export const scrollTo = (top: number, el = scroller()) =>
  act(() => {
    el.dispatchEvent(new Event('wheel'));
    el.scrollTop = top;
    el.dispatchEvent(new Event('scroll'));
  });

export type ChatScreenProbe = Omit<ReturnType<typeof renderRoute>, 'user'> & { user: UserEvent };

/** 주소를 연다. user는 기다리지 않는 것이라 가짜 시계에서도 쓴다 */
export async function openChatScreen(path: string, o: RenderRouteOptions = {}): Promise<ChatScreenProbe> {
  // Testing Library가 가짜 시계를 알아보는 이름. 없으면 user-event가 끝나지 않는다
  vi.stubGlobal('jest', { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) });
  const r = renderRoute(path, { ...o, fakeTimers: true });
  return { ...r, user: userEvent.setup({ delay: null }) };
}

export const replyField = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: /에 달 답글$/ });
export const field = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: /에 보낼 메시지$/ });
/** 대화까지 그려질 때를 기다린다 */
export async function openRoom(path = '/teams/1/chat/11', o: RenderRouteOptions = {}): Promise<ChatScreenProbe> {
  const r = await openChatScreen(path, o);
  await settle(() => void field());
  await quiet();
  return r;
}

export const button = (name: string | RegExp) => screen.getByRole('button', { name });
export const heading = (name: string | RegExp) => screen.getByRole('heading', { name });
/** 메시지 목록에 보이는 줄의 글 */
export const lines = (el: Element = scroller()) => blocksIn(el).map((b) => (b.matches('.msg') ? (b.querySelector('.text, .goneText')?.textContent ?? '(수정 중)') : b.textContent));
export const rowOf = (text: string) => screen.getByText(text, { selector: '.text' }).closest('li')!;
export const inRow = (text: string) => within(rowOf(text));
export const said = () => document.querySelector('[data-chat] > [aria-live="polite"]')?.textContent;
