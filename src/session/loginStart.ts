/**
 * 로그인 시작 (설계서 4장 · 요구사항 4-3) — 일회용 코드를 로그인을 시작한 이 탭에 묶는다(PKCE S256, 기능명세서 1장 '토큰 교환').
 * 시작할 때마다 무작위 code_verifier를 새로 만들어 sessionStorage에 두고, 시작 주소에는 그 SHA-256(code_challenge)만 싣는다.
 * 돌아오면 takeLoginVerifier로 꺼내(바로 지운다) 교환에 함께 보낸다. 값은 콘솔 · 로그 · 주소에 남기지 않는다.
 *
 * - 두 탭: sessionStorage는 탭마다 따로라 서로의 값을 덮지 않는다. 같은 탭에서 다시 시작하면 마지막 값만 남고 마지막 이동과 짝이 맞는다.
 * - 저장소 · crypto.subtle(https · localhost에만 있다)을 쓸 수 없으면 시작하지 않는다 — GitHub에 다녀와도 교환할 수 없다.
 *   저장소 때문이면 LOGIN_STORAGE_BLOCKED(설정을 바꾸면 된다), 그 밖은 INTERNAL로 나눈다.
 * - 값 없이 돌아온 코드는 이 탭이 시작한 로그인이 아니다 → 교환하지 않는다(SessionProvider.completeLogin).
 */
import { appError } from '@/shared/api/errors';
import { env, isBridgeMode } from '@/shared/config/env';

const VERIFIER_KEY = 'glog.login.verifier';

/**
 * 개발 로그인(GitHub 없이 시드 회원, vite.config.ts의 /__dev-login)인가. 코드에 challenge가 묶이지 않아 verifier 없이 교환한다.
 * import.meta.env.DEV가 앞에 있어 운영 빌드에서는 환경 변수를 잘못 켜도 이 갈래가 통째로 빠진다.
 */
export const isDevLogin = (): boolean => import.meta.env.DEV && isBridgeMode && import.meta.env.VITE_DEV_LOGIN === '1';

/** base64url, 패딩 없음 (RFC 7636) */
function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/** 저장해 둔 값을 꺼내고 지운다 — 교환의 성공 · 실패와 관계없이 한 번만 쓴다. 없거나 저장소를 못 쓰면 null */
export function takeLoginVerifier(): string | null {
  try {
    const verifier = window.sessionStorage.getItem(VERIFIER_KEY);
    window.sessionStorage.removeItem(VERIFIER_KEY);
    return verifier;
  } catch {
    return null;
  }
}

/**
 * 로그인을 시작할 주소를 만든다. 부른 쪽이 바로 그 주소로 이동한다.
 * 이 브라우저에서 로그인을 끝낼 수 없으면(위 설명) reject한다 — 보내지 말고 실패를 알린다.
 */
export async function beginLogin(): Promise<string> {
  if (isDevLogin()) {
    takeLoginVerifier(); // 하다 만 GitHub 로그인의 값이 남아 있으면 서버가 묶이지 않은 코드와 함께 온 값을 거절한다
    return '/__dev-login';
  }
  // 원인 오류에 값이 실려 나가지 않게 코드만 던진다
  let verifier: string;
  let challenge: string;
  try {
    verifier = base64Url(crypto.getRandomValues(new Uint8Array(32))); // 43자
    challenge = base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  } catch {
    throw appError('INTERNAL');
  }
  try {
    window.sessionStorage.setItem(VERIFIER_KEY, verifier);
  } catch {
    throw appError('LOGIN_STORAGE_BLOCKED');
  }
  const origin = isBridgeMode ? env.bridgeOrigin : env.apiOrigin;
  return `${origin}/oauth2/authorization/github?code_challenge=${challenge}`;
}
