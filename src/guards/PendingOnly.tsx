import { Navigate, Outlet } from 'react-router';
import { BootShell } from '@/layouts/BootShell';
import { useSession } from '@/session';
import { paths } from '@/shared/lib/paths';
import { SessionErrorState } from './SessionErrorState';

/** `/pending` — 이용 정지(AU-03) 전용. ACTIVE → `/` (EX-AU03-01) · 비로그인 → `/login`. */
export function PendingOnly() {
  const { status } = useSession();
  switch (status) {
    case 'LOADING':
      // 세션 확인 중: index.html 정적 뼈대와 같은 로고 바를 바로 그린다 (QA 2-3)
      return <BootShell />;
    case 'ERROR':
      // 시작 조회가 연결 · 서버 오류로 실패: 로그인 화면이 아니라 오류 화면 + [다시 시도] (QA 결함 1)
      return <SessionErrorState />;
    case 'SUSPENDED':
      return <Outlet />;
    case 'ACTIVE':
      return <Navigate to={paths.home()} replace />;
    default:
      return <Navigate to={paths.login()} replace />;
  }
}
