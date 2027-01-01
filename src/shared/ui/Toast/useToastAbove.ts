import { type RefCallback, useCallback } from 'react';

const VAR = '--toast-bottom';
const GAP = 12;

/** 지금 화면에 있는 자리들. 값은 하나라(--toast-bottom) 가장 먼저인 것만 적는다 */
type Place = { el: HTMLElement; rank: number };
let places: Place[] = [];

function write() {
  const root = document.documentElement;
  // 순위가 같으면 나중에 생긴 것
  const top = places.reduce<Place | null>((best, p) => (best && best.rank > p.rank ? best : p), null);
  if (!top) root.style.removeProperty(VAR);
  else root.style.setProperty(VAR, `${Math.round(window.innerHeight - top.el.getBoundingClientRect().top) + GAP}px`);
}

/**
 * 토스트를 이 요소의 윗선에서 12 위에 띄운다 (시각규격 37절 9항). 요소가 있는 동안만이고, 사라지면 지금 자리로 돌아온다.
 *   const dockRef = useToastAbove();
 *   <div ref={dockRef}>{안내 상자}{입력칸}</div>   // 상자가 있으면 상자의 윗선에서 재게 둘을 함께 감싼다
 * 입력칸이 둘이면(대화 + 답글, 37절 14-8) rank가 큰 쪽의 자리만 쓴다. 그것이 사라지면 남은 쪽이 다시 적는다. 답글 칸은 useToastAbove(1).
 * 요소(칸이 늘어남 · 상자가 생김)나 부모(보이는 높이가 바뀜)의 크기, 창 크기가 바뀌면 다시 잰다.
 * 휴대폰 키보드가 열린 때와 창이 열린 때의 자리가 이보다 먼저다(Toast.module.css).
 */
export function useToastAbove(rank = 0): RefCallback<HTMLElement> {
  return useCallback(
    (el) => {
      if (!el) return;
      const mine: Place = { el, rank };
      places = [...places, mine];
      write();
      const ro = new ResizeObserver(write);
      ro.observe(el);
      if (el.parentElement) ro.observe(el.parentElement);
      window.addEventListener('resize', write);
      return () => {
        ro.disconnect();
        window.removeEventListener('resize', write);
        places = places.filter((p) => p !== mine);
        write();
      };
    },
    [rank],
  );
}
