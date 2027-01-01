import { HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installGithub, limited, treeOf } from '@/test/github';
import { canCallUnasked, contributors, deployments, folder, forgetRepository, headCommit, imageHead, isRepoName, knownEntry, languages, organization, organizationProjects, organizationRepositories, project, rawFileUrl, readme, releases, repository, resetGithubForTest, textFile } from './github';

const SHA = 'a'.repeat(40);
const REPO = 'jiwoo/moim';
const base64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''));
const readmeBody = (bytes: Uint8Array, path = 'README.md') => () => HttpResponse.json({ type: 'file', path, encoding: 'base64', content: base64(bytes).replace(/(.{60})/g, '$1\n') });
const utf8 = (s: string) => new TextEncoder().encode(s);

beforeEach(() => {
  resetGithubForTest();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-01T10:00:00+09:00'));
});
afterEach(() => vi.unstubAllGlobals());

it('볼 수 없게 된 레포의 것만 모두 버린다 (흐름문구 41-21 ⑤)', async () => {
  const other = `${REPO}-2`;
  const sources = (name: string) => [headCommit(name, '1'), folder(name, SHA, []), textFile(name, SHA, ['a.txt']), imageHead(name, SHA, ['a.png']), languages(name)];
  const one = (name: string) => ({
    [`/repos/${name}/commits/HEAD`]: () => new HttpResponse(SHA),
    [`/repos/${name}/git/trees/${SHA}`]: treeOf([{ path: 'a.txt', size: 1 }]),
    [`/repos/${name}/languages`]: () => HttpResponse.json({ Go: 1 }),
  });
  const file = (name: string) => ({ [`/${name}/${SHA}/a.txt`]: () => new HttpResponse('a'), [`/${name}/${SHA}/a.png`]: () => new HttpResponse(new Uint8Array(4)) });
  installGithub({ api: { ...one(REPO), ...one(other) }, raw: { ...file(REPO), ...file(other) } });
  for (const r of [...sources(REPO), ...sources(other)]) await r.load();
  forgetRepository('JiWoo/moim');
  expect(sources(REPO).map((r) => r.peek())).toEqual(Array(5).fill(undefined));
  expect(sources(other).every((r) => r.peek() !== undefined)).toBe(true);
});

describe('요청 모양 (흐름문구 41-8, RV9)', () => {
  it('토큰 · 쿠키 · 보던 주소를 넣지 않고 넘어가는 응답을 따라가지 않는다', async () => {
    localStorage.setItem('jandilog.token', 'secret');
    installGithub({ api: { [`/repos/${REPO}/commits/HEAD`]: () => new HttpResponse(SHA) }, raw: { [`/${REPO}/${SHA}/a.txt`]: () => new HttpResponse('a') } });
    const spy = vi.spyOn(globalThis, 'fetch');
    await headCommit(REPO, '1').load();
    await textFile(REPO, SHA, ['a.txt']).load();
    expect(spy).toHaveBeenCalledTimes(2);
    for (const [, init] of spy.mock.calls) {
      expect(init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'manual' });
      expect(Object.keys(init?.headers ?? {}).filter((h) => h !== 'Accept')).toEqual([]);
    }
  });

  it.each([
    ['a/b/c'], ['a'], ['../b'], ['a/..'], ['a/.'], ['a/b?x'], ['a/b#x'], ['a/b%2F'], ['a b/c'], ['/b'], ['a/'], ['evil.com/a'], ['a@b/c'],
  ])('레포 이름 %j은 부르지 않고 거절한다', async (name) => {
    const github = installGithub();
    await expect(headCommit(name, '1').load()).rejects.toMatchObject({ kind: 'notFound' });
    await expect(folder(name, SHA, []).load()).rejects.toMatchObject({ kind: 'notFound' });
    expect(() => rawFileUrl(name, SHA, ['a'])).toThrow();
    expect(github.count()).toBe(0);
  });

  it.each([[['..']], [['a', '..', 'b']], [['.']], [['']], [['a/b']], [['a\0b']]])('경로 %j은 부르지 않고 거절한다', async (path) => {
    const github = installGithub();
    await expect(folder(REPO, SHA, path).load()).rejects.toMatchObject({ kind: 'notFound' });
    await expect(textFile(REPO, SHA, path).load()).rejects.toMatchObject({ kind: 'notFound' });
    expect(github.count()).toBe(0);
  });

  it.each(['main', 'HEAD', '', 'A'.repeat(40), `${SHA}/..`])('커밋 %j은 거절한다', (sha) => {
    expect(() => rawFileUrl(REPO, sha, ['a'])).toThrow();
  });

  it('경로는 칸마다 인코딩한다 (RV20)', () => {
    expect(rawFileUrl(REPO, SHA, ['문서', 'a #?%.md'])).toBe(`https://raw.githubusercontent.com/${REPO}/${SHA}/%EB%AC%B8%EC%84%9C/a%20%23%3F%25.md`);
  });

  it('isRepoName', () => {
    expect(['a', 'a.b_c-1', '.github', 'x'.repeat(100)].every(isRepoName)).toBe(true);
    expect(['', '.', '..', 'a/b', 'a b', '한글', 'x'.repeat(101)].some(isRepoName)).toBe(false);
  });
});

describe('커밋 · 폴더', () => {
  it('빈 레포(409)는 null, 이름이 바뀐 레포(301)는 없는 레포 — 따라가지 않는다 (41-6)', async () => {
    const github = installGithub({
      api: {
        '/repos/a/empty/commits/HEAD': () => HttpResponse.json({}, { status: 409 }),
        '/repos/a/moved/commits/HEAD': () => new HttpResponse(null, { status: 301, headers: { Location: 'https://api.github.com/repositories/1/commits/HEAD' } }),
      },
    });
    await expect(headCommit('a/empty', '1').load()).resolves.toBeNull();
    await expect(headCommit('a/moved', '1').load()).rejects.toMatchObject({ kind: 'notFound' });
    expect(github.count()).toBe(2);
  });

  it('폴더 먼저 · 이름순(대소문자 무시), 종류와 크기 · 라이선스 (41-5 · 41-1 S6)', async () => {
    installGithub({
      api: {
        [`/repos/${REPO}/git/trees/${SHA}`]: treeOf([
          { path: 'b.ts', size: 10 }, { path: 'A.ts', size: 0 }, { path: 'src', type: 'tree' }, { path: 'Docs', type: 'tree' },
          { path: 'link', mode: '120000', size: 3 }, { path: 'lib', type: 'commit' }, { path: 'LICENSE.md', size: 5 },
        ]),
      },
    });
    const got = await folder(REPO, SHA, []).load();
    expect(got.entries).toEqual([
      { name: 'Docs', type: 'DIRECTORY', size: null }, { name: 'src', type: 'DIRECTORY', size: null },
      { name: 'A.ts', type: 'FILE', size: 0 }, { name: 'b.ts', type: 'FILE', size: 10 }, { name: 'lib', type: 'SUBMODULE', size: null },
      { name: 'LICENSE.md', type: 'FILE', size: 5 }, { name: 'link', type: 'SYMLINK', size: null },
    ]);
    expect(got).toMatchObject({ truncated: false, licenseFileName: 'LICENSE.md' });
    expect(knownEntry(REPO, SHA, ['b.ts'])).toMatchObject({ size: 10 });
    expect(knownEntry(REPO, SHA, ['src', 'x'])).toBeUndefined();
  });

  it('501개면 500개에서 자르고, 라이선스는 자르기 전에 찾는다 (RV12)', async () => {
    const files = Array.from({ length: 500 }, (_, i) => ({ path: `a${String(i).padStart(3, '0')}`, size: 1 }));
    installGithub({ api: { [`/repos/${REPO}/git/trees/${SHA}:src`]: treeOf([...files, { path: 'UNLICENSE', size: 1 }]) } });
    const got = await folder(REPO, SHA, ['src']).load();
    expect(got.entries).toHaveLength(500);
    expect(got).toMatchObject({ truncated: true, licenseFileName: 'UNLICENSE' });
  });

  it('폴더가 아니라 파일이면(422) 없는 경로다', async () => {
    installGithub({ api: { [`/repos/${REPO}/git/trees/${SHA}:a.ts`]: () => HttpResponse.json({}, { status: 422 }) } });
    await expect(folder(REPO, SHA, ['a.ts']).load()).rejects.toMatchObject({ kind: 'notFound' });
  });

  it('한 번 받은 것은 다시 받지 않는다. 실패는 기억하지 않는다. 동시에 물어도 한 번이다 (41-8)', async () => {
    const path = `/repos/${REPO}/git/trees/${SHA}:src`;
    const github = installGithub({ api: { [path]: () => HttpResponse.json({}, { status: 500 }) } });
    await expect(folder(REPO, SHA, ['src']).load()).rejects.toMatchObject({ kind: 'failed' });
    github.api[path] = treeOf([]);
    await Promise.all([folder(REPO, SHA, ['src']).load(), folder(REPO, SHA, ['src']).load()]);
    await folder(REPO, SHA, ['src']).load();
    expect(github.count()).toBe(2);
    expect(folder(REPO, SHA, ['src']).peek()).toBeDefined();
  });
});

describe('README', () => {
  const at = `/repos/${REPO}/readme?ref=${SHA}`;
  it('글을 풀고, 없으면 null, 1MB를 넘어 내용이 없으면 빈 글 + 잘림', async () => {
    const github = installGithub({ api: { [at]: readmeBody(utf8('# 안녕'), 'docs/README.md') } });
    await expect(readme(REPO, SHA).load()).resolves.toEqual({ path: 'docs/README.md', text: '# 안녕', truncated: false });
    resetGithubForTest();
    github.api[at] = () => HttpResponse.json({ type: 'file', path: 'README.md', encoding: 'none', content: '' });
    await expect(readme(REPO, SHA).load()).resolves.toEqual({ path: 'README.md', text: '', truncated: true });
    resetGithubForTest();
    delete github.api[at];
    await expect(readme(REPO, SHA).load()).resolves.toBeNull();
  });

  it('100KB에서 자르되 글자 가운데서 자르지 않는다', async () => {
    installGithub({ api: { [at]: readmeBody(utf8(`a${'가'.repeat(40_000)}`)) } });
    const got = await readme(REPO, SHA).load();
    expect(got).toMatchObject({ truncated: true });
    expect(got!.text).not.toContain('\uFFFD');
    expect(utf8(got!.text).length).toBeLessThanOrEqual(102_400);
    expect(utf8(got!.text).length).toBeGreaterThan(102_396);
  });
});

describe('파일 (RV14)', () => {
  const load = (body: BodyInit) => {
    resetGithubForTest();
    installGithub({ raw: { [`/${REPO}/${SHA}/f`]: () => new HttpResponse(body) } });
    return textFile(REPO, SHA, ['f']).load();
  };
  it('1,048,576바이트는 보이고 1,048,577바이트는 받다가 멈춘다', async () => {
    await expect(load('a'.repeat(1_048_576))).resolves.toMatchObject({ kind: 'text', size: 1_048_576 });
    await expect(load('a'.repeat(1_048_577))).resolves.toEqual({ kind: 'tooLarge' });
  });
  it('1MB를 넘으면 나머지를 받지 않는다', async () => {
    let sent = 0;
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        sent += 1;
        c.enqueue(new Uint8Array(64 * 1024).fill(97));
      },
      cancel,
    });
    await expect(load(body)).resolves.toEqual({ kind: 'tooLarge' });
    expect(sent).toBeLessThan(40);
  });
  it('앞 8,000바이트의 NUL만 이진으로 본다. 빈 파일은 0바이트 글자 파일이다', async () => {
    await expect(load('ab\0c')).resolves.toEqual({ kind: 'binary' });
    await expect(load(`${'a'.repeat(7999)}\0`)).resolves.toEqual({ kind: 'binary' });
    await expect(load(`${'a'.repeat(8000)}\0`)).resolves.toMatchObject({ kind: 'text' });
    await expect(load('')).resolves.toEqual({ kind: 'text', text: '', size: 0 });
  });
  it('이미지 크기만 묻기', async () => {
    const github = installGithub({ raw: { [`/${REPO}/${SHA}/a.png`]: () => new HttpResponse(null, { headers: { 'content-length': '123' } }) } });
    await expect(imageHead(REPO, SHA, ['a.png']).load()).resolves.toEqual({ size: 123 });
    expect(github.calls[0]).toMatchObject({ method: 'HEAD', host: 'raw' });
  });
});

describe('못 받았을 때 (41-9)', () => {
  const now = Date.parse('2026-10-01T10:00:00+09:00');
  const head = (n: string) => headCommit(REPO, n).load();
  const at = `/repos/${REPO}/commits/HEAD`;

  it('남은 횟수 0이면 풀리는 시각까지 API를 다시 부르지 않는다. 파일은 열린다. 시각이 지나면 다시 부른다', async () => {
    const reset = now / 1000 + 600;
    const github = installGithub({
      api: { [at]: limited({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset), 'retry-after': '5' }) },
      raw: { [`/${REPO}/${SHA}/a`]: () => new HttpResponse('a') },
    });
    await expect(head('1')).rejects.toMatchObject({ kind: 'limit', resumeAt: reset * 1000 });
    await expect(folder(REPO, SHA, []).load()).rejects.toMatchObject({ kind: 'limit', resumeAt: reset * 1000 });
    expect(github.count('api')).toBe(1);
    await expect(textFile(REPO, SHA, ['a']).load()).resolves.toMatchObject({ kind: 'text' });
    github.api[at] = () => new HttpResponse(SHA);
    vi.setSystemTime(reset * 1000);
    await expect(head('2')).resolves.toBe(SHA);
  });

  it('Retry-After만 있으면 지금 + 그 초, 둘 다 없는 429는 시각을 모른다. 까닭 없는 403은 그 밖의 실패다', async () => {
    const github = installGithub({ api: { [at]: limited({ 'retry-after': '90' }, 429) } });
    await expect(head('1')).rejects.toMatchObject({ kind: 'limit', resumeAt: now + 90_000 });
    resetGithubForTest();
    github.api[at] = limited({}, 429);
    await expect(head('1')).rejects.toMatchObject({ kind: 'limit', resumeAt: null });
    github.api[at] = limited({ 'x-ratelimit-remaining': '12' });
    await expect(head('1')).rejects.toMatchObject({ kind: 'failed' });
  });

  it('함께 보낸 요청 가운데 하나만 걸려도, 늦게 온 성공이 풀리는 시각을 지우지 않는다', async () => {
    const reset = Date.parse('2026-10-01T10:37:00+09:00') / 1000;
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    const github = installGithub({
      api: {
        '/orgs/acme': async () => {
          await gate;
          return HttpResponse.json({ public_repos: 1 });
        },
        '/orgs/acme/projectsV2?per_page=100': limited({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset) }),
      },
    });
    const slow = organization('acme').load();
    await expect(organizationProjects('acme').load()).rejects.toMatchObject({ kind: 'limit', resumeAt: reset * 1000 });
    release();
    await expect(slow).resolves.toMatchObject({ repositoryCount: 1 });
    await expect(repository('acme/kit').load()).rejects.toMatchObject({ kind: 'limit', resumeAt: reset * 1000 });
    expect(github.count()).toBe(2);
  });

  it('401은 blocked — 한도로 치지 않는다', async () => {
    installGithub({ api: { '/orgs/acme': () => new HttpResponse('{}', { status: 401 }) } });
    await expect(organization('acme').load()).rejects.toMatchObject({ kind: 'blocked', resumeAt: null });
  });

  it.each(['a_b', '', 'a/b', '..', 'x'.repeat(40)])('조직 이름 %j은 부르지 않고 거절한다', async (login) => {
    const github = installGithub();
    await expect(organization(login).load()).rejects.toMatchObject({ kind: 'notFound' });
    await expect(organizationRepositories(login).load()).rejects.toMatchObject({ kind: 'notFound' });
    await expect(project({ type: 'org', login }, '1').load()).rejects.toMatchObject({ kind: 'notFound' });
    await expect(project({ type: 'user', login: 'a' }, '1/../2').load()).rejects.toMatchObject({ kind: 'notFound' });
    expect(github.count()).toBe(0);
  });

  it('raw 429는 시각을 모르는 한도이고 API를 막지 않는다', async () => {
    installGithub({ api: { [at]: () => new HttpResponse(SHA) }, raw: { [`/${REPO}/${SHA}/a`]: limited({}, 429) } });
    await expect(textFile(REPO, SHA, ['a']).load()).rejects.toMatchObject({ kind: 'limit', resumeAt: null });
    await expect(head('1')).resolves.toBe(SHA);
  });

  it('요청이 끊기면 기기가 오프라인인지에 따라 나눈다', async () => {
    installGithub({ api: { [at]: () => HttpResponse.error() } });
    await expect(head('1')).rejects.toMatchObject({ kind: 'failed' });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await expect(head('1')).rejects.toMatchObject({ kind: 'offline' });
  });
});

describe('레포 정보 (흐름문구 41-20)', () => {
  const at = `/repos/${REPO}`;
  const json = (body: unknown, headers?: Record<string, string>) => () => HttpResponse.json(body as object, { headers });

  it('언어: 많은 차례로 5개와 전체 바이트. 색은 없다', async () => {
    installGithub({ api: { [`${at}/languages`]: json({ A: 1, B: 60, C: 20, D: 10, E: 5, F: 4, G: 'x', H: 0 }) } });
    expect(await languages(REPO).load()).toEqual({ totalBytes: 100, items: [['B', 60], ['C', 20], ['D', 10], ['E', 5], ['F', 4]].map(([name, bytes]) => ({ name, bytes, color: null })) });
  });

  it('기여자: 204면 없음, 다음 쪽이 있으면 더 있음. 계정이 없는 것은 버린다', async () => {
    const github = installGithub({ api: { [`${at}/contributors?per_page=100`]: () => new HttpResponse(null, { status: 204 }) } });
    expect(await contributors(REPO).load()).toEqual({ people: [], hasMore: false });
    resetGithubForTest();
    github.api[`${at}/contributors?per_page=100`] = json(
      [{ id: 7, login: 'a', type: 'User', avatar_url: 'https://avatars.githubusercontent.com/u/7' }, { id: 8, login: 'b[bot]', type: 'Bot', avatar_url: 'https://evil.example/x' }, { type: 'Anonymous', name: 'c' }],
      { link: '<https://api.github.com/x?page=2>; rel="next"' },
    );
    expect(await contributors(REPO).load()).toEqual({
      people: [{ id: '7', login: 'a', avatarUrl: 'https://avatars.githubusercontent.com/u/7', isBot: false }, { id: '8', login: 'b[bot]', avatarUrl: null, isBot: true }],
      hasMore: true,
    });
  });

  it('릴리스: 마지막 쪽 번호가 개수다', async () => {
    const path = `${at}/releases?per_page=1`;
    const one = { tag_name: 'v2', html_url: 'https://github.com/x', published_at: '2026-01-01T00:00:00Z' };
    const latest = { tagName: 'v2', url: 'https://github.com/x', publishedAt: '2026-01-01T00:00:00Z' };
    const github = installGithub({ api: { [path]: json([one], { link: '<https://api.github.com/r?per_page=1&page=2>; rel="next", <https://api.github.com/r?per_page=1&page=1204>; rel="last"' }) } });
    expect(await releases(REPO).load()).toEqual({ totalCount: 1204, latest });
    resetGithubForTest();
    github.api[path] = json([one]);
    expect(await releases(REPO).load()).toEqual({ totalCount: 1, latest });
    resetGithubForTest();
    github.api[path] = json([]);
    expect(await releases(REPO).load()).toEqual({ totalCount: 0, latest: null });
  });

  describe('배포', () => {
    const deployment = (id: number, environment: string) => ({ id, environment, created_at: `2026-01-0${id}T00:00:00Z` });
    const load = async (all: unknown[], id?: number, statuses: unknown[] = []) => {
      const github = installGithub({ api: { [`${at}/deployments?per_page=100`]: json(all), ...(id ? { [`${at}/deployments/${id}/statuses?per_page=1`]: json(statuses) } : {}) } });
      return { value: await deployments(REPO).load(), github };
    };

    it.each([
      ['production(대소문자 무시)', ['preview', 'github-pages', 'Production'], 3],
      ['github-pages', ['preview', 'github-pages', 'Production – web'], 2],
      ['가장 최근', ['preview', 'staging'], 1],
    ])('고르는 차례: %s', async (_what, names, id) => {
      const { value } = await load(names.map((n, i) => deployment(i + 1, n)), id);
      // 상태 기록이 없으면 배포를 만든 시각
      expect(value.latest).toEqual({ environment: names[id - 1], state: 'UNKNOWN', updatedAt: `2026-01-0${id}T00:00:00Z` });
    });

    it.each([
      ['success', 'SUCCESS'], ['failure', 'FAILURE'], ['error', 'FAILURE'], ['queued', 'IN_PROGRESS'], ['pending', 'IN_PROGRESS'], ['in_progress', 'IN_PROGRESS'], ['waiting', 'IN_PROGRESS'],
      ['inactive', 'INACTIVE'], ['새 상태', 'UNKNOWN'], ['constructor', 'UNKNOWN'],
    ])('상태 %s → %s', async (state, expected) => {
      const { value } = await load([deployment(1, 'production')], 1, [{ state, created_at: '2026-02-01T00:00:00Z' }]);
      expect(value.latest).toMatchObject({ state: expected, updatedAt: '2026-02-01T00:00:00Z' });
    });

    it('배포가 없으면 상태를 묻지 않는다. 상태를 못 받으면 배포를 못 받은 것이다', async () => {
      const none = await load([]);
      expect(none.value).toEqual({ latest: null });
      expect(none.github.count()).toBe(1);
      resetGithubForTest();
      await expect(load([deployment(1, 'production')])).rejects.toMatchObject({ kind: 'notFound' });
    });
  });

  it('남은 횟수가 10번 이하인 것을 알면 저절로 부르지 않는다. 시각이 지나면 다시 부른다', async () => {
    const reset = Date.now() / 1000 + 600;
    const left = (n: number, at = reset) => () => new HttpResponse(SHA, { headers: { 'x-ratelimit-remaining': String(n), 'x-ratelimit-reset': String(at) } });
    const github = installGithub();
    const hear = async (reply: () => Response) => {
      github.api[`${at}/commits/HEAD`] = reply;
      await headCommit(REPO, String(Math.random())).load().catch(() => undefined);
    };
    expect(canCallUnasked()).toBe(true);
    await hear(left(11));
    expect(canCallUnasked()).toBe(true);
    await hear(left(10));
    expect(canCallUnasked()).toBe(false);
    // 먼저 보낸 것의 답이 늦게 와도 적은 쪽을 믿는다
    await hear(left(12));
    expect(canCallUnasked()).toBe(false);
    await hear(left(59, reset + 3600));
    expect(canCallUnasked()).toBe(true);
    await hear(left(3, reset + 3600));
    vi.setSystemTime(new Date((reset + 3601) * 1000));
    expect(canCallUnasked()).toBe(true);
    // 한도에 걸린 뒤에는 부르지 않고 시각을 알 수 있어 된다
    await hear(limited({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(reset + 7200) }));
    expect(canCallUnasked()).toBe(true);
  });
});
