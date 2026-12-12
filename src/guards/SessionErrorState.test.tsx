import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { tokenStore } from '@/shared/api/tokenStore';
import { backend, backendError } from '@/test/backend';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

/** 다음 백엔드 요청 한 번(시작 로그인 확인)만 실패시킨다. 그 뒤는 가짜 백엔드 그대로 */
function failNextBackendCall(kind: 'network' | 'server') {
  server.use(
    http.post(
      '*/__backend/graphql',
      () => (kind === 'network' ? HttpResponse.error() : new HttpResponse('Internal Server Error', { status: 500 })),
      { once: true },
    ),
  );
}

/** 로고 바(헤더 · 메뉴 없음) + 오류 화면 + [다시 시도]만 */
function expectStartupErrorScreen() {
  expect(screen.getByRole('banner')).toBeInTheDocument();
  expect(screen.queryByRole('navigation')).toBeNull();
  expect(screen.getAllByRole('button')).toHaveLength(1);
  expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: '홈으로' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'GitHub으로 로그인' })).toBeNull();
}

// QA 결함 1 · 화면정의서 5절 E-51 · E-52 '사이트를 열 때 로그인 확인이 실패' — 로그인 화면으로 보내지 않는다
describe('사이트를 열 때 로그인 확인이 실패', () => {
  it('연결 끊김 → "인터넷 연결을 확인해 주세요." + [다시 시도]만, 주소 · 토큰은 그대로, 탭 제목 "연결 확인 필요"', async () => {
    failNextBackendCall('network');
    const { router } = renderRoute('/profile/me', { as: 'member' });
    expect(await screen.findByRole('heading', { level: 1, name: '인터넷 연결을 확인해 주세요.' })).toBeInTheDocument();
    expect(screen.getByText('연결된 뒤 다시 시도해 주세요.')).toBeInTheDocument();
    expect(document.querySelector('svg[data-art]')).toHaveAttribute('data-art', 'cut');
    expectStartupErrorScreen();
    expect(router.state.location.pathname).toBe('/profile/me');
    expect(tokenStore.get()).not.toBeNull();
    await waitFor(() => expect(document.title).toMatch(/^연결 확인 필요/));
  });

  it('서버 오류(500) → "잠시 문제가 생겼어요." + [다시 시도]만, 탭 제목 "잠시 문제가 생겼어요"', async () => {
    failNextBackendCall('server');
    const { router } = renderRoute('/profile/me', { as: 'member' });
    expect(await screen.findByRole('heading', { level: 1, name: '잠시 문제가 생겼어요.' })).toBeInTheDocument();
    expect(screen.getByText('조금 뒤에 다시 시도해 주세요.')).toBeInTheDocument();
    expect(document.querySelector('svg[data-art]')).toHaveAttribute('data-art', 'wilted');
    expectStartupErrorScreen();
    expect(router.state.location.pathname).toBe('/profile/me');
    expect(tokenStore.get()).not.toBeNull();
    await waitFor(() => expect(document.title).toMatch(/^잠시 문제가 생겼어요/));
  });

  it('[다시 시도]가 성공하면 원래 화면(주소 그대로)', async () => {
    failNextBackendCall('network');
    const { user, router } = renderRoute('/notices', { as: 'member' });
    await screen.findByRole('heading', { level: 1, name: '인터넷 연결을 확인해 주세요.' });
    await user.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByRole('heading', { level: 1, name: '공지 목록' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/notices');
    // 로그인 확인 오류 화면은 사라지고 앱 헤더(메뉴)가 돌아온다
    expect(screen.queryByRole('heading', { name: '인터넷 연결을 확인해 주세요.' })).toBeNull();
    expect(screen.getAllByRole('navigation').length).toBeGreaterThan(0);
  });

  it('로그인 화면 주소(/login)여도 토큰이 있으면 로그인 화면이 아니라 오류 화면', async () => {
    failNextBackendCall('server');
    renderRoute('/login', { as: 'member' });
    expect(await screen.findByRole('heading', { level: 1, name: '잠시 문제가 생겼어요.' })).toBeInTheDocument();
    expectStartupErrorScreen();
  });

  it('없는 주소여도 오류 화면 (404 · 로그인 화면이 아니다)', async () => {
    failNextBackendCall('network');
    renderRoute('/no-such-page', { as: 'member' });
    expect(await screen.findByRole('heading', { level: 1, name: '인터넷 연결을 확인해 주세요.' })).toBeInTheDocument();
    expectStartupErrorScreen();
  });

  it('로그인 정보가 만료(UNAUTHENTICATED)면 지금처럼 로그인 화면', async () => {
    backend.on('me', () => {
      throw backendError('UNAUTHENTICATED');
    });
    const { router } = renderRoute('/profile/me', { as: 'member' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(await screen.findByRole('button', { name: 'GitHub으로 로그인' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다시 시도' })).toBeNull();
  });

  it('토큰이 없으면 지금처럼 로그인 화면 (시작 조회 실패와 상관없다)', async () => {
    failNextBackendCall('network');
    const { router } = renderRoute('/profile/me', { as: null });
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(await screen.findByRole('button', { name: 'GitHub으로 로그인' })).toBeInTheDocument();
  });
});
