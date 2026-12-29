/**
 * 채팅 밖의 화면이 보이는 안 읽은 채팅 수 (흐름문구 49-4). 채팅 화면과 따로 둔다 — 이 파일을 가져다 써도 실시간 연결 라이브러리가 딸려 오지 않는다.
 */
import { useMemo } from 'react';
import { useQuery } from '@apollo/client/react';
import { graphql } from '@/gql';

/**
 * 팀마다 안 읽은 채팅 수 (49-4) — 팀 현황판 [팀 채팅] · 내 팀 카드 [채팅] · [팀 바꾸기] 목록. 화면이나 목록을 열 때마다 새로 받는다.
 * 현황판 · 내 팀의 조회에 더하지 않고 따로 묻는다: 이 수를 받지 못해도 그 화면은 그대로 보여야 하고(숫자만 그리지 않는다),
 * 현황판 조회(teamBoard)는 팀원이 아닌 회원도 써서 Team을 함께 물을 수 없다. 요청이 하나 늘고 복잡도는 5다.
 */
const ChatTeamUnreadQuery = graphql(`
  query ChatTeamUnreadQuery {
    myTeams {
      id
      name
      imageUrl
      unreadChatCount
    }
  }
`);

/**
 * 팀 id → 안 읽은 수. 화면이나 목록이 나타날 때마다 새로 받는다. 0 · 지금 팀원이 아님 · 받지 못함은 들어 있지 않다(숫자를 그리지 않는다).
 * skip = 아직 보이지 않는 목록([팀 바꾸기]를 열기 전)
 */
export function useChatUnread({ skip = false }: { skip?: boolean } = {}): ReadonlyMap<string, number> {
  const { data } = useQuery(ChatTeamUnreadQuery, { fetchPolicy: 'no-cache', skip });
  return useMemo(() => new Map(data?.myTeams.flatMap((t): [string, number][] => (t.unreadChatCount ? [[t.id, t.unreadChatCount]] : [])) ?? []), [data]);
}
