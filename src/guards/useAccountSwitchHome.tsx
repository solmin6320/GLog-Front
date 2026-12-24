import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { BootShell } from '@/layouts/BootShell';
import { useSession } from '@/session';
import { paths } from '@/shared/lib/paths';

/**
 * 다른 탭에서 다른 회원으로 로그인했으면 홈으로 (흐름문구 43-15). 가드가 ACTIVE에서 본문 대신 그린다(없으면 null).
 * replace라 뒤로 가기에 앞 회원의 화면이 남지 않는다. 홈에 닿기 전에는 로고 바만 — 앞 회원이 보던 화면을 새 회원으로 그리지 않는다.
 * 세션이 LOADING을 거치는 동안에도 가드는 남아 있어, 바뀐 것을 가드가 기억한다.
 */
export function useAccountSwitchHome(): ReactNode | null {
  const { accountSwitches } = useSession();
  const [arrived, setArrived] = useState(accountSwitches);
  return arrived === accountSwitches ? null : <GoHome onArrive={() => setArrived(accountSwitches)} />;
}

function GoHome({ onArrive }: { onArrive: () => void }) {
  const navigate = useNavigate();
  useEffect(() => {
    void Promise.resolve(navigate(paths.home(), { replace: true })).then(onArrive);
    // 놓인 뒤 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <BootShell />;
}
