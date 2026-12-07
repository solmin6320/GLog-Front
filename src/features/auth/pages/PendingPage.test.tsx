import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { backend } from '@/test/backend';
import { renderRoute } from '@/test/render';

// 가입 대기 버튼 로딩 — 라벨을 바꾸지 않고 공용 Button loading(점 3개)을 쓴다 (design-a visual 10-1절, 2026-12-08)
describe('가입 대기 화면 버튼 로딩', () => {
  it('[승인됐는지 확인]: 확인하는 동안 이름은 그대로, disabled · aria-busy', async () => {
    renderRoute('/pending', { as: 'pending', bridge: true });
    const btn = await screen.findByRole('button', { name: '승인됐는지 확인' });

    // 세션 다시 읽기(me)를 붙잡아 확인 중 상태를 유지한다
    backend.on('me', () => new Promise(() => {}));
    await userEvent.click(btn);

    const busy = await screen.findByRole('button', { name: '승인됐는지 확인' });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(busy).toBeDisabled();
    expect(screen.queryByText('확인 중...')).not.toBeInTheDocument();
  });
});
