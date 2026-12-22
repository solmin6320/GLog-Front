import { act, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import { backend, backendError } from '@/test/backend';
import { decemberLog, installActivityLog, monthLog, weekLog } from '@/test/fixtures/activityLog';
import { installHome, installTeamless } from '@/test/fixtures/home';
import { installProfiles } from '@/test/fixtures/profile';
import { renderRoute } from '@/test/render';

// 활동 내역 카드 (흐름문구 28-10 T1~T10 · 33절 W2~W8 · 시각규격 16-5 H3~H7). TEST_NOW 2026-10-01(목) 10:00 KST · 이번 주 9/28 ~ 10/4

const card = () => screen.findByRole('region', { name: /활동 내역$/ });
/** 숨김 글자 앞에 jsdom이 공백 하나를 넣어 계산한다 */
const MORE = /^자세히 ?, 이번 주 활동 내역$/;
const COLS = (region: HTMLElement) => within(within(region).getByRole('group', { name: '날짜별 활동' })).getAllByRole('button');

beforeEach(() => installHome());

describe('활동 내역 카드 — 홈', () => {
  it('T1: 제목 · 기간(W2) · group 활동 내역 기간 안 aria-pressed 토글 두 개, tab 역할 없음. [한 달]을 누르면 제목 · 눌림이 바뀐다', async () => {
    const { user } = renderRoute('/');
    const region = await card();
    expect(within(region).getByRole('heading', { name: '이번 주 활동 내역' })).toBeInTheDocument();
    expect(await within(region).findByText('9/28 ~ 10/4')).toBeInTheDocument();
    const group = within(region).getByRole('group', { name: '활동 내역 기간' });
    const week = within(group).getByRole('button', { name: '일주일' });
    const month = within(group).getByRole('button', { name: '한 달' });
    expect(week).toHaveAttribute('aria-pressed', 'true');
    expect(month).toHaveAttribute('aria-pressed', 'false');
    expect(within(region).queryByRole('tab')).not.toBeInTheDocument();

    await user.click(month);
    expect(within(region).getByRole('heading', { name: '이번 달 활동 내역' })).toBeInTheDocument();
    expect(month).toHaveAttribute('aria-pressed', 'true');
    expect(week).toHaveAttribute('aria-pressed', 'false');
    expect(await within(region).findByText('10월')).toBeInTheDocument();
    expect(backend.calls('myActivityLog').map((c) => c.args.period)).toEqual(['THIS_WEEK', 'THIS_MONTH']);
    // 이미 눌린 버튼을 다시 누르면 아무 일도 없다
    await user.click(month);
    expect(month).toHaveAttribute('aria-pressed', 'true');
  });

  it('T2 · T3 · H3: 위 묶음 아래 · 공지 위, 줄 머리 합계(GitHub 기여 4회 · 기록글 1개 · 댓글 3개) + 가장 큰 날 숫자 1개씩', async () => {
    renderRoute('/');
    const region = await card();
    await within(region).findByText('4회');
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

  it('28-6 · W6 · H7: 요약 문장(aria-live) · 차트 묶음 이름 · 키 안내 · 열 이름 문장, 말풍선은 aria-hidden', async () => {
    renderRoute('/');
    const region = await card();
    const summary = await within(region).findByText(
      '9월 28일 월요일부터 10월 4일 일요일까지 GitHub 기여 4회, 기록글 1개, 댓글 3개. 가장 많은 날은 9월 28일 월요일이에요.',
    );
    // 월 3 · 화 3(1 + 1 + 1)으로 같으면 이른 날 (28-6)
    expect(summary).toHaveAttribute('aria-live', 'polite');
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
    const region = await card();
    await within(region).findByText('4회');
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
    const region = await card();
    await within(region).findByText('4회');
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
    const region = await card();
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
    installActivityLog(weekLog({ grassStatus: 'NOT_LOADED' }));
    const { user } = renderRoute('/');
    const region = await card();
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

  it('28-4: 일부 날만 모름 — 아는 날만 더하고 "잔디를 못 불러온 날 N일은 빼고 셌어요."', async () => {
    installActivityLog(weekLog({ contributions: [null, null, 2, 0] }));
    renderRoute('/');
    const region = await card();
    expect(await within(region).findByText('잔디를 못 불러온 날 2일은 빼고 셌어요.')).toBeInTheDocument();
    expect(within(region).getByText('GitHub 기여').parentElement).toHaveTextContent('GitHub 기여2회');
  });

  it('T8: 모두 0이면 "이번 주에는 아직 활동이 없어요." / 한 달 "이번 달에는 아직 활동이 없어요."', async () => {
    installActivityLog(weekLog({ contributions: [], records: [], comments: [] }));
    const { user } = renderRoute('/');
    const region = await card();
    expect(await within(region).findAllByText('이번 주에는 아직 활동이 없어요.')).toHaveLength(2); // 보이는 글(aria-hidden) + 요약
    expect(region.querySelectorAll('em')).toHaveLength(0);
    await user.click(within(region).getByRole('button', { name: '한 달' }));
    expect(await within(region).findAllByText('이번 달에는 아직 활동이 없어요.')).toHaveLength(2);
  });

  it('T4: 카드 쿼리가 실패해도 ② · 공지는 그대로, 카드에 "활동 내역을 불러오지 못했어요." + [다시 시도]', async () => {
    let fail = true;
    backend.on('myActivityLog', () => {
      if (fail) throw backendError('INTERNAL_ERROR');
      return weekLog();
    });
    const { user } = renderRoute('/');
    const region = await card();
    expect(await within(region).findByText('활동 내역을 불러오지 못했어요.')).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '이번 주 진행' })).toBeInTheDocument();
    expect(within(region).getByRole('heading', { name: '이번 주 활동 내역' })).toBeInTheDocument();
    fail = false;
    await user.click(within(region).getByRole('button', { name: '다시 시도' }));
    expect(await within(region).findByText('4회')).toBeInTheDocument();
  });

  it('T9: 팀 있음 카드에는 기준 시각 · 반영 안내가 없다(②에 있음)', async () => {
    renderRoute('/');
    const region = await card();
    await within(region).findByText('4회');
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
    installActivityLog(weekLog(o));
    renderRoute('/', { as: 'noteam' });
    const region = await card();
    expect(await within(region).findByText(text)).toBeInTheDocument();
    if ('contributionsHidden' in o) expect(within(region).getByRole('link', { name: '설정 방법' })).toHaveAttribute('href', '/notices/2');
  });

  it('16-5 V2 · V4 한 달: 31열, 눈금은 1일부터 31일까지 모두(오늘 14만 테두리). 합계는 1일부터 오늘까지. 오늘 뒤는 아직 오지 않은 날', async () => {
    installActivityLog(weekLog(), decemberLog());
    const { user } = renderRoute('/', { now: '2026-12-14T10:00:00+09:00' });
    const region = await card();
    await user.click(within(region).getByRole('button', { name: '한 달' }));
    await within(region).findByText('12월');
    const cols = COLS(region);
    expect(cols).toHaveLength(31);
    expect(cols.filter((c) => c.tabIndex === 0)).toEqual([cols[13]]);
    expect(cols[13]).toHaveAccessibleName('12월 14일 월요일, 오늘, 기여 6회, 기록글 1개, 댓글 없음');
    expect(cols[14]).toHaveAccessibleName('12월 15일 화요일, 아직 오지 않은 날');
    const ticks = Array.from(region.querySelectorAll('.tick'));
    expect(ticks.map((t) => t.textContent)).toEqual(Array.from({ length: 31 }, (_, i) => String(i + 1)));
    expect(ticks.filter((t) => t.classList.contains('tickToday')).map((t) => t.textContent)).toEqual(['14']);
    expect(ticks.filter((t) => t.classList.contains('tickFuture'))).toHaveLength(17);
    // 줄 머리 합계 = 1일부터 오늘까지 날마다의 값을 모두 더한 값
    for (const [name, total] of [['GitHub 기여', '45회'], ['기록글', '5개'], ['댓글', '10개']] as const) {
      expect(within(region).getByText(name).parentElement).toHaveTextContent(`${name}${total}`);
    }
    expect(
      within(region).getByText('12월 1일부터 오늘까지 GitHub 기여 45회, 기록글 5개, 댓글 10개. 가장 많은 날은 12월 10일 목요일이에요.'),
    ).toBeInTheDocument();
  });

  it.each([
    [254, true], // 320 화면의 그래프 폭
    [699, false], // 960 화면의 그래프 폭
  ])('한 달 눈금 두 줄: 그래프 폭 %i → %s. 주 · 달이 같은 판단이라 카드 높이가 바뀌지 않는다', async (plot, staggered) => {
    const rect = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.parentElement?.classList.contains('probe')) return new DOMRect(0, 0, plot, 0);
      if (this.parentElement?.parentElement?.classList.contains('probe')) return new DOMRect(0, 0, 15, 0);
      return rect.call(this);
    });
    installActivityLog(weekLog(), decemberLog());
    const { user } = renderRoute('/', { now: '2026-12-14T10:00:00+09:00' });
    const region = await card();
    await within(region).findByText('4회');
    const chart = () => region.querySelector('[data-motion]')!;
    expect(chart().classList.contains('staggered')).toBe(staggered);
    await user.click(within(region).getByRole('button', { name: '한 달' }));
    await within(region).findByText('12월');
    expect(chart().classList.contains('staggered')).toBe(staggered);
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
      await within(region).findByText('4회');
      const chart = () => region.querySelector('[data-motion]')!;
      expect(chart()).toHaveAttribute('data-motion', 'wait');
      const o = observers.find((x) => x.el?.contains(region))!;
      act(() => o.cb([{ isIntersecting: true, intersectionRatio: 0.4 } as IntersectionObserverEntry], {} as IntersectionObserver));
      expect(chart()).toHaveAttribute('data-motion', 'play');
      await waitFor(() => expect(chart()).toHaveAttribute('data-motion', 'done'));
      const before = chart();
      await user.click(within(region).getByRole('button', { name: '한 달' }));
      await within(region).findByText('10월');
      expect(chart()).not.toBe(before);
      expect(chart()).toHaveAttribute('data-motion', 'play');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('H4 움직임 줄이기(prefers-reduced-motion: reduce)면 처음부터 끝 모양', async () => {
    const mm = vi.spyOn(window, 'matchMedia').mockImplementation(
      (q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList,
    );
    try {
      renderRoute('/');
      const region = await card();
      await within(region).findByText('4회');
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
    await within(region).findByText('4회');
    const grass = screen.getByRole('region', { name: 'GitHub 잔디' });
    expect(grass.nextElementSibling).toContainElement(region);
    expect(within(region).queryByText(/기준$/)).not.toBeInTheDocument();
    expect(backend.calls('memberActivityLog')).toHaveLength(0);
  });

  it('남의 프로필: memberActivityLog(memberId) — 같은 모양 · 같은 값', async () => {
    const { user } = renderRoute('/profile/2');
    const region = await card();
    await within(region).findByText('4회');
    expect(backend.calls('memberActivityLog')[0]?.args).toEqual({ memberId: '2', period: 'THIS_WEEK' });
    expect(backend.calls('myActivityLog')).toHaveLength(0);
    await user.click(within(region).getByRole('button', { name: '한 달' }));
    expect(await within(region).findByRole('heading', { name: '이번 달 활동 내역' })).toBeInTheDocument();
    expect(backend.calls('memberActivityLog')[1]?.args).toEqual({ memberId: '2', period: 'THIS_MONTH' });
  });

  it('남의 아이디 변경은 못 불러옴과 같게(기여 —) 보인다', async () => {
    installActivityLog(weekLog({ grassStatus: 'IDENTITY_MISMATCH' }), monthLog());
    renderRoute('/profile/2');
    const region = await card();
    expect(await within(region).findByText('GitHub 기여')).toBeInTheDocument();
    expect(within(region).getByText('GitHub 기여').parentElement).toHaveTextContent('GitHub 기여—');
  });
});
