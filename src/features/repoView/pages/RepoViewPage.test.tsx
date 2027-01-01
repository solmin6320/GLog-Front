import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { delay, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetGithubForTest } from '@/shared/api/github';
import { backend, backendError } from '@/test/backend';
import { installGithub, limited, treeOf } from '@/test/github';
import { renderRoute, TEST_NOW } from '@/test/render';
import { resetImageSizesForTest } from '../lib/imageSizes';
import { resetMarksForTest } from '../lib/marks';
import { resetRenderedForTest } from '../lib/useRendered';

/** PR-03 레포 보기 — 흐름문구 41-17 RV2~RV22 (RV1은 프로필, RV21은 브라우저 캡처) */
const SHA = 'd'.repeat(40);
const NWO = 'jihoon-park/moim';
const HOME = '/profile/6/repos/moim';
const file = (name: string, size = 10) => ({ name, type: 'FILE', size });
const dir = (name: string) => ({ name, type: 'DIRECTORY', size: null });

const view = (over: Record<string, unknown> = {}) => ({
  status: 'OK', name: 'moim', nameWithOwner: NWO, url: `https://github.com/${NWO}`, fetchedAt: '2026-10-01T06:12:00+09:00', defaultBranch: 'main', commitSha: SHA,
  entries: [dir('src'), file('README.md', 7000), file('LICENSE', 1000)], entriesTruncated: false,
  readme: { path: 'README.md', text: '# 모임\n\n글', truncated: false }, licenseFileName: 'LICENSE', refreshing: false, ...over,
});
const notLoaded = (over: Record<string, unknown> = {}) =>
  view({ status: 'NOT_LOADED', fetchedAt: null, defaultBranch: null, commitSha: null, entries: [], readme: null, licenseFileName: null, ...over });

function install(v: Record<string, unknown> | string = view(), github: Parameters<typeof installGithub>[0] = {}) {
  backend.on('repositoryView', () => {
    if (typeof v === 'string') throw backendError(v);
    return v;
  });
  backend.on('profile', () => ({ nickname: '박지훈', github: { repositories: [{ name: 'moim', description: '모임 서버', isFork: true }] } }));
  backend.on('systemNotice', () => ({ id: '3' }));
  // 레포 정보 칸은 따로 시험한다(info.test.tsx). 값이 있으면 접혀 있는 동안 GitHub를 부르지 않는다
  backend.on('repositoryInfo', () => ({ fetchedAt: '2026-10-01T06:12:00', homepageUrl: null, topics: [], stargazerCount: 0, forkCount: 0, pushedAt: null, languages: { totalBytes: 0, items: [] }, releases: { totalCount: 0, latest: null }, deployments: { latest: null } }));
  return installGithub(github);
}

const heading = (name: string, level = 1) => screen.findByRole('heading', { level, name });
const crumbs = () => within(screen.getByRole('navigation', { name: '현재 위치' })).getAllByRole('listitem').map((li) => li.textContent).filter(Boolean);
const path = (router: { state: { location: { pathname: string } } }) => router.state.location.pathname;
const back = (router: { navigate: (n: number) => Promise<void> }) => act(() => router.navigate(-1));

beforeEach(() => {
  resetGithubForTest();
  resetImageSizesForTest();
  resetMarksForTest();
  resetRenderedForTest();
});

describe('주소 (RV2 · RV20)', () => {
  it('RV2: /profile/me/repos/… 는 내 id 주소로 바꿔 끼운다', async () => {
    install();
    const { router } = renderRoute('/profile/me/repos/moim/tree/src?x=1#y');
    await waitFor(() => expect(path(router)).toBe('/profile/1/repos/moim/tree/src'));
    expect(router.state.historyAction).toBe('REPLACE');
    await waitFor(() => expect(backend.calls('repositoryView')[0]?.args).toEqual({ memberId: '1', name: 'moim' }));
  });

  it.each(['tree', 'blob/'])('/%s만 있으면 첫 화면', async (kind) => {
    install();
    const { router } = renderRoute(`${HOME}/${kind}`);
    await waitFor(() => expect(path(router)).toBe(HOME));
  });

  it.each(['/profile/abc/repos/moim', '/profile/6/repos/a%20b', '/profile/6/repos/moim/wiki', '/profile/6/repos/moim/blob/%E0%A4%A', '/profile/6/repos/moim/blob/..%2Fx', '/profile/6/repos/moim/blob/a%2Fb'])(
    '잘못된 주소 %s: 아무것도 부르지 않는다',
    async (at) => {
      const github = install();
      renderRoute(at);
      expect(await screen.findByText('없는 레포이거나 지금은 볼 수 없는 레포예요.')).toBeInTheDocument();
      expect(backend.calls('repositoryView')).toHaveLength(0);
      expect(github.count()).toBe(0);
    },
  );

  it('RV20: 이름에 # · % · 빈 칸 · 한글이 든 파일', async () => {
    const name = '50% 할인 #1.txt';
    const encoded = encodeURIComponent(name);
    install(view({ entries: [file(name, 4)], readme: null }), { raw: { [`/${NWO}/${SHA}/${encoded}`]: () => new HttpResponse('내용') } });
    const { user, router, unmount } = renderRoute(HOME);
    await user.click(await screen.findByRole('link', { name }));
    expect(await screen.findByText('내용')).toBeInTheDocument();
    const at = path(router);
    expect(at).toBe(`${HOME}/blob/${encoded}`);
    unmount();
    resetGithubForTest();
    renderRoute(at); // 새로고침
    expect(await screen.findByText('내용')).toBeInTheDocument();
    expect(await heading(name, 2)).toBeInTheDocument();
  });
});

describe('첫 화면 (RV3 · RV4 · RV5 · RV11 · RV12 · RV13 · RV22)', () => {
  it('RV3: 서버 캐시로 그리고 GitHub는 0번', async () => {
    const github = install();
    renderRoute(HOME);
    expect(await heading('moim')).toBeInTheDocument();
    expect(screen.getByText(`출처: GitHub ${NWO}`)).toBeInTheDocument();
    expect(screen.getByText('main 브랜치 · 오늘 오전 6시 12분 기준')).toBeInTheDocument();
    expect(screen.getByText('새 푸시는 보통 몇 분이면 보여요.')).toBeInTheDocument();
    expect(await screen.findByText('모임 서버')).toBeInTheDocument();
    expect(screen.getByText('포크')).toBeInTheDocument();
    expect(await heading('모임', 3)).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('list', { name: '파일' })).toBeInTheDocument();
    expect(crumbs()).toEqual(['홈', '프로필', '박지훈', 'moim']);
    expect(document.title).toBe('moim · 잔디로그');
    expect(document.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
    expect(github.count()).toBe(0);
  });

  it('본인이면 경로 표시가 내 프로필', async () => {
    install();
    renderRoute(HOME, { as: 'penalty' });
    await heading('moim');
    expect(crumbs()).toEqual(['홈', '프로필', '내 프로필', 'moim']);
  });

  it('repositoryView는 다른 조회와 한 요청에 묶지 않는다 (41-16)', async () => {
    let query = '';
    install();
    backend.on('repositoryView', (_a, ctx) => {
      query = ctx.query;
      return view();
    });
    renderRoute(HOME);
    await heading('moim');
    expect(query).not.toMatch(/profile\s*\(|systemNotice/);
  });

  it('닉네임 · 설명 조회가 실패해도 레포는 보인다. 닉네임 칸만 빠진다', async () => {
    install();
    backend.on('profile', () => {
      throw backendError('INTERNAL_ERROR');
    });
    renderRoute(HOME);
    await heading('moim');
    await waitFor(() => expect(crumbs()).toEqual(['홈', '프로필', 'moim']));
    expect(screen.queryByText('포크')).not.toBeInTheDocument();
  });

  it('RV4 · RV5: 라이선스 · 공지 · GitHub 버튼', async () => {
    install();
    renderRoute(HOME);
    expect(await screen.findByRole('link', { name: '라이선스 보기' })).toHaveAttribute('href', `${HOME}/blob/LICENSE`);
    expect(screen.getByRole('link', { name: /^GitHub에서 보기/ })).toHaveAttribute('href', `https://github.com/${NWO}`);
    expect(await screen.findByRole('link', { name: '저작권 공지 보기' })).toHaveAttribute('href', '/notices/3');
  });

  it('RV4 · RV5: 라이선스 파일이 없고 공지가 없으면', async () => {
    install(view({ licenseFileName: null, url: 'https://evil.example/x' }));
    backend.on('systemNotice', () => null);
    renderRoute(HOME);
    expect(await screen.findByText('맨 위 폴더에 라이선스 파일이 없어요.')).toBeInTheDocument();
    await waitFor(() => expect(backend.calls('systemNotice')).not.toHaveLength(0));
    expect(screen.queryByRole('link', { name: '저작권 공지 보기' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /GitHub에서 보기/ })).not.toBeInTheDocument();
  });

  it('RV11: 줄의 종류', async () => {
    install(view({ entries: [dir('src'), file('a.ts', 1500), { name: 'link', type: 'SYMLINK', size: null }, { name: 'sub', type: 'SUBMODULE', size: null }] }));
    renderRoute(HOME);
    const rows = within(await screen.findByRole('list', { name: '파일' })).getAllByRole('listitem');
    expect(within(rows[0]!).getByRole('link', { name: /^src ?, 폴더$/ })).toHaveAttribute('href', `${HOME}/tree/src`);
    expect(within(rows[1]!).getByRole('link', { name: 'a.ts' })).toHaveAttribute('href', `${HOME}/blob/a.ts`);
    expect(rows[1]).toHaveTextContent('1KB');
    const link = within(rows[2]!).getByRole('link', { name: /^link ?, 새 탭에서 열려요$/ });
    expect(link).toHaveAttribute('href', `https://github.com/${NWO}/blob/${SHA}/link`);
    expect(link).toHaveAttribute('target', '_blank');
    expect(rows[2]).toHaveTextContent('심볼릭 링크');
    expect(within(rows[3]!).queryByRole('link')).not.toBeInTheDocument();
    expect(rows[3]).toHaveTextContent('서브모듈');
  });

  it('RV12: 10개까지 보이고 [더 보기]로 편다. 500개 안내는 다 편 뒤', async () => {
    install(view({ entries: Array.from({ length: 12 }, (_, i) => file(`f${i + 10}`)), entriesTruncated: true }));
    const { user } = renderRoute(HOME);
    const list = await screen.findByRole('list', { name: '파일' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(10);
    expect(screen.queryByText(/500개까지만/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '더 보기' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(12);
    expect(screen.getByText('파일이 많아 500개까지만 보여요. 나머지는 GitHub에서 볼 수 있어요.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'f20' })).toHaveFocus();
  });

  it('RV13: 앞부분만 온 README', async () => {
    install(view({ readme: { path: 'docs/README.md', text: '앞', truncated: true } }));
    renderRoute(HOME);
    expect(await screen.findByText('README가 길어 앞부분만 보여요.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'README 전체 보기' })).toHaveAttribute('href', `${HOME}/blob/docs/README.md`);
  });

  it('RV13: 너무 큰 README는 그 파일의 GitHub 주소로', async () => {
    install(view({ readme: { path: 'README.md', text: '', truncated: true } }));
    renderRoute(HOME);
    const box = (await screen.findByText('README가 커서 여기에서 볼 수 없어요.')).closest('section')!;
    expect(within(box).getByRole('link', { name: /GitHub에서 보기/ })).toHaveAttribute('href', `https://github.com/${NWO}/blob/${SHA}/README.md`);
  });

  it('RV13: README 없음 · 마크다운이 아닌 README', async () => {
    install(view({ readme: null }));
    const { unmount } = renderRoute(HOME);
    expect(await screen.findByText('README가 없어요.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'README' })).toBeInTheDocument();
    unmount();
    install(view({ readme: { path: 'README.rst', text: '제목\n====\n**글**', truncated: false } }));
    renderRoute(HOME);
    await heading('README.rst', 2);
    expect(document.querySelector('pre.plainText')).toHaveTextContent('**글**');
  });

  it('RV13: 빈 레포는 안내 하나뿐', async () => {
    const github = install(view({ commitSha: null, entries: [], readme: null, licenseFileName: null }));
    renderRoute(HOME);
    expect(await screen.findByText('아직 파일이 없는 레포예요.')).toBeInTheDocument();
    expect(screen.queryByText(/기준$|README|라이선스/)).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
    expect(github.count()).toBe(0);
  });
});

describe('볼 수 없는 상태 (RV6 · RV7)', () => {
  const nothing = async (github: ReturnType<typeof install>) => {
    await act(() => delay(30));
    expect(github.count()).toBe(0);
    expect(screen.queryByRole('link', { name: /GitHub에서 보기/ })).not.toBeInTheDocument();
  };
  const mismatch = () => view({ status: 'IDENTITY_MISMATCH', nameWithOwner: null, url: null, commitSha: null, entries: [], readme: null, licenseFileName: null });

  it.each([HOME, `${HOME}/tree/src`, `${HOME}/blob/a.ts`])('RV6: 없는 레포 %s', async (at) => {
    const github = install('NOT_FOUND');
    renderRoute(at);
    expect(await heading('찾는 내용이 없어요.')).toBeInTheDocument();
    expect(screen.getByText('없는 레포이거나 지금은 볼 수 없는 레포예요.')).toBeInTheDocument();
    await waitFor(() => expect(crumbs()).toEqual(['홈', '프로필', '박지훈']));
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    await nothing(github);
  });

  it('RV6: 아이디 바뀜 — 남에게는 사정을 드러내지 않는다', async () => {
    const github = install(mismatch());
    renderRoute(`${HOME}/tree/src`);
    expect(await heading('GitHub 정보를 불러오지 못했어요.')).toBeInTheDocument();
    expect(screen.getByRole('main')).not.toHaveTextContent('아이디');
    expect(screen.getByRole('button', { name: '뒤로' })).toBeInTheDocument();
    await waitFor(() => expect(crumbs()).toEqual(['홈', '프로필', '박지훈', 'moim']));
    await nothing(github);
  });

  it('RV6: 아이디 바뀜 — 나는 다시 로그인', async () => {
    const github = install(mismatch());
    const { user, router } = renderRoute(HOME, { as: 'penalty' });
    expect(await heading('GitHub 아이디가 바뀌었어요.')).toBeInTheDocument();
    expect(screen.getByText('다시 로그인하면 새로 불러와요.')).toBeInTheDocument();
    await nothing(github);
    await user.click(screen.getByRole('button', { name: '다시 로그인' }));
    await waitFor(() => expect(path(router)).toBe('/login'));
  });

  it('RV6: 아직 못 불러왔고 주소도 모르면 우리 서버만 다시 묻는다', async () => {
    const github = install(notLoaded({ nameWithOwner: null, url: null }));
    const { user } = renderRoute(HOME);
    expect(await heading('레포를 아직 불러오지 못했어요.')).toBeInTheDocument();
    await nothing(github);
    backend.on('repositoryView', () => view());
    await user.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await heading('moim')).toBeInTheDocument();
    expect(github.count()).toBe(0);
  });

  const remote = {
    [`/repos/${NWO}/commits/HEAD`]: () => new HttpResponse(SHA),
    [`/repos/${NWO}/git/trees/${SHA}`]: treeOf([{ path: 'a.ts', size: 3 }, { path: 'COPYING', size: 3 }]),
    [`/repos/${NWO}/readme?ref=${SHA}`]: () => HttpResponse.json({ type: 'file', path: 'README.md', encoding: 'base64', content: btoa('# hi') }),
  };

  it('RV7: 브라우저가 대신 받는다 — API 3번, 기준 줄 없음', async () => {
    const github = install(notLoaded(), { api: remote });
    renderRoute(HOME);
    expect(await heading('hi', 3)).toBeInTheDocument();
    expect(github.calls.map((c) => c.path)).toEqual(Object.keys(remote));
    expect(screen.queryByText(/기준$|새 푸시는/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '라이선스 보기' })).toHaveAttribute('href', `${HOME}/blob/COPYING`);
    expect(screen.getByRole('link', { name: 'a.ts' })).toBeInTheDocument();
  });

  it('기본 브랜치를 모르고 그린 README를, 안 뒤에 다시 쓰지 않는다', async () => {
    const text = `[가기](https://github.com/${NWO}/blob/main/a.ts)`;
    install(notLoaded(), { api: { ...remote, [`/repos/${NWO}/readme?ref=${SHA}`]: () => HttpResponse.json({ type: 'file', path: 'README.md', encoding: 'base64', content: btoa(unescape(encodeURIComponent(text))) }) } });
    const { unmount } = renderRoute(HOME);
    expect(await screen.findByRole('link', { name: /^가기/ })).toHaveAttribute('target', '_blank');
    unmount();
    install(view({ readme: { path: 'README.md', text, truncated: false } }));
    renderRoute(HOME);
    expect(await screen.findByRole('link', { name: '가기' })).toHaveAttribute('href', `${HOME}/blob/a.ts`);
  });

  it('RV7: 빈 레포 · 이름이 바뀐 레포', async () => {
    install(notLoaded(), { api: { [`/repos/${NWO}/commits/HEAD`]: () => HttpResponse.json({}, { status: 409 }) } });
    const { unmount } = renderRoute(HOME);
    expect(await screen.findByText('아직 파일이 없는 레포예요.')).toBeInTheDocument();
    unmount();
    install(notLoaded(), { api: { [`/repos/${NWO}/commits/HEAD`]: () => new HttpResponse(null, { status: 301, headers: { Location: 'https://api.github.com/repositories/1' } }) } });
    renderRoute(HOME);
    expect(await screen.findByText('없는 레포이거나 지금은 볼 수 없는 레포예요.')).toBeInTheDocument();
    expect(crumbs()).not.toContain('moim');
  });

  it('README만 못 받으면 목록은 남는다', async () => {
    install(notLoaded(), { api: { ...remote, [`/repos/${NWO}/readme?ref=${SHA}`]: () => HttpResponse.json({}, { status: 500 }) } });
    renderRoute(HOME);
    expect(await screen.findByText('GitHub에서 불러오지 못했어요.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'a.ts' })).toBeInTheDocument();
  });
});

describe('폴더 · 파일 (RV8 ~ RV18 · RV22)', () => {
  const tree = (p: string) => `/repos/${NWO}/git/trees/${SHA}:${p}`;
  const raw = (p: string) => `/${NWO}/${SHA}/${p}`;

  it('RV8 · RV9: repositoryView 답이 오기 전에는 GitHub를 부르지 않는다', async () => {
    const github = install(view(), { api: { [tree('src')]: treeOf([{ path: 'a.ts', size: 1 }]) } });
    let release = () => {};
    backend.on('repositoryView', () => new Promise((resolve) => (release = () => resolve(view()))));
    renderRoute(`${HOME}/tree/src`);
    expect(await heading('src', 2)).toBeInTheDocument(); // 머리 · 위치는 먼저 보인다
    await act(() => delay(50));
    expect(github.count()).toBe(0);
    release();
    expect(await screen.findByRole('link', { name: 'a.ts' })).toHaveAttribute('href', `${HOME}/blob/src/a.ts`);
    expect(github.calls).toEqual([{ host: 'api', method: 'GET', path: tree('src'), authorization: null, credentials: 'omit' }]);
    expect(screen.getByRole('list', { name: 'src' })).toBeInTheDocument();
    expect(document.title).toBe('src · moim · 잔디로그');
    expect(screen.queryByText('모임 서버')).not.toBeInTheDocument(); // 설명은 첫 화면만
    expect(screen.getByRole('link', { name: /^GitHub에서 보기/ })).toHaveAttribute('href', `https://github.com/${NWO}/tree/${SHA}/src`);
    const where = within(screen.getByRole('navigation', { name: '레포 안 위치' }));
    expect(where.getByRole('link', { name: 'moim' })).toHaveAttribute('href', HOME);
    expect(where.getByText('src')).toHaveAttribute('aria-current', 'page');
  });

  it('RV10 · RV22: 폴더 → 파일 → 뒤로 → 뒤로. 새 요청 없이 커서가 누른 줄로, 펼친 목록 그대로', async () => {
    const entries = [dir('src'), ...Array.from({ length: 11 }, (_, i) => file(`f${i + 10}`))];
    const github = install(view({ entries: [...entries.slice(1), entries[0]] }), {
      api: { [tree('src')]: treeOf([{ path: 'a.ts', size: 9 }, { path: 'b.ts', size: 9 }]) },
      raw: { [raw('src/b.ts')]: () => new HttpResponse('let b = 1') },
    });
    const { user, router } = renderRoute(HOME);
    await user.click(await screen.findByRole('button', { name: '더 보기' }));
    await user.click(screen.getByRole('link', { name: /^src/ }));
    expect(await heading('src', 2)).toHaveFocus();
    await user.click(await screen.findByRole('link', { name: 'b.ts' }));
    expect(await heading('b.ts', 2)).toHaveFocus();
    expect(await screen.findByRole('region', { name: 'b.ts 내용' })).toHaveTextContent('let b = 1');
    expect(document.title).toBe('b.ts · moim · 잔디로그');
    const calls = github.count();
    await back(router);
    expect(screen.getByRole('link', { name: 'b.ts' })).toHaveFocus();
    await back(router);
    expect(screen.getByRole('link', { name: /^src/ })).toHaveFocus();
    expect(within(screen.getByRole('list', { name: '파일' })).getAllByRole('listitem')).toHaveLength(12);
    expect(github.count()).toBe(calls);
    expect(backend.calls('repositoryView')).toHaveLength(1);
  });

  it('RV12: 하위 폴더 501개', async () => {
    install(view(), { api: { [tree('src')]: treeOf(Array.from({ length: 501 }, (_, i) => ({ path: `f${i}`, size: 1 }))) } });
    renderRoute(`${HOME}/tree/src`);
    expect(await screen.findByText('파일이 많아 500개까지만 보여요. 나머지는 GitHub에서 볼 수 있어요.')).toBeInTheDocument();
  });

  it.each([
    ['big.ts', 1_048_577, '1MB가 넘는 파일은 여기에서 볼 수 없어요.', '1.0MB'],
    ['a.pdf', 2_202_010, '여기에서 볼 수 없는 종류의 파일이에요.', '2.1MB'],
    ['a.png', 14_889_779, '10MB가 넘는 이미지는 여기에서 볼 수 없어요.', '14.2MB'],
  ])('RV14: 목록에서 크기를 아는 %s는 받지 않는다', async (name, size, text, label) => {
    const github = install(view({ entries: [file(name, size)] }));
    renderRoute(`${HOME}/blob/${name}`);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /GitHub에서 보기/ }).map((a) => a.getAttribute('href'))).toEqual(Array(2).fill(`https://github.com/${NWO}/blob/${SHA}/${name}`));
    expect(github.count()).toBe(0);
  });

  it.each([
    ['딱 128KB', 131_072, 'a', true],
    ['1바이트 넘음', 131_073, 'a', false],
    ['글자 수는 적어도 바이트가 넘음', 131_073, '가', false],
  ])('마크다운 원문 128KB(바이트) — %s', async (_, bytes, letter, drawn) => {
    const head = '# 머리\n\n';
    const room = bytes - new TextEncoder().encode(head).length;
    const each = new TextEncoder().encode(letter).length;
    const text = head + letter.repeat(Math.floor(room / each)) + 'a'.repeat(room % each);
    expect(new TextEncoder().encode(text)).toHaveLength(bytes);
    install(view(), { raw: { [raw('docs/long.md')]: () => new HttpResponse(text) } });
    renderRoute(`${HOME}/blob/docs/long.md`);
    if (drawn) {
      expect(await heading('머리', 3)).toBeInTheDocument();
      expect(document.querySelector('pre.plainText')).toBeNull();
    } else {
      await waitFor(() => expect(document.querySelector('pre.plainText')?.textContent).toBe(text));
      expect(screen.queryByRole('heading', { name: '머리' })).toBeNull();
    }
  });

  it('RV14: 빈 파일은 받지 않는다. NUL이 든 파일은 못 본다', async () => {
    const github = install(view({ entries: [file('.keep', 0)] }), { raw: { [raw('x')]: () => new HttpResponse('a\0b') } });
    const { router } = renderRoute(`${HOME}/blob/.keep`);
    expect(await screen.findByText('빈 파일이에요.')).toBeInTheDocument();
    expect(github.count()).toBe(0);
    await act(() => router.navigate(`${HOME}/blob/x`));
    expect(await screen.findByText('여기에서 볼 수 없는 종류의 파일이에요.')).toBeInTheDocument();
  });

  it('코드: 줄 번호는 읽지 않고, 색칠해도 글자는 그대로다', async () => {
    install(view(), { raw: { [raw('a.java')]: () => new HttpResponse('class A {\r\n  // <b>\r\n}\r\n') } });
    renderRoute(`${HOME}/blob/a.java`);
    const box = await screen.findByRole('region', { name: 'a.java 내용' });
    expect(box).toHaveAttribute('tabindex', '0');
    const [numbers, code] = box.querySelectorAll('pre');
    expect(numbers).toHaveAttribute('aria-hidden', 'true');
    expect(numbers!.textContent).toBe('1\n2\n3');
    await waitFor(() => expect(code!.querySelector('.hljs-keyword')).toHaveTextContent('class'));
    expect(code!.textContent).toBe('class A {\n  // <b>\n}\n');
  });

  it('이미지는 그 커밋의 원본을 img로. 못 읽으면 안내', async () => {
    const github = install(view({ entries: [file('logo.svg', 900)] }));
    renderRoute(`${HOME}/blob/logo.svg`);
    const img = await screen.findByAltText('logo.svg');
    expect(img).toHaveAttribute('src', `https://raw.githubusercontent.com${raw('logo.svg')}`);
    expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(github.count()).toBe(0);
    fireEvent.error(img);
    expect(await screen.findByText('이미지를 불러오지 못했어요.')).toBeInTheDocument();
  });

  it('크기를 모르는 이미지는 바이트 수를 먼저 묻는다', async () => {
    const github = install(view(), { raw: { [raw('docs/a.png')]: () => new HttpResponse(null, { headers: { 'content-length': '10485761' } }) } });
    renderRoute(`${HOME}/blob/docs/a.png`);
    expect(await screen.findByText('10MB가 넘는 이미지는 여기에서 볼 수 없어요.')).toBeInTheDocument();
    expect(github.calls[0]).toMatchObject({ method: 'HEAD' });
  });

  it('RV15: 한도 — KST 시각, 다른 폴더도 API 0번, 파일은 열린다, 시각이 지나면 [다시 시도]', async () => {
    const reset = String(Date.parse(TEST_NOW) / 1000 + 1);
    const headers = { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': reset };
    const github = install(view(), { api: { [tree('src')]: limited(headers), [tree('docs')]: treeOf([]) }, raw: { [raw('a.ts')]: () => new HttpResponse('ok') } });
    const { user, router } = renderRoute(`${HOME}/tree/src`);
    expect(await screen.findByText('지금은 GitHub에서 더 불러올 수 없어요.')).toBeInTheDocument();
    expect(screen.getByText('오전 10시 1분부터 다시 볼 수 있어요.')).toBeInTheDocument();
    expect(await heading('moim')).toBeInTheDocument();
    await act(() => router.navigate(`${HOME}/tree/docs`));
    expect(await screen.findByText('지금은 GitHub에서 더 불러올 수 없어요.')).toBeInTheDocument();
    expect(github.count('api')).toBe(1);
    await act(() => router.navigate(`${HOME}/blob/a.ts`));
    expect(await screen.findByRole('region', { name: 'a.ts 내용' })).toHaveTextContent('ok');
    await back(router);
    const retry = await screen.findByRole('button', { name: '다시 시도' }); // 1초 뒤 나타난다
    vi.setSystemTime(Date.parse(TEST_NOW) + 2000);
    await user.click(retry);
    expect(await screen.findByRole('list', { name: 'docs' })).toBeInTheDocument();
  });

  it('RV15: 기기 시계가 1시간 틀려도 적힌 시각은 같다', async () => {
    const reset = String(Date.parse(TEST_NOW) / 1000 + 5 * 3600 + 12 * 60);
    install(view(), { api: { [tree('src')]: limited({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': reset }) } });
    renderRoute(`${HOME}/tree/src`, { now: '2026-10-01T11:00:00+09:00' });
    expect(await screen.findByText('오후 3시 12분부터 다시 볼 수 있어요.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument();
  });

  it('RV16: 오프라인 · 그 밖의 실패. 머리는 남는다', async () => {
    const github = install(view(), { api: { [tree('src')]: () => HttpResponse.error() } });
    const { user } = renderRoute(`${HOME}/tree/src`);
    expect(await screen.findByText('GitHub에서 불러오지 못했어요.')).toBeInTheDocument();
    expect(screen.getByText('GitHub에서 불러오지 못했어요.').closest('[role=status]')).toBeInTheDocument();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await user.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByText('인터넷 연결을 확인해 주세요.')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /GitHub에서 보기/ })).toHaveLength(1); // 머리의 것만
    expect(await heading('moim')).toBeInTheDocument();
    github.api[tree('src')] = treeOf([{ path: 'a.ts', size: 1 }]);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    await user.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByRole('link', { name: 'a.ts' })).toBeInTheDocument();
  });

  it('401: GitHub가 막으면 GitHub로만 보낸다. [다시 시도] 없음', async () => {
    install(view(), { api: { [tree('src')]: () => new HttpResponse('{}', { status: 401 }) } });
    renderRoute(`${HOME}/tree/src`);
    expect(await screen.findByText('지금은 GitHub에서만 볼 수 있어요.')).toBeInTheDocument();
    expect(screen.getByText('GitHub에서 불러오지 못했어요.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다시 시도' })).toBeNull();
    expect(screen.getAllByRole('link', { name: /GitHub에서 보기/ })).toHaveLength(2);
  });

  it('RV17: 글 안의 링크로 옮긴다. #제목은 그 제목으로 커서가 간다', async () => {
    install(view({ readme: { path: 'docs/README.md', text: '[안내](guide.md#설치) [소스](../src/) [밖](../../x)\n\n## 여기\n\n[아래](#여기)', truncated: false } }), {
      raw: { [raw('docs/guide.md')]: () => new HttpResponse('# 안내\n\n## 설치\n\n글') },
    });
    const { user, router } = renderRoute(HOME);
    await user.click(await screen.findByRole('link', { name: '아래' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: '여기' })).toHaveFocus());
    expect(screen.getByRole('link', { name: '소스' })).toHaveAttribute('href', `${HOME}/tree/src`);
    expect(screen.queryByRole('link', { name: '밖' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: '안내' }));
    expect(path(router)).toBe(`${HOME}/blob/docs/guide.md`);
    await waitFor(() => expect(screen.getByRole('heading', { name: '설치' })).toHaveFocus());
    await back(router);
    expect(screen.getByRole('link', { name: '안내' })).toHaveFocus();
  });

  it('RV18: blob인데 폴더면 tree로 바꿔 끼운다', async () => {
    const github = install(view(), { api: { [tree('docs')]: treeOf([{ path: 'a.md', size: 1 }]) } });
    const { router } = renderRoute(`${HOME}/blob/docs`);
    expect(await screen.findByRole('list', { name: 'docs' })).toBeInTheDocument();
    expect(path(router)).toBe(`${HOME}/tree/docs`);
    expect(router.state.historyAction).toBe('REPLACE');
    expect(github.calls.map((c) => c.host)).toEqual(['raw', 'api']);
  });

  it('RV18: 목록에서 폴더인 것을 알면 묻지 않고 바꾼다', async () => {
    const github = install(view(), { api: { [tree('src')]: treeOf([]) } });
    const { router } = renderRoute(`${HOME}/blob/src`);
    await waitFor(() => expect(path(router)).toBe(`${HOME}/tree/src`));
    await screen.findByRole('list', { name: 'src' });
    expect(github.count('raw')).toBe(0);
  });

  it('RV18: 둘 다 없으면 안내 + [레포 첫 화면으로]', async () => {
    install();
    renderRoute(`${HOME}/blob/old/x.ts`);
    expect(await screen.findByText('찾는 파일이나 폴더가 없어요.')).toBeInTheDocument();
    expect(screen.getByText('지워졌거나 비공개로 바뀌었을 수 있어요.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '레포 첫 화면으로' })).toHaveAttribute('href', HOME);
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument();
    expect(await heading('moim')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: '레포 안 위치' })).toBeInTheDocument();
    expect(document.title).toBe('페이지를 찾을 수 없음 · 잔디로그');
  });

  it('RV19: README의 위험한 것이 남지 않고 h1은 하나', async () => {
    install(view({ readme: { path: 'README.md', text: '# 큰 제목\n<script>window.hit=1</script><img src=x onerror="window.hit=1"><iframe srcdoc="a"></iframe><p style="color:red">글</p>', truncated: false } }));
    renderRoute(HOME);
    await heading('큰 제목', 3);
    const main = screen.getByRole('main');
    expect(main.querySelector('script, iframe, [onerror], .md [style]')).toBeNull();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect((window as { hit?: number }).hit).toBeUndefined();
  });
});

describe('README 이미지 자리 (시각규격 28절 RV-8)', () => {
  /** 크기를 읽으려고 만든 그림. jsdom은 그림을 받지 않으므로 오지 않는 그림과 같다 */
  let made: HTMLImageElement[] = [];
  beforeEach(() => {
    made = [];
    vi.stubGlobal('Image', function FakeImage() {
      const img = document.createElement('img');
      made.push(img);
      return img;
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const readme = { path: 'README.md', text: '# 모임\n\n![화면](a.png)\n\n아래 글', truncated: false };

  it('크기를 읽는 동안은 뼈대, 알면 맞는 자리와 함께 글이 나온다', async () => {
    install(view({ readme }));
    renderRoute(HOME);
    await waitFor(() => expect(made).toHaveLength(1));
    expect(screen.queryByText('아래 글')).not.toBeInTheDocument();
    Object.defineProperty(made[0], 'naturalWidth', { value: 640 });
    Object.defineProperty(made[0], 'naturalHeight', { value: 320 });
    fireEvent.load(made[0]!);
    expect(screen.getByText('아래 글')).toBeInTheDocument();
    const img = screen.getByRole('img', { name: '화면' });
    expect(img.style.aspectRatio).toBe('640 / 320');
    expect(img.getAttribute('src')).toBe(made[0]!.getAttribute('src'));
  });

  it('오지 않는 그림은 어림 자리로 두고 글을 보인다', async () => {
    install(view({ readme }));
    renderRoute(HOME);
    expect(await screen.findByText('아래 글')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: '화면' })).toHaveAttribute('data-wait', 'line');
  });

  it('README가 아닌 마크다운 파일도 같다. 읽는 중에 다른 곳으로 가면 그만둔다', async () => {
    install(view(), { raw: { [`/${NWO}/${SHA}/docs/a.md`]: () => new HttpResponse('![화면](a.png)\n\n아래 글') } });
    const { router } = renderRoute(`${HOME}/blob/docs/a.md`);
    await waitFor(() => expect(made).toHaveLength(1));
    expect(made[0]).toHaveAttribute('src', `https://raw.githubusercontent.com/${NWO}/${SHA}/docs/a.png`);
    await act(() => router.navigate(HOME));
    expect(made[0]).not.toHaveAttribute('src');
  });
});
