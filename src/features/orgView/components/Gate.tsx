import { NetworkStatus } from '@apollo/client';
import { skipToken, useApolloClient, useQuery } from '@apollo/client/react';
import { type ReactNode, useRef } from 'react';
import { Navigate, useLocation } from 'react-router';
import { ProfileGitHubQuery } from '@/features/profile/api';
import type { GitHub } from '@/features/profile/github';
import { IdentityMismatch, NotFound, NotLoaded, type What } from '@/features/repoView/components/FullStates';
import { useArrival } from '@/features/repoView/lib/useArrival';
import { useViewer } from '@/session';
import { normalizeError, useRecheck } from '@/shared/api';
import { isBigintId } from '@/shared/lib/ids';
import type { ProfilePlace } from '@/shared/lib/paths';
import { useMarkCrumbLeaf, useMarkCrumbOrg, useMarkCrumbOwner } from '@/shared/lib/profileCrumb';
import { PageContainer, QueryBoundary } from '@/shared/ui';
import type { Access } from '../lib/access';

/** 내 것도 회원 id 주소를 쓴다 — 주소를 복사해 보내면 받은 사람이 같은 화면을 본다 (흐름문구 41-2) */
export function OwnIdRedirect() {
  const { pathname, search, hash } = useLocation();
  const { memberId } = useViewer();
  return <Navigate to={{ pathname: pathname.replace('/profile/me/', `/profile/${memberId}/`), search, hash }} replace />;
}

/** 처음 받는 중일 때 다시 묻는 횟수(5초) — 레포 보기와 같다 (흐름문구 48-8 · 41-21 ②) */
const FIRST_LOAD_ASKS = 2;

/**
 * 조직 · 조직 레포 · 프로젝트 화면의 문. 우리 서버의 프로필 GitHub 정보로 '프로필에 나온 것'인지 먼저 확인하고,
 * 열어도 되는 것만 children을 그린다. GitHub를 부르는 것은 모두 children 안이라 그 전에는 한 번도 부르지 않는다.
 * 서버가 그 회원의 정보를 처음 받는 중이면 뼈대를 둔 채 우리 서버에 두 번까지 다시 묻는다 (흐름문구 48-8).
 */
export function Gate<T>({
  what,
  place,
  valid,
  crumb,
  access,
  skeleton,
  children,
}: {
  what: What;
  place: ProfilePlace;
  /** 주소의 칸이 이름 규칙에 맞는가. 아니면 우리 서버도 부르지 않는다 */
  valid: boolean;
  /** 아직 모르는 상태에서 경로 표시에 둘 칸 — 주소에 적힌 것 */
  crumb: { org: string | null; leaf: string | null };
  access: (github: GitHub) => Access<T>;
  skeleton: ReactNode;
  children: (value: T) => ReactNode;
}) {
  const own = place.userId === useViewer().memberId;
  const ok = valid && isBigintId(place.userId);
  const client = useApolloClient();
  const q = useQuery(ProfileGitHubQuery, ok ? { variables: { id: place.userId } } : skipToken);
  const member = (q.data ?? q.previousData)?.member ?? null;
  useMarkCrumbOwner(member?.nickname ?? null);
  const firstLoad = !q.error && member?.github.status === 'NOT_LOADED' && member.github.refreshing;
  const { done } = useRecheck({
    // 받는 동안은 쉬고, 받은 답이 또 받는 중이면 새로 센다 — [다시 시도] 뒤에도 같은 규칙으로 기다린다
    refreshing: !q.loading && firstLoad,
    max: FIRST_LOAD_ASKS,
    // 캐시에만 쓴다. 화면의 loading · error가 바뀌지 않는다
    ask: async () => {
      const { data } = await client.query({ query: ProfileGitHubQuery, variables: { id: place.userId }, fetchPolicy: 'network-only' });
      return data?.member?.github.refreshing ?? false;
    },
  });
  // [다시 시도]의 답을 기다리는 동안은 누른 버튼을 처리 중으로 둔다
  const waiting = firstLoad && (q.loading ? q.networkStatus !== NetworkStatus.refetch : !done);
  const box = useRef<HTMLDivElement>(null);
  const remember = useArrival(box);

  let body: ReactNode;
  if (!ok || (!member && q.error && normalizeError(q.error).category === 'notFound')) {
    body = <NotFound what={what} />;
  } else {
    body = (
      <QueryBoundary loading={q.loading} error={q.error} data={member} onRetry={() => void q.refetch()} skeleton={skeleton}>
        {({ github }) => {
          const result = access(github);
          if (result.state === 'open') return children(result.value);
          if (result.state === 'notFound') return <NotFound what={what} />;
          if (waiting) return skeleton;
          return (
            <>
              <Crumbs {...crumb} />
              {result.state === 'mismatch' ? <IdentityMismatch own={own} /> : <NotLoaded what={what} busy={q.loading} onRetry={() => void q.refetch()} />}
            </>
          );
        }}
      </QueryBoundary>
    );
  }
  return (
    <PageContainer width="lg">
      {/* 검색 엔진 수집을 막는다 (41-8). 응답 머리글은 vercel.json */}
      <meta name="robots" content="noindex" />
      <div ref={box} onClickCapture={(e) => remember(e.target)}>
        {body}
      </div>
    </PageContainer>
  );
}

function Crumbs({ org, leaf }: { org: string | null; leaf: string | null }) {
  useMarkCrumbOrg(org);
  useMarkCrumbLeaf(leaf);
  return null;
}
