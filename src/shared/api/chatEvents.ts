/**
 * 팀 채팅과 알림의 소식 읽기 (백엔드 chat/dto/ChatChannelEvent · ChatTeamChannelEvent, notification/dto/NotificationPush). 실시간 소식은 브리지를 거치지 않으므로 여기서 화면 계약 모양으로 바꾼다.
 * 서버의 메시지 하나(ChatMessage)를 화면 모양으로 바꾸는 일은 브리지와 함께 쓴다.
 */
import type { ChatAttachment, ChatBot, ChatMessage, ChatPerson } from '@/domain/chatMessages';

/** id는 GraphQL도 실시간 소식도 문자열이다(백엔드 2차부터). 숫자로 와도 같은 회원으로 읽는다 */
export type BackendChatPerson = { id: string | number; nickname: string; githubLogin: string; profileImageUrl: string | null };
export type BackendChatMessage = {
  id: string;
  channelId: string;
  parentId: string | null;
  author: BackendChatPerson | null;
  bot: ChatBot | null;
  content: string;
  mentions: BackendChatPerson[];
  mentionAll: boolean;
  replyCount: number;
  lastReplyAt: string | null;
  createdAt: string;
  editedAt: string | null;
  deleted: boolean;
  attachments: Omit<ChatAttachment, 'receivedAt'>[];
  clientId: string | null;
};

const toPerson = (p: BackendChatPerson): ChatPerson => ({ id: String(p.id), nickname: p.nickname, githubLogin: p.githubLogin, profileImageUrl: p.profileImageUrl ?? null });

export const toChatMessage = (m: BackendChatMessage, receivedAt: number): ChatMessage => ({
  id: m.id,
  channelId: String(m.channelId),
  parentId: m.parentId ?? null,
  author: m.author ? toPerson(m.author) : null,
  bot: m.bot ? { repo: m.bot.repo, issueNumber: m.bot.issueNumber ?? null, issueUrl: m.bot.issueUrl ?? null } : null,
  content: m.content,
  mentions: (m.mentions ?? []).map(toPerson),
  mentionAll: m.mentionAll === true,
  replyCount: m.replyCount ?? 0,
  lastReplyAt: m.lastReplyAt ?? null,
  createdAt: m.createdAt,
  editedAt: m.editedAt ?? null,
  deleted: m.deleted,
  attachments: (m.attachments ?? []).map(({ id, kind, name, size, url, downloadUrl }) => ({ id, kind, name, size, url, downloadUrl, receivedAt })),
  clientId: m.clientId ?? null,
});

export type ChatEvent =
  /** 최상위 메시지. 답글이 남은 메시지를 지우면 deleted로 바뀐 updated가 온다 */
  | { type: 'created' | 'updated'; message: ChatMessage }
  | { type: 'deleted'; channelId: string; messageId: string }
  /** 답글. message.parentId가 원래 메시지다 */
  | { type: 'replyCreated' | 'replyUpdated'; message: ChatMessage & { parentId: string } }
  | { type: 'replyDeleted'; channelId: string; parentId: string; messageId: string }
  /** 원래 메시지의 남은 답글 수와 마지막 답글 시각. 답글이 달리거나 지워진 바로 뒤에 온다 */
  | { type: 'threadUpdated'; channelId: string; messageId: string; replyCount: number; lastReplyAt: string | null }
  | { type: 'channelSaved'; channelId: string; name: string }
  | { type: 'channelDeleted'; channelId: string };

type Raw = Record<string, unknown>;
const isRecord = (v: unknown): v is Raw => typeof v === 'object' && v !== null;
const isId = (v: unknown): v is string | number => (typeof v === 'string' && v !== '') || typeof v === 'number';

const isMessage = (v: unknown): v is BackendChatMessage =>
  isRecord(v) && isId(v.id) && isId(v.channelId) && typeof v.content === 'string' && typeof v.createdAt === 'string' && typeof v.deleted === 'boolean' && (v.author == null || (isRecord(v.author) && isId(v.author.id)));

/** 소식 하나. 모르는 종류와 꼴이 틀린 것은 null이다 */
export function parseChatEvent(body: unknown): ChatEvent | null {
  if (!isRecord(body)) return null;
  switch (body.type) {
    case 'MESSAGE_CREATED':
    case 'MESSAGE_UPDATED': {
      if (!isMessage(body.message)) return null;
      const message = toChatMessage(body.message, Date.now());
      const isNew = body.type === 'MESSAGE_CREATED';
      const { parentId } = message;
      return parentId === null ? { type: isNew ? 'created' : 'updated', message } : { type: isNew ? 'replyCreated' : 'replyUpdated', message: { ...message, parentId } };
    }
    case 'MESSAGE_DELETED':
      if (!isId(body.channelId) || !isId(body.messageId)) return null;
      return isId(body.parentId)
        ? { type: 'replyDeleted', channelId: String(body.channelId), parentId: String(body.parentId), messageId: String(body.messageId) }
        : { type: 'deleted', channelId: String(body.channelId), messageId: String(body.messageId) };
    case 'THREAD_UPDATED':
      return isId(body.channelId) && isId(body.messageId) && typeof body.replyCount === 'number'
        ? { type: 'threadUpdated', channelId: String(body.channelId), messageId: String(body.messageId), replyCount: body.replyCount, lastReplyAt: typeof body.lastReplyAt === 'string' ? body.lastReplyAt : null }
        : null;
    case 'CHANNEL_CREATED':
    case 'CHANNEL_RENAMED':
      return isId(body.channelId) && typeof body.name === 'string' ? { type: 'channelSaved', channelId: String(body.channelId), name: body.name } : null;
    case 'CHANNEL_DELETED':
      return isId(body.channelId) ? { type: 'channelDeleted', channelId: String(body.channelId) } : null;
    default:
      return null;
  }
}

/** 구독 주소 (ChatRealtimePublisher) */
export const chatTopics = {
  channel: (channelId: string) => `/topic/channels/${channelId}`,
  team: (teamId: string) => `/topic/teams/${teamId}/channels`,
};
