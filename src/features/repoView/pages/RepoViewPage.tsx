import { skipToken, useQuery } from '@apollo/client/react';
import { type ReactNode, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import type { RepoViewQueryQuery } from '@/gql/graphql';
import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { useSession, useViewer } from '@/session';
import { normalizeError } from '@/shared/api';
import { folder, headCommit, isRepoName, readme, rememberRootFolder } from '@/shared/api/github';
import { isBigintId } from '@/shared/lib/ids';
import { parseRepoLocation, paths, type RepoLocation } from '@/shared/lib/paths';
import { useMarkRepoOwner, useMarkRepoShown } from '@/shared/lib/repoCrumb';
import { Button, Card, EmptyState, FullState, PageContainer, QueryBoundary } from '@/shared/ui';
import { RepoAboutQuery, RepoCopyrightNoticeQuery, RepoViewQuery } from '../api';
import { Failure, Gone } from '../components/Failure';
import { Head, RepoPath } from '../components/Head';
import { InsideTitle, RepoFile, RepoFolder } from '../components/Inside';
import { Readme, ReadmeSection, RootFiles, Stamp } from '../components/Root';
import { ArticleSkeleton, CodeSkeleton, FolderSkeleton, RootSkeleton } from '../components/Skeletons';
import { REPO_COPY } from '../copy';
import { fileViewOf } from '../lib/files';
import { useArrival } from '../lib/useArrival';
import { useGithub } from '../lib/useGithub';

type View = RepoViewQueryQuery['repositoryView'];

/**
 * PR-03 레포 보기 (흐름문구 41절, 시각규격 28절) — `/profile/:userId/repos/:name` · `/tree/…` · `/blob/…`.
 * 세 주소가 한 화면이다: 레포 안에서 옮기는 동안 처음 받은 commitSha를 그대로 쓴다(41-8).
 */
export default function RepoViewPage() {
  const { pathname, search, hash } = useLocation();
  const { memberId } = useViewer();
  const at = parseRepoLocation(pathname);
  if (!at) return <FullState kind="notFound" />;
  // 내 레포도 회원 id 주소를 쓴다 — 주소를 복사해 보내면 받은 사람이 같은 레포를 본다 (41-2)
  if (at.userId === 'me') return <Navigate to={{ pathname: pathname.replace('/profile/me/', `/profile/${memberId}/`), search, hash }} replace />;
  // `/tree` · `/blob`만 있으면 맨 위 폴더다
  if (at.view === 'root' && !/^\/profile\/[^/]+\/repos\/[^/]+\/?$/.test(pathname)) return <Navigate to={paths.profileRepo(at.userId, at.repo)} replace />;
  return (
    <PageContainer width="lg">
      {/* 검색 엔진 수집을 막는다 (41-8). 응답 머리글은 vercel.json */}
      <meta name="robots" content="noindex" />
      <RepoScreen key={`${at.userId}/${at.repo}`} at={at} />
    </PageContainer>
  );
}

function RepoScreen({ at }: { at: RepoLocation }) {
  const viewer = useViewer();
  const own = at.userId === viewer.memberId;
  const valid = isBigintId(at.userId) && isRepoName(at.repo) && at.view !== 'unknown';
  const variables = { memberId: at.userId, name: at.repo };
  // repositoryView는 혼자 부른다(41-16). 닉네임 · 설명 · 포크 · 공지는 실패해도 레포가 보인다
  const q = useQuery(RepoViewQuery, valid ? { variables } : skipToken);
  const about = useQuery(RepoAboutQuery, valid ? { variables } : skipToken).data?.repositoryAbout ?? null;
  const noticeId = useQuery(RepoCopyrightNoticeQuery, valid ? {} : skipToken).data?.repositoryCopyrightNotice?.id ?? null;
  useMarkRepoOwner(about?.nickname ?? null);

  // 처음 확인된 값을 레포를 떠날 때까지 쓴다 — 폴더 · 파일이 첫 화면과 다른 커밋에서 오지 않는다 (41-8)
  const [pinned, setPinned] = useState<View | null>(null);
  const latest = q.data?.repositoryView ?? null;
  if (!pinned && !q.loading && !q.error && latest?.status === 'OK') setPinned(latest);
  const view = pinned ?? latest;

  const box = useRef<HTMLDivElement>(null);
  const remember = useArrival(box);
  const last = at.path.at(-1);
  useDocumentTitle(last === undefined ? at.repo : `${last} · ${at.repo}`);

  const head = { userId: at.userId, repo: at.repo, isFork: about?.isFork === true, noticeId };
  const missing = !valid || (!pinned && q.error && normalizeError(q.error).category === 'notFound');
  return (
    <div ref={box} onClickCapture={(e) => remember(e.target)}>
      {missing ? (
        <NotFoundRepo />
      ) : (
        <QueryBoundary
          loading={q.loading}
          error={q.error}
          data={view}
          onRetry={() => void q.refetch()}
          skeleton={at.view === 'root' ? <RootSkeleton /> : <InsideLoading at={at} head={<Head {...head} noticeId={null} />} />}
        >
          {(v) => {
            if (v.status === 'IDENTITY_MISMATCH') return <IdentityMismatch repo={at.repo} own={own} />;
            if (v.nameWithOwner === null && (v.status === 'NOT_LOADED' || at.view !== 'root')) {
              return <NotLoaded repo={at.repo} busy={q.loading} onRetry={() => void q.refetch()} />;
            }
            return <RepoContent view={v} at={at} head={head} description={about?.description ?? null} />;
          }}
        </QueryBoundary>
      )}
    </div>
  );
}

/** 폴더 · 파일은 머리와 레포 안 위치를 먼저 보인다 (시각규격 28절 7항) */
function InsideLoading({ at, head }: { at: RepoLocation; head: ReactNode }) {
  return (
    <>
      {head}
      <RepoPath userId={at.userId} repo={at.repo} path={at.path} />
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

/* ---------- 화면 전체가 바뀌는 상태 (41-6) — GitHub를 부르지 않고 [GitHub에서 보기]도 없다 ---------- */

const NotFoundRepo = () => <FullState kind="notFound" body={REPO_COPY.notFound} />;

function NotLoaded({ repo, busy, onRetry }: { repo: string; busy: boolean; onRetry: () => void }) {
  useMarkRepoShown(repo);
  return (
    <FullState
      kind="server"
      title={REPO_COPY.notLoaded}
      action={
        <Button variant="outline" icon="refresh" loading={busy} onClick={onRetry}>
          {REPO_COPY.retry}
        </Button>
      }
    />
  );
}

/** 남에게는 아이디가 바뀐 사정을 드러내지 않는다 (38-4와 같음) */
function IdentityMismatch({ repo, own }: { repo: string; own: boolean }) {
  useMarkRepoShown(repo);
  const { signOut } = useSession();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  if (!own) {
    const goBack = () => {
      const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
      if (idx > 0) void navigate(-1);
      else void navigate(paths.home(), { replace: true });
    };
    return (
      <FullState
        kind="server"
        title={REPO_COPY.identityOther}
        body={null}
        action={
          <Button variant="outline" icon="chevL" onClick={goBack}>
            뒤로
          </Button>
        }
      />
    );
  }
  return (
    <FullState
      kind="server"
      title={REPO_COPY.identityOwn}
      body={REPO_COPY.identityOwnBody}
      action={
        <Button
          variant="outline"
          loading={busy}
          onClick={() => {
            setBusy(true);
            void signOut().then(() => navigate(paths.login(), { replace: true }));
          }}
        >
          {REPO_COPY.relogin}
        </Button>
      }
    />
  );
}

/* ---------- 볼 수 있는 레포 ---------- */

/** 레포에 들어온 횟수 — 다시 들어오면 커밋을 새로 묻는다 (41-8) */
let visits = 0;

const encodePath = (path: readonly string[]) => path.map(encodeURIComponent).join('/');

function RepoContent({
  view,
  at,
  head,
  description,
}: {
  view: View;
  at: RepoLocation;
  head: Pick<Parameters<typeof Head>[0], 'userId' | 'repo' | 'isFork' | 'noticeId'>;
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

  const gone = [commit, top].some((x) => x.status === 'error' && x.error.kind === 'notFound');
  useMarkRepoShown(gone ? null : at.repo);
  // 이름이 바뀌었거나 비공개가 된 레포 (41-6)
  if (gone) return <NotFoundRepo />;

  const repoUrl = view.url?.startsWith('https://github.com/') ? view.url : null;
  const ref = sha ?? 'HEAD';
  const githubFile = (path: readonly string[]) => (repoUrl ? `${repoUrl}/blob/${ref}/${encodePath(path)}` : null);
  const githubHref = !repoUrl || isRoot ? repoUrl : at.view === 'folder' ? `${repoUrl}/tree/${ref}/${encodePath(at.path)}` : githubFile(at.path);
  const known = cached ? { licenseFileName: view.licenseFileName } : direct ? folder(direct.nameWithOwner, direct.sha, []).peek() : undefined;
  const license = sha ? known?.licenseFileName : undefined;
  const headNode = <Head {...head} description={isRoot ? description : null} nameWithOwner={nameWithOwner} license={license} githubHref={githubHref} />;
  const context = { userId: at.userId, repo: at.repo, nameWithOwner: nameWithOwner ?? '', sha: sha ?? '', defaultBranch: view.defaultBranch };

  if (isRoot) {
    if (sha === null) {
      return (
        <>
          {headNode}
          <EmptyState title={REPO_COPY.emptyRepo} />
        </>
      );
    }
    if (cached) {
      return (
        <>
          {headNode}
          <Stamp branch={view.defaultBranch} fetchedAt={view.fetchedAt} />
          <RootFiles root={{ entries: view.entries, truncated: view.entriesTruncated, licenseFileName: view.licenseFileName }} userId={at.userId} repo={at.repo} githubFile={githubFile} />
          <Readme readme={view.readme} docKey={`${nameWithOwner}@${sha}:README`} context={context} githubFile={githubFile} />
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
    if (top.status !== 'ok') return <RootSkeleton />;
    return (
      <>
        {headNode}
        <RootFiles root={top.data} userId={at.userId} repo={at.repo} githubFile={githubFile} />
        {doc.status === 'ok' ? (
          <Readme readme={doc.data} docKey={`${nameWithOwner}@${sha}:README`} context={context} githubFile={githubFile} />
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
      </>
    );
  }

  const inside = { context, path: at.path, href: githubHref, githubFile };
  const id = `${at.view}:${at.path.join('/')}`;
  return (
    <>
      {headNode}
      <RepoPath userId={at.userId} repo={at.repo} path={at.path} />
      {sha === null ? (
        <Gone userId={at.userId} repo={at.repo} />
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
