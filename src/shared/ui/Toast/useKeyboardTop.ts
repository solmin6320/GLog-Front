import { useLayoutEffect, useState } from 'react';

/** 화면 키보드로 본다: 배율 1에서 보이는 높이가 이만큼 넘게 줄었을 때 (시각규격 29절 4항) */
const KEYBOARD_MIN = 150;
const GAP = 12;
/** 하단 탭이 있는 폭 (Toast.module.css와 같은 경계) */
const NARROW = '(max-width: 767px)';

function measure(): number | null {
  const v = window.visualViewport;
  if (!v || !window.matchMedia(NARROW).matches) return null;
  const open = v.scale === 1 && window.innerHeight - v.height > KEYBOARD_MIN;
  return open ? Math.round(v.offsetTop + GAP) : null;
}

/**
 * 휴대폰 키보드가 열려 있으면 토스트를 띄울 top(보이는 곳의 위에서 12), 아니면 null(CSS의 아래 자리 그대로).
 * 아래에 두면 키보드 뒤에 가려 못 본다. 토스트가 떠 있는 동안만 재고, 그사이 키보드가 닫히면 아래로 돌아온다.
 */
export function useKeyboardTop(active: boolean): number | null {
  const [top, setTop] = useState<number | null>(null);
  // 아래에 한 번 그렸다가 옮기지 않게 그리기 전에 잰다
  useLayoutEffect(() => {
    const v = window.visualViewport;
    if (!active || !v) return;
    const update = () => setTop(measure());
    update();
    v.addEventListener('resize', update);
    v.addEventListener('scroll', update);
    return () => {
      v.removeEventListener('resize', update);
      v.removeEventListener('scroll', update);
    };
  }, [active]);
  return active ? top : null;
}
