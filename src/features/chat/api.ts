/**
 * 팀 채팅 GraphQL 문서와 그것을 부르는 함수 (흐름문구 49절). 연산 이름은 `Chat…`으로 시작한다.
 * 채팅 상태는 실시간 소식과 합쳐야 해서 Apollo 캐시가 아니라 teamChat.ts가 들고 있다 → 모두 no-cache다.
 * 모든 요청에 쓰는 회원을 싣는다(writeAs) — 이 탭의 회원이 바뀐 뒤에 남은 채팅이 새 회원의 토큰으로 묻지 않게.
 */
import type { ApolloClient, OperationVariables, TypedDocumentNode } from '@apollo/client';
import type { ChatAttachment, ChatMessage, ChatPerson, MessagePage, MessageSpan } from '@/domain/chatMessages';
import { graphql } from '@/gql';
import { appError, normalizeError } from '@/shared/api/errors';
import { writeAs } from '@/shared/api/sessionIdentity';

/** 메시지 하나의 필드 한 벌 — 이름으로 다른 문서에 끼운다 */
export const ChatMessageFields = graphql(`
  fragment ChatMessageFields on ChatMessage {
    id
    channelId
    parentId
    author {
      id
      nickname
      githubLogin
      profileImageUrl
    }
    bot {
      repo
      issueNumber
      issueUrl
    }
    content
    mentions {
      id
      nickname
      githubLogin
      profileImageUrl
    }
    mentionAll
    replyCount
    lastReplyAt
    createdAt
    editedAt
    deleted
    attachments {
      id
      kind
      name
      size
      url
      downloadUrl
    }
    clientId
  }
`);

const ChatChannelsQuery = graphql(`
  query ChatChannelsQuery($teamId: ID!) {
    teamChannels(teamId: $teamId) {
      id
      name
      unreadCount
      muted
    }
  }
`);

const ChatMessagesQuery = graphql(`
  query ChatMessagesQuery($channelId: ID!, $after: String, $before: String, $around: ID) {
    chatMessages(channelId: $channelId, after: $after, before: $before, around: $around) {
      items {
        ...ChatMessageFields
      }
      nextCursor
      prevCursor
    }
  }
`);

const ChatThreadQuery = graphql(`
  query ChatThreadQuery($messageId: ID!, $after: String, $before: String, $around: ID) {
    chatThread(messageId: $messageId, after: $after, before: $before, around: $around) {
      items {
        ...ChatMessageFields
      }
      nextCursor
      prevCursor
    }
  }
`);

const ChatMessageQuery = graphql(`
  query ChatMessageQuery($id: ID!) {
    chatMessage(id: $id) {
      ...ChatMessageFields
    }
  }
`);

/** 팀원 고르기(49-16)의 팀원 전체. 브리지가 20명씩 끝까지 받는다 */
const ChatTeamMembersQuery = graphql(`
  query ChatTeamMembersQuery($teamId: ID!) {
    team(id: $teamId) {
      id
      members {
        member {
          id
          nickname
          githubLogin
          profileImageUrl
        }
      }
    }
  }
`);

const ChatSendMessage = graphql(`
  mutation ChatSendMessage($channelId: ID!, $content: String!, $clientId: String!, $parentId: ID, $attachmentIds: [ID!]) {
    sendChatMessage(channelId: $channelId, content: $content, clientId: $clientId, parentId: $parentId, attachmentIds: $attachmentIds) {
      ...ChatMessageFields
    }
  }
`);

const ChatCreateAttachmentUpload = graphql(`
  mutation ChatCreateAttachmentUpload($channelId: ID!, $contentType: String!, $size: Int!, $fileName: String) {
    createChatAttachmentUpload(channelId: $channelId, contentType: $contentType, size: $size, fileName: $fileName) {
      attachmentId
      kind
      name
      uploadUrl
      requiredHeaders {
        name
        value
      }
    }
  }
`);

const ChatEditMessage = graphql(`
  mutation ChatEditMessage($messageId: ID!, $content: String!) {
    editChatMessage(messageId: $messageId, content: $content) {
      ...ChatMessageFields
    }
  }
`);

const ChatDeleteMessage = graphql(`
  mutation ChatDeleteMessage($messageId: ID!) {
    deleteChatMessage(messageId: $messageId)
  }
`);

const ChatMarkRead = graphql(`
  mutation ChatMarkRead($channelId: ID!, $messageId: ID!) {
    markChannelRead(channelId: $channelId, messageId: $messageId) {
      id
      name
      unreadCount
      muted
    }
  }
`);

const ChatMarkThreadRead = graphql(`
  mutation ChatMarkThreadRead($messageId: ID!, $replyId: ID!) {
    markChatThreadRead(messageId: $messageId, replyId: $replyId)
  }
`);

const ChatSetMuted = graphql(`
  mutation ChatSetMuted($channelId: ID!, $muted: Boolean!) {
    setChannelMuted(channelId: $channelId, muted: $muted) {
      id
      name
      unreadCount
      muted
    }
  }
`);

const ChatCreateChannel = graphql(`
  mutation ChatCreateChannel($teamId: ID!, $name: String!) {
    createChatChannel(teamId: $teamId, name: $name) {
      id
      name
      unreadCount
      muted
    }
  }
`);

const ChatRenameChannel = graphql(`
  mutation ChatRenameChannel($channelId: ID!, $name: String!) {
    renameChatChannel(channelId: $channelId, name: $name) {
      id
      name
      unreadCount
      muted
    }
  }
`);

const ChatDeleteChannel = graphql(`
  mutation ChatDeleteChannel($channelId: ID!) {
    deleteChatChannel(channelId: $channelId)
  }
`);

/** 채널 한 줄. unread = 안 읽은 수, muted = 내가 알림을 껐다(안 읽은 수는 그대로 센다) */
export type ChatChannel = { id: string; name: string; unread: number; muted: boolean };

/** 어디를 읽을지. older · newer = 앞 답의 olderCursor · newerCursor, around = 그 메시지(스레드면 답글)를 가운데 둔 20개쯤 */
export type SpanAt = { older: string } | { newer: string } | { around: string };

/** 저장소에 올릴 자리 하나. name = 서버가 고친 이름 */
export type UploadTarget = { attachmentId: string; kind: ChatAttachment['kind']; name: string; uploadUrl: string; requiredHeaders: readonly { name: string; value: string }[] };

/** 실패는 모두 AppError로 던진다 */
export type ChatApi = {
  channels(teamId: string): Promise<ChatChannel[]>;
  /** 부를 수 있는 팀원 전체. 팀장이 맨 앞, 나머지는 참가한 순서 */
  members(teamId: string): Promise<ChatPerson[]>;
  /** 가장 새 20개, after를 주면 그보다 옛것. 오래된 것이 앞이다 */
  messages(channelId: string, after?: string): Promise<MessagePage>;
  /** 채널의 한 구간(49-19). around의 메시지가 지워졌으면 NOT_FOUND */
  messagesAt(channelId: string, at: SpanAt): Promise<MessageSpan>;
  /** 답글의 한 구간(49-15). at이 없으면 처음 20개. messageId = 원래(최상위) 메시지. 원래 메시지나 around의 답글이 지워졌으면 NOT_FOUND */
  thread(messageId: string, at?: SpanAt): Promise<MessageSpan>;
  /** 메시지 하나. 답글이 남은 삭제 메시지는 deleted, 흔적 없이 지워졌으면 NOT_FOUND */
  message(messageId: string): Promise<ChatMessage>;
  /** parentId = 답글을 달 원래 메시지. attachmentIds = 다 올린 첨부, 붙인 차례 */
  send(m: { channelId: string; content: string; clientId: string; parentId?: string | null; attachmentIds?: readonly string[] }): Promise<ChatMessage>;
  /** 이 파일을 올릴 주소(49-21). 첨부는 이 채널에만 붙일 수 있다 */
  createUpload(channelId: string, file: File): Promise<UploadTarget>;
  edit(messageId: string, content: string): Promise<ChatMessage>;
  remove(messageId: string): Promise<void>;
  markRead(channelId: string, messageId: string): Promise<void>;
  /** 이 스레드를 이 답글까지 읽었다. 바뀐 종의 숫자는 실시간 소식으로 온다(49-18) */
  markThreadRead(messageId: string, replyId: string): Promise<void>;
  setMuted(channelId: string, muted: boolean): Promise<ChatChannel>;
  createChannel(teamId: string, name: string): Promise<ChatChannel>;
  renameChannel(channelId: string, name: string): Promise<ChatChannel>;
  deleteChannel(channelId: string): Promise<void>;
};

const toChannel = (c: { id: string; name: string; unreadCount: number; muted: boolean }): ChatChannel => ({ id: c.id, name: c.name, unread: c.unreadCount, muted: c.muted });

type Answered = Omit<ChatMessage, 'attachments'> & { attachments: readonly Omit<ChatAttachment, 'receivedAt'>[] };
/** 첨부의 주소는 받은 때부터 1시간이다 */
const received = (m: Answered): ChatMessage => {
  const receivedAt = Date.now();
  return { ...m, attachments: m.attachments.map((a) => ({ ...a, receivedAt })) };
};

type Cursors = { after: string | null; before: string | null; around: string | null };
const cursors = (o: Partial<Cursors>): Cursors => ({ after: null, before: null, around: null, ...o });

export function createChatApi(client: ApolloClient, memberId: string): ChatApi {
  async function ask<D, V extends OperationVariables>(query: TypedDocumentNode<D, V>, variables: V): Promise<D> {
    try {
      const { data } = await client.query<D, OperationVariables>({
        query: query as TypedDocumentNode<D, OperationVariables>,
        variables,
        fetchPolicy: 'no-cache',
        // 구독한 뒤에 다시 읽는 조회가 그 전에 나간 같은 조회의 답을 나눠 받지 않게 한다
        context: { ...writeAs(memberId), queryDeduplication: false },
      });
      if (!data) throw appError('INTERNAL');
      return data as D;
    } catch (err) {
      throw normalizeError(err);
    }
  }
  async function change<D, V extends OperationVariables>(mutation: TypedDocumentNode<D, V>, variables: V): Promise<D> {
    try {
      const { data } = await client.mutate<D, OperationVariables>({
        mutation: mutation as TypedDocumentNode<D, OperationVariables>,
        variables,
        fetchPolicy: 'no-cache',
        context: writeAs(memberId),
      });
      if (!data) throw appError('INTERNAL');
      return data as D;
    } catch (err) {
      throw normalizeError(err);
    }
  }

  return {
    channels: async (teamId) => (await ask(ChatChannelsQuery, { teamId })).teamChannels.map(toChannel),
    async members(teamId) {
      const { team } = await ask(ChatTeamMembersQuery, { teamId });
      return (team?.members ?? []).map(({ member: { id, nickname, githubLogin, profileImageUrl } }) => ({ id, nickname, githubLogin, profileImageUrl: profileImageUrl ?? null }));
    },
    async messages(channelId, after) {
      const { items, nextCursor } = (await ask(ChatMessagesQuery, { channelId, ...cursors({ after: after ?? null }) })).chatMessages;
      return { messages: items.map(received).reverse(), nextCursor };
    },
    // 서버는 채널은 최신순, 답글은 오래된 순으로 주고 next · prev의 방향도 서로 반대다. 여기서 오래된 것 · 새것으로 맞춘다
    async messagesAt(channelId, at) {
      const where = 'around' in at ? { around: at.around } : 'older' in at ? { after: at.older } : { before: at.newer };
      const { items, nextCursor, prevCursor } = (await ask(ChatMessagesQuery, { channelId, ...cursors(where) })).chatMessages;
      return { messages: items.map(received).reverse(), olderCursor: nextCursor, newerCursor: prevCursor };
    },
    async thread(messageId, at) {
      const where = !at ? {} : 'around' in at ? { around: at.around } : 'older' in at ? { before: at.older } : { after: at.newer };
      const { items, nextCursor, prevCursor } = (await ask(ChatThreadQuery, { messageId, ...cursors(where) })).chatThread;
      return { messages: items.map(received), olderCursor: prevCursor, newerCursor: nextCursor };
    },
    message: async (id) => received((await ask(ChatMessageQuery, { id })).chatMessage),
    send: async ({ channelId, content, clientId, parentId = null, attachmentIds = [] }) =>
      received((await change(ChatSendMessage, { channelId, content, clientId, parentId, attachmentIds: attachmentIds.length ? [...attachmentIds] : null })).sendChatMessage),
    createUpload: async (channelId, file) => (await change(ChatCreateAttachmentUpload, { channelId, contentType: file.type, size: file.size, fileName: file.name })).createChatAttachmentUpload,
    edit: async (messageId, content) => received((await change(ChatEditMessage, { messageId, content })).editChatMessage),
    async remove(messageId) {
      await change(ChatDeleteMessage, { messageId });
    },
    async markRead(channelId, messageId) {
      await change(ChatMarkRead, { channelId, messageId });
    },
    async markThreadRead(messageId, replyId) {
      await change(ChatMarkThreadRead, { messageId, replyId });
    },
    setMuted: async (channelId, muted) => toChannel((await change(ChatSetMuted, { channelId, muted })).setChannelMuted),
    createChannel: async (teamId, name) => toChannel((await change(ChatCreateChannel, { teamId, name })).createChatChannel),
    renameChannel: async (channelId, name) => toChannel((await change(ChatRenameChannel, { channelId, name })).renameChatChannel),
    async deleteChannel(channelId) {
      await change(ChatDeleteChannel, { channelId });
    },
  };
}
