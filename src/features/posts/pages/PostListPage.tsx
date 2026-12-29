import type { ReactNode } from 'react';
import { skipToken, useQuery } from '@apollo/client/react';
import { useEffect } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import type { PostFilter } from '@/gql/graphql';
import { useDocumentTitle } from '@/layouts/useDocumentTitle';
import { DEFAULT_PAGE_SIZE, usePagedList } from '@/shared/api';
import { parsePostsSearch, paths, postTypeToEnum, type PostTypeParam } from '@/shared/lib/paths';
import { NOT_RECORD_TIP } from '../postText';
import { EmptyState, LinkButton, LoadMore, PageContainer, PageTitle, QueryBoundary, Segmented } from '@/shared/ui';
import { PostListQuery, PostTagsQuery, PostTypeCountsQuery } from '../api';
import { BoardSearch } from '../components/BoardSearch';
import { PostListItem, PostListSkeleton } from '../components/PostListItem';
import { TagFilter } from '../components/TagFilter';
import { POST_TYPE_LABEL } from '../postText';
import s from './PostListPage.module.css';

const TYPES: PostTypeParam[] = ['troubleshooting', 'devlog'];
const typeLabel = (t: PostTypeParam) => POST_TYPE_LABEL[postTypeToEnum(t)];

/**
 * BD-01 게시판 목록 (화면설계서 5-1-6 · W-11 · W-05). 헤더 검색(5-1-0-1)의 결과 화면도 이것 하나다.
 * 상태는 URL(`?type=&q=&tag=`)에만 둔다 — 새로고침 · 뒤로가기에서 그대로 돌아온다.
 */
export default function PostListPage() {
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const { type, q, tag } = parsePostsSearch(sp);
  useDocumentTitle(POST_TYPE_LABEL[type === 'devlog' ? 'DEVLOG' : 'TROUBLESHOOTING']);
  const go = (next: { type: PostTypeParam; q?: string; tag?: string }) => void navigate(paths.posts(next));

  const where: PostFilter = { ...(q ? { query: q } : {}), ...(tag ? { tag } : {}) };
  const filtered = !!q || !!tag;

  const list = usePagedList(PostListQuery, {
    variables: { filter: { type: postTypeToEnum(type), ...where } },
    select: (d) => d.posts,
  });
  // 탭별 건수(①)와 "다른 탭에 n건"(⑫)은 거를 때만
  const counts = useQuery(PostTypeCountsQuery, filtered ? { variables: { filter: where } } : skipToken);
  // BD-01 ④ 자주 쓰는 태그 — 지금 탭을 먼저 받고, 오면 다른 탭도 이어서 받아 캐시해 둔다(PM 판단 P-T1 = A, 흐름문구 31-8).
  // 탭을 바꾸면 캐시에서 바로 그려져 줄이 사라졌다 나타나며 목록을 밀지 않는다. 글을 쓰거나 지우면 dropPostLists가 두 종류 모두 비운다
  const tagType = postTypeToEnum(type);
  const otherTagType = tagType === 'DEVLOG' ? 'TROUBLESHOOTING' : 'DEVLOG';
  const tags = useQuery(PostTagsQuery, { variables: { type: tagType } });
  // 미리 받기는 캐시에 있으면 다시 부르지 않는다(cache-first). 보이는 탭은 앱 기본(cache-and-network)대로 캐시로 바로 그리고 뒤에서 새로 받는다
  useQuery(PostTagsQuery, tags.data ? { variables: { type: otherTagType }, fetchPolicy: 'cache-first' } : skipToken);
  // 지금 탭 태그를 처음 받는 중(데이터 · 오류 없음): 태그 자리에 스켈레톤 칩 줄, 목록도 스켈레톤으로 두었다가 함께 나타낸다(시각규격 20절).
  // 태그가 실패하면 목록은 기다리지 않는다. 다른 탭 태그는 기다리지 않는다
  const tagsLoading = !tags.data && !tags.error;

  const countOf = (t: PostTypeParam) =>
    t === 'devlog' ? counts.data?.postTypeCounts.devlog : counts.data?.postTypeCounts.troubleshooting;

  // 헤더 검색에서 왔는데 지금 탭에 결과가 없고 다른 탭에만 있으면, 한 번만 그 탭으로 옮긴다(직접 탭을 고른 경우는 그대로)
  const location = useLocation();
  const fromHeaderSearch = (location.state as { fromHeaderSearch?: boolean } | null)?.fromHeaderSearch === true;
  const here = countOf(type);
  const otherType: PostTypeParam = type === 'devlog' ? 'troubleshooting' : 'devlog';
  const there = countOf(otherType);
  useEffect(() => {
    if (fromHeaderSearch && here === 0 && (there ?? 0) > 0) {
      void navigate(paths.posts({ type: otherType, q, tag }), { replace: true });
    }
  }, [fromHeaderSearch, here, there, otherType, q, tag, navigate]);

  const board = (body: ReactNode) => (
    <>
      {/* 글쓰기 버튼은 헤더(데스크톱) · 하단 탭(모바일) 하나만 둔다 — 지금 탭의 글 종류로 열린다 */}
      <PageTitle title="게시판" />
      <div className={s.top}>
        <Segmented
          items={TYPES.map((t) => ({ value: t, label: typeLabel(t), count: q ? (countOf(t) ?? null) : null }))}
          value={type}
          onChange={(t) => go({ type: t, q, tag })}
          ariaLabel="글 종류"
        />
      </div>
      <div className={s.search}>
        <BoardSearch current={q ?? ''} onSearch={(next) => go({ type, q: next, tag })} />
      </div>
      <TagFilter tags={(tags.data?.popularTags ?? []).map((t) => t.tag)} loading={tagsLoading} type={type} q={q} tag={tag} />
      {body}
    </>
  );

  const other = TYPES.find((t) => t !== type) ?? 'devlog';
  const otherCount = countOf(other) ?? 0;

  const empty = filtered ? (
    <EmptyState
      icon="search"
      title="검색 결과가 없어요."
      body={
        <>
          <span className={s.sentence}>다른 말로 찾아보세요.</span>
          {otherCount > 0 ? <span className={s.sentence}>{`${typeLabel(other)}에 ${otherCount}건 있어요.`}</span> : null}
        </>
      }
      action={
        // 결과가 있는 탭을 앞에 (흐름문구 37-4 L3)
        <>
          {otherCount > 0 ? (
            <LinkButton to={paths.posts({ type: other, q, tag })} variant="outline">
              {`${typeLabel(other)}에서 보기`}
            </LinkButton>
          ) : null}
          <LinkButton to={paths.posts({ type })} variant="outline">
            필터 해제
          </LinkButton>
        </>
      }
    />
  ) : (
    <EmptyState icon="file" title="아직 글이 없어요." body="첫 글을 남겨보세요." />
  );

  return (
    <PageContainer>
      <QueryBoundary
        loading={list.loading || tagsLoading}
        error={list.error}
        data={tagsLoading ? undefined : list.data}
        onRetry={list.refetch}
        skeleton={board(
          <div className={s.list}>
            <PostListSkeleton />
          </div>,
        )}
      >
        {() =>
          board(
            <>
              {q ? (
                <p className={s.summary}>
                  <b>‘{q}’</b>{' '}
                  <span className={s.muted}>검색 결과 {list.totalCount ?? 0}건 · 제목 · 내용 · 태그에서 찾았어요</span>
                </p>
              ) : null}
              {list.nodes.length === 0 ? (
                <div className={s.empty}>{empty}</div>
              ) : (
                <>
                  <ul className={s.list} aria-label={`${typeLabel(type)} 글 목록`}>
                    {list.nodes.map((post) => (
                      <PostListItem key={post.id} post={post} q={q} type={type} />
                    ))}
                  </ul>
                  {list.nodes.some((p) => !p.isRecord) ? <p className={s.notRecordFoot}>{`인증 미포함: ${NOT_RECORD_TIP}`}</p> : null}
                  <LoadMore
                    hasMore={list.hasMore}
                    loading={list.loadingMore}
                    error={list.loadMoreError}
                    onLoadMore={list.loadMore}
                    endText={list.nodes.length > DEFAULT_PAGE_SIZE ? undefined : null}
                  />
                </>
              )}
            </>,
          )
        }
      </QueryBoundary>
    </PageContainer>
  );
}
