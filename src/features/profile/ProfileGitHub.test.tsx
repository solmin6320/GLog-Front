// PR-01 ⑧ GitHub 구역 (흐름문구 38-8 G1 ~ G18 · 41-17 RV1). 회원 id: 한동관 1(나) · 김철수 2(남)
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { resetMarksForTest } from '@/features/repoView/lib/marks';
import { backend } from '@/test/backend';
import { githubEmptyFx, githubFx, orgFx, projectFx, projectsFx, repoFx, reposFx, type GitHubFx } from '@/test/fixtures/github';
import { installGithub } from '@/test/github';
import { installHome, myTeam } from '@/test/fixtures/home';
import { boardFixture, installBoard } from '@/test/fixtures/posts';
import { installProfiles, profiles, type ProfileFx } from '@/test/fixtures/profile';
import { renderRoute as renderRouteRaw } from '@/test/render';
import { toasts } from '@/test/grassLive';

let all: Record<string, ProfileFx>;
let realFetch: typeof fetch;
beforeEach(() => {
  resetMarksForTest();
  realFetch = globalThis.fetch;
  installHome();
  backend.on('myTeams', [myTeam()]);
  all = installProfiles(profiles());
});

const ME = '/profile/me';
const OTHER = '/profile/2';
const both = [ME, OTHER];
const login = (path: string) => all[path === ME ? '1' : '2']!.githubLogin;
const render = (path: string, github?: GitHubFx) => {
  if (github) for (const id of ['1', '2']) all[id]!.github = github;
  return renderRouteRaw(path, { bridge: true });
};
/** 뼈대가 아니라 받은 뒤의 구역 */
const section = async () => {
  const el = await screen.findByRole('region', { name: 'GitHub' });
  await waitFor(() => expect(el.querySelector('[aria-busy="true"]')).toBeNull());
  return el;
};
const h3s = (el: HTMLElement) => within(el).queryAllByRole('heading', { level: 3 }).map((h) => h.textContent);
const list = (el: HTMLElement, name: string) => within(el).getByRole('list', { name });
const items = (el: HTMLElement, name: string) => within(list(el, name)).getAllByRole('listitem');
/** 제목 줄(제목 + 오른쪽 수) */
const headOf = (el: HTMLElement, name: string) => within(el).getByRole('heading', { level: 3, name }).parentElement!.textContent;
const profileCalls = (needle: string) =>
  vi.mocked(globalThis.fetch).mock.calls.filter(([, init]) => {
    const q = String((init as RequestInit | undefined)?.body ?? '');
    return needle === 'github' ? q.includes('github {') : q.includes('grassCalendar') || (q.includes('profile(memberId') && q.includes('grassStatus'));
  }).length;

/** 이 구역의 조회만 실패하게 한다. 프로필 · 잔디 조회는 그대로 간다 */
const failGitHub = () =>
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) =>
    String(init?.body ?? '').includes('github {')
      ? Promise.resolve(Response.json({ data: null, errors: [{ message: 'x', extensions: { code: 'INTERNAL_ERROR' } }] }))
      : realFetch(input, init),
  );

describe('PR-01 GitHub 구역', () => {
  it.each(both)('G1: 맨 아래(소속 팀 다음) h2 GitHub, h3 네 개의 차례, 머리 오른쪽 수 · 기준 시각 (%s)', async (path) => {
    render(path, githubFx({ pinnedRepositories: [repoFx('acme/kit')], repositories: reposFx('x', 2), repositoryCount: 1234, organizations: [orgFx('acme')], projects: [projectFx('로드맵', { closed: true })], projectCount: 5 }));
    const el = await section();
    const teams = screen.getByRole('region', { name: '소속 팀' });
    expect(teams.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(screen.getByRole('main')).getAllByRole('heading', { level: 2 }).at(-1)).toHaveTextContent(/^GitHub$/);
    expect(h3s(el)).toEqual(['고정한 레포', '전체 레포', '조직', '프로젝트']);
    expect(headOf(el, '전체 레포')).toBe('전체 레포1,234개');
    expect(headOf(el, '프로젝트')).toBe('프로젝트5개');
    expect(headOf(el, '고정한 레포')).toBe('고정한 레포');
    expect(within(el).getByText('오늘 오전 6시 기준')).toBeInTheDocument();
  });

  it('G1: projectCount가 null이면 프로젝트 머리에 수가 없다', async () => {
    render(ME, githubFx({ projects: projectsFx(2), projectCount: null }));
    expect(headOf(await section(), '프로젝트')).toBe('프로젝트');
  });

  it('G2: 고정한 레포가 없으면 소구역째 없고, 레포 · 프로젝트가 없으면 빈 글자', async () => {
    render(ME, githubFx());
    const el = await section();
    expect(h3s(el)).toEqual(['전체 레포', '조직', '프로젝트']);
    expect(within(el).getByText('공개 레포가 없어요.')).toBeInTheDocument();
    expect(within(el).getByText('공개 프로젝트가 없어요.')).toBeInTheDocument();
  });

  it.each(both)("G3 · RV1: 고정한 레포 — 조직 · 남의 레포는 'org/repo'로 새 탭, 본인 레포는 'repo'로 사이트 안, 최근 30개 밖이면 새 탭 (%s)", async (path) => {
    const me = login(path);
    const id = path === ME ? '1' : '2';
    render(
      path,
      githubFx({
        // 아이디의 대소문자는 가리지 않는다
        pinnedRepositories: [repoFx('acme/kit', { isFork: true }), repoFx(`${me.toUpperCase()}/blog`), repoFx(`${me}/old`)],
        repositories: [repoFx(`${me}/fork-1`, { isFork: true }), repoFx(`${me}/blog`)],
      }),
    );
    const el = await section();
    expect(items(el, '고정한 레포').map((li) => li.textContent)).toEqual(['acme/kit, 새 탭에서 열려요포크', 'blog', 'old, 새 탭에서 열려요']);
    const [kit, blog, old] = within(list(el, '고정한 레포')).getAllByRole('link');
    expect(kit).toHaveAttribute('href', 'https://github.com/acme/kit');
    expect(kit).toHaveAttribute('target', '_blank');
    expect(kit).toHaveAttribute('rel', 'noopener noreferrer');
    expect(blog).toHaveAttribute('href', `/profile/${id}/repos/blog`);
    expect(blog).not.toHaveAttribute('target');
    expect(old).toHaveAttribute('href', `https://github.com/${me}/old`);
    // 포크도 서버 차례대로
    expect(items(el, '전체 레포').map((li) => li.textContent)).toEqual(['fork-1포크9월 30일 푸시', 'blog9월 30일 푸시']);
  });

  it.each(both)('G4 · RV1: 전체 레포 줄 — 링크 이름은 이름뿐이고 사이트 안(같은 탭)으로 간다. 0인 칸 · 없는 날짜는 뺀다 (%s)', async (path) => {
    const id = path === ME ? '1' : '2';
    render(
      path,
      githubFx({
        repositories: [
          repoFx('x/a.b', { description: '설명', primaryLanguage: 'TypeScript', languageColor: '#3178c6', stargazerCount: 1234, forkCount: 3, isFork: true, pushedAt: '2026-01-03T23:59:00' }),
          repoFx('x/last', { pushedAt: '2025-12-31T23:59:00' }),
          repoFx('x/none', { pushedAt: null }),
          repoFx('x/lang', { pushedAt: null, primaryLanguage: 'Go' }),
        ],
      }),
    );
    const el = await section();
    const rows = items(el, '전체 레포');
    const link = within(rows[0]!).getByRole('link', { name: 'a.b' });
    expect(link).toHaveAttribute('href', `/profile/${id}/repos/a.b`);
    expect(link).not.toHaveAttribute('target');
    expect(link.querySelector('svg')).toBeNull();
    expect(within(rows[0]!).getAllByRole('link')).toHaveLength(1);
    expect(within(rows[0]!).getByText('별 1,234개')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('포크 3개')).toBeInTheDocument();
    expect(within(rows[0]!).getByText('1월 3일 푸시')).toBeInTheDocument();
    expect(rows[1]).toHaveTextContent(/^last2025년 12월 31일 푸시$/);
    // 넷 다 없으면 줄째 없다
    expect(rows[2]).toHaveTextContent(/^none$/);
    expect(rows[2]!.querySelector('p')).toBeNull();
    expect(rows[3]).toHaveTextContent(/^langGo$/);
  });

  it("G5: url이 github.com이 아니면 글자만, languageColor가 '#rrggbb'가 아니면 색 점 없이 언어 글자만", async () => {
    render(
      ME,
      githubFx({
        pinnedRepositories: ['http://github.com/a/b', 'https://github.com.evil.example/a', 'javascript:alert(1)'].map((url, i) => repoFx(`acme/p${i}`, { url })),
        repositories: [null, '#fff', 'red', '#A97BFF'].map((languageColor, i) => repoFx(`x/r${i}`, { primaryLanguage: 'Kotlin', languageColor })),
        projects: [projectFx('보드', { url: 'https://evil.example/' })],
      }),
    );
    const el = await section();
    for (const name of ['고정한 레포', '프로젝트']) expect(within(list(el, name)).queryByRole('link')).toBeNull();
    expect(within(el).getByText('acme/p0')).toBeInTheDocument();
    const dots = items(el, '전체 레포').map((li) => li.querySelector('i')?.style.background ?? null);
    expect(dots).toEqual([null, null, null, 'rgb(169, 123, 255)']);
    expect(within(el).getAllByText('Kotlin')).toHaveLength(4);
  });

  it('G6: 설명은 평문 — HTML · 주소를 해석하지 않는다', async () => {
    const raw = '<b>x</b> https://a.b **굵게**';
    render(ME, githubFx({ repositories: [repoFx('x/a', { description: raw })], projects: [projectFx('보드', { shortDescription: raw })] }));
    const el = await section();
    expect(within(el).getAllByText(raw)).toHaveLength(2);
    expect(el.querySelector('b, strong')).toBeNull();
    expect(within(el).getAllByRole('link').map((a) => a.getAttribute('href'))).not.toContain('https://a.b');
  });

  it('G7: 레포 12개 → 6줄 + [더 보기] → 12줄, 버튼 없음, 커서는 7번째 줄 링크', async () => {
    const { user } = render(ME, githubFx({ repositories: reposFx('x', 12) }));
    const el = await section();
    expect(items(el, '전체 레포')).toHaveLength(6);
    await user.click(within(el).getByRole('button', { name: '더 보기' }));
    expect(items(el, '전체 레포')).toHaveLength(12);
    expect(within(el).queryByRole('button', { name: '더 보기' })).toBeNull();
    expect(within(el).getByRole('link', { name: 'repo-7' })).toHaveFocus();
    expect(within(el).queryByRole('link', { name: /GitHub에서 더 보기/ })).toBeNull();
  });

  it.each([
    { what: '레포 40 · 받음 30', o: { repositories: reposFx('x', 30), repositoryCount: 40 }, tab: 'repositories' },
    { what: '프로젝트 25 · 받음 20', o: { projects: projectsFx(20), projectCount: 25 }, tab: 'projects' },
    { what: '프로젝트 null · 받음 20', o: { projects: projectsFx(20), projectCount: null }, tab: 'projects' },
    { what: '프로젝트 null · 받음 5', o: { projects: projectsFx(5), projectCount: null }, tab: null },
    { what: '프로젝트 20 · 받음 20', o: { projects: projectsFx(20), projectCount: 20 }, tab: null },
  ])('G7: [GitHub에서 더 보기] — $what → $tab', async ({ o, tab }) => {
    render(OTHER, githubFx(o));
    const el = await section();
    const more = within(el).queryByRole('link', { name: /^GitHub에서 더 보기 ?, 새 탭에서 열려요$/ });
    if (!tab) return expect(more).toBeNull();
    expect(more).toHaveAttribute('href', `https://github.com/${login(OTHER)}?tab=${tab}`);
    expect(more).toHaveAttribute('target', '_blank');
  });

  it.each(both)('G8: NOT_LOADED → 본인 · 남 같은 글자, 버튼 · 소구역 · 기준 시각 없음 (%s)', async (path) => {
    render(path, githubEmptyFx('NOT_LOADED'));
    const el = await section();
    expect(el).toHaveTextContent(/^GitHubGitHub 정보를 불러오지 못했어요\.잠시 뒤에 다시 열어 보세요\.$/);
    expect(within(el).queryByRole('button')).toBeNull();
    expect(h3s(el)).toEqual([]);
  });

  it('조회가 실패해도(이 구역만) G8과 같은 글자 — 프로필의 나머지는 그대로다', async () => {
    failGitHub();
    render(OTHER);
    expect(await section()).toHaveTextContent('GitHub 정보를 불러오지 못했어요.잠시 뒤에 다시 열어 보세요.');
    expect(screen.getByRole('heading', { level: 1, name: '김철수' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'GitHub 잔디' })).toHaveTextContent('지난 1년 동안');
  });

  describe('G9: IDENTITY_MISMATCH — 이전 목록', () => {
    const old = () =>
      githubFx({
        status: 'IDENTITY_MISMATCH',
        fetchedAt: '2026-09-30T06:00:00',
        pinnedRepositories: [repoFx('acme/kit', { isFork: true })],
        repositories: reposFx('x', 8),
        repositoryCount: 40,
        organizations: [orgFx('acme')],
        projects: [projectFx('보드', { closed: true })],
      });
    const IDENTITY = 'GitHub 아이디가 바뀌었어요. 다시 로그인하면 새로 불러와요.';
    const STALE = '지금 GitHub 정보와 다를 수 있어요.';

    it('본인: 안내 상자 + [다시 로그인], 목록은 있지만 링크가 없고 기준 시각은 이전 값', async () => {
      const { user } = render(ME, old());
      const el = await section();
      const notice = within(el).getByText(IDENTITY);
      expect(within(el).getByRole('button', { name: '다시 로그인' })).toBeInTheDocument();
      expect(within(el).queryByRole('link')).toBeNull();
      expect(within(el).getByText('어제 오전 6시 기준')).toBeInTheDocument();
      expect(h3s(el)).toEqual(['고정한 레포', '전체 레포', '조직', '프로젝트']);
      expect(within(el).getByRole('group')).toHaveAttribute('aria-describedby', notice.id);
      // 바탕 있는 표시는 흐린 목록에서 테두리 표시로 바뀐다 (시각규격 25-2)
      expect(within(el).getByText('포크')).toHaveAttribute('data-tone', 'line');
      // [더 보기]는 그대로 눌린다. 링크가 없으니 커서는 7번째 줄로
      await user.click(within(el).getByRole('button', { name: '더 보기' }));
      expect(items(el, '전체 레포')).toHaveLength(8);
      expect(items(el, '전체 레포')[6]).toHaveFocus();
    });

    it('본인: 잔디도 불일치면 화면 전체에 [다시 로그인]은 하나 — 잔디 안내에만', async () => {
      all['1']!.grassStatus = 'IDENTITY_MISMATCH';
      render(ME, old());
      const el = await section();
      expect(within(el).getByText(IDENTITY)).toBeInTheDocument();
      expect(within(el).queryByRole('button', { name: '다시 로그인' })).toBeNull();
      expect(screen.getAllByRole('button', { name: '다시 로그인' })).toHaveLength(1);
    });

    it("남: '지금 GitHub 정보와 다를 수 있어요.' — '아이디' 글자 · 링크 · 버튼([더 보기] 말고)이 없다", async () => {
      render(OTHER, old());
      const el = await section();
      expect(within(el).getByText(STALE)).toBeInTheDocument();
      expect(el).not.toHaveTextContent('아이디');
      expect(within(el).queryByRole('link')).toBeNull();
      expect(within(el).getAllByRole('button').map((b) => b.textContent)).toEqual(['더 보기']);
      expect(within(el).getByText('어제 오전 6시 기준')).toBeInTheDocument();
    });

    it('G18: 이전 목록이 없으면(fetchedAt null) 본인은 안내 상자만, 남은 제목만', async () => {
      const mine = render(ME, githubEmptyFx('IDENTITY_MISMATCH'));
      expect(await section()).toHaveTextContent(new RegExp(`^GitHub${IDENTITY}다시 로그인$`));
      mine.unmount();
      render(OTHER, githubEmptyFx('IDENTITY_MISMATCH'));
      expect(await section()).toHaveTextContent(/^GitHubGitHub 정보를 불러오지 못했어요\.$/);
    });
  });

  it.each(['ERROR', 'NOT_LOADED', 'NO_PERMISSION'] as const)('G10: 조직 · 프로젝트가 %s', async (st) => {
    render(ME, githubFx({ organizationsStatus: st, projectsStatus: st }));
    const el = await section();
    const hidden = st === 'NO_PERMISSION';
    expect(h3s(el)).toEqual(hidden ? ['전체 레포'] : ['전체 레포', '조직', '프로젝트']);
    for (const t of ['조직을 불러오지 못했어요.', '프로젝트를 불러오지 못했어요.']) expect(within(el).queryAllByText(t)).toHaveLength(hidden ? 0 : 1);
  });

  it.each(both)('G11: 조직이 없으면 빈 글자, 멤버십 도움말은 본인만 (%s)', async (path) => {
    render(path, githubFx());
    const el = await section();
    expect(within(el).getByText('공개된 소속 조직이 없어요.')).toBeInTheDocument();
    expect(within(el).queryAllByText('GitHub에서 조직 멤버십을 공개로 바꾸면 여기에 보여요.')).toHaveLength(path === ME ? 1 : 0);
  });

  it("G12 · OR1: 프로젝트 — '닫힘' 표시, '{날짜} 수정', 사이트 안. 번호를 읽을 수 없는 주소면 새 탭", async () => {
    render(ME, githubFx({ projects: [projectFx('로드맵', { closed: true, url: 'https://github.com/users/x/projects/12' }), projectFx('작년', { updatedAt: '2025-03-02T00:00:00', url: 'https://github.com/x/old-board' })] }));
    const el = await section();
    expect(items(el, '프로젝트').map((li) => li.textContent)).toEqual(['로드맵닫힘9월 20일 수정', '작년, 새 탭에서 열려요2025년 3월 2일 수정']);
    const inside = within(el).getByRole('link', { name: '로드맵' });
    expect(inside).toHaveAttribute('href', '/profile/1/projects/12');
    expect(inside).not.toHaveAttribute('target');
    expect(inside.querySelector('svg')).toBeNull();
    expect(within(el).getByRole('link', { name: /^작년/ })).toHaveAttribute('target', '_blank');
  });

  it('G15 · OR1: 조직은 응답 차례 그대로 login만, 사이트 안으로 간다. avatarUrl이 null이거나 못 불러오면 첫 글자', async () => {
    render(ME, githubFx({ organizations: [orgFx('zeta', 'https://avatars.githubusercontent.com/u/1'), orgFx('acme')] }));
    const el = await section();
    const [zeta, acme] = items(el, '조직');
    expect(zeta).toHaveTextContent(/^zeta$/);
    expect(acme!.querySelector('img')).toBeNull();
    expect(acme).toHaveTextContent(/^Aacme$/);
    fireEvent.error(zeta!.querySelector('img')!);
    expect(zeta!.querySelector('img')).toBeNull();
    expect(zeta).toHaveTextContent(/^Zzeta/);
    const link = within(acme!).getByRole('link', { name: 'acme' });
    expect(link).toHaveAttribute('href', '/profile/1/orgs/acme');
    expect(link).not.toHaveAttribute('target');
  });

  it.each(both)('OR1: 고정한 조직 레포는 사이트 안, 서버가 조직인지 모르면(false) 지금처럼 새 탭 (%s)', async (path) => {
    const id = path === ME ? '1' : '2';
    render(path, githubFx({ pinnedRepositories: [repoFx('acme/kit', { ownerIsOrganization: true }), repoFx('acme/old-cache'), repoFx('friend/own')] }));
    const el = await section();
    expect(items(el, '고정한 레포').map((li) => li.textContent)).toEqual(['acme/kit', 'acme/old-cache, 새 탭에서 열려요', 'friend/own, 새 탭에서 열려요']);
    const [kit, cache] = within(list(el, '고정한 레포')).getAllByRole('link');
    expect(kit).toHaveAttribute('href', `/profile/${id}/orgs/acme/repos/kit`);
    expect(kit).not.toHaveAttribute('target');
    expect(kit!.querySelector('svg')).toBeNull();
    expect(cache).toHaveAttribute('href', 'https://github.com/acme/old-cache');
  });

  it('펼친 프로젝트를 눌러 들어갔다가 뒤로 오면 펼친 그대로이고 커서가 그 줄에 있다', async () => {
    const { user, router } = render(OTHER, githubFx({ projects: projectsFx(8) }));
    let el = await section();
    await user.click(within(el).getByRole('button', { name: '더 보기' }));
    installGithub();
    await user.click(within(el).getByRole('link', { name: 'project-8' }));
    await screen.findByText('없는 프로젝트이거나 지금은 볼 수 없는 프로젝트예요.');
    await act(() => router.navigate(-1));
    el = await section();
    expect(items(el, '프로젝트')).toHaveLength(8);
    expect(within(el).getByRole('link', { name: 'project-8' })).toHaveFocus();
  });

  describe('G16 · G17: 본인 잔디 [새로고침]', () => {
    const press = (user: { click: (e: Element) => Promise<void> }) => user.click(screen.getByRole('button', { name: /^새로고침/ }));
    const grassAsOf = (t: string) => waitFor(() => expect(within(screen.getByRole('region', { name: 'GitHub 잔디' })).getByText(t)).toBeInTheDocument());
    beforeEach(() => {
      vi.spyOn(globalThis, 'fetch');
      backend.on('refreshMyGrass', () => {
        all['1']!.grass = { ...all['1']!.grass!, fetchedAt: '2026-10-01T10:02:00' };
        return { fetchedAt: '2026-10-01T10:02:00', nextAvailableAt: '2026-10-01T10:12:00' };
      });
    });

    it('github가 이전 값 그대로면 잔디 기준 시각만 바뀌고, 펼친 목록 · 이전 기준 시각이 그대로다. 토스트 하나, 다시 받기 한 번', async () => {
      const { user } = render(ME, githubFx({ fetchedAt: '2026-10-01T06:00:00', repositories: reposFx('x', 8) }));
      const el = await section();
      await user.click(within(el).getByRole('button', { name: '더 보기' }));
      const before = { github: profileCalls('github'), profile: profileCalls('profile') };
      await press(user);
      await grassAsOf('오늘 오전 10시 2분 기준');
      await waitFor(() => expect(toasts()).toEqual(['잔디를 다시 불러왔어요.']));
      expect(within(el).getByText('오늘 오전 6시 기준')).toBeInTheDocument();
      expect(items(el, '전체 레포')).toHaveLength(8);
      expect(el.querySelector('[aria-busy="true"]')).toBeNull();
      expect({ github: profileCalls('github'), profile: profileCalls('profile') }).toEqual({ github: before.github + 1, profile: before.profile + 1 });
    });

    it('다시 받기만 실패하면 보이던 목록을 그대로 둔다 — 못 불러왔다는 상자나 뼈대로 바꾸지 않는다', async () => {
      const { user } = render(ME, githubFx({ repositories: reposFx('x', 2) }));
      const el = await section();
      expect(items(el, '전체 레포')).toHaveLength(2);
      const before = profileCalls('github');
      failGitHub();
      await press(user);
      await grassAsOf('오늘 오전 10시 2분 기준');
      await waitFor(() => expect(toasts()).toEqual(['잔디를 다시 불러왔어요.']));
      await waitFor(() => expect(profileCalls('github')).toBe(before + 1));
      expect(items(el, '전체 레포')).toHaveLength(2);
      expect(screen.queryByText('GitHub 정보를 불러오지 못했어요.')).not.toBeInTheDocument();
    });

    it('github가 새 값이면 새 값으로 그린다', async () => {
      const { user } = render(ME, githubFx({ repositories: reposFx('x', 1) }));
      const el = await section();
      all['1']!.github = githubFx({ fetchedAt: '2026-10-01T10:02:00', repositories: reposFx('y', 3) });
      await press(user);
      await waitFor(() => expect(items(el, '전체 레포')).toHaveLength(3));
      expect(within(el).getByText('오늘 오전 10시 2분 기준')).toBeInTheDocument();
    });

    it('잔디만 못 불러오고 GitHub는 OK면 두 구역이 따로 보인다', async () => {
      all['1']!.grass = null;
      render(ME, githubFx({ repositories: reposFx('x', 1) }));
      const el = await section();
      expect(screen.getByText('GitHub 잔디를 불러오지 못했어요.')).toBeInTheDocument();
      expect(items(el, '전체 레포')).toHaveLength(1);
    });

    it('G17: NOT_LOADED에서 눌러도 문구가 그대로고, 떠났다가 다시 열어 OK가 오면 목록이 보인다', async () => {
      installBoard(boardFixture());
      backend.on('myTeams', [myTeam()]);
      const { user, router } = render(ME, githubEmptyFx('NOT_LOADED'));
      const el = await section();
      await press(user);
      await grassAsOf('오늘 오전 10시 2분 기준');
      expect(within(el).getByText('잠시 뒤에 다시 열어 보세요.')).toBeInTheDocument();
      expect(el).not.toHaveTextContent('새로고침을 누르면');
      await router.navigate('/posts');
      await screen.findByRole('list', { name: '트러블슈팅 글 목록' });
      all['1']!.github = githubFx({ pinnedRepositories: [repoFx('acme/kit')], repositories: reposFx('x', 1), organizations: [orgFx('acme')], projects: projectsFx(1) });
      await router.navigate(ME);
      await waitFor(async () => expect(h3s(await section())).toEqual(['고정한 레포', '전체 레포', '조직', '프로젝트']));
    });
  });
});
