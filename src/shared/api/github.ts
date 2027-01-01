/**
 * GitHub 공개 내용 조회 (PR-03 레포 보기, 흐름문구 41-6 ~ 41-9 · PR-04 조직 · PR-05 프로젝트, 기능명세서 8장). GitHub를 부르는 곳은 이 파일 하나다.
 * - 레포 · 프로젝트는 GitHub가 '공개'라고 분명히 말한 것만 돌려준다. 값이 없거나 모르는 값이면 비공개로 보고, 비공개는 없는 것과 똑같이 다룬다.
 * - 주소는 api.github.com · raw.githubusercontent.com 둘로 고정한다. 레포 이름 · 경로는 칸마다 확인하고 인코딩한다.
 * - 토큰 · 쿠키 · 보던 주소를 넣지 않는다: Authorization 없음, credentials 'omit', referrerPolicy 'no-referrer' (41-8).
 *   우리 서버로 가는 길(Apollo · 브리지 · rest.ts · tokenStore)을 import하지 않는다.
 * - 이름이 바뀐 레포로 넘기는 응답(리다이렉트)은 따라가지 않고 없는 레포로 본다 (41-6).
 * - 받은 폴더 · 파일은 이 탭에서 다시 받지 않는다. 열쇠에 커밋이 들어 있어 내용이 바뀌지 않는다 (41-8).
 * - 로그인 없는 API는 접속 IP마다 시간당 60번이다. 한도에 걸리면 풀리는 시각 전에는 API를 다시 부르지 않는다 (41-9).
 * 첫 화면 묶음에 들어가지 않게 index.ts(배럴)로 내보내지 않는다.
 */

const API_ORIGIN = 'https://api.github.com';
const RAW_ORIGIN = 'https://raw.githubusercontent.com';

/** 폴더 하나에서 보이는 최대 개수 — 서버의 첫 화면과 같다 (41-5) */
const ENTRY_LIMIT = 500;
/** README는 앞 100KB까지만 — 서버의 첫 화면과 같다 */
const README_MAX_BYTES = 100 * 1024;
/** 글자 파일 1MB (41-7) */
export const TEXT_MAX_BYTES = 1024 * 1024;
/** 이미지 10MB (41-7, U-RV2) */
export const IMAGE_MAX_BYTES = 10 * 1024 * 1024;
/** 앞 8,000바이트에 NUL이 있으면 이진 파일 (41-7) */
const BINARY_PROBE_BYTES = 8000;

/**
 * notFound = 없는 레포 · 경로(이름이 바뀐 레포 · 비공개 포함) · limit = 한도 · blocked = GitHub가 로그인 없이 보는 것을 막음(401, 다시 불러도 같다)
 * offline = 기기가 오프라인 · failed = 그 밖
 * resumeAt: limit에서만. 다시 볼 수 있는 시각(epoch ms), 모르면 null
 */
export class GithubError extends Error {
  readonly kind: 'notFound' | 'limit' | 'blocked' | 'offline' | 'failed';
  readonly resumeAt: number | null;
  constructor(kind: GithubError['kind'], resumeAt: number | null = null) {
    super(`github: ${kind}`);
    this.kind = kind;
    this.resumeAt = resumeAt;
  }
}

export type GithubEntry = { name: string; type: 'FILE' | 'DIRECTORY' | 'SYMLINK' | 'SUBMODULE'; size: number | null };
export type GithubFolder = { entries: GithubEntry[]; truncated: boolean; licenseFileName: string | null };
export type GithubReadme = { path: string; text: string; truncated: boolean };
export type GithubFile = { kind: 'text'; text: string; size: number } | { kind: 'binary' } | { kind: 'tooLarge' };

/** 받을 것 하나. peek은 이미 받은 값(없으면 undefined) — 뒤로 가기가 기다림 없이 바로 그려진다 */
export type GithubResource<T> = { key: string; peek: () => T | undefined; load: () => Promise<T> };

/* ---------- 주소 ---------- */

/** 서버(RepositoryViewHttpClient)와 같은 이름 규칙 */
const OWNER = /^[A-Za-z0-9-]{1,39}$/;
const REPO = /^[A-Za-z0-9._-]{1,100}$/;
const SHA = /^[0-9a-f]{40,64}$/;

export function isRepoName(name: string): boolean {
  return REPO.test(name) && name !== '.' && name !== '..';
}

function repoPart(nameWithOwner: string): string {
  const [owner = '', name = '', ...rest] = nameWithOwner.split('/');
  if (rest.length || !OWNER.test(owner) || !isRepoName(name)) throw new GithubError('notFound');
  return `${owner}/${name}`;
}

function shaPart(sha: string): string {
  if (!SHA.test(sha)) throw new GithubError('notFound');
  return sha;
}

/** 칸마다 인코딩한다. `.` · `..` · 빈 칸 · `/`가 든 칸은 다른 주소가 될 수 있어 거절한다 */
function pathPart(path: readonly string[]): string {
  return path
    .map((segment) => {
      if (segment === '' || segment === '.' || segment === '..' || segment.includes('/') || segment.includes('\0')) throw new GithubError('notFound');
      return encodeURIComponent(segment);
    })
    .join('/');
}

/** 그 커밋의 파일 원본 주소 — 이미지 `<img src>`와 파일 조회가 함께 쓴다 */
export function rawFileUrl(nameWithOwner: string, sha: string, path: readonly string[]): string {
  return `${RAW_ORIGIN}/${repoPart(nameWithOwner)}/${shaPart(sha)}/${pathPart(path)}`;
}

/* ---------- 요청 ---------- */

/** API가 풀리는 시각(epoch ms). 그 전에는 부르지 않는다 */
let apiResumeAt: number | null = null;
/** 마지막으로 들은 남은 횟수와 그 횟수가 채워지는 시각(epoch ms). 모르면 null */
let apiQuota: { remaining: number; resetAt: number } | null = null;

/** 함께 보낸 답은 차례가 바뀌어 올 수 있어, 같은 시간대 안에서는 적은 쪽을 믿는다 */
function rememberQuota(res: Response): void {
  const remaining = res.headers.get('x-ratelimit-remaining');
  const resetAt = Number(res.headers.get('x-ratelimit-reset')) * 1000;
  if (remaining === null || !/^\d+$/.test(remaining) || !(resetAt > 0)) return;
  const same = apiQuota !== null && apiQuota.resetAt === resetAt;
  apiQuota = { remaining: same ? Math.min(apiQuota!.remaining, Number(remaining)) : Number(remaining), resetAt };
}

/** 누르지 않아도 부르는 조회를 남겨 둘 횟수 — 폴더를 여는 일이 먼저다 (레포 정보) */
const SPARE_CALLS = 10;
/** 저절로 불러도 되는가. 남은 횟수를 모르면 된다. 이미 한도에 걸렸으면 부르지 않고 바로 시각을 알 수 있어 역시 된다 */
export function canCallUnasked(): boolean {
  const now = Date.now();
  if (apiResumeAt !== null && now < apiResumeAt) return true;
  return apiQuota === null || now >= apiQuota.resetAt || apiQuota.remaining > SPARE_CALLS;
}

const unreachable = () => new GithubError(navigator.onLine === false ? 'offline' : 'failed');

async function send(url: string, init: { method?: 'HEAD'; accept?: string } = {}): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init.method ?? 'GET',
      headers: init.accept ? { Accept: init.accept } : undefined,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'manual',
    });
  } catch {
    throw unreachable();
  }
  // 'manual'이면 브라우저는 상태 0인 opaqueredirect를 준다
  if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)) throw new GithubError('notFound');
  return res;
}

/** 한도 응답이면 풀리는 시각(모르면 null), 아니면 undefined. 남은 횟수 0이면 reset, 그 밖에는 Retry-After (41-9) */
function limitOf(res: Response): number | null | undefined {
  if (res.status !== 403 && res.status !== 429) return undefined;
  const reset = Number(res.headers.get('x-ratelimit-reset'));
  if (res.headers.get('x-ratelimit-remaining') === '0') return reset > 0 ? reset * 1000 : null;
  const after = res.headers.get('retry-after');
  if (after !== null) return Number(after) > 0 ? Date.now() + Number(after) * 1000 : null;
  return res.status === 429 ? null : undefined;
}

/** `path`는 부르는 쪽이 이미 확인 · 인코딩한 것이다. 409(빈 레포)는 그대로 돌려준다 */
async function api(path: string, accept = 'application/vnd.github+json'): Promise<Response> {
  if (apiResumeAt !== null && Date.now() < apiResumeAt) throw new GithubError('limit', apiResumeAt);
  const res = await send(`${API_ORIGIN}${path}`, { accept });
  rememberQuota(res);
  const limit = limitOf(res);
  if (limit !== undefined) {
    if (limit !== null) apiResumeAt = limit;
    throw new GithubError('limit', limit);
  }
  // 성공했다고 apiResumeAt을 지우지 않는다 — 함께 보낸 요청 가운데 하나만 한도에 걸리면 늦게 온 성공이 그 시각을 지운다. 지난 시각은 위에서 이미 무시한다
  if (res.status === 401) throw new GithubError('blocked');
  // 422: 그 자리가 폴더가 아니라 파일일 때 (git/trees로 실제 확인)
  if (res.status === 404 || res.status === 422 || res.status === 451) throw new GithubError('notFound');
  if (!res.ok && res.status !== 409) throw new GithubError('failed');
  return res;
}

/** raw는 API와 한도를 따로 센다. 풀리는 시각은 알려 주지 않는다 (41-1 S8 · 41-9) */
async function raw(url: string, method?: 'HEAD'): Promise<Response> {
  const res = await send(url, { method });
  if (res.status === 429) throw new GithubError('limit');
  if (res.status === 401) throw new GithubError('blocked');
  if (res.status === 404 || res.status === 451) throw new GithubError('notFound');
  if (!res.ok) throw new GithubError('failed');
  return res;
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null);
const count = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null);
const githubUrl = (v: unknown): string | null => (typeof v === 'string' && v.startsWith('https://github.com/') ? v : null);

async function json(res: Response): Promise<Json> {
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw unreachable();
  }
  if (typeof body !== 'object' || body === null) throw new GithubError('failed');
  return body as Json;
}

/** 목록 응답. 객체가 아닌 칸은 버린다 */
async function jsonList(res: Response): Promise<Json[]> {
  const body: unknown = await json(res);
  if (!Array.isArray(body)) throw new GithubError('failed');
  return body.filter(isObject);
}

/** 다음 쪽이 있는지. GitHub는 전체 수를 주지 않는다 */
const hasNextPage = (res: Response) => /;\s*rel="next"/.test(res.headers.get('link') ?? '');

/* ---------- 한 번 받은 것 ---------- */

const received = new Map<string, unknown>();
const pending = new Map<string, Promise<unknown>>();

function resource<T>(key: string, fetchIt: () => Promise<T>): GithubResource<T> {
  return {
    key,
    peek: () => received.get(key) as T | undefined,
    load: () => {
      if (received.has(key)) return Promise.resolve(received.get(key) as T);
      const running = pending.get(key) as Promise<T> | undefined;
      if (running) return running;
      const p = fetchIt()
        .then((value) => {
          received.set(key, value);
          return value;
        })
        .finally(() => pending.delete(key));
      pending.set(key, p);
      return p;
    },
  };
}

/** 볼 수 없게 된 레포에서 받은 것을 모두 버린다 (41-21 ⑤) */
export function forgetRepository(nameWithOwner: string): void {
  // 열쇠는 `종류:owner/name` 뒤에 `@커밋` · `#번호`가 붙거나 끝난다
  const mine = new RegExp(`^[a-z-]+:${nameWithOwner.replace(/[.]/g, '\\.')}(?:[@#]|$)`, 'i');
  for (const key of received.keys()) if (mine.test(key)) received.delete(key);
}

/** 테스트 전용 — 받은 것과 한도 기록을 지운다 */
export function resetGithubForTest(): void {
  received.clear();
  pending.clear();
  apiResumeAt = null;
  apiQuota = null;
}

/* ---------- 조회 ---------- */

/**
 * 기본 브랜치의 지금 커밋. 커밋이 없는 빈 레포면 null(GitHub가 409로 답한다).
 * visit: 레포에 한 번 들어올 때마다 다른 값 — 머무는 동안은 같은 커밋을 쓰고, 다시 들어오면 새로 묻는다 (41-8)
 */
export function headCommit(nameWithOwner: string, visit: string): GithubResource<string | null> {
  return resource(`head:${nameWithOwner}#${visit}`, async () => {
    // 이 형식은 커밋 해시 글자만 준다 — 기본 응답에는 바뀐 파일이 모두 들어 있어 크다
    const res = await api(`/repos/${repoPart(nameWithOwner)}/commits/HEAD`, 'application/vnd.github.sha');
    if (res.status === 409) return null;
    const sha = (await res.text().catch(() => Promise.reject(unreachable()))).trim();
    if (!SHA.test(sha)) throw new GithubError('failed');
    return sha;
  });
}

const LICENSE = /^(?:(?:UN)?LICEN[SC]E|COPYING)(?:[.-].*)?$/i;

function entryType(node: Record<string, unknown>): GithubEntry['type'] | null {
  if (node.type === 'tree') return 'DIRECTORY';
  if (node.type === 'commit') return 'SUBMODULE';
  if (node.type === 'blob') return node.mode === '120000' ? 'SYMLINK' : 'FILE';
  return null;
}

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** 폴더 먼저, 이름순(대소문자 무시) — 서버의 첫 화면과 같은 차례 (41-5, 동일성 ①) */
function compareEntries(a: GithubEntry, b: GithubEntry): number {
  return (
    Number(a.type !== 'DIRECTORY') - Number(b.type !== 'DIRECTORY') || compareText(a.name.toLowerCase(), b.name.toLowerCase()) || compareText(a.name, b.name)
  );
}

const folderKey = (nameWithOwner: string, sha: string, path: readonly string[]) => `tree:${nameWithOwner}@${sha}:${path.join('/')}`;

/** 폴더 한 단계. path가 비면 맨 위 폴더 */
export function folder(nameWithOwner: string, sha: string, path: readonly string[]): GithubResource<GithubFolder> {
  return resource(folderKey(nameWithOwner, sha, path), async () => {
    const at = path.length ? `:${pathPart(path)}` : '';
    const body = await json(await api(`/repos/${repoPart(nameWithOwner)}/git/trees/${shaPart(sha)}${at}`));
    if (!Array.isArray(body.tree)) throw new GithubError('failed');
    const entries: GithubEntry[] = [];
    for (const node of body.tree as Record<string, unknown>[]) {
      const type = entryType(node);
      if (type === null || typeof node.path !== 'string' || node.path === '') continue;
      entries.push({ name: node.path, type, size: type === 'FILE' && typeof node.size === 'number' ? node.size : null });
    }
    entries.sort(compareEntries);
    return {
      entries: entries.slice(0, ENTRY_LIMIT),
      truncated: body.truncated === true || entries.length > ENTRY_LIMIT,
      licenseFileName: entries.find((e) => e.type === 'FILE' && LICENSE.test(e.name))?.name ?? null,
    };
  });
}

/** 이미 받아 둔 폴더 목록에서 그 항목을 찾는다. 새로 받지 않는다 — 크기를 미리 알면 큰 파일을 받지 않는다 (41-7) */
export function knownEntry(nameWithOwner: string, sha: string, path: readonly string[]): GithubEntry | undefined {
  const parent = received.get(folderKey(nameWithOwner, sha, path.slice(0, -1))) as GithubFolder | undefined;
  return parent?.entries.find((e) => e.name === path.at(-1));
}

/** 서버 캐시로 받은 맨 위 목록을 이 탭의 받은 것에 넣는다 */
export function rememberRootFolder(nameWithOwner: string, sha: string, root: GithubFolder): void {
  const key = folderKey(nameWithOwner, sha, []);
  if (!received.has(key)) received.set(key, root);
}

/** README. 어느 파일인지는 GitHub가 고른다(.github · docs까지, 서버와 같은 방법). 없으면 null (41-6) */
export function readme(nameWithOwner: string, sha: string): GithubResource<GithubReadme | null> {
  return resource(`readme:${nameWithOwner}@${sha}`, async () => {
    let body: Record<string, unknown>;
    try {
      body = await json(await api(`/repos/${repoPart(nameWithOwner)}/readme?ref=${shaPart(sha)}`));
    } catch (e) {
      if (e instanceof GithubError && e.kind === 'notFound') return null;
      throw e;
    }
    if (typeof body.path !== 'string' || body.path === '' || body.type !== 'file') return null;
    // 1MB를 넘으면 GitHub가 내용을 주지 않는다(encoding 'none')
    if (body.encoding !== 'base64' || typeof body.content !== 'string') return { path: body.path, text: '', truncated: true };
    let bytes: Uint8Array;
    try {
      bytes = Uint8Array.from(atob(body.content.replace(/\s/g, '')), (c) => c.charCodeAt(0));
    } catch {
      throw new GithubError('failed');
    }
    const truncated = bytes.length > README_MAX_BYTES;
    let end = truncated ? README_MAX_BYTES : bytes.length;
    // UTF-8 글자 가운데서 자르지 않는다
    if (truncated) while (end > README_MAX_BYTES - 4 && (bytes[end]! & 0xc0) === 0x80) end -= 1;
    return { path: body.path, text: new TextDecoder().decode(bytes.subarray(0, end)), truncated };
  });
}

/** 받다가 max를 넘거나 앞부분에 NUL이 있으면 멈춘다 */
async function readText(res: Response): Promise<GithubFile> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  let probed = 0;
  /** 앞 8,000바이트만 살핀다 */
  const hasNul = (chunk: Uint8Array) => {
    const head = chunk.subarray(0, Math.max(0, BINARY_PROBE_BYTES - probed));
    probed += head.length;
    return head.includes(0);
  };
  const reader = res.body?.getReader();
  while (reader) {
    let step: ReadableStreamReadResult<Uint8Array>;
    try {
      step = await reader.read();
    } catch {
      throw unreachable();
    }
    if (step.done) break;
    size += step.value.length;
    const stop: GithubFile | null = hasNul(step.value) ? { kind: 'binary' } : size > TEXT_MAX_BYTES ? { kind: 'tooLarge' } : null;
    if (stop) {
      void reader.cancel().catch(() => undefined);
      return stop;
    }
    chunks.push(step.value);
  }
  const decoder = new TextDecoder();
  return { kind: 'text', text: chunks.map((c) => decoder.decode(c, { stream: true })).join('') + decoder.decode(), size };
}

/** 글자 파일 (raw 1번). 1MB를 넘거나 이진이면 받다가 멈춘다 (41-7) */
export function textFile(nameWithOwner: string, sha: string, path: readonly string[]): GithubResource<GithubFile> {
  return resource(`file:${nameWithOwner}@${sha}:${path.join('/')}`, async () => readText(await raw(rawFileUrl(nameWithOwner, sha, path))));
}

/** 크기를 모르고 들어온 이미지: 있는지와 바이트 수만 묻는다. 브라우저가 크기를 알려 주지 않으면 size는 null */
export function imageHead(nameWithOwner: string, sha: string, path: readonly string[]): GithubResource<{ size: number | null }> {
  return resource(`head-image:${nameWithOwner}@${sha}:${path.join('/')}`, async () => {
    const length = Number((await raw(rawFileUrl(nameWithOwner, sha, path), 'HEAD')).headers.get('content-length'));
    return { size: length > 0 ? length : null };
  });
}

/* ---------- 조직 · 프로젝트 (PR-04 · PR-05, 기능명세서 8장 '사이트 안 조직 · 프로젝트 보기') ---------- */

/** 조직 화면의 레포 — 최근 푸시순 30개 */
const ORG_REPO_LIMIT = 30;
/** 프로젝트 · 필드 · 항목은 한 번에 받을 수 있는 만큼(GitHub 상한). 화면에는 이 수를 쓰지 않는다 — 숨긴 수가 드러난다 */
const PAGE_LIMIT = 100;

/** 공개 레포인가. 내부(internal) 레포도 비공개다 */
export const isPublicRepository = (repo: unknown): boolean => isObject(repo) && repo.private === false && repo.visibility === 'public';
/** 공개 프로젝트인가 */
export const isPublicProject = (project: unknown): boolean => isObject(project) && project.public === true;

export const isOwnerName = (login: string): boolean => OWNER.test(login);
export const isProjectNumber = (no: string): boolean => /^[1-9]\d{0,8}$/.test(no);

function ownerPart(login: string): string {
  if (!isOwnerName(login)) throw new GithubError('notFound');
  return login;
}

export type GithubOrganization = { name: string | null; description: string | null; repositoryCount: number | null };
export type GithubRepository = {
  name: string;
  nameWithOwner: string;
  url: string | null;
  description: string | null;
  language: string | null;
  stars: number;
  forks: number;
  isFork: boolean;
  pushedAt: string | null;
  defaultBranch: string | null;
  /** 레포 주인이 적은 글자 그대로. 링크로 걸어도 되는지는 화면이 가린다 */
  homepageUrl: string | null;
  topics: string[];
};
export type GithubProject = { number: number; title: string; shortDescription: string | null; closed: boolean; updatedAt: string | null };
export type GithubProjectOwner = { type: 'org' | 'user'; login: string };
/** 프로젝트마다 다른 필드 번호. 그 필드가 없으면 null */
export type GithubProjectFields = { status: string | null; assignees: string | null };
export type GithubProjectItem = { key: string; kind: 'ISSUE' | 'PR' | 'DRAFT'; title: string; url: string | null; status: string | null; assignees: string[] };
export type GithubProjectItems = { items: GithubProjectItem[]; truncated: boolean };

/** 이름 · 설명 · 공개 레포 수 */
export function organization(login: string): GithubResource<GithubOrganization> {
  return resource(`org:${login.toLowerCase()}`, async () => {
    const body = await json(await api(`/orgs/${ownerPart(login)}`));
    return { name: text(body.name), description: text(body.description), repositoryCount: count(body.public_repos) };
  });
}

const repositoryKey = (nameWithOwner: string) => `repo:${nameWithOwner.toLowerCase()}`;

/** 공개 레포가 아니거나 이름을 읽을 수 없으면 null */
function repositoryOf(node: Json): GithubRepository | null {
  const { name, full_name: nameWithOwner } = node;
  if (!isPublicRepository(node) || typeof name !== 'string' || typeof nameWithOwner !== 'string' || !isRepoName(name)) return null;
  return {
    name,
    nameWithOwner,
    url: githubUrl(node.html_url),
    description: text(node.description),
    language: text(node.language),
    stars: count(node.stargazers_count) ?? 0,
    forks: count(node.forks_count) ?? 0,
    isFork: node.fork === true,
    pushedAt: text(node.pushed_at),
    defaultBranch: text(node.default_branch),
    homepageUrl: text(node.homepage),
    topics: Array.isArray(node.topics) ? node.topics.map(text).filter((t) => t !== null) : [],
  };
}

/** 조직의 공개 레포, 최근 푸시순. 여기서 공개로 확인한 레포는 열 때 다시 묻지 않는다 */
export function organizationRepositories(login: string): GithubResource<{ repositories: GithubRepository[]; hasMore: boolean }> {
  return resource(`org-repos:${login.toLowerCase()}`, async () => {
    const res = await api(`/orgs/${ownerPart(login)}/repos?type=public&sort=pushed&per_page=${ORG_REPO_LIMIT}`);
    const repositories = (await jsonList(res)).map(repositoryOf).filter((r) => r !== null);
    for (const r of repositories) if (!received.has(repositoryKey(r.nameWithOwner))) received.set(repositoryKey(r.nameWithOwner), r);
    return { repositories, hasMore: hasNextPage(res) };
  });
}

/** 레포 하나. 공개가 아니면 없는 레포와 똑같이 notFound다 */
export function repository(nameWithOwner: string): GithubResource<GithubRepository> {
  return resource(repositoryKey(nameWithOwner), async () => {
    const repo = repositoryOf(await json(await api(`/repos/${repoPart(nameWithOwner)}`)));
    if (!repo || repo.nameWithOwner.toLowerCase() !== nameWithOwner.toLowerCase()) throw new GithubError('notFound');
    return repo;
  });
}

/* ---------- 레포 정보 (PR-03). 서버가 주는 본인 레포의 모양과 같다 ---------- */

/** 많은 차례로 이만큼 — 서버와 같다 */
const LANGUAGE_LIMIT = 5;

export type GithubLanguages = { totalBytes: number; items: { name: string; color: string | null; bytes: number }[] };
export type GithubReleases = { totalCount: number; latest: { tagName: string; url: string; publishedAt: string | null } | null };
export type GithubDeploymentState = 'SUCCESS' | 'FAILURE' | 'IN_PROGRESS' | 'INACTIVE' | 'UNKNOWN';
export type GithubDeployments = { latest: { environment: string; state: GithubDeploymentState; updatedAt: string } | null };
/** id는 바뀌지 않는 GitHub 숫자 id. 봇이면 회원을 찾지 않는다 */
export type GithubContributor = { id: string; login: string; avatarUrl: string | null; isBot: boolean };
export type GithubContributors = { people: GithubContributor[]; hasMore: boolean };

const infoKey = (what: string, nameWithOwner: string) => `${what}:${nameWithOwner.toLowerCase()}`;

/** 언어마다 바이트 수. 공개 API는 색을 주지 않는다 */
export function languages(nameWithOwner: string): GithubResource<GithubLanguages> {
  return resource(infoKey('languages', nameWithOwner), async () => {
    const body = await json(await api(`/repos/${repoPart(nameWithOwner)}/languages`));
    const all = Object.entries(body).flatMap(([name, bytes]) => (count(bytes) ? [{ name, color: null, bytes: bytes as number }] : []));
    all.sort((a, b) => b.bytes - a.bytes || compareText(a.name, b.name));
    return { totalBytes: all.reduce((sum, l) => sum + l.bytes, 0), items: all.slice(0, LANGUAGE_LIMIT) };
  });
}

const avatarUrl = (v: unknown): string | null => (typeof v === 'string' && v.startsWith('https://avatars.githubusercontent.com/') ? v : null);

/** 많이 기여한 차례로 100명까지. GitHub 계정이 없는 기여자(익명)는 묻지 않는다. 기여가 없으면 204로 본문 없이 온다 */
export function contributors(nameWithOwner: string): GithubResource<GithubContributors> {
  return resource(infoKey('contributors', nameWithOwner), async () => {
    const res = await api(`/repos/${repoPart(nameWithOwner)}/contributors?per_page=${PAGE_LIMIT}`);
    if (res.status === 204) return { people: [], hasMore: false };
    const people = (await jsonList(res)).flatMap((p): GithubContributor[] => {
      const login = text(p.login);
      const id = count(p.id);
      return login === null || id === null ? [] : [{ id: String(id), login, avatarUrl: avatarUrl(p.avatar_url), isBot: p.type !== 'User' }];
    });
    return { people, hasMore: hasNextPage(res) };
  });
}

/** 공개한 릴리스의 수와 최신 하나. 하나씩 나누면 마지막 쪽 번호가 곧 개수다. 쓰는 중인 것은 로그인 없이 오지 않는다 */
export function releases(nameWithOwner: string): GithubResource<GithubReleases> {
  return resource(infoKey('releases', nameWithOwner), async () => {
    const res = await api(`/repos/${repoPart(nameWithOwner)}/releases?per_page=1`);
    const [first] = await jsonList(res);
    const last = /[?&]page=(\d+)[^>]*>;\s*rel="last"/.exec(res.headers.get('link') ?? '');
    const tagName = text(first?.tag_name);
    return {
      totalCount: last ? Number(last[1]) : first ? 1 : 0,
      latest: first && tagName !== null ? { tagName, url: text(first.html_url) ?? '', publishedAt: text(first.published_at) } : null,
    };
  });
}

/** 서버와 같은 묶음. 여기 없는 값 · 기록 없음은 UNKNOWN */
const DEPLOYMENT_STATE: Record<string, GithubDeploymentState> = {
  success: 'SUCCESS',
  failure: 'FAILURE',
  error: 'FAILURE',
  queued: 'IN_PROGRESS',
  pending: 'IN_PROGRESS',
  in_progress: 'IN_PROGRESS',
  waiting: 'IN_PROGRESS',
  inactive: 'INACTIVE',
};

/** 환경 하나의 마지막 배포. 고르는 차례는 서버와 같다: production → github-pages → 가장 최근. 배포가 있으면 상태를 한 번 더 묻는다 */
export function deployments(nameWithOwner: string): GithubResource<GithubDeployments> {
  return resource(infoKey('deployments', nameWithOwner), async () => {
    const base = `/repos/${repoPart(nameWithOwner)}/deployments`;
    const all = (await jsonList(await api(`${base}?per_page=${PAGE_LIMIT}`))).flatMap((d) => {
      const environment = text(d.environment);
      const id = count(d.id);
      const createdAt = text(d.created_at);
      return environment === null || id === null || createdAt === null ? [] : [{ environment, id, createdAt }];
    });
    const inEnvironment = (name: string) => all.find((d) => d.environment.toLowerCase() === name);
    const picked = inEnvironment('production') ?? inEnvironment('github-pages') ?? all[0];
    if (!picked) return { latest: null };
    const [status] = await jsonList(await api(`${base}/${picked.id}/statuses?per_page=1`));
    const state = text(status?.state);
    const known = state !== null && Object.hasOwn(DEPLOYMENT_STATE, state) ? DEPLOYMENT_STATE[state]! : 'UNKNOWN';
    return { latest: { environment: picked.environment, state: known, updatedAt: (status && text(status.created_at)) ?? picked.createdAt } };
  });
}

function projectOf(node: Json): GithubProject | null {
  if (!isPublicProject(node) || typeof node.number !== 'number' || typeof node.title !== 'string') return null;
  return {
    number: node.number,
    title: node.title,
    shortDescription: text(node.short_description),
    closed: node.state === 'closed' || text(node.closed_at) !== null,
    updatedAt: text(node.updated_at),
  };
}

/** 조직의 열린 공개 프로젝트, 최근 갱신순. GitHub는 번호순으로 주고 기본으로 열린 것만 준다 */
export function organizationProjects(login: string): GithubResource<{ projects: GithubProject[]; hasMore: boolean }> {
  return resource(`org-projects:${login.toLowerCase()}`, async () => {
    const res = await api(`/orgs/${ownerPart(login)}/projectsV2?per_page=${PAGE_LIMIT}`);
    const projects = (await jsonList(res)).map(projectOf).filter((p) => p !== null && !p.closed) as GithubProject[];
    projects.sort((a, b) => compareText(b.updatedAt ?? '', a.updatedAt ?? ''));
    return { projects, hasMore: hasNextPage(res) };
  });
}

function projectPart({ type, login }: GithubProjectOwner, no: string): string {
  if (!isProjectNumber(no)) throw new GithubError('notFound');
  return `/${type === 'org' ? 'orgs' : 'users'}/${ownerPart(login)}/projectsV2/${no}`;
}
const projectKey = ({ type, login }: GithubProjectOwner, no: string) => `${type}/${login.toLowerCase()}/${no}`;

/** 프로젝트 하나. 공개가 아니면 없는 프로젝트와 똑같이 notFound다 — 제목도 밖으로 내보내지 않는다 */
export function project(owner: GithubProjectOwner, no: string): GithubResource<GithubProject> {
  return resource(`project:${projectKey(owner, no)}`, async () => {
    const found = projectOf(await json(await api(projectPart(owner, no))));
    if (!found) throw new GithubError('notFound');
    return found;
  });
}

const fieldId = (field: Json | undefined): string | null => (field && /^\d+$/.test(String(field.id)) ? String(field.id) : null);

/** 상태 · 담당자 필드의 번호. 상태는 이름이 'Status'인 것만 — 비슷한 이름을 짐작하지 않는다 */
export function projectFields(owner: GithubProjectOwner, no: string): GithubResource<GithubProjectFields> {
  return resource(`project-fields:${projectKey(owner, no)}`, async () => {
    const fields = await jsonList(await api(`${projectPart(owner, no)}/fields?per_page=${PAGE_LIMIT}`));
    return {
      status: fieldId(fields.find((f) => f.data_type === 'single_select' && f.name === 'Status')),
      assignees: fieldId(fields.find((f) => f.data_type === 'assignees')),
    };
  });
}

const ITEM_KIND: Record<string, GithubProjectItem['kind']> = { Issue: 'ISSUE', PullRequest: 'PR', DraftIssue: 'DRAFT' };

/**
 * 이슈 · PR이 있는 레포가 공개인가. 이슈는 content.repository, PR은 content.base.repo에 온다(실제 응답으로 확인 — PR에는 repository가 없다).
 * 둘 다 오면 둘 다 공개여야 한다
 */
function isInPublicRepository(kind: 'ISSUE' | 'PR', content: Json): boolean {
  if (kind === 'ISSUE') return isPublicRepository(content.repository);
  return isObject(content.base) && isPublicRepository(content.base.repo) && (content.repository === undefined || isPublicRepository(content.repository));
}

/**
 * 항목 한 줄. 보일 수 없는 것이면 null이고, 부르는 쪽은 몇 개를 뺐는지 알 수 없다.
 * 내용(content)을 먼저 본다: 내용이 없거나 레포가 공개가 아니면 필드에 따로 든 상태 · 담당자를 읽지 않는다. 제목은 내용에서만 읽는다
 */
function itemOf(node: Json, fields: GithubProjectFields): GithubProjectItem | null {
  const kind = Object.hasOwn(ITEM_KIND, String(node.content_type)) ? ITEM_KIND[String(node.content_type)]! : null;
  const { content } = node;
  if (kind === null || !isObject(content) || node.archived_at) return null;
  if (kind !== 'DRAFT' && !isInPublicRepository(kind, content)) return null;
  const title = text(content.title);
  if (title === null) return null;
  const values = Array.isArray(node.fields) ? node.fields.filter(isObject) : [];
  const valueOf = (id: string | null) => (id === null ? undefined : values.find((f) => String(f.id) === id)?.value);
  const status = valueOf(fields.status);
  const people = valueOf(fields.assignees);
  return {
    key: String(node.id),
    kind,
    title,
    url: kind === 'DRAFT' ? null : githubUrl(content.html_url),
    status: isObject(status) && isObject(status.name) ? text(status.name.raw) : null,
    assignees: Array.isArray(people) ? people.filter(isObject).map((p) => text(p.login)).filter((login) => login !== null) : [],
  };
}

/** 항목의 앞부분. 상태 · 담당자는 번호를 적어 물어야 온다 */
export function projectItems(owner: GithubProjectOwner, no: string, fields: GithubProjectFields): GithubResource<GithubProjectItems> {
  return resource(`project-items:${projectKey(owner, no)}`, async () => {
    const ids = [fields.status, fields.assignees].filter((id) => id !== null).join(',');
    const res = await api(`${projectPart(owner, no)}/items?per_page=${PAGE_LIMIT}${ids ? `&fields=${ids}` : ''}`);
    const items = (await jsonList(res)).map((node) => itemOf(node, fields)).filter((item) => item !== null);
    return { items, truncated: hasNextPage(res) };
  });
}
