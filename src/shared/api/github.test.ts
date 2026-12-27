import { HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installGithub, limited, treeOf } from '@/test/github';
import { folder, headCommit, imageHead, isRepoName, knownEntry, organization, organizationProjects, organizationRepositories, project, rawFileUrl, readme, repository, resetGithubForTest, textFile } from './github';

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
