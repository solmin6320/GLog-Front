import { useLayoutEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router';
import { cx } from '../cx';
import { VisuallyHidden } from '../VisuallyHidden';
import styles from './Tabs.module.css';

/** 넘친 쪽 가장자리를 흐리게 하는 폭이자, 지금 탭을 화면 안으로 들일 때 둘 여백 (design-a visual 10-2절) */
const EDGE = 32;

const maxScroll = (nav: HTMLElement) => Math.max(0, nav.scrollWidth - nav.clientWidth);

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
 * 숫자 배지는 나중에 와서 탭 줄이 늘어나므로 글자 · 숫자가 바뀔 때도 다시 맞춘다 (시각규격 27절 4항).
 * 단, 그사이 사람이 손으로 민 자리는 되돌리지 않는다.
 */
export function Tabs({ items, ariaLabel }: { items: { to: string; label: string; count?: number | null; end?: boolean }[]; ariaLabel: string }) {
  const navRef = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  const labels = items.map((it) => `${it.label} ${it.count ?? ''}`).join('|');
  /** 마지막으로 맞춘 경로와 자리. 스크롤이 그 자리에 없으면 사람이 민 것이다 */
  const aligned = useRef<{ pathname: string; left: number } | null>(null);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const last = aligned.current;
    // 줄이 짧아지면 브라우저가 스크롤을 끝까지만 남긴다 — 그것은 사람이 민 것이 아니다
    if (last?.pathname === pathname && Math.abs(nav.scrollLeft - Math.min(last.left, maxScroll(nav))) > 1) {
      markOverflow(nav);
      return;
    }
    const current = nav.querySelector<HTMLElement>('[aria-current="page"]');
    if (current) {
      let next = nav.scrollLeft;
      if (current.offsetLeft + current.offsetWidth > nav.scrollLeft + nav.clientWidth) next = current.offsetLeft + current.offsetWidth - nav.clientWidth + EDGE;
      else if (current.offsetLeft < nav.scrollLeft) next = current.offsetLeft - EDGE;
      nav.scrollLeft = Math.max(0, Math.min(maxScroll(nav), next));
    }
    aligned.current = { pathname, left: nav.scrollLeft };
    markOverflow(nav);
  }, [pathname, labels]);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const update = () => markOverflow(nav);
    const onResize = () => {
      // 화면이 넓어져 잘린 자리도 우리가 맞춘 자리로 친다
      if (aligned.current) aligned.current.left = Math.min(aligned.current.left, maxScroll(nav));
      update();
    };
    nav.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', onResize);
    return () => {
      nav.removeEventListener('scroll', update);
      window.removeEventListener('resize', onResize);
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
