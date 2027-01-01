// CM-01 홈의 저절로 하는 조회 (흐름문구 43-11 G1 ~ G10 · G21)
import { act, fireEvent, screen, within } from '@testing-library/react';
import { backend, backendError } from '@/test/backend';
import { installActivityLog, weekLog, yearLog } from '@/test/fixtures/activityLog';
import { installHome, installTeamless } from '@/test/fixtures/home';
import { count, inTurn, NEW, NEW_AT, NEW_YEAR, newWeek, OLD, oldWeek, open, pass, pings, quiet, region, S, settle, setVisible, spoken, SPOKEN, startVisible, toasts, watchRequests, watchSkeleton } from '@/test/grassLive';
import { rolling, stubAnimations } from '@/test/roll';

beforeEach(() => {
  startVisible();
  installHome();
});

const homeReady = (asOf = OLD) =>
  settle(() => {
    expect(within(region('이번 주 진행')).getByText(asOf)).toBeInTheDocument();
    expect(within(region(/활동 내역$/)).getByRole('group', { name: '달별 활동' })).toBeInTheDocument();
  });

describe('홈', () => {
  it('G1 · G4 · G10: 옛 값(true) → 2초 뒤 새 값. 숫자 · 기준 시각이 바뀌고 뼈대 · 토스트가 없다. 읽는 것은 처음 한 번', async () => {
    backend.on('myWeeklyActivity', inTurn(oldWeek({ grassRefreshing: true }), newWeek(), newWeek({ grassFetchedAt: '2026-10-01T10:05:00' })));
    open('/');
    await homeReady();
    expect(region('이번 주 진행')).toHaveTextContent(/인증일\s*2\s*\/\s*3일/);
    const skeleton = watchSkeleton();
    await pass(2 * S);
    await homeReady(NEW);
    expect(region('이번 주 진행')).toHaveTextContent(/인증일\s*3\s*\/\s*3일/);
    expect(spoken()).toEqual([SPOKEN]);
    expect(count('myWeeklyActivity')).toBe(2);

    // 2분 10초 뒤 저절로 바뀐 것은 읽지 않는다 — 앞 문장이 그대로라 다시 읽히지 않는다
    await pass(130 * S);
    await homeReady('오늘 오전 10시 5분 기준');
    expect(count('myWeeklyActivity')).toBe(3);
    expect(spoken()).toEqual([SPOKEN]);
    expect(skeleton()).toBe(false);
    expect(toasts()).toEqual([]);
  });

  it('MV-11: 보고 있는데 새 값이 오면 바뀐 숫자만 굴러간다. 처음 받을 때는 구르지 않는다 (시각규격 38절 3항)', async () => {
    backend.on('myWeeklyActivity', inTurn(oldWeek({ grassRefreshing: true }), newWeek()));
    const played = stubAnimations();
    open('/');
    await homeReady();
    await quiet();
    expect(played).toHaveLength(0);
    await pass(2 * S);
    await homeReady(NEW);
    expect(rolling(region('이번 주 진행'))).toBe('2 3');
    expect(played).toHaveLength(1); // 기록글 · 누적 경고는 그대로다
  });

  it('G2 · G9: false면 2분에는 0번, 2분 10초에 한 번. 두 조회가 함께 나가고 가벼운 조회 · 받은 초대 · 남의 조회는 없다', async () => {
    open('/');
    await homeReady();
    await quiet();
    const before = { pings: pings(), invites: count('receivedTeamInvitations') };
    await pass(125 * S);
    expect([count('myWeeklyActivity'), count('myActivityLog')]).toEqual([1, 1]);
    await pass(6 * S);
    expect([count('myWeeklyActivity'), count('myActivityLog')]).toEqual([2, 2]);
    expect({ pings: pings(), invites: count('receivedTeamInvitations') }).toEqual(before);
    expect(backend.calls('myActivityLog').map((c) => c.args.period)).toEqual(['THIS_YEAR', 'THIS_YEAR']);
  });

  it('저절로 하는 조회 한 번에 백엔드 요청 3개 — 공지 목록은 다시 부르지 않는다', async () => {
    open('/');
    await homeReady();
    // 실시간 연결이 이어지면 종의 숫자를 한 번 새로 읽는다(49-17). 그 뒤부터 센다
    await pass(2 * S);
    const bell = count('unreadNotificationCount');
    expect(bell).toBe(2);
    const notices = count('notices');
    const requests = watchRequests();
    await pass(131 * S);
    expect(requests()).toBe(3);
    expect(count('unreadNotificationCount')).toBe(bell);
    expect([count('myWeeklyActivity'), count('myWarningSummary'), count('myActivityLog')]).toEqual([2, 2, 2]);
    expect(count('notices')).toBe(notices);
  });

  it('G5: 활동 내역만 true여도 둘 다 다시 묻고, 합쳐 5번에서 그친다', async () => {
    installActivityLog(weekLog(), { ...yearLog(), grassRefreshing: true });
    open('/');
    await homeReady();
    for (let i = 0; i < 12; i += 1) await pass(3 * S);
    expect([count('myWeeklyActivity'), count('myActivityLog')]).toEqual([6, 6]);
    expect(toasts()).toEqual([]);
  });

  it('G4: 저절로 한 조회가 모두 실패해도 옛 값 · 옛 기준 시각이 그대로고 오류 문장 · 토스트가 없다', async () => {
    const down = backendError('INTERNAL_ERROR');
    backend.on('myWeeklyActivity', inTurn(oldWeek({ grassRefreshing: true }), down)).on('myActivityLog', inTurn(yearLog(), down));
    open('/');
    await homeReady();
    const skeleton = watchSkeleton();
    for (let i = 0; i < 7; i += 1) await pass(3 * S);
    expect(count('myWeeklyActivity')).toBe(6);
    await homeReady(OLD);
    expect(region('이번 주 진행')).toHaveTextContent(/인증일\s*2\s*\/\s*3일/);
    expect(screen.queryByText(/잠시 문제가 생겼어요|불러오지 못했어요/)).not.toBeInTheDocument();
    expect(skeleton()).toBe(false);
    expect(toasts()).toEqual([]);
    expect(spoken()).toEqual([]);
  });

  it('G6 · G10: [자세히]를 연 채 새 값이 오면 창 · 초점이 그대로고 표 값만 바뀐다. 요약은 읽지 않는다', async () => {
    backend.on('myActivityLog', inTurn(yearLog(), NEW_YEAR));
    open('/');
    await homeReady();
    fireEvent.click(within(region(/활동 내역$/)).getByRole('button', { name: /^자세히/ }));
    const dialog = screen.getByRole('dialog');
    const lastRow = () => within(dialog).getAllByRole('row').at(-1)!;
    expect(lastRow()).toHaveTextContent(/10월.*0회/);
    const focused = document.activeElement;
    expect(dialog).toContainElement(focused as HTMLElement);
    await pass(130 * S);
    await settle(() => expect(lastRow()).toHaveTextContent('5회'));
    expect(screen.getByRole('dialog')).toBe(dialog);
    expect(document.activeElement).toBe(focused);
    expect(Array.from(document.querySelectorAll('[aria-live="polite"]')).some((e) => /기여 \d/.test(e.textContent ?? ''))).toBe(false);
  });

  it('G6: 고른 달 · 열린 말풍선 · 초점 · 그래프가 그대로다 (같은 요소라 다시 오르지 않는다)', async () => {
    backend.on('myActivityLog', inTurn(yearLog(), NEW_YEAR));
    open('/');
    await homeReady();
    const card = region(/활동 내역$/);
    const months = () => within(within(card).getByRole('group', { name: '달별 활동' })).getAllByRole('button');
    const august = months()[7]!;
    act(() => august.focus());
    const chart = card.querySelector('[data-motion]')!;
    const motion = chart.getAttribute('data-motion');
    const tip = card.querySelector('[style*="--ti"]')!;
    expect(tip).toHaveTextContent('8월');
    const tipText = tip.textContent;
    await pass(130 * S);
    await settle(() => expect(months()[9]).toHaveAccessibleName(/기여 5회/));
    expect(document.activeElement).toBe(august);
    expect(august).toHaveAttribute('tabindex', '0');
    expect(card.querySelector('[style*="--ti"]')).toBe(tip);
    expect(tip.textContent).toBe(tipText);
    expect(card.querySelector('[data-motion]')).toBe(chart);
    expect(chart.getAttribute('data-motion')).toBe(motion);
  });

  it('G7: 다시 조회를 기다리는 중 [새로고침]이 성공하면 토스트 하나, 남은 다시 조회는 없다', async () => {
    backend
      .on('myWeeklyActivity', inTurn(oldWeek({ grassRefreshing: true }), newWeek()))
      .on('refreshMyGrass', { fetchedAt: NEW_AT, nextAvailableAt: '2026-10-01T10:12:00' });
    open('/');
    await homeReady();
    fireEvent.click(screen.getByRole('button', { name: /^새로고침/ }));
    await settle(() => expect(toasts()).toEqual(['잔디를 다시 불러왔어요.']));
    await homeReady(NEW);
    const asked = count('myWeeklyActivity');
    await pass(30 * S);
    expect(count('myWeeklyActivity')).toBe(asked);
    expect(spoken()).toEqual([]);
  });

  it('G8: 숨은 동안 0번, 돌아오면 바로 한 번. 바뀌어도 읽지 않는다', async () => {
    backend.on('myWeeklyActivity', inTurn(oldWeek(), newWeek()));
    open('/');
    await homeReady();
    setVisible(false);
    await pass(600 * S);
    expect(count('myWeeklyActivity')).toBe(1);
    setVisible(true);
    await homeReady(NEW);
    expect(count('myWeeklyActivity')).toBe(2);
    expect(spoken()).toEqual([]);
  });

  it('G10: 팀 없는 홈(C)은 활동 내역 카드에 보이는 기준 시각으로 읽는다', async () => {
    installTeamless();
    backend.on('myActivityLog', inTurn({ ...yearLog(), grassRefreshing: true }, NEW_YEAR));
    open('/', { as: 'noteam' });
    await settle(() => expect(within(region(/활동 내역$/)).getByText(OLD)).toBeInTheDocument());
    await pass(2 * S);
    await settle(() => expect(within(region(/활동 내역$/)).getByText(NEW)).toBeInTheDocument());
    await settle(() => expect(spoken()).toEqual([SPOKEN]));
  });

  it('G21: 자정을 넘기면 다음 조회 뒤 기준 시각이 새 날의 "오늘"이다', async () => {
    backend.on('myWeeklyActivity', inTurn(oldWeek({ grassFetchedAt: '2026-10-01T23:58:00' }), oldWeek({ grassFetchedAt: '2026-10-02T00:01:00' })));
    open('/', { now: '2026-10-01T23:59:00+09:00' });
    await homeReady('오늘 오후 11시 58분 기준');
    await pass(130 * S);
    await homeReady('오늘 오전 0시 1분 기준');
  });
});
