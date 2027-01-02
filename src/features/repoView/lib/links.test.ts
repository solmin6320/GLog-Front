import { describe, expect, it } from 'vitest';
import vercel from '../../../../vercel.json?raw';
import { IMAGE_ORIGINS, type LinkContext, resolveImage, resolveLink } from './links';

const SHA = 'b'.repeat(40);
const ctx: LinkContext = { place: { userId: '9', org: null }, repo: 'moim', nameWithOwner: 'jiwoo/moim', sha: SHA, defaultBranch: 'main', dir: ['docs'] };
const inside = (to: string) => ({ kind: 'inside', to: `/profile/9/repos/moim${to}` });
const raw = (p: string) => ({ kind: 'show', src: `https://raw.githubusercontent.com/jiwoo/moim/${SHA}/${p}` });

describe('resolveLink (흐름문구 41-10, RV17)', () => {
  it.each([
    ['guide.md', '/blob/docs/guide.md'],
    ['./guide.md#%EC%84%A4%EC%B9%98', '/blob/docs/guide.md#%EC%84%A4%EC%B9%98'],
    ['guide.md#설치', '/blob/docs/guide.md#%EC%84%A4%EC%B9%98'],
    ['../src/', '/tree/src'],
    ['../src', '/blob/src'],
    ['/README.md', '/blob/README.md'],
    ['/', ''],
    ['..', ''],
    ['../LICENSE?raw=true', '/blob/LICENSE'],
    ['a b/%23c.md', '/blob/docs/a%20b/%23c.md'],
    ['https://github.com/jiwoo/moim/blob/main/src/a.ts#L3', '/blob/src/a.ts#L3'],
    ['https://GitHub.com/Jiwoo/Moim/tree/HEAD/src', '/tree/src'],
    ['http://github.com/jiwoo/moim/tree/main', ''],
    ['\\\\evil.example', null],
  ])('%s', (href, to) => {
    if (to === null) expect(resolveLink(href, ctx)?.kind).not.toBe('inside');
    else expect(resolveLink(href, ctx)).toEqual(inside(to));
  });

  it('브랜치 이름에 /가 들어도 기본 브랜치면 안으로', () => {
    expect(resolveLink('https://github.com/jiwoo/moim/blob/feat/x/a.ts', { ...ctx, defaultBranch: 'feat/x' })).toEqual(inside('/blob/a.ts'));
  });

  it.each([
    'https://github.com/jiwoo/moim/issues/3', 'https://github.com/jiwoo/moim', 'https://github.com/jiwoo/moim/blob/dev/a.ts', 'https://github.com/jiwoo/moim/blob/mainline/a.ts',
    'https://github.com/other/moim/blob/main/a.ts', 'https://github.com.evil.example/jiwoo/moim/blob/main/a.ts', 'https://github.com@evil.example/jiwoo/moim/blob/main/a', 'https://example.com/',
  ])('새 탭: %s', (href) => {
    expect(resolveLink(href, ctx)).toEqual({ kind: 'outside', url: new URL(href).href });
  });

  it('프로토콜 없는 주소는 https로 새 탭', () => {
    expect(resolveLink('//example.com/a', ctx)).toEqual({ kind: 'outside', url: 'https://example.com/a' });
  });

  it('제목 · 메일', () => {
    expect(resolveLink('#설치', ctx)).toEqual({ kind: 'anchor', hash: '설치' });
    expect(resolveLink('#%EC%84%A4%EC%B9%98', ctx)).toEqual({ kind: 'anchor', hash: '설치' });
    expect(resolveLink('mailto:a@example.com', ctx)).toEqual({ kind: 'mail', url: 'mailto:a@example.com' });
  });

  it.each([
    'javascript:alert(1)', 'JaVaScRiPt:alert(1)', '  javascript:alert(1)', '\u0001javascript:alert(1)', 'java\nscript:alert(1)', 'java\tscript:alert(1)', 'javascript\n:alert(1)',
    'data:text/html,<script>alert(1)</script>', 'DATA:text/html;base64,PHN2Zz4=', 'vbscript:x', 'file:///etc/passwd', 'blob:https://x/1', 'ftp://example.com', 'tel:010',
    '../../x', '/../x', '../%2e%2e/x', 'a/%2F/b', '%00', '%', '', ' ', '#',
  ])('링크를 뗀다: %j', (href) => {
    expect(resolveLink(href, ctx)).toBeNull();
  });
});

describe('resolveImage (흐름문구 41-10)', () => {
  it.each([
    ['shot.png', 'docs/shot.png'], ['../logo.svg?raw=true', 'logo.svg'], ['/a b.png#gh-light-mode-only', 'a%20b.png'],
    ['https://github.com/jiwoo/moim/raw/main/x.png', 'x.png'], ['https://github.com/jiwoo/moim/blob/HEAD/x.png?raw=true', 'x.png'],
  ])('이 레포: %s', (src, path) => {
    expect(resolveImage(src, ctx)).toEqual(raw(path));
  });

  it.each([
    'https://user-images.githubusercontent.com/1/2.png', 'https://github.com/user-attachments/assets/abc-1', 'https://github.com/jiwoo/moim/assets/1/abc', 'https://img.shields.io/badge/a-b-green?style=flat',
    'https://raw.githubusercontent.com/a/b/main/c.png',
  ])('그대로: %s', (src) => {
    expect(resolveImage(src, ctx)).toEqual({ kind: 'show', src });
  });

  it('http로 적은 허용 주소도 https로 부른다', () => {
    expect(resolveImage('http://img.shields.io/a', ctx)).toEqual({ kind: 'show', src: 'https://img.shields.io/a' });
  });

  it.each([
    'https://example.com/a.png', 'https://img.shields.io.evil.example/a', 'https://img.shields.io:8443/a', 'https://u:p@img.shields.io/a', 'https://github.com/jiwoo/moim/actions/workflows/ci.yml/badge.svg',
    'https://github.com/logout',
  ])('막는다: %s', (src) => {
    expect(resolveImage(src, ctx)).toEqual({ kind: 'blocked', url: new URL(src).href });
  });

  it.each(['data:image/svg+xml,<svg onload=alert(1)>', 'javascript:alert(1)', 'blob:x', '../../x.png', ''])('주소 없이 막는다: %j', (src) => {
    expect(resolveImage(src, ctx)).toEqual({ kind: 'blocked', url: null });
  });

  it('어두운 화면용 그림', () => {
    expect(resolveImage('a.png#gh-dark-mode-only', ctx)).toEqual({ kind: 'dark' });
  });
});

describe('아주 긴 주소 (보안 검토 1)', () => {
  const N = 1_000_000;
  const quick = (run: () => unknown) => {
    const at = performance.now();
    run();
    return performance.now() - at;
  };
  // 길이의 제곱이면 100만 자에 10분이 넘는다
  it.each([
    ['가운데 빈 칸', `x${' '.repeat(N)}y`], ['앞뒤 빈 칸', `${' '.repeat(N)}x${' '.repeat(N)}`], ['제어 글자', `x${'\u0001'.repeat(N)}y`], ['탭', `x${'\t'.repeat(N)}y`],
    ['/', `x${'/'.repeat(N)}y`], ['../', '../'.repeat(N / 4)], ['?', '?'.repeat(N)], ['#', '#'.repeat(N)], ['%', '%'.repeat(N)], ['글자 : 없음', 'a'.repeat(N)],
    ['http', `http://a/${' '.repeat(N)}y`],
  ])('%s', (_name, href) => {
    expect(quick(() => resolveLink(href, ctx))).toBeLessThan(2000);
    expect(quick(() => resolveImage(href, ctx))).toBeLessThan(2000);
  });
  it('뗀 결과는 같다', () => {
    expect(resolveLink('\u0001  guide.md \u0000 ', ctx)).toEqual(inside('/blob/docs/guide.md'));
    expect(resolveLink('a  b.md', ctx)).toEqual(inside('/blob/docs/a%20%20b.md'));
  });
});

describe('vercel.json', () => {
  const csp = /"value": "(default-src[^"]+)"/.exec(vercel)![1]!;
  const sources = (name: string) => csp.split('; ').find((d) => d.startsWith(`${name} `))!.split(' ').slice(1);

  it('보이는 이미지의 출처가 모두 img-src에 있다', () => {
    expect(sources('img-src')).toEqual(expect.arrayContaining(Object.values(IMAGE_ORIGINS)));
  });
  it('부르는 GitHub 두 곳만 connect-src에 있고 script-src는 그대로다', () => {
    expect(sources('connect-src').filter((x) => /github/.test(x))).toEqual(['https://api.github.com', 'https://raw.githubusercontent.com']);
    expect(sources('script-src')).toEqual(["'self'", expect.stringMatching(/^'sha256-/)]);
  });
  it('이름에 해시가 붙은 파일만 오래 둔다. 없는 파일에 index.html을 주지 않아 잘못된 내용이 저장되지 않는다', () => {
    const { headers, rewrites } = JSON.parse(vercel) as { rewrites: { source: string; destination: string }[]; headers: { source: string; headers: { key: string; value: string }[] }[] };
    expect(headers.filter((h) => h.headers.some((x) => x.key === 'Cache-Control'))).toEqual([{ source: '/assets/(.*)', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] }]);
    expect(rewrites).toHaveLength(1);
    const toApp = new RegExp(`^${rewrites[0]!.source}$`);
    expect(['/', '/teams/1', '/profile/1/repos/assets/tree/assets/a.js', '/assets'].map((p) => toApp.test(p))).toEqual([true, true, true, true]);
    expect(toApp.test('/assets/index-abc.js')).toBe(false);
  });
  it('레포 · 조직 · 프로젝트 보기 주소에만 noindex가 있다', () => {
    const rules = (JSON.parse(vercel) as { headers: { source: string; headers: { key: string; value: string }[] }[] }).headers.filter((h) => h.headers.some((x) => x.key === 'X-Robots-Tag'));
    expect(rules).toEqual(['repos', 'orgs', 'projects'].map((x) => ({ source: `/profile/:userId/${x}/:path*`, headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] })));
  });
});
