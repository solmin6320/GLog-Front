import { type RefObject, useLayoutEffect, useRef } from 'react';

/** 움직이는 중인 표시: 출발한 양 끝(칸을 담은 상자의 왼쪽에서 잰 값). 도중에 다른 칸을 고르면 여기서 지금 보이는 자리를 셈한다 */
type Slide = { anim: Animation; from: number; to: number };

const DURATION = 200;
const CURVE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

/**
 * 고른 표시(막대 · 밑줄 · 칩)를 앞 칸 자리에서 새 칸으로 200ms 동안 옮긴다 (시각규격 38절 2항).
 * 쉴 때의 자리는 고른 칸 안의 CSS(pseudo의 left · right)이고, 고른 칸이 바뀐 그 순간에만 앞 칸 자리에서 출발한다 —
 * 그래서 배지 · 글꼴 · 창 크기로 칸의 자리만 바뀔 때는 따로 막지 않아도 미끄러지지 않는다.
 * 폭이 다른 칸 사이는 늘여 찍지 않고 양 끝을 옮겨 둥근 모서리가 찌그러지지 않는다.
 * 미끄러지지 않는 때: 처음 열 때, 고른 칸이 없다가 생길 때, 숨어 있을 때(767 이하의 헤더 메뉴), 움직임 줄이기.
 *
 * @param boxRef 칸들을 담은 상자
 * @param selected 고른 칸의 선택자 (예: '[aria-current="page"]')
 * @param pseudo 표시를 그린 가상 요소. left · right가 px인 position: absolute여야 한다
 */
export function useSlideMark(boxRef: RefObject<HTMLElement | null>, selected: string, pseudo: '::before' | '::after') {
  const last = useRef<HTMLElement | null>(null);
  const slide = useRef<Slide | null>(null);

  // 의존 목록이 없다: 고른 칸은 DOM에서 읽고, 그대로면 바로 돌아간다
  useLayoutEffect(() => {
    const box = boxRef.current;
    const cur = box?.querySelector<HTMLElement>(selected) ?? null;
    const prev = last.current;
    if (cur === prev) return;
    last.current = cur;

    const running = slide.current;
    const progress = running?.anim.effect?.getComputedTiming().progress; // 끝났으면 null
    running?.anim.cancel(); // 남겨 두면 같은 칸으로 돌아왔을 때 옛 자리가 읽힌다
    slide.current = null;

    if (!box || !prev?.isConnected || !cur || typeof cur.animate !== 'function' || !cur.offsetWidth) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const cs = getComputedStyle(cur, pseudo);
    const left = parseFloat(cs.left);
    const right = parseFloat(cs.right);
    // offsetLeft는 반올림한 값이라 출발 자리가 1px 넘게 어긋난다. 상자와 칸은 함께 스크롤되므로 뺀 값은 스크롤과 상관없다
    const origin = box.getBoundingClientRect().left;
    const was = prev.getBoundingClientRect();
    const now = cur.getBoundingClientRect();
    let from = was.left - origin + left;
    let to = was.right - origin - right;
    if (running && progress != null) {
      from = running.from + (from - running.from) * progress;
      to = running.to + (to - running.to) * progress;
    }
    const anim = cur.animate(
      [
        { left: `${from - (now.left - origin)}px`, right: `${now.right - origin - to}px` },
        { left: `${left}px`, right: `${right}px` },
      ],
      { duration: DURATION, easing: CURVE, pseudoElement: pseudo },
    );
    slide.current = { anim, from, to };
  });
}
