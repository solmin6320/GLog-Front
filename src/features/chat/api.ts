/**
 * 팀 채팅 GraphQL 문서와 그것을 부르는 함수 (흐름문구 49절 1단계). 연산 이름은 `Chat…`으로 시작한다.
 * 채팅 상태는 실시간 소식과 합쳐야 해서 Apollo 캐시가 아니라 teamChat.ts가 들고 있다 → 모두 no-cache다.
 * 모든 요청에 쓰는 회원을 싣는다(writeAs) — 이 탭의 회원이 바뀐 뒤에 남은 채팅이 새 회원의 토큰으로 묻지 않게.
 */
import type { ApolloClient, OperationVariables, TypedDocumentNode } from '@apollo/client';
import type { ChatMessage, MessagePage } from '@/domain/chatMessages';
import { graphql } from '@/gql';
import { appError, normalizeError } from '@/shared/api/errors';
import { writeAs } from '@/shared/api/sessionIdentity';

const ChatChannelsQuery = graphql(`
  query ChatChannelsQuery($teamId: ID!) {
    teamChannels(teamId: $teamId) {
      id
      name
      unreadCount
    }
  }
`);

const ChatMessagesQuery = graphql(`
  query ChatMessagesQuery($channelId: ID!, $after: String) {
    chatMessages(channelId: $channelId, after: $after) {
      items {
        id
        channelId
        author {
          id
          nickname
          githubLogin
          profileImageUrl
        }
        content
        createdAt
        editedAt
        deleted
        clientId
      }
      nextCursor
    }
  }
`);

const ChatWhoAmIQuery = graphql(`
  query ChatWhoAmIQuery {
    me {
      id
      status
    }
  }
`);

const ChatSendMessage = graphql(`
  mutation ChatSendMessage($channelId: ID!, $content: String!, $clientId: String!) {
    sendChatMessage(channelId: $channelId, content: $content, clientId: $clientId) {
      id
      channelId
      author {
        id
        nickname
        githubLogin
        profileImageUrl
      }
      content
      createdAt
      editedAt
      deleted
      clientId
    }
  }
`);

const ChatEditMessage = graphql(`
  mutation ChatEditMessage($messageId: ID!, $content: String!) {
    editChatMessage(messageId: $messageId, content: $content) {
      id
      channelId
      author {
        id
        nickname
        githubLogin
        profileImageUrl
      }
      content
      createdAt
      editedAt
      deleted
      clientId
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
    }
  }
`);

const ChatCreateChannel = graphql(`
  mutation ChatCreateChannel($teamId: ID!, $name: String!) {
    createChatChannel(teamId: $teamId, name: $name) {
      id
      name
      unreadCount
    }
  }
`);

const ChatRenameChannel = graphql(`
  mutation ChatRenameChannel($channelId: ID!, $name: String!) {
    renameChatChannel(channelId: $channelId, name: $name) {
      id
      name
      unreadCount
    }
  }
`);

const ChatDeleteChannel = graphql(`
  mutation ChatDeleteChannel($channelId: ID!) {
    deleteChatChannel(channelId: $channelId)
  }
`);

/** 채널 한 줄. unread = 안 읽은 수 */
export type ChatChannel = { id: string; name: string; unread: number };

/** 실패는 모두 AppError로 던진다 */
export type ChatApi = {
  /** 지금 이 회원이 쓸 수 있는지 묻는다. 로그인이 풀렸으면 던진다. 정지는 다음 조회가 ACCOUNT_SUSPENDED로 알린다 */
  whoAmI(): Promise<void>;
  channels(teamId: string): Promise<ChatChannel[]>;
  /** 오래된 것이 앞이다 */
  messages(channelId: string, after?: string): Promise<MessagePage>;
  send(m: { channelId: string; content: string; clientId: string }): Promise<ChatMessage>;
  edit(messageId: string, content: string): Promise<ChatMessage>;
  remove(messageId: string): Promise<void>;
  markRead(channelId: string, messageId: string): Promise<void>;
  createChannel(teamId: string, name: string): Promise<ChatChannel>;
  renameChannel(channelId: string, name: string): Promise<ChatChannel>;
  deleteChannel(channelId: string): Promise<void>;
};

const toChannel = (c: { id: string; name: string; unreadCount: number }): ChatChannel => ({ id: c.id, name: c.name, unread: c.unreadCount });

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
    async whoAmI() {
      const { me } = await ask(ChatWhoAmIQuery, {});
      if (me?.id !== memberId) throw appError('UNAUTHENTICATED');
    },
    channels: async (teamId) => (await ask(ChatChannelsQuery, { teamId })).teamChannels.map(toChannel),
    async messages(channelId, after) {
      const { items, nextCursor } = (await ask(ChatMessagesQuery, { channelId, after: after ?? null })).chatMessages;
      return { messages: [...items].reverse(), nextCursor };
    },
    send: async (m) => (await change(ChatSendMessage, m)).sendChatMessage,
    edit: async (messageId, content) => (await change(ChatEditMessage, { messageId, content })).editChatMessage,
    async remove(messageId) {
      await change(ChatDeleteMessage, { messageId });
    },
    async markRead(channelId, messageId) {
      await change(ChatMarkRead, { channelId, messageId });
    },
    createChannel: async (teamId, name) => toChannel((await change(ChatCreateChannel, { teamId, name })).createChatChannel),
    renameChannel: async (channelId, name) => toChannel((await change(ChatRenameChannel, { channelId, name })).renameChatChannel),
    async deleteChannel(channelId) {
      await change(ChatDeleteChannel, { channelId });
    },
  };
}
