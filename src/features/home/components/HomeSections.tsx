import { Fragment, type ReactNode } from 'react';
import { bannerSentences, GRASS_TODAY_NOTE_SENTENCES, type HomeBanner } from '@/domain/banner';
import { deductionText, liveProgressSentences } from '@/domain/weekly';
import type { HomeNoticesQueryQuery, HomeQueryQuery } from '@/gql/graphql';
import { TEAMLESS_COPY, TeamLostBody, TeamlessActions, TeamlessBody } from '@/features/teams/components/Teamless';
import { TEAM_LOST_COPY } from '@/features/teams/lib';
import { GrassRefreshButton } from '@/features/grass/GrassRefreshButton';
import { useClock } from '@/session';
import { asOfLabel, formatDotDate, formatWeekRange } from '@/shared/lib/format';
import { paths } from '@/shared/lib/paths';
import {
  BigStat,
  Button,
  Card,
  CardSkeleton,
  EmptyState,
  Foot,
  Icon,
  InfoBox,
  LinkButton,
  ListSkeleton,
  PageTitle,
  RowItem,
  RowList,
  SectionHeader,
  StatusBadge,
  VisuallyHidden,
  WarningGauge,
  WeekStrip,
} from '@/shared/ui';
import { HOME_COPY } from '../copy';
import s from '../home.module.css';

type Week = HomeQueryQuery['myWeek'];
type WarningState = HomeQueryQuery['myWarnings']['state'];

/**
 * 문장 단위 줄바꿈 (시각규격 16-6): 문장마다 inline-block — 넓으면 한 줄로 잇고, 넘치면 문장째 다음 줄로 간다.
 * 문장 사이 띄어쓰기는 글자로 남겨 화면 읽기 · 복사 글자가 원래 문장과 같다
 */
function Sentences({ items }: { items: readonly string[] }) {
  return items.map((t, i) => (
    <Fragment key={t}>
      {i > 0 ? ' ' : null}
      <span className={s.sent}>{t}</span>
    </Fragment>
  ));
}

/** 카드 머리 (시각규격 16-11 ②): 제목 + 기간 · 오른쪽 묶음(기준 시각 + [새로고침] / [자세히]). 높이 32 — 두 카드 제목이 같은 y에 선다 */
function CardHead({ id, title, range, right }: { id: string; title: string; range?: string; right?: ReactNode }) {
  return (
    <div className={s.head}>
      <h2 className={s.cardTitle} id={id}>
        {title}
      </h2>
      {range ? <span className={s.range}>{range}</span> : null}
      {right ? <div className={s.meta}>{right}</div> : null}
    </div>
  );
}

/**
 * 바닥 줄 — 위 20 · 1px --line-2 · 아래 14 (시각규격 16-11 ②). 이번 주 카드는 반영 안내, 경고 카드는 다음 차감 문장.
 * 초대가 없으면 경고 카드가 왼쪽 카드 높이까지 늘어 두 바닥 선이 같은 y에 선다(④ Q1)
 */
function CardFoot({ children }: { children: ReactNode }) {
  return (
    <div className={s.cardFoot}>
      <Foot>{children}</Foot>
    </div>
  );
}

/**
 * ② 이번 주 진행 카드 (시각규격 16-11 B안). 결론(③)이 맨 위 → 숫자 둘 + 7칸 → 바닥 반영 안내.
 * 기준 시각 · 잔디 [새로고침]은 카드 머리 오른쪽(14절 §3 → 16-11 ⑥, 사용자 결정 2026-12-14). E-08(아이디 변경)에는 버튼이 없다(흐름문구 27-2).
 * 다음 차감 문장(E-41)은 경고 카드 바닥으로 옮겼다(16-11 ②, 흐름문구 33 W1).
 * 면제 주에는 결론 '이번 주는 면제예요.'를 쓰지 않는다 — ⑥ E-46 배너가 대신 말한다. 첫 주(EXCLUDED → null, 배너만)와 같은 규칙
 * (흐름문구 33 W9 = A, PM 판단 P-H1 2026-12-14). 주간 활동 '이번 주 판정' 카드의 결론은 판정 결과 자리라 그대로 둔다
 */
export function WeekProgress({ week }: { week: Week }) {
  const clock = useClock();
  const asOf = asOfLabel(week.grassUpdatedAt, clock.now);
  const progress = week.live?.status === 'EXEMPT' ? null : liveProgressSentences(week.live);
  const refresh = week.grassStatus !== 'IDENTITY_MISMATCH';
  return (
    <Card as="section" className={s.weekCard} aria-labelledby="home-progress-title">
      <CardHead
        id="home-progress-title"
        title="이번 주 진행"
        range={formatWeekRange(week.weekStart)}
        right={
          asOf || refresh ? (
            <>
              {asOf ? <span className={s.asOf}>{asOf}</span> : null}
              {refresh ? <GrassRefreshButton /> : null}
            </>
          ) : undefined
        }
      />
      {progress ? (
        <p className={s.concl}>
          <Sentences items={progress} />
        </p>
      ) : null}
      <NextAction week={week} />
      <div className={s.weekBody}>
        <div className={s.stats}>
          <BigStat label="인증일" value={week.verifiedDays ?? '—'} unit="/ 3일" />
          <BigStat label="기록글" value={week.recordCount ?? '—'} unit="/ 1개" check={week.live?.recordsNeeded === 0} />
        </div>
        <div className={s.strip}>
          {/* 범례 네 개 — '남은 날'은 오늘 뒤 점선 칸이 모양만으로 읽혀 홈에서는 뺀다 (16-2 · 16-11 ⑥) */}
          <WeekStrip days={week.days} size={46} legend legendFuture={false} className={s.weekStrip} />
        </div>
      </div>
      {/* 반영 안내 — 잔디 정상일 때만 (FAILED · IDENTITY_MISMATCH는 E-32 · E-08 배너가 이미 있다, H-01) */}
      {week.grassStatus === 'OK' ? (
        <CardFoot>
          <Sentences items={GRASS_TODAY_NOTE_SENTENCES} />
        </CardFoot>
      ) : null}
    </Card>
  );
}

/**
 * 이번 주 다음 할 일 버튼 — 이번 주 카드 안의 채운 초록은 이것 하나다 (폰 레스토프 효과). 팀을 잃은 주에는 ⑨' [팀 만들기]도 채움이라
 * 헤더 [글쓰기]까지 셋이 된다 — 서로 다른 동작이고 자리가 떨어져 있어 그대로 둔다 (시각규격 10-8 §1-3).
 * 기록글이 모자랄 때만 나타나 결론 바로 아래 12에 붙는다 (근접성, 16-2). 모바일에서는 한 줄 전폭 52px (피츠).
 * 통과 조건을 이미 채웠거나 면제 · 제외 주에는 그리지 않는다.
 */
function NextAction({ week }: { week: Week }) {
  const live = week.live;
  if (!live || live.status !== 'NOT_YET' || live.recordsNeeded <= 0) return null;
  return (
    <div className={s.next}>
      <LinkButton to={paths.postNew({ type: 'devlog' })} size="lg" icon="pencil" className={s.nextBtn}>
        기록글 쓰기
      </LinkButton>
    </div>
  );
}

/** 판정 보류 중: 숫자 대신 '확인 중' 배지 + 안내 (M-05와 같은 표기) */
function HoldNotice({ items }: { items: readonly string[] }) {
  return (
    <div>
      <StatusBadge kind="judgment" status="HOLD" context="member" />
      <p className={s.noWarning}>
        <Sentences items={items} />
      </p>
    </div>
  );
}

/**
 * '더 보기' 버튼 — Button outline xs, [새로고침]과 같은 크기 (시각규격 16-11 ①). 767 이하 누름 44는 xs `::after`.
 * 같은 화면에 [자세히]가 둘이라 보이는 글자 뒤에 숨김 글자로 이름을 나눈다 — aria-label을 쓰지 않는다(흐름문구 33 W4, 18절 M9-2 규칙 1).
 * 다른 화면으로 가므로 역할은 링크다
 */
function MoreLink({ to, label, srSuffix }: { to: string; label: string; srSuffix?: string }) {
  return (
    <LinkButton to={to} variant="outline" size="xs" className={s.more}>
      {label}
      {srSuffix ? <VisuallyHidden>{srSuffix}</VisuallyHidden> : null}
    </LinkButton>
  );
}

/**
 * ④ 내 경고 카드 — 사람 단위 누적. 숫자는 md 26 그대로(시각규격 2절, 16-11에서 바꾸지 않음).
 * column flex: 남는 높이는 숫자 아래에서 늘고, 다음 차감 문장(E-41)은 카드 바닥 줄(16-11 ②).
 * 벌칙 대상은 서버 플래그로 보고 E-40을 숫자 아래에 쓴다
 */
export function WarningSummary({ state, weeksUntilDeduction }: { state: WarningState; weeksUntilDeduction: number | null }) {
  const deduction = deductionText(weeksUntilDeduction);
  return (
    <Card as="section" className={s.warnCard} aria-labelledby="home-warning-title">
      <CardHead id="home-warning-title" title="내 경고" right={<MoreLink to={paths.warnings()} label="자세히" srSuffix=", 내 경고" />} />
      <div className={s.warnBody}>
        {state.isOnHold ? (
          <HoldNotice items={HOME_COPY.onHold} />
        ) : (
          // 0회도 숫자 · 게이지 — 내 경고 · 프로필과 같은 모양 · 같은 단위 '/ 3회' (QA 2-4)
          <>
            <BigStat label={<VisuallyHidden>누적 경고</VisuallyHidden>} value={state.activeCount} unit="/ 3회" size="md" />
            <div className={s.warnGauge}>
              <WarningGauge count={state.activeCount} />
            </div>
            {state.activeCount === 0 ? <p className={s.warnNote}>{HOME_COPY.noWarning}</p> : null}
          </>
        )}
        {state.isPenaltyTarget ? (
          <div className={s.penalty}>
            <StatusBadge kind="penalty" />
            <p className={s.penaltyText}>
              <Sentences items={HOME_COPY.penalty} />
            </p>
          </div>
        ) : null}
      </div>
      {deduction ? (
        <CardFoot>
          <Sentences items={[deduction]} />
        </CardFoot>
      ) : null}
    </Card>
  );
}

/** ⑤ 받은 초대 — 0건이면 영역째 그리지 않는다. 팀 있음은 경고 카드 아래 16(768~1023은 옆), 팀 없음은 안내 카드 아래 16 */
export function InvitationNotice({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <div className={s.invite}>
      <InfoBox
        tone="blue"
        icon="users"
        action={
          <LinkButton to={paths.invitations()} variant="outline" size="sm">
            보러 가기
          </LinkButton>
        }
      >
        <strong>{`받은 초대 ${count}건`}</strong>
      </InfoBox>
    </div>
  );
}

/** ⑥ 상태 배너 1개 (pickHomeBanner가 고른 것) — 인사 바로 아래, 숫자보다 먼저 (16-2 P7). E-39만 [설정 방법] → 잔디 인정 규칙 공지 */
export function StatusBanner({ banner, ruleNoticeId }: { banner: HomeBanner; ruleNoticeId: string | null }) {
  const action =
    banner.key === 'privateContribution' ? (
      <LinkButton to={ruleNoticeId ? paths.notice(ruleNoticeId) : paths.notices()} variant="outline" size="sm">
        설정 방법
      </LinkButton>
    ) : undefined;
  return (
    <div className={s.banner}>
      <InfoBox tone={banner.tone} icon={banner.tone === 'blue' ? 'info' : 'alert'} action={action} role="status">
        <Sentences items={bannerSentences(banner)} />
      </InfoBox>
    </div>
  );
}

/**
 * ⑨ 팀 미소속 (5-2-7) — ②③④ 대신. 가로로 줄인 안내 카드(시각규격 16-4 · 16-11 ④ (나), 사용자 결정 2026-12-14):
 * 아이콘 · 글 · 버튼 한 줄, 767 이하 아이콘을 숨기고 글 → 버튼 세로. 글자 · 버튼 · 순서는 주간 활동 ④와 같은 조각(TEAMLESS_COPY · 32절)
 */
export function TeamlessCard() {
  return (
    <div className={s.teamless}>
      <Card as="section" aria-label="팀 참가 안내">
        <div className={s.tlCard}>
          <span className={s.tlIcon} aria-hidden="true">
            <Icon name="users" size={26} />
          </span>
          <div className={s.tlText}>
            <p className={s.tlTitle}>{TEAMLESS_COPY.title}</p>
            <TeamlessBody className={s.tlBody} />
          </div>
          <div className={s.tlActions}>
            <TeamlessActions />
          </div>
        </div>
      </Card>
    </div>
  );
}

/**
 * ⑨' 팀 잃음 (Q-04 조합 B, 19-3) — 이번 주는 판정하지만 지금 팀이 없을 때. ②③④⑤⑥은 팀 있음 그대로 두고 위 묶음 아래 16 · ⑦ 위에 둔다.
 * 모양은 지금 안내 카드 그대로(16-2 경우 표). 읽기 이름은 ⑨와 같다. 글자는 주간 활동 ④ 아래쪽 조각과 같은 TEAM_LOST_COPY
 */
export function TeamLostCard({ live }: { live: Week['live'] }) {
  return (
    <div className={s.teamLost}>
      <Card as="section" aria-label="팀 참가 안내">
        <EmptyState icon="users" title={TEAM_LOST_COPY.title} body={<TeamLostBody live={live} />} action={<TeamlessActions />} />
      </Card>
    </div>
  );
}

/** 영역 하나만 실패했을 때 — 화면 전체를 바꾸지 않는다 */
function SectionError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <InfoBox
      tone="mute"
      icon="alert"
      role="alert"
      action={
        <Button variant="outline" size="sm" icon="refresh" onClick={onRetry}>
          다시 시도
        </Button>
      }
    >
      {message}
    </InfoBox>
  );
}

type NoticeProps = { data: HomeNoticesQueryQuery | undefined; loading: boolean; error: unknown; onRetry: () => void };

/** ⑦ 공지 3건(고정 공지 📌 먼저 — 서버 순서) + ⑧ 전체보기. 따로 불러서 실패해도 이 영역만 바뀐다 */
export function NoticePreview({ data, loading, error, onRetry }: NoticeProps) {
  let body: ReactNode = null;
  if (data) {
    // 캐시에 더 긴 목록이 있어도 3건만 (CM-01 ⑦)
    const nodes = data.notices.nodes.slice(0, 3);
    body =
      nodes.length > 0 ? (
        <RowList ariaLabel="최근 공지">
          {nodes.map((n) => (
            <RowItem
              key={n.id}
              to={paths.notice(n.id)}
              right={<time dateTime={n.createdAt}>{formatDotDate(n.createdAt)}</time>}
            >
              <span className={s.pin} aria-hidden={n.isPinned ? undefined : true}>
                {n.isPinned ? (
                  <>
                    <Icon name="pin" size={15} />
                    <VisuallyHidden>고정 공지</VisuallyHidden>
                  </>
                ) : null}
              </span>
              <span className={`${s.noticeTitle} ${n.isPinned ? s.pinned : ''}`}>{n.title}</span>
            </RowItem>
          ))}
        </RowList>
      ) : (
        <p className={s.empty}>{HOME_COPY.noNotices}</p>
      );
  } else if (loading) {
    body = <ListSkeleton rows={3} />;
  } else if (error) {
    body = <SectionError message={HOME_COPY.noticesFailed} onRetry={onRetry} />;
  }
  return (
    <section className={s.notices} aria-labelledby="home-notices-title">
      {/* [전체보기]는 화면에 하나라 숨김 글자를 붙이지 않는다(흐름문구 33 W4) */}
      <SectionHeader id="home-notices-title" title="공지" right={<MoreLink to={paths.notices()} label="전체보기" />} />
      {body}
    </section>
  );
}

/** 첫 로딩 — ②④⑦ 스켈레톤(E-54). 인사 문구는 세션 값이라 바로 그린다. 자리는 B안 2 : 1 그대로 */
export function HomeSkeleton({ title }: { title: string }) {
  return (
    <>
      <PageTitle title={title} />
      <div className={s.top}>
        <CardSkeleton height={220} />
        <div className={`${s.side} ${s.sideSolo}`}>
          <CardSkeleton height={220} />
        </div>
      </div>
      <div className={s.notices}>
        <ListSkeleton rows={3} />
      </div>
    </>
  );
}
