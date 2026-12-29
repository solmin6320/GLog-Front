/**
 * 브리지: 팀 채팅 1단계 (흐름문구 49절, 백엔드 chat.graphqls). 답글 · 알림 끄기 · 첨부는 2 · 3단계에서 등록한다.
 * 실시간 소식은 브리지를 거치지 않는다 — shared/api/realtime.ts가 받고 chatEvents.ts가 같은 모양으로 바꾼다.
 */
import type { ChatMessage } from '@/domain/chatMessages';
import { toChatMessage, type BackendChatMessage } from '@/shared/api/chatEvents';
import { ask, BackendUnreachable, BridgeError, callBackend, type GqlError, type GqlResult } from './backend';

type Op = (vars: Record<string, unknown>, auth: string | null) => Promise<Record<string, unknown>>;

const MESSAGE_FIELDS = 'id channelId author { id nickname githubLogin profileImageUrl } content createdAt editedAt deleted clientId';
const CHANNEL_FIELDS = 'id name unreadCount';

type BackendChannel = { id: string; name: string; unreadCount: number };

const channel = (c: BackendChannel) => ({ __typename: 'ChatChannel', ...c });
const message = (raw: BackendChatMessage) => {
  const m: ChatMessage = toChatMessage(raw);
  return { __typename: 'ChatMessage', ...m, author: m.author && { __typename: 'TeamPerson', ...m.author } };
};

const channels: Op = async ({ teamId }, auth) => {
  const d = await ask<{ teamChannels: BackendChannel[] }>(`query($teamId: ID!) { teamChannels(teamId: $teamId) { ${CHANNEL_FIELDS} } }`, { teamId }, auth);
  return { teamChannels: d.teamChannels.map(channel) };
};

const messages: Op = async ({ channelId, after }, auth) => {
  const d = await ask<{ chatMessages: { items: BackendChatMessage[]; nextCursor: string | null } }>(
    `query($channelId: ID!, $after: String) { chatMessages(channelId: $channelId, after: $after) { items { ${MESSAGE_FIELDS} } nextCursor } }`,
    { channelId, after: after ?? null },
    auth,
  );
  return { chatMessages: { __typename: 'ChatMessagePage', items: d.chatMessages.items.map(message), nextCursor: d.chatMessages.nextCursor } };
};

/** 내 팀마다 안 읽은 채팅 수 — 내 팀 카드 · 현황판 · 팀 바꾸기 목록이 함께 쓴다(49-4) */
const teamUnread: Op = async (_v, auth) => {
  const d = await ask<{ myTeams: { id: string; name: string; imageUrl: string | null; unreadChatCount: number | null }[] }>(`{ myTeams { id name imageUrl unreadChatCount } }`, {}, auth);
  return { myTeams: d.myTeams.map((t) => ({ __typename: 'Team', ...t })) };
};

/** 1008로 닫힌 뒤의 첫 물음(49-10). 정지 회원에게도 정상으로 온다 */
const whoAmI: Op = async (_v, auth) => {
  if (!auth) return { me: null };
  const { me } = await ask<{ me: { id: string; status: string } }>(`{ me { id status } }`, {}, auth);
  return { me: { __typename: 'Me', id: me.id, status: me.status } };
};

const NO_ANSWER: GqlError = { message: 'no graphql answer', extensions: { code: 'NO_ANSWER', classification: 'INTERNAL_ERROR' } };

/**
 * 보내기만 '답을 못 받음'과 '거절당함'을 가른다(49-8). GraphQL 답이 아니면(앞단의 502 등) 이미 저장됐을 수 있어 NO_ANSWER로 알린다.
 * 연결 끊김(BackendUnreachable)은 다른 연산처럼 NETWORK가 된다
 */
const send: Op = async ({ channelId, content, clientId }, auth) => {
  let r: GqlResult<{ sendChatMessage: BackendChatMessage }>;
  try {
    r = await callBackend(
      `mutation($channelId: ID!, $content: String!, $clientId: String) { sendChatMessage(channelId: $channelId, content: $content, clientId: $clientId) { ${MESSAGE_FIELDS} } }`,
      { channelId, content, clientId },
      auth,
    );
  } catch (e) {
    throw e instanceof BackendUnreachable ? e : new BridgeError([NO_ANSWER]);
  }
  if (r.errors?.length) throw new BridgeError(r.errors);
  if (!r.data) throw new BridgeError([NO_ANSWER]);
  return { sendChatMessage: message(r.data.sendChatMessage) };
};

const edit: Op = async ({ messageId, content }, auth) => {
  const d = await ask<{ editChatMessage: BackendChatMessage }>(
    `mutation($messageId: ID!, $content: String!) { editChatMessage(messageId: $messageId, content: $content) { ${MESSAGE_FIELDS} } }`,
    { messageId, content },
    auth,
  );
  return { editChatMessage: message(d.editChatMessage) };
};

const remove: Op = ({ messageId }, auth) => ask(`mutation($messageId: ID!) { deleteChatMessage(messageId: $messageId) }`, { messageId }, auth);

const markRead: Op = async ({ channelId, messageId }, auth) => {
  const d = await ask<{ markChannelRead: BackendChannel }>(
    `mutation($channelId: ID!, $messageId: ID!) { markChannelRead(channelId: $channelId, messageId: $messageId) { ${CHANNEL_FIELDS} } }`,
    { channelId, messageId },
    auth,
  );
  return { markChannelRead: channel(d.markChannelRead) };
};

const createChannel: Op = async ({ teamId, name }, auth) => {
  const d = await ask<{ createChatChannel: BackendChannel }>(
    `mutation($teamId: ID!, $name: String!) { createChatChannel(teamId: $teamId, name: $name) { ${CHANNEL_FIELDS} } }`,
    { teamId, name },
    auth,
  );
  return { createChatChannel: channel(d.createChatChannel) };
};

const renameChannel: Op = async ({ channelId, name }, auth) => {
  const d = await ask<{ renameChatChannel: BackendChannel }>(
    `mutation($channelId: ID!, $name: String!) { renameChatChannel(channelId: $channelId, name: $name) { ${CHANNEL_FIELDS} } }`,
    { channelId, name },
    auth,
  );
  return { renameChatChannel: channel(d.renameChatChannel) };
};

const deleteChannel: Op = ({ channelId }, auth) => ask(`mutation($channelId: ID!) { deleteChatChannel(channelId: $channelId) }`, { channelId }, auth);

export const CHAT_BRIDGED: Record<string, Op> = {
  ChatChannelsQuery: channels,
  ChatMessagesQuery: messages,
  ChatTeamUnreadQuery: teamUnread,
  ChatWhoAmIQuery: whoAmI,
  ChatSendMessage: send,
  ChatEditMessage: edit,
  ChatDeleteMessage: remove,
  ChatMarkRead: markRead,
  ChatCreateChannel: createChannel,
  ChatRenameChannel: renameChannel,
  ChatDeleteChannel: deleteChannel,
};
