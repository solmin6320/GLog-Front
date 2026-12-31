import { graphql } from '@/gql';

/**
 * AC-01 내 주간 활동 (화면설계서 5-1-21). 주차는 항상 월요일 날짜로 보낸다(이번 주도 명시).
 * grassRefreshing · clock은 저절로 하는 조회용이다(useGrassLive, 흐름문구 43-4 · 43-15) — 월요일이 되면 clock이 이번 주를 옮긴다.
 * judgment의 verifiedDays · recordCount가 지난 주 카드의 숫자다 — 바깥 값은 면제 · 제외 · 보류 주에도 다시 센 숫자라 '지난 판정' 표와 다르다(흐름문구 50-3).
 * 지난 주는 판정 때 저장한 값이라 grassCount · grassLevel · recordCount가 null이다(DayActivity 설명).
 */
export const WeeklyQuery = graphql(`
  query WeeklyQuery($weekStart: Date) {
    clock {
      now
      currentWeekStart
      currentWeekEnd
    }
    myWeek(weekStart: $weekStart) {
      weekStart
      isCurrentWeek
      days {
        date
        grassCount
        grassLevel
        hasGrass
        recordCount
        hasRecord
        verified
        isFuture
        isToday
      }
      verifiedDays
      recordCount
      live {
        status
        skipReason
        verifiedDaysNeeded
        recordsNeeded
      }
      judgment {
        id
        status
        skipReason
        verifiedDays
        recordCount
      }
      grassStatus
      grassUpdatedAt
      grassRefreshing
      privateContributionSuspected
    }
    grassRuleNotice {
      id
    }
  }
`);

/** AC-01 ⑤ 지난 판정 — 주차를 옮겨도 그대로라 따로 부른다. 서버 한 쪽은 20주이고 화면이 4주씩 나눠 보인다(useWeekSteps) */
export const WeeklyHistoryQuery = graphql(`
  query WeeklyHistoryQuery($memberId: ID!, $first: Int, $after: String) {
    member(id: $memberId) {
      id
      judgmentHistory(first: $first, after: $after) {
        nodes {
          id
          weekStart
          status
          skipReason
          verifiedDays
          recordCount
          corrected
        }
        pageInfo {
          hasNextPage
          endCursor
        }
      }
    }
  }
`);

/** AC-02 내 경고 · 벌칙 (화면설계서 5-1-22). ①②는 PR-01 ⑧과 같은 서버 값이다 */
export const WarningsQuery = graphql(`
  query WarningsQuery {
    myWarnings {
      state {
        isOnHold
        activeCount
        isPenaltyTarget
        consecutivePasses
        weeksUntilDeduction
      }
      history {
        id
        weekStart
        verifiedDays
        recordCount
        categories {
          kind
          name
        }
        standing
      }
    }
  }
`);
