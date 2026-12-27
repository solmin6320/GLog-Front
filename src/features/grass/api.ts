import { graphql } from '@/gql';

/**
 * 잔디 [새로고침] (CM-01 ② · PR-01 ④, 흐름문구 27절). 결과 두 시각은 화면에 쓰지 않는다 —
 * 기준 시각은 다시 조회한 값을 보이고(B2), nextAvailableAt으로 버튼을 끄지 않는다(27-5)
 */
export const GrassRefreshMutation = graphql(`
  mutation GrassRefresh {
    refreshMyGrass {
      fetchedAt
      nextAvailableAt
    }
  }
`);

/**
 * 내 잔디 · grassStatus를 담은 화면 조회 (27-7 목록).
 * - HomeQuery · WeeklyQuery: myWeek(myWeeklyActivity) — 홈 ② · 주간 활동 이번 주
 * - ProfileQuery: member.grassCalendar(grass · grassStatus)
 * - ProfileGitHubQuery: 프로필 GitHub 구역 — 잔디는 없지만 성공 뒤 프로필과 함께 한 번 다시 받는다(38-4)
 * - ProfileTeamWeeksQuery: 내 프로필 소속 팀 카드의 '이번 주 통과' — 팀 현황판과 같은 기준이라 함께 받는다(47-2)
 * - TeamBoardQuery: 팀 현황판(내 행 포함)
 * - ActivityLogQuery: 홈 ⑥ · 내 프로필 활동 내역(흐름문구 28-4 '다시 조회')
 */
export const GRASS_QUERY_NAMES: ReadonlySet<string> = new Set([
  'HomeQuery',
  'WeeklyQuery',
  'ProfileQuery',
  'ProfileGitHubQuery',
  'ProfileTeamWeeksQuery',
  'TeamBoardQuery',
  'ActivityLogQuery',
]);
