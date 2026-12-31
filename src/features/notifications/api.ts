/**
 * 사이트 안 알림의 GraphQL 문서 (흐름문구 49-17 ~ 49-19). 연산 이름은 `Notification…`으로 시작한다. '공지(notice)'와 다르다.
 * 새 알림과 바뀐 수는 실시간으로 온다(shared/api/realtimeHub.ts).
 */
import { graphql } from '@/gql';

export const NotificationUnreadQuery = graphql(`
  query NotificationUnreadQuery {
    unreadNotificationCount
  }
`);

/** 최신순. 30일이 지난 것은 서버가 지운다 */
export const NotificationListQuery = graphql(`
  query NotificationListQuery($first: Int, $after: String) {
    myNotifications(first: $first, after: $after) {
      nodes {
        id
        type
        accessible
        teamId
        teamName
        channelId
        channelName
        messageId
        parentId
        actor {
          id
          nickname
          profileImageUrl
        }
        preview
        createdAt
        read
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`);

/** 두 쓰기 모두 남은 안 읽은 수를 돌려준다. 다른 탭에는 소식이 가지 않는다 */
export const NotificationMarkRead = graphql(`
  mutation NotificationMarkRead($ids: [ID!]!) {
    markNotificationsRead(ids: $ids)
  }
`);

export const NotificationMarkAllRead = graphql(`
  mutation NotificationMarkAllRead {
    markAllNotificationsRead
  }
`);
