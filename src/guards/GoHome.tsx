import { useEffect } from 'react';
import { useNavigate } from 'react-router';
import { BootShell } from '@/layouts/BootShell';
import { paths } from '@/shared/lib/paths';

/** 놓이면 홈으로 replace하고, 닿으면 알린다. 그동안은 로고 바만 그린다 */
export function GoHome({ onArrive }: { onArrive: () => void }) {
  const navigate = useNavigate();
  useEffect(() => {
    void Promise.resolve(navigate(paths.home(), { replace: true })).then(onArrive);
    // 놓인 뒤 한 번만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <BootShell />;
}
