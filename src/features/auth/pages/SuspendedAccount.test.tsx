import { act, screen, waitFor } from '@testing-library/react';
import { backend, backendError } from '@/test/backend';
import { boardFixture, installBoard, serveBoardMutations } from '@/test/fixtures/posts';
import { PERSONAS } from '@/test/personas';
import { renderRoute } from '@/test/render';

// 정지된 계정 — bridge + 가짜 백엔드. 서버는 정지 회원에게 me만 열고(status SUSPENDED) 회원 전용 질의는 ACCOUNT_SUSPENDED로 막는다
describe('정지된 계정', () => {
  beforeEach(() => {
    const suspended = () => {
      throw backendError('ACCOUNT_SUSPENDED');
    };
    backend.on('myTeams', suspended).on('receivedTeamInvitations', suspended);
  });

  it('정지된 회원이 들어오면 홈 대신 "이용이 정지된 계정이에요"가 보이고 로그아웃만 할 수 있다', async () => {
    const { router } = renderRoute('/', { as: 'suspended', bridge: true });

    expect(await screen.findByRole('heading', { name: '이용이 정지된 계정이에요.' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/pending');
    expect(screen.getByText('동아리 관리자에게 문의해 주세요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '로그아웃' })).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('정지된 회원에게는 회원 전용 질의(팀 · 초대)를 보내지 않는다 — 세션은 me만 본다', async () => {
    renderRoute('/', { as: 'suspended', bridge: true });
    await screen.findByRole('heading', { name: '이용이 정지된 계정이에요.' });
    expect(backend.calls('me').length).toBeGreaterThan(0);
    expect(backend.calls('myTeams')).toHaveLength(0);
  });
});

// 흐름문구 40-6 · 40-13 M10 · M11 — 들어온 뒤에 정지되면 다음 요청에서 안다
describe('쓰는 중에 정지됐을 때', () => {
  beforeEach(() => {
    serveBoardMutations(installBoard(boardFixture()));
  });
  /** 관리자가 방금 정지했다 — me 밖은 모두 ACCOUNT_SUSPENDED */
  const suspendNow = (me: 'ok' | 'fails') => {
    const { id, nickname, githubLogin, profileImageUrl, role } = PERSONAS.plain;
    backend.on('me', () => {
      if (me === 'fails') throw backendError('INTERNAL_ERROR');
      return { id, nickname, githubLogin, profileImageUrl, role, status: 'SUSPENDED', suspendReason: '광고 글', suspendedAt: '2026-10-01T09:30:00' };
    });
    for (const field of ['createPost', 'notices', 'myTeams', 'receivedTeamInvitations']) {
      backend.on(field, () => {
        throw backendError('ACCOUNT_SUSPENDED');
      });
    }
  };
  const suspendedScreen = () => screen.findByRole('heading', { name: '이용이 정지된 계정이에요.' });

  it('조회가 막히면 /pending으로 replace, 토스트는 없다', async () => {
    const { router } = renderRoute('/posts/new', { as: 'plain' });
    await screen.findByRole('heading', { level: 1, name: '글쓰기' });
    suspendNow('ok');
    await act(() => router.navigate('/notices'));
    await suspendedScreen();
    expect(router.state.location.pathname).toBe('/pending');
    expect(router.state.historyAction).toBe('REPLACE');
    expect(screen.getByText('광고 글')).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it.each(['ok', 'fails'] as const)('글쓰기에 쓴 것이 있어도 묻지 않고 간다, 토스트는 없다 (me 재조회 %s)', async (me) => {
    const { user, router } = renderRoute('/posts/new?type=devlog', { as: 'plain' });
    await screen.findByRole('heading', { level: 1, name: '글쓰기' });
    for (const name of [/^제목/, /^한 일/, /^배운 점/]) await user.type(screen.getByRole('textbox', { name }), '쓰던 글');
    suspendNow(me);
    await user.click(screen.getByRole('button', { name: '등록' }));
    await suspendedScreen();
    expect(router.state.location.pathname).toBe('/pending');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('@chulsoo-kim')).toBeInTheDocument();
    if (me === 'ok') expect(screen.getByText('2026.10.01 09:30부터 정지됐어요.')).toBeInTheDocument();
    else {
      expect(screen.queryByText('정지 사유')).toBeNull();
      expect(screen.queryByText(/정지됐어요/)).toBeNull();
    }
    // 늦게 뜨는 토스트까지 본다
    await waitFor(() => expect(backend.calls('createPost')).toHaveLength(1));
    await act(() => new Promise((r) => setTimeout(r, 100)));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});
