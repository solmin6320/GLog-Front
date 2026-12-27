import { skipToken, useQuery } from '@apollo/client/react';
import { useParams } from 'react-router';
import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { useClock, useIsAdmin, useViewer } from '@/session';
import { normalizeError, usePagedList } from '@/shared/api';
import { asOfLabel } from '@/shared/lib/format';
import { isBigintId } from '@/shared/lib/ids';
import { FullState, PageContainer, QueryBoundary } from '@/shared/ui';
import { ActivityCard } from '@/features/activityLog/ActivityCard';
import { useGrassLive } from '@/features/grass/useGrassLive';
import { ProfileHistoryQuery, ProfileQuery } from '../api';
import {
  ActivityCounts,
  GrassSection,
  HISTORY_PAGE,
  HistorySection,
  ProfileHeader,
  ProfileSkeleton,
  WarningSection,
} from '../components/ProfileSections';
import { GitHubSection } from '../components/GitHubSection';
import { TeamsSection } from '../components/TeamCards';
import { PROFILE_COPY } from '../copy';
import s from '../profile.module.css';

/**
 * PR-01 프로필 (화면설계서 5-1-9, 목업 W-14) — `/profile/me` · `/profile/:userId` 공용.
 * userId 형식이 틀리면 부르지 않고 404, 없는 회원(null)도 404(E-53, 보조 문장은 흐름문구 40-8). 내 id면 본인 화면.
 * 내 프로필은 보고 있는 동안 ProfileQuery · ActivityLogQuery를 저절로 함께 다시 받는다(흐름문구 43-4 · 43-5). 판정 이력은 빠진다.
 * 맨 아래 GitHub 구역은 조회가 따로다(ProfileGitHubQuery) — 저절로 다시 받지 않고, 다시 열거나 [새로고침]하면 받는다.
 * 타인이어도 ⑥~⑫는 그대로 보인다(확정 · 5-1-9). 비공개 팀 표기는 서버가 가려서 준다.
 */
export default function ProfilePage() {
  const { userId } = useParams();
  const viewer = useViewer();
  const isAdmin = useIsAdmin();
  const clock = useClock();
  const id = userId ?? viewer.memberId;
  const valid = isBigintId(id);
  const isOwn = id === viewer.memberId;

  const q = useQuery(ProfileQuery, valid ? { variables: { id } } : skipToken);
  const history = usePagedList(ProfileHistoryQuery, {
    variables: { id },
    select: (d) => (d.member?.id === id ? d.member.judgmentHistory : null),
    skip: !valid,
    pageSize: HISTORY_PAGE,
  });

  const raw = q.data?.member;
  // 다른 회원으로 옮기는 중에는 이전 회원을 그리지 않는다
  const stale = !!raw && raw.id !== id;
  const member = stale ? undefined : raw;
  useDocumentTitle(isOwn ? PROFILE_COPY.myTitle : (member?.nickname ?? PROFILE_COPY.title));

  const { announcement } = useGrassLive({
    enabled: isOwn,
    asOf: isOwn ? asOfLabel(member?.grassCalendar.updatedAt, clock.now) : null,
  });

  const missing = !member && !stale && !q.loading && (q.error ? normalizeError(q.error).code === 'NOT_FOUND' : true);
  if (!valid || missing) {
    return (
      <PageContainer>
        <FullState kind="notFound" body={PROFILE_COPY.notFoundBody} />
      </PageContainer>
    );
  }

  const retry = () => void q.refetch().catch(() => undefined);
  return (
    <PageContainer>
      <QueryBoundary loading={q.loading || stale} error={q.error} data={member} skeleton={<ProfileSkeleton isOwn={isOwn} isAdmin={isAdmin} />} onRetry={retry}>
        {(m) => (
          <>
            <ProfileHeader member={m} isOwn={isOwn} isAdmin={isAdmin} />
            <ActivityCounts member={m} />
            <GrassSection member={m} isOwn={isOwn} ruleNoticeId={q.data?.grassRuleNotice?.id ?? null} />
            {/* 활동 내역 — ④ 잔디 바로 아래 · 경고 | 이력 위, 홈과 같은 카드(사용자 결정 2026-12-14, 흐름문구 28-13 U1).
                기준 시각 · 잔디 상태 안내는 바로 위 ④에 있어 카드에 다시 쓰지 않는다. 남의 것은 캐시만 읽는다 */}
            <ActivityCard memberId={isOwn ? undefined : m.id} className={s.section} />
            <div className={s.grid}>
              <WarningSection member={m} />
              <HistorySection list={history} />
            </div>
            <TeamsSection member={m} />
            <GitHubSection key={m.id} member={m} isOwn={isOwn} />
          </>
        )}
      </QueryBoundary>
      {/* 저절로 새로 받은 값은 들어온 뒤 첫 번만 읽는다 (흐름문구 43-7) */}
      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </PageContainer>
  );
}
