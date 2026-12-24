import type { IconName } from '@/shared/ui';
import { paths } from '@/shared/lib/paths';
import type { DrawerGroupKey } from './drawerNav';

export type BottomTab = { group: DrawerGroupKey; label: string; icon: IconName; to: string };

/** 하단 탭 다섯 — 누르기(BottomNav)와 옆으로 밀기(useTabSwipe)가 같은 차례 · 같은 곳을 쓴다 (흐름문구 36-3) */
export const TABS: readonly BottomTab[] = [
  { group: 'home', label: '홈', icon: 'home', to: paths.home() },
  { group: 'activity', label: '내 활동', icon: 'grid', to: paths.weekly() },
  { group: 'teams', label: '팀', icon: 'users', to: paths.teams() },
  { group: 'posts', label: '게시판', icon: 'file', to: paths.posts({ type: 'troubleshooting' }) },
  { group: 'notices', label: '공지', icon: 'mega', to: paths.notices() },
];

const TAB_PATHS = TABS.map((t) => t.to.split('?')[0]);

/** 지금 화면이 하단 탭이 여는 화면이면 그 차례, 아니면 -1. 강조된 탭이 아니라 화면으로 정한다 (36-2) */
export function tabScreenIndex(pathname: string): number {
  return TAB_PATHS.indexOf(pathname.replace(/(.)\/+$/, '$1'));
}
