/**
 * 세션 문서 (계약서 3장). 다른 곳에서 같은 필드를 다시 부르지 않는다.
 * Me는 캐시에서 싱글턴(Me:{})이라, 다른 쿼리가 me { hasTeam pendingInvitationCount }를 다시 받아 오면 viewer도 바뀐다.
 */
import { graphql } from '@/gql';

export const SessionQuery = graphql(`
  query SessionQuery {
    clock {
      now
      currentWeekStart
      currentWeekEnd
    }
    me {
      id
      status
      role
      hasTeam
      pendingInvitationCount
      suspendedAt
      suspendReason
      member {
        id
        nickname
        githubLogin
        profileImageUrl
      }
    }
  }
`);

/**
 * 저절로 하는 가벼운 조회 (흐름문구 43-4). 로그인 상태와 '누구인가'만 본다 — 정지는 오류가 아니라 status로 온다(43-1 F5).
 * 캐시에 바로 쓰지 않는다('no-cache'): Me는 캐시에 하나뿐이라 다른 회원의 id가 옛 닉네임과 섞인다. 같은 회원일 때만 세션이 쓴다.
 * clock은 화면의 '오늘'을 새로 맞춘다(43-15).
 */
export const SessionPingQuery = graphql(`
  query SessionPingQuery {
    clock {
      now
      currentWeekStart
      currentWeekEnd
    }
    me {
      id
      status
    }
  }
`);

export const SessionExchangeLoginCode = graphql(`
  mutation SessionExchangeLoginCode($code: String!, $codeVerifier: String) {
    exchangeLoginCode(code: $code, codeVerifier: $codeVerifier) {
      status
      accessToken
      expiresAt
    }
  }
`);

export const SessionLogout = graphql(`
  mutation SessionLogout {
    logout
  }
`);
