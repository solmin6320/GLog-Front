import { screen } from '@testing-library/react';
import { renderRoute } from '@/test/render';

describe('BareLayout 접근성', () => {
  it('로그인 화면의 첫 Tab은 바로 본문의 버튼으로 간다 — "본문 바로가기"를 두지 않는다 (사용자 결정 2026-12-26)', async () => {
    const { user } = renderRoute('/login', { as: null });
    const main = await screen.findByRole('main');
    await user.tab();
    expect(main).toContainElement(document.activeElement as HTMLElement);
    expect(main).not.toHaveFocus();
    expect(screen.queryByRole('link', { name: '본문 바로가기' })).not.toBeInTheDocument();
  });
});
