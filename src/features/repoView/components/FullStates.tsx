import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useSession } from '@/session';
import { paths } from '@/shared/lib/paths';
import { Button, FullState } from '@/shared/ui';
import { REPO_COPY } from '../copy';

/**
 * 화면 전체가 바뀌는 상태 (흐름문구 41-6) — 레포 · 조직 · 프로젝트가 같다. GitHub를 부르지 않고 [GitHub에서 보기]도 없다.
 * 없는 것과 비공개를 가르지 않는다. 다르게 보이면 '있는데 숨겼다'는 말이 된다.
 */
export type What = 'repo' | 'org' | 'project';

export const NotFound = ({ what }: { what: What }) => <FullState kind="notFound" body={REPO_COPY.notFound[what]} />;

export function NotLoaded({ what, busy, onRetry }: { what: What; busy: boolean; onRetry: () => void }) {
  return (
    <FullState
      kind="server"
      title={REPO_COPY.notLoaded[what]}
      action={
        <Button variant="outline" icon="refresh" loading={busy} onClick={onRetry}>
          {REPO_COPY.retry}
        </Button>
      }
    />
  );
}

/** 남에게는 아이디가 바뀐 사정을 드러내지 않는다 (38-4와 같음) */
export function IdentityMismatch({ own }: { own: boolean }) {
  const { signOut } = useSession();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  if (!own) {
    const goBack = () => {
      const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
      if (idx > 0) void navigate(-1);
      else void navigate(paths.home(), { replace: true });
    };
    return (
      <FullState
        kind="server"
        title={REPO_COPY.identityOther}
        body={null}
        action={
          <Button variant="outline" icon="chevL" onClick={goBack}>
            뒤로
          </Button>
        }
      />
    );
  }
  return (
    <FullState
      kind="server"
      title={REPO_COPY.identityOwn}
      body={REPO_COPY.identityOwnBody}
      action={
        <Button
          variant="outline"
          loading={busy}
          onClick={() => {
            setBusy(true);
            void signOut().then(() => navigate(paths.login(), { replace: true }));
          }}
        >
          {REPO_COPY.relogin}
        </Button>
      }
    />
  );
}
