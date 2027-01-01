import { useQuery } from '@apollo/client/react';
import { Navigate, useLocation } from 'react-router';
import { RepoCopyrightNoticeQuery } from '@/features/repoView/api';
import { Failure } from '@/features/repoView/components/Failure';
import { NotFound } from '@/features/repoView/components/FullStates';
import { Head, RepoPath } from '@/features/repoView/components/Head';
import { InsideLoading, RepoContent, type RepoContentView } from '@/features/repoView/components/RepoContent';
import { RootSkeleton } from '@/features/repoView/components/Skeletons';
import { useGithub } from '@/features/repoView/lib/useGithub';
import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { type GithubRepository, isOwnerName, isRepoName, repository } from '@/shared/api/github';
import { isBareInside, parseRepoLocation, paths, type RepoLocation } from '@/shared/lib/paths';
import { CrumbLeaf, useMarkCrumbOrg } from '@/shared/lib/profileCrumb';
import { FullState } from '@/shared/ui';
import { Gate, OwnIdRedirect } from '../components/Gate';
import { organizationRepoAccess } from '../lib/access';

/**
 * PR-03 레포 보기의 조직 레포 — `/profile/:userId/orgs/:login/repos/:name` · `/tree/…` · `/blob/…`.
 * 본문은 본인 레포와 같다. 서버 캐시가 없어 늘 브라우저가 대신 받은 첫 화면이고 기준 시각 줄이 없다.
 */
export default function OrgRepoPage() {
  const { pathname } = useLocation();
  const at = parseRepoLocation(pathname);
  const last = at?.path.at(-1);
  useDocumentTitle(at ? (last === undefined ? at.repo : `${last} · ${at.repo}`) : null);
  if (!at || at.org === null) return <FullState kind="notFound" body={at ? undefined : null} />;
  if (at.userId === 'me') return <OwnIdRedirect />;
  if (isBareInside(at, pathname)) return <Navigate to={paths.profileRepo(at, at.repo)} replace />;
  const { org, repo } = at;
  return (
    <Gate
      key={`${at.userId}/${org}/${repo}`}
      what="repo"
      place={at}
      valid={isOwnerName(org) && isRepoName(repo) && at.view !== 'unknown'}
      crumb={{ org, leaf: repo }}
      access={(github) => organizationRepoAccess(github, org, repo)}
      skeleton={at.view === 'root' ? <RootSkeleton /> : <InsideLoading at={at} head={<Head place={at} repo={repo} isFork={false} />} />}
    >
      {(value) => <OrgRepo key={value.nameWithOwner} at={at} nameWithOwner={value.nameWithOwner} org={value.org} />}
    </Gate>
  );
}

/** 레포 보기의 본문이 아는 모양 — 서버 캐시가 없는 레포 */
const viewOf = (repo: GithubRepository): RepoContentView => ({
  status: 'NOT_LOADED',
  name: repo.name,
  nameWithOwner: repo.nameWithOwner,
  url: repo.url,
  fetchedAt: null,
  defaultBranch: repo.defaultBranch,
  commitSha: null,
  entries: [],
  entriesTruncated: false,
  readme: null,
  licenseFileName: null,
});

function OrgRepo({ at, nameWithOwner, org }: { at: RepoLocation; nameWithOwner: string; org: string | null }) {
  useMarkCrumbOrg(org);
  const noticeId = useQuery(RepoCopyrightNoticeQuery).data?.repositoryCopyrightNotice?.id ?? null;
  // 공개로 확인된 뒤에만 커밋 · 목록 · README를 부른다. 조직 화면에서 눌러 왔으면 이미 확인된 것이다
  const state = useGithub(repository(nameWithOwner));
  const isRoot = at.view === 'root';
  if (state.status === 'error' && state.error.kind === 'notFound') return <NotFound what="repo" />;
  if (state.status === 'ok') {
    const repo = state.data;
    return <RepoContent view={viewOf(repo)} info={null} at={at} head={{ place: at, repo: at.repo, isFork: repo.isFork, noticeId }} description={repo.description} />;
  }
  const head = <Head place={at} repo={at.repo} isFork={false} nameWithOwner={nameWithOwner} githubHref={`https://github.com/${nameWithOwner}`} noticeId={noticeId} />;
  if (state.status === 'error') {
    return (
      <>
        <CrumbLeaf name={at.repo} />
        {head}
        {isRoot ? null : <RepoPath place={at} repo={at.repo} path={at.path} />}
        <Failure error={state.error} href={`https://github.com/${nameWithOwner}`} onRetry={state.retry} />
      </>
    );
  }
  return isRoot ? <RootSkeleton /> : <InsideLoading at={at} head={head} />;
}
