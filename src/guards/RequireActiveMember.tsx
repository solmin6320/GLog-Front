import { Navigate, Outlet } from 'react-router';
import { BootShell } from '@/layouts/BootShell';
import { useSession } from '@/session';
import { paths } from '@/shared/lib/paths';
import { SessionErrorState } from './SessionErrorState';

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
    case 'ERROR':
      // 시작 조회가 연결 · 서버 오류로 실패: 로그인 화면이 아니라 오류 화면 + [다시 시도] (QA 결함 1)
      return <SessionErrorState />;
    case 'ACTIVE':
      return <Outlet />;
    case 'ANONYMOUS':
      return <Navigate to={paths.login()} replace />;
    case 'SUSPENDED':
      return <Navigate to={paths.pending()} replace />;
  }
}
