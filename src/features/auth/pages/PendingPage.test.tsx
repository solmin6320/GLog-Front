import { screen, waitFor } from '@testing-library/react';
import { renderRoute } from '@/test/render';

// AU-03 이용 정지 안내 — 가입은 바로 활성이라 이 화면은 정지 회원만 본다 (사용자 결정 2026-12-12: 가입 승인제 흔적 삭제)
describe('이용 정지 안내 화면', () => {
  it('탭 제목은 "이용 정지", [로그아웃]만 있고 누르면 로그인 화면으로', async () => {
    const { user, router } = renderRoute('/pending', { as: 'suspended', bridge: true });
    expect(await screen.findByRole('heading', { name: '이용이 정지된 계정이에요.' })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toMatch(/^이용 정지/));
    expect(screen.getByText('@suspended-user')).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(1);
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
