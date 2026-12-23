import { graphql } from '@/gql';

/**
 * 활동 내역 (CM-01 ⑥ · PR-01, 흐름문구 28-7). 홈 · 프로필과 따로 부른다 — 실패해도 카드만 바뀐다(28-4).
 * 기간마다 Apollo 캐시 자리가 따로라(인자 period) 한 번 받은 기간은 다시 고를 때 바로 그린다.
 */
export const ActivityLogQuery = graphql(`
  query ActivityLogQuery($period: ActivityPeriod!) {
    myActivityLog(period: $period) {
      period
      from
      to
      today
      days {
        date
        contributionCount
        recordCount
        commentCount
      }
      months {
        month
        contributionCount
        unknownDays
        recordCount
        commentCount
      }
      grassStatus
      contributionsHidden
      grassUpdatedAt
    }
  }
`);

/** 남의 프로필 — 캐시만 읽는다(28-7). 본인 프로필은 ActivityLogQuery를 쓴다(홈과 같은 값, 동일성 ③) */
export const MemberActivityLogQuery = graphql(`
  query MemberActivityLogQuery($memberId: ID!, $period: ActivityPeriod!) {
    memberActivityLog(memberId: $memberId, period: $period) {
      period
      from
      to
      today
      days {
        date
        contributionCount
        recordCount
        commentCount
      }
      months {
        month
        contributionCount
        unknownDays
        recordCount
        commentCount
      }
      grassStatus
      contributionsHidden
      grassUpdatedAt
    }
  }
`);
