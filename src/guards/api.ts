import { graphql } from '@/gql';

/**
 * TeamScope — 팀 기본 정보 · 내 역할을 한 번 조회한다 (요구사항 4-2).
 * 없는 팀 → team: null(E-53, 관리자도) · 비공개 팀의 비소속 → FORBIDDEN(E-09).
 * 팀원이 아니어도 관리자는 모든 팀을, 회원은 공개 팀을 받는다. 둘 다 viewerRole null이다 (Q-18, 흐름문구 45절).
 * description은 TM-05 h1 아래 팀 소개 줄 (흐름문구 25-2 ⑥). 현황판 조회도 같은 Team 칸을 서버 teamBoard 값으로 채운다.
 * imageUrl은 TM-05 머리 · TM-06 '팀 이미지'의 표시 (흐름문구 47-3 · 47-6).
 * nextLeader는 팀장이 나갈 때 이어받을 사람 — TM-05 · TM-06이 같은 값을 쓴다 (흐름문구 30-8).
 */
export const TeamScopeQuery = graphql(`
  query TeamScopeQuery($id: ID!) {
    team(id: $id) {
      id
      name
      isPublic
      description
      imageUrl
      viewerRole
      memberCount
      nextLeader {
        id
        nickname
        githubLogin
        profileImageUrl
      }
    }
  }
`);
