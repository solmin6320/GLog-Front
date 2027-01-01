/**
 * 알림 목록과 읽음 (흐름문구 49-17 · 49-18). 목록을 연 것만으로는 읽음이 되지 않는다.
 */
import { useCallback, useEffect, useRef } from 'react';
import type { ApolloClient } from '@apollo/client';
import { useApolloClient } from '@apollo/client/react';
import { prepend, type AppNotification } from '@/domain/notifications';
import type { NotificationListQueryQuery } from '@/gql/graphql';
import { DEFAULT_PAGE_SIZE, useAction, usePagedList } from '@/shared/api';
import { realtimeHub } from '@/shared/api/realtimeHub';
import { NotificationListQuery, NotificationMarkAllRead, NotificationMarkRead } from './api';
import { readUnread, useNotificationFeed, useUnreadCount, writeUnread } from './live';

type Connection = NotificationListQueryQuery['myNotifications'];
type Node = Connection['nodes'][number];

const FIRST_PAGE = { query: NotificationListQuery, variables: { first: DEFAULT_PAGE_SIZE } } as const;

/** 캐시는 __typename으로 줄을 가린다. 생성한 타입에는 없는 필드라 모양을 바꿔 넘긴다 */
const typed = <T extends object>(name: string, o: T): T => ({ __typename: name, ...o });
const toNode = (n: AppNotification): Node => typed('Notification', { ...n, actor: n.actor && typed('NotificationActor', n.actor) });

/** 목록이 캐시에 있을 때만 바꾼다 */
const change = (client: ApolloClient, fn: (list: Connection) => Connection) =>
  client.cache.updateQuery(FIRST_PAGE, (data) => (data ? { ...data, myNotifications: fn(data.myNotifications) } : undefined));

const setRead = (client: ApolloClient, ids: readonly string[], read: boolean) => {
  const wanted = new Set(ids);
  change(client, (list) => ({ ...list, nodes: list.nodes.map((n) => (wanted.has(n.id) && n.read !== read ? { ...n, read } : n)) }));
};

/** 새로 받은 첫 페이지를 보던 목록에 얹는다. 이어지면 더 불러온 아래쪽을 그대로 두고, 이어지지 않으면 새것으로 바꾼다 */
function onto(fresh: Connection, shown: Connection): Connection {
  const ids = new Set(fresh.nodes.map((n) => n.id));
  const last = shown.nodes.findLastIndex((n) => ids.has(n.id));
  if (last < 0) return fresh;
  return { ...shown, nodes: [...fresh.nodes, ...shown.nodes.slice(last + 1)] };
}

export function useNotifications() {
  const client = useApolloClient();
  const list = usePagedList(NotificationListQuery, { variables: {}, select: (d) => d.myNotifications });
  const unread = useUnreadCount();
  /** 화면을 연 뒤 온 것. 그보다 먼저 떠난 조회의 답이 늦게 와 목록을 바꿔도 사라지지 않게 한다 */
  const arrived = useRef<Node[]>([]);

  const refresh = useCallback(async () => {
    if (!(await realtimeHub.mayRead())) return;
    try {
      const { data } = await client.query({ ...FIRST_PAGE, fetchPolicy: 'no-cache' });
      if (data) change(client, (shown) => onto(data.myNotifications, shown));
    } catch {
      // 저절로 하는 조회다 — 보이던 목록을 둔다
    }
  }, [client]);

  useNotificationFeed({
    onPush({ notification }) {
      // 수만 바뀌었다 — 다른 탭이나 채팅에서 읽었다. 어느 줄인지는 오지 않는다
      if (!notification) return void refresh();
      const node = toNode(notification);
      arrived.current = [node, ...arrived.current];
      change(client, (shown) => ({ ...shown, nodes: [...prepend(shown.nodes, node)] }));
    },
    refresh: () => void refresh(),
  });

  const { data, nodes } = list;
  useEffect(() => {
    if (!data) return;
    const missing = arrived.current.filter((n) => !nodes.some((x) => x.id === n.id));
    arrived.current = [];
    if (missing.length > 0) change(client, (shown) => ({ ...shown, nodes: [...missing, ...shown.nodes] }));
  }, [client, data, nodes]);

  /** 읽음으로 바꾼다. 화면은 답을 기다리지 않고 간다. 실패하면 표시만 되돌린다 */
  const markRead = useCallback(
    (id: string) => {
      setRead(client, [id], true);
      client.mutate({ mutation: NotificationMarkRead, variables: { ids: [id] } }).then(
        ({ data: d }) => {
          if (d) writeUnread(client, d.markNotificationsRead);
        },
        () => {
          setRead(client, [id], false);
          void readUnread(client);
        },
      );
    },
    [client],
  );

  /** [모두 읽음]. 답을 기다리지 않고 표시를 지우고, 실패하면 되돌린다. 문구는 공용이다 */
  const all = useAction(async () => {
    const ids = nodes.flatMap((n) => (n.read ? [] : [n.id]));
    const before = unread;
    setRead(client, ids, true);
    writeUnread(client, 0);
    try {
      const { data: d } = await client.mutate({ mutation: NotificationMarkAllRead });
      if (d) writeUnread(client, d.markAllNotificationsRead);
    } catch (err) {
      setRead(client, ids, false);
      if (before !== null) writeUnread(client, before);
      void readUnread(client);
      throw err;
    }
  });

  const hasUnread = (unread ?? 0) > 0 || nodes.some((n) => !n.read);
  return { list, hasUnread, markRead, markAllRead: all.run };
}
