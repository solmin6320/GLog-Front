import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderRoute } from '@/test/render';

// AU-01 로그인 — 흐름문구 37-9 K7 · 시각규격 23절 L6
describe('AU-01 로그인', () => {
  it('K7: [잔디 인정 규칙 보기]는 테두리 sm 버튼(aria-haspopup="dialog") — 누르면 규칙 대화상자', async () => {
    const { user } = renderRoute('/login', { as: null });
    const rules = await screen.findByRole('button', { name: '잔디 인정 규칙 보기' });
    expect(rules).toHaveClass('btn', 'outline', 'sm');
    expect(rules).toHaveAttribute('aria-haspopup', 'dialog');
    expect(rules).not.toHaveAttribute('aria-label');
    await user.click(rules);
    expect(await screen.findByRole('dialog', { name: '잔디 인정 규칙' })).toBeInTheDocument();
  });
});
