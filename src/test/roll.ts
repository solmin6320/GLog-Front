/**
 * 숫자 굴러가기(시각규격 38절 3항)의 테스트 도구. jsdom에는 Element.animate가 없어 평소 테스트에서는 숫자가 바로 바뀐다.
 * stubAnimations를 부른 테스트에서만 굴러가고, 시간은 흐르지 않는다 — progress를 정하거나 finish를 부른다.
 */
import { onTestFinished } from 'vitest';

type Played = { keyframes: Keyframe[]; timing: KeyframeAnimationOptions; progress: number | null; cancelled: boolean; finish: () => void };

export function stubAnimations(): Played[] {
  const played: Played[] = [];
  const proto = Element.prototype as { animate?: Element['animate'] };
  const real = proto.animate;
  proto.animate = function animate(keyframes, timing) {
    const it: Played = {
      keyframes: keyframes as Keyframe[],
      timing: timing as KeyframeAnimationOptions,
      progress: 0,
      cancelled: false,
      finish: () => {
        it.progress = null;
        animation.onfinish?.();
      },
    };
    const animation = {
      onfinish: null as (() => void) | null,
      effect: { getComputedTiming: () => ({ progress: it.progress }) },
      cancel: () => {
        it.cancelled = true;
        it.progress = null;
      },
    };
    played.push(it);
    return animation as unknown as Animation;
  };
  onTestFinished(() => {
    if (real) proto.animate = real;
    else delete proto.animate;
  });
  return played;
}

/** 굴러가는 줄에 늘어선 수. 구르지 않으면 null */
export const rolling = (root: ParentNode): string | null => {
  const strip = root.querySelector('.reel > .strip');
  return strip && Array.from(strip.children, (e) => e.textContent).join(' ');
};
