import { useRef } from 'react';
import { useQuery } from '@apollo/client/react';
import { Link } from 'react-router';
import type { TeamBoardQueryQuery } from '@/gql/graphql';
import { GRASS_RELOAD_DAILY, TEAM_GRASS_TODAY_NOTE_SENTENCES } from '@/domain/banner';
import { MSG } from '@/domain/messages';
import { useChatUnread } from '@/features/chat/unread';
import { useTeamScope } from '@/guards';
import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { useClock } from '@/session';
import { Sentences } from '@/features/Sentences';
import { normalizeError } from '@/shared/api';
import { asOfLabel, formatDateTimeMD, formatWeekRange } from '@/shared/lib/format';
import { paths } from '@/shared/lib/paths';
import { trimBlank } from '@/shared/lib/validators';
import {
  Avatar,
  Button,
  CategoryChip,
  DataTable,
  Foot,
  FullState,
  InfoBox,
  LinkButton,
  PageContainer,
  PageTitle,
  QueryBoundary,
  RowItem,
  RowList,
  SectionHeader,
  StatusBadge,
  TableSkeleton,
  WeekStrip,
  type Column,
} from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import { TeamBoardQuery } from '../api';
import { TeamChatLink } from '../components/TeamChatLink';
import { boardStatusLabel, postTypeLabel, TEAM_COPY } from '../lib';
import { useLeaveTeam } from '../useLeaveTeam';
import s from './TeamPages.module.css';

type BoardTeam = NonNullable<TeamBoardQueryQuery['team']>;
type Board = BoardTeam['currentWeekBoard'];
type Row = Board['rows'][number];
type RecentPost = BoardTeam['recentPosts'][number];

/** ⑥ 팀원 행 — 경고는 이 팀 카테고리만(서버 teamWarningCount), 벌칙 대상 표시는 넣지 않는다 */
const COLUMNS: Column<Row>[] = [
  {
    key: 'name',
    header: '이름',
    render: (r) => (
      <div className={s.nameCell}>
        <Avatar name={r.member.nickname} imageUrl={r.member.profileImageUrl} size={32} />
        <Link to={paths.profile(r.member.id)} className={s.nameLink}>
          {r.member.nickname}
        </Link>
        {r.isViewer ? <span className={s.meMark}>나</span> : null}
      </div>
    ),
  },
  {
    key: 'days',
    header: '인증일',
    num: true,
    render: (r) => (
      <div className={s.daysCell}>
        <WeekStrip days={r.days} size={12} />
        {/* E-32 잔디 미조회 · 판정 제외 주는 서버가 null → '—' */}
        <b className={s.dayCount}>{r.verifiedDays == null ? '—' : `${r.verifiedDays}일`}</b>
      </div>
    ),
  },
  { key: 'records', header: '기록글', num: true, render: (r) => `${r.recordCount}개` },
  {
    key: 'warnings',
    header: '경고',
    num: true,
    // 서버 null = 판정 보류가 남아 계산 전. 0('경고 없음')도 '—'(값 없음)도 아니라
    // 프로필 · 홈 경고 칸과 같은 '확인 중' 배지 (흐름문구 20-2 · 20-3, 시각규격 10-5 1항)
    render: (r) =>
      r.teamWarningCount == null ? <StatusBadge kind="judgment" status="HOLD" context="member" /> : r.teamWarningCount,
  },
  {
    key: 'status',
    header: '상태',
    // 진행 중인 주: 통과 / 아직 / 제외 — '미달'은 판정 확정 뒤에만 (TM-05 비고)
    render: (r) => <StatusBadge kind="live" status={r.status} label={boardStatusLabel(r.status)} />,
  },
];

/**
 * ⑤ 이번 주 현황표 (+ ⑨ 활동이 없는 주의 안내). 표는 활동이 없어도 늘 보인다 (사용자 결정 2026-12-27).
 * canWrite = 이 팀으로 글을 쓸 수 있는 사람(팀원 · 팀장). 팀원이 아니면 글을 이 팀에 연결할 수 없어 [기록 쓰러 가기]를 숨긴다 (흐름문구 25-2 ④ · 45-3)
 */
function WeekBoard({ board, teamId, canWrite }: { board: Board; teamId: string; canWrite: boolean }) {
  const clock = useClock();
  const asOf = asOfLabel(board.grassUpdatedAt, clock.now);
  const grassMissing = board.rows.some((r) => r.grassStatus !== 'OK');
  const noActivity = board.rows.every((r) => r.recordCount === 0 && !r.days.some((d) => d.verified));
  const warningOnHold = board.rows.some((r) => r.teamWarningCount == null);

  return (
    <section aria-labelledby="team-week-heading">
      <SectionHeader
        id="team-week-heading"
        title={
          <>
            이번 주 <span className={s.weekRange}>({formatWeekRange(board.weekStart)})</span>
          </>
        }
        // 홈 · 주간 활동 · 프로필과 같은 모양. 기록글이 실시간이라는 구분은 표 아래 안내가 말한다 (H-01)
        right={asOf ?? undefined}
      />
      {grassMissing ? (
        <div className={s.block}>
          <InfoBox tone="warn" icon="alert" role="status">
            {/* 홈 · 주간 활동 배너와 같은 곳에서 꺾인다 (동일성 ①) */}
            <Sentences items={['잔디를 불러오지 못했어요.', GRASS_RELOAD_DAILY]} />
          </InfoBox>
        </div>
      ) : null}
      {/* 잔디를 모르는 팀원이 있으면 활동이 없다고 말할 수 없다 — 위의 안내만 둔다 */}
      {noActivity && !grassMissing ? (
        <div className={s.block}>
          <InfoBox
            tone="mute"
            icon="calendar"
            action={
              canWrite ? (
                <LinkButton to={paths.postNew({ type: 'devlog', team: teamId })} variant="outline" size="sm" icon="pencil">
                  기록 쓰러 가기
                </LinkButton>
              ) : undefined
            }
          >
            이번 주 활동이 아직 없어요.
          </InfoBox>
        </div>
      ) : null}
      <DataTable
        caption="이번 주 팀원 현황"
        columns={COLUMNS}
        rows={board.rows}
        rowKey={(r) => r.member.id}
        rowTone={(r) => (r.isViewer ? 'me' : undefined)}
        footer={
          <>
            <Foot>
              <Sentences items={TEAM_GRASS_TODAY_NOTE_SENTENCES} />
            </Foot>
            {/* 경고 '확인 중' 행이 있을 때만 같은 문단 끝에 한 문장을 덧붙인다 (흐름문구 20-3, 시각규격 10-5 4항) */}
            <Foot>
              <Sentences items={warningOnHold ? [...TEAM_COPY.boardNote, TEAM_COPY.warningOnHoldNote] : TEAM_COPY.boardNote} />
            </Foot>
          </>
        }
      />
    </section>
  );
}

/** ⑦ 이 팀의 기록글 최신 5건. ⑧ [전체보기]는 팀 필터가 정해질 때까지 숨긴다 (U-02 · Q-12) */
function RecentPosts({ posts }: { posts: RecentPost[] }) {
  return (
    <section className={s.section} aria-labelledby="team-posts-heading">
      <SectionHeader id="team-posts-heading" title="이 팀의 기록글" />
      {posts.length === 0 ? (
        <p className={s.muted}>이 팀에 연결된 글이 아직 없어요.</p>
      ) : (
        <RowList>
          {posts.map((p) => (
            <RowItem
              key={p.id}
              to={paths.post(p.id)}
              right={
                <>
                  <span className={s.postBy}>{p.author.nickname}</span>
                  <span className={s.postDate}>{formatDateTimeMD(p.createdAt)}</span>
                </>
              }
            >
              <span className={s.kind}>
                <CategoryChip>{postTypeLabel(p.type)}</CategoryChip>
              </span>
              <span className={s.postTitle}>{p.title}</span>
            </RowItem>
          ))}
        </RowList>
      )}
    </section>
  );
}

/** ③ 팀장 보조 메뉴 — 이 팀 팀장만 */
function LeaderMenu({ teamId }: { teamId: string }) {
  return (
    <div className={s.leaderMenu} role="group" aria-labelledby="team-leader-only">
      <span id="team-leader-only" className={s.leaderOnly}>
        팀장 전용
      </span>
      <LinkButton to={paths.teamManage(teamId)} variant="outline">
        팀 관리
      </LinkButton>
      <LinkButton to={paths.teamExemption(teamId)} variant="outline">
        개인 면제 요청
      </LinkButton>
    </div>
  );
}

/**
 * ③ 머리 버튼 줄. 맨 앞은 [팀 채팅]이다 (흐름문구 49-4). [팀 나가기]는 팀장 전용이 아니라 팀원과 같은 일이라 '팀장 전용' 묶음 뒤, 밖에 둔다 (흐름문구 30-8).
 * 혼자이거나 이어받을 사람이 없는 팀장에게는 버튼도 안내도 없다 — 안내는 팀 관리 한 곳에 있다.
 */
function TitleActions({ teamId, isLeader, refresh }: { teamId: string; isLeader: boolean; refresh: () => Promise<unknown> }) {
  const { canLeave, pending, leave } = useLeaveTeam(refresh);
  const unread = useChatUnread();
  const row = useRef<HTMLDivElement>(null);
  const onLeave = async () => {
    if ((await leave()) !== 'stay') return;
    // 누른 [팀 나가기]가 사라졌다 — 커서를 body 대신 이 버튼 줄에 둔다. 다음 Tab이 첫 버튼이다
    const at = document.activeElement;
    if (!at || at === document.body || row.current?.contains(at)) row.current?.focus({ preventScroll: true });
  };
  return (
    <div ref={row} className={cx(s.titleActions, !isLeader && s.memberActions)} tabIndex={-1}>
      <TeamChatLink teamId={teamId} unread={unread.get(teamId)}>
        팀 채팅
      </TeamChatLink>
      {/* 글쓰기 진입이지만 헤더 [글쓰기]와 한 화면에 있어 테두리 (design-a Q-1 · A) */}
      <LinkButton to={paths.postNew({ type: 'devlog', team: teamId })} variant="outline" icon="pencil">
        이 팀으로 글쓰기
      </LinkButton>
      {isLeader ? <LeaderMenu teamId={teamId} /> : null}
      {canLeave ? (
        <Button variant="danger" loading={pending} onClick={() => void onLeave()}>
          팀 나가기
        </Button>
      ) : null}
    </div>
  );
}

/** TM-05 팀 현황판 (화면설계서 5-1-5, 목업 W-09). 팀 기본 정보 · 내 역할은 TeamScope에서 */
export default function TeamBoardPage() {
  const { team } = useTeamScope();
  useDocumentTitle(team.name);
  const q = useQuery(TeamBoardQuery, { variables: { id: team.id } });
  const isLeader = team.viewerRole === 'LEADER';
  // 팀원이 아닌 사람(시스템 관리자, 공개 팀을 보는 회원)은 같은 머리를 보되 글 연결 · 팀장 보조 메뉴 · 팀 나가기가 없다
  // (Q-18, 흐름문구 25-2 ④ · 45-3). 현황판에 지금 팀원이 모두 오므로 내 줄이 없으면 캐시의 옛 역할을 믿지 않는다
  const board = q.data?.team?.currentWeekBoard;
  const isMember = team.viewerRole != null && (!board || board.rows.some((r) => r.isViewer));
  // 소개가 없거나 보이지 않는 글자뿐이면 줄을 두지 않는다 — 대체 문구도 쓰지 않는다 (흐름문구 25-2 ⑥ · 21-3 ①)
  const description = trimBlank(team.description) || undefined;

  // 보는 사이 비공개로 바뀌었다 — 가드(TeamScope)가 막을 때와 같은 화면 (흐름문구 45-6)
  if (q.error && normalizeError(q.error).category === 'forbidden') {
    return (
      <PageContainer>
        <FullState kind="forbidden" body={MSG.privateTeamBoard} />
      </PageContainer>
    );
  }

  return (
    <PageContainer>
      {/* ① 볼 수 있는 사람만 들어오므로 비공개여도 실제 이름 · 공개 설정 배지 · h1 아래 팀 소개 */}
      <PageTitle
        mark={<Avatar name={team.name} imageUrl={team.imageUrl} size={56} shape="square" />}
        title={team.name}
        // 소개 길이가 버튼 자리를 바꾸지 않게 폭 0 · 최소 100% 블록 (시각규격 10-7 2항). 말줄임 없음
        sub={description ? <span className={s.description}>{description}</span> : undefined}
        meta={<StatusBadge kind="visibility" isPublic={team.isPublic} />}
        actions={isMember ? <TitleActions teamId={team.id} isLeader={isLeader} refresh={() => q.refetch()} /> : undefined}
        // 안 읽은 수가 늦게 와도 '이번 주'가 밀리지 않게 팀장의 버튼 줄은 늘 제목 아래다 (시각규격 37절 2항)
        actionsBelow={isLeader}
      />
      <QueryBoundary
        loading={q.loading}
        error={q.error}
        data={q.data?.team}
        onRetry={() => {
          q.refetch().catch(() => undefined);
        }}
        skeleton={<TableSkeleton rows={4} cols={5} card={['photo', 'badge', 'text', 'text', 'badge']} />}
      >
        {(t) => (
          <>
            <WeekBoard board={t.currentWeekBoard} teamId={team.id} canWrite={isMember} />
            <RecentPosts posts={t.recentPosts} />
            {/* 공개 팀이면 보는 사람 모두에게, 표나 목록이 비어 있어도 (흐름문구 45-7) */}
            {team.isPublic ? (
              <div className={s.publicNote}>
                <Foot>{TEAM_COPY.publicBoardNote}</Foot>
              </div>
            ) : null}
          </>
        )}
      </QueryBoundary>
    </PageContainer>
  );
}
