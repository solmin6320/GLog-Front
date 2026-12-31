/**
 * 브리지: 팀 채팅 1 · 2단계 (흐름문구 49절, 백엔드 chat.graphqls · notification.graphqls). 첨부 · 이슈 소식은 3단계에서 등록한다.
 * 실시간 소식은 브리지를 거치지 않는다 — shared/api/realtime.ts가 받고 chatEvents.ts가 같은 모양으로 바꾼다.
 */
import type { ChatMessage, ChatPerson } from '@/domain/chatMessages';
import { toChatMessage, type BackendChatMessage } from '@/shared/api/chatEvents';
import { ask, BackendUnreachable, BridgeError, callBackend, type GqlError, type GqlResult } from './backend';

type Op = (vars: Record<string, unknown>, auth: string | null) => Promise<Record<string, unknown>>;

const PERSON_FIELDS = 'id nickname githubLogin profileImageUrl';
const MESSAGE_FIELDS = `id channelId parentId author { ${PERSON_FIELDS} } content mentions { ${PERSON_FIELDS} } mentionAll replyCount lastReplyAt createdAt editedAt deleted clientId`;
const PAGE_FIELDS = `items { ${MESSAGE_FIELDS} } nextCursor prevCursor`;
const CHANNEL_FIELDS = 'id name unreadCount muted';

type BackendChannel = { id: string; name: string; unreadCount: number; muted: boolean };
type BackendPage = { items: BackendChatMessage[]; nextCursor: string | null; prevCursor: string | null };

const channel = (c: BackendChannel) => ({ __typename: 'ChatChannel', ...c });
const message = (raw: BackendChatMessage) => {
  const m: ChatMessage = toChatMessage(raw);
  return { __typename: 'ChatMessage', ...m, author: m.author && { __typename: 'TeamPerson', ...m.author }, mentions: m.mentions.map((p) => ({ __typename: 'TeamPerson', ...p })) };
};
const page = (p: BackendPage) => ({ __typename: 'ChatMessagePage', items: p.items.map(message), nextCursor: p.nextCursor, prevCursor: p.prevCursor });

const channels: Op = async ({ teamId }, auth) => {
  const d = await ask<{ teamChannels: BackendChannel[] }>(`query($teamId: ID!) { teamChannels(teamId: $teamId) { ${CHANNEL_FIELDS} } }`, { teamId }, auth);
  return { teamChannels: d.teamChannels.map(channel) };
};

const messages: Op = async ({ channelId, after, before, around }, auth) => {
  const d = await ask<{ chatMessages: BackendPage }>(
    `query($channelId: ID!, $after: String, $before: String, $around: ID) { chatMessages(channelId: $channelId, after: $after, before: $before, around: $around) { ${PAGE_FIELDS} } }`,
    { channelId, after: after ?? null, before: before ?? null, around: around ?? null },
    auth,
  );
  return { chatMessages: page(d.chatMessages) };
};

const thread: Op = async ({ messageId, after, before, around }, auth) => {
  const d = await ask<{ chatThread: BackendPage }>(
    `query($messageId: ID!, $after: String, $before: String, $around: ID) { chatThread(messageId: $messageId, after: $after, before: $before, around: $around) { ${PAGE_FIELDS} } }`,
    { messageId, after: after ?? null, before: before ?? null, around: around ?? null },
    auth,
  );
  return { chatThread: page(d.chatThread) };
};

const oneMessage: Op = async ({ id }, auth) => {
  const d = await ask<{ chatMessage: BackendChatMessage }>(`query($id: ID!) { chatMessage(id: $id) { ${MESSAGE_FIELDS} } }`, { id }, auth);
  return { chatMessage: message(d.chatMessage) };
};

/** 팀원 고르기의 팀원 전체 — 20명씩 커서를 끝까지 따라간다(49-16) */
const teamMembers: Op = async ({ teamId }, auth) => {
  const all: ChatPerson[] = [];
  let after: string | null = null;
  do {
    const d: { teamMembers: { items: ChatPerson[]; nextCursor: string | null } } = await ask(
      `query($teamId: ID!, $after: String) { teamMembers(teamId: $teamId, after: $after) { items { ${PERSON_FIELDS} } nextCursor } }`,
      { teamId, after },
      auth,
    );
    all.push(...d.teamMembers.items);
    after = d.teamMembers.nextCursor;
  } while (after);
  return { team: { __typename: 'Team', id: teamId, members: all.map((p) => ({ __typename: 'TeamMembership', member: { __typename: 'Member', ...p } })) } };
};

/** 내 팀마다 안 읽은 채팅 수 — 내 팀 카드 · 현황판 · 팀 바꾸기 목록이 함께 쓴다(49-4) */
const teamUnread: Op = async (_v, auth) => {
  const d = await ask<{ myTeams: { id: string; name: string; imageUrl: string | null; unreadChatCount: number | null }[] }>(`{ myTeams { id name imageUrl unreadChatCount } }`, {}, auth);
  return { myTeams: d.myTeams.map((t) => ({ __typename: 'Team', ...t })) };
};

const NO_ANSWER: GqlError = { message: 'no graphql answer', extensions: { code: 'NO_ANSWER', classification: 'INTERNAL_ERROR' } };

/**
 * 보내기만 '답을 못 받음'과 '거절당함'을 가른다(49-8). GraphQL 답이 아니면(앞단의 502 등) 이미 저장됐을 수 있어 NO_ANSWER로 알린다.
 * 연결 끊김(BackendUnreachable)은 다른 연산처럼 NETWORK가 된다
 */
const send: Op = async ({ channelId, content, clientId, parentId }, auth) => {
  let r: GqlResult<{ sendChatMessage: BackendChatMessage }>;
  try {
    r = await callBackend(
      `mutation($channelId: ID!, $content: String!, $clientId: String, $parentId: ID) { sendChatMessage(channelId: $channelId, content: $content, clientId: $clientId, parentId: $parentId) { ${MESSAGE_FIELDS} } }`,
      { channelId, content, clientId, parentId: parentId ?? null },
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

const markThreadRead: Op = ({ messageId, replyId }, auth) =>
  ask(`mutation($messageId: ID!, $replyId: ID!) { markChatThreadRead(messageId: $messageId, replyId: $replyId) }`, { messageId, replyId }, auth);

const setMuted: Op = async ({ channelId, muted }, auth) => {
  const d = await ask<{ setChannelMuted: BackendChannel }>(
    `mutation($channelId: ID!, $muted: Boolean!) { setChannelMuted(channelId: $channelId, muted: $muted) { ${CHANNEL_FIELDS} } }`,
    { channelId, muted },
    auth,
  );
  return { setChannelMuted: channel(d.setChannelMuted) };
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
  ChatThreadQuery: thread,
  ChatMessageQuery: oneMessage,
  ChatTeamUnreadQuery: teamUnread,
  ChatTeamMembersQuery: teamMembers,
  ChatSendMessage: send,
  ChatEditMessage: edit,
  ChatDeleteMessage: remove,
  ChatMarkRead: markRead,
  ChatMarkThreadRead: markThreadRead,
  ChatSetMuted: setMuted,
  ChatCreateChannel: createChannel,
  ChatRenameChannel: renameChannel,
  ChatDeleteChannel: deleteChannel,
};
