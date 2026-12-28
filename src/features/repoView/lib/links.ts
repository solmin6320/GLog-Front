/**
 * README · 마크다운 안의 링크 · 이미지 주소 규칙 (흐름문구 41-10의 두 표). 화면 없이 테스트한다.
 * 남이 쓴 글자라 '되는 것'만 고르고 나머지는 모두 null(링크를 떼고 글자만)이다.
 */
import { rawFileUrl } from '@/shared/api/github';
import { paths, type ProfilePlace } from '@/shared/lib/paths';

export type LinkContext = {
  place: ProfilePlace;
  /** 사이트 주소에 쓰는 레포 이름 */
  repo: string;
  nameWithOwner: string;
  sha: string;
  /** 모르면 null — HEAD만 이 레포의 기본 브랜치로 본다 */
  defaultBranch: string | null;
  /** 그 글이 있는 폴더 */
  dir: readonly string[];
};

export type LinkTarget = { kind: 'anchor'; hash: string } | { kind: 'inside'; to: string } | { kind: 'outside'; url: string } | { kind: 'mail'; url: string };
export type ImageTarget = { kind: 'show'; src: string } | { kind: 'blocked'; url: string | null } | { kind: 'dark' };

/**
 * 브라우저가 주소를 읽을 때처럼 탭 · 줄바꿈과 앞뒤 제어 글자 · 빈 칸을 뗀다 — `java\nscript:` 같은 주소를 놓치지 않게.
 * 뒤쪽은 정규식(`[…]+$`)으로 떼지 않는다: 가운데에 긴 빈 칸이 있으면 길이의 제곱으로 느려져 주소 하나로 화면이 멈춘다
 */
function clean(raw: string): string {
  const s = raw.replace(/[\t\n\r]/g, '');
  let from = 0;
  let to = s.length;
  while (from < to && s.charCodeAt(from) <= 0x20) from += 1;
  while (to > from && s.charCodeAt(to - 1) <= 0x20) to -= 1;
  return s.slice(from, to);
}

function decode(s: string): string | null {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
}

const hasScheme = (s: string) => /^[a-z][a-z0-9+.-]*:/i.test(s);

function httpUrl(s: string): URL | null {
  try {
    const url = new URL(s, 'https://github.com');
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
}

type RepoPath = { path: string[]; folder: boolean };

/** 레포 안 경로 풀기. `/`로 시작하면 맨 위에서. 레포 밖으로 나가거나 칸이 이상하면 null */
function resolvePath(raw: string, dir: readonly string[]): RepoPath | null {
  const path = raw.startsWith('/') ? [] : [...dir];
  const segments = raw.split('/');
  for (const segment of segments) {
    const s = decode(segment);
    if (s === null || s.includes('/') || s.includes('\0')) return null;
    if (s === '' || s === '.') continue;
    if (s === '..') {
      if (path.pop() === undefined) return null;
    } else path.push(s);
  }
  const last = decode(segments.at(-1)!);
  return { path, folder: path.length === 0 || last === '' || last === '.' || last === '..' };
}

function splitHash(s: string): [string, string] {
  const at = s.indexOf('#');
  return at < 0 ? [s, ''] : [s.slice(0, at), s.slice(at + 1)];
}

const withoutQuery = (s: string) => s.split('?', 1)[0]!;

function insideUrl(ctx: LinkContext, { path, folder }: RepoPath, hash: string): string {
  const to = path.length === 0 ? paths.profileRepo(ctx.place, ctx.repo) : folder ? paths.profileRepoFolder(ctx.place, ctx.repo, path) : paths.profileRepoFile(ctx.place, ctx.repo, path);
  return hash ? `${to}#${encodeURIComponent(decode(hash) ?? hash)}` : to;
}

/** `https://github.com/{이 레포}/{blob|tree|raw}/…`의 뒤쪽. 아니면 null */
function ownRepoRest(url: URL, ctx: LinkContext): { kind: string; rest: string } | null {
  if (url.hostname !== 'github.com' && url.hostname !== 'www.github.com') return null;
  const [, owner = '', name = '', kind = '', ...rest] = url.pathname.split('/');
  if (`${owner}/${name}`.toLowerCase() !== ctx.nameWithOwner.toLowerCase()) return null;
  return { kind, rest: rest.join('/') };
}

/** 앞의 기본 브랜치(또는 HEAD)를 뗀 나머지. 다른 브랜치면 null. 브랜치 이름에는 `/`가 들 수 있다 */
function afterBranch(rest: string, ctx: LinkContext): string | null {
  for (const branch of ['HEAD', ctx.defaultBranch]) {
    if (!branch) continue;
    const encoded = branch.split('/').map(encodeURIComponent).join('/');
    for (const b of [branch, encoded]) {
      if (rest === b) return '';
      if (rest.startsWith(`${b}/`)) return rest.slice(b.length + 1);
    }
  }
  return null;
}

export function resolveLink(raw: string, ctx: LinkContext): LinkTarget | null {
  const href = clean(raw);
  if (href === '') return null;
  if (href.startsWith('#')) return href === '#' ? null : { kind: 'anchor', hash: decode(href.slice(1)) ?? href.slice(1) };
  if (/^mailto:/i.test(href)) return { kind: 'mail', url: href };
  if (hasScheme(href) || /^[\\/]{2}/.test(href)) {
    if (hasScheme(href) && !/^https?:/i.test(href)) return null;
    const url = httpUrl(href);
    if (!url) return null;
    const own = ownRepoRest(url, ctx);
    const rest = own && (own.kind === 'blob' || own.kind === 'tree') ? afterBranch(own.rest, ctx) : null;
    if (own && rest !== null) {
      const at = resolvePath(rest, []);
      if (at) return { kind: 'inside', to: insideUrl(ctx, { path: at.path, folder: own.kind === 'tree' || at.folder }, url.hash.slice(1)) };
    }
    return { kind: 'outside', url: url.href };
  }
  const [target, hash] = splitHash(href);
  const at = resolvePath(withoutQuery(target), ctx.dir);
  return at ? { kind: 'inside', to: insideUrl(ctx, at, hash) } : null;
}

/** 바로 보이는 이미지의 출처. vercel.json CSP `img-src`와 같은 목록이다 — 한쪽만 고치지 않는다 */
export const IMAGE_ORIGINS = {
  raw: 'https://raw.githubusercontent.com',
  uploads: 'https://user-images.githubusercontent.com',
  github: 'https://github.com',
  badge: 'https://img.shields.io',
} as const;

/** 우리가 만든 이미지 주소인가 — 정리(safeHtml.ts)와 크기 읽기(imageSizes.ts)가 같은 규칙을 쓴다 */
export const isShownImage = (src: string): boolean => Object.values(IMAGE_ORIGINS).some((origin) => src.startsWith(`${origin}/`));

export function resolveImage(raw: string, ctx: LinkContext): ImageTarget {
  const [src, hash] = splitHash(clean(raw));
  if (/^gh-dark-mode-only$/i.test(hash)) return { kind: 'dark' };
  const own = (path: RepoPath | null): ImageTarget =>
    path && path.path.length ? { kind: 'show', src: rawFileUrl(ctx.nameWithOwner, ctx.sha, path.path) } : { kind: 'blocked', url: null };
  if (src === '') return { kind: 'blocked', url: null };
  if (!hasScheme(src) && !/^[\\/]{2}/.test(src)) return own(resolvePath(withoutQuery(src), ctx.dir));
  if (hasScheme(src) && !/^https?:/i.test(src)) return { kind: 'blocked', url: null };
  const url = httpUrl(src);
  if (!url) return { kind: 'blocked', url: null };
  const mine = ownRepoRest(url, ctx);
  if (mine && (mine.kind === 'raw' || mine.kind === 'blob')) {
    const rest = afterBranch(mine.rest, ctx);
    if (rest !== null) return own(resolvePath(rest, []));
  }
  // 허용한 곳도 https로만 부른다(CSP upgrade-insecure-requests와 같은 결과). 포트 · 계정이 붙은 주소는 막는다
  const plain = url.port === '' && url.username === '' && url.password === '';
  const href = `https://${url.host}${url.pathname}${url.search}`;
  const shown =
    plain &&
    (url.host === 'raw.githubusercontent.com' ||
      url.host === 'user-images.githubusercontent.com' ||
      url.host === 'img.shields.io' ||
      // 올린 이미지의 주소는 두 꼴이다: /user-attachments/assets/… 와 예전의 /{owner}/{repo}/assets/…
      (url.host === 'github.com' && (/^\/user-attachments\/assets\//.test(url.pathname) || /^\/[^/]+\/[^/]+\/assets\//.test(url.pathname))));
  return shown ? { kind: 'show', src: href } : { kind: 'blocked', url: url.href };
}
