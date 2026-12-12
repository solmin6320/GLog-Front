import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { TeamlessActions } from './Teamless';

// 시각규격 10-8 (사용자 결정 2026-12-12): 팀 없음 안내는 [팀 참가](테두리) → [팀 만들기](채운 초록) 순서.
// 홈 ⑨ · ⑨', 주간 활동 ④, 내 팀 빈 상태가 이 컴포넌트를 함께 쓴다.
describe('TeamlessActions', () => {
  it('[팀 참가] outline → [팀 만들기] primary 순서 · 주소', () => {
    render(
      <MemoryRouter>
        <TeamlessActions />
      </MemoryRouter>,
    );
    const links = screen.getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual(['팀 참가', '팀 만들기']);
    const [join, create] = links as [HTMLElement, HTMLElement];
    expect(join).toHaveAttribute('href', '/teams/join');
    expect(join).toHaveClass('outline');
    expect(join).not.toHaveClass('primary');
    expect(create).toHaveAttribute('href', '/teams/new');
    expect(create).toHaveClass('primary');
    expect(create).not.toHaveClass('outline');
  });
});
