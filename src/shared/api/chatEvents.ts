/**
 * 팀 채팅 소식 읽기 (백엔드 chat/dto/ChatChannelEvent · ChatTeamChannelEvent). 실시간 소식은 브리지를 거치지 않으므로 여기서 화면 계약 모양으로 바꾼다.
 * 서버의 메시지 하나(ChatMessage)를 화면 모양으로 바꾸는 일은 브리지와 함께 쓴다.
 */
import type { ChatMessage, ChatPerson } from '@/domain/chatMessages';

/** GraphQL은 id를 문자열로, 실시간 소식은 author.id를 숫자로 준다(TeamPersonResponse.id가 Long) */
export type BackendChatPerson = { id: string | number; nickname: string; githubLogin: string; profileImageUrl: string | null };
export type BackendChatMessage = {
  id: string;
  channelId: string;
  author: BackendChatPerson | null;
  content: string;
  createdAt: string;
  editedAt: string | null;
  deleted: boolean;
  clientId: string | null;
};

const toPerson = (p: BackendChatPerson): ChatPerson => ({ id: String(p.id), nickname: p.nickname, githubLogin: p.githubLogin, profileImageUrl: p.profileImageUrl ?? null });

export const toChatMessage = (m: BackendChatMessage): ChatMessage => ({
  id: m.id,
  channelId: String(m.channelId),
  author: m.author ? toPerson(m.author) : null,
  content: m.content,
  createdAt: m.createdAt,
  editedAt: m.editedAt ?? null,
  deleted: m.deleted,
  clientId: m.clientId ?? null,
});

export type ChatEvent =
  | { type: 'created' | 'updated'; message: ChatMessage }
  | { type: 'deleted'; channelId: string; messageId: string }
  | { type: 'channelSaved'; channelId: string; name: string }
  | { type: 'channelDeleted'; channelId: string };

type Raw = Record<string, unknown>;
const isRecord = (v: unknown): v is Raw => typeof v === 'object' && v !== null;
const isId = (v: unknown): v is string | number => (typeof v === 'string' && v !== '') || typeof v === 'number';

const isMessage = (v: unknown): v is BackendChatMessage & { parentId?: string | null } =>
  isRecord(v) && isId(v.id) && isId(v.channelId) && typeof v.content === 'string' && typeof v.createdAt === 'string' && typeof v.deleted === 'boolean' && (v.author == null || (isRecord(v.author) && isId(v.author.id)));

/**
 * 소식 하나. 1단계 화면이 쓰지 않는 것 — 답글(parentId가 있음)의 모든 소식, THREAD_UPDATED, 모르는 종류 — 은 null이다(49-5).
 */
export function parseChatEvent(body: unknown): ChatEvent | null {
  if (!isRecord(body)) return null;
  switch (body.type) {
    case 'MESSAGE_CREATED':
    case 'MESSAGE_UPDATED':
      if (!isMessage(body.message) || body.message.parentId) return null;
      return { type: body.type === 'MESSAGE_CREATED' ? 'created' : 'updated', message: toChatMessage(body.message) };
    case 'MESSAGE_DELETED':
      return isId(body.channelId) && isId(body.messageId) && !body.parentId ? { type: 'deleted', channelId: String(body.channelId), messageId: String(body.messageId) } : null;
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
