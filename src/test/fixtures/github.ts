/** 프로필 GitHub 구역 픽스처 — 백엔드 profile-github.graphqls 모양 (흐름문구 38-1). 오늘은 2026-10-01이다 */
export type RepoFx = {
  nameWithOwner: string;
  name: string;
  url: string;
  description: string | null;
  primaryLanguage: string | null;
  languageColor: string | null;
  stargazerCount: number;
  forkCount: number;
  isFork: boolean;
  pushedAt: string | null;
  ownerIsOrganization: boolean;
};
export type SectionStatusFx = 'OK' | 'NO_PERMISSION' | 'ERROR' | 'NOT_LOADED';
export type GitHubFx = {
  status: 'OK' | 'NOT_LOADED' | 'IDENTITY_MISMATCH';
  fetchedAt: string | null;
  refreshing: boolean;
  repositories: RepoFx[];
  repositoryCount: number | null;
  pinnedRepositories: RepoFx[];
  organizations: { login: string; url: string; avatarUrl: string | null }[];
  organizationsStatus: SectionStatusFx;
  projects: { title: string; url: string; shortDescription: string | null; closed: boolean; updatedAt: string }[];
  projectCount: number | null;
  projectsStatus: SectionStatusFx;
};

export const repoFx = (nameWithOwner: string, o: Partial<RepoFx> = {}): RepoFx => ({
  nameWithOwner,
  name: nameWithOwner.split('/')[1]!,
  url: `https://github.com/${nameWithOwner}`,
  description: null,
  primaryLanguage: null,
  languageColor: null,
  stargazerCount: 0,
  forkCount: 0,
  isFork: false,
  pushedAt: '2026-09-30T21:00:00',
  ownerIsOrganization: false,
  ...o,
});
export const reposFx = (owner: string, n: number) => Array.from({ length: n }, (_, i) => repoFx(`${owner}/repo-${i + 1}`));
export const orgFx = (login: string, avatarUrl: string | null = null) => ({ login, url: `https://github.com/${login}`, avatarUrl });
let projectNo = 100;
/** 번호는 부를 때마다 다르다. 번호가 중요하면 url을 준다 */
export const projectFx = (title: string, o: Partial<GitHubFx['projects'][number]> = {}): GitHubFx['projects'][number] => ({
  title,
  url: `https://github.com/users/x/projects/${(projectNo += 1)}`,
  shortDescription: null,
  closed: false,
  updatedAt: '2026-09-20T10:00:00',
  ...o,
});
export const projectsFx = (n: number) => Array.from({ length: n }, (_, i) => projectFx(`project-${i + 1}`));

/** OK · 빈 목록. 수는 목록 길이에서 만든다 — 서버처럼 projectsStatus가 OK가 아니면 null */
export function githubFx(o: Partial<GitHubFx> = {}): GitHubFx {
  const projectsStatus = o.projectsStatus ?? 'OK';
  return {
    status: 'OK',
    fetchedAt: '2026-10-01T06:00:00',
    refreshing: false,
    repositories: [],
    repositoryCount: o.repositories?.length ?? 0,
    pinnedRepositories: [],
    organizations: [],
    organizationsStatus: 'OK',
    projects: [],
    projectCount: projectsStatus === 'OK' ? (o.projects?.length ?? 0) : null,
    projectsStatus,
    ...o,
  };
}
/** 캐시가 없다 — 이전 캐시 없이 아이디가 바뀐 때도 상태만 다르고 같은 모양이다 */
export const githubEmptyFx = (status: 'NOT_LOADED' | 'IDENTITY_MISMATCH'): GitHubFx =>
  githubFx({ status, fetchedAt: null, repositoryCount: null, organizationsStatus: 'NOT_LOADED', projectsStatus: 'NOT_LOADED' });
