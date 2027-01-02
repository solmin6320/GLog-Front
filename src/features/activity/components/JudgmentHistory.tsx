import type { ReactNode } from 'react';
import type { WeeklyHistoryQueryQuery } from '@/gql/graphql';
import { Sentences } from '@/features/Sentences';
import { useWeekSteps, WEEK_STEP } from '@/features/useWeekSteps';
import type { PagedList } from '@/shared/api';
import { FAIL_UNLOADED_NOTE, groupJudgmentWeeks, isUnloadedFail, type JudgmentGroup } from '@/domain/weekly';
import { formatMD, formatMonthDay, formatWeekRange } from '@/shared/lib/format';
import { addDays } from '@/shared/lib/kst';
import { DataTable, EmptyState, Foot, LoadMore, SectionHeader, StatusBadge, TableSkeleton, VisuallyHidden, type Column } from '@/shared/ui';
import { WEEKLY_COPY } from '../copy';
import s from '../activity.module.css';
import { SectionError } from './SectionError';

type Row = NonNullable<WeeklyHistoryQueryQuery['member']>['judgmentHistory']['nodes'][number];
type Group = JudgmentGroup<Row>;

/** 주차 칸. 묶음이면 '11/2 ~ 12/6 (5주)', 화면 읽기는 '11월 2일부터 12월 6일까지 5주' (2-2) */
function weekCell(g: Group): ReactNode {
  if (g.weeks.length === 1) return formatWeekRange(g.firstWeekStart);
  const end = addDays(g.lastWeekStart, 6);
  return (
    <>
      <span aria-hidden="true">{`${formatMD(g.firstWeekStart)} ~ ${formatMD(end)} (${g.weeks.length}주)`}</span>
      <VisuallyHidden>{`${formatMonthDay(g.firstWeekStart)}부터 ${formatMonthDay(end)}까지 ${g.weeks.length}주`}</VisuallyHidden>
    </>
  );
}

const COLUMNS: Column<Group>[] = [
  { key: 'week', header: '주차', width: '36%', num: true, render: weekCell },
  // 판정 제외 · 면제 · 보류 주는 서버가 null → '—'. 묶음은 모두 null인 주만 묶는다
  { key: 'days', header: '인증일', num: true, render: ({ weeks: [r] }) => (r!.verifiedDays == null ? '—' : `${r!.verifiedDays}일`) },
  { key: 'records', header: '기록글', num: true, render: ({ weeks: [r] }) => (r!.recordCount == null ? '—' : `${r!.recordCount}개`) },
  {
    key: 'result',
    header: '결과',
    // 통과 · 미달 · 면제 · 첫 참가 · 이용 정지 · 제외 · 확인 중(HOLD, M-05)
    render: ({ weeks: [r] }) => <StatusBadge kind="judgment" status={r!.status} skipReason={r!.skipReason} context="member" />,
  },
];

/** AC-01 ⑤ 지난 판정(4주씩) + ⑥ 불변 안내. 주차를 옮겨도 그대로다 */
export function JudgmentHistory({ list: all }: { list: PagedList<WeeklyHistoryQueryQuery, Row> }) {
  const list = useWeekSteps(all);
  let body: ReactNode;
  if (!list.data && list.loading) {
    body = <TableSkeleton rows={WEEK_STEP} cols={4} card={['text', 'text', 'text', 'badge']} />;
  } else if (!list.data && list.error) {
    body = <SectionError message={WEEKLY_COPY.historyFailed} onRetry={list.refetch} />;
  } else if (list.nodes.length === 0) {
    body = <EmptyState title={WEEKLY_COPY.noHistory} />;
  } else {
    body = (
      <>
        {/* 이어진 같은 제외 · 면제 주는 한 행으로 (Q5 = A). [더 보기]는 묶기 전 주 수로 센다 */}
        <DataTable caption="지난 판정" columns={COLUMNS} rows={groupJudgmentWeeks(list.nodes)} rowKey={(g) => g.key} />
        <LoadMore hasMore={list.hasMore} loading={list.loadingMore} error={list.loadMoreError} onLoadMore={list.loadMore} endText={list.nodes.length > WEEK_STEP ? undefined : null} />
        {list.nodes.some((r) => r.status === 'HOLD') ? <Foot><Sentences items={WEEKLY_COPY.holdNote} /></Foot> : null}
        {/* 인증일이 '—'인 미달 주 — 확인 중 각주 다음 (흐름문구 25-5 W8) */}
        {list.nodes.some(isUnloadedFail) ? <Foot><Sentences items={FAIL_UNLOADED_NOTE} /></Foot> : null}
      </>
    );
  }
  return (
    <section className={s.history} aria-labelledby="weekly-history-title">
      <SectionHeader id="weekly-history-title" title="지난 판정" />
      {body}
      <Foot>
        <Sentences items={WEEKLY_COPY.immutable} />
      </Foot>
    </section>
  );
}
