import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { delay, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetMarksForTest } from '@/features/repoView/lib/marks';
import { resetRenderedForTest } from '@/features/repoView/lib/useRendered';
import { resetGithubForTest } from '@/shared/api/github';
import { backend, backendError, complexityOf } from '@/test/backend';
import { githubEmptyFx, githubFx, orgFx, projectFx, repoFx, type GitHubFx } from '@/test/fixtures/github';
import { installGithub, limited, treeOf } from '@/test/github';
import { open, pass, quiet, S, settle, startVisible } from '@/test/grassLive';
import { renderRoute } from '@/test/render';
import { parse } from 'graphql';

/** PR-04 조직 · PR-05 프로젝트 · 조직 레포 — 흐름.md 11절 OR2 ~ OR16 (OR1은 프로필, OR17은 브라우저 캡처) */
const SHA = 'e'.repeat(40);
const ORG = '/profile/6/orgs/acme';
const PROJECT = `${ORG}/projects/7`;
const REPOS = '/orgs/acme/repos?type=public&sort=pushed&per_page=30';
const PROJECTS = '/orgs/acme/projectsV2?per_page=100';
const ITEMS = '/orgs/acme/projectsV2/7/items?per_page=100&fields=31,32';
const FIELDS = '/orgs/acme/projectsV2/7/fields?per_page=100';
const NEXT = { Link: '<https://api.github.com/x?page=2>; rel="next"' };

const repo = (name: string, over: Record<string, unknown> = {}) => ({
  name, full_name: `acme/${name}`, private: false, visibility: 'public', html_url: `https://github.com/acme/${name}`, description: null, language: null,
  stargazers_count: 0, forks_count: 0, fork: false, pushed_at: '2026-09-30T12:00:00Z', default_branch: 'main', ...over,
});
const project = (number: number, title: string, over: Record<string, unknown> = {}) => ({
  number, title, public: true, state: 'open', closed_at: null, short_description: null, updated_at: '2026-09-20T01:00:00Z', ...over,
});
const status = (raw: string) => ({ id: 31, name: 'Status', data_type: 'single_select', value: { id: 'x', name: { raw, html: raw } } });
const people = (...logins: string[]) => ({ id: 32, name: 'Assignees', data_type: 'assignees', value: logins.map((login) => ({ login })) });
/** 실제 응답의 모양: 이슈는 repository, PR은 base.repo, 초안은 레포가 없다 */
const inRepo = (type: string, repo: unknown) => (type === 'Issue' ? { repository: repo } : type === 'PullRequest' ? { base: { ref: 'main', repo } } : {});
let itemId = 0;
const item = (content_type: string, title: string | null, over: Record<string, unknown> = {}) => ({
  id: (itemId += 1), content_type, archived_at: null,
  content: title === null ? null : { title, html_url: `https://github.com/acme/kit/issues/${itemId}`, ...inRepo(content_type, { private: false, visibility: 'public' }) },
  fields: [], ...over,
});
const json = (body: unknown, headers?: Record<string, string>) => () => HttpResponse.json(body as object, { headers });

const orgReplies = (over: Record<string, () => Response | Promise<Response>> = {}) => ({
  '/orgs/acme': json({ login: 'acme', name: '에이크미', description: '도구를 만들어요', public_repos: 2 }),
  [REPOS]: json([repo('kit', { language: 'Go', stargazers_count: 1204, forks_count: 3, description: '모음' }), repo('fork', { fork: true })]),
  [PROJECTS]: json([project(9, '번호가 큰 것'), project(7, '로드맵', { updated_at: '2026-09-25T01:00:00Z', short_description: '가을까지' })]),
  ...over,
});
const projectReplies = (items: unknown[], over: Record<string, () => Response | Promise<Response>> = {}) => ({
  '/orgs/acme/projectsV2/7': json(project(7, '로드맵', { short_description: '가을까지' })),
  [FIELDS]: json([{ id: 30, name: 'Title', data_type: 'title' }, { id: 32, name: 'Assignees', data_type: 'assignees' }, { id: 33, name: 'PRR Status', data_type: 'single_select' }, { id: 31, name: 'Status', data_type: 'single_select' }]),
  [ITEMS]: json(items),
  ...over,
});

function install(api: NonNullable<Parameters<typeof installGithub>[0]>['api'] = orgReplies(), github: GitHubFx | string = githubFx({ organizations: [orgFx('acme')] })) {
  backend.on('profile', () => {
    if (typeof github === 'string') throw backendError(github);
    return { id: '6', nickname: '박지훈', github };
  });
  backend.on('systemNotice', () => ({ id: '3' }));
  return installGithub({ api });
}

const heading = (name: string, level = 1) => screen.findByRole('heading', { level, name });
const crumbs = () => within(screen.getByRole('navigation', { name: '현재 위치' })).getAllByRole('listitem').map((li) => li.textContent).filter(Boolean);
const list = (name: string) => within(screen.getByRole('list', { name }));
const rows = (name: string) => list(name).getAllByRole('listitem').map((li) => li.textContent);
const tableRows = () => within(screen.getByRole('table', { name: '항목' })).getAllByRole('row').slice(1).map((tr) => within(tr).getAllByRole('cell').map((td) => td.textContent));
const paths = (g: ReturnType<typeof installGithub>) => g.calls.map((c) => c.path);
const main = () => screen.getByRole('main');
const NONE = '찾는 내용이 없어요.';

beforeEach(() => {
  resetGithubForTest();
  resetMarksForTest();
  resetRenderedForTest();
});

describe('조직 보기', () => {
  it('머리 · 공개 레포 · 공개 프로젝트. GitHub 3번, 토큰 없음 (OR3)', async () => {
    localStorage.setItem('jandilog.token', 'secret');
    const github = install();
    renderRoute(ORG);
    expect(await heading('acme')).toBeInTheDocument();
    expect(await screen.findByText('에이크미 · 도구를 만들어요')).toBeInTheDocument();
    expect(screen.getByText('출처: GitHub acme')).toBeInTheDocument();
    expect(screen.getByText('GitHub에 공개된 내용만 보여요.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('list', { name: '공개 프로젝트' })).toBeInTheDocument());
    expect(rows('공개 레포')).toEqual(['kit모음Go1,204별 1,204개3포크 3개9월 30일 푸시', 'fork포크9월 30일 푸시']);
    // 번호순으로 온 것을 최근 갱신순으로
    expect(rows('공개 프로젝트')).toEqual(['로드맵가을까지9월 25일 수정', '번호가 큰 것9월 20일 수정']);
    expect(screen.getByRole('heading', { level: 2, name: '공개 레포' }).parentElement).toHaveTextContent('공개 레포2개');
    expect(screen.getByRole('heading', { level: 2, name: '공개 프로젝트' }).parentElement).toHaveTextContent('공개 프로젝트열린 것 2개');
    expect(list('공개 레포').getByRole('link', { name: 'kit' })).toHaveAttribute('href', `${ORG}/repos/kit`);
    expect(list('공개 프로젝트').getByRole('link', { name: '로드맵' })).toHaveAttribute('href', PROJECT);
    for (const name of ['공개 레포', '공개 프로젝트']) expect(list(name).queryByText(/새 탭/)).toBeNull();
    expect(within(main()).getAllByRole('link', { name: /GitHub에서 더 보기/ }).map((a) => a.getAttribute('href'))).toEqual(['https://github.com/orgs/acme/projects']);
    expect(paths(github).sort()).toEqual(['/orgs/acme', PROJECTS, REPOS].sort());
    expect(github.calls.every((c) => c.authorization === null && c.credentials === 'omit')).toBe(true);
    expect(crumbs()).toEqual(['홈', '프로필', '박지훈', 'acme']);
    expect(document.title).toBe('acme · 잔디로그');
    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('우리 서버의 조회 하나로 확인한다. 복잡도 한도(50) 안이다', async () => {
    let query = '';
    install();
    backend.on('profile', (_a, ctx) => {
      query = ctx.query;
      return { id: '6', nickname: '박지훈', github: githubFx({ organizations: [orgFx('acme')] }) };
    });
    renderRoute(ORG);
    await heading('acme');
    expect(query.match(/ownerIsOrganization/g)).toHaveLength(1);
    expect(complexityOf(parse(query))).toBe(43);
  });

  it('OR3: 우리 서버의 답이 오기 전에는 GitHub를 부르지 않고, 주소에 적힌 이름도 보이지 않는다', async () => {
    const github = install();
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    backend.on('profile', async () => {
      await gate;
      return { id: '6', nickname: '박지훈', github: githubFx({ organizations: [orgFx('acme')] }) };
    });
    renderRoute(ORG);
    await screen.findByText('불러오는 중이에요.');
    await act(() => delay(30));
    expect(github.count()).toBe(0);
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    expect(screen.queryByRole('link', { name: /GitHub에서 보기/ })).toBeNull();
    release();
    expect(await heading('acme')).toBeInTheDocument();
  });

  it.each([
    [ORG, '없는 조직이거나 지금은 볼 수 없는 조직이에요.'],
    [PROJECT, '없는 프로젝트이거나 지금은 볼 수 없는 프로젝트예요.'],
    ['/profile/6/projects/7', '없는 프로젝트이거나 지금은 볼 수 없는 프로젝트예요.'],
    [`${ORG}/repos/kit`, '없는 레포이거나 지금은 볼 수 없는 레포예요.'],
    [`${ORG}/repos/kit/blob/a.ts`, '없는 레포이거나 지금은 볼 수 없는 레포예요.'],
  ])('OR2: 프로필에 없는 %s → GitHub 0번, 없음, [GitHub에서 보기] 없음', async (at, body) => {
    // 남의 개인 레포를 고정한 것은 조직이 아니다
    const github = install(orgReplies(), githubFx({ organizations: [orgFx('other')], pinnedRepositories: [repoFx('acme/kit')], projects: [projectFx('다른 것', { url: 'https://github.com/users/x/projects/8' })] }));
    renderRoute(at);
    expect(await screen.findByText(body)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: NONE })).toBeInTheDocument();
    expect(within(main()).getByRole('button', { name: '뒤로' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /GitHub에서 보기/ })).toBeNull();
    expect(github.count()).toBe(0);
    expect(crumbs()).toEqual(['홈', '프로필', '박지훈']);
  });

  it.each(['/profile/6/orgs/a%2Fb', '/profile/6/orgs/a_b', '/profile/abc/orgs/acme', `${ORG}/projects/0`, `${ORG}/projects/7x`, `${ORG}/repos/a%20b`, '/profile/6/projects/x'])(
    '잘못된 주소 %s: 우리 서버도 GitHub도 부르지 않는다',
    async (at) => {
      const github = install();
      renderRoute(at);
      expect(await screen.findByRole('heading', { name: NONE })).toBeInTheDocument();
      expect(backend.calls('profile')).toHaveLength(0);
      expect(github.count()).toBe(0);
    },
  );

  it('없는 회원이면 없음', async () => {
    install(orgReplies(), 'NOT_FOUND');
    renderRoute(ORG);
    expect(await screen.findByText('없는 조직이거나 지금은 볼 수 없는 조직이에요.')).toBeInTheDocument();
  });

  it.each([
    ['NOT_LOADED', githubEmptyFx('NOT_LOADED')],
    ['조직 목록만 ERROR', githubFx({ organizationsStatus: 'ERROR' })],
    ['조직 목록만 NO_PERMISSION', githubFx({ organizationsStatus: 'NO_PERMISSION' })],
  ])('서버가 아직 모름(%s) → [다시 시도]는 우리 서버만 다시 묻는다', async (_what, github) => {
    let now: GitHubFx = github;
    const calls = install();
    backend.on('profile', () => ({ id: '6', nickname: '박지훈', github: now }));
    const { user } = renderRoute(ORG);
    expect(await heading('조직을 아직 불러오지 못했어요.')).toBeInTheDocument();
    expect(screen.getByText('조금 뒤에 다시 시도해 주세요.')).toBeInTheDocument();
    expect(crumbs()).toEqual(['홈', '프로필', '박지훈', 'acme']);
    expect(calls.count()).toBe(0);
    now = githubFx({ organizations: [orgFx('acme')] });
    await user.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await heading('acme')).toBeInTheDocument();
  });

  it('프로젝트 목록만 모름 → 개인 프로젝트는 아직, 조직 프로젝트는 열린다', async () => {
    install(projectReplies([]), githubFx({ organizations: [orgFx('acme')], projectsStatus: 'ERROR' }));
    const { unmount } = renderRoute('/profile/6/projects/7');
    expect(await heading('프로젝트를 아직 불러오지 못했어요.')).toBeInTheDocument();
    unmount();
    renderRoute(PROJECT);
    expect(await heading('로드맵')).toBeInTheDocument();
  });

  it('아이디가 바뀜 → 이전 목록이 있어도 열지 않는다. 남에게는 사정을 드러내지 않는다', async () => {
    const github = install(orgReplies(), githubFx({ status: 'IDENTITY_MISMATCH', organizations: [orgFx('acme')] }));
    const { unmount } = renderRoute(ORG);
    expect(await heading('GitHub 정보를 불러오지 못했어요.')).toBeInTheDocument();
    expect(screen.queryByText(/아이디/)).toBeNull();
    unmount();
    renderRoute(ORG, { as: 'penalty' });
    expect(await heading('GitHub 아이디가 바뀌었어요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 로그인' })).toBeInTheDocument();
    expect(github.count()).toBe(0);
  });

  it('OR4: 공개라고 분명히 말하지 않은 레포 · 프로젝트는 줄이 없다', async () => {
    install(
      orgReplies({
        [REPOS]: json([repo('ok'), repo('secret-1', { private: true }), repo('secret-2', { visibility: 'internal' }), repo('secret-3', { visibility: undefined }), repo('secret-4', { private: undefined }), repo('secret-5', { visibility: 'Public?' })]),
        [PROJECTS]: json([project(1, '보임'), project(2, 'secret-6', { public: false }), project(3, 'secret-7', { public: undefined }), project(4, 'secret-8', { public: 'true' }), project(5, '닫힌 것', { state: 'closed' })]),
      }),
    );
    renderRoute(ORG);
    await waitFor(() => expect(screen.getByRole('list', { name: '공개 프로젝트' })).toBeInTheDocument());
    expect(rows('공개 레포')).toEqual(['ok9월 30일 푸시']);
    expect(rows('공개 프로젝트')).toEqual(['보임9월 20일 수정']);
    expect(document.body).not.toHaveTextContent(/secret|비공개|숨/);
  });

  it('레포가 30개 넘음 → [더 보기]로 30개까지, 그 아래 [GitHub에서 더 보기]', async () => {
    install(orgReplies({ '/orgs/acme': json({ public_repos: 184 }), [REPOS]: json(Array.from({ length: 30 }, (_, i) => repo(`r${i + 1}`)), NEXT), [PROJECTS]: json([project(1, '하나')], NEXT) }));
    const { user } = renderRoute(ORG);
    await waitFor(() => expect(screen.getByRole('list', { name: '공개 레포' })).toBeInTheDocument());
    expect(rows('공개 레포')).toHaveLength(6);
    await user.click(await screen.findByRole('button', { name: '더 보기' }));
    expect(rows('공개 레포')).toHaveLength(30);
    expect(screen.getByRole('link', { name: 'r7' })).toHaveFocus();
    expect(within(main()).getAllByRole('link', { name: /GitHub에서 더 보기/ })[0]).toHaveAttribute('href', 'https://github.com/orgs/acme/repositories');
    // 다 받지 못했으면 프로젝트 수를 적지 않는다
    expect(screen.getByRole('heading', { level: 2, name: '공개 프로젝트' }).parentElement).toHaveTextContent(/^공개 프로젝트열린 것$/);
  });

  it('OR14: 열린 프로젝트 0개 · 레포 0개', async () => {
    install(orgReplies({ '/orgs/acme': json({ name: 'ACME', public_repos: 0 }), [REPOS]: json([]), [PROJECTS]: json([]) }));
    renderRoute(ORG);
    expect(await screen.findByText('열려 있는 공개 프로젝트가 없어요.')).toBeInTheDocument();
    expect(screen.getByText('공개 레포가 없어요.')).toBeInTheDocument();
    expect(within(main()).getAllByRole('link', { name: /GitHub에서 더 보기/ }).map((a) => a.getAttribute('href'))).toEqual(['https://github.com/orgs/acme/projects']);
    // 아이디와 같은 이름은 되풀이하지 않는다
    expect(screen.queryByText('ACME')).toBeNull();
  });

  it('GitHub 404(이름이 바뀐 조직) → 없음', async () => {
    install({});
    renderRoute(ORG);
    expect(await screen.findByText('없는 조직이거나 지금은 볼 수 없는 조직이에요.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /GitHub에서 보기/ })).toBeNull();
    expect(crumbs()).toEqual(['홈', '프로필', '박지훈']);
  });

  it('OR13: 프로젝트만 실패 → 레포는 보이고 그 자리에만 안내. [다시 시도]는 못 받은 것만', async () => {
    const github = install(orgReplies({ [PROJECTS]: () => new HttpResponse('', { status: 500 }) }));
    const { user } = renderRoute(ORG);
    expect(await screen.findByText('GitHub에서 불러오지 못했어요.')).toBeInTheDocument();
    expect(rows('공개 레포')).toHaveLength(2);
    github.api[PROJECTS] = json([project(1, '하나')]);
    await user.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByRole('link', { name: '하나' })).toBeInTheDocument();
    expect(github.count()).toBe(4);
  });

  it('이름 · 설명 · 수만 못 받으면 말없이 뺀다', async () => {
    install(orgReplies({ '/orgs/acme': () => new HttpResponse('', { status: 500 }) }));
    renderRoute(ORG);
    await waitFor(() => expect(screen.getByRole('list', { name: '공개 레포' })).toBeInTheDocument());
    expect(screen.queryByText(/불러오지 못했어요/)).toBeNull();
    expect(screen.getByRole('heading', { level: 2, name: '공개 레포' }).parentElement).toHaveTextContent(/^공개 레포$/);
  });

  it('OR11 · OR13: 모두 한도 → 안내 하나, 다른 조직을 열어도 API 0번 · 같은 시각', async () => {
    const reset = String(Date.parse('2026-10-01T10:37:00+09:00') / 1000);
    const over = limited({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': reset });
    const github = install({ '/orgs/acme': over, [REPOS]: over, [PROJECTS]: over }, githubFx({ organizations: [orgFx('acme'), orgFx('beta')] }));
    const { router } = renderRoute(ORG);
    expect(await screen.findByText('지금은 GitHub에서 더 불러올 수 없어요.')).toBeInTheDocument();
    expect(screen.getAllByText('오전 10시 37분부터 다시 볼 수 있어요.')).toHaveLength(1);
    expect(await heading('acme')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다시 시도' })).toBeNull();
    const before = github.count();
    await act(() => router.navigate('/profile/6/orgs/beta'));
    expect(await heading('beta')).toBeInTheDocument();
    expect(await screen.findByText('오전 10시 37분부터 다시 볼 수 있어요.')).toBeInTheDocument();
    expect(github.count()).toBe(before);
  });

  it('OR12: 401 → GitHub로만. [다시 시도] 없음', async () => {
    const blocked = () => new HttpResponse('{}', { status: 401 });
    install({ '/orgs/acme': blocked, [REPOS]: blocked, [PROJECTS]: blocked });
    renderRoute(ORG);
    expect(await screen.findByText('지금은 GitHub에서만 볼 수 있어요.')).toBeInTheDocument();
    expect(screen.getByText('GitHub에서 불러오지 못했어요.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다시 시도' })).toBeNull();
    expect(within(main()).getAllByRole('link', { name: /GitHub에서 보기/ })).toHaveLength(2);
  });

  it('OR16: /profile/me/orgs/a → 내 id로 replace, 경로 표시는 내 프로필', async () => {
    install();
    const { router } = renderRoute('/profile/me/orgs/acme?x=1#y');
    await waitFor(() => expect(router.state.location.pathname).toBe('/profile/1/orgs/acme'));
    expect(router.state.historyAction).toBe('REPLACE');
    await heading('acme');
    expect(crumbs().slice(0, 2)).toEqual(['홈', '프로필']);
  });
});

/** 흐름문구 48-8 '처음 받는 중이면 뼈대로 기다린다'. 다시 묻는 차례 자체는 shared/api/useRecheck.test.tsx가 본다 */
describe('서버가 처음 받는 중', () => {
  const FAILED = '조직을 아직 불러오지 못했어요.';
  const RECEIVING: GitHubFx = { ...githubEmptyFx('NOT_LOADED'), refreshing: true };
  const LISTED = githubFx({ organizations: [orgFx('acme')], projects: [projectFx('로드맵', { url: 'https://github.com/users/acme/projects/7' })] });
  const busy = () => main().querySelector('[aria-busy="true"]');
  const title = () => within(main()).queryByRole('heading', { level: 1 })?.textContent ?? null;
  const asked = () => backend.calls('profile').length;
  const retry = () => fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
  let now: GitHubFx | string;
  /** 답을 붙잡아 둔다 — 오기 전의 화면을 본다 */
  let held: Promise<void> | null;
  const hold = () => {
    let release = () => {};
    held = new Promise<void>((r) => (release = r));
    return release;
  };
  let github: ReturnType<typeof installGithub>;

  beforeEach(() => {
    startVisible();
    now = RECEIVING;
    held = null;
    github = install(orgReplies());
    backend.on('profile', async () => {
      await held;
      if (typeof now === 'string') throw backendError(now);
      return { id: '6', nickname: '박지훈', github: now };
    });
  });
  const start = async (at = ORG) => {
    const view = open(at);
    await settle(() => expect(asked()).toBe(1));
    await quiet();
    return view;
  };
  /** 뼈대뿐이다 — 못 불러왔다는 글도, 주소에 적힌 이름도, GitHub 요청도 없다 */
  const expectWaiting = () => {
    expect(busy()).not.toBeNull();
    expect(title()).toBeNull();
    expect(screen.queryByText(/아직 불러오지 못했어요/)).toBeNull();
    expect(crumbs()).toEqual(['홈', '프로필', '박지훈']);
    expect(github.count()).toBe(0);
  };
  const expectFailed = () => {
    expect(title()).toBe(FAILED);
    expect(screen.getByText('조금 뒤에 다시 시도해 주세요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
    expect(busy()).toBeNull();
    expect(github.count()).toBe(0);
  };

  it.each([
    [ORG, '/orgs/acme'],
    [`${ORG}/repos/kit`, '/repos/acme/kit'],
    [PROJECT, '/orgs/acme/projectsV2/7'],
    ['/profile/6/projects/7', '/users/acme/projectsV2/7'],
  ])('%s: 뼈대로 기다리다가 오면 연다. 그 전에는 GitHub 0번', async (at, first) => {
    await start(at);
    expectWaiting();
    await pass(2 * S);
    expect(asked()).toBe(2);
    expectWaiting();
    now = LISTED;
    await pass(3 * S);
    expect(asked()).toBe(3);
    expect(screen.queryByText(/아직 불러오지 못했어요/)).toBeNull();
    expect(paths(github).some((p) => p.startsWith(first))).toBe(true);
    await pass(60 * S);
    expect(asked()).toBe(3);
  });

  it('두 번 뒤에도 없으면 못 불러왔다고 하고 더 묻지 않는다', async () => {
    await start();
    await pass(2 * S);
    await pass(2 * S);
    expectWaiting();
    await pass(1 * S);
    expectFailed();
    expect(crumbs()).toEqual(['홈', '프로필', '박지훈', 'acme']);
    await pass(60 * S);
    expect(asked()).toBe(3);
  });

  it('서버가 더 받지 않으면(false) 기다리지 않고 바로 그렇게 말한다', async () => {
    await start();
    now = githubEmptyFx('NOT_LOADED');
    await pass(2 * S);
    expectFailed();
    await pass(60 * S);
    expect(asked()).toBe(2);
  });

  it('온 목록에 없으면 없음. GitHub 0번', async () => {
    await start();
    now = githubFx({ organizations: [orgFx('other')] });
    await pass(2 * S);
    expect(title()).toBe(NONE);
    expect(github.count()).toBe(0);
  });

  it.each([
    ['INTERNAL', 3],
    ['RATE_LIMITED', 2],
  ])('다시 묻기가 %s: 실패는 한 번으로 세고, 빈도 제한이면 바로 그친다', async (code, times) => {
    await start();
    now = code;
    await pass(2 * S);
    if (code === 'INTERNAL') {
      expectWaiting();
      await pass(3 * S);
    }
    expectFailed();
    await pass(60 * S);
    expect(asked()).toBe(times);
  });

  it.each<[string, GitHubFx, string]>([
    ['NOT_LOADED + false', githubEmptyFx('NOT_LOADED'), FAILED],
    ['조직 목록만 ERROR + true', githubFx({ organizationsStatus: 'ERROR', refreshing: true }), FAILED],
    ['조직 목록만 NO_PERMISSION + true', githubFx({ organizationsStatus: 'NO_PERMISSION', refreshing: true }), FAILED],
    ['IDENTITY_MISMATCH + true', githubFx({ status: 'IDENTITY_MISMATCH', refreshing: true }), 'GitHub 정보를 불러오지 못했어요.'],
    ['목록에 없음 + true', githubFx({ refreshing: true }), NONE],
  ])('%s: 기다리지 않고 다시 묻지도 않는다', async (_what, value, text) => {
    now = value;
    await start();
    expect(title()).toBe(text);
    await pass(60 * S);
    expect(asked()).toBe(1);
    expect(title()).toBe(text);
    expect(github.count()).toBe(0);
  });

  it('열린 뒤에는 받는 중이어도 다시 묻지 않는다', async () => {
    now = { ...LISTED, refreshing: true };
    await start();
    await settle(() => expect(title()).toBe('acme'));
    await pass(60 * S);
    expect(asked()).toBe(1);
  });

  it('[다시 시도]의 답이 또 받는 중이면 다시 두 번까지 기다린다', async () => {
    await start();
    await pass(2 * S);
    await pass(3 * S);
    expectFailed();
    const release = hold();
    retry();
    await quiet();
    // 답을 기다리는 동안은 누른 버튼이 처리 중이다
    expect(asked()).toBe(4);
    expect(title()).toBe(FAILED);
    expect(within(main()).getByRole('button')).toHaveAttribute('aria-disabled', 'true');
    release();
    await quiet();
    expectWaiting();
    await pass(2 * S);
    expectWaiting();
    await pass(3 * S);
    expectFailed();
    expect(asked()).toBe(6);
    retry();
    await quiet();
    expectWaiting();
    now = LISTED;
    await pass(2 * S);
    await settle(() => expect(title()).toBe('acme'));
  });

  it('[다시 시도]가 실패하면 뼈대로 돌아가지 않는다', async () => {
    await start();
    await pass(2 * S);
    await pass(3 * S);
    now = 'INTERNAL';
    retry();
    await quiet();
    expectFailed();
    await pass(60 * S);
    expectFailed();
    expect(asked()).toBe(4);
  });

  it('받아 둔 값이 받는 중이어도 들어가자마자 못 불러왔다고 하지 않는다', async () => {
    const { router } = await start();
    await pass(2 * S);
    await pass(3 * S);
    expectFailed();
    const release = hold();
    await act(() => router.navigate('/profile/6/orgs/other'));
    await quiet();
    expect(asked()).toBe(4);
    expectWaiting();
    release();
    await quiet();
    expectWaiting();
  });
});

describe('조직 레포', () => {
  const inside = {
    '/repos/acme/kit/commits/HEAD': () => new HttpResponse(SHA),
    [`/repos/acme/kit/git/trees/${SHA}`]: treeOf([{ path: 'src', type: 'tree' }, { path: 'LICENSE', size: 5 }]),
  };

  it('OR15: 조직 → 레포 → 뒤로. 확인된 레포는 다시 묻지 않고(3번), 뒤로는 새 요청 없이 펼친 목록 · 커서 그대로', async () => {
    const names = Array.from({ length: 8 }, (_, i) => `r${i + 1}`);
    const github = install(orgReplies({ [REPOS]: json([...names.map((n) => repo(n)), repo('kit', { description: '모음' })]), ...inside }));
    const { user, router } = renderRoute(ORG);
    await waitFor(() => expect(screen.getByRole('list', { name: '공개 레포' })).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: '더 보기' }));
    await user.click(screen.getByRole('link', { name: 'kit' }));
    expect(await heading('kit')).toBeInTheDocument();
    expect(await screen.findByRole('list', { name: '파일' })).toBeInTheDocument();
    expect(await screen.findByText('README가 없어요.')).toBeInTheDocument();
    expect(paths(github).slice(3)).toEqual(['/repos/acme/kit/commits/HEAD', `/repos/acme/kit/git/trees/${SHA}`, `/repos/acme/kit/readme?ref=${SHA}`]);
    expect(crumbs()).toEqual(['홈', '프로필', '박지훈', 'acme', 'kit']);
    expect(within(screen.getByRole('navigation', { name: '현재 위치' })).getByRole('link', { name: 'acme' })).toHaveAttribute('href', ORG);
    expect(screen.getByText('출처: GitHub acme/kit')).toBeInTheDocument();
    expect(screen.queryByText(/기준$/)).toBeNull();
    // 레포 안의 링크도 조직 아래 주소다
    expect(list('파일').getByRole('link', { name: /src/ })).toHaveAttribute('href', `${ORG}/repos/kit/tree/src`);
    expect(screen.getByRole('link', { name: '라이선스 보기' })).toHaveAttribute('href', `${ORG}/repos/kit/blob/LICENSE`);
    const before = github.count();
    await act(() => router.navigate(-1));
    expect(await heading('acme')).toBeInTheDocument();
    expect(rows('공개 레포')).toHaveLength(9);
    expect(screen.getByRole('link', { name: 'kit' })).toHaveFocus();
    expect(github.count()).toBe(before);
  });

  it('고정으로만 들어온 조직 레포: 그 레포만 열고 조직 칸 · 조직 화면은 없다', async () => {
    const only = githubFx({ pinnedRepositories: [repoFx('acme/kit', { ownerIsOrganization: true })] });
    const github = install({ '/repos/acme/kit': json(repo('kit')), ...inside }, only);
    const { router } = renderRoute(`${ORG}/repos/kit`);
    expect(await screen.findByRole('list', { name: '파일' })).toBeInTheDocument();
    expect(paths(github)[0]).toBe('/repos/acme/kit');
    expect(crumbs()).toEqual(['홈', '프로필', '박지훈', 'kit']);
    const before = github.count();
    for (const at of [ORG, `${ORG}/repos/other`, PROJECT]) {
      await act(() => router.navigate(at));
      expect(await screen.findByRole('heading', { name: NONE })).toBeInTheDocument();
    }
    expect(github.calls.slice(before).filter((c) => !c.path.startsWith('/repos/acme/kit/'))).toEqual([]);
  });

  it.each([
    ['private true', { private: true }],
    ['internal', { visibility: 'internal' }],
    ['visibility 없음', { visibility: undefined }],
    ['private 없음', { private: undefined }],
  ])('OR4: 주소로 바로 연 비공개 레포(%s)는 404와 같은 화면이고 더 부르지 않는다', async (_what, over) => {
    const github = install({ ...inside });
    const { unmount } = renderRoute(`${ORG}/repos/kit`);
    await screen.findByText('없는 레포이거나 지금은 볼 수 없는 레포예요.');
    const missing = main().innerHTML;
    unmount();
    resetGithubForTest();
    github.api['/repos/acme/kit'] = json(repo('kit', { description: '비밀 설명', ...over }));
    renderRoute(`${ORG}/repos/kit`);
    await screen.findByText('없는 레포이거나 지금은 볼 수 없는 레포예요.');
    expect(main().innerHTML).toBe(missing);
    expect(document.body).not.toHaveTextContent('비밀');
    expect(github.count()).toBe(2);
    expect(crumbs()).toEqual(['홈', '프로필', '박지훈', 'acme']);
  });

  it('확인하지 못한 때(한도 · 401)는 머리가 남고 본문만 바뀐다', async () => {
    const github = install({ '/repos/acme/kit': () => new HttpResponse('{}', { status: 401 }) });
    renderRoute(`${ORG}/repos/kit/tree/src`);
    expect(await screen.findByText('지금은 GitHub에서만 볼 수 있어요.')).toBeInTheDocument();
    expect(await heading('kit')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: '레포 안 위치' })).toBeInTheDocument();
    expect(github.count()).toBe(1);
  });

  it('/tree만 있으면 첫 화면 주소로', async () => {
    install({ '/repos/acme/kit': json(repo('kit')), ...inside });
    const { router } = renderRoute(`${ORG}/repos/kit/tree/`);
    await waitFor(() => expect(router.state.location.pathname).toBe(`${ORG}/repos/kit`));
  });
});

describe('프로젝트 보기', () => {
  it('표: 제목 · 상태 · 담당자. 3번, 상태 · 담당자의 번호를 적어 묻는다 (OR9 · OR10)', async () => {
    const github = install(
      projectReplies([
        item('Issue', '알림이 늦어요', { fields: [status('진행 중'), people('sprout', 'leaf')] }),
        item('PullRequest', '시각을 맞춤', { fields: [status('Shipped'), people()] }),
        item('DraftIssue', '정할 것'),
        item('Issue', '이상한 주소', { content: { title: '이상한 주소', html_url: 'https://evil.example/', repository: { private: false, visibility: 'public' } } }),
      ]),
    );
    renderRoute(PROJECT);
    expect(await heading('로드맵')).toBeInTheDocument();
    await screen.findByRole('table', { name: '항목' });
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['제목', '상태', '담당자']);
    expect(tableRows()).toEqual([
      ['이슈알림이 늦어요, 새 탭에서 열려요', '진행 중', '@sprout, @leaf'],
      ['PR시각을 맞춤, 새 탭에서 열려요', 'Shipped', '—담당자 없음'],
      ['초안정할 것', '—상태 없음', '—담당자 없음'],
      ['이슈이상한 주소', '—상태 없음', '—담당자 없음'],
    ]);
    const table = within(screen.getByRole('table', { name: '항목' }));
    expect(table.getAllByRole('link')).toHaveLength(2);
    expect(table.getAllByRole('link')[0]).toHaveAttribute('target', '_blank');
    expect(paths(github)).toEqual(['/orgs/acme/projectsV2/7', FIELDS, ITEMS]);
    expect(github.calls.every((c) => c.authorization === null && c.credentials === 'omit')).toBe(true);
    expect(screen.getByText('가을까지')).toBeInTheDocument();
    expect(screen.getByText('9월 20일 수정')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /GitHub에서 보기/ })).toHaveAttribute('href', 'https://github.com/orgs/acme/projects/7');
    expect(crumbs()).toEqual(['홈', '프로필', '박지훈', 'acme', '로드맵']);
    expect(document.title).toBe('로드맵 · 잔디로그');
    expect(screen.queryByText(/앞부분만/)).toBeNull();
  });

  it('개인 프로젝트: 같은 화면, 조직 칸이 없고 주인은 프로필 주소에서 읽는다. 닫힌 것도 열린다', async () => {
    const github = install(
      { '/users/jihoon/projectsV2/3': json(project(3, '졸업 작품', { state: 'closed' })), '/users/jihoon/projectsV2/3/fields?per_page=100': json([]), '/users/jihoon/projectsV2/3/items?per_page=100': json([item('DraftIssue', '메모')]) },
      githubFx({ projects: [projectFx('졸업 작품', { url: 'https://github.com/users/jihoon/projects/3' })] }),
    );
    renderRoute('/profile/6/projects/3');
    await screen.findByRole('table', { name: '항목' });
    expect(screen.getByText('닫힘')).toBeInTheDocument();
    expect(crumbs()).toEqual(['홈', '프로필', '박지훈', '졸업 작품']);
    expect(screen.getByRole('link', { name: /GitHub에서 보기/ })).toHaveAttribute('href', 'https://github.com/users/jihoon/projects/3');
    // OR9: Status 필드가 없으면 상태 칸이 없다
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['제목', '담당자']);
    expect(github.count()).toBe(3);
  });

  it.each([
    ['public false', { public: false }],
    ['public 없음', { public: undefined }],
  ])('OR5: %s → 404와 같은 화면, 필드 · 항목을 부르지 않고 제목이 어디에도 없다', async (_what, over) => {
    const github = install({});
    const { unmount } = renderRoute(PROJECT);
    await screen.findByText('없는 프로젝트이거나 지금은 볼 수 없는 프로젝트예요.');
    const missing = main().innerHTML;
    unmount();
    resetGithubForTest();
    const before = github.count();
    github.api['/orgs/acme/projectsV2/7'] = json(project(7, '비밀 계획', over));
    renderRoute(PROJECT);
    await screen.findByText('없는 프로젝트이거나 지금은 볼 수 없는 프로젝트예요.');
    expect(main().innerHTML).toBe(missing);
    expect(document.documentElement).not.toHaveTextContent('비밀');
    expect(document.title).not.toMatch('비밀');
    expect(crumbs()).toEqual(['홈', '프로필', '박지훈', 'acme']);
    expect(within(screen.getByRole('navigation', { name: '현재 위치' })).getByText('acme')).toHaveAttribute('aria-current', 'page');
    expect(github.count() - before).toBe(1);
  });

  const secret = { fields: [{ id: 30, name: 'Title', data_type: 'title', value: { raw: '비밀 제목', html: '비밀 제목' } }, status('비밀 상태'), people('secret-person')] };
  const hidden = () => [
    item('Issue', null, secret),
    item('Issue', '비밀 이슈', { ...secret, content: { title: '비밀 이슈', html_url: 'https://github.com/acme/s/issues/1', repository: { private: true, visibility: 'private' } } }),
    item('PullRequest', '비밀 PR', { ...secret, content: { title: '비밀 PR', html_url: 'https://github.com/acme/s/pull/2', ...inRepo('PullRequest', { private: false, visibility: 'internal' }) } }),
    item('PullRequest', '비밀 PR 2', { ...secret, content: { title: '비밀 PR 2', html_url: 'https://github.com/acme/s/pull/3', ...inRepo('PullRequest', { private: true, visibility: 'public' }) } }),
    item('PullRequest', '비밀 PR 레포 모름', { ...secret, content: { title: '비밀 PR 레포 모름', html_url: 'https://github.com/acme/s/pull/4', base: { repo: null } } }),
    item('PullRequest', '비밀 PR 둘이 다름', { ...secret, content: { title: '비밀 PR 둘이 다름', html_url: 'https://github.com/acme/s/pull/5', ...inRepo('PullRequest', { private: false, visibility: 'public' }), repository: { private: true } } }),
    item('Issue', '비밀 레포 모름', { ...secret, content: { title: '비밀 레포 모름', html_url: 'https://github.com/acme/s/issues/3' } }),
    item('DraftIssue', '비밀 보관', { ...secret, archived_at: '2026-09-01T00:00:00Z' }),
    item('Redacted', '비밀 종류', secret),
    item('constructor', '비밀 이름', secret),
  ];

  it('OR6: 볼 수 없는 항목은 줄도 흔적도 없다', async () => {
    install(projectReplies([...hidden(), item('Issue', '보이는 이슈')]));
    renderRoute(PROJECT);
    await screen.findByRole('table', { name: '항목' });
    expect(tableRows().map((r) => r[0])).toEqual(['이슈보이는 이슈, 새 탭에서 열려요']);
    expect(document.body).not.toHaveTextContent(/비밀|secret|비공개|숨/);
  });

  it('OR7: 항목 0개와 모두 숨긴 때가 글자까지 같다. 다음 쪽이 있어도 같다', async () => {
    const shown: string[] = [];
    for (const reply of [json([]), json(hidden()), json(hidden(), NEXT)]) {
      resetGithubForTest();
      install(projectReplies([], { [ITEMS]: reply }));
      const { unmount } = renderRoute(PROJECT);
      expect(await screen.findByText('여기에서 볼 수 있는 항목이 없어요.')).toBeInTheDocument();
      shown.push(main().innerHTML);
      unmount();
    }
    expect(new Set(shown).size).toBe(1);
  });

  it('OR8: 다음 쪽이 있으면 앞부분만이라고 말하고 받은 수를 적지 않는다', async () => {
    install(projectReplies([], { [ITEMS]: json([...hidden(), ...Array.from({ length: 93 }, (_, i) => item('Issue', `일 ${String.fromCharCode(97 + (i % 26))}`))], NEXT) }));
    renderRoute(PROJECT);
    expect(await screen.findByText('항목이 많아 앞부분만 보여요. 나머지는 GitHub에서 볼 수 있어요.')).toBeInTheDocument();
    expect(main()).not.toHaveTextContent(/100|93/);
  });

  it('항목만 실패 → 제목은 남고 표 자리가 안내. [다시 시도]는 못 받은 것만', async () => {
    const github = install(projectReplies([], { [ITEMS]: () => new HttpResponse('', { status: 500 }) }));
    const { user } = renderRoute(PROJECT);
    expect(await screen.findByText('GitHub에서 불러오지 못했어요.')).toBeInTheDocument();
    expect(await heading('로드맵')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    github.api[ITEMS] = json([item('DraftIssue', '메모')]);
    await user.click(screen.getByRole('button', { name: '다시 시도' }));
    await screen.findByRole('table', { name: '항목' });
    expect(paths(github)).toEqual(['/orgs/acme/projectsV2/7', FIELDS, ITEMS, ITEMS]);
  });

  it("OR12: 401 → 제목 자리는 '프로젝트', GitHub로만", async () => {
    install({ '/orgs/acme/projectsV2/7': () => new HttpResponse('{}', { status: 401 }) });
    renderRoute(PROJECT);
    expect(await screen.findByText('지금은 GitHub에서만 볼 수 있어요.')).toBeInTheDocument();
    expect(await heading('프로젝트')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다시 시도' })).toBeNull();
    expect(document.title).toBe('프로젝트 · 잔디로그');
    expect(crumbs()).toEqual(['홈', '프로필', '박지훈', 'acme']);
  });

  it('OR11: 레포 보기에서 걸린 한도가 프로젝트에도 이어진다', async () => {
    const reset = String(Date.parse('2026-10-01T10:37:00+09:00') / 1000);
    const github = install({ ...projectReplies([]), '/repos/acme/kit': limited({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': reset }) });
    const { router } = renderRoute(`${ORG}/repos/kit`);
    await screen.findByText('오전 10시 37분부터 다시 볼 수 있어요.');
    await act(() => router.navigate(PROJECT));
    expect(await heading('프로젝트')).toBeInTheDocument();
    expect(screen.getByText('오전 10시 37분부터 다시 볼 수 있어요.')).toBeInTheDocument();
    expect(github.count()).toBe(1);
  });

  it('오프라인', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    install({ '/orgs/acme/projectsV2/7': () => HttpResponse.error() });
    renderRoute(PROJECT);
    expect(await screen.findByText('인터넷 연결을 확인해 주세요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
  });
});
