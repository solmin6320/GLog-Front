import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach } from 'vitest';
import { backend, backendError } from '@/test/backend';
import { currentWeek, historyItem, judgment, judgmentHistory, recountedWeek, weeklyActivity } from '@/test/fixtures/activity';
import { COPYRIGHT_NOTICE, installHome, installTeamLost, noticePage, NOTICES } from '@/test/fixtures/home';
import { TEAM_LOST_COPY, teamLostLines } from '@/features/teams/lib';
import { addDays } from '@/shared/lib/kst';
import { renderRoute as renderRouteRaw, type RenderRouteOptions } from '@/test/render';
import { rolling, stubAnimations } from '@/test/roll';
import { sentences } from '@/test/sentences';

// bridge + 가짜 백엔드 (judgment.graphqls myWeeklyActivity · myJudgmentHistory)
beforeEach(() => installHome());
const renderRoute = (path: string, o: RenderRouteOptions = {}) => renderRouteRaw(path, { ...o, bridge: true });

const NOTE = '오늘 GitHub 기여는 보통 몇 분이면 보여요. GitHub에서 늦을 때도 있어요. 기록글은 바로 반영돼요.';

// AC-01 주간 활동 (화면설계서 5-1-21 · 목업 W-06). 기준 시각: 2026-10-01(목) 10:00 KST · 이번 주 9/28 ~ 10/4

function rowOf(table: HTMLElement, date: string): HTMLElement {
  const row = within(table)
    .getAllByRole('row')
    .find((r) => within(r).queryByText(date));
  if (!row) throw new Error(`row ${date} not found`);
  return row;
}

describe('AC-01 주간 활동', () => {
  it('E-39 [설정 방법]은 잔디 인정 규칙 공지로 간다 — 고정 공지가 둘이고 저작권 공지가 목록에서 먼저여도', async () => {
    backend.on('myWeeklyActivity', weeklyActivity(currentWeek({ banner: 'CONTRIBUTIONS_HIDDEN' }))).on('notices', noticePage([COPYRIGHT_NOTICE, ...NOTICES]));
    renderRoute('/weekly');
    expect(await screen.findByRole('link', { name: '설정 방법' })).toHaveAttribute('href', '/notices/2');
  });

  it('잔디 규칙 공지 번호만 못 받으면 표는 그대로고 [설정 방법]은 공지 목록으로 간다', async () => {
    backend.on('myWeeklyActivity', weeklyActivity(currentWeek({ banner: 'CONTRIBUTIONS_HIDDEN' }))).on('systemNotice', () => {
      throw backendError('INTERNAL_ERROR');
    });
    renderRoute('/weekly');
    expect(await screen.findByRole('table', { name: '날짜별 인증' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '설정 방법' })).toHaveAttribute('href', '/notices');
  });

  it('ACC-AC01-01: 날짜별 7행 — 미래 "아직 오지 않은 날이에요" · 오늘 "오늘" · 잔디+기록글도 인증일 1일', async () => {
    renderRoute('/weekly');
    const table = await screen.findByRole('table', { name: '날짜별 인증' });
    expect(within(table).getAllByRole('row')).toHaveLength(8); // 머리 1 + 7일

    const tue = rowOf(table, '9/29 화');
    expect(tue).toHaveTextContent('1회');
    expect(within(tue).getByText('기록글 1개')).toBeInTheDocument();
    expect(within(tue).getByText('인증됨')).toBeInTheDocument(); // U1 하루 행은 '인증됨' · '안 됨'
    expect(tue).toHaveTextContent('기여 1회 + 기록글 1개');

    expect(rowOf(table, '9/28 월')).toHaveTextContent('기여 3회');
    expect(rowOf(table, '9/30 수')).toHaveTextContent('활동 없음');
    const today = rowOf(table, '10/1 목');
    expect(today).toHaveTextContent('오늘');
    for (const d of ['10/2 금', '10/3 토', '10/4 일']) {
      expect(rowOf(table, d)).toHaveTextContent('아직 오지 않은 날이에요');
    }

    const days = screen.getByRole('region', { name: '날짜별 인증' });
    expect(within(days).getByText('진행 중')).toBeInTheDocument();
    expect(within(days).getByText('오늘 오전 6시 기준')).toBeInTheDocument();
    expect(
      within(days).getByText(sentences('잔디와 기록글이 둘 다 있어도 인증일은 1일로만 세요. 하루에 여러 번 활동해도 인증일은 하루예요.')),
    ).toBeInTheDocument();
    expect(screen.getByText('9월 28일 ~ 10월 4일')).toBeInTheDocument();
  });

  it('H-01 T4 · T5: 오늘 행 인증 칸 "아직"(지난 날은 "안 됨") · 표 아래 첫 줄 반영 안내', async () => {
    renderRoute('/weekly');
    const table = await screen.findByRole('table', { name: '날짜별 인증' });
    const verifiedCell = (date: string) => within(rowOf(table, date)).getAllByRole('cell')[3];
    expect(verifiedCell('10/1 목')).toHaveTextContent(/^아직$/);
    expect(verifiedCell('9/30 수')).toHaveTextContent(/^안 됨$/);
    expect(verifiedCell('9/29 화')).toHaveTextContent(/^인증됨$/);

    const days = screen.getByRole('region', { name: '날짜별 인증' });
    // Foot 첫 줄 — 다음 줄이 지금 계산 안내
    expect(within(days).getByText(sentences(NOTE)).nextElementSibling).toHaveTextContent(/^잔디와 기록글이 둘 다 있어도/);
  });

  it('H-01 T5: 지난 주 · 이번 주 잔디 못 불러옴(FAILED)이면 반영 안내가 없다', async () => {
    const { unmount } = renderRoute('/weekly?week=2026-09-21');
    await screen.findByRole('table', { name: '날짜별 인증' });
    expect(screen.queryByText(sentences(NOTE))).not.toBeInTheDocument();
    unmount();

    backend.on(
      'myWeeklyActivity',
      weeklyActivity(currentWeek({ banner: 'GRASS_NOT_LOADED', grassAvailable: false, grassFetchedAt: null, verifiedDays: null, passExpected: null })),
    );
    renderRoute('/weekly');
    // 배너는 홈과 같이 문장마다 .sent — 같은 문장이 두 화면에서 같은 곳에서 꺾인다 (시각규격 16-6 · 21절, 동일성 ①)
    const banner = (await screen.findByText('잠시 뒤에 다시 열어 보세요.')).closest('.banner')!;
    expect(Array.from(banner.querySelectorAll('.sent')).map((x) => x.textContent)).toEqual(['잔디를 불러오지 못했어요.', '잠시 뒤에 다시 열어 보세요.']);
    expect(banner).toHaveTextContent('잔디를 불러오지 못했어요. 잠시 뒤에 다시 열어 보세요.');
    expect(screen.queryByText(sentences(NOTE))).not.toBeInTheDocument();
  });

  it('④ 이번 주 판정: 2/3일 · 1/1개 ✓ + 미달 문구 재사용 + "월요일 오전 판정에서 확정돼요."', async () => {
    renderRoute('/weekly');
    const card = await screen.findByRole('region', { name: '이번 주 판정' });
    expect(card).toHaveTextContent(/인증일 3일 이상\s*2\s*\/\s*3일/);
    expect(card).toHaveTextContent(/기록글 1개 이상\s*채웠어요\s*1\s*\/\s*1개/);
    expect(within(card).getByText('아직 통과 전이에요. 1일 더 인증하면 통과!')).toBeInTheDocument();
    expect(within(card).getByText('월요일 오전 판정에서 확정돼요.')).toBeInTheDocument();
  });

  // 흐름문구 42-3 (P-U1 = A, PM 판단 2026-12-22) — 홈도 같다(HomePage.test)
  it.each([0, 1])('42 L1: 잔디를 모르는 이번 주 — ④ 결론 · "월요일 오전 판정에서…" 없음, 배너와 "—"는 있다 (기록글 %i개)', async (recordCount) => {
    backend.on(
      'myWeeklyActivity',
      weeklyActivity(currentWeek({ banner: 'GRASS_NOT_LOADED', grassAvailable: false, grassFetchedAt: null, verifiedDays: null, passExpected: null, recordCount })),
    );
    renderRoute('/weekly');
    const card = await screen.findByRole('region', { name: '이번 주 판정' });
    expect(card).toHaveTextContent(/인증일 3일 이상\s*—/);
    expect(card.querySelectorAll('.message, .subMessage')).toHaveLength(0);
    expect(screen.queryByText(/아직 통과 전이에요|더 인증|월요일 오전 판정에서 확정돼요/)).not.toBeInTheDocument();
    expect(screen.getByText('잔디를 불러오지 못했어요.')).toBeInTheDocument();
  });

  it('42 L3: 잔디가 정상인 0일은 지금처럼 결론을 쓴다', async () => {
    backend.on('myWeeklyActivity', weeklyActivity(currentWeek({ verifiedDays: 0, recordCount: 0 })));
    renderRoute('/weekly');
    const card = await screen.findByRole('region', { name: '이번 주 판정' });
    expect(card).toHaveTextContent('아직 통과 전이에요. 3일 더 인증하고 기록글 1개를 쓰면 통과!');
    expect(within(card).getByText('월요일 오전 판정에서 확정돼요.')).toBeInTheDocument();
  });

  // 홈 B안만 범례에서 '남은 날'을 뺀다(시각규격 16-11 ⑥, WeekStrip legendFuture) — 주간 활동 7칸 범례는 다섯 개 그대로
  it("이번 주 7칸 범례는 '남은 날'까지 그대로 (홈 B안 변경이 옮겨 오지 않는다)", async () => {
    renderRoute('/weekly');
    await screen.findByRole('region', { name: '이번 주 판정' });
    expect(screen.getByText('남은 날')).toBeInTheDocument();
    expect(screen.getByText('남은 날').parentElement).toHaveTextContent(/잔디\(진할수록 기여 많음\).*남은 날/);
  });

  // 흐름문구 33 W9 = A: 배너 글자는 홈과 같은 상수(BANNER_TEXT.exempt). 카드 결론은 판정 결과 자리라 그대로 둔다(홈만 뺀다)
  it('W9: 이번 주 면제 — E-46 배너 "면제 주간이라 인증하지 않아도 괜찮아요." + ④ 결론 "이번 주는 면제예요." 그대로', async () => {
    backend.on('myWeeklyActivity', weeklyActivity(currentWeek({ banner: 'EXEMPTION_WEEK' })));
    renderRoute('/weekly');
    const card = await screen.findByRole('region', { name: '이번 주 판정' });
    expect(within(card).getByText('이번 주는 면제예요.')).toBeInTheDocument();
    expect(screen.getByText('이번 주는 면제 주간이라 인증하지 않아도 괜찮아요.')).toBeInTheDocument();
    expect(screen.queryByText('이번 주는 면제 주간이에요.')).not.toBeInTheDocument();
  });

  // 흐름문구 40-7 · 40-13 M15 — 홈과 같은 글자 · 같은 차례(동일성 ①)
  it.each([true, false, null])('M15: 이용 정지가 있던 주 — 배너 하나 · ④ 결론 없음 · 숫자 그대로 (passExpected %s)', async (passExpected) => {
    backend.on('myWeeklyActivity', weeklyActivity(currentWeek({ banner: 'SUSPENDED_WEEK', passExpected })));
    renderRoute('/weekly');
    const card = await screen.findByRole('region', { name: '이번 주 판정' });
    expect(screen.getByText('이번 주는 이용 정지가 있던 주라 인증하지 않아도 괜찮아요.')).toBeInTheDocument();
    expect(document.querySelectorAll('.banner')).toHaveLength(1);
    expect(screen.queryByText(/이번 주는 통과 예정|이번 주 조건을 채웠어요|아직 통과 전이에요|이번 주는 면제|월요일 오전 판정에서 확정돼요/)).not.toBeInTheDocument();
    expect(card).toHaveTextContent(/인증일 3일 이상\s*2\s*\/\s*3일/);
    expect(within(screen.getByRole('table', { name: '날짜별 인증' })).getAllByRole('row')).toHaveLength(8);
  });

  it('M15-2: 이용 정지 주 + 잔디 못 불러옴 → 정지 배너만', async () => {
    backend.on('myWeeklyActivity', weeklyActivity(currentWeek({ banner: 'SUSPENDED_WEEK', grassAvailable: false, grassFetchedAt: null, verifiedDays: null, passExpected: null })));
    renderRoute('/weekly');
    expect(await screen.findByText('이번 주는 이용 정지가 있던 주라 인증하지 않아도 괜찮아요.')).toBeInTheDocument();
    expect(screen.queryByText(/잔디를 불러오지 못했어요/)).not.toBeInTheDocument();
  });

  it('M15-4: 이용 정지 주 + 이번 주 내내 팀 없음 → 팀 없음 안내만, 정지 배너 없음', async () => {
    backend.on('myTeams', []).on('myWeeklyActivity', weeklyActivity(currentWeek({ inTeam: false, banner: 'SUSPENDED_WEEK', passExpected: null })));
    renderRoute('/weekly', { as: 'noteam' });
    const card = await screen.findByRole('region', { name: '이번 주 판정' });
    expect(within(card).getByText('팀과 함께 잔디를 심어 보세요')).toBeInTheDocument();
    expect(screen.queryByText(/이용 정지/)).not.toBeInTheDocument();
  });

  it('M14: 지난 판정 — 이어진 이용 정지 주는 "이용 정지" 한 행, 인증일 · 기록글 "—"', async () => {
    const suspended = (weekStart: string) => ({ weekStart, weekEnd: weekStart, status: 'EXCLUDED', skipReason: 'SUSPENDED', holdReason: null, verifiedDays: null, recordCount: null, corrected: false });
    backend.on('myJudgmentHistory', judgmentHistory([suspended('2026-09-21'), suspended('2026-09-14')] as never));
    renderRoute('/weekly');
    const rows = within(await screen.findByRole('table', { name: '지난 판정' })).getAllByRole('row');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toHaveTextContent('9/14 ~ 9/27 (2주)');
    expect(within(rows[1]!).getAllByText('—')).toHaveLength(2);
    expect(within(rows[1]!).getByText('이용 정지')).toBeInTheDocument();
  });

  it('1-5: 잔디를 못 받은 지난 주 — 주 안내 · "못 불러옴" · 기록글 없는 날 인증일 "—" · "활동 없음"을 쓰지 않는다', async () => {
    renderRoute('/weekly?week=2026-09-07');
    const table = await screen.findByRole('table', { name: '날짜별 인증' });
    const days = screen.getByRole('region', { name: '날짜별 인증' });
    expect(within(days).getByText(sentences('이 주의 잔디를 불러오지 못했어요. 기록글만 보여 드려요.'))).toBeInTheDocument();

    const mon = rowOf(table, '9/7 월');
    expect(mon).toHaveTextContent('못 불러옴');
    expect(mon).toHaveTextContent('잔디 못 불러옴');
    expect(mon).not.toHaveTextContent('안 됨');
    const tue = rowOf(table, '9/8 화');
    expect(tue).toHaveTextContent('인증됨');
    expect(tue).toHaveTextContent('기록글 1개');
    expect(table).not.toHaveTextContent('활동 없음');
    expect(table).not.toHaveTextContent('기여 없음');
  });

  it('1-5: 잔디를 받은 주에는 주 안내가 없다', async () => {
    renderRoute('/weekly?week=2026-09-21');
    await screen.findByRole('table', { name: '날짜별 인증' });
    expect(screen.queryByText(sentences('이 주의 잔디를 불러오지 못했어요. 기록글만 보여 드려요.'))).not.toBeInTheDocument();
  });

  it('2-2 · Q5: 이어진 같은 제외 주는 한 행 "8/24 ~ 9/20 (4주)", 통과 주는 그대로 한 행', async () => {
    const excluded = (weekStart: string) => ({ weekStart, weekEnd: weekStart, status: 'EXCLUDED', skipReason: 'NO_TEAM', holdReason: null, verifiedDays: null, recordCount: null, corrected: false });
    backend.on(
      'myJudgmentHistory',
      judgmentHistory([
        { weekStart: '2026-09-21', weekEnd: '2026-09-27', status: 'PASS', skipReason: null, holdReason: null, verifiedDays: 3, recordCount: 1, corrected: false },
        excluded('2026-09-14'),
        excluded('2026-09-07'),
        excluded('2026-08-31'),
        excluded('2026-08-24'),
      ] as never),
    );
    const { user } = renderRoute('/weekly');
    const history = await screen.findByRole('table', { name: '지난 판정' });
    // 처음 4주의 경계에 묶음이 걸린다 — 더 보면 새 줄이 아니라 그 줄이 길어진다
    expect(within(history).getAllByRole('row')).toHaveLength(3);
    expect(within(history).getAllByRole('row')[2]).toHaveTextContent('8/31 ~ 9/20 (3주)');
    await user.click(screen.getByRole('button', { name: '더 보기' }));
    const rows = within(history).getAllByRole('row');
    expect(rows).toHaveLength(3); // 머리 1 + 통과 1 + 묶음 1
    expect(rows[2]).toHaveTextContent('8/24 ~ 9/20 (4주)');
    expect(within(rows[2]!).getByText('8월 24일부터 9월 20일까지 4주')).toBeInTheDocument();
  });

  it('T11 면제 기간 주와 기한 지난 면제(LOOKUP_EXPIRED) 주가 이어지면 "면제" 한 행', async () => {
    const exempt = (weekStart: string, skipReason: string) => ({ weekStart, weekEnd: weekStart, status: 'EXEMPT', skipReason, holdReason: null, verifiedDays: null, recordCount: null, corrected: false });
    backend.on('myJudgmentHistory', judgmentHistory([exempt('2026-09-21', 'EXEMPTION_PERIOD'), exempt('2026-09-14', 'LOOKUP_EXPIRED')] as never));
    renderRoute('/weekly');
    const rows = within(await screen.findByRole('table', { name: '지난 판정' })).getAllByRole('row');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toHaveTextContent('9/14 ~ 9/27 (2주)');
    expect(within(rows[1]!).getByText('면제')).toBeInTheDocument();
  });

  describe("T12 인증일 '—' 미달 각주 (흐름문구 25-5 W8)", () => {
    const W8 = "인증일이 '—'인 미달 주는 잔디를 끝내 불러오지 못한 주예요. 잘못된 결과라면 관리자에게 문의해 주세요.";
    const week = (weekStart: string, status: string, o: Record<string, unknown> = {}) => ({
      weekStart,
      weekEnd: weekStart,
      status,
      skipReason: null,
      holdReason: null,
      verifiedDays: null,
      recordCount: null,
      corrected: false,
      ...o,
    });

    it('정정 없는 미달 · 인증일 null 행이 있으면 붙는다 — 확인 중 각주 다음, 불변 안내 앞', async () => {
      backend.on('myJudgmentHistory', judgmentHistory([week('2026-09-21', 'HOLD'), week('2026-09-14', 'FAIL')] as never));
      renderRoute('/weekly');
      await screen.findByRole('table', { name: '지난 판정' });
      const section = screen.getByRole('heading', { name: '지난 판정' }).closest('section') as HTMLElement;
      const notes = Array.from(section.querySelectorAll('p')).map((p) => p.textContent);
      const hold = notes.findIndex((t) => t?.startsWith('확인 중인 주는'));
      const w8 = notes.indexOf(W8);
      expect(hold).toBeGreaterThanOrEqual(0);
      expect(w8).toBe(hold + 1);
      expect(w8).toBeLessThan(notes.length - 1);
    });

    it('미달이어도 인증일이 있거나 정정된 행뿐이면 붙지 않는다', async () => {
      backend.on('myJudgmentHistory', judgmentHistory([week('2026-09-21', 'FAIL', { verifiedDays: 1, recordCount: 0 }), week('2026-09-14', 'FAIL', { corrected: true })] as never));
      renderRoute('/weekly');
      await screen.findByRole('table', { name: '지난 판정' });
      expect(screen.queryByText(sentences(W8))).not.toBeInTheDocument();
    });
  });

  it('ACC-AC01-02: ‹ 로 9/21 주 — ④ 이 주의 판정 · 판정 때 저장한 값(단계 없음) · › 로 돌아오면 › 비활성', async () => {
    const { user, router } = renderRoute('/weekly');
    await screen.findByRole('table', { name: '날짜별 인증' });
    expect(screen.getByRole('button', { name: '다음 주' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: '이전 주' }));
    await waitFor(() => expect(router.state.location.search).toBe('?week=2026-09-21'));
    expect(await screen.findByText('9월 21일 ~ 9월 27일')).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: '날짜별 인증' });
    const mon = rowOf(table, '9/21 월');
    expect(mon).toHaveTextContent('있음');
    expect(mon).toHaveTextContent('인증됨');
    expect(table).not.toHaveTextContent(/기여 [0-9]+회/); // 지난 주는 기여 수를 모른다(B-03)
    expect(table).not.toHaveTextContent('아직 오지 않은 날이에요');
    const days = screen.getByRole('region', { name: '날짜별 인증' });
    // WK-3: 판정 배지는 카드 제목 옆 하나뿐이다
    expect(within(days).queryByText('통과')).not.toBeInTheDocument();
    expect(within(days).queryByText('진행 중')).not.toBeInTheDocument();
    const card = screen.getByRole('region', { name: '이 주의 판정' });
    expect(within(card).getByRole('heading', { level: 2 })).toHaveTextContent(/^이 주의 판정$/);
    expect(within(card).getAllByText('통과')).toHaveLength(1);
    expect(screen.queryByRole('region', { name: '이번 주 판정' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다음 주' })).toBeEnabled();

    await user.click(screen.getByRole('button', { name: '다음 주' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(await screen.findByRole('region', { name: '이번 주 판정' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다음 주' })).toBeDisabled();
  });

  it('ACC-AC01-03: 지난 판정 — 통과 · 미달 · 면제 · 첫 참가, 면제 · 제외 주는 "—". 처음에는 4주', async () => {
    const { user } = renderRoute('/weekly');
    const table = await screen.findByRole('table', { name: '지난 판정' });
    const rows = () => within(table).getAllByRole('row').slice(1).map((r) => r.textContent);
    const four = ['9/21 ~ 9/274일1개통과', '9/14 ~ 9/201일0개미달', '9/7 ~ 9/13——면제', '8/31 ~ 9/63일2개통과'];
    expect(rows()).toEqual(four);
    await user.click(screen.getByRole('button', { name: '더 보기' }));
    expect(rows()).toEqual([...four, '8/24 ~ 8/30——첫 참가']);
    expect(screen.getByText(sentences('확정된 판정은 글을 지워도 바뀌지 않아요. 관리자 정정으로만 바꿀 수 있어요.'))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '더 보기' })).not.toBeInTheDocument();
  });

  describe('지난 판정은 4주씩 보인다 (사용자 결정 2026-12-31)', () => {
    /** 서버처럼 20주씩 준다. 최신 주가 9/21이다 */
    const serve = (weeks: number, held?: number) => {
      const all = Array.from({ length: weeks }, (_, i) => historyItem(addDays('2026-09-21', -7 * i), i === held ? judgment('HOLD', null, null) : judgment('PASS', 3, 1)));
      const asked: unknown[] = [];
      const server = { fail: false, asked };
      backend.on('myJudgmentHistory', ({ after }) => {
        asked.push(after ?? null);
        if (server.fail) throw backendError('INTERNAL_ERROR');
        const from = Number(after ?? 0);
        return { items: all.slice(from, from + 20), nextCursor: from + 20 < all.length ? String(from + 20) : null };
      });
      return server;
    };
    const weeks = () => within(screen.getByRole('table', { name: '지난 판정' })).getAllByRole('row').length - 1;
    const more = () => screen.getByRole('button', { name: '더 보기' });

    it('받은 20주를 다 보일 때까지 서버에 묻지 않는다. 초점은 누른 버튼에 그대로다', async () => {
      const server = serve(25);
      const { user } = renderRoute('/weekly');
      await screen.findByRole('table', { name: '지난 판정' });
      expect(weeks()).toBe(4);
      for (const n of [8, 12, 16, 20]) {
        await user.click(more());
        expect(weeks()).toBe(n);
        expect(more()).toHaveFocus();
      }
      expect(server.asked).toEqual([null]);
      await user.click(more());
      await waitFor(() => expect(weeks()).toBe(24));
      expect(server.asked).toEqual([null, '20']);
      expect(more()).toHaveFocus();
      await user.click(more());
      expect(weeks()).toBe(25);
      expect(screen.queryByRole('button', { name: '더 보기' })).not.toBeInTheDocument();
      expect(server.asked).toHaveLength(2);
      // 버튼이 사라지면 새로 나온 첫 줄로 (머리글 줄이 0번)
      expect(within(screen.getByRole('table', { name: '지난 판정' })).getAllByRole('row')[25]).toHaveFocus();
    });

    it('다음 쪽을 못 받으면 보이던 줄은 그대로고 [다시 시도]로 이어진다', async () => {
      const server = serve(25);
      const { user } = renderRoute('/weekly');
      await screen.findByRole('table', { name: '지난 판정' });
      for (let i = 0; i < 4; i++) await user.click(more());
      server.fail = true;
      await user.click(more());
      const region = screen.getByRole('region', { name: '지난 판정' });
      expect(await within(region).findByRole('alert')).toHaveTextContent('불러오지 못했어요.');
      expect(weeks()).toBe(20);
      server.fail = false;
      await user.click(within(region).getByRole('button', { name: '다시 시도' }));
      await waitFor(() => expect(weeks()).toBe(24));
      expect(within(region).queryByRole('alert')).not.toBeInTheDocument();
    });

    it('확인 중 각주는 그 주가 보일 때 붙는다', async () => {
      serve(6, 4);
      const { user } = renderRoute('/weekly');
      await screen.findByRole('table', { name: '지난 판정' });
      expect(screen.queryByText(/확인 중인 주는/)).not.toBeInTheDocument();
      await user.click(more());
      expect(screen.getByText(/확인 중인 주는/)).toBeInTheDocument();
      expect(weeks()).toBe(6);
    });
  });

  it('?week= 지난 주를 바로 열면 그 주 판정 배지', async () => {
    renderRoute('/weekly?week=2026-09-14');
    expect(await screen.findByText('9월 14일 ~ 9월 20일')).toBeInTheDocument();
    const card = await screen.findByRole('region', { name: '이 주의 판정' });
    expect(within(card).getByText('미달')).toBeInTheDocument();
  });

  // 흐름문구 50-2의 여덟 가지 주 · 시각규격 39절 WK-1 · WK-2. 카드는 '지난 판정' 표의 같은 주와 늘 같다(동일성 ①)
  describe('④ 이 주의 판정 — 지난 주 카드', () => {
    const MON = '2026-09-07';
    const stat = (label: string) => {
      const box = within(screen.getByRole('region', { name: '이 주의 판정' })).getByText(label).parentElement!;
      return { text: box.querySelector('.big')!.textContent, check: within(box).queryByText('채웠어요') !== null };
    };
    async function openPast(week: { weekStart: string }, history: ReturnType<typeof historyItem>[]) {
      backend.on('myWeeklyActivity', weeklyActivity(currentWeek(), [week])).on('myJudgmentHistory', judgmentHistory(history as never));
      renderRoute(`/weekly?week=${week.weekStart}`);
      return screen.findByRole('region', { name: '이 주의 판정' });
    }

    it.each([
      ['면제 주에 활동이 있음', judgment('EXEMPT', null, null, 'PERSONAL_EXEMPTION'), '면제'],
      ['첫 참가', judgment('EXCLUDED', null, null, 'FIRST_WEEK'), '첫 참가'],
      ['팀 없음', judgment('EXCLUDED', null, null, 'NO_TEAM'), '팀 없음'],
      ['이용 정지', judgment('EXCLUDED', null, null, 'SUSPENDED'), '이용 정지'],
      ['보류', judgment('HOLD', null, null), '확인 중'],
      ["미달인데 값이 '—'", judgment('FAIL', null, null), '미달'],
    ])("%s: 서버가 다시 센 숫자(4일 · 2개)가 와도 카드는 표처럼 '—', 체크 · 문장 없음", async (_name, j, badge) => {
      const card = await openPast(recountedWeek(MON, j), [historyItem(MON, j)]);
      expect(stat('인증일 3일 이상')).toEqual({ text: '—/ 3일', check: false });
      expect(stat('기록글 1개 이상')).toEqual({ text: '—/ 1개', check: false });
      expect(within(card).getAllByText(badge)).toHaveLength(1);
      expect(card.querySelector('.message, .subMessage')).toBeNull();
      const row = within(await screen.findByRole('table', { name: '지난 판정' })).getAllByRole('row')[1]!;
      expect(row).toHaveTextContent(`——${badge}`);
    });

    it.each([
      ['통과', judgment('PASS', 4, 1), '통과', [true, true]],
      ['미달 — 기록글만 채움', judgment('FAIL', 2, 1), '미달', [false, true]],
      ['미달 — 인증일만 채움', judgment('FAIL', 5, 0), '미달', [true, false]],
    ])('%s: 숫자는 표와 같고 채운 쪽에만 체크', async (_name, j, badge, [days, records]) => {
      const card = await openPast(recountedWeek(MON, j), [historyItem(MON, j)]);
      expect(stat('인증일 3일 이상')).toEqual({ text: `${j.verifiedDays}/ 3일`, check: days });
      expect(stat('기록글 1개 이상')).toEqual({ text: `${j.recordCount}/ 1개`, check: records });
      expect(within(card).getByText(badge)).toBeInTheDocument();
      expect(card.querySelector('.message, .subMessage')).toBeNull();
      const row = within(await screen.findByRole('table', { name: '지난 판정' })).getAllByRole('row')[1]!;
      expect(row).toHaveTextContent(`${j.verifiedDays}일${j.recordCount}개${badge}`);
    });

    it('판정 기록 없음: 배지 없이 서버가 준 숫자 · 채운 쪽 체크 · "아직 판정 기록이 없어요."', async () => {
      const card = await openPast(recountedWeek(MON, null), [historyItem('2026-08-31', judgment('PASS', 3, 1))]);
      expect(stat('인증일 3일 이상')).toEqual({ text: '4/ 3일', check: true });
      expect(stat('기록글 1개 이상')).toEqual({ text: '2/ 1개', check: true });
      expect(card.querySelector('.pill')).toBeNull();
      expect(within(card).getByText('아직 판정 기록이 없어요.')).toHaveClass('message');
      expect(screen.queryByText('월요일 오전 판정에서 확정돼요.')).not.toBeInTheDocument();
    });

    it("판정 기록 없음 + 잔디 못 불러옴: 인증일만 '—', 표 위의 안내는 그대로", async () => {
      renderRoute('/weekly?week=2026-09-07');
      const card = await screen.findByRole('region', { name: '이 주의 판정' });
      expect(stat('인증일 3일 이상')).toEqual({ text: '—/ 3일', check: false });
      expect(stat('기록글 1개 이상')).toEqual({ text: '1/ 1개', check: true });
      expect(within(card).getByText('아직 판정 기록이 없어요.')).toBeInTheDocument();
      expect(screen.getByText(sentences('이 주의 잔디를 불러오지 못했어요. 기록글만 보여 드려요.'))).toBeInTheDocument();
    });

    it.each([['이번 주', '/weekly', 7], ['지난 주', '/weekly?week=2026-09-21', 5]])('%s를 받는 동안 카드 뼈대는 읽기에서 숨고 실제 카드와 같은 클래스다', async (_name, path, bars) => {
      backend.on('myWeeklyActivity', () => new Promise(() => undefined));
      renderRoute(path);
      const card = await waitFor(() => {
        const e = document.querySelector<HTMLElement>('.judge');
        expect(e).not.toBeNull();
        return e!;
      });
      expect(card).toHaveAttribute('aria-hidden', 'true');
      expect(card.querySelectorAll('[data-skeleton]')).toHaveLength(bars);
      expect(card.closest('.layout')!.querySelectorAll('[role="status"]')).toHaveLength(1);
    });
  });

  // 시각규격 8절 C-8 — 높이는 실제 Chrome으로 잰다. 여기서는 늘 있는 것만 자리를 두는지와 읽기에서 빠지는지를 본다
  describe('날짜별 인증 뼈대 (C-8)', () => {
    const TODAY_NOTE = '오늘 GitHub 기여는 보통 몇 분이면 보여요.';
    const COUNT_RULE = '잔디와 기록글이 둘 다 있어도 인증일은 1일로만 세요.';
    const open = async (path: string) => {
      backend.on('myWeeklyActivity', () => new Promise(() => undefined));
      renderRoute(path);
      return waitFor(() => {
        const e = document.querySelector<HTMLElement>('.layout > .days');
        expect(e).not.toBeNull();
        return e!;
      });
    };

    it('이번 주: 제목 · 배지와 기준 시각 · 7칸 줄 · 각주 둘의 자리가 있고, 읽히는 것은 불러오는 중 하나다', async () => {
      const sk = await open('/weekly');
      for (const part of ['날짜별 인증', '진행 중', '오늘 오전 6시 기준', '오늘', '남은 날', TODAY_NOTE, COUNT_RULE]) expect(sk).toHaveTextContent(part);
      expect(sk.querySelectorAll('.skCells [data-skeleton]')).toHaveLength(7);
      expect(within(sk).queryAllByRole('heading')).toHaveLength(0);
      expect(within(sk).queryAllByRole('listitem')).toHaveLength(0);
      expect(within(sk).getAllByRole('status')).toHaveLength(1);
      // 카드로 펴지는 날 수 · [더 보기] · 잔디를 못 불러온 주의 안내는 받아야 안다
      expect(sk).not.toHaveTextContent('더 보기');
      expect(sk).not.toHaveTextContent('이 주의 잔디를 불러오지 못했어요.');
    });

    it('지난 주: 배지 · 기준 시각 · 오늘 각주 · 오늘과 남은 날 범례의 자리는 두지 않는다', async () => {
      const sk = await open('/weekly?week=2026-09-21');
      for (const part of ['날짜별 인증', COUNT_RULE]) expect(sk).toHaveTextContent(part);
      for (const part of ['진행 중', '기준', TODAY_NOTE, '남은 날']) expect(sk).not.toHaveTextContent(part);
    });
  });

  // 시각규격 39절 3항 · WK-6 · MV-12. 처음 받는 주는 뼈대를 거친다
  describe('주를 옮길 때 숫자가 앞 주의 값에서 굴러간다', () => {
    const card = (name = '이 주의 판정') => screen.findByRole('region', { name });
    const rolls = async (name?: string) => Array.from((await card(name)).querySelectorAll('.num'), rolling);

    it('처음 받는 주 · 받아 둔 주 모두. 같은 값은 구르지 않고, 늘면 위로 줄면 아래로', async () => {
      const played = stubAnimations();
      const { user } = renderRoute('/weekly');
      const go = async (name: '이전 주' | '다음 주') => {
        played.forEach((p) => p.finish());
        await user.click(screen.getByRole('button', { name }));
      };
      expect(await rolls('이번 주 판정')).toEqual([null, null]); // 처음 여는 화면
      await go('이전 주');
      expect(await rolls()).toEqual(['2 3 4', null]);
      await go('이전 주');
      expect(await within(await card()).findByText('미달')).toBeInTheDocument();
      expect(await rolls()).toEqual(['1 2 3 4', '0 1']);
      await go('다음 주');
      expect(await within(await card()).findByText('통과')).toBeInTheDocument();
      expect(await rolls()).toEqual(['1 2 3 4', '0 1']);
      await go('다음 주');
      expect(await rolls('이번 주 판정')).toEqual(['2 3 4', null]);
    });

    it("'—'인 주를 지나면 바로 바뀐다 — 그 앞 주의 값에서 구르지 않는다", async () => {
      const exempt = judgment('EXEMPT', null, null, 'PERSONAL_EXEMPTION');
      backend.on('myWeeklyActivity', weeklyActivity(currentWeek(), [recountedWeek('2026-09-21', exempt)]));
      const played = stubAnimations();
      const { user } = renderRoute('/weekly');
      await card('이번 주 판정');
      await user.click(screen.getByRole('button', { name: '이전 주' }));
      expect(await within(await card()).findByText('면제')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: '이전 주' }));
      expect(await within(await card()).findByText('미달')).toBeInTheDocument();
      expect(played).toHaveLength(0);
    });

    it('이번 주가 팀 없음 안내면 지난 주로 가도, 숫자를 보다가 안내를 거쳐도 구르지 않는다', async () => {
      backend.on('myTeams', []).on('myWeeklyActivity', weeklyActivity(currentWeek({ inTeam: false, passExpected: null })));
      const played = stubAnimations();
      const { user, router } = renderRoute('/weekly?week=2026-09-21', { as: 'noteam' });
      expect(await within(await card()).findByText('통과')).toBeInTheDocument(); // 4일 · 1개
      await user.click(screen.getByRole('button', { name: '다음 주' }));
      expect(within(await card('이번 주 판정')).getByText('팀과 함께 잔디를 심어 보세요')).toBeInTheDocument();
      await act(() => router.navigate('/weekly?week=2026-09-14'));
      expect(await within(await card()).findByText('미달')).toBeInTheDocument(); // 1일 · 0개
      expect(played).toHaveLength(0);
    });
  });

  it('?week= 미래 주 · 잘못된 값은 이번 주로 (주소도 /weekly로 정리)', async () => {
    const { router } = renderRoute('/weekly?week=2026-12-07');
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(await screen.findByRole('region', { name: '이번 주 판정' })).toBeInTheDocument();
    expect(screen.getByText('9월 28일 ~ 10월 4일')).toBeInTheDocument();
  });

  it('흐름문구 21 T11: ?week= 서버 날짜 범위(2000-01-01~) 밖이면 이번 주로 (주소도 /weekly로 정리)', async () => {
    const { router } = renderRoute('/weekly?week=1999-12-27');
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(await screen.findByRole('region', { name: '이번 주 판정' })).toBeInTheDocument();
    expect(screen.getByText('9월 28일 ~ 10월 4일')).toBeInTheDocument();
    expect(backend.calls('myWeeklyActivity').map((c) => c.args.weekStart)).not.toContain('1999-12-27');
  });

  it('흐름문구 21 T11: 2000-01-03 주에서는 ‹ 이전 주가 꺼진다 · 그다음 주에서는 켜져 있다', async () => {
    const { router } = renderRoute('/weekly?week=2000-01-03');
    expect(router.state.location.search).toBe('?week=2000-01-03');
    await waitFor(() => expect(screen.getByRole('button', { name: '이전 주' })).toBeDisabled());
    expect(screen.getByRole('button', { name: '다음 주' })).toBeEnabled();
  });

  it('흐름문구 21 T11: 2000-01-10 주에서는 ‹ 이전 주가 켜져 있다', async () => {
    renderRoute('/weekly?week=2000-01-10');
    await waitFor(() => expect(screen.getByRole('button', { name: '이전 주' })).toBeEnabled());
  });

  it('T9 · 팀 미소속(이번 주 내내 팀 없음, Q-04 C): ④ 대신 "팀과 함께 잔디를 심어 보세요" · ②는 그대로', async () => {
    backend
      .on('myTeams', [])
      .on('myWeeklyActivity', weeklyActivity(currentWeek({ inTeam: false, passExpected: null })))
      .on('myJudgmentHistory', judgmentHistory([{ weekStart: '2026-09-21', weekEnd: '2026-09-27', status: 'EXCLUDED', skipReason: 'FIRST_WEEK', holdReason: null, verifiedDays: null, recordCount: null, corrected: false }]));
    renderRoute('/weekly', { as: 'noteam' });
    const card = await screen.findByRole('region', { name: '이번 주 판정' });
    expect(within(card).getByText('팀과 함께 잔디를 심어 보세요')).toBeInTheDocument();
    // 2-1 · 흐름문구 32-3 T1 · T2 (U-C1 = A): 홈 ⑨와 글자까지 같은 세 줄(팀 → 첫 주 → 바닥 줄 기록글) · [팀 만들기] [팀 참가] · [기록글 쓰기](37-4 L1)
    // 제목 · 본문이 홈 ⑨(HomePage.test T5)와 글자까지 같다(32-3 T1)
    expect(Array.from(card.querySelectorAll('p')).map((p) => p.textContent)).toEqual([
      '팀과 함께 잔디를 심어 보세요',
      '팀에 들어가면 팀원과 서로의 이번 주 활동을 볼 수 있어요.',
      '처음 팀에 들어간 주는 판정하지 않아요.',
      '기록글은 지금도 쓸 수 있어요.',
    ]);
    const write = within(card).getByRole('link', { name: '기록글 쓰기' });
    expect(write).toHaveAttribute('href', '/posts/new?type=devlog');
    expect(write).toHaveClass('btn', 'outline', 'xs');
    expect(card.querySelector('p a')).toBeNull();
    expect(within(card).getByRole('link', { name: '팀 만들기' })).toHaveAttribute('href', '/teams/new');
    expect(within(card).getByRole('link', { name: '팀 참가' })).toHaveAttribute('href', '/teams/join');
    // [팀 만들기] 채운 초록 → [팀 참가] 테두리 → 바닥 줄 [기록글 쓰기]. 채움 시각규격 10-8 §1-1, 순서 흐름문구 26-8
    expect(within(card).getAllByRole('link').map((a) => a.textContent)).toEqual(['팀 만들기', '팀 참가', '기록글 쓰기']);
    expect(within(card).getByRole('link', { name: '팀 만들기' })).toHaveClass('primary');
    expect(within(card).getByRole('link', { name: '팀 참가' })).toHaveClass('outline');
    expect(within(card).queryByText(/인증하면 통과/)).not.toBeInTheDocument();
    expect(screen.getByRole('table', { name: '날짜별 인증' })).toBeInTheDocument();
    // 서연: 9/21 주가 첫 참가
    const history = await screen.findByRole('table', { name: '지난 판정' });
    expect(history).toHaveTextContent('첫 참가');
  });

  it('Q-04 T8: 이번 주에 마지막 팀을 잃음(B) — ④ 숫자 · 진행 문장 + 아래쪽 팀 잃음 조각, 지난 주에는 조각이 없다', async () => {
    installTeamLost();
    const { user, router } = renderRoute('/weekly', { as: 'noteam' });
    const card = await screen.findByRole('region', { name: '이번 주 판정' });
    expect(card).toHaveTextContent(/인증일 3일 이상\s*2\s*\/\s*3일/);
    expect(within(card).getByText('아직 통과 전이에요. 1일 더 인증하면 통과!')).toBeInTheDocument();
    expect(within(card).getByText('지금 소속된 팀이 없어요')).toBeInTheDocument();
    expect(within(card).getByText('이번 주는 팀에 있었던 주라 월요일에 판정해요.')).toBeInTheDocument();
    expect(within(card).getByText('다음 주에도 팀이 없으면 판정하지 않아요.')).toBeInTheDocument();
    expect(within(card).getByText('팀에 다시 참가하면 그 주부터 판정해요.')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: '팀 만들기' })).toHaveAttribute('href', '/teams/new');
    expect(within(card).getByRole('link', { name: '팀 참가' })).toHaveAttribute('href', '/teams/join');
    expect(within(card).queryByText('팀과 함께 잔디를 심어 보세요')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '이전 주' }));
    await waitFor(() => expect(router.state.location.search).toBe('?week=2026-09-21'));
    expect(await screen.findByText('9월 21일 ~ 9월 27일')).toBeInTheDocument();
    expect(await screen.findByRole('region', { name: '이 주의 판정' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '이번 주 판정' })).not.toBeInTheDocument();
    expect(screen.queryByText(TEAM_LOST_COPY.title)).not.toBeInTheDocument();
  });

  it('Q-04 B · 첫 참가 주(FIRST_WEEK): 본문 1 · 3을 빼고 본문 2 · 버튼만 (홈과 같은 규칙, 사용자 결정 2026-12-10)', async () => {
    installTeamLost(currentWeek({ banner: 'FIRST_WEEK', passExpected: null }));
    renderRoute('/weekly', { as: 'noteam' });
    const card = await screen.findByRole('region', { name: '이번 주 판정' });
    expect(within(card).getByText('지금 소속된 팀이 없어요')).toBeInTheDocument();
    expect(within(card).queryByText('이번 주는 팀에 있었던 주라 월요일에 판정해요.')).not.toBeInTheDocument();
    expect(within(card).getByText('다음 주에도 팀이 없으면 판정하지 않아요.')).toBeInTheDocument();
    expect(within(card).queryByText('팀에 다시 참가하면 그 주부터 판정해요.')).not.toBeInTheDocument();
    expect(within(card).getByRole('link', { name: '팀 참가' })).toBeInTheDocument();
  });

  it('M15-3: 이용 정지가 있던 주에 마지막 팀을 잃음 — 본문 1 · 3을 빼고 본문 2 · 버튼만 (홈과 같음)', async () => {
    installTeamLost(currentWeek({ banner: 'SUSPENDED_WEEK' }));
    renderRoute('/weekly', { as: 'noteam' });
    const card = await screen.findByRole('region', { name: '이번 주 판정' });
    expect(within(card).getByText('지금 소속된 팀이 없어요')).toBeInTheDocument();
    expect(within(card).queryByText('이번 주는 팀에 있었던 주라 월요일에 판정해요.')).not.toBeInTheDocument();
    expect(within(card).getByText('다음 주에도 팀이 없으면 판정하지 않아요.')).toBeInTheDocument();
    expect(within(card).queryByText('팀에 다시 참가하면 그 주부터 판정해요.')).not.toBeInTheDocument();
    expect(within(card).getAllByRole('link').map((a) => a.textContent)).toEqual(['팀 만들기', '팀 참가']);
  });

  it('Q-04 T10 동일성 ①: 홈 카드와 주간 활동 조각이 같은 상수(TEAM_LOST_COPY)에서 온다 — 같은 live면 같은 줄', async () => {
    installTeamLost();
    renderRoute('/weekly', { as: 'noteam' });
    const card = await screen.findByRole('region', { name: '이번 주 판정' });
    const live = { status: 'NOT_YET', skipReason: null };
    expect(teamLostLines(live)).toEqual([TEAM_LOST_COPY.judgedThisWeek, TEAM_LOST_COPY.nextWeek, TEAM_LOST_COPY.rejoin]);
    for (const line of [TEAM_LOST_COPY.title, ...teamLostLines(live)]) expect(within(card).getByText(line)).toBeInTheDocument();
    expect(teamLostLines({ status: 'EXCLUDED', skipReason: 'FIRST_WEEK' })).toEqual([TEAM_LOST_COPY.nextWeek]);
    expect(teamLostLines({ status: 'EXEMPT', skipReason: 'PERSONAL_EXEMPTION' })).toEqual([TEAM_LOST_COPY.nextWeek]);
    expect(teamLostLines({ status: 'CONDITION_MET', skipReason: null })).toEqual([
      TEAM_LOST_COPY.judgedThisWeek,
      TEAM_LOST_COPY.nextWeek,
      TEAM_LOST_COPY.rejoin,
    ]);
  });
});
