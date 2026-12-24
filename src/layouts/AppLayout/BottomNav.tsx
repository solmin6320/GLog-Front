import type { CSSProperties } from 'react';
import { Link, useLocation } from 'react-router';
import { Icon } from '@/shared/ui';
import { TABS } from './bottomTabs';
import { drawerActive } from './drawerNav';
import s from './BottomNav.module.css';

/**
 * 모바일 하단 탭 (767px 이하). 데스크톱 헤더 메뉴(HeaderNav)와 같은 5개를 둔다.
 * 프로필은 헤더 오른쪽 아바타, 글쓰기는 헤더의 연필 버튼이 맡는다.
 * - 야콥의 법칙: 모바일 앱이 쓰는 하단 탭 관습을 그대로 따른다
 * - 힉의 법칙: 고르는 수를 5개로 묶는다 (관리자 · 서브 메뉴는 드로어에)
 * - 피츠의 법칙: 엄지가 닿는 화면 아래, 칸마다 56px 높이 · 폭 5등분
 * - 근접성의 법칙: 아이콘과 이름을 한 칸에 붙이고 칸끼리는 같은 간격으로 묶는다
 *
 * leavingTo: 옆으로 밀어 옮기기로 정해진 탭. 강조(막대 · 글자색)만 먼저 옮기고 aria-current는 화면이 바뀔 때 옮는다.
 */
export function BottomNav({ leavingTo = null }: { leavingTo?: number | null }) {
  const { pathname, search } = useLocation();
  const group = drawerActive(pathname, search)?.group ?? null;
  const here = TABS.findIndex((t) => t.group === group);
  const lit = leavingTo ?? here;
  return (
    <nav className={s.nav} aria-label="주요 메뉴">
      {TABS.map((t, i) => (
        <Link key={t.group} to={t.to} className={`${s.tab} ${i === lit ? s.on : ''}`} aria-current={i === here ? 'page' : undefined}>
          <Icon name={t.icon} size={22} />
          <span>{t.label}</span>
        </Link>
      ))}
      {/* 강조가 없는 화면에서는 그리지 않는다 — 다시 나타날 때 미끄러지지 않고 그 자리에 바로 보인다 (시각규격 24절 1항) */}
      {lit >= 0 ? <span className={s.bar} style={{ '--i': lit } as CSSProperties} aria-hidden="true" /> : null}
    </nav>
  );
}
