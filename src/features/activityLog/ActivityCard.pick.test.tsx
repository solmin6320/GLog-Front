import { act, createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import { decemberYearLog, installActivityLog, weekLog } from '@/test/fixtures/activityLog';
import { installHome } from '@/test/fixtures/home';
import { renderRoute } from '@/test/render';

// 활동 내역 카드의 날 · 달 고르기 (흐름문구 28-14 · 28-15 ② · 시각규격 16-5 F8 · 16-12 ③)

const card = () => screen.findByRole('region', { name: /활동 내역$/ });
const COLS = (region: HTMLElement) => within(within(region).getByRole('group', { name: '달별 활동' })).getAllByRole('button');

beforeEach(() => installHome());

/** jsdom 26에는 PointerEvent가 없다 — 없으면 fireEvent가 pointerType · clientX 없는 Event를 보낸다 */
class TestPointerEvent extends MouseEvent {
  readonly pointerId: number;
  readonly pointerType: string;
  readonly isPrimary: boolean;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
    this.pointerType = init.pointerType ?? '';
    this.isPrimary = init.isPrimary ?? false;
  }
}

describe('고른 날 · 고른 달 — 문지르기 · 이전/다음 버튼 (사용자 결정 2026-12-22)', () => {
  beforeEach(() => {
    vi.stubGlobal('PointerEvent', TestPointerEvent);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const row = (region: HTMLElement) => within(region).getByRole('group', { name: /^고른 [날달]$/ });
  const rowText = (region: HTMLElement) => row(region).querySelector('p')!.textContent;
  const said = (region: HTMLElement) => row(region).querySelector('[aria-live]')!.textContent;
  const tip = (region: HTMLElement) => region.querySelector('[style*="--ti"]');
  const prev = (region: HTMLElement) => within(row(region)).getByRole('button', { name: /^이전 [날달]$/ });
  const next = (region: HTMLElement) => within(row(region)).getByRole('button', { name: /^다음 [날달]$/ });
  /** 열두 자리 그래프를 폭 480에 두면 한 달이 40px(jsdom은 간격 0) — m월의 가운데는 100 + (m - 0.5) × 40 */
  const LEFT = 100;
  const xOf = (month: number) => LEFT + (month - 0.5) * 40;
  const NOW = '12월 · 오늘까지';

  async function open(o: Parameters<typeof decemberYearLog>[0] = {}) {
    const rect = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return this.classList.contains('hits') ? new DOMRect(LEFT, 0, 480, 200) : rect.call(this);
    });
    // 이번 주 12/21(월) ~ 12/27, 오늘 12/22(화)
    installActivityLog(weekLog({ from: '2026-12-21', to: '2026-12-27', today: '2026-12-22', contributions: [4, 2], records: [1], comments: [0, 1] }), decemberYearLog(o));
    const r = renderRoute('/', { now: '2026-12-22T10:00:00+09:00' });
    const region = await card();
    await within(region).findByRole('group', { name: '달별 활동' });
    return { ...r, region };
  }
  /** 손가락은 처음 닿은 열에 붙잡힌 채 움직인다 — 이벤트는 늘 그 열에서 난다 */
  const finger = (el: Element, pointerType = 'touch') => {
    const at = (x: number, y = 50) => ({ pointerId: 7, isPrimary: true, pointerType, clientX: x, clientY: y });
    return {
      down: (x: number, y?: number) => fireEvent.pointerDown(el, at(x, y)),
      move: (x: number, y?: number) => fireEvent.pointerMove(el, at(x, y)),
      up: (x: number, y?: number) => fireEvent.pointerUp(el, at(x, y)),
      cancel: () => fireEvent.pointerCancel(el, at(0, 0)),
      /** 누르기 뒤에 브라우저가 이어 보내는 focus · click */
      echo: () => {
        act(() => (el as HTMLElement).focus());
        fireEvent.click(el);
      },
    };
  };

  it('처음은 이번 달: 두 줄 글자 · › 못 씀(aria-disabled, 초점은 받음). 그래프에 하단 탭 밀기를 막는 표시', async () => {
    const { region } = await open();
    expect(row(region)).toHaveAccessibleName('고른 달');
    expect(row(region).querySelector('b')).toHaveTextContent(NOW);
    expect(row(region).querySelector('p > span')).toHaveTextContent('기여 102회 · 기록글 3개 · 댓글 8개');
    expect(next(region)).toHaveAccessibleName('다음 달');
    expect(next(region)).toHaveAttribute('aria-disabled', 'true');
    expect(next(region)).toBeEnabled();
    expect(prev(region)).not.toHaveAttribute('aria-disabled');
    expect(within(region).getByRole('group', { name: '달별 활동' }).closest('[data-no-tab-swipe]')).not.toBeNull();
    expect(said(region)).toBe('');
  });

  it.each(['touch', 'pen'])('문지르기(%s): 가장 가까운 달로 바뀌고 말풍선이 따라온다. 떼면 말풍선만 사라지고 띠 · 줄이 남는다. 읽지 않는다', async (type) => {
    const { region } = await open();
    const f = finger(COLS(region)[4]!, type);
    f.down(xOf(5));
    expect(tip(region)).toBeNull();
    f.move(xOf(6));
    expect(tip(region)).toHaveTextContent('6월');
    f.move(xOf(10) + 15);
    expect(tip(region)).toHaveTextContent('10월기여 208회기록글 6개댓글 14개');
    expect(rowText(region)).toBe('10월 기여 208회 · 기록글 6개 · 댓글 14개');
    f.up(xOf(10) + 15);
    expect(tip(region)).toBeNull();
    expect(COLS(region)[9]).toHaveClass('hitPicked');
    expect(region.querySelectorAll('.hitPicked')).toHaveLength(1);
    expect(rowText(region)).toContain('10월');
    expect(said(region)).toBe('');
  });

  it('양 끝: 왼쪽 밖은 1월, 오른쪽 밖은 이번 달에서 멈춘다', async () => {
    const { region } = await open();
    const f = finger(COLS(region)[4]!);
    f.down(xOf(5));
    f.move(20);
    expect(rowText(region)).toMatch(/^1월 /);
    f.move(900);
    expect(tip(region)).toHaveTextContent(NOW);
    f.up(900);
    expect(rowText(region)).toContain(NOW);
  });

  it('16-12 ③: 3월이면 오지 않은 달 자리(그래프 오른쪽 빈 곳)를 눌러도 이번 달', async () => {
    const { region } = await open({ today: '2026-03-09', grassFetchedAt: '2026-03-09T06:00:00' });
    expect(COLS(region)).toHaveLength(3);
    const f = finger(region.querySelector('.hits')!);
    f.down(xOf(1));
    f.up(xOf(1));
    expect(rowText(region)).toMatch(/^1월 /);
    f.down(xOf(9));
    f.up(xOf(9));
    expect(rowText(region)).toContain('3월 · 오늘까지');
  });

  it('그냥 누르기: 그 달을 고르고, 이어 오는 focus · click이 말풍선을 다시 열지 않는다', async () => {
    const { region } = await open();
    const past = finger(COLS(region)[7]!);
    past.down(xOf(8));
    past.up(xOf(8));
    past.echo();
    expect(rowText(region)).toBe('8월 기여 38회 · 기록글 1개 · 댓글 없음');
    expect(tip(region)).toBeNull();
  });

  it('[일주일]에서 오지 않은 날을 누르면 오늘', async () => {
    const { region, user } = await open();
    await user.click(within(region).getByRole('button', { name: '일주일' }));
    const cols = within(await within(region).findByRole('group', { name: '날짜별 활동' })).getAllByRole('button');
    const future = finger(cols[5]!);
    future.down(LEFT + 400);
    future.up(LEFT + 400);
    future.echo();
    expect(row(region)).toHaveAccessibleName('고른 날');
    expect(rowText(region)).toContain('12월 22일 화요일 · 오늘');
    expect(tip(region)).toBeNull();
  });

  it('세로로 움직이면 스크롤 — 고른 날이 그대로고, 도중에 옆으로 꺾어도 문지르기가 되지 않는다', async () => {
    const { region } = await open();
    const f = finger(COLS(region)[4]!);
    f.down(xOf(5), 50);
    f.move(xOf(5) + 3, 70);
    f.move(xOf(12), 75);
    expect(tip(region)).toBeNull();
    f.up(xOf(12), 75);
    expect(rowText(region)).toContain(NOW);
    // 브라우저가 스크롤을 가져가면 pointercancel이 온다
    f.down(xOf(5), 50);
    f.cancel();
    expect(rowText(region)).toContain(NOW);
  });

  it('멈춘 채 누르고 있으면 말풍선이 열리고, 그대로 스크롤로 바뀌면 고른 날을 되돌린다. 문지르다 끊기면 마지막 날을 남긴다', async () => {
    const { region } = await open();
    const f = finger(COLS(region)[4]!);
    f.down(xOf(5));
    await waitFor(() => expect(tip(region)).toHaveTextContent('5월'));
    f.cancel();
    expect(tip(region)).toBeNull();
    expect(rowText(region)).toContain(NOW);
    f.down(xOf(5));
    f.move(xOf(8));
    f.cancel();
    expect(tip(region)).toBeNull();
    expect(rowText(region)).toMatch(/^8월 /);
  });

  it('문지르는 동안에만 touchmove를 막는다(세로 스크롤로 넘어가지 않게)', async () => {
    const { region } = await open();
    const col = COLS(region)[4]!;
    const f = finger(col);
    const touchMove = () => {
      const e = createEvent.touchMove(col, { cancelable: true });
      fireEvent(col, e);
      return e.defaultPrevented;
    };
    f.down(xOf(5));
    expect(touchMove()).toBe(false);
    f.move(xOf(8));
    expect(touchMove()).toBe(true);
    f.up(xOf(8));
    expect(touchMove()).toBe(false);
  });

  it('두 번째 손가락은 넘긴다', async () => {
    const { region } = await open();
    const col = COLS(region)[4]!;
    fireEvent.pointerDown(col, { pointerId: 8, isPrimary: false, pointerType: 'touch', clientX: xOf(5), clientY: 50 });
    fireEvent.pointerMove(col, { pointerId: 8, isPrimary: false, pointerType: 'touch', clientX: xOf(9), clientY: 50 });
    expect(tip(region)).toBeNull();
    expect(rowText(region)).toContain('오늘');
  });

  it("'고른 날' 줄이 없는 화면(터치되는 마우스 PC)에서는 손을 떼도 말풍선이 남고, 카드 밖을 누르면 닫힌다", async () => {
    const { region, user } = await open();
    row(region).style.display = 'none';
    const f = finger(COLS(region)[4]!);
    f.down(xOf(5));
    f.up(xOf(5));
    f.echo();
    expect(tip(region)).toHaveTextContent('5월');
    await user.click(screen.getByRole('heading', { level: 1 }));
    expect(tip(region)).toBeNull();
  });

  it('버튼: 한 달씩 옮기고 새 달이 한 번 읽힌다. 1월이면 ‹ · 이번 달이면 ›가 aria-disabled이고 초점은 버튼에 남는다', async () => {
    const { region, user } = await open();
    await user.click(prev(region));
    expect(rowText(region)).toMatch(/^11월 /);
    expect(said(region)).toBe('11월, 기여 176회, 기록글 5개, 댓글 12개');
    // 읽힐 문장이 있는 동안 보이는 글자는 화면 읽기에서 뺀다 — 같은 달이 두 번 읽히지 않게
    expect(row(region).querySelector('p')).toHaveAttribute('aria-hidden', 'true');
    await user.click(next(region));
    expect(said(region)).toBe('12월, 오늘까지, 기여 102회, 기록글 3개, 댓글 8개');
    expect(next(region)).toHaveAttribute('aria-disabled', 'true');
    expect(next(region)).toHaveFocus();
    await user.click(next(region));
    expect(rowText(region)).toContain(NOW);
    // 첫 달
    const f = finger(COLS(region)[1]!);
    f.down(xOf(2));
    f.up(xOf(2));
    expect(said(region)).toBe('');
    expect(row(region).querySelector('p')).not.toHaveAttribute('aria-hidden');
    await user.click(prev(region));
    expect(rowText(region)).toMatch(/^1월 /);
    expect(prev(region)).toHaveAttribute('aria-disabled', 'true');
    expect(prev(region)).toHaveFocus();
    await user.click(prev(region));
    expect(rowText(region)).toMatch(/^1월 /);
  });

  it('43-3: 버튼으로 옮긴 뒤 값만 바뀌면 읽는 자리를 비우고 보이는 글자를 다시 연다', async () => {
    const { region, user, client } = await open();
    await user.click(prev(region));
    expect(said(region)).not.toBe('');
    installActivityLog(weekLog(), decemberYearLog({ contributions: [86, 52, 118, 141, 97, 163, 74, 38, 129, 208, 180, 102] }));
    await act(async () => void (await client.refetchQueries({ include: ['ActivityLogQuery'] })));
    await waitFor(() => expect(rowText(region)).toBe('11월 기여 180회 · 기록글 5개 · 댓글 12개'));
    expect(said(region)).toBe('');
    expect(row(region).querySelector('p')).not.toHaveAttribute('aria-hidden');
  });

  it('키보드와 버튼은 같은 달을 쓴다: 버튼으로 옮긴 열이 탭 자리, 화살표로 옮기면 줄도 바뀐다. End는 이번 달', async () => {
    const { region, user } = await open();
    await user.click(prev(region));
    const cols = COLS(region);
    expect(cols.filter((c) => c.tabIndex === 0)).toEqual([cols[10]]);
    act(() => cols[10]!.focus());
    await user.keyboard('{ArrowLeft}');
    expect(rowText(region)).toMatch(/^10월 /);
    expect(said(region)).toBe('');
    await user.keyboard('{End}');
    expect(rowText(region)).toContain(NOW);
    await user.keyboard('{ArrowRight}');
    expect(cols[11]).toHaveFocus();
    await user.keyboard('{Home}');
    expect(rowText(region)).toMatch(/^1월 /);
  });

  it('가만히 둔 마우스 밑에 열이 들어와도(스크롤 · 말풍선이 비킴) 말풍선은 키보드 초점에 있고, 실제로 움직이면 올림을 따른다', async () => {
    const { region, user } = await open();
    const cols = COLS(region);
    const mouse = { pointerType: 'mouse', isPrimary: true, pointerId: 1 };
    act(() => cols[11]!.focus());
    await user.keyboard('{ArrowLeft}');
    // 브라우저는 움직이지 않은 마우스에도 pointerover · enter를 보낸다. pointermove는 실제로 움직였을 때만 온다
    fireEvent.pointerOver(cols[5]!, mouse);
    expect(cols[10]).toHaveFocus();
    expect(tip(region)).toHaveTextContent(/^11월/);
    await user.keyboard('{ArrowLeft}');
    expect(tip(region)).toHaveTextContent(/^10월/);
    fireEvent.pointerMove(cols[5]!, mouse);
    expect(tip(region)).toHaveTextContent(/^6월/);
    // 열 하나에 들어온 뒤 한 번만 — Esc로 닫은 말풍선이 같은 열 안의 움직임으로 다시 열리지 않는다
    await user.keyboard('{Escape}');
    fireEvent.pointerMove(cols[5]!, mouse);
    expect(tip(region)).toBeNull();
    fireEvent.pointerOver(cols[3]!, mouse);
    fireEvent.pointerMove(cols[3]!, mouse);
    expect(tip(region)).toHaveTextContent(/^4월/);
  });

  it('Y9: 고른 날과 고른 달은 서로 넘기지 않는다 — [올해]는 늘 이번 달에서 시작하고, [일주일]로 돌아오면 고른 날이 그대로', async () => {
    const { region, user } = await open();
    const week = within(region).getByRole('button', { name: '일주일' });
    const year = within(region).getByRole('button', { name: '올해' });
    await user.click(prev(region));
    expect(rowText(region)).toMatch(/^11월 /);
    await user.click(week);
    await within(region).findByRole('group', { name: '날짜별 활동' });
    expect(rowText(region)).toContain('12월 22일 화요일 · 오늘');
    await user.click(prev(region));
    expect(rowText(region)).toContain('12월 21일 월요일');
    await user.click(year);
    expect(rowText(region)).toContain(NOW);
    await user.click(week);
    expect(rowText(region)).toContain('12월 21일 월요일');
  });

  it('기여를 모르는 달은 말풍선과 같은 글자(잔디 못 불러옴)', async () => {
    const { region } = await open({ contributions: [2, null, 5] });
    const f = finger(COLS(region)[1]!);
    f.down(xOf(2));
    f.up(xOf(2));
    expect(rowText(region)).toBe('2월 잔디 못 불러옴 · 기록글 2개 · 댓글 2개');
  });
});
