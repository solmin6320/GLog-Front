import { type RefObject, useEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router';
import { markOf, setMark } from './marks';
import { HEADING_ID } from './safeHtml';

/**
 * 레포 안에서 옮길 때의 커서 (흐름문구 41-11): 새로 옮기면 그 화면의 h2로, 뒤로 가면 눌렀던 링크로.
 * 레포에 처음 들어온 때는 옮기지 않는다 — 화면을 옮길 때의 공용 규칙이 없다(41-1 S11). 뒤로 가기로 다시 들어온 때는 눌렀던 줄로 간다.
 */
export function useArrival(box: RefObject<HTMLElement | null>) {
  const { key } = useLocation();
  const type = useNavigationType();
  const firstKey = useRef(key);
  const moved = useRef(false);
  useEffect(() => {
    if (key !== firstKey.current) moved.current = true;
    if (type === 'POP') {
      const href = markOf(key).href;
      const link = href === undefined ? undefined : [...(box.current?.querySelectorAll('a[href]') ?? [])].find((a) => a.getAttribute('href') === href);
      if (link) return (link as HTMLElement).focus({ preventScroll: true });
    }
    // 글 안의 제목으로 이미 옮겼으면(`#제목`) 그대로 둔다
    if (!moved.current || document.activeElement?.id.startsWith(HEADING_ID)) return;
    box.current?.querySelector<HTMLElement>('[data-focus-target]')?.focus({ preventScroll: true });
  }, [box, key, type]);

  /** 누른 링크를 그 방문 기록에 적어 둔다 */
  return (target: EventTarget) => {
    const href = target instanceof Element ? target.closest('a[href]')?.getAttribute('href') : null;
    if (href) setMark(key, { href });
  };
}
