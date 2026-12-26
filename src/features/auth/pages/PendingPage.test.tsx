import { act, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { backend, backendError } from '@/test/backend';
import { PERSONAS } from '@/test/personas';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

/** 백엔드 me — 정지 회원(사유 · 시각) 또는 풀린 회원 */
const meIs = (over: Record<string, unknown>) => {
  const { id, nickname, githubLogin, profileImageUrl, role } = PERSONAS.suspended;
  backend.on('me', { id, nickname, githubLogin, profileImageUrl, role, status: 'SUSPENDED', ...over });
};
const REASON = '게시판에 광고 글을 되풀이해서 올렸어요.';

function setVisibility(state: 'visible' | 'hidden') {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
  document.dispatchEvent(new Event('visibilitychange'));
}
/** 다른 탭 · 앱에 갔다가 돌아온다 */
const comeBack = () =>
  act(async () => {
    setVisibility('hidden');
    setVisibility('visible');
  });

// AU-03 이용 정지 안내 — 가입은 바로 활성이라 이 화면은 정지 회원만 본다 (사용자 결정 2026-12-12: 가입 승인제 흔적 삭제)
describe('이용 정지 안내 화면', () => {
  it('탭 제목은 "이용 정지", [로그아웃]만 있고 누르면 로그인 화면으로', async () => {
    const { user, router } = renderRoute('/pending', { as: 'suspended', bridge: true });
    expect(await screen.findByRole('heading', { name: '이용이 정지된 계정이에요.' })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toMatch(/^이용 정지/));
    expect(screen.getByText('@suspended-user')).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: '로그아웃' })).toHaveClass('danger');
    // 그림은 잠긴 울타리 하나, 빨강 원(옛 .illustBad)은 없다 (design-a visual 13절 4항 (가) · 11항)
    const arts = document.querySelectorAll('svg[data-art]');
    expect(arts).toHaveLength(1);
    expect(arts[0]).toHaveAttribute('data-art', 'fenceLock');
    expect(arts[0]).toHaveAttribute('aria-hidden', 'true');
    expect(document.querySelector('[class*="illust"]')).toBeNull();

    await user.click(screen.getByRole('button', { name: '로그아웃' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });

  it('활성 회원이 /pending에 오면 홈으로 (EX-AU03-01)', async () => {
    const { router } = renderRoute('/pending', { as: 'plain', bridge: true });
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });
});

// 흐름문구 40-5 · 40-13 M9
describe('정지 사유 · 시각', () => {
  it('사유는 줄바꿈을 살린 글자 그대로 — 태그 · 주소를 해석하지 않는다. 시각은 KST, 버튼은 [로그아웃] 하나', async () => {
    const text = '첫 줄 <b>굵게</b>\n둘째 줄 https://example.com/rules';
    meIs({ suspendReason: text, suspendedAt: '2026-12-22T18:49:00' });
    renderRoute('/pending', { as: 'suspended' });
    expect(await screen.findByText('정지 사유')).toBeInTheDocument();
    const reason = screen.getByText(/첫 줄/);
    expect(reason.textContent).toBe(text);
    expect(reason.children).toHaveLength(0);
    expect(screen.queryByRole('link', { name: /example/ })).toBeNull();
    expect(screen.getByText('2026.12.22 18:49부터 정지됐어요.')).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('사유 · 시각이 없으면 그 줄만 없다', async () => {
    meIs({ suspendReason: null, suspendedAt: null });
    renderRoute('/pending', { as: 'suspended' });
    await screen.findByRole('heading', { name: '이용이 정지된 계정이에요.' });
    expect(screen.queryByText('정지 사유')).toBeNull();
    expect(screen.queryByText(/정지됐어요/)).toBeNull();
    expect(screen.getByText('@suspended-user')).toBeInTheDocument();
  });
});

// 흐름문구 40-5 표 · 40-13 M12 (U-M1 = A)
describe('안내 화면으로 돌아올 때 저절로 확인', () => {
  const open = async () => {
    meIs({ suspendReason: REASON, suspendedAt: '2026-12-22T18:49:00' });
    const r = renderRoute('/pending', { as: 'suspended' });
    await screen.findByText(REASON);
    return { ...r, asked: backend.calls('me').length };
  };

  it('풀렸으면 홈으로 replace + "이용 정지가 풀렸어요."', async () => {
    const { router, asked } = await open();
    meIs({ status: 'ACTIVE' });
    await comeBack();
    expect(await screen.findByText('이용 정지가 풀렸어요.')).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(router.state.historyAction).toBe('REPLACE');
    expect(backend.calls('me')).toHaveLength(asked + 1);
  });

  it('그대로면 말하지 않고, 바뀐 사유 · 시각을 보인다', async () => {
    const { router, asked } = await open();
    meIs({ suspendReason: '새 사유예요.', suspendedAt: '2026-12-23T09:05:00' });
    await comeBack();
    expect(await screen.findByText('새 사유예요.')).toBeInTheDocument();
    expect(screen.getByText('2026.12.23 09:05부터 정지됐어요.')).toBeInTheDocument();
    expect(screen.queryByText(REASON)).toBeNull();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(router.state.location.pathname).toBe('/pending');
    expect(backend.calls('me')).toHaveLength(asked + 1);
  });

  it('묻는 중에 다시 돌아와도 한 번만 묻는다. 가려질 때는 묻지 않는다', async () => {
    const { asked } = await open();
    let answer!: () => void;
    const gate = new Promise<void>((r) => (answer = r));
    const { id, nickname, githubLogin, profileImageUrl, role } = PERSONAS.suspended;
    backend.on('me', async () => {
      await gate;
      return { id, nickname, githubLogin, profileImageUrl, role, status: 'SUSPENDED', suspendReason: '늦은 답', suspendedAt: null };
    });
    await act(async () => setVisibility('hidden'));
    expect(backend.calls('me')).toHaveLength(asked);
    await comeBack();
    await comeBack();
    await waitFor(() => expect(backend.calls('me')).toHaveLength(asked + 1));
    // 묻는 동안 화면은 그대로
    expect(screen.getByText(REASON)).toBeInTheDocument();
    await act(async () => answer());
    expect(await screen.findByText('늦은 답')).toBeInTheDocument();
    expect(backend.calls('me')).toHaveLength(asked + 1);
  });

  it.each(['network', 'server'] as const)('확인이 실패(%s)하면 화면 그대로 · 토스트 없음, 다음에 돌아올 때 다시 묻는다', async (kind) => {
    const { router } = await open();
    let failed = 0;
    server.use(
      http.post(
        '*/__backend/graphql',
        () => {
          failed += 1;
          return kind === 'network' ? HttpResponse.error() : new HttpResponse('Internal Server Error', { status: 500 });
        },
        { once: true },
      ),
    );
    await comeBack();
    await waitFor(() => expect(failed).toBe(1));
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(screen.getByText(REASON)).toBeInTheDocument();
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(router.state.location.pathname).toBe('/pending');

    meIs({ status: 'ACTIVE' });
    await comeBack();
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('로그인이 만료됐으면 지금 만료 처리 그대로 — 로그인 화면 + 만료 토스트', async () => {
    const { router } = await open();
    backend.on('me', () => {
      throw backendError('UNAUTHENTICATED');
    });
    await comeBack();
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(screen.getByText('로그인이 만료됐어요. 다시 로그인해 주세요.')).toBeInTheDocument();
    expect(screen.queryByText('이용 정지가 풀렸어요.')).toBeNull();
  });
});
