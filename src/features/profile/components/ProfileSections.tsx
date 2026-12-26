import { useRef, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import type { ProfileHistoryQueryQuery, ProfileQueryQuery } from '@/gql/graphql';
import { GRASS_REFRESH_HINT, GRASS_RELOAD_DAILY } from '@/domain/banner';
import { FAIL_UNLOADED_NOTE, isUnloadedFail } from '@/domain/weekly';
import { ActivityCardSkeleton } from '@/features/activityLog/ActivityCard';
import { GrassRefreshButton } from '@/features/grass/GrassRefreshButton';
import { useClock, useSession } from '@/session';
import { Sentences } from '@/features/Sentences';
import type { PagedList } from '@/shared/api';
import { asOfLabel, formatMonthDay, formatStamp, formatWeekRange } from '@/shared/lib/format';
import { addDays, kstDateOf } from '@/shared/lib/kst';
import { paths } from '@/shared/lib/paths';
import {
  Avatar,
  BigStat,
  Button,
  Card,
  CategoryChip,
  DataTable,
  EmptyState,
  ExternalLinkButton,
  Foot,
  GrassHeatmap,
  Icon,
  InfoBox,
  LinkButton,
  LoadMore,
  RowItem,
  RowList,
  SectionHeader,
  Skeleton,
  StatusBadge,
  TableSkeleton,
  VisuallyHidden,
  WarningGauge,
  type Column,
} from '@/shared/ui';
import { PROFILE_COPY } from '../copy';
import s from '../profile.module.css';
import { ProfileInvite } from './ProfileInvite';

type Member = NonNullable<ProfileQueryQuery['member']>;
type TeamLabel = Member['warningState']['byCategory'][number]['label'];
type HistoryNode = NonNullable<ProfileHistoryQueryQuery['member']>['judgmentHistory']['nodes'][number];

/** ⑩ 한 번에 8주 (화면설계서 PR-01 ⑩ 제안) */
export const HISTORY_PAGE = 8;

/** 영역 하나만 실패했을 때 — 그 자리에 [다시 시도] (승격 후보: home · activity에도 같은 것이 있다) */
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

/**
 * ①~⑤ 사진 · 닉네임 · GitHub · [GitHub에서 바꾸기](본인) · [관리자 메뉴](본인 + 관리자).
 * 남의 프로필은 같은 자리에 [팀에 초대] · 대기 줄 (흐름문구 29-3, 시각규격 22-5).
 * 프로필 수정 화면은 없앴다(QA 2026-12-05 1-3). 이름 · 사진은 GitHub 계정 값이라 GitHub 설정으로 보낸다.
 */
export function ProfileHeader({ member, isOwn, isAdmin }: { member: Member; isOwn: boolean; isAdmin: boolean }) {
  const nameRef = useRef<HTMLHeadingElement>(null);
  return (
    <div className={s.head}>
      <Avatar name={member.nickname} imageUrl={member.profileImageUrl} size={88} />
      <div className={s.headMain}>
        <h1 ref={nameRef} className={s.name} tabIndex={isOwn ? undefined : -1}>{member.nickname}</h1>
        <a
          className={s.github}
          href={`https://github.com/${encodeURIComponent(member.githubLogin)}`}
          target="_blank"
          rel="noopener noreferrer"
        >
          {`@${member.githubLogin}`}
          <Icon name="ext" size={12} />
          <VisuallyHidden>GitHub 프로필, 새 탭에서 열려요</VisuallyHidden>
        </a>
        {isOwn ? (
          <OwnActions isAdmin={isAdmin} />
        ) : (
          <ProfileInvite key={member.id} member={member} options={member.inviteOptions} fallbackRef={nameRef} />
        )}
      </div>
    </div>
  );
}

/** 내 프로필 머리의 버튼 줄 + 안내 한 줄. 뼈대도 이것을 숨겨 두고 높이를 잡는다 — 버튼이 몇 줄로 꺾이는지는 폭마다 다르다 (8절 C-8) */
function OwnActions({ isAdmin }: { isAdmin: boolean }) {
  const { signOut } = useSession();
  // logout 뮤테이션이 끝나면 /login으로 바뀌므로 되돌리지 않는다
  const [signingOut, setSigningOut] = useState(false);
  return (
    <>
      <div className={s.actions}>
        <ExternalLinkButton href={PROFILE_COPY.editOnGithubUrl} variant="outline" size="sm">
          {PROFILE_COPY.editOnGithub}
        </ExternalLinkButton>
        {/* 관리자 메뉴 · 로그아웃은 보조 동작 — 테두리 없는 글자 버튼으로 무게를 낮춘다 */}
        {isAdmin ? (
          <LinkButton to={paths.admin()} variant="text" size="sm" icon="shield">
            {PROFILE_COPY.adminMenu}
          </LinkButton>
        ) : null}
        {/* 로그아웃은 여기 한 곳 — 헤더 · 드로어에서는 뺐다 (되돌릴 수 없는 동작이라 자주 쓰는 메뉴와 떨어뜨린다) */}
        <Button
          variant="text"
          size="sm"
          icon="logout"
          loading={signingOut}
          onClick={() => {
            setSigningOut(true);
            void signOut();
          }}
        >
          로그아웃
        </Button>
      </div>
      <Foot>
        <Sentences items={[PROFILE_COPY.githubSync]} />
      </Foot>
    </>
  );
}

/** ⑥ 활동 수 — [게시글 n] 링크는 U-02 확인 전까지 숨긴다(글자만) */
export function ActivityCounts({ member }: { member: Pick<Member, 'postCount' | 'commentCount'> }) {
  return (
    <dl className={s.counts}>
      <div>
        <dt>게시글</dt>
        <dd>{member.postCount}</dd>
      </div>
      <div>
        <dt>댓글</dt>
        <dd>{member.commentCount}</dd>
      </div>
    </dl>
  );
}

/** E-08 [다시 로그인] — 프로필 [로그아웃]과 같은 signOut 뒤 /login. 확인창 없음 (사용자 결정 Q2 2026-12-05). GitHub 구역도 쓴다(38-4) */
export function ReloginButton() {
  const { signOut } = useSession();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="outline"
      size="sm"
      loading={busy}
      onClick={() => {
        setBusy(true);
        void signOut().then(() => navigate(paths.login(), { replace: true }));
      }}
    >
      {PROFILE_COPY.relogin}
    </Button>
  );
}

/**
 * ⑦ GitHub 잔디 12개월 + 갱신 기준(M-15). E-32 빈 상태 · E-08 배너 · E-39 하단 안내(본인만).
 * 본인이고 E-08이 아니면 머리 오른쪽에 [기준 시각 · 8 · 새로고침] 묶음 (시각규격 14절 V2, 흐름문구 27-2).
 * 잔디를 못 불러왔을 때도 같은 자리의 [새로고침] 하나다 — 빈 상태 안 [다시 시도]는 없앴다(D1 = A)
 */
export function GrassSection({ member, isOwn, ruleNoticeId }: { member: Member; isOwn: boolean; ruleNoticeId: string | null }) {
  const clock = useClock();
  const grass = member.grassCalendar;
  const asOf = asOfLabel(grass.updatedAt, clock.now);
  const refreshable = isOwn && grass.status !== 'IDENTITY_MISMATCH';
  let body: ReactNode;
  if (grass.status === 'FAILED') {
    body = (
      <Card>
        <EmptyState
          title={PROFILE_COPY.grassFailed}
          // 남의 잔디는 캐시만 읽어 버튼이 없다 — '매일 아침' 그대로 (27-8)
          body={isOwn ? GRASS_REFRESH_HINT : `잔디는 ${GRASS_RELOAD_DAILY}`}
        />
      </Card>
    );
  } else if (grass.status === 'IDENTITY_MISMATCH') {
    // E-08 (QA 2026-12-05 1-4 · Q2): 본인만 안내 + [다시 로그인]. 남에게는 아이디 변경 사정을 드러내지 않고 제목만 (flow-copy 1-4 표)
    body = isOwn ? (
      <InfoBox tone="warn" icon="alert" role="status" action={<ReloginButton />}>
        {PROFILE_COPY.grassIdentity}
      </InfoBox>
    ) : (
      <Card>
        <EmptyState title={PROFILE_COPY.grassFailed} />
      </Card>
    );
  } else {
    body = (
      <Card>
        <p className={s.total}>
          {grassPeriodLabel(grass.from, kstDateOf(clock.now))} 기여 <strong>{grass.totalContributions.toLocaleString('ko-KR')}</strong>회
        </p>
        <GrassHeatmap days={grass.days} />
        {grass.updatedAt ? (
          <p className={s.stamp}>
            <Icon name="clock" size={14} />
            마지막 갱신 {formatStamp(grass.updatedAt)}
          </p>
        ) : null}
      </Card>
    );
  }
  return (
    <section className={s.section} aria-labelledby="profile-grass-title">
      <SectionHeader
        id="profile-grass-title"
        title="GitHub 잔디"
        right={
          refreshable ? (
            <span className={s.headRight}>
              {asOf ? <span>{asOf}</span> : null}
              <GrassRefreshButton />
            </span>
          ) : (
            (asOf ?? undefined)
          )
        }
      />
      {body}
      {isOwn && grass.privateContributionSuspected ? (
        <div className={s.note}>
          <InfoBox
            tone="warn"
            icon="info"
            action={
              <LinkButton to={ruleNoticeId ? paths.notice(ruleNoticeId) : paths.notices()} variant="outline" size="sm">
                설정 방법
              </LinkButton>
            }
          >
            {PROFILE_COPY.privateContribution}
          </InfoBox>
        </div>
      ) : null}
    </section>
  );
}

/** ⑨ 팀 표기 — 비공개 팀은 열람자와 무관하게 "비공개 팀"(서버가 이름을 빼서 준다) */
function labelText(label: TeamLabel): string {
  if (label.kind === 'PRIVATE') return PROFILE_COPY.privateTeam;
  if (label.kind === 'DELETED') return PROFILE_COPY.deletedTeam;
  return label.name ?? PROFILE_COPY.deletedTeam;
}

/**
 * 총 기여 줄의 기간. 받은 잔디가 1년보다 짧으면(본인 바로 채움 직후 — 지난 주 월요일부터) '9월 21일부터'로
 * 실제 기간을 쓴다. 합계가 짧은 기간의 합인데 '지난 1년 동안'이라고 쓰지 않기 위해서다 (QA 1-4 '짧은 범위', 동일성 ③)
 */
function grassPeriodLabel(from: string | null | undefined, today: string): string {
  // 짧은 범위는 길어야 14일이라 1년 전 + 7일 여유로 가른다. 정상 1년(브리지가 365일로 자름, from = 1년 전 다음 날)과 헷갈리지 않는다
  // (design-b flow-copy 15절 e27fbb7)
  const oneYearAgo = `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;
  return from && from > addDays(oneYearAgo, 7) ? `${formatMonthDay(from)}부터` : '지난 1년 동안';
}

/** ⑧ 경고 합계(사람 단위) + ⑨ 팀별 경고(중복 집계 + 안내문) */
export function WarningSection({ member }: { member: Member }) {
  const ws = member.warningState;
  return (
    <section aria-labelledby="profile-warning-title">
      <SectionHeader id="profile-warning-title" title="경고" />
      {/* 프로필의 모든 섹션은 [제목 + 흰 상자] 한 모양 */}
      <Card>
        {ws.isOnHold ? (
          <>
            <StatusBadge kind="judgment" status="HOLD" context="profile" />
            <p className={s.caption}>
              <Sentences items={PROFILE_COPY.onHold} />
            </p>
          </>
        ) : (
          <WarningNumbers ws={ws} />
        )}
      </Card>
    </section>
  );
}

function WarningNumbers({ ws }: { ws: Member['warningState'] }) {
  return (
    <>
      <div className={s.warnBig}>
        <BigStat label={<VisuallyHidden>누적 경고</VisuallyHidden>} value={ws.activeCount} unit="/ 3회" size="md" />
        {ws.isPenaltyTarget ? <StatusBadge kind="penalty" /> : null}
      </div>
      {/* 게이지 — 홈 · 내 경고와 같은 모양 (QA 2-4) */}
      <div className={s.warnGauge}>
        <WarningGauge count={ws.activeCount} />
      </div>
      {ws.isPenaltyTarget ? (
        <p className={s.penaltyText}>
          <Sentences items={PROFILE_COPY.penalty} />
        </p>
      ) : null}
      {ws.activeCount === 0 ? (
        <p className={s.caption}>{PROFILE_COPY.noWarning}</p>
      ) : ws.byCategory.length > 0 ? (
        <>
          <RowList ariaLabel="팀별 경고">
            {ws.byCategory.map((c, i) => (
              <RowItem key={`${c.label.kind}-${c.label.name ?? ''}-${i}`} right={<span className={s.count}>{`${c.count}회`}</span>}>
                <span>{labelText(c.label)}</span>
              </RowItem>
            ))}
          </RowList>
          <Foot>
            <Sentences items={[PROFILE_COPY.doubleCount]} />
          </Foot>
        </>
      ) : null}
    </>
  );
}

type HistoryRow = { id: string; weekStart: string; verifiedDays: number | null; recordCount: number | null; result: ReactNode };

const HISTORY_COLUMNS: Column<HistoryRow>[] = [
  { key: 'week', header: '주차', render: (r) => formatWeekRange(r.weekStart) },
  { key: 'days', header: '인증일', render: (r) => (r.verifiedDays == null ? '—' : `${r.verifiedDays}일`) },
  { key: 'records', header: '기록글', render: (r) => (r.recordCount == null ? '—' : `${r.recordCount}개`) },
  { key: 'result', header: '결과', render: (r) => r.result },
];

/** 결과 배지 — 미달은 그 주 경고가 지금 살아 있든 아니든 "미달"(흐름문구 C2, 사용자 결정 2026-12-08), 보류는 "확인 중"(M-05) */
function judgmentBadge(j: HistoryNode) {
  return <StatusBadge kind="judgment" status={j.status} skipReason={j.skipReason} context="profile" />;
}

/** ⑩ 주간 판정 이력(첫 줄 '진행 중') + ⑪ [더 보기] 8주씩 */
export function HistorySection({ list }: { list: PagedList<ProfileHistoryQueryQuery, HistoryNode> }) {
  let body: ReactNode;
  if (!list.data && list.loading) {
    body = <TableSkeleton rows={5} cols={4} />;
  } else if (!list.data && list.error) {
    body = <SectionError message={PROFILE_COPY.historyFailed} onRetry={list.refetch} />;
  } else if (list.nodes.length === 0 && !list.data?.member?.currentWeek) {
    // 팀 미소속 · 첫 주 (EX-PR01-03). 이번 주 '진행 중' 행만 있어도 표를 그린다 — 빈 상태가 그 행을 가리지 않게 (Q-04 19-5)
    body = <EmptyState size="sm" title={PROFILE_COPY.noHistory} />;
  } else {
    const current = list.data?.member?.currentWeek ?? null;
    const rows: HistoryRow[] = [
      ...(current
        ? [
            {
              id: 'current',
              weekStart: current.weekStart,
              verifiedDays: current.verifiedDays,
              recordCount: current.recordCount,
              result: <StatusBadge kind="progress" />,
            },
          ]
        : []),
      ...list.nodes.map((j) => ({
        id: j.id,
        weekStart: j.weekStart,
        verifiedDays: j.verifiedDays,
        recordCount: j.recordCount,
        result: judgmentBadge(j),
      })),
    ];
    body = (
      <>
        <DataTable caption="주간 판정 이력" columns={HISTORY_COLUMNS} rows={rows} rowKey={(r) => r.id} />
        <LoadMore
          hasMore={list.hasMore}
          loading={list.loadingMore}
          error={list.loadMoreError}
          onLoadMore={list.loadMore}
          // 한 쪽뿐이면 끝 문구를 따로 달지 않는다
          endText={list.nodes.length > HISTORY_PAGE ? undefined : null}
        />
        {list.nodes.some((j) => j.status === 'HOLD') ? <Foot><Sentences items={PROFILE_COPY.holdNote} /></Foot> : null}
        {/* 주간 활동과 같은 각주 — 남의 프로필에도 같다. 서버가 정정 여부를 주지 않아 미달 · 인증일 null로만 고른다 (흐름문구 25-5 W8) */}
        {list.nodes.some((j) => isUnloadedFail({ status: j.status, verifiedDays: j.verifiedDays })) ? <Foot><Sentences items={FAIL_UNLOADED_NOTE} /></Foot> : null}
      </>
    );
  }
  return (
    <section aria-labelledby="profile-history-title">
      <SectionHeader id="profile-history-title" title="주간 판정 이력" />
      {body}
    </section>
  );
}

/** ⑫ 소속 팀 — 공개 팀만(서버가 비공개를 빼서 준다). 본인이 그 팀 소속일 때만 현황판 링크 */
export function TeamsSection({ member }: { member: Member }) {
  const teams = member.publicTeams;
  return (
    <section className={s.section} aria-labelledby="profile-teams-title">
      <SectionHeader id="profile-teams-title" title="소속 팀" />
      {teams.length > 0 ? (
        <Card>
          <ul className={s.teams}>
          {teams.map((t) => (
            <li key={t.id}>
              {t.viewerRole ? (
                <Link to={paths.team(t.id)} className={s.teamLink}>
                  <CategoryChip icon="users">{t.name}</CategoryChip>
                </Link>
              ) : (
                <CategoryChip icon="users">{t.name}</CategoryChip>
              )}
            </li>
          ))}
          </ul>
        </Card>
      ) : (
        <EmptyState size="sm" title={PROFILE_COPY.noPublicTeams} />
      )}
    </section>
  );
}

/**
 * 첫 로딩 뼈대(E-54) — 받은 뒤와 같은 자리 (시각규격 8절 C-8). 글자가 정하는 높이는 실제 부품을 숨겨 두고(.hold) 잡는다.
 * 내 프로필에만 있는 것(버튼 줄 · 안내 · 잔디 [새로고침])은 내 프로필일 때만 자리를 둔다.
 * 구역 제목은 보이는 글자지만 읽기에서는 숨긴다 — 뼈대 전체를 '불러오는 중이에요.' 한 번으로 읽는다.
 */
export function ProfileSkeleton({ isOwn, isAdmin }: { isOwn: boolean; isAdmin: boolean }) {
  return (
    <div role="status" aria-busy="true">
      <VisuallyHidden>불러오는 중이에요.</VisuallyHidden>
      <div aria-hidden="true">
        <div className={s.head}>
          <span className={s.skAvatar}>
            <Skeleton width={88} height={88} radius={44} />
          </span>
          <div className={s.headMain}>
            <div className={s.name}>
              <Hold width={160} height={28}>이름</Hold>
            </div>
            <Hold width={120} height={14}>
              <span className={s.github}>
                @github
                <Icon name="ext" size={12} />
              </span>
            </Hold>
            {isOwn ? (
              <div className={s.hold}>
                <OwnActions isAdmin={isAdmin} />
              </div>
            ) : null}
          </div>
        </div>
        <Hold width={130} height={16}>
          <ActivityCounts member={{ postCount: 0, commentCount: 0 }} />
        </Hold>
        <div className={s.section}>
          <SectionHeader
            title="GitHub 잔디"
            right={
              isOwn ? (
                <span className={`${s.headRight} ${s.hold}`}>
                  <span>오늘 오전 6시 기준</span>
                  <GrassRefreshButton />
                </span>
              ) : undefined
            }
          />
          <Card className={s.skGrass}>
            <Skeleton height="100%" />
          </Card>
        </div>
        <ActivityCardSkeleton className={s.section} />
        <div className={s.grid}>
          <div>
            <SectionHeader title="경고" />
            <Card className={s.skWarning}>
              <Skeleton height="100%" />
            </Card>
          </div>
          <div>
            <SectionHeader title="주간 판정 이력" />
            <TableSkeleton rows={5} cols={4} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** 실제 부품(children)은 숨겨 자리만 잡고, 그 자리 왼쪽 가운데에 회색 줄을 놓는다 */
function Hold({ width, height, children }: { width: number; height: number; children: ReactNode }) {
  return (
    // 숨긴 글자가 짧아도 회색 줄은 정한 폭 그대로
    <div className={s.holdBox} style={{ minWidth: width }}>
      <div className={s.hold}>{children}</div>
      <span className={s.holdBar}>
        <Skeleton width={width} height={height} />
      </span>
    </div>
  );
}
