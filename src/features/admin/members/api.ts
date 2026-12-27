import { graphql } from '@/gql';

/**
 * AD-01 회원 관리 (기능명세서 9장 '회원 관리', 흐름문구 40-3 · 40-4). 연산 이름은 `AdminMembers*`.
 * 쓰기 셋은 목록과 같은 칸을 받는다 — AdminMemberRow:{id}가 캐시에서 바뀌어 그 줄만 새로 그려진다(미리 바꾸지 않는다).
 */

/** 전체 회원, 가입 최신순. status가 null이면 모든 상태. 전체 수는 서버가 주지 않는다 */
export const AdminMembersQuery = graphql(`
  query AdminMembersQuery($status: MemberStatus, $search: String, $first: Int, $after: String) {
    adminMembers(status: $status, search: $search, first: $first, after: $after) {
      nodes {
        id
        member {
          id
          nickname
          githubLogin
          profileImageUrl
        }
        status
        role
        createdAt
        suspendedAt
        suspendReason
      }
      pageInfo {
        hasNextPage
        endCursor
      }
    }
  }
`);

export const AdminMembersSuspend = graphql(`
  mutation AdminMembersSuspend($memberId: ID!, $reason: String!) {
    suspendMember(memberId: $memberId, reason: $reason) {
      id
      status
      role
      suspendedAt
      suspendReason
    }
  }
`);

export const AdminMembersUnsuspend = graphql(`
  mutation AdminMembersUnsuspend($memberId: ID!) {
    unsuspendMember(memberId: $memberId) {
      id
      status
      role
      suspendedAt
      suspendReason
    }
  }
`);

export const AdminMembersPromote = graphql(`
  mutation AdminMembersPromote($memberId: ID!) {
    promoteMemberToAdmin(memberId: $memberId) {
      id
      status
      role
      suspendedAt
      suspendReason
    }
  }
`);
