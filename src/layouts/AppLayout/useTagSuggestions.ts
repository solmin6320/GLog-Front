import { skipToken, useQuery } from '@apollo/client/react';
import { PostTagsQuery } from '@/features/posts/api';
import { postTypeToEnum, type PostTypeParam } from '@/shared/lib/paths';

export type TagSuggestions = { type: PostTypeParam; tags: string[] };

/** 종류마다 앞에서 이만큼 (사용자 결정 U-W2, 2026-12-22) */
const PER_TYPE = 3;

/**
 * 헤더 검색 빈 칸 추천 — 자주 쓰는 태그 (흐름문구 39절). 많이 '검색된' 태그가 아니라 글에 많이 쓴 태그다.
 * - 게시판 태그 줄과 같은 조회 · 같은 캐시라 두 곳의 순서가 늘 같다. 캐시에 있으면 부르지 않는다(cache-first)
 * - 검색이 열려 있을 때만 부른다. 실패했으면 다음에 열 때 다시 부른다
 * - 둘 다 끝난 뒤 한 번에 준다 — 먼저 온 묶음 위로 다른 묶음이 끼어들지 않게. 실패했거나 0개인 묶음은 뺀다
 */
export function useTagSuggestions(open: boolean, devlogFirst: boolean): TagSuggestions[] {
  const optionsOf = (type: PostTypeParam) =>
    open ? ({ variables: { type: postTypeToEnum(type) }, fetchPolicy: 'cache-first' } as const) : skipToken;
  const troubleshooting = useQuery(PostTagsQuery, optionsOf('troubleshooting'));
  const devlog = useQuery(PostTagsQuery, optionsOf('devlog'));

  const results = [troubleshooting, devlog];
  if (!open || results.some((r) => !r.data && !r.error)) return [];
  const groups = (['troubleshooting', 'devlog'] as const).map((type, i) => ({
    type,
    tags: (results[i]?.data?.popularTags ?? []).slice(0, PER_TYPE).map((t) => t.tag),
  }));
  return (devlogFirst ? groups.reverse() : groups).filter((g) => g.tags.length > 0);
}
