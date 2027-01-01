/** 브리지: 사이트 안 알림 (흐름문구 49-17 ~ 49-19, 백엔드 notification.graphqls). 실시간 소식은 브리지를 거치지 않고 같은 함수로 모양을 맞춘다 */
import { isKnownKind, toNotification, type BackendNotification } from '@/shared/api/notificationEvents';
import { ask } from './backend';

type Op = (vars: Record<string, unknown>, auth: string | null) => Promise<Record<string, unknown>>;

const FIELDS = 'id type accessible teamId teamName channelId channelName messageId parentId actor { id nickname profileImageUrl } preview createdAt read';

const notification = (raw: BackendNotification) => {
  const n = toNotification(raw);
  return { __typename: 'Notification', ...n, actor: n.actor && { __typename: 'NotificationActor', ...n.actor } };
};

const unread: Op = (_v, auth) => ask('{ unreadNotificationCount }', {}, auth);

/** 백엔드는 한 번에 20개로 고정이다. 이 화면이 모르는 종류는 뺀다 */
const list: Op = async ({ after }, auth) => {
  const { myNotifications: page } = await ask<{ myNotifications: { items: BackendNotification[]; nextCursor: string | null } }>(
    `query($after: String) { myNotifications(after: $after) { items { ${FIELDS} } nextCursor } }`,
    { after: after ?? null },
    auth,
  );
  return {
    myNotifications: {
      __typename: 'NotificationConnection',
      nodes: page.items.filter((n) => isKnownKind(n.type)).map(notification),
      pageInfo: { __typename: 'PageInfo', hasNextPage: page.nextCursor !== null, endCursor: page.nextCursor },
    },
  };
};

const markRead: Op = ({ ids }, auth) => ask('mutation($ids: [ID!]!) { markNotificationsRead(ids: $ids) }', { ids }, auth);
const markAllRead: Op = (_v, auth) => ask('mutation { markAllNotificationsRead }', {}, auth);

export const NOTIFICATION_BRIDGED: Record<string, Op> = {
  NotificationUnreadQuery: unread,
  NotificationListQuery: list,
  NotificationMarkRead: markRead,
  NotificationMarkAllRead: markAllRead,
};
