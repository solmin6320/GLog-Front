import { act, screen, waitFor } from '@testing-library/react';
import { backend, backendError } from '@/test/backend';
import { PERSONAS, testTokenFor } from '@/test/personas';
import { renderRoute } from '@/test/render';

// 로그인 시작 → GitHub → 콜백 → 교환 (PKCE, 기능명세서 1장 '토큰 교환'). GitHub로 가는 이동만 가짜다
const assign = vi.fn<(url: string) => void>();
const loginButton = () => screen.findByRole('button', { name: 'GitHub으로 로그인' });
const exchanges = () => backend.calls('exchangeAuthCode').map((c) => c.args);

beforeEach(() => {
  sessionStorage.clear();
  assign.mockReset();
  vi.stubGlobal('location', { origin: location.origin, href: location.href, assign });
  const { id, nickname, githubLogin, profileImageUrl, status, role } = PERSONAS.plain;
  backend.on('exchangeAuthCode', () => ({
    accessToken: testTokenFor('plain'),
    expiresIn: 43200,
    me: { id, nickname, githubLogin, profileImageUrl, status, role },
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('로그인 시작과 교환', () => {
  it('저장한 값을 교환에 함께 보내고 지운다 → 홈', async () => {
    const { user, router } = renderRoute('/login', { as: null });
    await user.click(await loginButton());
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    expect(assign.mock.calls[0]?.[0]).toMatch(/\/oauth2\/authorization\/github\?code_challenge=[A-Za-z0-9_-]{43}$/);
    await act(() => router.navigate('/auth/callback?code=c1'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(exchanges()).toEqual([{ code: 'c1', codeVerifier: expect.stringMatching(/^[A-Za-z0-9_-]{43}$/) }]);
    expect(sessionStorage).toHaveLength(0);
  });

  it('저장한 값 없이 돌아오면(옛 화면에서 시작 · 남이 보낸 링크) 교환하지 않고 만료 안내 → 다시 누르면 새 값으로 로그인된다', async () => {
    const { user, router } = renderRoute('/auth/callback?code=stranger', { as: null });
    expect(await screen.findByRole('heading', { level: 1, name: '로그인 정보가 만료됐어요.' })).toBeInTheDocument();
    expect(screen.getByText('처음부터 다시 해 주세요.')).toBeInTheDocument();
    expect(exchanges()).toHaveLength(0);

    await user.click(screen.getByRole('link', { name: '로그인으로' }));
    await user.click(await loginButton());
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    await act(() => router.navigate('/auth/callback?code=c2'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(exchanges()).toHaveLength(1);
  });

  it('서버가 AUTH_CODE_INVALID로 거절하면 만료 안내, 값은 지운다 → 다시 시작하면 다른 값이다', async () => {
    backend.on('exchangeAuthCode', () => {
      throw backendError('AUTH_CODE_INVALID');
    });
    const { user, router } = renderRoute('/login', { as: null });
    await user.click(await loginButton());
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    await act(() => router.navigate('/auth/callback?code=c3'));
    expect(await screen.findByRole('heading', { level: 1, name: '로그인 정보가 만료됐어요.' })).toBeInTheDocument();
    expect(sessionStorage).toHaveLength(0);
    await user.click(screen.getByRole('link', { name: '로그인으로' }));
    await user.click(await loginButton());
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(2));
    expect(assign.mock.calls[1]?.[0]).not.toBe(assign.mock.calls[0]?.[0]);
  });

  it('두 탭에서 동시에 시작해도 각자 자기 값으로 교환한다 (sessionStorage는 탭마다 따로)', async () => {
    const tabA = renderRoute('/login', { as: null });
    await tabA.user.click(await loginButton());
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    const storageA = { ...sessionStorage };
    tabA.unmount();
    // 탭 B — 빈 저장소에서 새로 시작한다
    sessionStorage.clear();
    const tabB = renderRoute('/login', { as: null });
    await tabB.user.click(await loginButton());
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(2));
    const storageB = { ...sessionStorage };
    tabB.unmount();
    // 탭 A로 돌아온다
    sessionStorage.clear();
    for (const [k, v] of Object.entries(storageA)) sessionStorage.setItem(k, String(v));
    const back = renderRoute('/auth/callback?code=a', { as: null });
    await waitFor(() => expect(back.router.state.location.pathname).toBe('/'));
    const [valueA] = Object.values(storageA);
    const [valueB] = Object.values(storageB);
    expect(valueA).not.toBe(valueB);
    expect(exchanges()).toEqual([{ code: 'a', codeVerifier: valueA }]);
  });

  it('브라우저 저장소가 막혀 있으면 GitHub로 보내지 않고 저장을 허용하라고 알린다', async () => {
    vi.stubGlobal('sessionStorage', {
      getItem: () => null,
      removeItem: () => undefined,
      setItem: () => {
        throw new DOMException('denied', 'SecurityError');
      },
    });
    const { user } = renderRoute('/login', { as: null });
    await user.click(await loginButton());
    expect(await screen.findByRole('heading', { level: 1, name: '이 브라우저 설정에서는 로그인할 수 없어요.' })).toBeInTheDocument();
    expect(screen.getByText('쿠키와 사이트 데이터 저장을 허용한 뒤 다시 로그인해 주세요.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '로그인으로' })).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });

  it('보안 연결이 아니라 crypto.subtle이 없으면 일반 실패 — 저장소 안내를 쓰지 않는다', async () => {
    vi.stubGlobal('crypto', { getRandomValues: (a: Uint8Array) => a });
    const { user } = renderRoute('/login', { as: null });
    await user.click(await loginButton());
    expect(await screen.findByRole('heading', { level: 1, name: '로그인에 실패했어요.' })).toBeInTheDocument();
    expect(assign).not.toHaveBeenCalled();
  });

  it('취소하고 돌아오면 남은 값도 지운다', async () => {
    const { user, router } = renderRoute('/login', { as: null });
    await user.click(await loginButton());
    await waitFor(() => expect(sessionStorage).toHaveLength(1));
    await act(() => router.navigate('/auth/callback?error=cancelled'));
    await screen.findByRole('heading', { level: 1, name: '로그인이 취소됐어요.' });
    expect(sessionStorage).toHaveLength(0);
  });

  it('개발 로그인은 저장한 값 없이도 교환한다', async () => {
    vi.stubEnv('VITE_DEV_LOGIN', '1');
    const { router } = renderRoute('/auth/callback?code=dev', { as: null });
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(exchanges()).toEqual([{ code: 'dev', codeVerifier: null }]);
  });
});
