import { useLayoutEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router';
import { cx } from '../cx';
import { VisuallyHidden } from '../VisuallyHidden';
import styles from './Tabs.module.css';

/** 넘친 쪽 가장자리를 흐리게 하는 폭이자, 지금 탭을 화면 안으로 들일 때 둘 여백 (design-a visual 10-2절) */
const EDGE = 32;

/** 넘친 쪽: 왼쪽 · 오른쪽 · 양쪽. 넘치지 않으면 없음 */
function markOverflow(nav: HTMLElement) {
  const left = nav.scrollLeft > 0;
  const right = nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 1;
  const more = left && right ? 'both' : left ? 'left' : right ? 'right' : null;
  if (more) nav.dataset.more = more;
  else delete nav.dataset.more;
}

/**
 * 경로 기반 가로 탭(.atabs). 현재 탭은 NavLink가 aria-current="page"를 붙인다. count > 0이면 빨간 원 배지.
 * 좁은 화면에서 탭이 넘치면 가로로 밀리고, 넘친 쪽 32px을 흐리게 해 더 있다는 것을 보인다.
 * 처음 그릴 때와 경로가 바뀔 때 지금 탭이 보이게 바로(움직임 없이) 스크롤한다 (QA 2026-12-08 U5).
 */
export function Tabs({ items, ariaLabel }: { items: { to: string; label: string; count?: number | null; end?: boolean }[]; ariaLabel: string }) {
  const navRef = useRef<HTMLElement>(null);
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const current = nav.querySelector<HTMLElement>('[aria-current="page"]');
    if (current) {
      const max = nav.scrollWidth - nav.clientWidth;
      let next = nav.scrollLeft;
      if (current.offsetLeft + current.offsetWidth > nav.scrollLeft + nav.clientWidth) next = current.offsetLeft + current.offsetWidth - nav.clientWidth + EDGE;
      else if (current.offsetLeft < nav.scrollLeft) next = current.offsetLeft - EDGE;
      nav.scrollLeft = Math.max(0, Math.min(max, next));
    }
    markOverflow(nav);
  }, [pathname]);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const update = () => markOverflow(nav);
    nav.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      nav.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  return (
    <div className={styles.wrap}>
      <nav ref={navRef} aria-label={ariaLabel} className={styles.nav}>
        <ul className={styles.list}>
          {items.map((it) => (
            <li key={it.to}>
              <NavLink to={it.to} end={it.end} className={({ isActive }) => cx(styles.tab, isActive && styles.active)}>
                {it.label}
                {it.count != null && it.count > 0 ? (
                  <>
                    <span className={styles.count} aria-hidden="true">
                      {it.count}
                    </span>
                    <VisuallyHidden>{` ${it.count}건`}</VisuallyHidden>
                  </>
                ) : null}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
