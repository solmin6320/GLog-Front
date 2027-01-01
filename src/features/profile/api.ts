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
        joinedOn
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
        isLeader
        team {
          id
          name
          description
          imageUrl
          memberCount
        }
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

/** PR-01 ⑦ 소속 팀 카드의 '이번 주 통과'. ProfileQuery와 나눈 까닭: 이 값만 느리거나 실패해도 프로필과 카드는 보인다 (흐름문구 47-2) */
export const ProfileTeamWeeksQuery = graphql(`
  query ProfileTeamWeeksQuery($id: ID!) {
    member(id: $id) {
      id
      publicTeamWeeks {
        teamId
        passCount
      }
    }
  }
`);

/**
 * PR-01 ⑧ GitHub 구역 (흐름문구 38절). ProfileQuery와 나눈 까닭은 둘이다.
 * - 백엔드는 조회 하나의 복잡도를 50까지만 받는다(GraphQlLimitConfig). 프로필 33 + 이 구역 42라 함께 부르면 프로필이 통째로 거절된다
 * - 다시 묻는 때가 다르다. ProfileQuery는 grassRefreshing을 보고(43-4), 이 구역은 github.refreshing을 본다(38-18 ①). 서로 함께 묻지 않는다
 * 조직 · 프로젝트 보기(PR-04 · PR-05)도 이것으로 '프로필에 나온 것인가'를 먼저 확인한다. nickname은 그 화면들의 경로 표시용이다.
 * 잔디 [새로고침]이 성공하면 ProfileQuery와 함께 한 번 다시 받는다(GRASS_QUERY_NAMES).
 */
export const ProfileGitHubQuery = graphql(`
  query ProfileGitHubQuery($id: ID!) {
    member(id: $id) {
      id
      nickname
      github {
        status
        fetchedAt
        refreshing
        repositoryCount
        repositories {
          nameWithOwner
          name
          url
          description
          primaryLanguage
          languageColor
          stargazerCount
          forkCount
          isFork
          pushedAt
        }
        pinnedRepositories {
          nameWithOwner
          name
          url
          description
          primaryLanguage
          languageColor
          stargazerCount
          forkCount
          isFork
          ownerIsOrganization
        }
        organizationsStatus
        organizations {
          login
          url
          avatarUrl
        }
        projectsStatus
        projectCount
        projects {
          title
          url
          shortDescription
          closed
          updatedAt
        }
      }
    }
  }
`);

/** PR-01 ⑩⑪ — 첫 줄 '진행 중'(currentWeek) + 확정 · 보류된 주. 서버 한 쪽은 20주이고 화면이 4주씩 나눠 보인다(useWeekSteps) */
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
