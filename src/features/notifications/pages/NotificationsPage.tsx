import { useRef } from 'react';
import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { Button, EmptyState, LoadMore, PageContainer, PageTitle, QueryBoundary, Skeleton, VisuallyHidden } from '@/shared/ui';
import { NotificationRow } from '../NotificationRow';
import { useNotifications } from '../useNotifications';
import s from '../notifications.module.css';

const KEPT = '알림은 30일 뒤에 사라져요.';

/** 줄마다 폭이 다른 뼈대 — [첫 줄, 미리보기] % */
const BARS = [
  [36, 60],
  [27, 45],
  [42, 70],
  [31, 52],
  [38, 64],
] as const;

function NotificationsSkeleton() {
  return (
    <div className={s.skeleton} role="status" aria-busy="true">
      <VisuallyHidden>불러오는 중이에요.</VisuallyHidden>
      {BARS.map(([first, preview]) => (
        <div key={first} className={s.skeletonRow} aria-hidden="true">
          <Skeleton width={32} height={32} radius={16} />
          <div className={s.skeletonText}>
            <Skeleton width={`${first}%`} height={16} />
            <Skeleton width={150} height={13} />
            <Skeleton width={`${preview}%`} height={16} />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * NF-01 알림 (흐름문구 49-17 · 시각규격 37절 14-6). 최신순 20개씩, 열어 둔 동안 온 알림은 맨 위에 붙는다.
 * 목록을 연 것만으로는 읽음이 되지 않는다. [모두 읽음]은 누르면 없어지므로 초점을 제목으로 옮긴다.
 */
export default function NotificationsPage() {
  useDocumentTitle('알림');
  const { list, hasUnread, markRead, markAllRead } = useNotifications();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const readAll = () => {
    void markAllRead();
    titleRef.current?.focus();
  };
  return (
    <PageContainer>
      <div className={s.title}>
        <PageTitle
          title="알림"
          titleRef={titleRef}
          actions={
            list.nodes.length > 0 && hasUnread ? (
              <Button variant="outline" size="sm" onClick={readAll}>
                모두 읽음
              </Button>
            ) : undefined
          }
        />
      </div>
      <QueryBoundary loading={list.loading} error={list.error} data={list.data} onRetry={list.refetch} skeleton={<NotificationsSkeleton />}>
        {() =>
          list.nodes.length === 0 ? (
            <EmptyState icon="bell" title="받은 알림이 없어요." body={KEPT} />
          ) : (
            <>
              <ul className={s.list} aria-label="알림">
                {list.nodes.map((n) => (
                  <NotificationRow key={n.id} n={n} onOpen={markRead} />
                ))}
              </ul>
              <LoadMore hasMore={list.hasMore} loading={list.loadingMore} error={list.loadMoreError} onLoadMore={list.loadMore} endText={KEPT} />
            </>
          )
        }
      </QueryBoundary>
    </PageContainer>
  );
}
