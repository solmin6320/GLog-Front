import { skipToken, useQuery } from '@apollo/client/react';
import { useRef, useState } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { useViewer } from '@/session';
import { normalizeError } from '@/shared/api';
import { isRepoName } from '@/shared/api/github';
import { isBigintId } from '@/shared/lib/ids';
import { isBareInside, parseRepoLocation, paths, type RepoLocation } from '@/shared/lib/paths';
import { CrumbLeaf, useMarkCrumbOwner } from '@/shared/lib/profileCrumb';
import { FullState, PageContainer, QueryBoundary } from '@/shared/ui';
import { RepoAboutQuery, RepoCopyrightNoticeQuery, RepoInfoQuery, RepoViewQuery } from '../api';
import { IdentityMismatch, NotFound, NotLoaded } from '../components/FullStates';
import { Head } from '../components/Head';
import { InsideLoading, RepoContent, type RepoContentView } from '../components/RepoContent';
import { RootSkeleton } from '../components/Skeletons';
import { useArrival } from '../lib/useArrival';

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

function RepoScreen({ at }: { at: RepoLocation }) {
  const viewer = useViewer();
  const own = at.userId === viewer.memberId;
  const valid = isBigintId(at.userId) && isRepoName(at.repo) && at.view !== 'unknown';
  const variables = { memberId: at.userId, name: at.repo };
  // repositoryView는 혼자 부른다(41-16). 닉네임 · 설명 · 포크 · 공지는 실패해도 레포가 보인다
  const q = useQuery(RepoViewQuery, valid ? { variables } : skipToken);
  const about = useQuery(RepoAboutQuery, valid ? { variables } : skipToken).data?.repositoryAbout ?? null;
  // 하루 한 번 바뀌는 값이라 이 탭에서는 다시 묻지 않는다. 실패는 말하지 않고 없는 것과 같이 다룬다 (41-20)
  const infoQuery = useQuery(RepoInfoQuery, valid && at.view === 'root' ? { variables, fetchPolicy: 'cache-first' } : skipToken);
  const info = infoQuery.data ? infoQuery.data.repositoryInfo : infoQuery.error ? null : undefined;
  const noticeId = useQuery(RepoCopyrightNoticeQuery, valid ? {} : skipToken).data?.repositoryCopyrightNotice?.id ?? null;
  useMarkCrumbOwner(about?.nickname ?? null);

  // 처음 확인된 값을 레포를 떠날 때까지 쓴다 — 폴더 · 파일이 첫 화면과 다른 커밋에서 오지 않는다 (41-8)
  const [pinned, setPinned] = useState<RepoContentView | null>(null);
  const latest = q.data?.repositoryView ?? null;
  if (!pinned && !q.loading && !q.error && latest?.status === 'OK') setPinned(latest);
  const view = pinned ?? latest;

  const box = useRef<HTMLDivElement>(null);
  const remember = useArrival(box);
  const last = at.path.at(-1);
  useDocumentTitle(last === undefined ? at.repo : `${last} · ${at.repo}`);

  const head = { place: at, repo: at.repo, isFork: about?.isFork === true, noticeId };
  const missing = !valid || (!pinned && q.error && normalizeError(q.error).category === 'notFound');
  return (
    <div ref={box} onClickCapture={(e) => remember(e.target)}>
      {missing ? (
        <NotFound what="repo" />
      ) : (
        <QueryBoundary
          loading={q.loading}
          error={q.error}
          data={view}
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
            return <RepoContent view={v} info={info} at={at} head={head} description={about?.description ?? null} />;
          }}
        </QueryBoundary>
      )}
    </div>
  );
}
