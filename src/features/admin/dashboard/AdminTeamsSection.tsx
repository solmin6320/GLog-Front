import { Link } from 'react-router';
import type { AdminTeamsQueryQuery } from '@/gql/graphql';
import { usePagedList } from '@/shared/api';
import { formatDotDate } from '@/shared/lib/format';
import { paths } from '@/shared/lib/paths';
import { Button, DataTable, InfoBox, LinkButton, LoadMore, SectionHeader, StatusBadge, TableSkeleton, type Column } from '@/shared/ui';
import { AdminTeamsQuery } from './api';
import { COPY, TEAMS_PAGE_SIZE } from './model';
import s from './Dashboard.module.css';

type TeamRow = AdminTeamsQueryQuery['adminTeams']['nodes'][number];

const COLUMNS: Column<TeamRow>[] = [
  {
    key: 'team',
    header: '팀',
    // 비공개 팀도 실제 이름 (S1). 공개 배지는 팀 현황판 머리와 같은 visibility 배지
    render: (t) => (
      <span className={s.teamCell}>
        <Link to={paths.team(t.id)} className={s.teamName}>
          {t.name}
        </Link>
        <StatusBadge kind="visibility" isPublic={t.isPublic} />
      </span>
    ),
  },
  {
    key: 'leader',
    header: '팀장',
    // 관리자 표의 '이름 → PR-01'과 같다 (AD-01 ⑤ · ⑦). 줄의 주인은 팀이라 아바타 없이 글자만 (시각규격 10-7 1-2)
    render: (t) => (
      <Link to={paths.profile(t.leader.id)} className={s.leaderName}>
        {t.leader.nickname}
      </Link>
    ),
  },
  // 팀장 포함. TM-01 카드 '팀원 N명'과 같은 말
  { key: 'members', header: '팀원', render: (t) => <span className={s.num}>{`${t.memberCount}명`}</span> },
  // 팀은 해를 넘겨 남으므로 연도까지 (공지 목록 날짜 모양, 화면정의서 3-4)
  { key: 'created', header: '만든 날', render: (t) => <span className={s.teamDate}>{formatDotDate(t.createdAt)}</span> },
  {
    key: 'action',
    header: '처리',
    align: 'right',
    // 팀원이 아닌 관리자는 TM-05에 팀장 보조 메뉴가 없어 여기서 바로 TM-06으로 간다 (흐름문구 25-2 ③)
    render: (t) => (
      <LinkButton to={paths.teamManage(t.id)} variant="outline" size="xs" aria-label={COPY.manageTeamLabel(t.name)}>
        팀 관리
      </LinkButton>
    ),
  },
];

/**
 * AD-01 ⑧ 전체 팀 (Q-18, 흐름문구 25-2 ① ②, 시각규격 10-7 1항). 대시보드 맨 아래, 새 탭 · 주소 없이.
 * 주차 · 검색 · 결과 필터는 판정 표에만 걸린다 — 이 목록은 서버 순서(최근 만든 순) 그대로 20개씩 [더 보기].
 * 끝 문장은 판정 표 · 공지 관리와 같이 두 쪽 이상 본 뒤에만 '여기까지예요.' (PM 결정 2026-12-12, 시각규격 10-7 7항 Q1 = A).
 * 툴바가 없는 표라 Card 없이 DataTable 하나(공지 관리와 같다). 오류는 ① 처리 대기 요약과 같은 빨간 InfoBox (Q3 = A)
 */
export function AdminTeamsSection() {
  const list = usePagedList(AdminTeamsQuery, { variables: {}, select: (d) => d.adminTeams, pageSize: TEAMS_PAGE_SIZE });
  const data = list.data?.adminTeams;

  let body;
  if (data) {
    body = (
      <>
        <div className={s.teamsTable}>
          <DataTable caption={COPY.teamsTitle} columns={COLUMNS} rows={list.nodes} rowKey={(t) => t.id} empty={COPY.emptyTeams} />
        </div>
        <LoadMore
          hasMore={list.hasMore}
          loading={list.loadingMore}
          error={list.loadMoreError}
          onLoadMore={list.loadMore}
          endText={list.nodes.length > TEAMS_PAGE_SIZE ? undefined : null}
        />
      </>
    );
  } else if (list.error) {
    // 다시 시도 중에도 같은 상자에서 버튼만 불러오는 중 (① 처리 대기 요약과 같다)
    body = (
      <InfoBox
        tone="red"
        icon="alert"
        action={
          <Button variant="outline" size="sm" icon="refresh" loading={list.loading} onClick={list.refetch}>
            다시 시도
          </Button>
        }
      >
        {COPY.teamsFailed}
      </InfoBox>
    );
  } else {
    body = <TableSkeleton rows={5} cols={5} card={['tall', 'text', 'text', 'text', 'button']} />;
  }

  return (
    <section className={s.teamsSection} aria-labelledby="admin-teams-title">
      <SectionHeader id="admin-teams-title" title={COPY.teamsTitle} />
      {body}
    </section>
  );
}
