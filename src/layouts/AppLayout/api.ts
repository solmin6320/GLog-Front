/** 헤더 GraphQL 문서. 연산 이름은 `Header…`로 시작한다 */
import { graphql } from '@/gql';

/** 헤더 회원 검색 (흐름문구 29절). 순서는 서버가 정하고 화면은 받은 순서 그대로 보인다 */
export const HeaderMemberSearchQuery = graphql(`
  query HeaderMemberSearchQuery($query: String!) {
    searchMembers(query: $query, first: 5) {
      id
      nickname
      githubLogin
      profileImageUrl
    }
  }
`);
