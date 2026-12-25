import { graphql } from '@/gql';

/**
 * PR-01 프로필 (화면설계서 5-1-9). 본인 · 타인 공용 — 비공개 팀 마스킹은 서버가 해서 준다(TeamLabel · publicTeams).
 * 주간 판정 이력(⑩⑪)은 [더 보기] 때 잔디 1년치를 다시 받지 않게 ProfileHistoryQuery로 따로 부른다.
 * grassRefreshing · clock은 내 프로필의 저절로 하는 조회용이다(useGrassLive, 흐름문구 43-4 · 43-15). 이력에는 넣지 않는다 — 펼친 [더 보기]가 접힌다(43-3).
 */
export const ProfileQuery = graphql(`
  query ProfileQuery($id: ID!) {
    clock {
      now
      currentWeekStart
      currentWeekEnd
    }
    member(id: $id) {
      id
      nickname
      githubLogin
      profileImageUrl
      postCount
      commentCount
      grassCalendar {
        status
        updatedAt
        grassRefreshing
        from
        totalContributions
        days {
          date
          count
          level
        }
        privateContributionSuspected
      }
      warningState {
        isOnHold
        activeCount
        isPenaltyTarget
        byCategory {
          label {
            kind
            name
          }
          count
        }
      }
      publicTeams {
        id
        name
        viewerRole
      }
      inviteOptions {
        teamId
        teamName
        invited
        myInvitationId
      }
    }
    grassRuleNotice {
      id
    }
  }
`);

/** PR-01 ⑩⑪ — 첫 줄 '진행 중'(currentWeek) + 확정 · 보류된 주 8개씩 (usePagedList: $first · $after) */
export const ProfileHistoryQuery = graphql(`
  query ProfileHistoryQuery($id: ID!, $first: Int, $after: String) {
    member(id: $id) {
      id
      currentWeek {
        weekStart
        verifiedDays
        recordCount
      }
      judgmentHistory(first: $first, after: $after) {
        nodes {
          id
          weekStart
          status
          skipReason
          verifiedDays
          recordCount
        }
        pageInfo {
          hasNextPage
          endCursor
        }
      }
    }
  }
`);

/** PR-01 [팀에 초대] — 회원 id로 보낸다. 여러 팀이면 팀마다 한 번씩 부른다(묶음 Mutation 없음, 흐름문구 29-13 ④) */
export const ProfileInviteToTeamMutation = graphql(`
  mutation ProfileInviteToTeam($teamId: ID!, $memberId: ID!) {
    inviteMember(teamId: $teamId, memberId: $memberId) {
      id
    }
  }
`);
