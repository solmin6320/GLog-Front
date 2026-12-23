import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { beginLogin, takeLoginVerifier } from './loginStart';

const START = 'http://localhost:8080/oauth2/authorization/github';
const challengeIn = (url: string) => new URL(url).searchParams.get('code_challenge');
/** 백엔드 AuthCodeService.verifies와 같은 계산: base64url(SHA-256(ASCII(verifier))), 패딩 없음 */
async function s256(verifier: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  return btoa(String.fromCharCode(...digest)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

describe('로그인 시작 (PKCE S256)', () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('알려진 값(RFC 7636 부록 B)과 같은 방식으로 계산한다', async () => {
    expect(await s256('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });

  it('시작 주소에는 challenge만 싣고, 원래 값은 sessionStorage에만 둔다', async () => {
    const url = await beginLogin();
    expect(url.startsWith(`${START}?`)).toBe(true);
    expect([...new URL(url).searchParams.keys()]).toEqual(['code_challenge']);
    const verifier = takeLoginVerifier();
    expect(verifier).toMatch(/^[A-Za-z0-9._~-]{43,128}$/);
    expect(url).not.toContain(verifier);
    expect(JSON.stringify({ ...localStorage })).not.toContain(verifier);
    expect(challengeIn(url)).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(challengeIn(url)).toBe(await s256(verifier!));
  });

  it('시작할 때마다 새 값이고, 저장된 값은 마지막 주소와 짝이 맞는다', async () => {
    const first = await beginLogin();
    const last = await beginLogin();
    expect(challengeIn(first)).not.toBe(challengeIn(last));
    expect(challengeIn(last)).toBe(await s256(takeLoginVerifier()!));
  });

  it('꺼내면 지워진다', async () => {
    await beginLogin();
    expect(takeLoginVerifier()).not.toBeNull();
    expect(takeLoginVerifier()).toBeNull();
    expect(sessionStorage).toHaveLength(0);
  });

  it('저장소가 막혀 있거나 꽉 찼으면 시작하지 않는다', async () => {
    vi.stubGlobal('sessionStorage', {
      getItem: () => null,
      removeItem: () => undefined,
      setItem: () => {
        throw new DOMException('denied', 'QuotaExceededError');
      },
    });
    await expect(beginLogin()).rejects.toEqual({ code: 'LOGIN_STORAGE_BLOCKED', category: 'validation' });
  });

  it('보안 연결이 아니라 crypto.subtle이 없으면 시작하지 않는다', async () => {
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array) => a });
    await expect(beginLogin()).rejects.toEqual({ code: 'INTERNAL', category: 'server' });
    expect(sessionStorage).toHaveLength(0);
  });

  it('개발 로그인은 개발 서버 + VITE_DEV_LOGIN=1에서만 — 하다 만 값은 지운다', async () => {
    await beginLogin();
    vi.stubEnv('VITE_DEV_LOGIN', '1');
    expect(await beginLogin()).toBe('/__dev-login');
    expect(takeLoginVerifier()).toBeNull();
    vi.stubEnv('DEV', false); // 운영 빌드에서는 값을 잘못 켜도 GitHub 로그인이다
    expect(await beginLogin()).toContain(`${START}?code_challenge=`);
  });
});
