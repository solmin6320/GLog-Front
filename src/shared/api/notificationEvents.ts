/** 내 알림의 소식 읽기 (백엔드 notification/dto/NotificationPush). GraphQL의 알림과 같은 모양이라 브리지와 함께 쓴다 */
import type { AppNotification, NotificationKind } from '@/domain/notifications';

export type BackendNotification = AppNotification;

/** notification이 null이면 수만 바뀐 것이다 — 채널이나 스레드를 읽었다 */
export type NotificationPush = { notification: AppNotification | null; unreadCount: number };

const KINDS: readonly string[] = ['CHANNEL_MESSAGE', 'MENTION', 'THREAD_REPLY', 'BOT', 'TEAM_LEADER_ASSIGNED'] satisfies NotificationKind[];

export const isKnownKind = (type: string): type is NotificationKind => KINDS.includes(type);

export const toNotification = (n: BackendNotification): AppNotification => ({
  id: n.id,
  type: n.type,
  accessible: n.accessible,
  teamId: n.teamId ?? null,
  teamName: n.teamName ?? null,
  channelId: n.channelId ?? null,
  channelName: n.channelName ?? null,
  messageId: n.messageId ?? null,
  parentId: n.parentId ?? null,
  actor: n.actor ? { id: String(n.actor.id), nickname: n.actor.nickname, profileImageUrl: n.actor.profileImageUrl ?? null } : null,
  preview: n.preview ?? null,
  createdAt: n.createdAt,
  read: n.read,
});

type Raw = Record<string, unknown>;
const isRecord = (v: unknown): v is Raw => typeof v === 'object' && v !== null;

const isNotification = (v: unknown): v is BackendNotification =>
  isRecord(v) && typeof v.id === 'string' && typeof v.type === 'string' && isKnownKind(v.type) && typeof v.accessible === 'boolean' && typeof v.createdAt === 'string' && typeof v.read === 'boolean';

/** 꼴이 틀리면 null. 모르는 종류의 알림이면 수만 쓴다 */
export function parseNotificationPush(body: unknown): NotificationPush | null {
  if (!isRecord(body) || typeof body.unreadCount !== 'number') return null;
  return { notification: isNotification(body.notification) ? toNotification(body.notification) : null, unreadCount: body.unreadCount };
}
