import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { useQuery } from '@apollo/client/react';
import { Link, useLocation } from 'react-router';
import { useIsAdmin, useViewer } from '@/session';
import { Icon, IconButton, lockScroll, Logo } from '@/shared/ui';
import { AdminLayoutCountsQuery } from '../api';
import { badgeDescription, DRAWER_GROUPS, type DrawerBadgeKey } from './drawerNav';
import { useLeafLabel } from './useLeafLabel';
import { useDrawerActive } from './usePostScope';
import s from './Drawer.module.css';

export const DRAWER_ID = 'app-drawer';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

type Props = { open: boolean; onClose: () => void };

/**
 * ☰를 두 번 이어 누르면 둘째 누르기는 판과 바탕이 삼킨다 (시각규격 38절 4항).
 * 삼키지 않으면 바탕에 떨어져 열리자마자 닫히거나, 로고 링크에 떨어져 홈으로 간다.
 */
const swallowRepeat = (e: MouseEvent) => {
  if (e.detail < 2) return;
  e.preventDefault();
  e.stopPropagation();
};
/** 둘째 누르기가 누를 수 없는 자리에 떨어져도 초점이 [메뉴 닫기]에 남게 */
const keepFocus = (e: MouseEvent) => {
  if (e.detail > 1) e.preventDefault();
};

/**
 * 전체 메뉴 (W-03 + 관리자 그룹, M-09). 왼쪽 오버레이 · 모든 폭에서 같은 동작.
 * 왼쪽에서 미끄러져 나오고 들어간다 (시각규격 38절 4항). 닫히는 판은 움직임이 끝날 때까지만 DOM에 남는다.
 */
export function Drawer({ open, onClose }: Props) {
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  if (!open && !shown) return null;
  return <DrawerPanel open={open} onClose={onClose} onGone={() => setShown(false)} />;
}

function DrawerPanel({ open, onClose, onGone }: Props & { /** 닫는 움직임이 끝났다 */ onGone: () => void }) {
  const viewer = useViewer();
  const isAdmin = useIsAdmin();
  const { pathname, search } = useLocation();
  const panelRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const descId = useId();

  const { data } = useQuery(AdminLayoutCountsQuery, { skip: !isAdmin });
  const summary = data?.adminDashboardSummary;
  const counts: Record<DrawerBadgeKey, number> = {
    invitations: viewer.pendingInvitationCount,
    penaltyTargets: summary?.penaltyTargetCount ?? 0,
    pendingExemptions: summary?.pendingExemptionRequestCount ?? 0,
  };

  const active = useDrawerActive(pathname, search);
  const groups = DRAWER_GROUPS.filter((g) => !g.adminOnly || isAdmin);
  const activeGroup = groups.find((g) => g.key === active?.group);
  // 글쓰기 · 글 상세 · 글 수정 · 공지 상세는 소메뉴 대신 화면 이름 (이름을 아직 모르면 대메뉴까지만)
  const leaf = useLeafLabel(pathname);
  const here = activeGroup
    ? {
        group: activeGroup.label,
        item: leaf !== null ? leaf || null : (activeGroup.items.find((i) => i.key === active?.item)?.label ?? null),
      }
    : null;

  // 열기 전 포커스(☰). 처음 연 순간에 한 번만 잡는다 — effect가 다시 돌 때(StrictMode 재실행 등) 다시 잡으면
  // 그때는 포커스가 이미 [메뉴 닫기]에 있어(☰는 헤더 inert라 돌아가지 못한다) 닫을 때 사라지는 버튼으로 돌려보낸다 (QA 12-09 M9-1)
  const returnFocusRef = useRef<HTMLElement | null>(null);

  const goneRef = useRef(onGone);
  useEffect(() => {
    goneRef.current = onGone;
  });

  // 여닫는 움직임. className은 React가 바꾸지 않는 고정 값이라 .in은 여기서만 붙이고 뗀다
  useLayoutEffect(() => {
    const parts = [panelRef.current!, scrimRef.current!];
    if (open) {
      parts[0]!.getBoundingClientRect(); // 숨은 자리를 한 번 그려야 거기서 출발한다
      parts.forEach((el) => el.classList.add(s.in!));
      return;
    }
    parts.forEach((el) => el.classList.remove(s.in!));
    // 끝은 시간이 아니라 움직임으로 안다 — 여는 도중에 되돌리면 브라우저가 길이를 줄인다. 움직임 줄이기 · jsdom은 빈 목록이라 바로 뺀다
    const moves = parts.flatMap((el) => el.getAnimations?.() ?? []);
    if (moves.length === 0) {
      goneRef.current();
      return;
    }
    let reopened = false;
    void Promise.allSettled(moves.map((m) => m.finished)).then(() => {
      if (!reopened) goneRef.current();
    });
    return () => {
      reopened = true;
    };
  }, [open]);

  // 스크롤 잠금은 열기 시작할 때 걸고 판이 다 사라진 뒤 푼다 — 먼저 풀면 메뉴가 길 때 스크롤 막대 둘이 함께 보인다
  useEffect(() => lockScroll(), []);

  // 열기 시작할 때: 닫기 버튼에 포커스. 닫기 시작할 때: 열기 전 포커스(☰)로 복귀 — 둘 다 움직임을 기다리지 않는다.
  // preventScroll: 판이 아직 화면 밖이라 그냥 옮기면 브라우저가 화면을 밀 수 있다
  useEffect(() => {
    if (!open) return;
    if (!returnFocusRef.current && document.activeElement instanceof HTMLElement && document.activeElement !== document.body) {
      returnFocusRef.current = document.activeElement;
    }
    const panel = panelRef.current;
    (panel?.querySelector<HTMLElement>('[data-autofocus]') ?? panel?.querySelector<HTMLElement>(FOCUSABLE))?.focus({ preventScroll: true });
    return () => {
      const target = returnFocusRef.current;
      if (target?.isConnected && !panel?.contains(target)) target.focus({ preventScroll: true });
    };
  }, [open]);

  // Esc로 닫기
  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing) {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // 포커스 트랩
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab' || !panelRef.current) return;
    const items = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <>
      <div ref={scrimRef} className={s.scrim} aria-hidden="true" onMouseDown={keepFocus} onClickCapture={swallowRepeat} onClick={onClose} />
      <div
        ref={panelRef}
        id={DRAWER_ID}
        className={s.panel}
        role="dialog"
        aria-modal="true"
        aria-label="전체 메뉴"
        inert={!open}
        onKeyDown={onKeyDown}
        onClickCapture={swallowRepeat}
      >
        <div className={s.head} onMouseDown={keepFocus}>
          <Link to="/" className={s.logoLink} onClick={onClose} aria-label="잔디로그 홈">
            <Logo />
          </Link>
          <IconButton label="메뉴 닫기" icon="x" onClick={onClose} data-autofocus="" />
        </div>

        <nav className={s.body} aria-label="전체 메뉴">
          {here ? (
            <p className={s.here} aria-hidden="true">
              <span className={s.hereLabel}>지금 위치</span>
              <span className={s.herePath}>
                {here.group}
                {here.item ? (
                  <>
                    <Icon name="chevR" size={14} />
                    <strong>{here.item}</strong>
                  </>
                ) : null}
              </span>
            </p>
          ) : null}
          <ul className={s.nav}>
            {groups.map((g) => {
              const groupOn = active?.group === g.key;
              const topClass = `${s.top} ${groupOn ? s.on : ''}`;
              return (
                <li key={g.key} className={`${s.group} ${groupOn ? s.groupOn : active ? s.groupOff : ''}`}>
                  {g.to ? (
                    <Link
                      to={g.to}
                      className={topClass}
                      onClick={onClose}
                      aria-current={groupOn && active?.item === null ? 'page' : undefined}
                    >
                      <Icon name={g.icon} size={20} />
                      <span>{g.label}</span>
                    </Link>
                  ) : (
                    <div className={topClass} id={`drawer-g-${g.key}`}>
                      <Icon name={g.icon} size={20} />
                      <span>{g.label}</span>
                    </div>
                  )}
                  {g.items.length > 0 && (
                    <ul className={s.sub} aria-labelledby={`drawer-g-${g.key}`}>
                      {g.items.map((item) => {
                        const on = groupOn && active?.item === item.key;
                        const count = item.badge ? counts[item.badge] : 0;
                        // 이름은 메뉴 이름 그대로, 배지 숫자는 설명으로 읽는다 (흐름문구 18절 M9-2 ②)
                        const desc = item.badge && count > 0 ? badgeDescription(item.badge, count) : null;
                        return (
                          <li key={item.key}>
                            <Link
                              to={item.to}
                              className={`${s.subLink} ${on ? s.subOn : ''}`}
                              onClick={onClose}
                              aria-current={on ? 'page' : undefined}
                              aria-describedby={desc ? `${descId}-${item.key}` : undefined}
                            >
                              <span>{item.label}</span>
                              {count > 0 && (
                                <span className={s.cnt} aria-hidden="true">
                                  {count}
                                </span>
                              )}
                            </Link>
                            {desc ? (
                              <span id={`${descId}-${item.key}`} hidden>
                                {desc}
                              </span>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>

      </div>
    </>
  );
}
