import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { useSession } from '@/session';
import { paths } from '@/shared/lib/paths';
import { Button, StateArt } from '@/shared/ui';
import s from './AuthPages.module.css';

/**
 * AU-03 이용 정지 안내 (화면정의서 AU-03). 주소는 `/pending` 그대로, PendingOnly 가드가 정지 회원만 들인다.
 * 가입은 바로 활성이라 승인 대기 · 거절 안내는 없다(사용자 결정 2026-12-12: 가입 승인제 흔적 삭제).
 */
export default function PendingPage() {
  const session = useSession();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);
  const githubLogin = session.viewer?.githubLogin;

  useDocumentTitle('이용 정지');

  const signOut = async () => {
    setLeaving(true);
    await session.signOut();
    navigate(paths.login(), { replace: true });
  };

  return (
    <div className={s.center}>
      {/* 잠긴 울타리 — 권한 없음(울타리)과 같은 그림 체계에 자물쇠. 빨강 원은 쓰지 않는다 (design-a visual 13절 4항 (가)) */}
      <StateArt name="fenceLock" className={s.art} />
      <h1 className={s.title}>이용이 정지된 계정이에요.</h1>
      <p className={s.sub}>동아리 관리자에게 문의해 주세요.</p>
      {githubLogin ? <p className={s.account}>@{githubLogin}</p> : null}
      <div className={s.actions}>
        <Button variant="outline" size="lg" onClick={signOut} loading={leaving}>
          로그아웃
        </Button>
      </div>
    </div>
  );
}
