import { useCallback, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { Icon } from '@/shared/ui';
import { BottomNav } from './BottomNav';
import { TABS } from './bottomTabs';
import { Breadcrumb } from './Breadcrumb';
import { Drawer } from './Drawer';
import { Header } from './Header';
import { useTabSwipe } from './useTabSwipe';
import s from './AppLayout.module.css';

const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');

/**
 * 로그인 후 전 화면 (RequireActiveMember 아래). 공통 헤더 + 오버레이 드로어 + 본문.
 * 본문 폭(700/960/1120)은 각 화면의 PageContainer가 정한다.
 * 본문 오류(E-51 · E-52)는 라우터가 이 레이아웃 아래 경로 없는 라우트의 errorElement로 본문만 대체한다 — 헤더 · 드로어 유지(M-13).
 * 팀 채팅(main 안의 data-chat)은 문서 대신 화면 안의 목록이 스크롤되고, 휴대폰 대화 화면에는 경로 표시와 하단 탭이 없다(CSS가 :has()로 본다).
 * 767 이하에서 하단 탭 화면은 경로 표시 줄 + 본문(.stage)을 옆으로 밀어 이웃 탭으로 간다(useTabSwipe).
 */
export function AppLayout() {
  const location = useLocation();
  // 드로어는 연 시점의 위치에서만 열려 있다 → 어떤 이동이든(링크 · 뒤로 가기) 이동하면 닫힌다
  const [drawerAt, setDrawerAt] = useState<string | null>(null);
  const drawerOpen = drawerAt === location.key;

  const openDrawer = () => setDrawerAt(location.key);
  const closeDrawer = useCallback(() => setDrawerAt(null), []);

  const { stageRef, gutterRef, labelRef, view, enabled, leavingTo, onEntered } = useTabSwipe();
  const settling = view.phase === 'back' || view.phase === 'leave';
  const moving = settling || view.phase === 'drag';
  const nextTab = moving && view.target !== null ? TABS[view.target] : undefined;

  return (
    <div className={s.shell}>
      <Header drawerOpen={drawerOpen} onOpenDrawer={openDrawer} />
      <Drawer open={drawerOpen} onClose={closeDrawer} />
      {moving ? (
        <div ref={gutterRef} className={s.gutter} aria-hidden="true">
          {nextTab ? (
            <span ref={labelRef} className={cx(s.label, view.ready && s.ready, settling && s.labelSettling)}>
              <Icon name={nextTab.icon} size={22} />
              {nextTab.label}
            </span>
          ) : null}
        </div>
      ) : null}
      <div
        ref={stageRef}
        className={cx(s.stage, enabled && s.swipeable, moving && s.dragging, settling && s.settling, view.phase === 'enter' && s.entering)}
        onAnimationEnd={(e) => {
          if (view.phase === 'enter' && e.target === e.currentTarget) onEntered();
        }}
      >
        <div className={s.crumbs} inert={drawerOpen}>
          <Breadcrumb />
        </div>
        <main className={s.main} inert={drawerOpen}>
          <Outlet />
        </main>
      </div>
      <BottomNav leavingTo={leavingTo} />
    </div>
  );
}
