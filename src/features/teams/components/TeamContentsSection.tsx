import { Link } from 'react-router';
import type { TeamManagedContentsQueryQuery } from '@/gql/graphql';
import { DEFAULT_PAGE_SIZE, usePagedList } from '@/shared/api';
import { paths } from '@/shared/lib/paths';
import { useIsAdmin } from '@/session';
import { Button, CategoryChip, Hint, InfoBox, LinkButton, ListSkeleton, LoadMore, RowItem, RowList, SectionHeader } from '@/shared/ui';
import { TeamManagedContentsQuery } from '../api';
import { postTypeLabel, TEAM_COPY } from '../lib';
import m from './Manage.module.css';

type ContentNode = NonNullable<TeamManagedContentsQueryQuery['team']>['managedContents']['nodes'][number];

/** 글 한 줄 — [수정] → BD-04 (팀장이 남의 글을 고치는 경우 BD-04가 배너를 띄운다) */
function PostRow({ node }: { node: ContentNode }) {
  return (
    <RowItem
      alignTop
      right={
        <LinkButton to={paths.postEdit(node.postId)} variant="outline" size="xs" aria-label={`수정: ${node.title}`}>
          수정
        </LinkButton>
      }
    >
      <span className={m.kind}>
        <CategoryChip>{postTypeLabel(node.postType)}</CategoryChip>
      </span>
      <div className={m.contentBody}>
        <Link to={paths.post(node.postId)} className={m.contentTitle}>
          {node.title}
        </Link>
        <div className={m.mutedXs}>{node.author.nickname}</div>
      </div>
    </RowItem>
  );
}

/** TM-06 ⑧ 팀 글 관리 — 글만, 행마다 [수정]만. 댓글은 글 상세(BD-03)에서 고친다. 삭제 버튼은 두지 않는다 (삭제는 관리자만) */
export function TeamContentsSection({ teamId }: { teamId: string }) {
  const list = usePagedList(TeamManagedContentsQuery, { variables: { id: teamId }, select: (d) => d.team?.managedContents });
  const isAdmin = useIsAdmin();

  let body;
  if (list.nodes.length === 0 && list.loading) body = <ListSkeleton rows={3} />;
  else if (list.nodes.length === 0 && list.error)
    body = (
      <InfoBox
        tone="red"
        icon="alert"
        role="alert"
        action={
          <Button variant="outline" size="sm" icon="refresh" onClick={list.refetch}>
            다시 시도
          </Button>
        }
      >
        불러오지 못했어요.
      </InfoBox>
    );
  else if (list.nodes.length === 0) body = <p className={m.emptyNote}>이 팀에 연결된 글이 없어요.</p>;
  else
    body = (
      <RowList ariaLabel="팀 글">
        {list.nodes.map((n) => (
          <PostRow key={n.postId} node={n} />
        ))}
      </RowList>
    );

  return (
    <section className={m.section} aria-labelledby="manage-contents-heading">
      <SectionHeader id="manage-contents-heading" title="팀 글 관리" />
      {body}
      {list.nodes.length > 0 ? (
        <LoadMore hasMore={list.hasMore} loading={list.loadingMore} error={list.loadMoreError} onLoadMore={list.loadMore} endText={list.nodes.length > DEFAULT_PAGE_SIZE ? undefined : null} />
      ) : null}
      <Hint>{isAdmin ? TEAM_COPY.deleteAsAdmin : TEAM_COPY.deleteAskAdmin}</Hint>
    </section>
  );
}
