/**
 * 활동 내역 픽스처 (흐름문구 28-7 · 백엔드 #125 activity.graphqls 모양). 기준 시각 TEST_NOW 2026-10-01(목) 10:00 KST.
 * 이번 주 9/28 ~ 10/4 — 한동관: 기여 3 · 1 · 0 · 0(목 오늘), 기록글 화 1, 댓글 화 1 · 수 2 (시각규격 16절 기준 데이터와 같다).
 * 이번 주 기여 · 기록글은 myWeeklyActivity(fixtures/activity currentWeek)와 같은 값이다(28-10 T5).
 */
import { addDays } from '@/shared/lib/kst';
import { backend, type BackendCtx } from '../backend';
import { GRASS_FETCHED_AT, THIS_WEEK } from './activity';

export type BackendActivityStatus = 'OK' | 'NOT_LOADED' | 'IDENTITY_MISMATCH' | 'CONTRIBUTIONS_HIDDEN';

type LogOptions = {
  from?: string;
  to?: string;
  today?: string;
  /** 오늘까지 날의 값 (앞에서부터). 빠진 날은 0. 기여 null = 캐시 밖 */
  contributions?: (number | null)[];
  records?: number[];
  comments?: number[];
  grassStatus?: BackendActivityStatus;
  contributionsHidden?: boolean;
  grassFetchedAt?: string | null;
};

function build(period: 'THIS_WEEK' | 'THIS_MONTH', o: Required<Pick<LogOptions, 'from' | 'to' | 'today'>> & LogOptions) {
  const days = [];
  for (let d = o.from, i = 0; d <= o.to; d = addDays(d, 1), i += 1) {
    const future = d > o.today;
    const c = o.contributions?.[i];
    days.push({
      date: d,
      // 오늘 뒤 · 잔디 캐시 밖은 null. 잔디 캐시가 없으면(NOT_LOADED) 모든 날 null
      contributionCount: future || o.grassStatus === 'NOT_LOADED' ? null : c === undefined ? 0 : c,
      recordCount: future ? 0 : (o.records?.[i] ?? 0),
      commentCount: future ? 0 : (o.comments?.[i] ?? 0),
    });
  }
  return {
    period,
    from: o.from,
    to: o.to,
    today: o.today,
    days,
    grassStatus: o.grassStatus ?? 'OK',
    contributionsHidden: o.contributionsHidden ?? false,
    grassFetchedAt: o.grassFetchedAt === undefined ? GRASS_FETCHED_AT : o.grassFetchedAt,
  };
}

/** 이번 주 (월~일 7일) */
export function weekLog(o: LogOptions = {}) {
  return build('THIS_WEEK', {
    from: THIS_WEEK,
    to: addDays(THIS_WEEK, 6),
    today: '2026-10-01',
    contributions: [3, 1, 0, 0],
    records: [0, 1, 0, 0],
    comments: [0, 1, 2, 0],
    ...o,
  });
}

/** 이번 달 (10/1 ~ 10/31, 오늘 10/1 — 앞 날이 하루뿐) */
export function monthLog(o: LogOptions = {}) {
  return build('THIS_MONTH', { from: '2026-10-01', to: '2026-10-31', today: '2026-10-01', contributions: [0], records: [0], comments: [0], ...o });
}

/**
 * 12월 한 달 — 시각규격 16-5 '한 달 모양' 가정 데이터(오늘 14일). 1일 · 31열 · 눈금 1 · 8 · (15 숨김) · 14(오늘) · 22 · 29.
 * 이 달을 쓰는 테스트는 서버 today만 다르다 — 화면은 브라우저 시계로 오늘을 정하지 않는다(28-10 T10)
 */
export function decemberLog(o: LogOptions = {}) {
  return build('THIS_MONTH', {
    from: '2026-12-01',
    to: '2026-12-31',
    today: '2026-12-14',
    contributions: [2, 0, 5, 1, 0, 0, 3, 9, 4, 12, 0, 1, 2, 6],
    records: [0, 1, 0, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 1],
    comments: [1, 0, 2, 0, 0, 0, 0, 3, 1, 2, 0, 0, 1, 0],
    ...o,
  });
}

type LogFn = (args: Record<string, unknown>, ctx: BackendCtx) => unknown;

/** 본인 · 남 둘 다 같은 값. 기간 인자대로 고른다 */
export function installActivityLog(week: unknown = weekLog(), month: unknown = monthLog()) {
  const pick: LogFn = ({ period }) => (period === 'THIS_MONTH' ? month : week);
  backend.on('myActivityLog', pick).on('memberActivityLog', pick);
}
