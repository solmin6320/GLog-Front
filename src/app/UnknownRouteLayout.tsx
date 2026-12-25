import { Navigate } from 'react-router';
import { SessionErrorState, useAccountSwitchHome } from '@/guards';
import { BootShell } from '@/layouts/BootShell';
import { AppLayout } from '@/layouts/AppLayout';
import { BareLayout } from '@/layouts/BareLayout';
import { useSession } from '@/session';
import { paths } from '@/shared/lib/paths';

/**
 * 어디에도 맞지 않는 경로(`*`)의 레이아웃을 세션 상태로 고른다 (요구사항 3-2).
 * 같은 `*`를 두 곳에 두면 먼저 선언한 쪽만 매칭되므로 한 라우트에서 나눈다.
 * - 로그인(ACTIVE): AppLayout 안 404 — 헤더 · 드로어 유지
 * - 비로그인: Bare 404 (알려진 보호 경로는 RequireActiveMember가 먼저 `/login`으로 보낸다)
 * - 이용 정지: `/pending` (AU-03)
 * - 시작 조회 실패(ERROR): 로고 바 + 오류 화면 + [다시 시도]
 */
export function UnknownRouteLayout() {
  const { status } = useSession();
  const goHome = useAccountSwitchHome();
  switch (status) {
    case 'LOADING':
      // 세션 확인 중: index.html 정적 뼈대와 같은 로고 바를 바로 그린다 (QA 2-3)
      return <BootShell />;
    case 'ERROR':
      // 시작 조회가 연결 · 서버 오류로 실패: 로그인 화면이 아니라 오류 화면 + [다시 시도] (QA 결함 1)
      return <SessionErrorState />;
    case 'ACTIVE':
      return goHome ?? <AppLayout />;
    case 'ANONYMOUS':
      return <BareLayout />;
    case 'SUSPENDED':
      return <Navigate to={paths.pending()} replace />;
  }
}
