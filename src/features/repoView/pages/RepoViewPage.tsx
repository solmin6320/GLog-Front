import { skipToken, useApolloClient, useQuery } from '@apollo/client/react';
import { useRef, useState } from 'react';
import { Navigate, useLocation, useNavigationType } from 'react-router';
import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { useViewer } from '@/session';
import { normalizeError, useRecheck } from '@/shared/api';
import { isRepoName } from '@/shared/api/github';
import { isBigintId } from '@/shared/lib/ids';
import { isBareInside, parseRepoLocation, paths, type RepoLocation } from '@/shared/lib/paths';
import { CrumbLeaf, useMarkCrumbOwner } from '@/shared/lib/profileCrumb';
import { FullState, PageContainer, QueryBoundary, VisuallyHidden } from '@/shared/ui';
import { RepoAboutQuery, RepoCopyrightNoticeQuery, RepoInfoQuery, RepoViewQuery } from '../api';
import { IdentityMismatch, NotFound, NotLoaded } from '../components/FullStates';
import { Head } from '../components/Head';
import { InsideLoading, RepoContent, type RepoContentView } from '../components/RepoContent';
import { RootSkeleton } from '../components/Skeletons';
import { useArrival } from '../lib/useArrival';
import { useLatch } from '../lib/useLatch';
import { useShut } from '../lib/useShut';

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
  if (isBareInside(at, pathname)) return <Navigate to={paths.profileRepo(at, at.repo)} replace />;
  return (
    <PageContainer width="lg">
      {/* 검색 엔진 수집을 막는다 (41-8). 응답 머리글은 vercel.json */}
      <meta name="robots" content="noindex" />
      <RepoScreen key={`${at.userId}/${at.repo}`} at={at} />
    </PageContainer>
  );
}

/** 다시 묻기 두 번(5초)까지 기다린다 (41-21 ②) */
const ASKS_BEFORE_GITHUB = 2;

function RepoScreen({ at }: { at: RepoLocation }) {
  const viewer = useViewer();
  const own = at.userId === viewer.memberId;
  const valid = isBigintId(at.userId) && isRepoName(at.repo) && at.view !== 'unknown';
  const variables = { memberId: at.userId, name: at.repo };
  // repositoryView는 혼자 부른다(41-16). 닉네임 · 설명 · 포크 · 공지는 실패해도 레포가 보인다
  // 볼 수 없게 된 레포 — 그 뒤로는 묻지 않는다
  const [gone, setGone] = useState(false);
  const asking = valid && !gone;
  const q = useQuery(RepoViewQuery, asking ? { variables } : skipToken);
  const about = useQuery(RepoAboutQuery, valid ? { variables } : skipToken).data?.repositoryAbout ?? null;
  const noticeId = useQuery(RepoCopyrightNoticeQuery, valid ? {} : skipToken).data?.repositoryCopyrightNotice?.id ?? null;
  useMarkCrumbOwner(about?.nickname ?? null);

  if (!gone && q.error && normalizeError(q.error).category === 'notFound') setGone(true);
  const latest = q.data?.repositoryView ?? null;

  // 서버가 뒤에서 다시 받는 중이면 다시 묻는다 (41-21 ①)
  const client = useApolloClient();
  const { asked, done } = useRecheck({
    refreshing: !q.loading && latest?.refreshing === true,
    ask: async () => {
      const again = { variables, fetchPolicy: 'no-cache' } as const;
      const view = await client.query({ query: RepoViewQuery, ...again }).catch((e: unknown) => {
        if (normalizeError(e).code !== 'NOT_FOUND') throw e;
        return null;
      });
      if (!view) {
        setGone(true);
        return false;
      }
      // 레포 정보는 첫 화면의 답을 본 뒤에 묻는다 — 먼저 물으면 옛 값일 수 있다. 화면에는 레포 정보부터 알려, 그사이 없는 줄 알고 GitHub를 부르지 않게 한다
      const info = await client.query({ query: RepoInfoQuery, ...again }).catch((e: unknown) => normalizeError(e));
      if ('data' in info && info.data) client.writeQuery({ query: RepoInfoQuery, variables, data: info.data });
      if (view.data) client.writeQuery({ query: RepoViewQuery, variables, data: view.data });
      if ('code' in info && info.code === 'RATE_LIMITED') throw info;
      return view.data?.repositoryView.refreshing ?? true;
    },
  });
  /** 아직 받은 것이 없어도 서버가 곧 줄 수 있다. 두 번 물어도 없으면 브라우저가 대신 읽는다 */
  const waiting = !done && asked < ASKS_BEFORE_GITHUB;

  // 처음 확인된 값을 [새로고침]을 누르거나 레포를 떠날 때까지 쓴다 — 읽던 글이 저절로 바뀌지 않고, 폴더 · 파일이 첫 화면과 다른 커밋에서 오지 않는다 (41-8 · 41-21)
  const [pinned, setPinned] = useState<RepoContentView | null>(null);
  // 뒤로 가기로 돌아왔으면 보던 것이 먼저다. 그 밖에는 처음 온 답을 기다린다
  const [returned] = useState(useNavigationType() === 'POP');
  const readable = latest?.status === 'OK' || (latest?.status === 'NOT_LOADED' && latest.nameWithOwner !== null && !waiting);
  if (!pinned && readable && !q.error && (!q.loading || returned)) setPinned(latest);
  const shut = gone || latest?.status === 'IDENTITY_MISMATCH';
  const view = shut ? latest : (pinned ?? latest);
  /** 아직 보일 것이 없고 서버가 곧 줄 수 있다 */
  const hold = !pinned && latest?.status === 'NOT_LOADED' && (waiting || (q.loading && latest.nameWithOwner !== null));

  // 레포 정보는 바로 바뀐다. 새 답이 비었으면 지금 값을 둔다. 실패는 말하지 않고 없는 것과 같이 다룬다 (41-20)
  const infoQuery = useQuery(RepoInfoQuery, useLatch(at.view === 'root') && asking ? { variables } : skipToken);
  const answer = infoQuery.data?.repositoryInfo ?? null;
  const [kept, setKept] = useState(answer);
  if (answer && answer !== kept) setKept(answer);
  const info = answer ?? kept ?? (infoQuery.loading || waiting ? undefined : null);

  const box = useRef<HTMLDivElement>(null);
  const remember = useArrival(box);
  const last = at.path.at(-1);
  useDocumentTitle(last === undefined ? at.repo : `${last} · ${at.repo}`);

  const head = { place: at, repo: at.repo, isFork: about?.isFork === true, noticeId };
  const { announcement, watchFocus } = useShut(box, shut && pinned !== null ? { nameWithOwner: pinned.nameWithOwner, variables } : null);
  return (
    <div ref={box} {...watchFocus} onClickCapture={(e) => remember(e.target)}>
      <VisuallyHidden>
        <span role="status">{announcement}</span>
      </VisuallyHidden>
      {!valid || gone ? (
        <NotFound what="repo" />
      ) : (
        <QueryBoundary
          loading={q.loading || hold}
          error={q.error}
          data={hold ? null : view}
          onRetry={() => void q.refetch()}
          skeleton={at.view === 'root' ? <RootSkeleton /> : <InsideLoading at={at} head={<Head {...head} noticeId={null} />} />}
        >
          {(v) => {
            const blocked =
              v.status === 'IDENTITY_MISMATCH' ? (
                <IdentityMismatch own={own} />
              ) : v.nameWithOwner === null && (v.status === 'NOT_LOADED' || at.view !== 'root') ? (
                <NotLoaded what="repo" busy={q.loading} onRetry={() => void q.refetch()} />
              ) : null;
            if (blocked) {
              return (
                <>
                  <CrumbLeaf name={at.repo} />
                  {blocked}
                </>
              );
            }
            return <RepoContent view={v} next={latest?.status === 'OK' && latest !== pinned ? latest : null} onUpdate={setPinned} info={info} at={at} head={head} description={about?.description ?? null} />;
          }}
        </QueryBoundary>
      )}
    </div>
  );
}
