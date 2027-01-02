import { act, screen, waitFor, within } from '@testing-library/react';
import { delay, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetGithubForTest } from '@/shared/api/github';
import { backend, backendError } from '@/test/backend';
import { setDevice } from '@/test/chatScreen';
import { githubFx, orgFx } from '@/test/fixtures/github';
import { installGithub, limited, treeOf } from '@/test/github';
import { renderRoute } from '@/test/render';
import { resetMarksForTest } from './lib/marks';
import { resetRenderedForTest } from './lib/useRendered';

/** 레포 정보 칸 — 흐름문구 41-20 ⑥ RI1 ~ RI14 */
const SHA = 'd'.repeat(40);
const NWO = 'jihoon-park/moim';
const HOME = '/profile/6/repos/moim';
const API = `/repos/${NWO}`;
const PEOPLE = `${API}/contributors?per_page=100`;
const LANGUAGES = `${API}/languages`;
const RESET = String(Date.parse('2026-10-01T15:11:20+09:00') / 1000);
const LIMIT = limited({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': RESET });

const view = (over: Record<string, unknown> = {}) => ({
  status: 'OK', name: 'moim', nameWithOwner: NWO, url: `https://github.com/${NWO}`, fetchedAt: '2026-09-20T06:00:00', defaultBranch: 'main', commitSha: SHA,
  entries: [{ name: 'src', type: 'DIRECTORY', size: null }], entriesTruncated: false, readme: { path: 'README.txt', text: '리드미 글', truncated: false }, licenseFileName: null, refreshing: false, ...over,
});
const info = (over: Record<string, unknown> = {}) => ({
  fetchedAt: '2026-10-01T06:12:00', homepageUrl: 'https://moim.dev/', topics: ['java', 'graphql'], stargazerCount: 1204, forkCount: 3, pushedAt: '2026-09-30T22:10:00',
  languages: { totalBytes: 1000, items: [{ name: 'Java', color: '#b07219', bytes: 912 }, { name: 'HTML', color: '#e34c26', bytes: 54 }] },
  releases: { totalCount: 4, latest: { tagName: 'v1.2.0', url: `https://github.com/${NWO}/releases/tag/v1.2.0`, publishedAt: '2025-12-20T10:00:00' } },
  deployments: { latest: { environment: 'production', state: 'SUCCESS', updatedAt: '2026-09-30T10:00:00' } }, ...over,
});
const person = (id: number, login = `user-${id}`, over: Record<string, unknown> = {}) => ({ id, login, type: 'User', avatar_url: `https://avatars.githubusercontent.com/u/${id}?v=4`, contributions: 5, ...over });
const json = (body: unknown, headers?: Record<string, string>) => () => HttpResponse.json(body as object, { headers });
const publicRepo = (nwo: string) => ({
  name: nwo.split('/')[1], full_name: nwo, private: false, visibility: 'public', html_url: `https://github.com/${nwo}`, description: null, language: 'Go', stargazers_count: 12, forks_count: 0, fork: false,
  pushed_at: '2026-09-30T12:00:00Z', default_branch: 'main', homepage: 'https://go.example', topics: ['cli'],
});
const rest = (api = API) => ({
  [`${api}/languages`]: json({ Go: 750, Shell: 250 }),
  [`${api}/contributors?per_page=100`]: json([person(1), person(2), person(3, 'dependabot[bot]', { type: 'Bot' })]),
  [`${api}/releases?per_page=1`]: json([{ tag_name: 'v9', html_url: `https://github.com/${api.slice(7)}/releases/tag/v9`, published_at: '2026-09-01T00:00:00Z' }], { link: `<https://api.github.com/x?per_page=1&page=2>; rel="next", <https://api.github.com/x?per_page=1&page=12>; rel="last"` }),
  [`${api}/deployments?per_page=100`]: json([{ id: 99, environment: 'Preview', created_at: '2026-09-30T00:00:00Z' }, { id: 77, environment: 'Production', created_at: '2026-09-01T00:00:00Z' }]),
  [`${api}/deployments/77/statuses?per_page=1`]: json([{ state: 'error', created_at: '2026-09-02T00:00:00Z' }]),
});

type Api = NonNullable<Parameters<typeof installGithub>[0]>['api'];
function install({ v = view(), about = info(), api = {} }: { v?: unknown; about?: unknown; api?: Api } = {}) {
  backend.on('repositoryView', () => v);
  backend.on('repositoryInfo', typeof about === 'function' ? about : () => about);
  backend.on('profile', () => ({ id: '6', nickname: '박지훈', github: { repositories: [] } }));
  backend.on('systemNotice', () => null);
  backend.on('membersByGithubIds', () => []);
  return installGithub({ api: { [PEOPLE]: json([person(1), person(2)]), ...api } });
}
const paths = (g: ReturnType<typeof installGithub>) => g.calls.map((c) => c.path);
const panel = () => within(screen.getByRole('region', { name: '레포 정보' }));
const box = () => screen.getByRole('region', { name: '레포 정보' });
const files = () => screen.findByRole('list', { name: '파일' });
const fold = () => screen.findByRole('button', { name: '레포 정보' });
const more = () => screen.findByRole('button', { name: '정보 더 보기' });
const sectionOf = (name: string) => panel().getByRole('heading', { level: 3, name: new RegExp(`^${name}`) }).parentElement!;
const quiet = () => act(() => delay(40));

beforeEach(() => {
  resetGithubForTest();
  resetMarksForTest();
  resetRenderedForTest();
  setDevice({ width: 1280 });
});
afterEach(() => vi.restoreAllMocks());

describe('본인 레포 — 서버 값', () => {
  it('RI1: 1024 이상은 GitHub를 기여자 1번만 부르고, 모두 보인다', async () => {
    localStorage.setItem('glog.token', 'secret');
    const github = install();
    renderRoute(HOME);
    await files();
    expect(await panel().findByText('user-1')).toBeInTheDocument();
    expect(paths(github)).toEqual([PEOPLE]);
    expect(github.calls[0]).toMatchObject({ authorization: null, credentials: 'omit' });
    const site = panel().getByRole('link', { name: /^웹사이트 moim\.dev ?, 새 탭에서 열려요$/ });
    expect(site).toHaveAttribute('href', 'https://moim.dev/');
    expect(site).toHaveAttribute('rel', 'noopener noreferrer nofollow');
    expect(site).toHaveAttribute('target', '_blank');
    expect(within(panel().getByRole('list', { name: '토픽' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['java', 'graphql']);
    expect(box()).toHaveTextContent('1,204');
    expect(panel().getByText('9월 30일 푸시')).toBeInTheDocument();
    expect(within(sectionOf('언어')).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Java91.2%', 'HTML5.4%', '그 밖3.4%']);
    expect(sectionOf('언어').querySelectorAll('.bar i')).toHaveLength(3);
    expect(sectionOf('기여자')).toHaveTextContent('기여자2명');
    expect(sectionOf('릴리스')).toHaveTextContent('릴리스4개');
    expect(within(sectionOf('릴리스')).getByRole('link', { name: /^v1\.2\.0/ })).toHaveAttribute('rel', 'noopener noreferrer nofollow');
    expect(sectionOf('릴리스')).toHaveTextContent('2025년 12월 20일');
    expect(sectionOf('배포')).toHaveTextContent('성공, production9월 30일');
    expect(panel().getByText('오늘 오전 6시 12분 기준')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['레포 정보', '파일', 'README.txt']);
    expect(panel().queryByRole('button')).toBeNull();
  });

  it('RI1 · RI11: 1023 이하는 펼치기 전 0번, 펼치면 1번, 접었다 펴도 · 프로필에 갔다 와도 1번', async () => {
    setDevice({ width: 1023 });
    const github = install();
    backend.on('membersByGithubIds', () => [{ githubId: '1', memberId: '41' }]);
    const { user, router } = renderRoute(HOME);
    const button = await fold();
    expect(button).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => expect(button).toHaveAccessibleDescription('Java · 별 1,204 · 포크 3 · 9월 30일 푸시'));
    await quiet();
    expect(github.count()).toBe(0);
    await user.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(button).toHaveFocus();
    const member = await panel().findByRole('link', { name: 'user-1' });
    await user.click(button);
    expect(panel().queryByText('user-1')).toBeNull();
    await user.click(button);
    expect(panel().getByText('user-1')).toBeInTheDocument();
    await user.click(await panel().findByRole('link', { name: 'user-1' }));
    expect(member).not.toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/profile/41');
    await act(() => router.navigate(-1));
    expect(await fold()).toHaveAttribute('aria-expanded', 'true');
    expect(await panel().findByRole('link', { name: 'user-1' })).toBeInTheDocument();
    expect(paths(github)).toEqual([PEOPLE]);
  });

  it('RI14: 레포 정보가 늦어도 파일 · README가 먼저다. 한 요청에 묶지 않는다', async () => {
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const queries: string[] = [];
    const github = install({
      about: async (_a: unknown, ctx: { query: string }) => {
        queries.push(ctx.query);
        await gate;
        return info();
      },
    });
    renderRoute(HOME);
    await files();
    expect(screen.getByText('리드미 글')).toBeInTheDocument();
    expect(box().querySelectorAll('[data-skeleton]').length).toBeGreaterThan(0);
    await quiet();
    expect(github.count()).toBe(0);
    expect(queries.join()).not.toContain('repositoryView');
    release();
    expect(await panel().findByText('Java')).toBeInTheDocument();
  });

  it('RI8: 없는 것은 구역째 없고 말하지 않는다', async () => {
    install({
      about: info({ homepageUrl: null, topics: [], stargazerCount: 0, forkCount: 0, languages: { totalBytes: 0, items: [] }, releases: { totalCount: 0, latest: null }, deployments: { latest: null } }),
      api: { [PEOPLE]: () => new HttpResponse(null, { status: 204 }) },
    });
    renderRoute(HOME);
    await files();
    await waitFor(() => expect(panel().queryAllByRole('heading', { level: 3 })).toEqual([]));
    await waitFor(() => expect(box().querySelector('[data-skeleton]')).toBeNull());
    expect(box().textContent).toBe('레포 정보9월 30일 푸시오늘 오전 6시 12분 기준');
  });

  it('RI9: https가 아니거나 아이디가 섞인 주소는 글자로만', async () => {
    install({ about: info({ homepageUrl: 'https://github.com@evil.example', releases: { totalCount: 1, latest: { tagName: 'v1', url: 'https://evil.example/releases/v1', publishedAt: null } } }) });
    renderRoute(HOME);
    expect(await screen.findByText('https://github.com@evil.example')).toBeInTheDocument();
    expect(within(sectionOf('릴리스')).getByText('v1')).toBeInTheDocument();
    expect(panel().queryByRole('link')).toBeNull();
  });

  it('토픽은 8개까지', async () => {
    install({ about: info({ topics: Array.from({ length: 20 }, (_, i) => `t${i}`) }) });
    renderRoute(HOME);
    const items = within(await screen.findByRole('list', { name: '토픽' })).getAllByRole('listitem');
    expect(items).toHaveLength(9);
    expect(items[8]).toHaveTextContent('외 12개');
  });

  it('색을 모르는 언어가 하나라도 있으면 막대와 점이 없다', async () => {
    install({ about: info({ languages: { totalBytes: 10, items: [{ name: 'Java', color: '#b07219', bytes: 9 }, { name: 'X', color: null, bytes: 1 }] } }) });
    renderRoute(HOME);
    await screen.findByText('Java');
    expect(sectionOf('언어').querySelectorAll('i')).toHaveLength(0);
  });

  it.each([
    ['SUCCESS', '성공, production9월 30일', 1],
    ['FAILURE', 'production실패 · 9월 30일', 1],
    ['IN_PROGRESS', 'production진행 중 · 9월 30일', 1],
    ['INACTIVE', 'production9월 30일', 0],
    ['UNKNOWN', 'production9월 30일', 0],
  ])('RI13: 배포 %s', async (state, text, icons) => {
    install({ about: info({ deployments: { latest: { environment: 'production', state, updatedAt: '2026-09-30T10:00:00' } } }) });
    renderRoute(HOME);
    await screen.findByText('production');
    expect(sectionOf('배포').textContent).toBe(`배포${text}`);
    expect(sectionOf('배포').querySelectorAll('svg')).toHaveLength(icons);
  });

  it('RI7: 서버가 못 받은 것은 말하고, [다시 시도]는 그것만 GitHub에서 읽는다', async () => {
    const github = install({ about: info({ languages: null }), api: { [LANGUAGES]: json({ Go: 750, Shell: 250 }) } });
    const { user } = renderRoute(HOME);
    expect(await screen.findByText('일부 정보를 불러오지 못했어요.')).toBeInTheDocument();
    await panel().findByText('user-1');
    await user.click(panel().getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(panel().getByText('Go')).toBeInTheDocument());
    expect(panel().queryByText('일부 정보를 불러오지 못했어요.')).toBeNull();
    expect(paths(github)).toEqual([PEOPLE, LANGUAGES]);
    expect(sectionOf('언어').querySelectorAll('i')).toHaveLength(0);
    expect(within(sectionOf('언어')).getByRole('heading')).toHaveFocus();
    expect(backend.calls('repositoryInfo')).toHaveLength(1);
  });
});

describe('기여자', () => {
  it('RI5: 회원만 프로필 링크다. 봇은 묻지 않는다', async () => {
    install({ api: { [PEOPLE]: json([person(1), person(2), person(3), person(4, 'github-actions[bot]', { type: 'Bot' })]) } });
    backend.on('membersByGithubIds', () => [{ githubId: '3', memberId: '43' }, { githubId: '1', memberId: '41' }]);
    renderRoute(HOME);
    const link = await panelLink('user-1');
    expect(link).toHaveAttribute('href', '/profile/41');
    expect(link).not.toHaveAttribute('target');
    expect(panel().getByRole('link', { name: 'user-3' })).toHaveAttribute('href', '/profile/43');
    expect(panel().queryByRole('link', { name: 'user-2' })).toBeNull();
    expect(panel().getByText('github-actions[bot]')).toBeInTheDocument();
    expect(backend.calls('membersByGithubIds').map((c) => c.args)).toEqual([{ githubIds: ['1', '2', '3'] }]);
  });
  const panelLink = async (name: string) => {
    await files();
    return panel().findByRole('link', { name });
  };

  it('나는 내 프로필로 간다 (글쓴이 이름과 같은 규칙)', async () => {
    install();
    backend.on('membersByGithubIds', () => [{ githubId: '2', memberId: '1' }]);
    renderRoute(HOME);
    expect(await panelLink('user-2')).toHaveAttribute('href', '/profile/me');
  });

  it('RI5: 회원 찾기가 실패하면 조용히 그대로 둔다', async () => {
    install();
    backend.on('membersByGithubIds', () => {
      throw backendError('INTERNAL_ERROR');
    });
    renderRoute(HOME);
    await screen.findByText('user-1');
    await waitFor(() => expect(backend.calls('membersByGithubIds')).toHaveLength(1));
    await quiet();
    expect(within(sectionOf('기여자')).queryByRole('link')).toBeNull();
    expect(panel().queryByText(/못했어요|볼 수 있어요/)).toBeNull();
    expect(panel().queryByRole('button')).toBeNull();
  });

  it('RI10: 7명은 외 1명. 모르는 곳의 사진은 쓰지 않는다', async () => {
    install({ api: { [PEOPLE]: json(Array.from({ length: 7 }, (_, i) => person(i + 1, `user-${i + 1}`, i ? {} : { avatar_url: 'https://evil.example/a.png' }))) } });
    renderRoute(HOME);
    await screen.findByText('user-6');
    expect(sectionOf('기여자')).toHaveTextContent(/^기여자7명/);
    expect(sectionOf('기여자')).toHaveTextContent(/외 1명$/);
    expect(panel().queryByText('user-7')).toBeNull();
    expect([...sectionOf('기여자').querySelectorAll('img')].every((i) => i.src.startsWith('https://avatars.githubusercontent.com/'))).toBe(true);
    expect(sectionOf('기여자').querySelectorAll('img')).toHaveLength(5);
    expect(backend.calls('membersByGithubIds')[0]?.args).toEqual({ githubIds: ['1', '2', '3', '4', '5', '6'] });
  });

  it('RI10: 100명을 넘으면 이상', async () => {
    install({ api: { [PEOPLE]: json(Array.from({ length: 100 }, (_, i) => person(i + 1)), { link: '<https://api.github.com/x?page=2>; rel="next"' }) } });
    renderRoute(HOME);
    await screen.findByText('user-6');
    expect(sectionOf('기여자')).toHaveTextContent(/^기여자100명 이상/);
    expect(sectionOf('기여자')).toHaveTextContent(/외 94명 이상$/);
  });

  it('RI6: 한도에 걸리면 시각을 말하고, 지나면 [다시 시도]', async () => {
    const github = install({ api: { [PEOPLE]: LIMIT } });
    const { unmount } = renderRoute(HOME);
    expect(await screen.findByText('기여자는 오후 3시 12분부터 볼 수 있어요.')).toBeInTheDocument();
    expect(panel().queryByRole('button')).toBeNull();
    expect(panel().getByText('Java')).toBeInTheDocument();
    unmount();
    // 풀리는 시각 전에는 부르지 않고 바로 같은 글이다
    const second = renderRoute(HOME);
    expect(await screen.findByText('기여자는 오후 3시 12분부터 볼 수 있어요.')).toBeInTheDocument();
    expect(github.count()).toBe(1);
    second.unmount();
  });

  it('RI6: 시각이 지난 뒤의 [다시 시도]', async () => {
    const github = install({ api: { [PEOPLE]: limited({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Date.parse('2026-10-01T10:00:00+09:00') / 1000) }) } });
    const { user } = renderRoute(HOME);
    await screen.findByText('기여자는 오전 10시부터 볼 수 있어요.');
    github.api[PEOPLE] = json([person(1)]);
    await user.click(await panel().findByRole('button', { name: '다시 시도' }));
    expect(await panel().findByText('user-1')).toBeInTheDocument();
    expect(panel().queryByRole('status')).toBeNull();
  });

  it('401이면 [다시 시도]가 없다. 그 밖의 실패(기록이 너무 긴 레포의 403)는 있다', async () => {
    install({ api: { [PEOPLE]: () => new HttpResponse('{}', { status: 401 }) } });
    const first = renderRoute(HOME);
    expect(await screen.findByText('일부 정보를 불러오지 못했어요.')).toBeInTheDocument();
    expect(panel().queryByRole('button')).toBeNull();
    first.unmount();
    resetGithubForTest();
    install({ api: { [PEOPLE]: () => HttpResponse.json({ message: 'The history or contributor list is too large' }, { status: 403, headers: { 'x-ratelimit-remaining': '40', 'x-ratelimit-reset': RESET } }) } });
    renderRoute(HOME);
    expect(await screen.findByText('일부 정보를 불러오지 못했어요.')).toBeInTheDocument();
    expect(panel().getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
  });
});

describe('서버 값이 없는 본인 레포', () => {
  it.each([
    ['null', () => null],
    ['실패', () => { throw backendError('INTERNAL_ERROR'); }],
  ])('RI2: %s이면 말없이 레포 정보 1번 + [정보 더 보기]', async (_what, about) => {
    const github = install({ about, api: { [API]: json(publicRepo(NWO)), ...rest() } });
    renderRoute(HOME);
    expect(await more()).toBeInTheDocument();
    expect(panel().getByRole('link', { name: /go\.example/ })).toBeInTheDocument();
    expect(panel().getByText('cli')).toBeInTheDocument();
    expect(panel().getByText('9월 30일 푸시')).toBeInTheDocument();
    expect(panel().queryByText(/기준|못했어요/)).toBeNull();
    expect(paths(github)).toEqual([API]);
  });

  it('RI2: 1023 이하도 접힌 채로 1번 부른다', async () => {
    setDevice({ width: 375, touch: true });
    const github = install({ about: null, api: { [API]: json(publicRepo(NWO)) } });
    renderRoute(HOME);
    const button = await fold();
    await waitFor(() => expect(button).toHaveAccessibleDescription('Go · 별 12 · 9월 30일 푸시'));
    expect(paths(github)).toEqual([API]);
  });

  it('레포 정보 1번이 실패하면 칸 전체의 실패다. [다시 시도]로 살아난다', async () => {
    setDevice({ width: 375, touch: true });
    const github = install({ about: null, api: { [API]: () => new HttpResponse('{}', { status: 500 }) } });
    const { user } = renderRoute(HOME);
    const button = await fold();
    await waitFor(() => expect(button).toHaveAccessibleDescription('불러오지 못했어요'));
    await user.click(button);
    expect(panel().getByText('레포 정보를 불러오지 못했어요.')).toBeInTheDocument();
    expect(panel().queryByRole('button', { name: '정보 더 보기' })).toBeNull();
    expect(screen.getByRole('list', { name: '파일' })).toBeInTheDocument();
    github.api[API] = json(publicRepo(NWO));
    await user.click(panel().getByRole('button', { name: '다시 시도' }));
    expect(await panel().findByText('cli')).toBeInTheDocument();
    // 새로 생긴 구역 제목이 없어 접는 버튼이 커서를 받는다
    await waitFor(() => expect(button).toHaveFocus());
  });

  it('레포 정보 1번이 한도에 걸림', async () => {
    install({ about: null, api: { [API]: LIMIT } });
    renderRoute(HOME);
    expect(await screen.findByText('레포 정보는 오후 3시 12분부터 볼 수 있어요.')).toBeInTheDocument();
  });
});

describe('남은 횟수 (RI4)', () => {
  const headers = (left: number) => ({ 'x-ratelimit-remaining': String(left), 'x-ratelimit-reset': RESET });
  const notLoaded = view({ status: 'NOT_LOADED', fetchedAt: null, defaultBranch: null, commitSha: null, entries: [], readme: null });
  const first = (left: number): Api => ({
    [`${API}/commits/HEAD`]: () => new HttpResponse(SHA, { headers: headers(left + 1) }),
    [`${API}/git/trees/${SHA}`]: treeOf([{ path: 'a.ts', size: 1 }]),
    [`${API}/readme?ref=${SHA}`]: () => new HttpResponse('{}', { status: 404, headers: headers(left) }),
  });

  it('11번이면 저절로 부른다', async () => {
    const github = install({ v: notLoaded, api: first(11) });
    renderRoute(HOME);
    await screen.findByText('user-1');
    expect(github.count()).toBe(4);
  });

  it('10번이면 기여자 자리에 [정보 더 보기]', async () => {
    const github = install({ v: notLoaded, api: first(10) });
    const { user } = renderRoute(HOME);
    const button = await more();
    await quiet();
    expect(github.count()).toBe(3);
    await user.click(button);
    await panel().findByText('user-1');
    expect(button).not.toBeInTheDocument();
    expect(within(sectionOf('기여자')).getByRole('heading')).toHaveFocus();
  });

  it('10번이고 서버 값도 없으면 버튼만 있고, 누르면 레포 정보까지 함께', async () => {
    const github = install({ v: notLoaded, about: null, api: { ...first(10), [API]: json(publicRepo(NWO)), ...rest() } });
    const { user } = renderRoute(HOME);
    const button = await more();
    await quiet();
    expect(box().textContent).toBe('레포 정보정보 더 보기');
    await user.click(button);
    expect(await panel().findByText('cli')).toBeInTheDocument();
    expect(panel().getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['언어', '기여자3명', '릴리스12개', '배포']);
    expect(github.count()).toBe(9);
  });
});

describe('조직 레포', () => {
  const ORG_API = '/repos/acme/kit';
  const ORG_HOME = '/profile/6/orgs/acme/repos/kit';
  const firstScreen: Api = {
    [ORG_API]: json(publicRepo('acme/kit')),
    [`${ORG_API}/commits/HEAD`]: () => new HttpResponse(SHA),
    [`${ORG_API}/git/trees/${SHA}`]: treeOf([{ path: 'a.ts', size: 1 }]),
  };
  const installOrg = (api: Api = {}) => {
    const github = install({ api: { ...firstScreen, ...rest(ORG_API), ...api } });
    backend.on('profile', () => ({ id: '6', nickname: '박지훈', github: githubFx({ organizations: [orgFx('acme')] }) }));
    return github;
  };

  it('RI3 · RI11: 첫 화면의 호출 수가 그대로이고, [정보 더 보기]로 나머지를 한 번에', async () => {
    const github = installOrg();
    const { user } = renderRoute(ORG_HOME);
    const button = await more();
    await screen.findByText('README가 없어요.');
    await quiet();
    expect(paths(github)).toEqual([ORG_API, `${ORG_API}/commits/HEAD`, `${ORG_API}/git/trees/${SHA}`, `${ORG_API}/readme?ref=${SHA}`]);
    expect(panel().getByText('cli')).toBeInTheDocument();
    expect(backend.calls('repositoryInfo')).toHaveLength(0);

    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    github.api[`${ORG_API}/releases?per_page=1`] = async () => {
      await gate;
      return HttpResponse.json([]);
    };
    await user.click(button);
    await waitFor(() => expect(github.count()).toBe(9));
    await quiet();
    // 다 끝나기 전에는 버튼이 처리 중이고 하나도 보이지 않는다
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveFocus();
    expect(panel().queryAllByRole('heading', { level: 3 })).toEqual([]);
    release();
    await waitFor(() => expect(panel().getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['언어', '기여자3명', '배포']));
    expect(button).not.toBeInTheDocument();
    await waitFor(() => expect(within(sectionOf('언어')).getByRole('heading')).toHaveFocus());
    expect(within(sectionOf('언어')).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Go75%', 'Shell25%']);
    expect(sectionOf('배포').textContent).toBe('배포Production실패 · 9월 2일');
    expect(paths(github).slice(4).sort()).toEqual(Object.keys(rest(ORG_API)).sort());
    expect(panel().queryByText(/기준$/)).toBeNull();
  });

  it('RI6: 둘 이상이 한도에 걸리면 나머지 정보', async () => {
    installOrg(Object.fromEntries(Object.keys(rest(ORG_API)).map((k) => [k, LIMIT])));
    const { user } = renderRoute(ORG_HOME);
    await user.click(await more());
    expect(await screen.findByText('나머지 정보는 오후 3시 12분부터 볼 수 있어요.')).toBeInTheDocument();
    expect(panel().getByText('cli')).toBeInTheDocument();
    expect(panel().queryByRole('button')).toBeNull();
  });

  it('한도와 다른 실패가 섞이면 글은 하나다. [다시 시도]는 못 받은 것만', async () => {
    const github = installOrg({ [`${ORG_API}/languages`]: () => new HttpResponse('{}', { status: 500 }), [`${ORG_API}/deployments/77/statuses?per_page=1`]: () => new HttpResponse('{}', { status: 500 }) });
    const { user } = renderRoute(ORG_HOME);
    await user.click(await more());
    expect(await screen.findByText('일부 정보를 불러오지 못했어요.')).toBeInTheDocument();
    expect(panel().getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['기여자3명', '릴리스12개']);
    const before = github.count();
    Object.assign(github.api, rest(ORG_API));
    await user.click(panel().getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(panel().getAllByRole('heading', { level: 3 })).toHaveLength(4));
    expect(paths(github).slice(before).sort()).toEqual([`${ORG_API}/deployments/77/statuses?per_page=1`, `${ORG_API}/deployments?per_page=100`, `${ORG_API}/languages`]);
  });
});

describe('없는 곳 (RI12)', () => {
  it.each([
    ['폴더', `${HOME}/tree/src`, view()],
    ['빈 레포', HOME, view({ commitSha: null, entries: [], readme: null })],
    ['IDENTITY_MISMATCH', HOME, view({ status: 'IDENTITY_MISMATCH', nameWithOwner: null, url: null, commitSha: null, entries: [], readme: null })],
  ])('%s', async (_what, at, v) => {
    const github = install({ v, about: null, api: { [`${API}/git/trees/${SHA}:src`]: treeOf([{ path: 'a.ts', size: 1 }]) } });
    renderRoute(at);
    await waitFor(() => expect(screen.getAllByRole('heading').length).toBeGreaterThan(0));
    await waitFor(() => expect(document.querySelector('[aria-busy]')).toBeNull());
    await quiet();
    expect(screen.queryByRole('region', { name: '레포 정보' })).toBeNull();
    expect(paths(github).filter((p) => p === API || p === PEOPLE)).toEqual([]);
  });

  it('없는 레포', async () => {
    const github = install({ about: () => { throw backendError('NOT_FOUND'); } });
    backend.on('repositoryView', () => {
      throw backendError('NOT_FOUND');
    });
    renderRoute(HOME);
    expect(await screen.findByText('없는 레포이거나 지금은 볼 수 없는 레포예요.')).toBeInTheDocument();
    await quiet();
    expect(github.count()).toBe(0);
  });
});
