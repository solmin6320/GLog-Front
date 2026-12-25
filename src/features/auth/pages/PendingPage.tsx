import { useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { MSG } from '@/domain/messages';
import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { useSession } from '@/session';
import { formatDotDateTime } from '@/shared/lib/format';
import { paths } from '@/shared/lib/paths';
import { Button, StateArt, useToast } from '@/shared/ui';
import s from './AuthPages.module.css';

/**
 * AU-03 이용 정지 안내 (화면정의서 AU-03). 주소는 `/pending` 그대로, PendingOnly 가드가 정지 회원만 들인다.
 * 가입은 바로 활성이라 승인 대기 · 거절 안내는 없다(사용자 결정 2026-12-12: 가입 승인제 흔적 삭제).
 * 정지 사유 · 시각은 있을 때만 그 줄을 보인다. 사유는 관리자가 쓴 글이라 글자로만 그린다(링크 · 서식 없음, 흐름문구 40-5).
 * 이 화면으로 돌아올 때(다른 탭 · 앱에 갔다가 다시 보일 때) me를 한 번 물어, 풀렸으면 가드가 홈으로 바꾼다(U-M1 = A).
 */
export default function PendingPage() {
  const session = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const [leaving, setLeaving] = useState(false);
  const left = useRef(false);
  const { refresh, viewer } = session;
  const githubLogin = viewer?.githubLogin;
  const reason = viewer?.suspendReason?.trim();
  const suspendedAt = viewer?.suspendedAt;

  useDocumentTitle('이용 정지');

  // useEffect면 화면이 보인 뒤에야 듣기 시작한다 — 그 틈에 돌아온 것을 놓치고 다음에 돌아올 때까지 묻지 않는다
  useLayoutEffect(() => {
    let checking = false;
    const onVisibilityChange = () => {
      if (document.visibilityState !== 'visible' || checking) return;
      checking = true;
      refresh()
        .then(
          (next) => {
            // 홈으로 가는 일은 PendingOnly가 한다(replace). 그사이 [로그아웃]을 눌렀으면 말하지 않는다
            if (next === 'ACTIVE' && !left.current) toast.success(MSG.suspensionLifted);
          },
          // 연결 끊김 · 서버 오류: 화면 그대로, 다음에 돌아올 때 다시 묻는다
          () => undefined,
        )
        .finally(() => {
          checking = false;
        });
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [refresh, toast]);

  const signOut = async () => {
    left.current = true;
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
      {reason ? (
        <div className={s.reason}>
          <p className={s.reasonLabel}>정지 사유</p>
          <p className={s.reasonText}>{reason}</p>
        </div>
      ) : null}
      {suspendedAt ? <p className={s.since}>{formatDotDateTime(suspendedAt)}부터 정지됐어요.</p> : null}
      {githubLogin ? <p className={s.account}>@{githubLogin}</p> : null}
      <div className={s.actions}>
        <Button variant="outline" size="lg" onClick={signOut} loading={leaving}>
          로그아웃
        </Button>
      </div>
    </div>
  );
}
