import { act, fireEvent, screen, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetGithubForTest } from '@/shared/api/github';
import { backend, backendError } from '@/test/backend';
import { setDevice } from '@/test/chatScreen';
import { githubFx, orgFx } from '@/test/fixtures/github';
import { installGithub, treeOf } from '@/test/github';
import { count, open, pass, quiet, setVisible, settle, startVisible } from '@/test/grassLive';
import { resetMarksForTest } from './lib/marks';
import { resetRenderedForTest } from './lib/useRendered';

/** 레포를 열 때 최신으로 — 흐름문구 41-21 ⑧ RF1 ~ RF10. 실제 자리 · 스크롤은 캡처에서 잰다 */
const A = 'a'.repeat(40);
const B = 'b'.repeat(40);
const NWO = 'jihoon-park/moim';
const HOME = '/profile/6/repos/moim';
const API = `/repos/${NWO}`;
const NOTICE = '새 내용이 있어요.';
const GONE = '없는 레포이거나 지금은 볼 수 없는 레포예요.';

type Over = Record<string, unknown>;
const view = (over: Over = {}) => ({
  status: 'OK', name: 'moim', nameWithOwner: NWO, url: `https://github.com/${NWO}`, fetchedAt: '2026-10-01T06:00:00', defaultBranch: 'main', commitSha: A,
  entries: [{ name: 'old.ts', type: 'FILE', size: 1 }, { name: 'src', type: 'DIRECTORY', size: null }], entriesTruncated: false,
  readme: { path: 'README.md', text: '옛 글', truncated: false }, licenseFileName: null, refreshing: false, ...over,
});
const newer = (over: Over = {}) =>
  view({
    fetchedAt: '2026-10-01T09:58:00', commitSha: B, entries: [{ name: 'new.ts', type: 'FILE', size: 1 }, { name: 'src', type: 'DIRECTORY', size: null }],
    readme: { path: 'README.md', text: '새 글', truncated: false }, licenseFileName: 'LICENSE', ...over,
  });
const notLoaded = (over: Over = {}) => view({ status: 'NOT_LOADED', fetchedAt: null, commitSha: null, entries: [], readme: null, refreshing: true, ...over });
const info = (over: Over = {}) => ({
  fetchedAt: '2026-10-01T06:00:00', homepageUrl: null, topics: ['old-topic'], stargazerCount: 1, forkCount: 0, pushedAt: null,
  languages: { totalBytes: 1, items: [{ name: 'Java', color: '#b07219', bytes: 1 }] }, releases: { totalCount: 0, latest: null }, deployments: { latest: null }, ...over,
});

/** 묻는 차례대로 답한다. 마지막 답은 되풀이한다. 함수는 부른다(던지기) */
const inOrder = (answers: unknown[]) => {
  let i = 0;
  return () => {
    const a = answers[Math.min(i++, answers.length - 1)];
    return typeof a === 'function' ? (a as () => unknown)() : a;
  };
};
const fails = (code: Parameters<typeof backendError>[0]) => () => {
  throw backendError(code);
};
type Api = NonNullable<Parameters<typeof installGithub>[0]>['api'];
function install(views: unknown[], infos: unknown[] = [info()], api: Api = {}, raw: Api = {}) {
  backend.on('repositoryView', inOrder(views));
  backend.on('repositoryInfo', inOrder(infos));
  backend.on('profile', () => ({ id: '6', nickname: '박지훈', github: { repositories: [] } }));
  backend.on('systemNotice', () => null);
  backend.on('membersByGithubIds', () => []);
  return installGithub({ api: { [`${API}/contributors?per_page=100`]: () => new HttpResponse(null, { status: 204 }), ...api }, raw });
}
const asked = () => [count('repositoryView'), count('repositoryInfo')];
const shows = (text: string) => settle(() => void expect(screen.getByText(text)).toBeInTheDocument());
const show = async (path = HOME) => {
  const r = open(path);
  await settle(() => void expect(screen.queryByRole('list', { name: '파일' }) ?? screen.queryByText('아직 파일이 없는 레포예요.')).toBeInTheDocument());
  await quiet();
  return r;
};
const fileNames = () => within(screen.getByRole('list', { name: '파일' })).getAllByRole('listitem').map((li) => li.querySelector('a')?.textContent?.replace(/,.*$/, ''));
const button = () => screen.getByRole('button', { name: '새로고침, 새 내용으로 바꿔요' });
/** 시계가 가짜라 user-event를 쓰지 않는다 */
const click = (el: HTMLElement) =>
  act(() => {
    el.focus();
    fireEvent.click(el);
  });
const toasts = () => screen.queryAllByText('새 내용을 불러왔어요.');

beforeEach(() => {
  resetGithubForTest();
  resetMarksForTest();
  resetRenderedForTest();
  startVisible();
  setDevice({ width: 1280 });
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
  vi.spyOn(window, 'scrollBy').mockImplementation(() => undefined);
});
afterEach(() => vi.restoreAllMocks());

describe('다시 묻기', () => {
  it('RF1: false면 0번', async () => {
    install([view()]);
    await show();
    await pass(30_000);
    expect(asked()).toEqual([1, 1]);
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('RF1: 늘 true면 2초, 그 뒤 3초마다, 5번. 아무 말도 없다', async () => {
    install([view({ refreshing: true })]);
    await show();
    await pass(1_900);
    expect(asked()).toEqual([1, 1]);
    await pass(200);
    expect(asked()).toEqual([2, 2]);
    for (let n = 3; n <= 6; n += 1) {
      await pass(3_100);
      expect(asked()).toEqual([n, n]);
    }
    await pass(30_000);
    expect(asked()).toEqual([6, 6]);
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(screen.getByText('옛 글')).toBeInTheDocument();
  });

  it('RF6 · RF9: 연결 끊김 · 서버 오류는 한 번으로 세고 잇는다. 빈도 제한이면 그친다', async () => {
    install([view({ refreshing: true }), fails('INTERNAL_ERROR'), view({ refreshing: true }), fails('RATE_LIMITED'), newer()]);
    await show();
    await pass(2_100);
    await pass(3_100);
    await pass(3_100);
    expect(count('repositoryView')).toBe(4);
    await pass(30_000);
    expect(count('repositoryView')).toBe(4);
    expect(screen.getByText('옛 글')).toBeInTheDocument();
  });

  it('RF9: 탭이 숨은 동안 0번, 돌아오면 남은 횟수만', async () => {
    install([view({ refreshing: true })]);
    await show();
    await pass(2_100);
    await setVisible(false);
    await pass(60_000);
    expect(count('repositoryView')).toBe(2);
    await setVisible(true);
    await pass(60_000);
    expect(count('repositoryView')).toBe(6);
  });
});

describe('새 값이 오면', () => {
  it('RF2 · RF3: 첫 화면은 그대로이고 안내가 뜬다. 레포 정보는 바로 바뀐다. 누르면 다시 묻지 않고 한 번에 바뀐다', async () => {
    const github = install([view({ refreshing: true }), newer()], [info(), info({ topics: ['new-topic'], fetchedAt: '2026-10-01T09:59:00' })]);
    await show();
    expect(screen.getByText('main 브랜치 · 오늘 오전 6시 기준')).toBeInTheDocument();
    await pass(2_100);
    await shows(NOTICE);
    expect(screen.getByText(NOTICE)).toHaveAttribute('role', 'status');
    expect(button()).not.toHaveFocus();
    expect(fileNames()).toEqual(['old.ts', 'src']);
    expect(screen.getByText('옛 글')).toBeInTheDocument();
    expect(screen.getByText('main 브랜치 · 오늘 오전 6시 기준')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '라이선스 보기' })).toBeNull();
    expect(screen.getByText('new-topic')).toBeInTheDocument();
    expect(screen.getByText('오늘 오전 9시 59분 기준')).toBeInTheDocument();
    // 읽는 차례: 머리 버튼 다음, 레포 정보 앞
    expect(button().compareDocumentPosition(screen.getByRole('region', { name: '레포 정보' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const before = [...asked(), github.count()];
    let skeleton = false;
    const watch = new MutationObserver(() => (skeleton ||= !screen.queryByText('옛 글') && !screen.queryByText('새 글')));
    watch.observe(document.body, { childList: true, subtree: true });
    click(button());
    await shows('새 글');
    watch.disconnect();
    expect(skeleton).toBe(false);
    expect(fileNames()).toEqual(['new.ts', 'src']);
    expect(screen.getByText('main 브랜치 · 오늘 오전 9시 58분 기준')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '라이선스 보기' })).toBeInTheDocument();
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(toasts()).toHaveLength(1);
    expect(screen.getByRole('heading', { name: '파일' })).toHaveFocus();
    expect([...asked(), github.count()]).toEqual(before);
    await pass(30_000);
    expect(asked()).toEqual([2, 2]);
  });

  it('[더 보기]로 펼친 목록은 바뀐 뒤에도 펼친 채다', async () => {
    const many = (tail: string) => Array.from({ length: 20 }, (_, i) => ({ name: `f${i}${tail}.ts`, type: 'FILE', size: 1 }));
    install([view({ refreshing: true, entries: many('') }), newer({ entries: many('-new') })]);
    await show();
    const folded = fileNames().length;
    click(screen.getByRole('button', { name: /더 보기/ }));
    expect(folded).toBeLessThan(20);
    expect(fileNames()).toHaveLength(20);
    await pass(2_100);
    click(button());
    await shows('새 글');
    expect(fileNames()).toHaveLength(20);
    expect(fileNames()[19]).toBe('f19-new.ts');
  });

  it('전에 받은 값이 있어도 새로 열면 처음 온 답이 바로 보인다', async () => {
    install([view(), newer()]);
    const { router } = await show();
    await act(() => router.navigate('/teams'));
    await quiet();
    await act(() => router.navigate(HOME));
    await shows('새 글');
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(toasts()).toHaveLength(0);
  });

  it('뒤로 가기로 돌아왔으면 보던 것을 두고 안내를 띄운다', async () => {
    install([view(), newer()]);
    const { router } = await show();
    await act(() => router.navigate('/teams'));
    await quiet();
    await act(() => router.navigate(-1));
    await shows(NOTICE);
    expect(screen.getByText('옛 글')).toBeInTheDocument();
    click(button());
    await shows('새 글');
  });

  it('레포 정보에서 커서가 있던 것이 없어지면 칸의 제목으로 간다', async () => {
    install([view({ refreshing: true }), view()], [info({ homepageUrl: 'https://moim.example/' }), info({ topics: ['new-topic'] })]);
    await show();
    act(() => screen.getByRole('link', { name: /moim\.example/ }).focus());
    await pass(2_100);
    await shows('new-topic');
    expect(screen.getByRole('heading', { name: '레포 정보' })).toHaveFocus();
  });

  it('RF3: 커밋이 같으면 안내가 없다', async () => {
    install([view({ refreshing: true }), view()], [info(), info({ topics: ['new-topic'] })]);
    await show();
    await pass(2_100);
    await shows('new-topic');
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('늦게 온 답이 또 있으면 안내는 하나이고, 누르면 가장 새 값이다', async () => {
    install([view({ refreshing: true }), newer({ refreshing: true }), newer({ commitSha: 'c'.repeat(40), readme: { path: 'README.md', text: '더 새 글', truncated: false } })]);
    await show();
    await pass(2_100);
    await pass(3_100);
    expect(screen.getAllByText(NOTICE)).toHaveLength(1);
    click(button());
    await shows('더 새 글');
  });

  it('RF4: README를 읽던 중이면 제목의 자리를 지키고 커서도 그 제목으로', async () => {
    install([view({ refreshing: true }), newer()]);
    await show();
    await pass(2_100);
    await shows(NOTICE);
    // 목록은 화면 위로 지나갔고 README 제목은 100 → 바뀐 뒤 148
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const top = this.matches('[data-files]') ? -400 : this.textContent === 'README.md' && this.matches('h2') ? (screen.queryByText('새 글') ? 148 : 100) : 0;
      return { top, bottom: top + 10, height: 10, width: 10, left: 0, right: 10, x: 0, y: top, toJSON: () => ({}) };
    });
    click(button());
    await shows('새 글');
    expect(window.scrollBy).toHaveBeenCalledExactlyOnceWith(0, 48);
    expect(screen.getByRole('heading', { name: 'README.md' })).toHaveFocus();
  });

  it('빈 레포였으면 안내 없이 바로 바뀐다', async () => {
    install([view({ commitSha: null, entries: [], readme: null, refreshing: true }), newer()]);
    await show();
    await pass(2_100);
    await shows('새 글');
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(toasts()).toHaveLength(0);
  });

  it('레포 정보의 새 답이 null이면 지금 값을 두고, OK였다가 NOT_LOADED여도 그대로다', async () => {
    const github = install([view({ refreshing: true }), notLoaded({ refreshing: false })], [info(), null]);
    await show();
    const before = github.count();
    await pass(2_100);
    expect(screen.getByText('old-topic')).toBeInTheDocument();
    expect(screen.getByText('옛 글')).toBeInTheDocument();
    expect(github.count()).toBe(before);
  });
});

describe('RF7: 폴더 · 파일', () => {
  it('폴더에서는 안내가 없고, 첫 화면으로 오면 있다. 누른 뒤에는 새 커밋으로 받는다', async () => {
    const github = install([view({ refreshing: true }), newer()], undefined, {
      [`${API}/git/trees/${A}:src`]: treeOf([{ path: 'a.ts', size: 1 }]),
      [`${API}/git/trees/${B}:src`]: treeOf([{ path: 'b.ts', size: 1 }]),
    });
    const { router } = await show();
    await act(() => router.navigate(`${HOME}/tree/src`));
    await shows('a.ts');
    const before = github.count();
    await pass(2_100);
    expect(count('repositoryView')).toBe(2);
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(screen.getByText('a.ts')).toBeInTheDocument();
    expect(github.count()).toBe(before);
    await act(() => router.navigate(-1));
    await shows(NOTICE);
    expect(screen.getByText('옛 글')).toBeInTheDocument();
    click(button());
    await shows('새 글');
    await act(() => router.navigate(`${HOME}/tree/src`));
    await shows('b.ts');
  });
});

describe('RF6: 그 사이 볼 수 없게 됐을 때', () => {
  it.each([
    ['첫 화면', HOME, '옛 글'],
    ['폴더', `${HOME}/tree/src`, 'a.ts'],
    ['파일', `${HOME}/blob/src/a.txt`, '숨긴 글'],
  ])('%s: 읽는 중이어도 바로 바뀌고, 뒤로 가도 내용이 없다', async (_what, at, text) => {
    install([view({ refreshing: true }), fails('NOT_FOUND')], undefined, { [`${API}/git/trees/${A}:src`]: treeOf([{ path: 'a.ts', size: 1 }, { path: 'a.txt', size: 1 }]) }, { [`/${NWO}/${A}/src/a.txt`]: () => new HttpResponse('숨긴 글') });
    const { router } = open(at);
    await shows(text);
    await quiet();
    await pass(2_100);
    await shows(GONE);
    expect(screen.queryByText(text)).toBeNull();
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
    // 커서가 본문에 없었으므로 옮기지 않고 읽어 준다
    expect(document.body).toHaveFocus();
    expect(screen.getAllByRole('status').map((e) => e.textContent)).toContain('찾는 내용이 없어요.');
    await act(() => router.navigate('/teams'));
    await quiet();
    await act(() => router.navigate(-1));
    await shows(GONE);
    expect(screen.queryByText(text)).toBeNull();
    await pass(30_000);
    expect(screen.queryByText(text)).toBeNull();
  });

  it('커서가 본문에 있었으면 새 제목으로 옮긴다', async () => {
    install([view({ refreshing: true }), fails('NOT_FOUND')]);
    await show();
    act(() => screen.getByRole('link', { name: 'old.ts' }).focus());
    await pass(2_100);
    await shows(GONE);
    expect(screen.getByRole('heading', { name: '찾는 내용이 없어요.' })).toHaveFocus();
  });

  it('아이디가 바뀐 것을 알게 되면 바로 그 화면이다', async () => {
    install([view({ refreshing: true }), view({ status: 'IDENTITY_MISMATCH', nameWithOwner: null, url: null, commitSha: null, entries: [], readme: null })]);
    await show();
    await pass(2_100);
    await settle(() => void expect(screen.queryByText('옛 글')).toBeNull());
    expect(screen.queryByRole('region', { name: '레포 정보' })).toBeNull();
  });
});

describe('RF8: 아직 못 받은 레포', () => {
  const direct: Api = {
    [API]: () => HttpResponse.json({}, { status: 500 }),
    [`${API}/commits/HEAD`]: () => new HttpResponse(A),
    [`${API}/git/trees/${A}`]: treeOf([{ path: 'github.ts', size: 1 }]),
  };

  it('뼈대로 기다리고 GitHub를 부르지 않는다. OK가 오면 바로 보인다', async () => {
    const github = install([notLoaded(), newer()], [null, info()], direct);
    open(HOME);
    await settle(() => expect(count('repositoryView')).toBe(1));
    await pass(1_500);
    expect(document.querySelector('[aria-busy]')).not.toBeNull();
    expect(github.count()).toBe(0);
    await pass(600);
    await shows('새 글');
    expect(github.calls.map((c) => c.path)).toEqual([`${API}/contributors?per_page=100`]);
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('두 번 물어도 없으면 GitHub가 대신하고, 그 뒤 같은 커밋이 오면 안내가 없다', async () => {
    const github = install([notLoaded(), notLoaded(), notLoaded(), newer({ commitSha: A })], [info()], direct);
    open(HOME);
    await settle(() => expect(count('repositoryView')).toBe(1));
    await pass(2_100);
    expect(github.count()).toBe(0);
    await pass(3_100);
    await shows('github.ts');
    await pass(3_100);
    expect(count('repositoryView')).toBe(4);
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(screen.getByText('github.ts')).toBeInTheDocument();
  });

  it('그 뒤 다른 커밋이 오면 안내를 띄운다', async () => {
    install([notLoaded(), notLoaded(), notLoaded(), newer()], [info()], direct);
    open(HOME);
    await settle(() => expect(count('repositoryView')).toBe(1));
    await pass(2_100);
    await pass(3_100);
    await shows('github.ts');
    await pass(3_100);
    await shows(NOTICE);
    click(button());
    await shows('새 글');
    expect(screen.queryByText('github.ts')).toBeNull();
  });

  it('repositoryInfo만 null이어도 같은 기준이다. 나중에 온 서버 값으로 바꾸되 서버가 못 받은 것은 GitHub의 것을 둔다', async () => {
    const github = install([view({ refreshing: true })], [null, null, null, info({ languages: null })], {
      [API]: () => HttpResponse.json({ name: 'moim', full_name: NWO, private: false, visibility: 'public', html_url: `https://github.com/${NWO}`, default_branch: 'main', topics: ['github-topic'] }),
      [`${API}/languages`]: () => HttpResponse.json({ Go: 1 }),
    });
    await show();
    await pass(2_100);
    expect(github.count()).toBe(0);
    await pass(3_100);
    await shows('github-topic');
    click(screen.getByRole('button', { name: '정보 더 보기' }));
    await shows('Go');
    await pass(3_100);
    await shows('old-topic');
    expect(screen.queryByText('github-topic')).toBeNull();
    expect(screen.getByText('Go')).toBeInTheDocument();
  });
});

it('RF10: 조직 레포는 다시 묻지 않는다', async () => {
  install([view({ refreshing: true })], undefined, {
    '/repos/acme/kit': () => HttpResponse.json({ name: 'kit', full_name: 'acme/kit', private: false, visibility: 'public', html_url: 'https://github.com/acme/kit', default_branch: 'main' }),
    '/repos/acme/kit/commits/HEAD': () => new HttpResponse(A),
    [`/repos/acme/kit/git/trees/${A}`]: treeOf([{ path: 'a.ts', size: 1 }]),
  });
  backend.on('profile', () => ({ id: '6', nickname: '박지훈', github: githubFx({ organizations: [orgFx('acme')] }) }));
  await show('/profile/6/orgs/acme/repos/kit');
  await pass(30_000);
  expect(asked()).toEqual([0, 0]);
  expect(screen.queryByText(NOTICE)).toBeNull();
});
