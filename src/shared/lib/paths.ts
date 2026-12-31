/**
 * 경로 · 쿼리 계약 (요구사항 3-2, A1 5-4). URL은 이 모듈로만 만들고 읽는다.
 * URL 값은 소문자(`troubleshooting`), API enum은 대문자(`TROUBLESHOOTING`)다. 변환은 여기서만 한다.
 */
import { isBigintId } from './ids';
import { codePointLength, normalizeTag, takeCodePoints, trimBlank } from './inputText';
import { isInputDateInRange, isMonday } from './kst';

export type PostTypeParam = 'troubleshooting' | 'devlog';
export type PostTypeEnum = 'TROUBLESHOOTING' | 'DEVLOG';
export type AdminResultParam = 'all' | 'fail' | 'hold';
export type AdminPostKindParam = 'all' | 'post' | 'comment';
export type AdminMemberStatusParam = 'all' | 'active' | 'suspended';

export const SEARCH_MIN = 2;
export const SEARCH_MAX = 50;

type Query = Record<string, string | number | null | undefined>;

function withQuery(path: string, query: Query): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === '') continue;
    sp.set(k, String(v));
  }
  const qs = sp.toString();
  return qs ? `${path}?${qs}` : path;
}

export function postTypeToEnum(t: PostTypeParam): PostTypeEnum {
  return t === 'devlog' ? 'DEVLOG' : 'TROUBLESHOOTING';
}

export function postTypeFromEnum(t: PostTypeEnum | string | null | undefined): PostTypeParam {
  return t === 'DEVLOG' ? 'devlog' : 'troubleshooting';
}

function oneOf<T extends string>(v: string | null, allowed: readonly T[], fallback: T): T {
  return v && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
}

/** `?tag=` 상한 — 서버 태그 필터가 정리한 값을 코드포인트로 세어 이보다 길면 INVALID_INPUT (5-2-8 태그 필터) */
const TAG_FILTER_MAX = 20;

/** 검색어 정규화: 앞뒤 빈 칸 글자 지우기(5-2-8) + 50자. 2자 미만이면 undefined. 글자 수는 서버처럼 코드포인트로 센다 */
export function normalizeSearch(raw: string | null | undefined): string | undefined {
  const q = takeCodePoints(trimBlank(raw), SEARCH_MAX);
  return codePointLength(q) >= SEARCH_MIN ? q : undefined;
}

/**
 * 회원 검색어 — 앞뒤 빈 칸과 맨 앞 '@' 하나를 뗀 값. 2자가 안 되면 빈 문자열(묻지 않는다).
 * 글자 수는 서버(MemberSearchService · MemberAdminService)처럼 코드포인트로 센다. 이모지 하나를 2자로 보내면 INVALID_INPUT이 된다
 */
export function memberTermOf(value: string | null | undefined): string {
  const trimmed = trimBlank(value);
  const term = trimmed.startsWith('@') ? trimBlank(trimmed.slice(1)) : trimmed;
  return codePointLength(term) >= SEARCH_MIN ? term : '';
}

/**
 * 레포 · 프로젝트가 놓인 자리. org가 있으면 그 회원 프로필에 나온 조직 아래다 (PR-04 · PR-05).
 * 회원 id 아래에 두는 까닭: 프로필에 나온 조직만 연다 — 아무 조직이나 여는 주소를 만들지 않는다
 */
export type ProfilePlace = { userId: string; org: string | null };

function placeBase(place: string | number | ProfilePlace): string {
  if (typeof place !== 'object') return `/profile/${place}`;
  return place.org === null ? `/profile/${place.userId}` : `/profile/${place.userId}/orgs/${encodeURIComponent(place.org)}`;
}

function repoInner(place: string | number | ProfilePlace, repoName: string, kind: 'tree' | 'blob', path: readonly string[]): string {
  return `${placeBase(place)}/repos/${encodeURIComponent(repoName)}/${kind}/${path.map(encodeURIComponent).join('/')}`;
}

export const paths = {
  login: () => '/login',
  authCallback: () => '/auth/callback',
  pending: () => '/pending',
  home: () => '/',

  weekly: (week?: string) => withQuery('/weekly', { week }),
  warnings: () => '/warnings',

  teams: () => '/teams',
  teamNew: () => '/teams/new',
  teamJoin: () => '/teams/join',
  invitations: () => '/teams/invitations',
  team: (teamId: string | number) => `/teams/${teamId}`,
  teamManage: (teamId: string | number) => `/teams/${teamId}/manage`,
  teamExemption: (teamId: string | number) => `/teams/${teamId}/exemption`,
  /** CT-01 팀 채팅. 휴대폰은 채널 목록, 768 이상은 마지막에 본 채널로 바꾼다 (흐름문구 49-3) */
  teamChat: (teamId: string | number) => `/teams/${teamId}/chat`,
  /** message = 그 메시지로 가서 강조한다, thread = 그 메시지의 답글을 연다 (흐름문구 49-19) */
  teamChatChannel: (teamId: string | number, channelId: string | number, q: { thread?: string | null; message?: string | null } = {}) =>
    withQuery(`/teams/${teamId}/chat/${channelId}`, { thread: q.thread, message: q.message }),

  posts: (q: { type?: PostTypeParam; q?: string; tag?: string } = {}) =>
    withQuery('/posts', { type: q.type, q: q.q, tag: q.tag }),
  postNew: (q: { type?: PostTypeParam; team?: string | number } = {}) =>
    withQuery('/posts/new', { type: q.type, team: q.team }),
  post: (postId: string) => `/posts/${postId}`,
  postEdit: (postId: string) => `/posts/${postId}/edit`,

  /** NF-01 알림. 공지(notices)와 다르다 */
  notifications: () => '/notifications',

  notices: () => '/notices',
  notice: (noticeId: string | number) => `/notices/${noticeId}`,

  profileMe: () => '/profile/me',
  profileEdit: () => '/profile/edit',
  profile: (userId: string | number) => `/profile/${userId}`,
  /** PR-03 레포 보기 첫 화면. 회원 id를 쓴다 — 본인 레포도 /profile/me가 아니다 (흐름문구 41-2) */
  profileRepo: (place: string | number | ProfilePlace, repoName: string) => `${placeBase(place)}/repos/${encodeURIComponent(repoName)}`,
  /** 레포 안 폴더 · 파일. 경로는 칸마다 인코딩한다 — `#` · `?` · `%` · 빈 칸이 든 이름도 열린다 (흐름문구 41-2) */
  profileRepoFolder: (place: string | number | ProfilePlace, repoName: string, path: readonly string[]) => repoInner(place, repoName, 'tree', path),
  profileRepoFile: (place: string | number | ProfilePlace, repoName: string, path: readonly string[]) => repoInner(place, repoName, 'blob', path),
  /** PR-04 조직 보기 */
  profileOrg: (userId: string, org: string) => placeBase({ userId, org }),
  /** PR-05 프로젝트 보기 — 조직 프로젝트와 개인 프로젝트가 같은 화면이다 */
  profileProject: (place: ProfilePlace, no: string | number) => `${placeBase(place)}/projects/${no}`,

  admin: (q: { week?: string; q?: string; result?: AdminResultParam; fix?: string } = {}) =>
    withQuery('/admin', { week: q.week, q: q.q, result: q.result === 'all' ? undefined : q.result, fix: q.fix }),
  adminWarnings: () => '/admin/warnings',
  adminExemptions: () => '/admin/exemptions',
  adminNotices: (q: { editor?: 'new' | string } = {}) => withQuery('/admin/notices', { editor: q.editor }),
  adminPosts: (q: { kind?: AdminPostKindParam; q?: string } = {}) =>
    withQuery('/admin/posts', { kind: q.kind === 'all' ? undefined : q.kind, q: q.q }),
  adminMembers: (q: { status?: AdminMemberStatusParam; q?: string } = {}) =>
    withQuery('/admin/members', { status: q.status === 'all' ? undefined : q.status, q: q.q }),
} as const;

/* ---------- 레포 보기 주소 (PR-03, 흐름문구 41-2) ---------- */

/** view: root 첫 화면 · folder(tree) · file(blob) · unknown(그 밖의 주소). path는 풀어 놓은 칸들 */
export type RepoLocation = ProfilePlace & { repo: string; view: 'root' | 'folder' | 'file' | 'unknown'; path: string[] };

/** 주소 한 칸 풀기. 잘못된 % 글자이거나 칸 안에 `/` · NUL이 숨어 있거나 `.` · `..`면 null */
function decodeSegment(raw: string): string | null {
  try {
    const s = decodeURIComponent(raw);
    return s === '' || s === '.' || s === '..' || s.includes('/') || s.includes('\0') ? null : s;
  } catch {
    return null;
  }
}

/**
 * /profile/:userId/repos/:name/** 과 /profile/:userId/orgs/:org/repos/:name/** 을 읽는다. 아니면 null.
 * 라우터의 params를 쓰지 않는다 — 라우터는 `%2F` 글자가 든 이름을 `/`로 바꿔 다른 경로가 된다.
 */
export function parseRepoLocation(pathname: string): RepoLocation | null {
  const m = /^\/profile\/([^/]+)(?:\/orgs\/([^/]+))?\/repos\/([^/]+)(?:\/(.*))?$/.exec(pathname);
  if (!m) return null;
  const org = m[2] === undefined ? null : decodeSegment(m[2]);
  const repo = decodeSegment(m[3]!);
  const base = { userId: m[1]!, org, repo: repo ?? '', path: [] };
  if (repo === null || (org === null && m[2] !== undefined)) return { ...base, view: 'unknown' };
  const [kind = '', ...rest] = (m[4] ?? '').split('/');
  // 끝의 `/`는 뗀다
  while (rest.at(-1) === '') rest.pop();
  if (kind === '') return { ...base, view: 'root' };
  if (kind !== 'tree' && kind !== 'blob') return { ...base, view: 'unknown' };
  const path = rest.map(decodeSegment);
  if (path.some((s) => s === null)) return { ...base, view: 'unknown' };
  // /tree · /blob만 있으면 맨 위 폴더 = 첫 화면
  return path.length ? { ...base, view: kind === 'tree' ? 'folder' : 'file', path: path as string[] } : { ...base, view: 'root' };
}

/** `/tree` · `/blob`만 있는 주소 — 맨 위 폴더라 첫 화면 주소로 바꾼다 */
export const isBareInside = (at: RepoLocation, pathname: string): boolean => at.view === 'root' && !/^\/profile\/[^/]+(?:\/orgs\/[^/]+)?\/repos\/[^/]+\/?$/.test(pathname);

/* ---------- 프로필 아래 화면 (PR-03 레포 · PR-04 조직 · PR-05 프로젝트) ---------- */

/** name: 조직 아이디 · 프로젝트 번호 · 레포 이름. 읽을 수 없는 칸이면 '' (없는 것으로 보인다) */
export type InsideProfile = ProfilePlace & { view: 'repo' | 'org' | 'project'; name: string };

/** 프로필 자체이거나 다른 화면이면 null */
export function parseInsideProfile(pathname: string): InsideProfile | null {
  const repo = parseRepoLocation(pathname);
  if (repo) return { userId: repo.userId, org: repo.org, view: 'repo', name: repo.repo };
  const m = /^\/profile\/([^/]+)(?:\/orgs\/([^/]+))?(?:\/projects\/([^/]+))?\/?$/.exec(pathname);
  if (!m || (m[2] === undefined && m[3] === undefined)) return null;
  const org = m[2] === undefined ? null : (decodeSegment(m[2]) ?? '');
  return m[3] === undefined ? { userId: m[1]!, org, view: 'org', name: org ?? '' } : { userId: m[1]!, org, view: 'project', name: decodeSegment(m[3]) ?? '' };
}

/* ---------- 쿼리 파서 — 잘못된 값은 기본값으로 ---------- */

export function parsePostsSearch(sp: URLSearchParams) {
  return {
    type: oneOf<PostTypeParam>(sp.get('type'), ['troubleshooting', 'devlog'], 'troubleshooting'),
    q: normalizeSearch(sp.get('q')),
    tag: parseTagFilter(sp.get('tag')),
  };
}

/**
 * BD-01 `?tag=` — 글쓰기 태그와 같이 정리한다(전각 → 반각, 보이지 않는 글자 지움, 소문자).
 * 정리 뒤 비었거나 20자(코드포인트)를 넘으면 태그 필터 없음. 자르지 않는다 — 잘라 거르면 다른 태그가 걸린다 (흐름문구 21-3 ③).
 */
function parseTagFilter(raw: string | null): string | undefined {
  const tag = normalizeTag(raw);
  return tag && codePointLength(tag) <= TAG_FILTER_MAX ? tag : undefined;
}

export function parsePostNewSearch(sp: URLSearchParams) {
  const team = sp.get('team');
  return {
    type: oneOf<PostTypeParam>(sp.get('type'), ['troubleshooting', 'devlog'], 'troubleshooting'),
    team: team && isBigintId(team) ? team : undefined,
  };
}

/** AC-01 · AD-01 ?week= — 서버 날짜 입력 범위(2000-01-01~2100-12-31) 안의 월요일만 인정. 아니면 undefined(이번 주 · 최근 판정 주). */
export function parseWeekParam(sp: URLSearchParams): string | undefined {
  const w = sp.get('week');
  return w && isInputDateInRange(w) && isMonday(w) ? w : undefined;
}

export function parseAdminDashboardSearch(sp: URLSearchParams) {
  const fix = sp.get('fix');
  return {
    week: parseWeekParam(sp),
    q: (sp.get('q') ?? '').trim() || undefined,
    result: oneOf<AdminResultParam>(sp.get('result'), ['all', 'fail', 'hold'], 'all'),
    fix: fix && isBigintId(fix) ? fix : undefined,
  };
}

export function parseAdminPostsSearch(sp: URLSearchParams) {
  return {
    kind: oneOf<AdminPostKindParam>(sp.get('kind'), ['all', 'post', 'comment'], 'all'),
    q: (sp.get('q') ?? '').trim() || undefined,
  };
}

/** AD-01 회원 관리 (흐름문구 40-3). 모르는 status는 전체. q는 친 그대로('@' 포함) 두고, 서버가 거절할 짧은 검색어는 없는 것으로 본다 */
export function parseAdminMembersSearch(sp: URLSearchParams) {
  const q = takeCodePoints(trimBlank(sp.get('q')), SEARCH_MAX);
  return {
    status: oneOf<AdminMemberStatusParam>(sp.get('status'), ['all', 'active', 'suspended'], 'all'),
    q: memberTermOf(q) ? q : undefined,
  };
}

export function parseAdminNoticesSearch(sp: URLSearchParams) {
  const editor = sp.get('editor');
  return { editor: editor === 'new' || (editor && isBigintId(editor)) ? editor : undefined };
}
