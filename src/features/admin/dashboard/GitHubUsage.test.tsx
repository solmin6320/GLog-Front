/**
 * AD-01 GitHub 호출 기록 (흐름문구 51절 · 시각규격 41절). 계산과 글은 src/domain/githubUsage.test.ts에서 본다.
 * 지금은 2027-01-02(토) 오후 3시대. '이번 시간'은 응답에서 정하므로 앱의 시계와 상관없다
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { vi } from 'vitest';
import { backend, backendError } from '@/test/backend';
import { adminOnly, installJudgments, judgmentWorld } from '@/test/fixtures/admin';
import { hoursOf, usageFx } from '@/test/fixtures/githubUsage';
import { renderRoute } from '@/test/render';

type Fx = Parameters<typeof usageFx>[0];
const serve = (o: Fx = {}) => backend.on('adminGitHubUsage', adminOnly(() => usageFx(o)));
const LOW: Fx = { set: { '01-02 15': 2140 } };

beforeEach(() => installJudgments(judgmentWorld()));

const section = () => screen.getByRole('region', { name: 'GitHub 호출 기록' });
const title = () => within(section()).getByRole('heading', { level: 2, name: 'GitHub 호출 기록' });
const days = () => within(section()).getAllByRole('button', { pressed: undefined }).filter((b) => b.hasAttribute('aria-pressed'));
const bars = () => within(within(section()).getByRole('group', { name: /한 시간마다$/ })).getAllByRole('button');
const picked = () => within(section()).getByRole('group', { name: '고른 시간' });
const pickedText = () => picked().querySelector('p')!.textContent;
const said = () => picked().querySelector('[aria-live]')!.textContent;
const notice = () => screen.queryByRole('button', { name: '기록 보기' })?.closest('[data-tone]') ?? null;
const judged = () => screen.findByRole('table', { name: '판정 결과' });

async function open(o: Fx = {}) {
  serve(o);
  const r = renderRoute('/admin');
  await screen.findByRole('group', { name: '고른 시간' });
  await judged();
  return r;
}

/** 답을 늦추는 스위치 */
function gate() {
  let release = () => {};
  const wait = new Promise<void>((r) => (release = r));
  return { wait, release: () => act(async () => release()) };
}

describe('보이는 것', () => {
  it('판정 결과와 전체 팀 사이에 있고, 숫자 둘 · 설명 · 날 일곱 · 막대 · 안내가 나온다', async () => {
    await open({ rest: 100, set: { '01-02 15': 476, '01-01 21': { b: 1240, g: 1116, r: 174 } } });
    const heads = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(heads.indexOf('GitHub 호출 기록')).toBe(heads.indexOf('판정 결과') + 1);
    expect(heads.indexOf('전체 팀')).toBe(heads.indexOf('GitHub 호출 기록') + 1);

    expect(section()).toHaveTextContent('이번 시간에 쓴 몫476/ 3,000번넉넉함오후 3시 ~ 4시. 2,524번 남았어요.');
    expect(section()).toHaveTextContent('최근 7일 중 가장 많이 쓴 시간1,240/ 3,000번넉넉함1월 1일 금요일 오후 9시 ~ 10시');
    expect(section()).toHaveTextContent(
      '몫은 서버가 잔디와 프로필, 레포를 새로 받으려고 한 시간에 GitHub를 부를 수 있는 횟수예요. 다 쓰면 다음 시간까지 자동 갱신과 [새로고침]을 쉬어요. 아침 일괄 갱신과 월요일 판정은 쉬지 않아요.',
    );
    expect(days().map((d) => d.textContent?.replace(/\s+/g, ' '))).toEqual([
      '1/2 토 · 오늘 오후 3시 476번',
      '1/1 금 오후 9시 1,240번',
      ...['12/31 목', '12/30 수', '12/29 화', '12/28 월', '12/27 일'].map((d) => `${d} 오전 0시 100번`),
    ]);
    // 처음 고른 것: 가장 많이 쓴 날의 그 시간
    expect(days()[1]).toHaveAttribute('aria-pressed', 'true');
    expect(within(section()).getByRole('heading', { level: 3, name: '1월 1일 금요일, 한 시간마다' })).toBeInTheDocument();
    expect(pickedText()).toBe('오후 9시 ~ 10시 몫에서 1,240번 · GraphQL 1,116번 · REST 174번');
    expect(bars()).toHaveLength(24);
    expect(bars()[21]).toHaveAccessibleName('1월 1일 금요일 오후 9시 ~ 10시, 몫에서 1,240번 · GraphQL 1,116번 · REST 174번');
    expect(notice()).toBeNull();
    expect(section()).not.toHaveTextContent('기록이 없는 시간');
  });

  it('빠듯함 · 다 씀은 색과 함께 글자와 아이콘으로. 몫을 넘은 막대는 끝에서 멈춘다', async () => {
    await open({ set: { '01-02 15': 2140, '01-01 21': 3012 } });
    expect(days()[0]).toHaveAccessibleName('1/2 토 · 오늘 빠듯함 오후 3시 2,140번');
    expect(days()[1]).toHaveAccessibleName('1/1 금 다 씀 오후 9시 3,012번');
    expect(within(days()[1]!).getByText('다 씀').querySelector('svg')).not.toBeNull();
    expect(days()[2]).not.toHaveTextContent(/넉넉함/);
    expect(bars()[21]!.style.getPropertyValue('--v')).toBe('1');
  });

  it('#14 몫이 0: 배지 · 몫에서 · 알림이 없고 부른 수를 보인다', async () => {
    await open({ budget: 0, rest: { g: 5, r: 1 }, set: { '01-02 15': { g: 30, r: 7 }, '01-02 06': { g: 417, r: 2 } } });
    expect(section()).toHaveTextContent('이번 시간에 부른 수37번오후 3시 ~ 4시최근 7일 중 가장 많이 부른 시간419번1월 2일 토요일 오전 6시 ~ 7시');
    expect(pickedText()).toBe('오전 6시 ~ 7시 GraphQL 417번 · REST 2번');
    expect(section()).not.toHaveTextContent(/넉넉함|빠듯함|다 씀|몫에서|1,800/);
    expect(notice()).toBeNull();
  });

  it('#15 몫이 0이고 모두 0번: 맨 위 선과 숫자 없이 낮은 줄만 남는다', async () => {
    await open({ budget: 0, rest: { b: 0, g: 0, r: 0 } });
    expect(section()).toHaveTextContent('최근 7일에 부른 시간이 없어요.');
    expect(section().querySelector('.plot')).toHaveTextContent(/^$/);
    expect(section().querySelectorAll('.line')).toHaveLength(0);
    expect(section().querySelectorAll('.zero')).toHaveLength(bars().length);
    expect(pickedText()).toMatch(/GraphQL 0번 · REST 0번$/);
  });

  it('응답이 비면 숫자는 —, 날 줄은 모두 기록 없음이고 고른 시간 줄이 없다', async () => {
    backend.on('adminGitHubUsage', adminOnly(() => ({ hourlyBudget: 3000, hours: [] })));
    renderRoute('/admin');
    await waitFor(() => expect(section()).toHaveTextContent('이번 시간에 쓴 몫—/ 3,000번기록 없음'));
    expect(days()).toHaveLength(7);
    days().forEach((d) => expect(d).toHaveTextContent(/기록 없음$/));
    expect(days()[0]).toHaveAttribute('aria-pressed', 'true');
    expect(within(section()).queryByRole('group', { name: '고른 시간' })).not.toBeInTheDocument();
  });
});

describe('고르기', () => {
  it('#20 날을 누르면 그날의 막대와 가장 많이 쓴 시간. 눌림은 하나, 커서는 그 줄에 남는다', async () => {
    const { user } = await open({ set: { '01-01 21': 1240, '12-30 08': 870 } });
    const row = days()[3]!;
    await user.click(row);
    expect(days().map((d) => d.getAttribute('aria-pressed'))).toEqual(['false', 'false', 'false', 'true', 'false', 'false', 'false']);
    expect(within(section()).getByRole('group', { name: '12월 30일 수요일, 한 시간마다' })).toBeInTheDocument();
    expect(pickedText()).toMatch(/^오전 8시 ~ 9시 몫에서 870번/);
    expect(row).toHaveFocus();
    expect(said()).toBe('');
  });

  it('기록이 없는 날도 누를 수 있고 그때는 고른 시간 줄이 없다', async () => {
    const { user } = await open({ rest: null, set: hoursOf('01-02', 13, 15, 50) });
    expect(section()).toHaveTextContent('기록이 없는 시간이 157시간 있어요.');
    await user.click(days()[2]!);
    expect(within(section()).getByText('12월 31일 목요일, 한 시간마다')).toBeInTheDocument();
    expect(within(section()).queryByRole('group', { name: '고른 시간' })).not.toBeInTheDocument();
  });

  it('#11 ‹ ›는 기록 없는 시간을 건너뛰고 새 시간을 한 번 읽는다. 끝에서는 눌러도 그대로이고 커서를 잃지 않는다', async () => {
    const { user } = await open({ set: { ...hoursOf('12-31', 1, 8, null), '12-31 00': 900 } });
    expect(pickedText()).toMatch(/^오전 0시 ~ 1시/);
    const prev = within(picked()).getByRole('button', { name: '이전 시간' });
    expect(prev).toHaveAttribute('aria-disabled', 'true');
    prev.focus();
    await user.keyboard('{Enter}');
    expect(prev).toHaveFocus();
    expect(pickedText()).toMatch(/^오전 0시 ~ 1시/);

    await user.click(within(picked()).getByRole('button', { name: '다음 시간' }));
    expect(pickedText()).toMatch(/^오전 9시 ~ 10시/);
    expect(said()).toBe('12월 31일 목요일 오전 9시 ~ 10시, 몫에서 10번 · GraphQL 10번 · REST 0번');
    expect(picked().querySelector('p')).toHaveAttribute('aria-hidden', 'true');
  });

  it('#21 막대는 Tab 한 자리. ← → Home End로 기록 있는 시간만 옮기고 따로 읽지 않는다', async () => {
    const { user } = await open({ set: { ...hoursOf('01-01', 1, 8, null), '01-01 09': 900 } });
    expect(bars()).toHaveLength(16);
    const tabbable = () => bars().filter((b) => b.tabIndex === 0);
    expect(tabbable()).toEqual([bars()[1]]);
    bars()[1]!.focus();
    await user.keyboard('{ArrowLeft}');
    expect(bars()[0]).toHaveFocus();
    expect(pickedText()).toMatch(/^오전 0시 ~ 1시/);
    await user.keyboard('{End}');
    expect(bars()[15]).toHaveFocus();
    expect(pickedText()).toMatch(/^오후 11시 ~ 오전 0시/);
    await user.keyboard('{ArrowRight}{Home}{ArrowRight}');
    expect(bars()[1]).toHaveFocus();
    expect(tabbable()).toEqual([bars()[1]]);
    expect(said()).toBe('');
    // 다음 Tab은 ‹ ›
    await user.tab();
    expect(within(picked()).getByRole('button', { name: '이전 시간' })).toHaveFocus();
  });

  it('손가락으로 문지르면 가장 가까운 기록 있는 시간. 세로로 움직이면 고른 것이 그대로다', async () => {
    class TestPointerEvent extends MouseEvent {
      readonly pointerId = 7;
      readonly isPrimary = true;
      readonly pointerType = 'touch';
    }
    vi.stubGlobal('PointerEvent', TestPointerEvent);
    const rect = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return this.classList.contains('plot') ? new DOMRect(100, 0, 240, 150) : rect.call(this);
    });
    try {
      await open({ set: { '01-02 09': 900 } });
      const plot = section().querySelector('.plot')!;
      const at = (hour: number, clientY = 50) => ({ clientX: 100 + (hour + 0.5) * 10, clientY });
      fireEvent.pointerDown(plot, at(9));
      fireEvent.pointerMove(plot, at(12));
      expect(pickedText()).toMatch(/^오후 12시 ~ 1시/);
      // 아직 오지 않은 시간 → 이번 시간
      fireEvent.pointerMove(plot, at(22));
      fireEvent.pointerUp(plot, at(22));
      expect(pickedText()).toMatch(/^오후 3시 ~ 4시/);
      expect(said()).toBe('');

      fireEvent.pointerDown(plot, at(2));
      fireEvent.pointerMove(plot, at(2, 90));
      fireEvent.pointerUp(plot, at(2, 120));
      expect(pickedText()).toMatch(/^오후 3시 ~ 4시/);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('위쪽 알림', () => {
  it('#19 처리 대기 요약과 판정 결과 사이. [기록 보기]를 누르면 커서가 구역 제목으로 간다', async () => {
    const scrolled: Element[] = [];
    vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) {
      scrolled.push(this);
    });
    const { user } = await open(LOW);
    const box = notice()!;
    expect(box).toHaveTextContent('GitHub 호출 몫이 빠듯해요. 이번 시간에 3,000번 중 2,140번을 썼어요.');
    expect(box.querySelector('b')).toHaveTextContent('GitHub 호출 몫이 빠듯해요.');
    expect(box).not.toHaveAttribute('role');
    const after = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(after(screen.getByRole('region', { name: '처리 대기 요약' }), box)).toBe(true);
    expect(after(box, screen.getByRole('heading', { name: '판정 결과' }))).toBe(true);

    await user.click(screen.getByRole('button', { name: '기록 보기' }));
    expect(title()).toHaveFocus();
    expect(title()).toHaveAttribute('tabindex', '-1');
    expect(scrolled).toEqual([title()]);
  });

  it('판정 결과가 그려진 뒤에 답이 늦게 오면 바로 밀어내지 않고, 손이 쉬면 나온다 (규칙은 useCalmInsert.test)', async () => {
    const g = gate();
    backend.on('adminGitHubUsage', async () => {
      await g.wait;
      return usageFx(LOW);
    });
    renderRoute('/admin');
    await judged();
    await g.release();
    await screen.findByRole('group', { name: '고른 시간' });
    expect(notice()).toBeNull();
    await waitFor(() => expect(notice()).not.toBeNull(), { timeout: 4000 });
  });
});

describe('따로 묻는다', () => {
  it('관리자가 아니면 묻지 않는다', async () => {
    serve();
    renderRoute('/admin', { as: 'plain' });
    expect(await screen.findByText('이 페이지에 들어올 권한이 없어요.')).toBeInTheDocument();
    expect(backend.calls('adminGitHubUsage')).toHaveLength(0);
  });

  it('답이 오지 않아도 요약 · 판정 결과 · 전체 팀은 나온다. 제목은 보이고 뼈대는 읽히지도 눌리지도 않는다', async () => {
    const g = gate();
    backend.on('adminGitHubUsage', async () => {
      await g.wait;
      return usageFx();
    });
    renderRoute('/admin');
    await judged();
    expect(await screen.findByText('아직 만든 팀이 없어요.')).toBeInTheDocument();
    expect(document.querySelector('[data-kpi="penalty"]')).toHaveTextContent(/2$/);
    expect(title()).toBeInTheDocument();
    expect(section()).toHaveTextContent('최근 7일');
    expect(within(section()).queryAllByRole('button')).toHaveLength(0);
    expect(section().querySelector('[inert]')).toHaveAttribute('aria-hidden', 'true');
    await g.release();
    expect(await screen.findByRole('group', { name: '고른 시간' })).toBeInTheDocument();
  });

  it('#18 실패하면 이 구역만 상자로 바뀌고 [다시 시도]는 이 조회만 부른다. 성공하면 커서가 제목으로 간다', async () => {
    backend.on('adminGitHubUsage', () => {
      throw backendError('INTERNAL_ERROR');
    });
    const { user } = renderRoute('/admin');
    const retry = await within(await screen.findByRole('region', { name: 'GitHub 호출 기록' })).findByRole('button', { name: '다시 시도' });
    await judged();
    expect(section()).toHaveTextContent('GitHub 호출 기록을 불러오지 못했어요.');
    expect(screen.getByText('아직 만든 팀이 없어요.')).toBeInTheDocument();
    expect(notice()).toBeNull();

    const g = gate();
    backend.on('adminGitHubUsage', async () => {
      await g.wait;
      return usageFx();
    });
    const before = backend.calls().length;
    await user.click(retry);
    await waitFor(() => expect(retry).toHaveAttribute('aria-busy', 'true'));
    expect(retry).toHaveFocus();
    // 안 읽은 알림 수는 실시간 연결 때 따로 묻는다
    await waitFor(() => expect(backend.calls().slice(before).map((c) => c.field).filter((f) => f !== 'unreadNotificationCount')).toEqual(['adminGitHubUsage']));
    await g.release();
    expect(await screen.findByRole('group', { name: '고른 시간' })).toBeInTheDocument();
    expect(title()).toHaveFocus();
    expect(screen.getByRole('table', { name: '판정 결과' })).toBeInTheDocument();
  });

  it('[다시 시도] 뒤에 옮긴 커서는 빼앗지 않는다', async () => {
    backend.on('adminGitHubUsage', () => {
      throw backendError('INTERNAL_ERROR');
    });
    const { user } = renderRoute('/admin');
    const retry = await within(await screen.findByRole('region', { name: 'GitHub 호출 기록' })).findByRole('button', { name: '다시 시도' });
    await judged();
    const g = gate();
    backend.on('adminGitHubUsage', async () => {
      await g.wait;
      return usageFx();
    });
    await user.click(retry);
    const week = screen.getByRole('combobox', { name: '주차' });
    act(() => week.focus());
    await g.release();
    await screen.findByRole('group', { name: '고른 시간' });
    expect(week).toHaveFocus();
  });
});
