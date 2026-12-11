import { screen } from '@testing-library/react';
import { renderRoute } from '@/test/render';

describe('BareLayout 접근성', () => {
  it('QA 3-1: 로그인 화면도 첫 Tab은 "본문 바로가기"', async () => {
    const { user } = renderRoute('/login', { as: null });
    const main = await screen.findByRole('main');
    await user.tab();
    expect(screen.getByRole('link', { name: '본문 바로가기' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(main).toHaveFocus();
  });
});
