import { type RefObject, useEffect, useState } from 'react';

/** 마지막 조작 뒤 이만큼(ms) 조용하면 손이 쉬고 있다고 본다 */
const CALM_MS = 1000;
const INPUTS = ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'scroll', 'keydown'] as const;
const PRESSABLE = ['a', 'button', 'input', 'select'];

/** 마우스가 누를 것 위에 있거나 커서가 그 안에 있다 — 지금 밀면 누르려던 것이 움직인다 */
function aboutToPress(area: HTMLElement | null): boolean {
  if (!area) return false;
  if (area.contains(document.activeElement)) return true;
  // 터치에서는 누른 뒤에도 :hover가 남아 있다
  if (!window.matchMedia?.('(hover: hover)').matches) return false;
  return area.querySelector(PRESSABLE.map((t) => `${t}:hover`).join(', ')) !== null;
}

/**
 * 아래를 밀어내며 나오는 알림을 언제 넣을지 정한다 — 누르려던 것이 움직이지 않는 것이 먼저다.
 * - 아래 내용(area)이 그려지기 전이나 그려질 때 답이 있으면 바로 함께 그린다.
 * - 이미 그려진 뒤에 답이 오면 손이 1초 쉬고, 마우스와 커서가 아래의 누를 것에 있지 않을 때 넣는다.
 * 한 번 넣은 것은 없어질 때까지 그대로 둔다
 */
export function useCalmInsert(wanted: boolean, drawn: boolean, area: RefObject<HTMLElement | null>): boolean {
  const [shown, setShown] = useState(false);
  const [late, setLate] = useState(false);
  if (wanted && !late && !shown) setShown(true);
  if (!wanted && shown) setShown(false);
  if (drawn && !late) setLate(true);

  const waiting = wanted && !shown;
  useEffect(() => {
    if (!waiting) return;
    let timer = 0;
    const wait = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => (aboutToPress(area.current) ? wait() : setShown(true)), CALM_MS);
    };
    wait();
    for (const type of INPUTS) window.addEventListener(type, wait, { capture: true, passive: true });
    return () => {
      window.clearTimeout(timer);
      for (const type of INPUTS) window.removeEventListener(type, wait, { capture: true });
    };
  }, [waiting, area]);
  return shown;
}
