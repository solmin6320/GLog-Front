import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach } from 'vitest';
import { backend, backendError } from '@/test/backend';
import { installHome } from '@/test/fixtures/home';
import { boardFixture, installBoard, POST_ID, serveBoardMutations } from '@/test/fixtures/posts';
import { installProfiles, profiles } from '@/test/fixtures/profile';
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

// 흐름문구 18절 M8-3 — 남의 프로필: 홈 › 프로필 › {닉네임}. 회원 id: 한동관 1(나, member) · 박지훈 6
describe('경로 표시: 남의 프로필 (M8-3)', () => {
  beforeEach(() => {
    installHome();
    installProfiles(profiles());
  });

  it('T2 · T7 /profile/6: 홈 › 프로필 › 박지훈 — "프로필"은 /profile/me 링크, 굵은 칸은 닉네임 하나, h1 = 마지막 칸 = 탭 제목', async () => {
    renderRoute('/profile/6');
    const h1 = await screen.findByRole('heading', { level: 1, name: '박지훈' });
    await waitFor(() => expect(crumbText()).toEqual(['홈', '프로필', '박지훈']));
    expect(within(crumb()).getByRole('link', { name: '홈' })).toHaveAttribute('href', '/');
    expect(within(crumb()).getByRole('link', { name: '프로필' })).toHaveAttribute('href', '/profile/me');
    expect(within(crumb()).getByText('박지훈')).toHaveAttribute('aria-current', 'page');
    expect(crumb().querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    // 닉네임은 사용자 글자라 줄이는 칸(.fit)
    expect(within(crumb()).getByText('박지훈').closest('li')?.className).toMatch(/fit/);
    // 동일성 ①: h1 = 경로 표시 마지막 칸 = 탭 제목 앞부분
    expect(crumbText().at(-1)).toBe(h1.textContent);
    await waitFor(() => expect(document.title).toBe('박지훈 · 잔디로그'));
  });

  it('T3 불러오기 전: 홈 › 프로필 ("프로필"이 지금 칸)', async () => {
    backend.on('profile', () => new Promise(() => {}));
    renderRoute('/profile/6');
    await screen.findByRole('navigation', { name: '현재 위치' });
    expect(crumbText()).toEqual(['홈', '프로필']);
    expect(within(crumb()).getByText('프로필')).toHaveAttribute('aria-current', 'page');
    expect(crumb().querySelectorAll('[aria-current="page"]')).toHaveLength(1);
  });

  it.each(['/profile/999', '/profile/abc'])('T4 %s: 홈 › 프로필 + "찾는 내용이 없어요."', async (path) => {
    renderRoute(path);
    expect(await screen.findByRole('heading', { name: '찾는 내용이 없어요.' })).toBeInTheDocument();
    expect(crumbText()).toEqual(['홈', '프로필']);
    expect(within(crumb()).getByText('프로필')).toHaveAttribute('aria-current', 'page');
  });

  it('서버 오류: 홈 › 프로필', async () => {
    backend.on('profile', () => {
      throw backendError('INTERNAL_ERROR');
    });
    renderRoute('/profile/6');
    await screen.findByRole('button', { name: '다시 시도' });
    expect(crumbText()).toEqual(['홈', '프로필']);
  });

  it('T5 /profile/{내 id}: /profile/me와 같은 홈 › 프로필 › 내 프로필', async () => {
    renderRoute('/profile/1');
    // 내 프로필도 h1은 닉네임(흐름문구 18절 M8-3). [프로필 수정]은 없어졌다(QA 2026-12-05 1-3) — 본인 여부는 경로 표시로 본다
    await screen.findByRole('heading', { level: 1, name: '한동관' });
    expect(crumbText()).toEqual(['홈', '프로필', '내 프로필']);
    expect(within(crumb()).getByText('내 프로필')).toHaveAttribute('aria-current', 'page');
  });

  it('T6 드로어 /profile/6: 대메뉴 "프로필"만 강조, "내 프로필"은 aria-current 없음, 지금 위치 "프로필 › 박지훈"', async () => {
    const { user } = renderRoute('/profile/6');
    await screen.findByRole('heading', { level: 1, name: '박지훈' });
    await user.click(screen.getByRole('button', { name: '전체 메뉴 열기' }));
    const menu = screen.getByRole('navigation', { name: '전체 메뉴' });
    expect(within(menu).getByRole('link', { name: '내 프로필' })).not.toHaveAttribute('aria-current');
    const group = menu.querySelector('#drawer-g-profile')?.closest('li');
    expect(group?.className).toMatch(/groupOn/);
    expect(menu.querySelector('p')).toHaveTextContent('지금 위치프로필박지훈');
  });

  it('T6 드로어 /profile/{내 id}: "내 프로필"이 지금 위치', async () => {
    const { user } = renderRoute('/profile/1');
    await screen.findByRole('heading', { level: 1, name: '한동관' });
    await user.click(screen.getByRole('button', { name: '전체 메뉴 열기' }));
    const menu = screen.getByRole('navigation', { name: '전체 메뉴' });
    expect(within(menu).getByRole('link', { name: '내 프로필' })).toHaveAttribute('aria-current', 'page');
  });
});
