import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@apollo/client/react';
import { pickHomeBanner } from '@/domain/banner';
import type { HomeQueryQuery } from '@/gql/graphql';
import { useGrassLive } from '@/features/grass/useGrassLive';
import { isNoTeamWeek } from '@/features/teams/lib';
import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { useClock, useViewer } from '@/session';
import { asOfLabel } from '@/shared/lib/format';
import { PageContainer, PageTitle, QueryBoundary } from '@/shared/ui';
import { ActivityCard } from '@/features/activityLog/ActivityCard';
import { HomeNoticesQuery, HomeQuery } from '../api';
import {
  HomeSkeleton,
  InvitationNotice,
  NoticePreview,
  StatusBanner,
  TeamLostCard,
  TeamlessCard,
  WarningSummary,
  WeekProgress,
} from '../components/HomeSections';
import { HOME_COPY } from '../copy';
import s from '../home.module.css';

/**
 * CM-01 홈 (화면설계서 5-1-3, 목업 W-02).
 * 배치는 시각규격 16-11 B안(사용자 결정 2026-12-14): 카드 2개 2 : 1.
 * 팀 있음: ① 인사 · ⑥ 상태 배너 1개 · [② 이번 주 진행(③ 결론 맨 위) | ④ 내 경고 + ⑤ 받은 초대] · ⑦⑧ 공지
 * 팀 미소속(5-2-7): ① · ⑨ 팀 참가 유도(가로 카드) · ⑤ · ⑦⑧ — 판정 · 경고 카드는 그리지 않는다.
 * ⑥ 활동 내역 카드(16-5 · 흐름문구 28절)는 위 묶음(· 팀 잃음 카드) 아래 24 · 공지 위 40. 팀 없음(C)은 안내 카드 · 초대 아래 24에
 * 기준 시각 · 반영 안내를 품고(standalone) 둔다. 따로 불러 실패해도 카드만 바뀐다(28-4).
 * 보고 있는 동안 HomeQuery · ActivityLogQuery를 저절로 함께 다시 받는다(흐름문구 43-4 · 43-5). 공지 · 받은 초대는 빠진다.
 * 숫자는 모두 서버 값이다. 프론트는 배너 1개 고르기 · 문구 고르기만 한다.
 *
 * Q-04 (디자인_흐름문구 19-2): 이번 주 판정 대상(myWeek.live가 NO_TEAM이 아님) × 지금 소속(세션 hasTeam)
 * - A 판정 대상 · 팀 있음: 팀 있음 모양
 * - B 판정 대상 · 팀 없음(이번 주에 마지막 팀을 잃음): 팀 있음 모양 + ⑥ 아래 팀 잃음 카드
 * - C 판정 대상 아님 · 팀 없음: 팀 미소속 모양
 * - D 판정 대상 아님 · 팀 있음(참가 직후 옛 캐시뿐): A로 그리고 myWeek를 서버에서 한 번 다시 받는다
 * 그래서 팀이 없어도 HomeQuery를 부르고, 실패하면 팀 없음 카드로 대신하지 않는다(B에게 틀린 말이 된다).
 */
export default function HomePage() {
  useDocumentTitle('홈');
  const viewer = useViewer();
  const clock = useClock();
  const main = useQuery(HomeQuery);
  // 공지가 실패해도 화면 전체를 비우지 않는다 → 따로 · errorPolicy 'all'
  const notices = useQuery(HomeNoticesQuery, { errorPolicy: 'all' });
  const noticeProps = {
    data: notices.data,
    loading: notices.loading,
    error: notices.error,
    onRetry: () => void notices.refetch().catch(() => undefined),
  };

  // D: 팀이 있는데 이번 주가 '팀 없음' — 참가 전 캐시가 남은 경우뿐이라 한 번만 서버에서 다시 받는다
  const stale = viewer.hasTeam && main.data !== undefined && isNoTeamWeek(main.data.myWeek.live);
  const refetchMain = main.refetch;
  const refetched = useRef(false);
  useEffect(() => {
    if (!stale || refetched.current) return;
    // 첫 응답을 받은 바로 그 틱에 부르면 아직 닫히지 않은 같은 요청에 합쳐져(Apollo 중복 제거) 서버를 다시 부르지 않는다 → 다음 틱에
    const id = setTimeout(() => {
      refetched.current = true;
      void refetchMain().catch(() => undefined);
    }, 0);
    return () => clearTimeout(id);
  }, [stale, refetchMain]);

  const teamless = !viewer.hasTeam && main.data !== undefined && isNoTeamWeek(main.data.myWeek.live);
  // 화면에 보이는 기준 시각 — ② 카드 머리, 팀 없는 홈(C)은 활동 내역 카드가 알려 준다
  const [cardAsOf, setCardAsOf] = useState<string | null>(null);
  const { announcement } = useGrassLive({
    enabled: true,
    asOf: teamless ? cardAsOf : asOfLabel(main.data?.myWeek.grassUpdatedAt, clock.now),
  });

  const greeting = HOME_COPY.greeting(viewer.nickname);
  const greetingTeamless = HOME_COPY.greetingTeamless(viewer.nickname);
  return (
    <PageContainer>
      <QueryBoundary
        loading={main.loading}
        error={main.error}
        data={main.data}
        // 인사는 응답 뒤에 정해진다 — 뼈대 제목은 지금 소속으로 고른다
        skeleton={<HomeSkeleton title={viewer.hasTeam ? greeting : greetingTeamless} />}
        onRetry={() => void main.refetch().catch(() => undefined)}
      >
        {(data) =>
          teamless ? (
            // C (myWeek · myWarnings는 받고 쓰지 않는다)
            <>
              <PageTitle title={greetingTeamless} />
              <TeamlessCard />
              <InvitationNotice count={viewer.pendingInvitationCount} />
              <ActivityCard standalone ruleNoticeId={data.grassRuleNotice?.id ?? null} onAsOf={setCardAsOf} className={s.activity} />
              <NoticePreview {...noticeProps} />
            </>
          ) : (
            <>
              <PageTitle title={greeting} />
              <Dashboard data={data} invitationCount={viewer.pendingInvitationCount} />
              {viewer.hasTeam ? null : <TeamLostCard live={data.myWeek.live} />}
              <ActivityCard className={s.activity} />
              <NoticePreview {...noticeProps} />
            </>
          )
        }
      </QueryBoundary>
      {/* 저절로 새로 받은 값은 들어온 뒤 첫 번만 읽는다 (흐름문구 43-7) */}
      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </PageContainer>
  );
}

function Dashboard({ data, invitationCount }: { data: HomeQueryQuery; invitationCount: number }) {
  const week = data.myWeek;
  const state = data.myWarnings.state;
  // ⑥ 이용 정지 주 → E-39 → E-32 → E-36 → E-46 중 1개 (E-40은 ④ 안) — 인사 바로 아래, 위 묶음 위 24 (16-2 P7)
  const banner = pickHomeBanner({
    grassStatus: week.grassStatus,
    skipReason: week.live?.skipReason ?? null,
    liveStatus: week.live?.status ?? null,
    privateContributionSuspected: week.privateContributionSuspected,
  });
  // 위 묶음(시각규격 16-11 B안): 1024 이상 이번 주 카드 | 오른쪽 단(경고 카드 → 16 → 초대) 2 : 1,
  // 768~1023 이번 주 카드 아래 경고 | 초대 나란히(초대가 없으면 경고 카드만 전체 폭), 767 이하 한 단
  const solo = invitationCount <= 0;
  return (
    <>
      {banner ? <StatusBanner banner={banner} ruleNoticeId={data.grassRuleNotice?.id ?? null} /> : null}
      <div className={s.top}>
        <WeekProgress week={week} />
        <div className={solo ? `${s.side} ${s.sideSolo}` : s.side}>
          <WarningSummary state={state} weeksUntilDeduction={state.weeksUntilDeduction} />
          <InvitationNotice count={invitationCount} />
        </div>
      </div>
    </>
  );
}
