import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@apollo/client/react';
import { useNavigate, useSearchParams } from 'react-router';
import { GRASS_TODAY_NOTE_SENTENCES } from '@/domain/banner';
import { useGrassLive } from '@/features/grass/useGrassLive';
import { Sentences } from '@/features/Sentences';
import { isNoTeamWeek } from '@/features/teams/lib';
import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { useClock, useViewer } from '@/session';
import { usePagedList } from '@/shared/api';
import { asOfLabel, formatWeekLabel } from '@/shared/lib/format';
import { addDays, INPUT_DATE_MIN } from '@/shared/lib/kst';
import { parseWeekParam, paths } from '@/shared/lib/paths';
import {
  Card,
  createNumberMemory,
  Foot,
  Hold,
  IconButton,
  PageContainer,
  PageTitle,
  QueryBoundary,
  SectionHeader,
  Skeleton,
  StatusBadge,
  TableSkeleton,
  WeekStrip,
  type StripDay,
} from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import { WeeklyHistoryQuery, WeeklyQuery } from '../api';
import { JudgmentHistory } from '../components/JudgmentHistory';
import { WeekDetail, type JudgeMemory } from '../components/WeekDetail';
import { WEEKLY_COPY } from '../copy';
import s from '../activity.module.css';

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
  });

  const goTo = (w: string) => void navigate(w >= thisWeek ? paths.weekly() : paths.weekly(w));
  // 주차를 옮기는 중에는 이전 주 데이터를 다른 주 라벨 아래 보여 주지 않는다
  const current = week.data?.myWeek.weekStart === weekStart ? week.data : undefined;

  // ④의 숫자는 주를 옮길 때 앞 주에 보이던 값에서 굴러간다. 처음 받는 주는 뼈대를 거치므로 여기서 기억한다 (시각규격 39절 3항)
  const [judgeMemory] = useState((): JudgeMemory => ({ days: createNumberMemory(), records: createNumberMemory() }));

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
        skeleton={<WeekSkeleton thisWeek={isThisWeek} weekStart={weekStart} today={clock.today} />}
        onRetry={() => void week.refetch().catch(() => undefined)}
      >
        {(d) => <WeekDetail week={d.myWeek} ruleNoticeId={d.grassRuleNotice?.id ?? null} memory={judgeMemory} />}
      </QueryBoundary>

      <JudgmentHistory list={history} />
      {/* 저절로 새로 받은 값은 들어온 뒤 첫 번만 읽는다 (흐름문구 43-7) */}
      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </PageContainer>
  );
}

/**
 * ②와 ④가 놓일 자리 — 받은 뒤와 같은 자리 (시각규격 8절 C-8 · 39절 4항). 글자가 정하는 높이는 실제 부품을 숨겨 잡는다.
 * 제목 · 7칸 줄 · 각주는 늘 있다. 이번 주에만 있는 것은 제목 옆의 배지 · 기준 시각, 첫째 각주, ④의 문장 두 줄이다.
 * 받아야 아는 것은 두지 않는다: 배너, 잔디를 못 불러온 주의 안내와 빠지는 각주, 767 이하에서 카드로 펴지는 날 수(통과 기준 3일로 둔다).
 * 읽기에서는 표 뼈대가 '불러오는 중이에요.'를 한 번 말하고 나머지는 숨긴다
 */
function WeekSkeleton({ thisWeek, weekStart, today }: { thisWeek: boolean; weekStart: string; today: string }) {
  const days: StripDay[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(weekStart, i);
    return { date, hasRecord: false, verified: false, isToday: date === today, isFuture: date > today };
  });
  const passed = days.filter((d) => !d.isFuture).length;
  const stat = (
    <div>
      <div className={cx(s.skLine, s.skName)}>
        <Skeleton width={88} height={13} />
      </div>
      <Skeleton width={64} height={26} />
    </div>
  );
  return (
    <div className={s.layout}>
      <div className={s.days}>
        <div aria-hidden="true">
          <SectionHeader
            title={WEEKLY_COPY.daysTitle}
            right={
              thisWeek ? (
                <span className={cx(s.headRight, s.hold)}>
                  <StatusBadge kind="progress" />
                  <span>오늘 오전 6시 기준</span>
                </span>
              ) : undefined
            }
          />
          <div className={cx(s.strip, s.skStrip)}>
            <div className={s.hold}>
              <WeekStrip days={days} size={54} />
            </div>
            <div className={s.skCells}>
              {days.map((d) => (
                <span key={d.date}>
                  <Skeleton height="100%" />
                </span>
              ))}
            </div>
            <div className={s.skLegend}>
              <Skeleton width={220} height={12} />
            </div>
          </div>
        </div>
        <TableSkeleton rows={7} cols={5} card={['text', 'text', 'text', 'badge']} folded={7 - Math.min(3, passed)} />
        <div aria-hidden="true">
          {thisWeek ? (
            <Hold width={260} height={12}>
              <Foot>
                <Sentences items={GRASS_TODAY_NOTE_SENTENCES} />
              </Foot>
            </Hold>
          ) : null}
          <Hold width={260} height={12}>
            <Foot>
              <Sentences items={WEEKLY_COPY.countRule} />
            </Foot>
          </Hold>
        </div>
      </div>
      <Card className={s.judge} aria-hidden="true">
        <div className={s.cardHead}>
          <Skeleton width={96} height={16} />
        </div>
        <div className={s.judgeStats}>
          {stat}
          {stat}
        </div>
        {thisWeek ? (
          <>
            <div className={cx(s.message, s.skLine)}>
              <Skeleton width="80%" />
            </div>
            <div className={cx(s.subMessage, s.skLine)}>
              <Skeleton width="60%" height={12} />
            </div>
          </>
        ) : null}
      </Card>
    </div>
  );
}
