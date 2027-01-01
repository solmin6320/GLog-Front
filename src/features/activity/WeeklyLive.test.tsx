// AC-01 주간 활동의 저절로 하는 조회 (흐름문구 43-4 · 43-11 G1 · G4 · G10 · G21 · 43-15)
import { act, screen, within } from '@testing-library/react';
import { addDays } from '@/shared/lib/kst';
import { backend, backendError } from '@/test/backend';
import { currentWeek, THIS_WEEK, weeklyActivity } from '@/test/fixtures/activity';
import { installHome } from '@/test/fixtures/home';
import { count, inTurn, NEW, newWeek, OLD, oldWeek, open, pass, pings, quiet, region, S, settle, spoken, SPOKEN, startVisible, toasts, watchRequests, watchSkeleton } from '@/test/grassLive';

beforeEach(() => {
  startVisible();
  installHome();
});

describe('주간 활동', () => {
  const weekReady = (asOf = OLD) => settle(() => expect(within(region('날짜별 인증')).getByText(asOf)).toBeInTheDocument());

  it('G1 · G4 · G10: 이번 주 — 값과 기준 시각이 바뀌고 뼈대가 없다. 2분 10초마다 한 번, 가벼운 조회는 0번', async () => {
    backend.on('myWeeklyActivity', inTurn(oldWeek({ grassRefreshing: true }), newWeek()));
    open('/weekly');
    await weekReady();
    await quiet();
    const before = pings();
    const skeleton = watchSkeleton();
    await pass(2 * S);
    await weekReady(NEW);
    expect(within(region('날짜별 인증')).getByRole('table')).toHaveTextContent('기여 5회');
    expect(spoken()).toEqual([SPOKEN]);
    const history = count('profile') + count('myJudgmentHistory');
    await pass(131 * S);
    expect(count('myWeeklyActivity')).toBe(3);
    expect(count('profile') + count('myJudgmentHistory')).toBe(history);
    expect(pings()).toBe(before);
    expect(skeleton()).toBe(false);
  });

  it('저절로 하는 조회 한 번에 백엔드 요청 1개', async () => {
    open('/weekly');
    await weekReady();
    // 실시간 연결이 이어지면 종의 숫자를 한 번 새로 읽는다(49-17). 그 뒤부터 센다
    await pass(2 * S);
    const bell = count('unreadNotificationCount');
    expect(bell).toBe(2);
    const requests = watchRequests();
    await pass(131 * S);
    expect(requests()).toBe(1);
    expect(count('unreadNotificationCount')).toBe(bell);
    expect(count('myWeeklyActivity')).toBe(2);
    expect(count('notices')).toBe(0);
  });

  it('43-4: 지난 주를 보면 가벼운 조회만, 이번 주로 돌아오면 새로 받는다', async () => {
    const { router } = open('/weekly?week=2026-09-21');
    await settle(() => expect(region('날짜별 인증')).toBeInTheDocument());
    await quiet();
    const before = pings();
    await pass(131 * S);
    expect(count('myWeeklyActivity')).toBe(1);
    expect(pings()).toBe(before + 1);
    await act(() => router.navigate('/weekly'));
    await weekReady();
    expect(count('myWeeklyActivity')).toBe(2);
    await pass(131 * S);
    expect(count('myWeeklyActivity')).toBe(3);
    expect(pings()).toBe(before + 1);
  });

  it('G4: 저절로 한 조회가 실패해도 표가 그대로다', async () => {
    backend.on('myWeeklyActivity', inTurn(oldWeek(), backendError('INTERNAL_ERROR')));
    open('/weekly');
    await weekReady();
    const table = within(region('날짜별 인증')).getByRole('table');
    const text = table.textContent;
    await pass(131 * S);
    expect(count('myWeeklyActivity')).toBe(2);
    expect(within(region('날짜별 인증')).getByRole('table')).toBe(table);
    expect(table.textContent).toBe(text);
    expect(toasts()).toEqual([]);
  });

  it('43-15 · G21: 켜 둔 채 월요일이 되면 다음 조회 뒤 새 이번 주로 넘어간다', async () => {
    const next = addDays(THIS_WEEK, 7);
    const nextWeek = currentWeek({
      weekStart: next,
      weekEnd: addDays(next, 6),
      days: Array.from({ length: 7 }, (_, i) => ({ date: addDays(next, i), hasGrass: null, grassCount: null, hasRecord: false, recordCount: 0 })),
      verifiedDays: 0,
      recordCount: 0,
      grassFetchedAt: '2026-10-04T23:58:00',
    });
    const thisWeek = weeklyActivity(currentWeek({ grassFetchedAt: '2026-10-04T23:58:00' }));
    backend.on('myWeeklyActivity', (args: Record<string, unknown>) => (args.weekStart === next ? nextWeek : thisWeek(args)));
    open('/weekly', { now: '2026-10-04T23:59:00+09:00' });
    await weekReady('오늘 오후 11시 58분 기준');
    expect(screen.getByText('9월 28일 ~ 10월 4일')).toBeInTheDocument();
    await pass(131 * S);
    await settle(() => expect(screen.getByText('10월 5일 ~ 10월 11일')).toBeInTheDocument());
    await weekReady('어제 오후 11시 58분 기준');
  });
});
