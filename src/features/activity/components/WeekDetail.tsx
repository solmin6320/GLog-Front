import { useLayoutEffect } from 'react';
import { bannerSentences, GRASS_TODAY_NOTE_SENTENCES, pickHomeBanner } from '@/domain/banner';
import { isConclusionUnknown, liveProgressText } from '@/domain/weekly';
import type { WeeklyQueryQuery } from '@/gql/graphql';
import { Sentences } from '@/features/Sentences';
import { useClock, useViewer } from '@/session';
import { asOfLabel, formatMDW } from '@/shared/lib/format';
import { paths } from '@/shared/lib/paths';
import {
  BigStat,
  Card,
  DataTable,
  Foot,
  InfoBox,
  LinkButton,
  Pill,
  SectionHeader,
  StatusBadge,
  WeekStrip,
  type Column,
  type NumberMemory,
  type StripDay,
} from '@/shared/ui';
import { TEAMLESS_COPY, TeamLostBody, TeamlessActions, TeamlessBody, TeamlessFoot } from '@/features/teams/components/Teamless';
import { isNoTeamWeek, TEAM_LOST_COPY } from '@/features/teams/lib';
import { WEEKLY_COPY } from '../copy';
import s from '../activity.module.css';

type Week = WeeklyQueryQuery['myWeek'];
type Day = Week['days'][number];

/**
 * 지난 주 잔디는 판정 때 저장한 있음/없음뿐이라 단계가 없다(B-03) → 단색으로 칠한다(M-17).
 * WeekStrip의 fallbackLevel은 grassCount > 0일 때만 쓰여서, 단계를 직접 채워 넘긴다(보고: StripDay에 hasGrass 필요).
 */
const PAST_GRASS_LEVEL = 3;

/** 잔디를 모르는 지난 날(못 불러옴 · 캐시 범위 밖). 미래 날은 따로 그린다 */
const grassUnknown = (d: Day) => d.hasGrass === null && !d.isFuture;

function toStripDays(days: Day[]): StripDay[] {
  return days.map((d) => ({ ...d, grassLevel: d.grassLevel ?? (d.hasGrass ? PAST_GRASS_LEVEL : null) }));
}

/** 내역 칸 — 이번 주는 개수, 지난 주는 있음/없음만 */
function dayDetail(d: Day): string {
  const parts: string[] = [];
  if (grassUnknown(d) && !d.hasRecord) return d.isToday ? `${WEEKLY_COPY.today} · ${WEEKLY_COPY.grassUnknown}` : WEEKLY_COPY.grassUnknown;
  if (d.grassCount != null) {
    if (d.grassCount > 0) parts.push(`기여 ${d.grassCount}회`);
  } else if (d.hasGrass) parts.push('잔디');
  if (d.recordCount != null) {
    if (d.recordCount > 0) parts.push(`기록글 ${d.recordCount}개`);
  } else if (d.hasRecord) parts.push('기록글');
  if (parts.length === 0) return d.isToday ? WEEKLY_COPY.today : WEEKLY_COPY.noActivity;
  const text = parts.join(' + ');
  return d.isToday ? `${WEEKLY_COPY.today} · ${text}` : text;
}

function GrassCell({ d }: { d: Day }) {
  if (grassUnknown(d)) return <span className={s.unknown}>{WEEKLY_COPY.grassUnknownCell}</span>;
  if (d.grassCount != null && d.grassCount > 0) {
    const level = Math.max(1, Math.min(4, d.grassLevel ?? PAST_GRASS_LEVEL));
    return (
      <span className={s.grass}>
        <span className={s.squares} aria-hidden="true">
          {Array.from({ length: Math.min(d.grassCount, 4) }, (_, i) => (
            <i key={i} style={{ background: `var(--h${level})` }} />
          ))}
        </span>
        <span className={s.grassCount}>{`${d.grassCount}회`}</span>
      </span>
    );
  }
  if (d.grassCount == null && d.hasGrass) {
    return (
      <span className={s.grass}>
        <span className={s.squares} aria-hidden="true">
          <i style={{ background: `var(--h${PAST_GRASS_LEVEL})` }} />
        </span>
        <span className={s.grassCount}>있음</span>
      </span>
    );
  }
  return <span className={s.dash}>—</span>;
}

function RecordCell({ d }: { d: Day }) {
  if (d.recordCount != null && d.recordCount > 0) return <StatusBadge kind="record" count={d.recordCount} />;
  if (d.recordCount == null && d.hasRecord) return <StatusBadge kind="record" />;
  return <span className={s.dash}>—</span>;
}

/** ② 날짜별 표 — 미래 날짜는 안내 한 줄만 */
const DAY_COLUMNS: Column<Day>[] = [
  {
    key: 'date',
    header: '날짜',
    num: true,
    render: (d) => <span className={d.isFuture ? s.dateFuture : s.date}>{formatMDW(d.date)}</span>,
  },
  {
    key: 'grass',
    header: 'GitHub 잔디',
    num: true,
    render: (d) => (d.isFuture ? <span className={s.futureText}>{WEEKLY_COPY.future}</span> : <GrassCell d={d} />),
  },
  { key: 'record', header: '기록글', render: (d) => (d.isFuture ? null : <RecordCell d={d} />) },
  {
    key: 'verified',
    header: '인증',
    render: (d) => {
      if (d.isFuture) return null;
      // 잔디와 기록글이 둘 다 있어도 1일 (서버 verified). 기록글이 없고 잔디를 모르면 null → '—' (QA 1-5)
      if (d.verified == null) return <span className={s.dash}>—</span>;
      // 오늘 false는 확정이 아니다(오늘은 남아 있고, GitHub 기여는 조금 늦게 들어온다) → '아직', 같은 흐린 글자 (H-01)
      return d.verified ? (
        <Pill tone="ok" icon="check">
          인증됨
        </Pill>
      ) : (
        <span className={s.zero}>{d.isToday ? WEEKLY_COPY.todayNotYet : '안 됨'}</span>
      );
    },
  },
  { key: 'detail', header: '내역', render: (d) => (d.isFuture ? null : <span className={s.detail}>{dayDetail(d)}</span>) },
];

/** 좁은 화면에서 한 줄로 접는 날: 아직 안 온 날 · 활동이 하나도 없는 날 (값이 전부 "—"라 4줄이 필요 없다) */
function dayRowClass(d: Day): string | undefined {
  if (d.isFuture) return s.futureDay;
  const quiet = !(d.grassCount ?? 0) && !d.hasGrass && !(d.recordCount ?? 0) && !d.hasRecord && !d.verified;
  return quiet ? s.quietDay : undefined;
}

/** ④의 두 숫자를 마지막으로 보인 값 — 받는 동안 뼈대가 되어도 남는 WeeklyPage가 들고 있는다 (시각규격 38절 3항) */
export type JudgeMemory = { days: NumberMemory; records: NumberMemory };

/** 통과 기준 — 지난 주에는 live(남은 수)가 없어 초록 체크를 값으로 정한다 (흐름문구 50-2) */
const NEEDED = { days: 3, records: 1 };

/** ④의 두 숫자. 이번 주 · 지난 주가 같은 모양이다 */
function JudgeStats({
  days,
  records,
  checks,
  memory,
}: {
  days: number | null;
  records: number | null;
  checks: { days: boolean; records: boolean };
  memory: JudgeMemory;
}) {
  return (
    <div className={s.judgeStats}>
      <BigStat size="md" label="인증일 3일 이상" value={days ?? '—'} unit="/ 3일" check={checks.days} memory={memory.days} />
      <BigStat size="md" label="기록글 1개 이상" value={records ?? '—'} unit="/ 1개" check={checks.records} memory={memory.records} />
    </div>
  );
}

/**
 * ④ 이 주의 판정 — 지난 주 (흐름문구 50절 · 시각규격 39절). '지난 판정' 표의 한 줄과 늘 같은 내용이다.
 * 판정이 있는 주는 judgment의 숫자를 쓴다: week의 숫자는 면제 · 제외 · 보류 주에도 다시 센 값이라 표('—')와 달라진다.
 */
function PastWeekCard({ week, memory }: { week: Week; memory: JudgeMemory }) {
  const { judgment } = week;
  const { verifiedDays, recordCount } = judgment ?? week;
  return (
    <Card as="section" className={s.judge} aria-labelledby="weekly-judge-title">
      <div className={s.cardHead}>
        <h2 id="weekly-judge-title" className={s.cardTitle}>
          {WEEKLY_COPY.judgePastWeek}
        </h2>
        {judgment ? <StatusBadge kind="judgment" status={judgment.status} skipReason={judgment.skipReason} context="member" /> : null}
      </div>
      <JudgeStats
        days={verifiedDays}
        records={recordCount}
        checks={{ days: (verifiedDays ?? 0) >= NEEDED.days, records: (recordCount ?? 0) >= NEEDED.records }}
        memory={memory}
      />
      {judgment ? null : <p className={s.message}>{WEEKLY_COPY.noHistory}</p>}
    </Card>
  );
}

/**
 * ④ 이번 주 판정. 문구는 A2 2-4
 * Q-04 (19-2 · 19-3): 이번 주 내내 팀 없음(C)이면 팀 미소속 안내만, 이번 주에 마지막 팀을 잃었으면(B)
 * 숫자 · 진행 문장 아래에 홈 카드와 같은 팀 잃음 조각. 팀이 있는데 NO_TEAM(D, 옛 캐시)이면 숫자로 그린다(WeeklyPage가 다시 받는다).
 */
function ThisWeekCard({ week, memory }: { week: Week; memory: JudgeMemory }) {
  const { hasTeam } = useViewer();
  const live = week.live;
  const teamless = !hasTeam && isNoTeamWeek(live);
  const teamLost = !hasTeam && !teamless;
  // 팀 미소속 안내에는 숫자가 없다 → 여기서 지난 주로 가면 앞 값이 없어 구르지 않는다 (시각규격 39절 3항)
  useLayoutEffect(() => {
    if (!teamless) return;
    memory.days.set(null);
    memory.records.set(null);
  }, [teamless, memory]);
  let message: string | null = null;
  let sub: string | null = null;
  // 잔디를 몰라 인증일이 '—'인 주는 결론 · '월요일 오전 판정에서…' 둘 다 비운다 — 까닭은 위 배너가 말한다 (흐름문구 42-2)
  if (isConclusionUnknown(week)) {
    message = null;
  } else if (live?.status === 'CONDITION_MET') {
    message = WEEKLY_COPY.conditionMet;
    sub = WEEKLY_COPY.confirmMonday;
  } else if (live?.status === 'NOT_YET') {
    message = liveProgressText(live);
    sub = WEEKLY_COPY.confirmMonday;
  } else {
    message = liveProgressText(live);
  }
  return (
    <Card as="section" className={s.judge} aria-labelledby="weekly-judge-title">
      <div className={s.cardHead}>
        <h2 id="weekly-judge-title" className={s.cardTitle}>
          {WEEKLY_COPY.judgeThisWeek}
        </h2>
      </div>
      {teamless ? (
        <>
          <p className={s.message}>{TEAMLESS_COPY.title}</p>
          <TeamlessBody className={s.teamlessBody} />
          <div className={s.teamlessActions}>
            <TeamlessActions />
          </div>
          <TeamlessFoot />
        </>
      ) : (
        <>
          <JudgeStats
            days={week.verifiedDays}
            records={week.recordCount}
            checks={{ days: live?.verifiedDaysNeeded === 0, records: live?.recordsNeeded === 0 }}
            memory={memory}
          />
          {message ? <p className={s.message}>{message}</p> : null}
          {sub ? <p className={s.subMessage}>{sub}</p> : null}
          {teamLost ? (
            <div className={s.teamLost}>
              <p className={s.teamLostTitle}>{TEAM_LOST_COPY.title}</p>
              <TeamLostBody live={live} className={s.teamlessBody} />
              <div className={s.teamlessActions}>
                <TeamlessActions />
              </div>
            </div>
          ) : null}
        </>
      )}
    </Card>
  );
}

/** ②③④ + 이번 주 상태 배너(이용 정지 주 → E-39 → E-32 → E-36 → E-46, ② 위 — A2 7-4 제안) */
export function WeekDetail({ week, ruleNoticeId, memory }: { week: Week; ruleNoticeId: string | null; memory: JudgeMemory }) {
  const clock = useClock();
  const current = week.isCurrentWeek;
  const banner = current
    ? pickHomeBanner({
        grassStatus: week.grassStatus,
        skipReason: week.live?.skipReason ?? null,
        liveStatus: week.live?.status ?? null,
        privateContributionSuspected: week.privateContributionSuspected,
        // 주간 활동에는 잔디 [새로고침]이 없다(흐름문구 27-2: 홈 · 내 프로필 두 곳) — E-32는 '잠시 뒤에 다시 열어 보세요.'로 쓴다(38-18 ②)
        refreshButton: false,
      })
    : null;
  const asOf = current ? asOfLabel(week.grassUpdatedAt, clock.now) : null;
  // 반영 안내는 이번 주 · 잔디 정상일 때만 (지난 주에는 오늘이 없고, 못 불러온 주는 배너가 이미 있다 — H-01)
  const todayNote = current && week.grassStatus === 'OK';

  return (
    <>
      {banner ? (
        <div className={s.banner}>
          <InfoBox
            tone={banner.tone}
            icon={banner.tone === 'blue' ? 'info' : 'alert'}
            role="status"
            action={
              banner.key === 'privateContribution' ? (
                <LinkButton to={ruleNoticeId ? paths.notice(ruleNoticeId) : paths.notices()} variant="outline" size="sm">
                  설정 방법
                </LinkButton>
              ) : undefined
            }
          >
            {/* 홈 배너와 같은 곳에서 꺾이게 문장마다 감싼다 (시각규격 21절 · 동일성 ①) */}
            <Sentences items={bannerSentences(banner)} />
          </InfoBox>
        </div>
      ) : null}
      <div className={s.layout}>
        <section className={s.days} aria-labelledby="weekly-days-title">
          <SectionHeader
            id="weekly-days-title"
            title={WEEKLY_COPY.daysTitle}
            right={
              // 지난 주의 판정 배지는 ④ 카드 제목 옆에 있다 — 한 화면에 한 번만 (흐름문구 50-1)
              current ? (
                <span className={s.headRight}>
                  <StatusBadge kind="progress" />
                  {asOf ? <span>{asOf}</span> : null}
                </span>
              ) : undefined
            }
          />
          {!current && !week.judgment && week.grassStatus !== 'OK' ? (
            <div className={s.banner}>
              <InfoBox tone="mute" icon="info" role="status">
                <Sentences items={WEEKLY_COPY.grassUnknownWeek} />
              </InfoBox>
            </div>
          ) : null}
          <div className={s.strip}>
            <WeekStrip days={toStripDays(week.days)} size={54} fallbackLevel={PAST_GRASS_LEVEL} />
          </div>
          <DataTable
            caption={WEEKLY_COPY.daysTitle}
            columns={DAY_COLUMNS}
            rows={week.days}
            rowKey={(d) => d.date}
            rowClassName={dayRowClass}
          />
          {todayNote ? (
            <Foot>
              <Sentences items={GRASS_TODAY_NOTE_SENTENCES} />
            </Foot>
          ) : null}
          <Foot>
            <Sentences items={WEEKLY_COPY.countRule} />
          </Foot>
        </section>
        {/* 한 단(1023px 이하)에서는 CSS order로 표 위에 온다 — 결과가 날짜 7줄 아래에 묻히지 않게 */}
        {current ? <ThisWeekCard week={week} memory={memory} /> : <PastWeekCard week={week} memory={memory} />}
      </div>
    </>
  );
}
