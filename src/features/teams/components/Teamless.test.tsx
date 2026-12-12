import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { TeamlessActions } from './Teamless';

// 팀 없음 안내는 [팀 만들기](채운 초록) → [팀 참가](테두리) 순서. 채움은 시각규격 10-8 §1-1(사용자 결정 2026-12-12),
// 순서는 사용자 결정 2026-12-12 오후(흐름문구 26-8 — 오전의 [팀 참가][팀 만들기]를 뒤집음).
// 홈 ⑨ · ⑨', 주간 활동 ④, 내 팀 빈 상태가 이 컴포넌트를 함께 쓴다.
describe('TeamlessActions', () => {
  it('[팀 만들기] primary → [팀 참가] outline 순서 · 주소', () => {
    render(
      <MemoryRouter>
        <TeamlessActions />
      </MemoryRouter>,
    );
    const links = screen.getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual(['팀 만들기', '팀 참가']);
    const [create, join] = links as [HTMLElement, HTMLElement];
    expect(join).toHaveAttribute('href', '/teams/join');
    expect(join).toHaveClass('outline');
    expect(join).not.toHaveClass('primary');
    expect(create).toHaveAttribute('href', '/teams/new');
    expect(create).toHaveClass('primary');
    expect(create).not.toHaveClass('outline');
  });
});
