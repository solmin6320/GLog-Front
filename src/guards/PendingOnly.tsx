import { Navigate, Outlet } from 'react-router';
import { BootShell } from '@/layouts/BootShell';
import { useSession } from '@/session';
import { paths } from '@/shared/lib/paths';

/** `/pending` — 승인 대기 · 거절 · 정지 전용. ACTIVE → `/` (EX-AU03-01) · 비로그인 → `/login`. */
export function PendingOnly() {
  const { status } = useSession();
  switch (status) {
    case 'LOADING':
      // 세션 확인 중: index.html 정적 뼈대와 같은 로고 바를 바로 그린다 (QA 2-3)
      return <BootShell />;
    case 'PENDING':
    case 'REJECTED':
    case 'SUSPENDED':
      return <Outlet />;
    case 'ACTIVE':
      return <Navigate to={paths.home()} replace />;
    default:
      return <Navigate to={paths.login()} replace />;
  }
}
