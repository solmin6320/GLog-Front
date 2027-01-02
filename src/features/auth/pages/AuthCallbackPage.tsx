import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { takeLoginVerifier, useSession } from '@/session';
import { normalizeError } from '@/shared/api/errors';
import { paths } from '@/shared/lib/paths';
import { FullState, LinkButton, Spinner } from '@/shared/ui';
import s from './AuthPages.module.css';

/** 로그인 콜백의 끝 상태 (QA 1-6 · design-b 문구 2026-12-05) */
type Failure = 'failed' | 'cancelled' | 'expired' | 'network' | 'storage';

const FAILURE: Record<Failure, { docTitle: string; title: string; body?: string }> = {
  // AU-02 ② 일반 실패
  failed: { docTitle: '로그인 실패', title: '로그인에 실패했어요.', body: '다시 시도해 주세요.' },
  // E-04 OAuth 화면에서 취소
  cancelled: { docTitle: '로그인 취소', title: '로그인이 취소됐어요.' },
  // E-05 · E-06 일회용 코드 재사용 · 만료 · 이 탭이 시작하지 않은 로그인 — messages.ts LOGIN_CODE_INVALID를 h1 · 본문으로 나눈 것
  expired: { docTitle: '로그인 실패', title: '로그인 정보가 만료됐어요.', body: '처음부터 다시 해 주세요.' },
  // E-51 — 일회용 코드는 한 번만 쓸 수 있어 [다시 시도] 대신 새로 로그인한다
  network: { docTitle: '로그인 실패', title: '인터넷 연결을 확인해 주세요.', body: '연결된 뒤 다시 로그인해 주세요.' },
  // 브라우저 저장소가 막혀 시작하지 못함 — messages.ts LOGIN_STORAGE_BLOCKED를 나눈 것 (PM 결정 2026-12-23)
  storage: {
    docTitle: '로그인 실패',
    title: '이 브라우저 설정에서는 로그인할 수 없어요.',
    body: '쿠키와 사이트 데이터 저장을 허용한 뒤 다시 로그인해 주세요.',
  },
};

/** 코드 교환 실패 분류: 재사용 · 만료(E-05 · E-06) · 네트워크(E-51), 그 밖은 AU-02 ② */
function failureOf(err: unknown): Failure {
  const e = normalizeError(err);
  if (e.code === 'LOGIN_CODE_INVALID') return 'expired';
  if (e.category === 'network') return 'network';
  return 'failed';
}

/** code 없이 온 까닭. 백엔드는 error에 cancelled(E-04)와 failed만 싣는다(OAuthLoginFailureHandler). 저장소 막힘은 LoginPage가 state로 넘긴다 */
function failureWithoutCode(error: string | null, state: unknown): Failure {
  if (error === 'cancelled') return 'cancelled';
  return (state as { loginError?: unknown } | null)?.loginError === 'LOGIN_STORAGE_BLOCKED' ? 'storage' : 'failed';
}

/**
 * AU-02 로그인 처리중 (화면설계서 5-1-11). 이 화면만 스피너를 쓴다(E-54 예외).
 * 일회용 code → completeLogin(같은 code는 세션이 1회만 교환 — StrictMode 이중 실행 대비)
 * → ACTIVE `/` · SUSPENDED `/pending` (replace — 주소에서 code를 지운다). 목적지는 항상 `/` (요구사항 4-3).
 * 실패는 공용 예외 화면(FullState)으로 그리고, 탭 제목도 상태에 맞게 바꾼다(QA 1-6).
 */
export default function AuthCallbackPage() {
  const [sp] = useSearchParams();
  const code = sp.get('code');
  const { state } = useLocation();
  const { status, completeLogin } = useSession();
  const navigate = useNavigate();
  const [exchangeError, setExchangeError] = useState<Failure | null>(null);

  useEffect(() => {
    if (!code) {
      takeLoginVerifier(); // 취소 · 실패로 끝난 로그인의 값도 남기지 않는다
      return;
    }
    let cancelled = false;
    completeLogin(code).then(
      (next) => {
        if (cancelled) return;
        if (next === 'ACTIVE') navigate(paths.home(), { replace: true });
        else if (next === 'SUSPENDED') navigate(paths.pending(), { replace: true });
        else setExchangeError('failed');
      },
      (err: unknown) => {
        if (!cancelled) setExchangeError(failureOf(err));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [code, completeLogin, navigate]);

  // code가 없으면 교환하지 않는다. 까닭 없이 온 것이면 이미 로그인한 회원인지 확인하는 동안 실패라고 하지 않는다
  const noCode = failureWithoutCode(sp.get('error'), state);
  const checking = status === 'LOADING' && noCode === 'failed' && !sp.get('error');
  const failure: Failure | null = code ? exchangeError : checking ? null : noCode;
  const copy = failure ? FAILURE[failure] : null;
  useDocumentTitle(copy ? copy.docTitle : '로그인 처리 중');

  // 이미 로그인한 상태로 code 없이 들어오면 홈으로
  if (!code && status === 'ACTIVE') return <Navigate to={paths.home()} replace />;

  if (copy) {
    return (
      <div role="alert">
        {/* 연결 끊김(E-51)은 network(끊긴 줄기), 그 밖은 server(시든 잔디)를 빌린다. 취소만 씨앗 — 스스로 멈춘 것이라
            '문제가 생김' 그림이 아니다 (design-a visual 13절 3항 (나), 사용자 결정 2026-12-12). 문구는 모두 덮어쓰고 버튼은 테두리 */}
        <FullState
          kind={failure === 'network' ? 'network' : 'server'}
          art={failure === 'cancelled' ? 'seed' : undefined}
          title={copy.title}
          body={copy.body ?? null}
          docTitle={copy.docTitle}
          action={
            <LinkButton to={paths.login()} variant="outline">
              로그인으로
            </LinkButton>
          }
        />
      </div>
    );
  }

  return (
    <div className={s.center}>
      <Spinner label="로그인하는 중이에요" />
    </div>
  );
}
