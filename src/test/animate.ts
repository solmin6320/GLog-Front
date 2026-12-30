import { vi } from 'vitest';

export type FakeAnimation = { el: Element; frames: Keyframe[]; options: KeyframeAnimationOptions; progress: number | null; cancel: () => void };

/**
 * jsdom에 없는 Element.animate를 끼우고 부른 것을 모은다. progress를 바꿔 '움직이는 도중'을 만든다. 끝나면 restore를 부른다.
 * 가상 요소의 모양은 jsdom이 계산하지 못해 쉬는 자리를 inset으로 답한다
 */
export function fakeAnimate(inset = 0): { calls: FakeAnimation[]; restore: () => void } {
  const calls: FakeAnimation[] = [];
  const realStyle = window.getComputedStyle;
  window.getComputedStyle = (el, pseudo) => (pseudo ? ({ left: `${inset}px`, right: `${inset}px` } as CSSStyleDeclaration) : realStyle.call(window, el));
  Element.prototype.animate = function animate(this: Element, frames, options) {
    const call: FakeAnimation = { el: this, frames: frames as Keyframe[], options: options as KeyframeAnimationOptions, progress: 0, cancel: vi.fn() };
    calls.push(call);
    return { effect: { getComputedTiming: () => ({ progress: call.progress }) }, cancel: call.cancel } as unknown as Animation;
  };
  return {
    calls,
    restore: () => {
      window.getComputedStyle = realStyle;
      delete (Element.prototype as Partial<Element>).animate;
    },
  };
}
