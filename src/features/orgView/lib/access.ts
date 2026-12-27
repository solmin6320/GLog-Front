/**
 * 프로필에 나온 것인가 — GitHub를 부르기 전에 우리 서버의 프로필 GitHub 정보로 가른다 (기능명세서 8장).
 * 'notFound'면 GitHub를 한 번도 부르지 않는다. 화면 없이 테스트한다.
 */
import type { GitHub } from '@/features/profile/github';
import { userProjectOf } from '@/features/profile/github';

export type Access<T> = { state: 'open'; value: T } | { state: 'notFound' | 'notLoaded' | 'mismatch' };
export type Organization = GitHub['organizations'][number];

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** 목록 전체를 아직 모르는 상태. 아이디가 바뀌었으면 이전 목록이 있어도 열지 않는다 — 그 주소가 지금은 남의 것일 수 있다 */
function unknown(github: GitHub): { state: 'notLoaded' | 'mismatch' } | null {
  if (github.status === 'IDENTITY_MISMATCH') return { state: 'mismatch' };
  return github.status === 'OK' ? null : { state: 'notLoaded' };
}

const listed = (github: GitHub, org: string) => (github.organizationsStatus === 'OK' ? github.organizations.find((o) => same(o.login, org)) : undefined);

/** 조직 화면 · 조직 프로젝트: 조직 목록(공개 멤버십)에 있는 조직만 */
export function organizationAccess(github: GitHub, org: string): Access<Organization> {
  const no = unknown(github);
  if (no) return no;
  const found = listed(github, org);
  if (found) return { state: 'open', value: found };
  return { state: github.organizationsStatus === 'OK' ? 'notFound' : 'notLoaded' };
}

/**
 * 조직 레포: 조직이 목록에 있으면 그 조직의 레포 모두, 없으면 고정한 조직 레포 하나만.
 * org: 조직 목록에 있는 조직의 아이디. 고정으로만 들어왔으면 null이고, 조직 화면으로 가는 길을 두지 않는다
 */
export function organizationRepoAccess(github: GitHub, org: string, repo: string): Access<{ nameWithOwner: string; org: string | null }> {
  const no = unknown(github);
  if (no) return no;
  const found = listed(github, org);
  if (found) return { state: 'open', value: { nameWithOwner: `${found.login}/${repo}`, org: found.login } };
  const pinned = github.pinnedRepositories.find((r) => r.ownerIsOrganization && same(r.nameWithOwner, `${org}/${repo}`));
  if (pinned) return { state: 'open', value: { nameWithOwner: pinned.nameWithOwner, org: null } };
  return { state: github.organizationsStatus === 'OK' ? 'notFound' : 'notLoaded' };
}

/** 개인 프로젝트: 프로필의 프로젝트 목록에 있는 번호만 */
export function userProjectAccess(github: GitHub, no: string): Access<{ login: string }> {
  const blocked = unknown(github);
  if (blocked) return blocked;
  if (github.projectsStatus !== 'OK') return { state: 'notLoaded' };
  const found = github.projects.map((p) => userProjectOf(p.url)).find((p) => p?.no === no);
  return found ? { state: 'open', value: { login: found.login } } : { state: 'notFound' };
}
