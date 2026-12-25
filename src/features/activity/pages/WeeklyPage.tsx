import { useEffect, useRef } from 'react';
import { useQuery } from '@apollo/client/react';
import { useNavigate, useSearchParams } from 'react-router';
import { useGrassLive } from '@/features/grass/useGrassLive';
import { isNoTeamWeek } from '@/features/teams/lib';
import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { useClock, useViewer } from '@/session';
import { usePagedList } from '@/shared/api';
import { asOfLabel, formatWeekLabel } from '@/shared/lib/format';
import { addDays, INPUT_DATE_MIN } from '@/shared/lib/kst';
import { parseWeekParam, paths } from '@/shared/lib/paths';
import { CardSkeleton, IconButton, PageContainer, PageTitle, QueryBoundary, TableSkeleton } from '@/shared/ui';
import { WeeklyHistoryQuery, WeeklyQuery } from '../api';
import { JudgmentHistory } from '../components/JudgmentHistory';
import { WeekDetail } from '../components/WeekDetail';
import { WEEKLY_COPY } from '../copy';
import s from '../activity.module.css';

/** PR-01 ⑩과 같은 8주씩 */
const HISTORY_PAGE = 8;

/**
 * AC-01 내 주간 활동 · 판정 (화면설계서 5-1-21, 목업 W-06).
 * ① ?week=YYYY-MM-DD(월요일) — "이번 주"는 서버 clock으로 정하고 미래 주로는 가지 않는다.
 * 이번 주를 보는 동안 WeeklyQuery를 저절로 다시 받는다(흐름문구 43-4). 월요일이 되면 그 답의 clock이 새 이번 주로 옮긴다(43-15).
 * ②③④는 주차마다 다시 부르고, ⑤ 지난 판정은 주차와 무관해서 따로 부른다.
 */
export default function WeeklyPage() {
  useDocumentTitle(WEEKLY_COPY.title);
  const viewer = useViewer();
  const clock = useClock();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const requested = parseWeekParam(searchParams);
  const thisWeek = clock.currentWeekStart;
  const weekStart = requested && requested < thisWeek ? requested : thisWeek;
  const isThisWeek = weekStart === thisWeek;
  const prevWeek = addDays(weekStart, -7);
  // 서버는 2000-01-01 앞 날짜를 받지 않는다(화면설계서 5-2-8 날짜 입력) — 2000년 첫 주에서 ‹를 끈다(› 미래 주와 같은 방식)
  const isFirstWeek = prevWeek < INPUT_DATE_MIN;
  const hasParam = searchParams.has('week');

  // 잘못된 값 · 이번 주 · 미래 주는 주소를 /weekly로 정리한다
  useEffect(() => {
    if (hasParam && isThisWeek) void navigate(paths.weekly(), { replace: true });
  }, [hasParam, isThisWeek, navigate]);

  const week = useQuery(WeeklyQuery, { variables: { weekStart } });
  const history = usePagedList(WeeklyHistoryQuery, {
    variables: { memberId: viewer.memberId },
    select: (d) => d.member?.judgmentHistory,
    pageSize: HISTORY_PAGE,
  });

  const goTo = (w: string) => void navigate(w >= thisWeek ? paths.weekly() : paths.weekly(w));
  // 주차를 옮기는 중에는 이전 주 데이터를 다른 주 라벨 아래 보여 주지 않는다
  const current = week.data?.myWeek.weekStart === weekStart ? week.data : undefined;

  const { announcement } = useGrassLive({
    enabled: isThisWeek,
    asOf: isThisWeek ? asOfLabel(current?.myWeek.grassUpdatedAt, clock.now) : null,
  });

  // Q-04 D: 팀이 있는데 이번 주가 '팀 없음' — 참가 전 캐시가 남은 경우뿐이라 한 번만 서버에서 다시 받는다(19-5)
  const stale = viewer.hasTeam && !!current?.myWeek.isCurrentWeek && isNoTeamWeek(current.myWeek.live);
  const refetchWeek = week.refetch;
  const refetched = useRef(false);
  useEffect(() => {
    if (!stale || refetched.current) return;
    // 첫 응답을 받은 바로 그 틱에 부르면 아직 닫히지 않은 같은 요청에 합쳐져(Apollo 중복 제거) 서버를 다시 부르지 않는다 → 다음 틱에
    const id = setTimeout(() => {
      refetched.current = true;
      void refetchWeek().catch(() => undefined);
    }, 0);
    return () => clearTimeout(id);
  }, [stale, refetchWeek]);

  return (
    <PageContainer>
      <PageTitle title={WEEKLY_COPY.title} sub={WEEKLY_COPY.sub} />

      <nav className={s.weekNav} aria-label="주차 이동">
        <IconButton label={WEEKLY_COPY.prevWeek} icon="chevL" disabled={isFirstWeek} onClick={() => goTo(prevWeek)} />
        <p className={s.weekLabel} aria-live="polite">
          {formatWeekLabel(weekStart)}
        </p>
        <IconButton
          label={WEEKLY_COPY.nextWeek}
          icon="chevR"
          disabled={isThisWeek}
          onClick={() => goTo(addDays(weekStart, 7))}
        />
      </nav>

      <QueryBoundary
        loading={week.loading || (!!week.data && !current)}
        error={week.error}
        data={current}
        skeleton={<WeekSkeleton />}
        onRetry={() => void week.refetch().catch(() => undefined)}
      >
        {(d) => <WeekDetail week={d.myWeek} ruleNoticeId={d.grassRuleNotice?.id ?? null} />}
      </QueryBoundary>

      <JudgmentHistory list={history} />
      {/* 저절로 새로 받은 값은 들어온 뒤 첫 번만 읽는다 (흐름문구 43-7) */}
      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </PageContainer>
  );
}

function WeekSkeleton() {
  return (
    <div className={s.layout}>
      <TableSkeleton rows={7} cols={5} />
      <CardSkeleton height={200} />
    </div>
  );
}
