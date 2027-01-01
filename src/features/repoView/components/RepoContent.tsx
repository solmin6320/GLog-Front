import { type ReactNode, useEffect, useState } from 'react';
import { MSG } from '@/domain/messages';
import type { RepoInfoQueryQuery, RepoViewQueryQuery } from '@/gql/graphql';
import { folder, headCommit, readme, rememberRootFolder } from '@/shared/api/github';
import type { RepoLocation } from '@/shared/lib/paths';
import { useMarkCrumbLeaf } from '@/shared/lib/profileCrumb';
import { Card, EmptyState, UpdateNotice, useToast } from '@/shared/ui';
import { REPO_COPY } from '../copy';
import { fileViewOf } from '../lib/files';
import { useGithub } from '../lib/useGithub';
import { Failure, Gone } from './Failure';
import { NotFound } from './FullStates';
import { Head, RepoPath } from './Head';
import { RepoInfo, WithInfo } from './Info';
import { InsideTitle, RepoFile, RepoFolder } from './Inside';
import { ReadingPlace } from './ReadingPlace';
import { PrepareReadme, Readme, ReadmeSection, RootFiles, Stamp } from './Root';
import { ArticleSkeleton, CodeSkeleton, FolderSkeleton, RootSkeleton } from './Skeletons';

/** 서버의 첫 화면(OK), 또는 브라우저가 대신 받을 레포의 주소만(NOT_LOADED). 조직 레포는 서버 캐시가 없어 늘 뒤쪽이다 */
export type RepoContentView = Omit<RepoViewQueryQuery['repositoryView'], 'refreshing'>;

/** 폴더 · 파일은 머리와 레포 안 위치를 먼저 보인다 (시각규격 28절 7항) */
export function InsideLoading({ at, head }: { at: RepoLocation; head: ReactNode }) {
  return (
    <>
      {head}
      <RepoPath place={at} repo={at.repo} path={at.path} />
      <InsideTitle name={at.path.at(-1)!} />
      <BodySkeleton at={at} />
    </>
  );
}

function BodySkeleton({ at }: { at: RepoLocation }) {
  if (at.view === 'folder') return <FolderSkeleton />;
  const kind = fileViewOf(at.path.at(-1)!).kind;
  return kind === 'markdown' || kind === 'plain' ? (
    <Card>
      <ArticleSkeleton />
    </Card>
  ) : (
    <CodeSkeleton />
  );
}

/** 레포에 들어온 횟수 — 다시 들어오면 커밋을 새로 묻는다 (41-8) */
let visits = 0;

const encodePath = (path: readonly string[]) => path.map(encodeURIComponent).join('/');

export function RepoContent({
  view,
  next = null,
  onUpdate,
  info,
  at,
  head,
  description,
}: {
  view: RepoContentView;
  /** 보이는 것보다 늦게 온 서버 값. 커밋이 다르면 안내를 띄우고, 누르면 onUpdate로 바꾼다 (41-21). 조직 레포에는 없다 */
  next?: RepoContentView | null;
  onUpdate?: (next: RepoContentView) => void;
  /** 서버가 준 레포 정보. 아직 안 왔으면 undefined, 없으면 null(조직 레포는 늘 null) */
  info: RepoInfoQueryQuery['repositoryInfo'] | undefined;
  at: RepoLocation;
  head: Pick<Parameters<typeof Head>[0], 'place' | 'repo' | 'isFork' | 'noticeId'>;
  description: string | null;
}) {
  const cached = view.status === 'OK';
  const { nameWithOwner } = view;
  const isRoot = at.view === 'root';
  // 서버가 준 맨 위 목록은 받은 것으로 친다 — 파일 크기를 미리 알아 큰 파일을 받지 않는다 (41-7)
  if (cached && nameWithOwner && view.commitSha) {
    rememberRootFolder(nameWithOwner, view.commitSha, { entries: view.entries, truncated: view.entriesTruncated, licenseFileName: view.licenseFileName });
  }

  // NOT_LOADED: 브라우저가 대신 받는다. 첫 화면이면 커밋 → 맨 위 목록 → README 차례로 API 3번 (41-6)
  const [visit] = useState(() => String((visits += 1)));
  const commit = useGithub(!cached && nameWithOwner ? headCommit(nameWithOwner, visit) : null);
  const sha = cached ? view.commitSha : commit.status === 'ok' ? commit.data : undefined;
  const direct = !cached && nameWithOwner && sha ? { nameWithOwner, sha } : null;
  const top = useGithub(direct && isRoot ? folder(direct.nameWithOwner, direct.sha, []) : null);
  const doc = useGithub(direct && top.status === 'ok' ? readme(direct.nameWithOwner, direct.sha) : null);

  // 읽던 글이 없으면 안내 없이 바로 바꾼다 — 빈 레포이거나, 브라우저가 아직 보일 것을 받지 못했다
  const blank = sha === undefined || sha === null || (isRoot && !cached && top.status !== 'ok');
  useEffect(() => {
    if (next && blank) onUpdate?.(next);
  }, [next, blank, onUpdate]);
  const fresh = next && !blank && next.commitSha !== sha ? next : null;
  const toast = useToast();
  const [updating, setUpdating] = useState(false);
  const update = () => {
    if (!fresh) return;
    setUpdating(false);
    onUpdate?.(fresh);
    toast.success(MSG.updated);
  };

  const gone = [commit, top].some((x) => x.status === 'error' && x.error.kind === 'notFound');
  useMarkCrumbLeaf(gone ? null : at.repo);
  // 이름이 바뀌었거나 비공개가 된 레포 (41-6)
  if (gone) return <NotFound what="repo" />;

  const repoUrl = view.url?.startsWith('https://github.com/') ? view.url : null;
  const ref = sha ?? 'HEAD';
  const githubFile = (path: readonly string[]) => (repoUrl ? `${repoUrl}/blob/${ref}/${encodePath(path)}` : null);
  const githubHref = !repoUrl || isRoot ? repoUrl : at.view === 'folder' ? `${repoUrl}/tree/${ref}/${encodePath(at.path)}` : githubFile(at.path);
  const known = cached ? { licenseFileName: view.licenseFileName } : direct ? folder(direct.nameWithOwner, direct.sha, []).peek() : undefined;
  const license = sha ? known?.licenseFileName : undefined;
  const headNode = <Head {...head} description={isRoot ? description : null} nameWithOwner={nameWithOwner} license={license} githubHref={githubHref} />;
  const readmeOf = (nwo: string | null, commitSha: string, defaultBranch: string | null) => ({
    docKey: `${nwo}@${commitSha}:README`,
    context: { place: { userId: at.userId, org: at.org }, repo: at.repo, nameWithOwner: nwo ?? '', sha: commitSha, defaultBranch },
  });
  const source = readmeOf(nameWithOwner, sha ?? '', view.defaultBranch);
  const { context } = source;

  if (isRoot) {
    if (sha === null) {
      return (
        <>
          {headNode}
          <EmptyState title={REPO_COPY.emptyRepo} />
        </>
      );
    }
    const failure = commit.status === 'error' ? commit : top.status === 'error' ? top : null;
    if (failure) {
      return (
        <>
          {headNode}
          <Failure error={failure.error} href={repoUrl} onRetry={failure.retry} />
        </>
      );
    }
    const root = cached ? { entries: view.entries, truncated: view.entriesTruncated, licenseFileName: view.licenseFileName } : top.status === 'ok' ? top.data : null;
    if (!root) return <RootSkeleton />;
    const text = cached ? view.readme : doc.status === 'ok' ? doc.data : undefined;
    return (
      <ReadingPlace commit={source.context.sha} info={info}>
        {headNode}
        <UpdateNotice shown={fresh !== null} busy={updating} onUpdate={() => setUpdating(true)} />
        {fresh && updating ? <PrepareReadme readme={fresh.readme} {...readmeOf(fresh.nameWithOwner, fresh.commitSha ?? '', fresh.defaultBranch)} onReady={update} /> : null}
        {cached ? <Stamp branch={view.defaultBranch} fetchedAt={view.fetchedAt} /> : null}
        <WithInfo info={<RepoInfo nameWithOwner={context.nameWithOwner} server={info} ready={cached || doc.status === 'ok' || doc.status === 'error'} />}>
          <RootFiles root={root} place={at} repo={at.repo} githubFile={githubFile} />
          {text !== undefined ? (
            <Readme readme={text} {...source} githubFile={githubFile} />
          ) : (
            <ReadmeSection>
              {doc.status === 'error' ? (
                <Failure error={doc.error} href={repoUrl} onRetry={doc.retry} />
              ) : (
                <Card>
                  <ArticleSkeleton />
                </Card>
              )}
            </ReadmeSection>
          )}
        </WithInfo>
      </ReadingPlace>
    );
  }

  const inside = { context, path: at.path, href: githubHref, githubFile };
  const id = `${at.view}:${at.path.join('/')}`;
  return (
    <>
      {headNode}
      <RepoPath place={at} repo={at.repo} path={at.path} />
      {sha === null ? (
        <Gone place={at} repo={at.repo} />
      ) : sha === undefined ? (
        <>
          <InsideTitle name={at.path.at(-1)!} />
          {commit.status === 'error' ? <Failure error={commit.error} href={githubHref} onRetry={commit.retry} /> : <BodySkeleton at={at} />}
        </>
      ) : at.view === 'folder' ? (
        <RepoFolder key={id} {...inside} />
      ) : (
        <RepoFile key={id} {...inside} />
      )}
    </>
  );
}
