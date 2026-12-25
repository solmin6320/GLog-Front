import { graphql } from '@/gql';

/**
 * CM-01 홈 (화면설계서 5-1-3 · 설계서 9장).
 * 닉네임 · 팀 소속 · 받은 초대 수는 세션(useViewer)에서 읽는다 — 여기서 다시 부르지 않는다.
 * grassRefreshing · clock은 저절로 하는 조회용이다(useGrassLive, 흐름문구 43-4 · 43-15) — clock이 화면의 '오늘'을 새로 맞춘다.
 * 팀이 없어도 부른다 — 이번 주에 마지막 팀을 잃은 회원(Q-04 B)은 이번 주 판정이 남아 ②③④를 그린다. 이번 주 판정 대상인지는 myWeek.live로 본다.
 */
export const HomeQuery = graphql(`
  query HomeQuery {
    clock {
      now
      currentWeekStart
      currentWeekEnd
    }
    myWeek {
      weekStart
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
      grassStatus
      grassUpdatedAt
      grassRefreshing
      privateContributionSuspected
    }
    myWarnings {
      state {
        isOnHold
        activeCount
        isPenaltyTarget
        weeksUntilDeduction
      }
    }
    grassRuleNotice {
      id
    }
  }
`);

/** CM-01 ⑦ 공지 3건 (고정 공지가 먼저 — 서버 정렬). 실패해도 화면 전체를 비우지 않게 errorPolicy 'all'로 따로 부른다 */
export const HomeNoticesQuery = graphql(`
  query HomeNoticesQuery {
    notices(first: 3) {
      nodes {
        id
        title
        isPinned
        createdAt
      }
    }
  }
`);
