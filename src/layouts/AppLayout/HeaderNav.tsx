import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { useViewer } from '@/session';
import { parsePostsSearch, paths } from '@/shared/lib/paths';
import { CountBadge, Icon, type IconName, useSlideMark } from '@/shared/ui';
import { badgeDescription, drawerActive, type DrawerGroupKey } from './drawerNav';
import s from './HeaderNav.module.css';

/**
 * 헤더 오른쪽 핵심 메뉴 (768px 이상). 홈과 날마다 쓰는 4개 + 글쓰기 1개, 모두 한 줄에 둔다.
 * - 힉의 법칙: 드로어의 7개 대메뉴 중 5개만 꺼내 선택 부담을 줄인다
 * - 피츠의 법칙: 칸 높이 44px, 클릭 영역이 글자보다 넓다. 글쓰기는 가장 큰 채움 버튼
 * - 폰 레스토프 효과: 헤더에서 채워진 초록은 글쓰기 하나(본문의 [팀 만들기]도 채움이지만 다른 동작 · 다른 자리, design-a 10-8절).
 *   지금 있는 메뉴는 아래 막대로 표시
 * - 근접성의 법칙: 메뉴 4개는 붙이고, 글쓰기와 검색은 간격을 두어 따로 읽히게 한다
 */
const ITEMS: readonly { group: DrawerGroupKey; label: string; icon: IconName; to: string }[] = [
  { group: 'home', label: '홈', icon: 'home', to: paths.home() },
  { group: 'activity', label: '내 활동', icon: 'grid', to: paths.weekly() },
  { group: 'teams', label: '팀', icon: 'users', to: paths.teams() },
  { group: 'posts', label: '게시판', icon: 'file', to: paths.posts({ type: 'troubleshooting' }) },
  { group: 'notices', label: '공지', icon: 'mega', to: paths.notices() },
];

/** 글쓰기 주소: 게시판 · 글쓰기 화면이면 지금 보고 있는 글 종류로, 그 밖에는 개발일지 */
function writePath(pathname: string, search: string): string {
  const onBoard = pathname === '/posts' || pathname === '/posts/new';
  return paths.postNew({ type: onBoard ? parsePostsSearch(new URLSearchParams(search)).type : 'devlog' });
}

/**
 * 이름 말풍선 Esc 닫기 (WCAG 1.4.13, design-a visual 10-6). 포인터가 새로 들어오거나 포커스가 옮겨지면 다시 보인다.
 * 768~1279에서 잘라 숨긴 이름(.label)을 호버 · 키보드 포커스 동안 말풍선으로 보이므로, title 툴팁을 쓰지 않는다 (흐름문구 18절 T2)
 */
function useTipDismiss() {
  const [off, setOff] = useState(false);
  useEffect(() => {
    if (off) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOff(true); // 이벤트는 막지 않는다 (열린 검색칸의 Esc 닫기와 함께 동작)
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [off]);
  const reset = () => setOff(false);
  return { tipOff: off ? '' : undefined, reset };
}

export function HeaderNav() {
  const { pathname, search } = useLocation();
  const viewer = useViewer();
  const active = drawerActive(pathname, search)?.group ?? null;
  const descId = useId();
  const { tipOff, reset } = useTipDismiss();
  const listRef = useRef<HTMLUListElement>(null);
  useSlideMark(listRef, '[aria-current="page"]', '::after');
  return (
    <nav className={s.nav} aria-label="핵심 메뉴" data-tip-off={tipOff}>
      <ul ref={listRef} className={s.list}>
        {ITEMS.map((it) => {
          const on = it.group === active;
          const badge = it.group === 'teams' ? viewer.pendingInvitationCount : 0;
          // 이름은 보이는 글자(768~1279는 잘라 숨긴 글자) 그대로. 배지 숫자는 이름이 아니라 설명으로 읽는다 (흐름문구 18절 M9-2 ①)
          return (
            <li key={it.group}>
              <Link
                to={it.to}
                className={`${s.item} ${on ? s.on : ''}`}
                aria-current={on ? 'page' : undefined}
                aria-describedby={badge > 0 ? `${descId}-${it.group}` : undefined}
                onPointerEnter={reset}
                onFocus={reset}
              >
                <Icon name={it.icon} size={18} />
                <span className={s.label}>{it.label}</span>
                <CountBadge count={badge} />
              </Link>
              {badge > 0 ? (
                <span id={`${descId}-${it.group}`} hidden>
                  {badgeDescription('invitations', badge)}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * 글쓰기 버튼 — 모든 폭에서 헤더에 하나. 검색창 오른쪽에 두어, 검색창이 왼쪽(메뉴 쪽)으로 펼쳐져도 가려지지 않는다.
 * 1280px 이상은 "글쓰기" 글자까지, 그 아래는 연필 아이콘만(글자는 잘라 숨겨 읽기 이름 "글쓰기"로 남긴다 — 흐름문구 18절 M9-2 ⑤).
 */
export function HeaderWrite() {
  const { pathname, search } = useLocation();
  const { tipOff, reset } = useTipDismiss();
  return (
    <Link to={writePath(pathname, search)} className={s.write} data-tip-off={tipOff} onPointerEnter={reset} onFocus={reset}>
      <Icon name="pencil" size={16} />
      <span className={s.label}>글쓰기</span>
    </Link>
  );
}
