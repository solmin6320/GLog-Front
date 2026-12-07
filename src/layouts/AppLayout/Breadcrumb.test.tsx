import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach } from 'vitest';
import { backend } from '@/test/backend';
import { boardFixture, installBoard, POST_ID, serveBoardMutations } from '@/test/fixtures/posts';
import { serveTeams, teamWorld } from '@/test/fixtures/teams';
import { renderRoute } from '@/test/render';

// 경로 표시 · 드로어 "지금 위치" (QA 2026-12-08 C1 · C3, design-b flow-copy 16절)
const crumb = () => screen.getByRole('navigation', { name: '현재 위치' });
const crumbText = () =>
  within(crumb())
    .getAllByRole('listitem')
    .map((li) => li.textContent)
    .filter(Boolean);
const TITLE = 'Redis TTL이 적용되지 않던 문제';

describe('경로 표시: 글 상세 · 글 수정 (C3)', () => {
  beforeEach(() => {
    serveBoardMutations(installBoard(boardFixture()));
  });

  it('글 상세: 홈 › 게시판 › 트러블슈팅 › {글 제목} — 글 종류는 링크, 굵은 칸은 제목 하나', async () => {
    renderRoute(`/posts/${POST_ID.redisTtl}`, { bridge: true });
    await screen.findByRole('heading', { level: 1, name: TITLE });
    await waitFor(() => expect(crumbText()).toEqual(['홈', '게시판', '트러블슈팅', TITLE]));
    expect(within(crumb()).getByRole('link', { name: '트러블슈팅' })).toHaveAttribute('href', '/posts?type=troubleshooting');
    expect(within(crumb()).getByText(TITLE)).toHaveAttribute('aria-current', 'page');
    expect(crumb().querySelectorAll('[aria-current="page"]')).toHaveLength(1);
  });

  it('글 수정: 홈 › 게시판 › 트러블슈팅 › 글 수정', async () => {
    renderRoute(`/posts/${POST_ID.redisTtl}/edit`, { bridge: true });
    await screen.findByRole('heading', { level: 1, name: '글 수정' });
    await waitFor(() => expect(crumbText()).toEqual(['홈', '게시판', '트러블슈팅', '글 수정']));
    expect(within(crumb()).getByText('글 수정')).toHaveAttribute('aria-current', 'page');
  });

  it('글을 불러오기 전에는 홈 › 게시판까지만 (게시판이 지금 칸)', async () => {
    backend.on('post', () => new Promise(() => {}));
    renderRoute(`/posts/${POST_ID.redisTtl}`, { bridge: true });
    await screen.findByRole('navigation', { name: '현재 위치' });
    expect(crumbText()).toEqual(['홈', '게시판']);
    expect(within(crumb()).getByText('게시판')).toHaveAttribute('aria-current', 'page');
  });

  it('드로어: 글 상세에서 같은 소메뉴(트러블슈팅)를 강조하고 "지금 위치"는 게시판 › {글 제목}', async () => {
    const { user } = renderRoute(`/posts/${POST_ID.redisTtl}`, { bridge: true });
    await screen.findByRole('heading', { level: 1, name: TITLE });
    await user.click(screen.getByRole('button', { name: '전체 메뉴 열기' }));
    const menu = screen.getByRole('navigation', { name: '전체 메뉴' });
    expect(within(menu).getByRole('link', { name: '트러블슈팅' })).toHaveAttribute('aria-current', 'page');
    expect(menu.querySelector('p')).toHaveTextContent(`지금 위치게시판${TITLE}`);
  });
});

describe('경로 표시: 팀 관리 (C1)', () => {
  it('홈 › 팀 › {팀 이름} › 팀 관리', async () => {
    serveTeams(teamWorld());
    renderRoute('/teams/1/manage', { bridge: true });
    await screen.findByRole('heading', { level: 1, name: '팀 관리' });
    await waitFor(() => expect(crumbText().at(-1)).toBe('팀 관리'));
    expect(within(crumb()).getByText('팀 관리')).toHaveAttribute('aria-current', 'page');
  });
});
