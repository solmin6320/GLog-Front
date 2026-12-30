import { act, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import { fakeAnimate } from '@/test/animate';
import { backend, backendError } from '@/test/backend';
import { decemberYearLog, installActivityLog, weekLog, yearLog } from '@/test/fixtures/activityLog';
import { installHome, installTeamless } from '@/test/fixtures/home';
import { installProfiles, profiles } from '@/test/fixtures/profile';
import { renderRoute } from '@/test/render';

// 활동 내역 카드 (흐름문구 28-10 · 28-15 ⑭ · 33절 W2~W8 · 시각규격 16-5 H3~H7 · 16-12 ⑧). 날 · 달 고르기는 ActivityCard.pick.test.tsx.
// TEST_NOW 2026-10-01(목) 10:00 KST · 이번 주 9/28 ~ 10/4

const card = () => screen.findByRole('region', { name: /활동 내역$/ });
/** 숨김 글자 앞에 jsdom이 공백 하나를 넣어 계산한다 */
const MORE = /^자세히 ?, 이번 주 활동 내역$/;
const MORE_YEAR = /^자세히 ?, 올해 활동 내역$/;
const COLS = (region: HTMLElement) => within(within(region).getByRole('group', { name: '날짜별 활동' })).getAllByRole('button');
const MONTHS = (region: HTMLElement) => within(within(region).getByRole('group', { name: '달별 활동' })).getAllByRole('button');
const live = (region: HTMLElement) => region.querySelector(':scope [data-card] > [aria-live], :scope > [aria-live]')!;
const dec = { now: '2026-12-22T10:00:00+09:00' };

/** [일주일]을 누르고 그 그래프가 나올 때까지 */
async function toWeek(user: { click: (el: Element) => Promise<void> }) {
  const region = await card();
  await user.click(within(region).getByRole('button', { name: '일주일' }));
  await within(region).findByRole('group', { name: '날짜별 활동' });
  return region;
}

beforeEach(() => installHome());

describe('활동 내역 카드 — 홈', () => {
  it('Y14 · Y15: 처음은 [올해] — 제목 · 기간 · group 활동 내역 기간 안 토글 두 개, tab 역할 · [한 달] 없음. [일주일]을 누르면 제목 · 눌림이 바뀐다', async () => {
    const { user } = renderRoute('/');
    const region = await card();
    expect(within(region).getByRole('heading', { name: '올해 활동 내역' })).toBeInTheDocument();
    expect(await within(region).findByText('1/1 ~ 오늘(10/1)')).toBeInTheDocument();
    const group = within(region).getByRole('group', { name: '활동 내역 기간' });
    expect(within(group).getAllByRole('button').map((b) => [b.textContent, b.getAttribute('aria-pressed')])).toEqual([
      ['일주일', 'false'],
      ['올해', 'true'],
    ]);
    // 하단 탭 밀기와 겹치지 않게
    expect(group).toHaveAttribute('data-no-tab-swipe');
    expect(within(region).queryByRole('tab')).not.toBeInTheDocument();

    const week = within(group).getByRole('button', { name: '일주일' });
    await user.click(week);
    expect(within(region).getByRole('heading', { name: '이번 주 활동 내역' })).toBeInTheDocument();
    expect(week).toHaveAttribute('aria-pressed', 'true');
    expect(within(group).getByRole('button', { name: '올해' })).toHaveAttribute('aria-pressed', 'false');
    expect(await within(region).findByText('9/28 ~ 10/4')).toBeInTheDocument();
    expect(backend.calls('myActivityLog').map((c) => c.args.period)).toEqual(['THIS_YEAR', 'THIS_WEEK']);
    // 이미 눌린 버튼을 다시 누르면 아무 일도 없다
    await user.click(week);
    expect(week).toHaveAttribute('aria-pressed', 'true');
  });

  it('Y1 · Y2 · 16-12: 12월 22일 — 열두 달, 눈금 · 이번 달 테두리, 합계 쉼표, 줄마다 가장 큰 달 하나', async () => {
    installActivityLog(weekLog(), decemberYearLog());
    renderRoute('/', dec);
    const region = await card();
    expect(await within(region).findByText('1/1 ~ 오늘(12/22)')).toBeInTheDocument();
    const cols = MONTHS(region);
    expect(cols).toHaveLength(12);
    expect(cols.filter((c) => c.tabIndex === 0)).toEqual([cols[11]]);
    expect(cols[11]).toHaveAccessibleName('12월, 오늘까지, 기여 102회, 기록글 3개, 댓글 8개');
    expect(cols[9]).toHaveAccessibleName('10월, 기여 208회, 기록글 6개, 댓글 14개');
    expect(within(region).getByRole('group', { name: '달별 활동' })).toHaveAccessibleDescription('왼쪽 · 오른쪽 화살표로 달을 옮겨요.');
    const ticks = Array.from(region.querySelectorAll('.tick'));
    expect(ticks.map((t) => t.textContent)).toEqual(Array.from({ length: 12 }, (_, i) => `${i + 1}월`));
    expect(ticks.filter((t) => t.classList.contains('tickToday')).map((t) => t.textContent)).toEqual(['12월']);
    for (const [name, total] of [['GitHub 기여', '1,384회'], ['기록글', '43개'], ['댓글', '85개']] as const) {
      expect(within(region).getByText(name).parentElement).toHaveTextContent(`${name}${total}`);
    }
    expect(Array.from(region.querySelectorAll('em')).map((e) => e.textContent)).toEqual(['208', '6', '14']);
    expect(
      within(region).getByText('1월 1일부터 오늘까지 GitHub 기여 1,384회, 기록글 43개, 댓글 85개. 가장 많은 달은 10월이에요.'),
    ).toBeInTheDocument();
  });

  it('Y1 · 16-12 ②: 3월이면 달 셋 · 자리는 열둘. 오지 않은 달의 버튼 · 눈금이 없다', async () => {
    installActivityLog(weekLog(), yearLog({ today: '2026-03-09' }));
    renderRoute('/', { now: '2026-03-09T10:00:00+09:00' });
    const region = await card();
    await within(region).findByText('1/1 ~ 오늘(3/9)');
    expect(MONTHS(region)).toHaveLength(3);
    expect(region.querySelectorAll('.tick')).toHaveLength(3);
    expect(region.querySelector<HTMLElement>('[data-motion]')!.style.getPropertyValue('--n')).toBe('12');
    expect(within(region).queryByText(/아직 오지 않은/)).not.toBeInTheDocument();
  });

  it('Y6: 1월 1일 — 막대 하나, [이전 달] · [다음 달] 모두 aria-disabled, 요약에 가장 많은 달이 없다', async () => {
    installActivityLog(weekLog(), yearLog({ today: '2027-01-01', contributions: [2], records: [1], comments: [0], grassFetchedAt: '2027-01-01T06:00:00' }));
    renderRoute('/', { now: '2027-01-01T10:00:00+09:00' });
    const region = await card();
    await within(region).findByText('1/1 ~ 오늘(1/1)');
    expect(MONTHS(region)).toHaveLength(1);
    const row = within(region).getByRole('group', { name: '고른 달' });
    expect(within(row).getByRole('button', { name: '이전 달' })).toHaveAttribute('aria-disabled', 'true');
    expect(within(row).getByRole('button', { name: '다음 달' })).toHaveAttribute('aria-disabled', 'true');
    expect(within(region).getByText('1월 1일부터 오늘까지 GitHub 기여 2회, 기록글 1개, 댓글 0개.')).toBeInTheDocument();
  });

  it('Y4: 모르는 달은 — · 잔디 못 불러옴. 일부 모르는 달은 말풍선 · 표에만 못 불러온 날 N일 뺌, 고른 달 줄에는 없다', async () => {
    const log = decemberYearLog({ unknownDays: [0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 3, 0] });
    log.months[2] = { ...log.months[2]!, contributionCount: null, unknownDays: 31 };
    log.months[3] = { ...log.months[3]!, contributionCount: 0 };
    installActivityLog(weekLog(), log);
    const { user } = renderRoute('/', dec);
    const region = await card();
    expect(await within(region).findByText('잔디를 못 불러온 날 37일은 빼고 셌어요.')).toBeInTheDocument();
    const cols = MONTHS(region);
    expect(cols[2]).toHaveAccessibleName('3월, 잔디 못 불러옴, 기록글 4개, 댓글 8개');
    expect(cols[3]).toHaveAccessibleName('4월, 기여 0회, 못 불러온 날 3일 뺌, 기록글 5개, 댓글 11개');
    expect(region.querySelectorAll('.unknown')).toHaveLength(1);
    await user.click(cols[10]!);
    expect(region.querySelector('[style*="--ti"]')).toHaveTextContent('11월기여 176회못 불러온 날 3일 뺌기록글 5개댓글 12개');
    expect(within(region).getByRole('group', { name: '고른 달' })).not.toHaveTextContent('뺌');
    await user.click(within(region).getByRole('button', { name: MORE_YEAR }));
    const rows = within(screen.getByRole('dialog')).getAllByRole('row').slice(1);
    const cells = (i: number) => Array.from(rows[i]!.children).map((c) => c.textContent);
    expect(cells(2)).toEqual(['3월', '잔디 못 불러옴', '4개', '8개']);
    expect(cells(3)).toEqual(['4월', '0회못 불러온 날 3일 뺌', '5개', '11개']);
    expect(cells(10)).toEqual(['11월', '176회못 불러온 날 3일 뺌', '5개', '12개']);
  });

  it('GitHub 가입 전: 가입한 달보다 앞선 달은 막대 대신 점 · 말풍선 · 고른 달 · 표가 같은 말. 가입한 달은 기여 없음 (사용자 결정 2026-12-27)', async () => {
    const contributions = [0, 5, 0, 31, 0, 26, 40, 208, 176, 0];
    installActivityLog(weekLog({ contributions: [0, 1, 0, 0], joinedOn: '2026-09-29' }), yearLog({ contributions, joinedOn: '2026-03-12' }));
    const { user } = renderRoute('/');
    const region = await card();
    await within(region).findByText('1/1 ~ 오늘(10/1)');
    const cols = MONTHS(region);
    expect(cols[0]).toHaveAccessibleName('1월, GitHub 가입 전, 기록글 없음, 댓글 1개');
    expect(cols[1]).toHaveAccessibleName('2월, 기여 5회, 기록글 1개, 댓글 없음');
    expect(cols[2]).toHaveAccessibleName('3월, 기여 없음, 기록글 2개, 댓글 4개');
    expect(region.querySelectorAll('.beforeJoin')).toHaveLength(1);
    await user.click(cols[0]!);
    expect(region.querySelector('[style*="--ti"]')).toHaveTextContent('1월GitHub 가입 전기록글 없음댓글 1개');
    expect(within(region).getByRole('group', { name: '고른 달' })).toHaveTextContent('GitHub 가입 전 · 기록글 없음 · 댓글 1개');
    await user.click(within(region).getByRole('button', { name: MORE_YEAR }));
    const rows = within(screen.getByRole('dialog')).getAllByRole('row').slice(1);
    const cells = (i: number) => Array.from(rows[i]!.children).map((c) => c.textContent);
    expect(cells(0)).toEqual(['1월', 'GitHub 가입 전', '0개', '1개']);
    expect(cells(1)).toEqual(['2월', '5회', '1개', '0개']);
    expect(cells(2)).toEqual(['3월', '0회', '2개', '4개']);
    await user.keyboard('{Escape}');
    // [일주일]은 날로 나눈다
    await toWeek(user);
    expect(COLS(region).slice(0, 3).map((c) => c.getAttribute('aria-label'))).toEqual([
      '9월 28일 월요일, GitHub 가입 전, 기록글 없음, 댓글 없음',
      '9월 29일 화요일, 기여 1회, 기록글 1개, 댓글 1개',
      '9월 30일 수요일, 기여 없음, 기록글 없음, 댓글 2개',
    ]);
  });

  it('GitHub 가입일을 모르면(null) 기여가 없는 달은 지금처럼 기여 없음', async () => {
    installActivityLog(weekLog(), yearLog({ contributions: [0, 5] }));
    renderRoute('/');
    const region = await card();
    await within(region).findByText('1/1 ~ 오늘(10/1)');
    expect(MONTHS(region)[0]).toHaveAccessibleName('1월, 기여 없음, 기록글 없음, 댓글 1개');
    expect(region.querySelectorAll('.beforeJoin')).toHaveLength(0);
  });

  it('Y5: 오늘만 아직 모르면(기준 시각이 어제) 두 기간 모두 "잔디를 못 불러온 날"이 없다. 앞선 날도 모르면 그 수만', async () => {
    const grassFetchedAt = '2026-09-30T23:50:00';
    installActivityLog(weekLog({ contributions: [3, 1, 0, null], grassFetchedAt }), yearLog({ unknownDays: [0, 0, 0, 0, 0, 0, 0, 0, 0, 1], grassFetchedAt }));
    const { user, unmount } = renderRoute('/');
    let region = await card();
    await within(region).findByText('1/1 ~ 오늘(10/1)');
    expect(within(region).queryByText(/잔디를 못 불러온 날/)).not.toBeInTheDocument();
    region = await toWeek(user);
    expect(COLS(region)[3]).toHaveAccessibleName('10월 1일 목요일, 오늘, 잔디 못 불러옴, 기록글 없음, 댓글 없음');
    expect(within(region).queryByText(/잔디를 못 불러온 날/)).not.toBeInTheDocument();
    unmount();

    installActivityLog(weekLog({ contributions: [null, null, 0, null], grassFetchedAt }), yearLog({ unknownDays: [0, 0, 0, 0, 0, 0, 0, 0, 2, 1], grassFetchedAt }));
    const again = renderRoute('/');
    region = await card();
    expect(await within(region).findByText('잔디를 못 불러온 날 2일은 빼고 셌어요.')).toBeInTheDocument();
    region = await toWeek(again.user);
    expect(within(region).getByText('잔디를 못 불러온 날 2일은 빼고 셌어요.')).toBeInTheDocument();
  });

  it('Y11: [자세히] 표 머리 달, 1월부터 이번 달까지, 마지막 행 오늘까지, 0은 0회 · 0개', async () => {
    const { user } = renderRoute('/');
    const region = await card();
    await user.click(await within(region).findByRole('button', { name: MORE_YEAR }));
    const dialog = screen.getByRole('dialog', { name: '올해 활동 내역' });
    expect(dialog).toHaveTextContent('1/1 ~ 오늘(10/1)GitHub 기여 521회 · 기록글 18개 · 댓글 41개');
    const table = within(dialog).getByRole('table', { name: '올해 활동 내역' });
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['달', 'GitHub 기여', '기록글', '댓글']);
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(10);
    expect(Array.from(rows[7]!.children).map((c) => c.textContent)).toEqual(['8월', '208회', '6개', '14개']);
    expect(Array.from(rows[9]!.children).map((c) => c.textContent)).toEqual(['10월오늘까지', '0회', '0개', '0개']);
    expect(dialog).toHaveTextContent('오늘까지의 활동이에요. 지운 글 · 댓글은 세지 않아요.');
  });

  it('43-7: 요약은 기간을 바꿨을 때만 aria-live로 읽힌다 — 처음 그릴 때 · 값만 바뀔 때는 읽히지 않는다', async () => {
    let year = yearLog();
    backend.on('myActivityLog', ({ period }) => (period === 'THIS_WEEK' ? weekLog() : year));
    const { user, client } = renderRoute('/');
    const region = await card();
    const first = await within(region).findByText(/^1월 1일부터 오늘까지 GitHub 기여 521회/);
    expect(first).not.toHaveAttribute('aria-live');
    expect(live(region)).toBeEmptyDOMElement();

    await toWeek(user);
    expect(live(region)).toHaveTextContent(/^9월 28일 월요일부터 10월 4일 일요일까지 GitHub 기여 4회/);
    // 같은 문장이 두 곳에 있으면 두 번 읽힌다
    expect(within(region).getAllByText(/^9월 28일 월요일부터/)).toHaveLength(1);
    await user.click(within(region).getByRole('button', { name: '올해' }));
    await waitFor(() => expect(live(region)).toHaveTextContent(/^1월 1일부터 오늘까지 GitHub 기여 521회/));

    year = yearLog({ contributions: [12, 8, 20, 31, 0, 26, 40, 208, 176, 9] });
    await act(async () => void (await client.refetchQueries({ include: ['ActivityLogQuery'] })));
    expect(await within(region).findByText(/^1월 1일부터 오늘까지 GitHub 기여 530회/)).not.toHaveAttribute('aria-live');
    expect(live(region)).toBeEmptyDOMElement();
  });

  it('43-3 #3 · #4: 뒤에서 값이 바뀌어도 고른 달 · 초점 · 말풍선 · 열린 [자세히]가 그대로고 막대가 다시 오르지 않는다', async () => {
    let log = decemberYearLog();
    backend.on('myActivityLog', () => log);
    const { user, client } = renderRoute('/', dec);
    const region = await card();
    await within(region).findByText('1,384회');
    act(() => MONTHS(region)[11]!.focus());
    await user.keyboard('{ArrowLeft}{ArrowLeft}');
    const chart = region.querySelector('[data-motion]');
    const motion = chart!.getAttribute('data-motion');
    const refetch = async (next: typeof log) => {
      log = next;
      await act(async () => void (await client.refetchQueries({ include: ['ActivityLogQuery'] })));
    };
    await refetch(decemberYearLog({ contributions: [86, 52, 118, 141, 97, 163, 74, 38, 129, 210, 176, 105] }));
    await within(region).findByText('1,389회');
    expect(MONTHS(region)[9]).toHaveFocus();
    expect(region.querySelector('[style*="--ti"]')).toHaveTextContent('10월기여 210회');
    expect(within(region).getByRole('group', { name: '고른 달' })).toHaveTextContent('기여 210회');
    expect(region.querySelector('[data-motion]')).toBe(chart);
    expect(chart).toHaveAttribute('data-motion', motion);

    await user.click(within(region).getByRole('button', { name: MORE_YEAR }));
    await refetch(decemberYearLog());
    const dialog = screen.getByRole('dialog', { name: '올해 활동 내역' });
    await waitFor(() => expect(dialog).toHaveTextContent('GitHub 기여 1,384회'));
  });

  it('Y7: 12월을 그린 뒤 1월 응답이 오면 기간 · 막대 · 고른 달이 함께 바뀐다(열린 말풍선은 닫힌다)', async () => {
    let log = decemberYearLog();
    backend.on('myActivityLog', () => log);
    const { user, client } = renderRoute('/', dec);
    const region = await card();
    await within(region).findByText('1,384회');
    await user.click(MONTHS(region)[9]!);
    expect(region.querySelector('[style*="--ti"]')).not.toBeNull();
    log = yearLog({ today: '2027-01-01', contributions: [2], records: [0], comments: [1], grassFetchedAt: '2027-01-01T06:00:00' });
    await act(async () => void (await client.refetchQueries({ include: ['ActivityLogQuery'] })));
    expect(await within(region).findByText('1/1 ~ 오늘(1/1)')).toBeInTheDocument();
    expect(MONTHS(region)).toHaveLength(1);
    expect(within(region).getByRole('group', { name: '고른 달' })).toHaveTextContent('1월 · 오늘까지');
    expect(region.querySelector('[style*="--ti"]')).toBeNull();
  });

  it('T2 · T3 · H3: 위 묶음 아래 · 공지 위, 줄 머리 합계(GitHub 기여 4회 · 기록글 1개 · 댓글 3개) + 가장 큰 날 숫자 1개씩', async () => {
    const { user } = renderRoute('/');
    const region = await toWeek(user);
    const order = [screen.getByRole('region', { name: '이번 주 진행' }), region, screen.getByRole('region', { name: '공지' })];
    expect(order[0]!.compareDocumentPosition(order[1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(order[1]!.compareDocumentPosition(order[2]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const [name, total] of [['GitHub 기여', '4회'], ['기록글', '1개'], ['댓글', '3개']] as const) {
      expect(within(region).getByText(name).parentElement).toHaveTextContent(`${name}${total}`);
    }
    // 가장 큰 날: 기여 월 3 · 기록글 화 1 · 댓글 수 2 — 숫자는 줄마다 하나
    expect(region.querySelectorAll('em')).toHaveLength(3);
    expect(Array.from(region.querySelectorAll('em')).map((e) => e.textContent)).toEqual(['3', '1', '2']);
  });

  it('28-6 · W6 · H7: 요약 문장 · 차트 묶음 이름 · 키 안내 · 열 이름 문장, 말풍선은 aria-hidden', async () => {
    const { user } = renderRoute('/');
    const region = await toWeek(user);
    const summary = await within(region).findByText(
      '9월 28일 월요일부터 10월 4일 일요일까지 GitHub 기여 4회, 기록글 1개, 댓글 3개. 가장 많은 날은 9월 28일 월요일이에요.',
    );
    // 월 3 · 화 3(1 + 1 + 1)으로 같으면 이른 날 (28-6)
    expect(summary).toBeInTheDocument();
    const chart = within(region).getByRole('group', { name: '날짜별 활동' });
    expect(chart).toHaveAccessibleDescription('왼쪽 · 오른쪽 화살표로 날짜를 옮겨요.');
    const cols = COLS(region);
    expect(cols).toHaveLength(7);
    expect(cols.map((c) => c.getAttribute('aria-label'))).toEqual([
      '9월 28일 월요일, 기여 3회, 기록글 없음, 댓글 없음',
      '9월 29일 화요일, 기여 1회, 기록글 1개, 댓글 1개',
      '9월 30일 수요일, 기여 없음, 기록글 없음, 댓글 2개',
      '10월 1일 목요일, 오늘, 기여 없음, 기록글 없음, 댓글 없음',
      '10월 2일 금요일, 아직 오지 않은 날',
      '10월 3일 토요일, 아직 오지 않은 날',
      '10월 4일 일요일, 아직 오지 않은 날',
    ]);
  });

  it('16-5 키보드: 탭 한 자리(처음은 오늘 열) · ← → Home End · 초점 열 툴팁 · Esc는 툴팁만 닫고 포커스는 둔다', async () => {
    const { user } = renderRoute('/');
    const region = await toWeek(user);
    const cols = COLS(region);
    expect(cols.filter((c) => c.tabIndex === 0)).toEqual([cols[3]]);
    act(() => cols[3]!.focus());
    const tip = () => region.querySelector('[aria-hidden="true"][style*="--ti"]');
    expect(tip()).toHaveTextContent('10월 1일 목요일 · 오늘');
    await user.keyboard('{ArrowLeft}');
    expect(cols[2]).toHaveFocus();
    expect(cols[2]!.tabIndex).toBe(0);
    expect(cols[3]!.tabIndex).toBe(-1);
    expect(tip()).toHaveTextContent('9월 30일 수요일기여 없음기록글 없음댓글 2개');
    await user.keyboard('{End}');
    expect(cols[6]).toHaveFocus();
    expect(tip()).toHaveTextContent('아직 오지 않은 날');
    await user.keyboard('{Home}');
    expect(cols[0]).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(tip()).toBeNull();
    expect(cols[0]).toHaveFocus();
  });

  it('16-5 누름: 열을 누르면 그 날 툴팁 · 같은 열을 다시 누르면 닫힘 · 카드 밖을 누르면 닫힘 · 대화상자는 열리지 않는다', async () => {
    const { user } = renderRoute('/');
    const region = await toWeek(user);
    const cols = COLS(region);
    const tip = () => region.querySelector('[style*="--ti"]');
    await user.click(cols[1]!);
    expect(tip()).toHaveTextContent('9월 29일 화요일기여 1회기록글 1개댓글 1개');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(cols[2]!);
    expect(tip()).toHaveTextContent('9월 30일 수요일');
    await user.click(cols[2]!);
    expect(tip()).toBeNull();
    await user.click(cols[0]!);
    expect(tip()).not.toBeNull();
    await user.click(screen.getByRole('heading', { level: 1 }));
    expect(tip()).toBeNull();
  });

  it('W3 · W4 · H6: [자세히]는 aria-haspopup 버튼(내 경고 [자세히]는 링크) — 대화상자 표 머리 · 0 표기 · 오늘 표시 · 아래 문장, 닫으면 [자세히]로', async () => {
    const { user } = renderRoute('/');
    const region = await toWeek(user);
    const more = await within(region).findByRole('button', { name: MORE });
    expect(more).toHaveAttribute('aria-haspopup', 'dialog');
    expect(screen.getByRole('link', { name: /^자세히 ?, 내 경고$/ })).toBeInTheDocument();
    await user.click(more);
    const dialog = screen.getByRole('dialog', { name: '이번 주 활동 내역' });
    expect(within(dialog).getByRole('button', { name: '닫기' })).toHaveFocus();
    expect(dialog).toHaveTextContent('9/28 ~ 10/4GitHub 기여 4회 · 기록글 1개 · 댓글 3개');
    const table = within(dialog).getByRole('table', { name: '이번 주 활동 내역' });
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['날짜', 'GitHub 기여', '기록글', '댓글']);
    const rows = within(table).getAllByRole('row').slice(1);
    // 오늘까지만(4행), 0도 '0회' · '0개'
    expect(rows.map((r) => Array.from(r.children).map((c) => c.textContent))).toEqual([
      ['9/28 월', '3회', '0개', '0개'],
      ['9/29 화', '1회', '1개', '1개'],
      ['9/30 수', '0회', '0개', '2개'],
      ['10/1 목오늘', '0회', '0개', '0개'],
    ]);
    expect(dialog).toHaveTextContent('오늘까지의 활동이에요. 지운 글 · 댓글은 세지 않아요.');
    await user.click(within(dialog).getByRole('button', { name: '닫기' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(more).toHaveFocus();
  });

  it('T3 · T7 · 28-4: 잔디 FAILED면 기여 —(합계 · 칸 · 표 잔디 못 불러옴), 기록글 · 댓글은 그대로', async () => {
    installActivityLog(weekLog({ grassStatus: 'NOT_LOADED' }), yearLog({ grassStatus: 'NOT_LOADED' }));
    const { user } = renderRoute('/');
    // [올해]도 같다 (Y10)
    let region = await card();
    expect((await within(region).findByText('GitHub 기여')).parentElement).toHaveTextContent('GitHub 기여—');
    expect(MONTHS(region)[7]).toHaveAccessibleName('8월, 잔디 못 불러옴, 기록글 6개, 댓글 14개');
    expect(within(region).queryByText(/잔디를 못 불러온 날/)).not.toBeInTheDocument();
    region = await toWeek(user);
    const label = (await within(region).findByText('GitHub 기여')).parentElement!;
    expect(label).toHaveTextContent('GitHub 기여—');
    expect(COLS(region)[0]).toHaveAccessibleName('9월 28일 월요일, 잔디 못 불러옴, 기록글 없음, 댓글 없음');
    expect(
      within(region).getByText(
        '9월 28일 월요일부터 10월 4일 일요일까지 GitHub 기여는 불러오지 못했어요. 기록글 1개, 댓글 3개. 가장 많은 날은 9월 29일 화요일이에요.',
      ),
    ).toBeInTheDocument();
    await user.click(within(region).getByRole('button', { name: MORE }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveTextContent('GitHub 기여 — · 기록글 1개 · 댓글 3개');
    expect(within(dialog).getAllByText('잔디 못 불러옴')).toHaveLength(4);
  });

  it('T8: 모두 0이면 "올해에는 아직 활동이 없어요." / "이번 주에는 아직 활동이 없어요."', async () => {
    const none = { contributions: [], records: [], comments: [] };
    installActivityLog(weekLog(none), yearLog(none));
    const { user } = renderRoute('/');
    const region = await card();
    expect(await within(region).findAllByText('올해에는 아직 활동이 없어요.')).toHaveLength(2); // 보이는 글(aria-hidden) + 요약
    expect(region.querySelectorAll('em')).toHaveLength(0);
    await toWeek(user);
    expect(within(region).getAllByText('이번 주에는 아직 활동이 없어요.')).toHaveLength(2);
  });

  it('T4: 카드 쿼리가 실패해도 ② · 공지는 그대로, 카드에 "활동 내역을 불러오지 못했어요." + [다시 시도]', async () => {
    let fail = true;
    backend.on('myActivityLog', () => {
      if (fail) throw backendError('INTERNAL_ERROR');
      return yearLog();
    });
    const { user } = renderRoute('/');
    const region = await card();
    expect(await within(region).findByText('활동 내역을 불러오지 못했어요.')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '이번 주 진행' })).toBeInTheDocument();
    expect(within(region).getByRole('heading', { name: '올해 활동 내역' })).toBeInTheDocument();
    fail = false;
    await user.click(within(region).getByRole('button', { name: '다시 시도' }));
    expect(await within(region).findByText('521회')).toBeInTheDocument();
  });

  it('T9: 팀 있음 카드에는 기준 시각 · 반영 안내가 없다(②에 있음)', async () => {
    renderRoute('/');
    const region = await card();
    await within(region).findByText('521회');
    expect(within(region).queryByText('오늘 오전 6시 기준')).not.toBeInTheDocument();
    expect(within(region).queryByText('기록글은 바로 반영돼요.')).not.toBeInTheDocument();
  });

  it('T2 · T9 팀 없음(C): 안내 카드 아래 · 공지 위, 머리에 기준 시각, 바닥 왼쪽에 반영 안내 · 잔디 상태 문장', async () => {
    installTeamless();
    renderRoute('/', { as: 'noteam' });
    const region = await card();
    expect(await within(region).findByText('오늘 오전 6시 기준')).toBeInTheDocument();
    expect(within(region).getByText('기록글은 바로 반영돼요.')).toBeInTheDocument();
    const teamless = screen.getByRole('region', { name: '팀 참가 안내' });
    expect(teamless.compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(region).queryByRole('button', { name: /새로고침/ })).not.toBeInTheDocument();
  });

  it.each([
    [{ grassStatus: 'NOT_LOADED' as const }, 'GitHub 잔디를 불러오지 못했어요.'],
    [{ grassStatus: 'IDENTITY_MISMATCH' as const }, 'GitHub 아이디가 바뀌었어요. 다시 로그인하면 잔디가 연결돼요.'],
    [{ contributionsHidden: true }, 'GitHub에서 비공개 기여 표시를 켜야 잔디가 반영돼요.'],
  ])('28-4 팀 없음(C) 잔디 상태 문장 %o', async (o, text) => {
    installTeamless();
    installActivityLog(weekLog(o), yearLog(o));
    renderRoute('/', { as: 'noteam' });
    const region = await card();
    expect(await within(region).findByText(text)).toBeInTheDocument();
    if ('contributionsHidden' in o) expect(within(region).getByRole('link', { name: '설정 방법' })).toHaveAttribute('href', '/notices/2');
  });

  it.each([
    [254, ['1월', '2', '3']], // 320 화면의 그래프 폭
    [699, ['1월', '2월', '3월']], // 960 화면의 그래프 폭
  ])('16-12 ② 달 눈금: 그래프 폭 %i → %j. 읽는 이름은 늘 N월', async (plot, first) => {
    const rect = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.parentElement?.classList.contains('probe')) return new DOMRect(0, 0, plot, 0);
      if (this.parentElement?.parentElement?.classList.contains('probe')) return new DOMRect(0, 0, 25, 0);
      return rect.call(this);
    });
    installActivityLog(weekLog(), decemberYearLog());
    renderRoute('/', dec);
    const region = await card();
    await within(region).findByText('1,384회');
    const ticks = Array.from(region.querySelectorAll('.tick')).map((t) => t.textContent);
    expect(ticks.slice(0, 3)).toEqual(first);
    expect(MONTHS(region)[1]).toHaveAccessibleName(/^2월,/);
  });

  it('H4: 카드가 30% 보일 때 한 번 오르고, 전환 때 다시 오른다. 움직임 줄이기면 없음', async () => {
    const observers: { cb: IntersectionObserverCallback; el?: Element }[] = [];
    class IO {
      cb: IntersectionObserverCallback;
      constructor(cb: IntersectionObserverCallback) {
        this.cb = cb;
        observers.push({ cb });
      }
      observe(el: Element) {
        observers[observers.length - 1]!.el = el;
      }
      disconnect() {}
      unobserve() {}
      takeRecords() {
        return [];
      }
    }
    vi.stubGlobal('IntersectionObserver', IO);
    try {
      const { user } = renderRoute('/');
      const region = await card();
      await within(region).findByText('521회');
      const chart = () => region.querySelector('[data-motion]')!;
      expect(chart()).toHaveAttribute('data-motion', 'wait');
      const o = observers.find((x) => x.el?.contains(region))!;
      act(() => o.cb([{ isIntersecting: true, intersectionRatio: 0.4 } as IntersectionObserverEntry], {} as IntersectionObserver));
      expect(chart()).toHaveAttribute('data-motion', 'play');
      await waitFor(() => expect(chart()).toHaveAttribute('data-motion', 'done'));
      const before = chart();
      await user.click(within(region).getByRole('button', { name: '일주일' }));
      await within(region).findByText('9/28 ~ 10/4');
      expect(chart()).not.toBe(before);
      expect(chart()).toHaveAttribute('data-motion', 'play');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('기간을 바꾸면 새 칸의 흰 칩이 미끄러져 온다 (시각규격 38절 2항)', async () => {
    const { calls, restore } = fakeAnimate();
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(80);
    const { user } = renderRoute('/');
    const region = await toWeek(user);
    const week = within(region).getByRole('button', { name: '일주일' });
    expect(calls.filter((c) => c.options.pseudoElement === '::before').map((c) => c.el)).toEqual([week]);
    restore();
  });

  it('H4 움직임 줄이기(prefers-reduced-motion: reduce)면 처음부터 끝 모양', async () => {
    const mm = vi.spyOn(window, 'matchMedia').mockImplementation(
      (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList,
    );
    try {
      renderRoute('/');
      const region = await card();
      await within(region).findByText('521회');
      expect(region.querySelector('[data-motion]')).toHaveAttribute('data-motion', 'off');
    } finally {
      mm.mockRestore();
    }
  });
});

describe('활동 내역 카드 — 프로필 (28-13 U1, 자리 = ④ 잔디 아래 · 경고 | 이력 위)', () => {
  beforeEach(() => installProfiles());

  it('내 프로필: myActivityLog, ④ GitHub 잔디 바로 다음, 기준 시각은 카드에 없다', async () => {
    renderRoute('/profile/me');
    const region = await card();
    await within(region).findByText('521회');
    const grass = screen.getByRole('region', { name: 'GitHub 잔디' });
    expect(grass.nextElementSibling).toContainElement(region);
    expect(within(region).queryByText(/기준$/)).not.toBeInTheDocument();
    expect(backend.calls('memberActivityLog')).toHaveLength(0);
  });

  it('남의 프로필: memberActivityLog(memberId) — 같은 모양 · 같은 값', async () => {
    const { user } = renderRoute('/profile/2');
    const region = await card();
    await within(region).findByText('521회');
    expect(backend.calls('memberActivityLog')[0]?.args).toEqual({ memberId: '2', period: 'THIS_YEAR' });
    expect(backend.calls('myActivityLog')).toHaveLength(0);
    await user.click(within(region).getByRole('button', { name: '일주일' }));
    expect(await within(region).findByRole('heading', { name: '이번 주 활동 내역' })).toBeInTheDocument();
    expect(backend.calls('memberActivityLog')[1]?.args).toEqual({ memberId: '2', period: 'THIS_WEEK' });
  });

  it('남의 프로필도 GitHub 가입 전을 나눈다 — 1년 잔디와 활동 내역이 같은 말', async () => {
    const all = profiles();
    const days = all['2']!.grass!.days.filter((d) => d.date >= '2026-03-12');
    all['2']!.grass = { ...all['2']!.grass!, from: '2026-03-12', joinedOn: '2026-03-12', days };
    installProfiles(all);
    installActivityLog(weekLog(), yearLog({ contributions: [0, 0, 20], joinedOn: '2026-03-12' }));
    renderRoute('/profile/2');
    const region = await card();
    await within(region).findByText('1/1 ~ 오늘(10/1)');
    expect(MONTHS(region)[1]).toHaveAccessibleName('2월, GitHub 가입 전, 기록글 1개, 댓글 없음');
    const grass = screen.getByRole('region', { name: 'GitHub 잔디' });
    expect(within(grass).getByText('2월 28일 토요일, GitHub 가입 전')).toBeInTheDocument();
    expect(within(grass).queryByText(/3월 12일 목요일, GitHub 가입 전/)).not.toBeInTheDocument();
    expect(within(grass).queryByText(/잔디 못 불러옴/)).not.toBeInTheDocument();
  });

  it('남의 아이디 변경은 못 불러옴과 같게(기여 —) 보인다', async () => {
    installActivityLog(weekLog(), yearLog({ grassStatus: 'IDENTITY_MISMATCH' }));
    renderRoute('/profile/2');
    const region = await card();
    expect(await within(region).findByText('GitHub 기여')).toBeInTheDocument();
    expect(within(region).getByText('GitHub 기여').parentElement).toHaveTextContent('GitHub 기여—');
  });
});
