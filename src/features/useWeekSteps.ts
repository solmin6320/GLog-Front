import { useState } from 'react';
import type { PagedList } from '@/shared/api';

/** 판정 목록은 처음에 4주, [더 보기]마다 4주씩 보인다 (사용자 결정 2026-12-31). 세는 것은 묶기 전 주 수다 */
export const WEEK_STEP = 4;

/**
 * 내 활동 '지난 판정'과 프로필 '주간 판정 이력'이 함께 쓴다 — 받은 주를 4주씩만 내준다.
 * 서버 한 쪽은 20주로 고정이고 화면이 보낸 first는 브리지가 버린다. 그래서 4주씩 묻지 않고 받은 것을 나눠 보인다.
 * 받은 것으로 4주를 채울 수 없을 때만 다음 쪽을 묻고, 답이 오면 4주를 한꺼번에 늘린다. 묻지 못하면 보이던 줄은 그대로다(loadMoreError).
 * nodes가 보이는 주뿐이라 각주도 보이는 주를 따른다. 화면을 떠나면 4주로 돌아간다 — 다른 회원으로 바뀔 수 있는 자리는 key를 준다.
 */
export function useWeekSteps<TData, TNode>(list: PagedList<TData, TNode>): PagedList<TData, TNode> {
  const [want, setWant] = useState(WEEK_STEP);
  const received = list.nodes.length;
  /** 받은 것보다 많이 보이려 하고 서버에 더 있다 → 답이 올 때까지 앞 단계에 머문다 */
  const short = want > received && list.hasMore;
  const shown = Math.min(received, short ? want - WEEK_STEP || received : want);

  const loadMore = () => {
    if (list.loadingMore) return;
    const next = short ? want : want + WEEK_STEP;
    setWant(next);
    if (next > received && list.hasMore) list.loadMore();
  };

  return { ...list, nodes: shown < received ? list.nodes.slice(0, shown) : list.nodes, hasMore: shown < received || list.hasMore, loadMore };
}
