import { screen, waitFor } from '@testing-library/react';
import { backend, backendError } from '@/test/backend';
import { renderRoute } from '@/test/render';

// QA 1-6: 로그인 콜백 실패는 공용 예외 화면(아이콘 + h1 + 본문 + 버튼)으로, 탭 제목도 상태에 맞게
describe('AU-02 로그인 콜백 실패 화면', () => {
  it('OAuth 화면에서 취소(E-04) → "로그인 취소" + h1 + [로그인으로]', async () => {
    renderRoute('/auth/callback?error=cancelled', { as: null });
    expect(await screen.findByRole('heading', { level: 1, name: '로그인이 취소됐어요.' })).toBeInTheDocument();
    const toLogin = screen.getByRole('link', { name: '로그인으로' });
    expect(toLogin).toHaveAttribute('href', '/login');
    // 예외 화면 버튼은 테두리(design-a visual 3-2절), 취소에는 보조 문장이 없다(기본 문장도 붙지 않음)
    expect(toLogin.className).toMatch(/outline/);
    expect(toLogin.className).not.toMatch(/primary/);
    expect(screen.queryByText('조금 뒤에 다시 시도해 주세요.')).toBeNull();
    await waitFor(() => expect(document.title).toMatch(/^로그인 취소/));
    // 취소만 씨앗 — 스스로 멈춘 것이라 '문제가 생김'(시든 잔디)이 아니다 (design-a visual 13절 3항 (나))
    const arts = document.querySelectorAll('svg[data-art]');
    expect(arts).toHaveLength(1);
    expect(arts[0]).toHaveAttribute('data-art', 'seed');
  });

  // 백엔드가 보내는 error는 cancelled와 failed 둘뿐이다
  it.each(['?error=failed', ''])('취소가 아니면(%s) 일반 실패 — h1 · 본문 · 탭 제목 "로그인 실패"', async (search) => {
    renderRoute(`/auth/callback${search}`, { as: null });
    expect(await screen.findByRole('heading', { level: 1, name: '로그인에 실패했어요.' })).toBeInTheDocument();
    expect(screen.getByText('다시 시도해 주세요.')).toBeInTheDocument();
    await waitFor(() => expect(document.title).toMatch(/^로그인 실패/));
    // 취소가 아닌 실패는 빌린 kind(server)의 기본 그림 — 시든 잔디
    expect(document.querySelector('svg[data-art]')).toHaveAttribute('data-art', 'wilted');
  });

  // QA 2027-01-02 N8-1: 주소를 직접 열거나 즐겨찾기로 온 때
  it('로그인한 회원이 code 없이 오면 확인하는 동안 실패라고 하지 않고 홈으로 간다', async () => {
    const { router } = renderRoute('/auth/callback', { as: 'member' });
    const seen: string[] = [];
    const watch = new MutationObserver(() => seen.push(document.body.textContent ?? ''));
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    expect(screen.queryByText('로그인에 실패했어요.')).toBeNull();
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    watch.disconnect();
    expect(seen.some((t) => t.includes('로그인에 실패했어요.'))).toBe(false);
  });

  it('코드 교환이 서버 오류로 실패하면 일반 실패, 탭 제목이 "로그인 처리 중"으로 남지 않는다', async () => {
    backend.on('exchangeAuthCode', () => {
      throw backendError('INTERNAL');
    });
    sessionStorage.setItem('glog.login.verifier', 'v'.repeat(43)); // 이 탭에서 시작한 로그인
    renderRoute('/auth/callback?code=x', { as: null });
    expect(await screen.findByRole('heading', { level: 1, name: '로그인에 실패했어요.' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await waitFor(() => expect(document.title).toMatch(/^로그인 실패/));
    expect(document.title).not.toMatch(/처리 중/);
  });
});
