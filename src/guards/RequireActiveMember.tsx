import { Navigate, Outlet } from 'react-router';
import { BootShell } from '@/layouts/BootShell';
import { useSession } from '@/session';
import { paths } from '@/shared/lib/paths';

/**
 * AppLayout 부모. ACTIVE만 통과. 비로그인 → `/login` · 이용 정지 → `/pending`(AU-03).
 * 원래 가려던 곳으로 돌려보내지 않는다 — 로그인 뒤 목적지는 항상 `/` (요구사항 4-3).
 */
export function RequireActiveMember() {
  const { status } = useSession();
  switch (status) {
    case 'LOADING':
      // 세션 확인 중: index.html 정적 뼈대와 같은 로고 바를 바로 그린다 (QA 2-3)
      return <BootShell />;
    case 'ACTIVE':
      return <Outlet />;
    case 'ANONYMOUS':
      return <Navigate to={paths.login()} replace />;
    case 'SUSPENDED':
      return <Navigate to={paths.pending()} replace />;
  }
}
