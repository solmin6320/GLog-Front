/**
 * 화면에 보이는 높이 (시각규격 29절 4항 · 37절 12항). 화면 키보드는 `100dvh`를 줄이지 않아 `visualViewport`로만 안다.
 */
import { useLayoutEffect } from 'react';

/** 화면 키보드로 본다: 배율 1에서 보이는 높이가 이만큼 넘게 줄었을 때 (시각규격 29절 4항) */
const KEYBOARD_MIN = 150;
/** 이보다 낮으면 768 이상에서 채팅의 여백 · 줄 높이를 줄인다 */
const LOW = 480;
/** 키보드가 열렸고 이보다 낮으면 사이트 헤더를 숨긴다 */
const TINY = 360;

export function isKeyboardOpen(v: VisualViewport): boolean {
  return v.scale === 1 && window.innerHeight - v.height > KEYBOARD_MIN;
}

/**
 * 창 높이에 맞춘 화면(팀 채팅)이 부른다. 떠 있는 동안 `documentElement`에 아래를 적고, 떠날 때 지운다.
 *   --vvh           보이는 높이. 앱 틀(AppLayout)이 이 높이로 선다. 키보드가 열리면 입력칸이 바로 그 위에 온다
 *   data-view-low   보이는 높이 480 미만. `:global(html[data-view-low]) .head { … }`. 채팅의 여백은 768 이상에서만, 붙인 것의 한 줄은 모든 폭에서 본다
 *   data-view-tiny  키보드가 열렸고 360 미만. 사이트 헤더를 숨긴다(AppLayout이 한다)
 * 확대한 동안(배율 ≠ 1)은 마지막 값을 둔다. `visualViewport`가 없으면 아무것도 적지 않는다 — 높이는 100dvh다.
 */
export function useVisibleHeight(): void {
  useLayoutEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const root = document.documentElement;
    const update = () => {
      if (v.scale !== 1) return;
      root.style.setProperty('--vvh', `${v.height}px`);
      root.toggleAttribute('data-view-low', v.height < LOW);
      root.toggleAttribute('data-view-tiny', isKeyboardOpen(v) && v.height < TINY);
    };
    update();
    v.addEventListener('resize', update);
    return () => {
      v.removeEventListener('resize', update);
      root.style.removeProperty('--vvh');
      root.removeAttribute('data-view-low');
      root.removeAttribute('data-view-tiny');
    };
  }, []);
}
