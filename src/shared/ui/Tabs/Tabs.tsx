import { useLayoutEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router';
import { cx } from '../cx';
import { useSlideMark } from '../useSlideMark';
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
 * 마지막으로 맞춘 경로 · 자리(left)와 그때 밀 수 있던 끝(max). moved = 그 뒤 사람이 손으로 밀었다.
 * 글꼴 · 배지가 와서 줄이 짧아지면 브라우저도 스크롤을 당긴다. 자리만 보면 사람이 민 것과 가를 수 없어 줄 길이(max)가 그대로일 때 움직인 것만 센다
 */
type Aligned = { pathname: string; left: number; max: number; moved: boolean };

/** 지금 탭이 흐림 밖에 온전히 보이게 민다 (시각규격 10-2절 U5). 같은 경로에서 사람이 손으로 민 자리면 그대로 둔다. 맞춘 자리를 돌려준다 */
function alignCurrent(nav: HTMLElement, pathname: string, last: Aligned | null): Aligned | null {
  if (last?.pathname === pathname && last.moved) {
    markOverflow(nav);
    return last;
  }
  const current = nav.querySelector<HTMLElement>('[aria-current="page"]');
  if (current) {
    const left = nav.scrollLeft;
    const max = maxScroll(nav);
    // 온전히 보이는 자리 = 흐림 밖. 끝까지 밀린 쪽에는 흐림이 없어 빼지 않는다 (markOverflow와 같은 조건)
    const shownFrom = left + (left > 0 ? EDGE : 0);
    const shownTo = left + nav.clientWidth - (left < max - 1 ? EDGE : 0);
    let next = left;
    if (current.offsetLeft + current.offsetWidth > shownTo) next = current.offsetLeft + current.offsetWidth - nav.clientWidth + EDGE;
    else if (current.offsetLeft < shownFrom) next = current.offsetLeft - EDGE;
    nav.scrollLeft = Math.max(0, Math.min(max, next));
  }
  markOverflow(nav);
  return { pathname, left: nav.scrollLeft, max: maxScroll(nav), moved: false };
}

/**
 * 경로 기반 가로 탭(.atabs). 현재 탭은 NavLink가 aria-current="page"를 붙인다. count > 0이면 빨간 원 배지.
 * 좁은 화면에서 탭이 넘치면 가로로 밀리고, 넘친 쪽 32px을 흐리게 해 더 있다는 것을 보인다.
 * 처음 그릴 때와 경로가 바뀔 때 지금 탭이 보이게 바로(움직임 없이) 스크롤한다 (QA 2026-12-08 U5).
 * 숫자 배지는 나중에 와서 탭 줄이 늘어나므로 글자 · 숫자가 바뀔 때도 다시 맞춘다 (시각규격 27절 4항).
 * 웹 글꼴이 늦게 와서 글자 폭이 바뀔 때도 같다.
 * 단, 그사이 사람이 손으로 민 자리는 되돌리지 않는다.
 * 지금 탭의 밑줄은 앞 탭에서 미끄러져 온다 — 스크롤은 바로 밀리고 밑줄만 그 안에서 움직인다 (시각규격 38절 2항).
 */
export function Tabs({ items, ariaLabel }: { items: { to: string; label: string; count?: number | null; end?: boolean }[]; ariaLabel: string }) {
  const navRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const { pathname } = useLocation();
  const labels = items.map((it) => `${it.label} ${it.count ?? ''}`).join('|');
  const aligned = useRef<Aligned | null>(null);

  useLayoutEffect(() => {
    if (navRef.current) aligned.current = alignCurrent(navRef.current, pathname, aligned.current);
  }, [pathname, labels]);

  useSlideMark(listRef, '[aria-current="page"]', '::after');

  useLayoutEffect(() => {
    const nav = navRef.current;
    const list = listRef.current;
    if (!nav || !list) return;
    const onScroll = () => {
      const last = aligned.current;
      if (last && maxScroll(nav) === last.max) last.moved = Math.abs(nav.scrollLeft - last.left) > 1;
      markOverflow(nav);
    };
    const onResize = () => {
      // 화면이 넓어져 잘린 자리도 우리가 맞춘 자리로 친다
      if (aligned.current && !aligned.current.moved) Object.assign(aligned.current, { left: nav.scrollLeft, max: maxScroll(nav) });
      markOverflow(nav);
    };
    nav.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    // 글꼴이 와서 줄 폭이 바뀌어도 다시 그려지지 않는다 — 폭을 지켜보다가 맞춘다
    const ro = new ResizeObserver(() => {
      if (aligned.current) aligned.current = alignCurrent(nav, aligned.current.pathname, aligned.current);
    });
    ro.observe(list);
    return () => {
      ro.disconnect();
      nav.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <div className={styles.wrap}>
      <nav ref={navRef} aria-label={ariaLabel} className={styles.nav}>
        <ul ref={listRef} className={styles.list}>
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
