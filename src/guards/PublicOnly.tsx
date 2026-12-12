import { Navigate, Outlet } from 'react-router';
import { BootShell } from '@/layouts/BootShell';
import { useSession } from '@/session';
import { paths } from '@/shared/lib/paths';
import { SessionErrorState } from './SessionErrorState';

/** `/login` — 비로그인 전용. ACTIVE → `/` · 이용 정지 → `/pending` (EX-AU01-01) · 시작 조회 실패 → 오류 화면(토큰이 남아 있다). */
export function PublicOnly() {
  const { status } = useSession();
  switch (status) {
    case 'LOADING':
      // 세션 확인 중: index.html 정적 뼈대와 같은 로고 바를 바로 그린다 (QA 2-3)
      return <BootShell />;
    case 'ERROR':
      // 시작 조회가 연결 · 서버 오류로 실패: 로그인 화면이 아니라 오류 화면 + [다시 시도] (QA 결함 1)
      return <SessionErrorState />;
    case 'ANONYMOUS':
      return <Outlet />;
    case 'ACTIVE':
      return <Navigate to={paths.home()} replace />;
    case 'SUSPENDED':
      return <Navigate to={paths.pending()} replace />;
  }
}
