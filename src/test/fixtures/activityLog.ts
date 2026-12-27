/**
 * 활동 내역 픽스처 (흐름문구 28-7 · 28-15 · 백엔드 #125 · #133 activity-log.graphqls 모양). 기준 시각 TEST_NOW 2026-10-01(목) 10:00 KST.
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
  /** GitHub 가입일. 없으면 null(모름) */
  joinedOn?: string | null;
  grassFetchedAt?: string | null;
};

function buildWeek(o: Required<Pick<LogOptions, 'from' | 'to' | 'today'>> & LogOptions) {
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
    period: 'THIS_WEEK',
    from: o.from,
    to: o.to,
    today: o.today,
    days,
    months: [],
    grassStatus: o.grassStatus ?? 'OK',
    contributionsHidden: o.contributionsHidden ?? false,
    joinedOn: o.joinedOn ?? null,
    grassFetchedAt: o.grassFetchedAt === undefined ? GRASS_FETCHED_AT : o.grassFetchedAt,
    grassRefreshing: false,
  };
}

/** 이번 주 (월~일 7일) */
export function weekLog(o: LogOptions = {}) {
  return buildWeek({
    from: THIS_WEEK,
    to: addDays(THIS_WEEK, 6),
    today: '2026-10-01',
    contributions: [3, 1, 0, 0],
    records: [0, 1, 0, 0],
    comments: [0, 1, 2, 0],
    ...o,
  });
}

type YearOptions = Omit<LogOptions, 'from' | 'to'> & {
  /** 달마다 모르는 날 수 (1월부터, 빠진 달은 0) */
  unknownDays?: number[];
};

/**
 * 올해 1월 ~ today의 달. 기본은 TEST_NOW(10월 1일)까지 열 달 — 가장 많은 달 8월, 이번 달은 하루뿐이라 0.
 * 해 · 이번 달은 서버 today만으로 정해진다(28-15 ④)
 */
export function yearLog(o: YearOptions = {}) {
  const today = o.today ?? '2026-10-01';
  const count = Number(today.slice(5, 7));
  const contributions = o.contributions ?? [12, 8, 20, 31, 0, 26, 40, 208, 176, 0];
  const records = o.records ?? [0, 1, 2, 0, 0, 1, 3, 6, 5, 0];
  const comments = o.comments ?? [1, 0, 4, 2, 0, 3, 5, 14, 12, 0];
  return {
    period: 'THIS_YEAR',
    from: `${today.slice(0, 4)}-01-01`,
    to: today,
    today,
    days: [],
    months: Array.from({ length: count }, (_, i) => ({
      month: `${today.slice(0, 4)}-${String(i + 1).padStart(2, '0')}`,
      contributionCount: o.grassStatus === 'NOT_LOADED' ? null : contributions[i] === undefined ? 0 : contributions[i],
      unknownDays: o.unknownDays?.[i] ?? 0,
      recordCount: records[i] ?? 0,
      commentCount: comments[i] ?? 0,
    })),
    grassStatus: o.grassStatus ?? 'OK',
    contributionsHidden: o.contributionsHidden ?? false,
    joinedOn: o.joinedOn ?? null,
    grassFetchedAt: o.grassFetchedAt === undefined ? GRASS_FETCHED_AT : o.grassFetchedAt,
    grassRefreshing: false,
  };
}

/** 열두 달 — 시각규격 16-12 시안과 같은 가정 데이터(오늘 12/22). 기여 합 1,384회 · 기록글 43개 · 댓글 85개, 가장 많은 달 10월 */
export function decemberYearLog(o: YearOptions = {}) {
  return yearLog({
    today: '2026-12-22',
    contributions: [86, 52, 118, 141, 97, 163, 74, 38, 129, 208, 176, 102],
    records: [3, 2, 4, 5, 4, 4, 2, 1, 4, 6, 5, 3],
    comments: [5, 2, 8, 11, 7, 9, 3, 0, 6, 14, 12, 8],
    grassFetchedAt: '2026-12-22T06:00:00',
    ...o,
  });
}

type LogFn = (args: Record<string, unknown>, ctx: BackendCtx) => unknown;

/** 본인 · 남 둘 다 같은 값. 기간 인자대로 고른다. 서버에는 THIS_WEEK · THIS_YEAR만 있다 */
export function installActivityLog(week: unknown = weekLog(), year: unknown = yearLog()) {
  const pick: LogFn = ({ period }) => {
    if (period === 'THIS_WEEK') return week;
    if (period === 'THIS_YEAR') return year;
    throw new Error(`활동 내역 기간 ${String(period)}은 화면이 부르지 않는다`);
  };
  backend.on('myActivityLog', pick).on('memberActivityLog', pick);
}
