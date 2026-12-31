/**
 * 알림을 지금 값으로 지키는 일 (흐름문구 49-17). 종(모든 화면)과 알림 화면이 함께 쓴다. 실시간 연결은 shared/api/realtimeHub.ts가 갖는다.
 * - 안 읽은 수는 Apollo 캐시 한 자리에 둔다. 서버가 준 수로 덮어쓰고 화면이 스스로 더하거나 빼지 않는다
 * - 끊긴 동안의 소식은 오지 않는다. 연결될 때와 탭으로 돌아올 때 새로 읽는다
 */
import { useCallback, useEffect, useRef } from 'react';
import type { ApolloClient } from '@apollo/client';
import { useApolloClient, useQuery } from '@apollo/client/react';
import type { NotificationPush } from '@/shared/api/notificationEvents';
import { realtimeHub } from '@/shared/api/realtimeHub';
import { NotificationUnreadQuery } from './api';

/** 탭으로 돌아왔을 때 마지막으로 읽은 지 이 안이면 다시 읽지 않는다 (채팅의 채널 목록과 같은 값, 49-10) */
const REREAD_GAP_MS = 5_000;

/** 수를 바꾼 차례. 조회가 나가 있는 동안 소식이 왔으면 그 조회의 답은 옛것이다 */
let changes = 0;

export function writeUnread(client: ApolloClient, count: number): void {
  changes += 1;
  client.writeQuery({ query: NotificationUnreadQuery, data: { unreadNotificationCount: count } });
}

/** 지금 수를 새로 받는다. 저절로 하는 조회라 실패해도 말하지 않고 보이던 수를 둔다 */
export async function readUnread(client: ApolloClient): Promise<void> {
  if (!(await realtimeHub.mayRead())) return;
  const before = changes;
  try {
    const { data } = await client.query({ query: NotificationUnreadQuery, fetchPolicy: 'no-cache' });
    if (data && before === changes) writeUnread(client, data.unreadNotificationCount);
  } catch {
    // 보이던 수를 둔다
  }
}

/** 새 소식을 듣고, 놓쳤을 수 있을 때(연결됨 · 탭으로 돌아옴) refresh를 부른다 */
export function useNotificationFeed(o: { onPush(push: NotificationPush): void; refresh(): void }): void {
  const latest = useRef(o);
  useEffect(() => {
    latest.current = o;
  });
  useEffect(() => {
    let readAt = Date.now();
    const refresh = () => {
      readAt = Date.now();
      latest.current.refresh();
    };
    const onVisibility = () => {
      // 세션이 멈춘 동안(로그인이 풀림 · 정지)은 묻지 않는다. 풀리면 연결되면서 읽는다
      if (document.visibilityState === 'visible' && realtimeHub.isEnabled() && Date.now() - readAt >= REREAD_GAP_MS) refresh();
    };
    const off = realtimeHub.listen({ onPush: (push) => latest.current.onPush(push), onOpen: refresh });
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      off();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
}

/** 캐시에 있는 안 읽은 수. 아직 모르면 null */
export function useUnreadCount(): number | null {
  const { data } = useQuery(NotificationUnreadQuery, { fetchPolicy: 'cache-only', nextFetchPolicy: 'cache-only' });
  return data?.unreadNotificationCount ?? null;
}

/** 종의 숫자 — 화면에 하나만 둔다. 받아 오고, 소식대로 바꾼다 */
export function useLiveUnreadCount(): number | null {
  const client = useApolloClient();
  const read = useCallback(() => void readUnread(client), [client]);
  useEffect(read, [read]);
  useNotificationFeed({ onPush: (push) => writeUnread(client, push.unreadCount), refresh: read });
  return useUnreadCount();
}
