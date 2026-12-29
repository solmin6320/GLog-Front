import { screen, waitFor, within } from '@testing-library/react';
import type { RouteObject } from 'react-router';
import { RequireActiveMember, TeamChatMembersOnly, TeamScope, useTeamScope } from '@/guards';
import { serveTeams, teamWorld } from '@/test/fixtures/teams';
import { renderRoute } from '@/test/render';
import { AppLayout } from './AppLayout';

// 팀 채팅의 틀 — 경로 표시(49-3 CT3) · 팀원이 아닌 사람(49-3) · 앱 뼈대(시각규격 37절 4 · 12 · 17항).
// 채팅 화면 대신 자리만 있는 화면을 쓴다. 뼈대가 보는 것은 main 안의 data-chat뿐이다
function ChatStub() {
  const { team } = useTeamScope();
  if (!team.viewerRole) return <TeamChatMembersOnly />;
  return <div data-chat="room">대화</div>;
}
const routes: RouteObject[] = [
  {
    Component: RequireActiveMember,
    children: [
      {
        Component: AppLayout,
        children: [{ path: 'teams/:teamId', Component: TeamScope, children: [{ path: 'chat/:channelId?', Component: ChatStub }] }],
      },
    ],
  },
];
const open = (path: string, as: 'member' | 'plain' | 'noteam' = 'plain') => {
  serveTeams(teamWorld());
  return renderRoute(path, { as, routes });
};
const crumb = () => screen.getByRole('navigation', { name: '현재 위치' });
const crumbText = () =>
  within(crumb())
    .getAllByRole('listitem')
    .map((li) => li.textContent)
    .filter(Boolean);

describe('경로 표시: 팀 채팅 (CT3)', () => {
  it.each(['/teams/1/chat', '/teams/1/chat/12'])('%s: 홈 › 팀 › 내 팀 › {팀 이름} › 팀 채팅', async (path) => {
    open(path);
    await screen.findByText('대화');
    await waitFor(() => expect(crumbText()).toEqual(['홈', '팀', '내 팀', '사이드 프로젝트 A팀', '팀 채팅']));
    expect(within(crumb()).getByRole('link', { name: '사이드 프로젝트 A팀' })).toHaveAttribute('href', '/teams/1');
    expect(within(crumb()).getByText('팀 채팅')).toHaveAttribute('aria-current', 'page');
    expect(crumb().querySelectorAll('[aria-current="page"]')).toHaveLength(1);
  });
});

describe('팀 채팅은 팀원만 (49-3)', () => {
  it.each([
    ['비공개 팀 · 회원', '/teams/2/chat', 'plain'],
    ['비공개 팀 · 회원, 채널 주소', '/teams/2/chat/12', 'plain'],
    ['비공개 팀 · 관리자', '/teams/6/chat', 'member'],
    ['공개 팀 · 회원', '/teams/1/chat/12', 'noteam'],
    ['공개 팀 · 관리자', '/teams/3/chat', 'member'],
  ] as const)('%s: 같은 화면', async (_who, path, as) => {
    open(path, as);
    expect(await screen.findByRole('heading', { level: 1, name: '이 페이지에 들어올 권한이 없어요.' })).toBeInTheDocument();
    expect(screen.getByText('팀 채팅은 팀원만 볼 수 있어요.')).toBeInTheDocument();
    expect(screen.queryByText('비공개 팀은 팀원과 관리자만 볼 수 있어요.')).toBeNull();
    expect(within(screen.getByRole('main')).getAllByRole('link').map((a) => a.textContent)).toEqual(['홈으로']);
    await waitFor(() => expect(document.title).toBe('권한 없음 · 잔디로그'));
    expect(screen.queryByText('대화')).toBeNull();
  });

  it('없는 팀은 지금 그대로다', async () => {
    open('/teams/999/chat');
    expect(await screen.findByRole('heading', { name: '찾는 내용이 없어요.' })).toBeInTheDocument();
    expect(screen.queryByText('팀 채팅은 팀원만 볼 수 있어요.')).toBeNull();
  });
});

/** jsdom은 :has()와 미디어 조건을 계산하지 못해 파일을 글자로 본다. 크기는 브라우저에서 잰다 */
describe('앱 뼈대', () => {
  it('채팅 규칙은 모두 main 안의 data-chat이 있을 때만 걸린다 — 다른 화면의 틀은 그대로다', async () => {
    const fsModule = 'node:fs';
    const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as { readFileSync: (path: string, encoding: 'utf8') => string };
    const css = readFileSync('src/layouts/AppLayout/AppLayout.module.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = [...css.matchAll(/([^{}]+)\{/g)].map((m) => m[1]!.trim()).filter((s) => !s.startsWith('@'));
    const chat = selectors.flatMap((s) => s.split(/,\s*\n\s*/)).filter((s) => /data-chat|data-view|crumbs/.test(s));
    expect(chat.length).toBeGreaterThan(6);
    for (const s of chat) expect(s).toContain('.shell:has(main [data-chat');
    // --vvh를 쓰는 곳도 여기뿐이다
    expect([...css.matchAll(/var\(--vvh/g)]).toHaveLength(2);
  });

  it('경로 표시와 하단 탭이 그 규칙이 고르는 자리에 있다', async () => {
    const { container } = open('/teams/1/chat/12');
    await screen.findByText('대화');
    const shell = container.querySelector('.shell')!;
    expect(crumb().parentElement).toHaveClass('crumbs');
    expect(screen.getByRole('navigation', { name: '주요 메뉴' }).parentElement).toBe(shell);
    expect(shell.querySelectorAll(':scope > nav')).toHaveLength(1);
  });
});
