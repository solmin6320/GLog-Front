import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { TEAMLESS_COPY, TeamlessActions, TeamlessBody } from './Teamless';

// 팀 없음 안내 — 흐름문구 32절 U-C1 = (A)(사용자 결정 2026-12-14). 홈 ⑨ · 주간 활동 ④가 이 상수 하나를 쓴다(동일성 ①).
describe('TEAMLESS_COPY · TeamlessBody (흐름문구 32-3)', () => {
  it('T1: 제목 · 본문 글자', () => {
    expect(TEAMLESS_COPY.title).toBe('팀과 함께 잔디를 심어 보세요');
    expect(TEAMLESS_COPY.body).toEqual([
      '팀에 들어가면 팀원과 서로의 이번 주 활동을 볼 수 있어요.',
      '처음 팀에 들어간 주는 판정하지 않아요.',
      '기록글은 지금도 쓸 수 있어요.',
    ]);
  });

  it('T2: 본문 순서 — 팀 문장 → 첫 주 문장 → 기록글 문장 + [기록글 쓰기] → /posts/new?type=devlog (링크는 마지막 줄)', () => {
    const { container } = render(
      <MemoryRouter>
        <TeamlessBody />
      </MemoryRouter>,
    );
    const lines = Array.from(container.querySelectorAll('p'));
    expect(lines.map((p) => p.textContent)).toEqual([
      '팀에 들어가면 팀원과 서로의 이번 주 활동을 볼 수 있어요.',
      '처음 팀에 들어간 주는 판정하지 않아요.',
      '기록글은 지금도 쓸 수 있어요. 기록글 쓰기',
    ]);
    const link = screen.getByRole('link', { name: '기록글 쓰기' });
    expect(link).toHaveAttribute('href', '/posts/new?type=devlog');
    expect(lines[2]).toContainElement(link);
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });
});

// 팀 없음 안내는 [팀 만들기](채운 초록) → [팀 참가](테두리) 순서. 채움은 시각규격 10-8 §1-1(사용자 결정 2026-12-12),
// 순서는 사용자 결정 2026-12-12 오후(흐름문구 26-8 — 오전의 [팀 참가][팀 만들기]를 뒤집음).
// 홈 ⑨ · ⑨', 주간 활동 ④, 내 팀 빈 상태가 이 컴포넌트를 함께 쓴다.
describe('TeamlessActions', () => {
  it('T3: [팀 만들기] primary → [팀 참가] outline 순서 · 주소', () => {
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
