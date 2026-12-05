import { screen } from '@testing-library/react';
import { renderRoute } from '@/test/render';

describe('AppLayout 접근성', () => {
  it('QA 3-1: 첫 Tab은 "본문 바로가기" → 누르면 본문(main)으로 포커스가 간다', async () => {
    const { user, router } = renderRoute('/');
    const main = await screen.findByRole('main');
    await user.tab();
    const skip = screen.getByRole('link', { name: '본문 바로가기' });
    expect(skip).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(main).toHaveFocus();
    // 주소에 #main을 남기지 않는다
    expect(router.state.location.hash).toBe('');
  });

  it('QA 3-2: 헤더 아바타 링크의 읽기 이름은 "닉네임 내 프로필" 한 번 (첫 글자 아바타는 읽지 않는다)', async () => {
    renderRoute('/', { as: 'plain' });
    const link = await screen.findByRole('link', { name: '김철수 내 프로필' });
    expect(link).toHaveAttribute('href', '/profile/me');
    expect(screen.queryByRole('link', { name: /^김 / })).toBeNull();
  });
});
