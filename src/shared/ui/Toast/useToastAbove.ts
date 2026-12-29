import { type RefCallback, useCallback } from 'react';

const VAR = '--toast-bottom';
const GAP = 12;

/**
 * 토스트를 이 요소의 윗선에서 12 위에 띄운다 (시각규격 37절 9항). 요소가 있는 동안만이고, 사라지면 지금 자리로 돌아온다.
 *   const dockRef = useToastAbove();
 *   <div ref={dockRef}>{안내 상자}{입력칸}</div>   // 상자가 있으면 상자의 윗선에서 재게 둘을 함께 감싼다
 * 요소(칸이 늘어남 · 상자가 생김)나 부모(보이는 높이가 바뀜)의 크기, 창 크기가 바뀌면 다시 잰다.
 * 휴대폰 키보드가 열린 때와 창이 열린 때의 자리가 이보다 먼저다(Toast.module.css).
 */
export function useToastAbove(): RefCallback<HTMLElement> {
  return useCallback((el) => {
    if (!el) return;
    const root = document.documentElement;
    const update = () => root.style.setProperty(VAR, `${Math.round(window.innerHeight - el.getBoundingClientRect().top) + GAP}px`);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    if (el.parentElement) ro.observe(el.parentElement);
    window.addEventListener('resize', update);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
      root.style.removeProperty(VAR);
    };
  }, []);
}
