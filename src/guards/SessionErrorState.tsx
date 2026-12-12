import { useState } from 'react';
import { BareLayout } from '@/layouts/BareLayout';
import { useSession } from '@/session';
import { Button, FullState } from '@/shared/ui';

/**
 * 세션 ERROR — 사이트를 열 때 로그인 확인(SessionQuery)이 연결 · 서버 오류로 실패 (화면정의서 5절 E-51 · E-52, QA 결함 1).
 * 로그인 화면으로 보내지 않는다. 로고 바(헤더 없이) + 서버 오류 · 연결 끊김 화면 + [다시 시도]만 — 어디로 갈지 아직 모르니 [홈으로]는 없다.
 * [다시 시도]는 페이지를 새로 고치지 않고 로그인 확인만 다시 한다(session.refresh). 성공하면 가드가 원래 화면 · 로그인 화면으로 보낸다.
 * 문구 · 탭 제목은 FullState 기본(잠시 문제가 생겼어요 / 연결 확인 필요)이다.
 */
export function SessionErrorState() {
  const { failure, refresh } = useSession();
  const [retrying, setRetrying] = useState(false);

  const retry = () => {
    setRetrying(true);
    // 실패해도 세션이 failure를 이번 분류로 바꾼다 — 여기서는 버튼만 되돌린다
    refresh()
      .catch(() => undefined)
      .finally(() => setRetrying(false));
  };

  return (
    <BareLayout>
      <FullState
        kind={failure ?? 'server'}
        action={
          <Button variant="outline" icon="refresh" loading={retrying} onClick={retry}>
            다시 시도
          </Button>
        }
      />
    </BareLayout>
  );
}
