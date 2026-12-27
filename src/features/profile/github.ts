/** PR-01 GitHub 구역의 순수 규칙 (흐름문구 38절 · 41-3) */
import type { ProfileGitHubQueryQuery } from '@/gql/graphql';
import { formatMonthDay } from '@/shared/lib/format';
import { kstPartsOf } from '@/shared/lib/kst';
import { paths } from '@/shared/lib/paths';

export type GitHub = NonNullable<ProfileGitHubQueryQuery['member']>['github'];
export type GitHubRepo = GitHub['pinnedRepositories'][number];

/** 처음 보이는 레포 · 프로젝트 수. 모든 폭에서 같다 (38-6) */
export const FIRST_SHOWN = 6;
/** 서버가 주는 프로젝트의 상한. 수(projectCount)를 모를 때만 쓴다 (38-6) */
const PROJECT_LIMIT = 20;

/** 가는 곳. to = 사이트 안, href = GitHub 새 탭 */
export type Target = { to: string } | { href: string } | null;

/** 계약(B-G6)이 깨져도 사이트가 다른 곳으로 보내지 않는다. 아니면 이름을 글자로만 보인다 (38-5) */
export const githubTarget = (url: string): Target => (url.startsWith('https://github.com/') ? { href: url } : null);

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const isOwnedBy = (repo: { nameWithOwner: string }, login: string) => same(repo.nameWithOwner.split('/')[0] ?? '', login);

/** 고정한 레포의 이름 — 그 회원 레포면 'repo', 조직 · 남의 레포면 'org/repo' (38-3) */
export const pinnedName = (repo: GitHubRepo, login: string): string => (isOwnedBy(repo, login) ? repo.name : repo.nameWithOwner);

/**
 * 고정한 레포가 가는 곳 — 본인 소유이고 최근 30개 안이거나 조직 레포면 사이트 안, 아니면 GitHub (41-3 · 기능명세서 8장).
 * 본인 레포도 30개 밖은 서버가 레포 보기를 주지 않는다(S2). 서버가 조직인지 모르면(옛 캐시) ownerIsOrganization이 false라 지금처럼 GitHub로 간다
 */
export function pinnedTarget(repo: GitHubRepo, member: { id: string; githubLogin: string }, repositories: readonly { nameWithOwner: string }[]): Target {
  const inSite = isOwnedBy(repo, member.githubLogin) && repositories.some((r) => same(r.nameWithOwner, repo.nameWithOwner));
  if (inSite) return { to: paths.profileRepo(member.id, repo.name) };
  if (repo.ownerIsOrganization) return { to: paths.profileRepo({ userId: member.id, org: repo.nameWithOwner.split('/')[0]! }, repo.name) };
  return githubTarget(repo.url);
}

/** 개인 프로젝트의 주소에서 읽은 주인과 번호. 그 모양이 아니면 null */
export function userProjectOf(url: string): { login: string; no: string } | null {
  const m = /^https:\/\/github\.com\/users\/([A-Za-z0-9-]+)\/projects\/([1-9]\d{0,8})\/?$/.exec(url);
  return m ? { login: m[1]!, no: m[2]! } : null;
}

/** 프로젝트가 가는 곳 — 사이트 안. 번호를 읽을 수 없는 주소면 GitHub */
export function projectTarget(project: { url: string }, memberId: string): Target {
  const at = userProjectOf(project.url);
  return at ? { to: paths.profileProject({ userId: memberId, org: null }, at.no) } : githubTarget(project.url);
}

/** 색 점 — '#rrggbb'가 아니면 그리지 않는다 (B-G6) */
export const dotColor = (color: string | null | undefined): string | null => (color && /^#[0-9a-f]{6}$/i.test(color) ? color : null);

/** '12월 3일'(올해) · '2025년 3월 2일'(다른 해), KST (화면정의서 3-4) */
export function dateLabel(iso: string, now: string): string {
  const d = kstPartsOf(iso);
  return d.year === kstPartsOf(now).year ? formatMonthDay(d.date) : `${d.year}년 ${formatMonthDay(d.date)}`;
}

/** [GitHub에서 더 보기]의 주소. 받은 것이 전부면 null (38-6) */
export function moreRepositoriesUrl(g: GitHub, login: string): string | null {
  return (g.repositoryCount ?? 0) > g.repositories.length ? tabUrl(login, 'repositories') : null;
}
export function moreProjectsUrl(g: GitHub, login: string): string | null {
  const more = g.projectCount == null ? g.projects.length >= PROJECT_LIMIT : g.projectCount > g.projects.length;
  return more ? tabUrl(login, 'projects') : null;
}
const tabUrl = (login: string, tab: string) => `https://github.com/${encodeURIComponent(login)}?tab=${tab}`;
