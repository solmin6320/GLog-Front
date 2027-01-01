/**
 * 사이트 안 알림 (흐름문구 49-17 ~ 49-19). '공지(notice)'와 다르다.
 */
import { paths } from '@/shared/lib/paths';

export type NotificationKind = 'CHANNEL_MESSAGE' | 'MENTION' | 'THREAD_REPLY' | 'BOT' | 'TEAM_LEADER_ASSIGNED';
export type NotificationActor = { id: string; nickname: string; profileImageUrl: string | null };

export type AppNotification = {
  id: string;
  type: NotificationKind;
  /** 지금 그 팀의 팀원인가. false면 아래 팀 ~ 미리보기가 모두 null이다 */
  accessible: boolean;
  teamId: string | null;
  teamName: string | null;
  channelId: string | null;
  /** 채널이 지워졌으면 null */
  channelName: string | null;
  messageId: string | null;
  /** 답글이면 원래(최상위) 메시지 id */
  parentId: string | null;
  /** 이슈 소식 · 팀장이 됨 · 모르는 회원이면 null */
  actor: NotificationActor | null;
  preview: string | null;
  createdAt: string;
  read: boolean;
};

/** 누르면 가는 곳 (49-19). 볼 수 없는 알림이면 null — 누를 수 없다 */
export function notificationPath(n: AppNotification): string | null {
  const { teamId, channelId, messageId } = n;
  if (!n.accessible || !teamId) return null;
  if (n.type === 'TEAM_LEADER_ASSIGNED') return paths.team(teamId);
  if (!channelId || n.channelName === null) return paths.teamChat(teamId);
  return paths.teamChatChannel(teamId, channelId, { thread: n.parentId, message: messageId });
}

/** 새로 온 알림을 맨 위에. 이미 있으면 그대로 둔다 */
export const prepend = <T extends { id: string }>(list: readonly T[], n: T): readonly T[] => (list.some((x) => x.id === n.id) ? list : [n, ...list]);
