import { screen, within } from '@testing-library/react';
import { backend, backendError } from '@/test/backend';
import { currentWeek, MEMBER_WARNINGS, NO_WARNINGS, PENALTY_WARNINGS, weeklyActivity } from '@/test/fixtures/activity';
import { COPYRIGHT_NOTICE, installHome, installTeamless, installTeamLost, invitations, noticePage, NOTICES } from '@/test/fixtures/home';
import { TEAMLESS_COPY } from '@/features/teams/components/Teamless';
import { TEAM_LOST_COPY } from '@/features/teams/lib';
import { renderRoute } from '@/test/render';
import { sentences } from '@/test/sentences';

// CM-01 홈 (화면설계서 5-1-3 · 목업 W-02). 기준 시각: TEST_NOW 2026-10-01(목) 10:00 KST · 이번 주 9/28 ~ 10/4

const NOTE = '오늘 GitHub 기여는 보통 몇 분이면 보여요. GitHub에서 늦을 때도 있어요. 기록글은 바로 반영돼요.';
const E40 = '벌칙을 이행해야 경고가 사라져요. 지금은 차감되지 않아요.';
/** 팀 없음 안내 제목 · 본문 (흐름문구 32 U-C1 = A) — WeeklyPage.test T9와 같은 글자(32-3 T1) */
const TEAMLESS_LINES = [
  '팀과 함께 잔디를 심어 보세요',
  '팀에 들어가면 팀원과 서로의 이번 주 활동을 볼 수 있어요.',
  '처음 팀에 들어간 주는 판정하지 않아요.',
  '기록글은 지금도 쓸 수 있어요.',
];

async function progressRegion() {
  return screen.findByRole('region', { name: '이번 주 진행' });
}

/** 내 경고 [자세히] 이름 — 보이는 '자세히' + 숨김 ', 내 경고'(흐름문구 33 W4). jsdom은 숨김 span 앞에 공백을 하나 넣어 계산한다 */
const WARN_MORE = /^자세히 ?, 내 경고$/;

beforeEach(() => installHome());

describe('CM-01 홈', () => {
  it('ACC-HOME-01: 한동관 — 인증일 2/3일(갱신 기준 병기) · 기록글 1/1개 ✓ · 진행 안내 + 다음 차감', async () => {
    renderRoute('/', { bridge: true });
    const progress = await progressRegion();
    expect(screen.getByRole('heading', { level: 1, name: '한동관님, 이번 주도 잔디 심어볼까요' })).toBeInTheDocument();
    expect(within(progress).getByText('9/28 ~ 10/4')).toBeInTheDocument();
    expect(progress).toHaveTextContent(/인증일\s*2\s*\/\s*3일/);
    expect(within(progress).getByText('오늘 오전 6시 기준')).toBeInTheDocument();
    expect(progress).toHaveTextContent(/기록글\s*채웠어요\s*1\s*\/\s*1개/);
    expect(within(progress).getByText(sentences('아직 통과 전이에요. 1일 더 인증하면 통과!'))).toBeInTheDocument();
    // E-41은 경고 카드 바닥 줄 (시각규격 16-11 ②, 흐름문구 33 W1)
    expect(within(progress).queryByText('다음 차감까지 1주 남았어요.')).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: '내 경고' })).getByText('다음 차감까지 1주 남았어요.')).toBeInTheDocument();
    // 요일 7칸 (스크린리더 문구)
    expect(within(progress).getByText('9월 29일 화요일, 기여 1회, 기록글 1개, 인증됨')).toBeInTheDocument();
  });

  it('H-01 T6: 잔디 정상이면 이번 주 카드 바닥 줄에 반영 안내 — 카드의 마지막 줄 (16-11 ②)', async () => {
    renderRoute('/', { bridge: true });
    const progress = await progressRegion();
    const note = within(progress).getByText(sentences(NOTE));
    expect(note.parentElement).toHaveClass('cardFoot');
    expect(progress.lastElementChild).toBe(note.parentElement);
  });

  it('ACC-HOME-03 · ④: 경고 1/3 + [자세히] → /warnings(M-11) · 받은 초대 2건 + [보러 가기]', async () => {
    renderRoute('/', { bridge: true });
    await progressRegion();
    const warning = screen.getByRole('region', { name: '내 경고' });
    expect(warning).toHaveTextContent(/1\s*\/\s*3회/); // 2-4: 세 화면 같은 단위
    expect(within(warning).getByText('경고 3회 중 1회')).toBeInTheDocument();
    expect(within(warning).getByRole('link', { name: WARN_MORE })).toHaveAttribute('href', '/warnings');
    expect(within(warning).queryByText('벌칙 대상')).not.toBeInTheDocument();
    // 헤더 '팀' 배지 설명(숨김, 흐름문구 18절 M9-2 ①)도 같은 글자라 본문 안에서 찾는다
    expect(within(screen.getByRole('main')).getByText('받은 초대 2건')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '보러 가기' })).toHaveAttribute('href', '/teams/invitations');
  });

  it('ACC-HOME-03: 받은 초대 0건이면 ⑤ 영역이 DOM에 없다', async () => {
    backend.on('receivedTeamInvitations', invitations(0)).on('myWarningSummary', NO_WARNINGS);
    renderRoute('/', { as: 'plain', bridge: true });
    await progressRegion();
    expect(screen.queryByText(/받은 초대/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '보러 가기' })).not.toBeInTheDocument();
    // 2-4: 경고 0도 숫자 '0 / 3회' + 게이지 + 0회 문장 (내 경고 · 프로필과 같은 모양)
    const warning = screen.getByRole('region', { name: '내 경고' });
    expect(warning).toHaveTextContent(/0\s*\/\s*3회/);
    expect(within(warning).getByText('경고 3회 중 0회')).toBeInTheDocument();
    expect(within(warning).getByText('받은 경고가 없어요. 잘하고 있어요.')).toBeInTheDocument(); // C12 세 화면 같은 문장
  });

  it('ACC-HOME-02 · Q-04 T5: 이번 주 내내 팀 없음(C) — ②③④ 없이 "팀과 함께 잔디를 심어 보세요" + [팀 만들기] [팀 참가]', async () => {
    installTeamless();
    backend.on('receivedTeamInvitations', invitations(1));
    renderRoute('/', { as: 'noteam', bridge: true });
    // 뼈대 제목도 '환영해요'라서 카드가 나온 뒤에 본다
    expect(await screen.findByText(TEAMLESS_COPY.title)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '서연님, 환영해요' })).toBeInTheDocument();
    // 흐름문구 32-3 T1 · T2 (U-C1 = A): 주간 활동 ④와 글자까지 같은 제목 · 본문, 팀 문장 → 첫 주 문장, 바닥 줄 기록글 문장 + [기록글 쓰기](37-4 L1)
    const card = screen.getByRole('region', { name: '팀 참가 안내' });
    expect(within(card).getByText('팀과 함께 잔디를 심어 보세요')).toBeInTheDocument();
    expect(Array.from(card.querySelectorAll('p')).map((p) => p.textContent)).toEqual(TEAMLESS_LINES);
    const write = within(card).getByRole('link', { name: '기록글 쓰기' });
    expect(write).toHaveAttribute('href', '/posts/new?type=devlog');
    expect(write).toHaveClass('btn', 'outline', 'xs');
    expect(card.querySelector('p a')).toBeNull();
    expect(within(card).getAllByRole('link').map((a) => a.textContent)).toEqual(['팀 만들기', '팀 참가', '기록글 쓰기']);
    // 바닥 줄은 가로 카드(.tlCard) 다음 형제 — 카드 폭 전체를 쓴다 (시각규격 23절 V-K1)
    expect(card.querySelector('.tlCard')?.nextElementSibling).toContainElement(write);
    expect(screen.getByRole('link', { name: '팀 만들기' })).toHaveAttribute('href', '/teams/new');
    expect(screen.getByRole('link', { name: '팀 참가' })).toHaveAttribute('href', '/teams/join');
    // [팀 만들기] 채운 초록 → [팀 참가] 테두리 (채움 시각규격 10-8 §1-1, 순서 흐름문구 26-8)
    expect(screen.getByRole('link', { name: '팀 만들기' })).toHaveClass('primary');
    expect(screen.getByRole('link', { name: '팀 참가' })).toHaveClass('outline');
    // 헤더 '팀' 배지 설명(숨김, 흐름문구 18절 M9-2 ①)도 같은 글자라 본문 안에서 찾는다
    expect(within(screen.getByRole('main')).getByText('받은 초대 1건')).toBeInTheDocument();
    expect(await screen.findByRole('list', { name: '최근 공지' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '이번 주 진행' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: '내 경고' })).not.toBeInTheDocument();
    expect(screen.queryByText(/인증하면 통과/)).not.toBeInTheDocument();
    expect(screen.queryByText(TEAM_LOST_COPY.title)).not.toBeInTheDocument();
    // Q-04: 팀이 없어도 이번 주가 판정 대상인지 알려고 HomeQuery를 부른다 (C에서는 받고 쓰지 않는다)
    expect(backend.calls('myWeeklyActivity')).toHaveLength(1);
  });

  it('ACC-HOME-04: 공지 — 고정 공지가 📌와 함께 맨 위, 총 3건 · [전체보기] → /notices', async () => {
    renderRoute('/', { bridge: true });
    const list = await screen.findByRole('list', { name: '최근 공지' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(3); // 서버는 4건을 줬다 — 앞 3건만
    expect(items[0]).toHaveTextContent('고정 공지');
    expect(items[0]).toHaveTextContent('잔디 인정 규칙 안내');
    expect(within(items[0] as HTMLElement).getByRole('link')).toHaveAttribute('href', '/notices/2');
    expect(items[1]).toHaveTextContent('10월 정기 모임은 10/8(목) 저녁 7시예요');
    expect(items[1]).not.toHaveTextContent('고정 공지');
    expect(items[2]).toHaveTextContent('2학기 스터디 팀 모집');
    expect(screen.getByRole('link', { name: '전체보기' })).toHaveAttribute('href', '/notices');
  });

  it('ACC-HOME-04 · 16-11 ①: [전체보기]는 글자 링크가 아니라 Button outline xs 모양의 링크 — 숨김 글자 없음(화면에 하나, 33 W4)', async () => {
    renderRoute('/', { bridge: true });
    const notices = await screen.findByRole('region', { name: '공지' });
    const all = within(notices).getByRole('link', { name: '전체보기' });
    expect(all).toHaveClass('btn', 'outline', 'xs');
    expect(all).not.toHaveAttribute('aria-label');
    expect(all.querySelector('.visually-hidden')).toBeNull();
  });

  // 배너 우선순위(이용 정지 주 → E-39 → E-32 → E-36 → E-46)는 서버가 정해 하나만 내려준다(ActivityBanner) — 화면은 그 하나를 그린다
  it('ACC-HOME-05: 잔디 미조회(GRASS_NOT_LOADED)면 E-32 배너 하나 · 면제 배너 없음 · 인증일 "—"', async () => {
    backend.on(
      'myWeeklyActivity',
      weeklyActivity(currentWeek({ banner: 'GRASS_NOT_LOADED', grassAvailable: false, grassFetchedAt: null, verifiedDays: null, passExpected: null })),
    );
    renderRoute('/', { bridge: true });
    // D1 = A (흐름문구 27-8): 본인 홈은 기준 시각 자리의 [새로고침]을 가리킨다
    expect(await screen.findByText(sentences('잔디를 불러오지 못했어요. 새로고침을 누르면 다시 불러와요.'))).toBeInTheDocument();
    expect(screen.queryByText('이번 주는 면제 주간이라 인증하지 않아도 괜찮아요.')).not.toBeInTheDocument();
    // 잔디를 못 불러오면 인증일은 서버가 비워 준다 → '—'
    expect(screen.getByRole('region', { name: '이번 주 진행' })).toHaveTextContent(/인증일\s*—/);
    expect(screen.queryByText(sentences(NOTE))).not.toBeInTheDocument(); // H-01 T6: E-32 배너가 이미 있다
  });

  // 흐름문구 42-3 (P-U1 = A, PM 판단 2026-12-22) — 주간 활동도 같다(WeeklyPage.test)
  it.each([0, 1])('42 L1 · L2: 잔디를 모르는 주(인증일 null)는 결론 없이 배너만 — 기록글 %i개', async (recordCount) => {
    backend.on(
      'myWeeklyActivity',
      weeklyActivity(currentWeek({ banner: 'GRASS_NOT_LOADED', grassAvailable: false, grassFetchedAt: null, verifiedDays: null, passExpected: null, recordCount })),
    );
    renderRoute('/', { bridge: true });
    const progress = await progressRegion();
    expect(screen.getByText(sentences('잔디를 불러오지 못했어요. 새로고침을 누르면 다시 불러와요.'))).toBeInTheDocument();
    expect(progress.querySelector('.concl')).toBeNull();
    expect(screen.queryByText(/아직 통과 전이에요|더 인증|월요일 오전 판정에서 확정돼요/)).not.toBeInTheDocument();
    expect(progress).toHaveTextContent(/인증일\s*—/);
    // 기록글 1개는 잔디와 상관없이 필요하다 — 0개면 [기록글 쓰기]는 그대로
    const write = within(progress).queryByRole('link', { name: '기록글 쓰기' });
    if (recordCount === 0) expect(write).toHaveAttribute('href', '/posts/new?type=devlog');
    else expect(write).not.toBeInTheDocument();
  });

  it('42 L3 · 37-9 K10: 잔디가 정상인 0일은 지금처럼 결론을 쓴다 · [기록글 쓰기] → 개발일지', async () => {
    backend.on('myWeeklyActivity', weeklyActivity(currentWeek({ verifiedDays: 0, recordCount: 0 })));
    renderRoute('/', { bridge: true });
    const progress = await progressRegion();
    expect(within(progress).getByText(sentences('아직 통과 전이에요. 3일 더 인증하고 기록글 1개를 쓰면 통과!'))).toBeInTheDocument();
    expect(within(progress).getByRole('link', { name: '기록글 쓰기' })).toHaveAttribute('href', '/posts/new?type=devlog');
  });

  // 흐름문구 33 W9 = A(PM 판단 P-H1, 2026-12-14): 홈은 면제 주 결론 문장을 빼고 배너만 — 첫 주(결론 없이 배너만)와 같은 규칙.
  // 주간 활동 '이번 주 판정' 카드의 결론은 그대로다(WeeklyPage.test)
  it('ACC-HOME-05 · W9: 면제 주간만이면 E-46 배너만 — ② 결론 "이번 주는 면제예요." 없음', async () => {
    backend.on('myWeeklyActivity', weeklyActivity(currentWeek({ banner: 'EXEMPTION_WEEK' })));
    renderRoute('/', { bridge: true });
    expect(await screen.findByText('이번 주는 면제 주간이라 인증하지 않아도 괜찮아요.')).toBeInTheDocument();
    expect(screen.queryByText('이번 주는 면제 주간이에요.')).not.toBeInTheDocument();
    const progress = screen.getByRole('region', { name: '이번 주 진행' });
    expect(within(progress).queryByText(/면제예요/)).not.toBeInTheDocument();
    expect(screen.queryByText('이번 주는 면제예요.')).not.toBeInTheDocument();
  });

  it('ACC-HOME-06: 경고 3 — ④에 빨간 "벌칙 대상" 배지 + E-40 (배너가 아니다)', async () => {
    backend.on('receivedTeamInvitations', invitations(0)).on('myWarningSummary', PENALTY_WARNINGS);
    renderRoute('/', { as: 'penalty', bridge: true });
    await progressRegion();
    const warning = screen.getByRole('region', { name: '내 경고' });
    expect(warning).toHaveTextContent(/3\s*\/\s*3/);
    expect(within(warning).getByText('벌칙 대상')).toBeInTheDocument();
    expect(within(warning).getByText(sentences(E40))).toBeInTheDocument();
    expect(screen.getAllByText(sentences(E40))).toHaveLength(1);
  });

  it('E-39 [설정 방법]은 잔디 인정 규칙 공지로 간다 — 고정 공지가 둘이고 저작권 공지가 목록에서 먼저여도', async () => {
    backend.on('myWeeklyActivity', weeklyActivity(currentWeek({ banner: 'CONTRIBUTIONS_HIDDEN' }))).on('notices', noticePage([COPYRIGHT_NOTICE, ...NOTICES]));
    renderRoute('/', { bridge: true });
    await progressRegion();
    expect(screen.getByRole('link', { name: '설정 방법' })).toHaveAttribute('href', '/notices/2');
  });

  it('잔디 규칙 공지 번호만 못 받으면 홈은 그대로고 [설정 방법]은 공지 목록으로 간다', async () => {
    backend.on('myWeeklyActivity', weeklyActivity(currentWeek({ banner: 'CONTRIBUTIONS_HIDDEN' }))).on('systemNotice', () => {
      throw backendError('INTERNAL_ERROR');
    });
    renderRoute('/', { bridge: true });
    await progressRegion();
    expect(screen.getByRole('link', { name: '설정 방법' })).toHaveAttribute('href', '/notices');
  });

  it('공지만 실패하면 그 영역만 [다시 시도] — 화면 전체를 비우지 않는다 (팀 미소속)', async () => {
    let fail = true;
    installTeamless();
    backend.on('notices', () => {
      if (fail) throw backendError('INTERNAL_ERROR');
      return noticePage();
    });
    const { user } = renderRoute('/', { as: 'noteam', bridge: true });
    const notices = await screen.findByRole('region', { name: '공지' });
    expect(await within(notices).findByText('공지를 불러오지 못했어요.')).toBeInTheDocument();
    expect(screen.getByText('팀과 함께 잔디를 심어 보세요')).toBeInTheDocument();
    fail = false;
    await user.click(within(notices).getByRole('button', { name: '다시 시도' }));
    expect(await within(notices).findByRole('list', { name: '최근 공지' })).toBeInTheDocument();
  });

  it('E-52: 홈 조회가 실패하면 본문을 서버 오류로 바꾸고 [다시 시도]로 되살린다', async () => {
    let fail = true;
    backend.on('myWarningSummary', () => {
      if (fail) {
        fail = false;
        throw backendError('INTERNAL_ERROR');
      }
      return MEMBER_WARNINGS;
    });
    const { user } = renderRoute('/', { bridge: true });
    expect(await screen.findByRole('heading', { name: '잠시 문제가 생겼어요.' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await progressRegion()).toBeInTheDocument();
  });

  it('④ 판정 보류 중(서버 onHold): "경고 없음" 대신 "확인 중" + 안내', async () => {
    backend.on('myWarningSummary', { onHold: true, holdWeeks: ['2026-09-21'], warningCount: null, streak: null, penaltyTarget: null, penaltyReachedWeek: null });
    renderRoute('/', { bridge: true });
    await progressRegion();
    const warning = screen.getByRole('region', { name: '내 경고' });
    expect(within(warning).getByText('확인 중')).toBeInTheDocument();
    expect(within(warning).getByText(sentences('판정을 확인하는 중이에요. 확인이 끝나면 경고 수를 보여 드려요.'))).toBeInTheDocument();
    expect(within(warning).queryByText('받은 경고가 없어요. 잘하고 있어요.')).not.toBeInTheDocument();
  });
});

// Q-04 주 중간에 마지막 팀을 잃은 회원 (디자인_흐름문구 19절). 서연: 이번 주 inTeam=true(그 주에 하루라도 소속) · myTeams 0개
describe('CM-01 홈 — Q-04 팀 잃음(B)', () => {
  const BODY1 = '이번 주는 팀에 있었던 주라 월요일에 판정해요.';
  const BODY2 = '다음 주에도 팀이 없으면 판정하지 않아요.';
  const BODY3 = '팀에 다시 참가하면 그 주부터 판정해요.';

  async function teamLostCard() {
    await progressRegion();
    const card = screen.getByRole('region', { name: '팀 참가 안내' });
    expect(within(card).getByText('지금 소속된 팀이 없어요')).toBeInTheDocument();
    return card;
  }

  it('T1: live NOT_YET — 팀 있음 인사 · ②③④ 그대로 + ⑥ 아래 · ⑦ 위 팀 잃음 카드(본문 1 · 2 · 3 + [팀 만들기] [팀 참가])', async () => {
    installTeamLost();
    renderRoute('/', { as: 'noteam', bridge: true });
    const card = await teamLostCard();
    expect(screen.getByRole('heading', { level: 1, name: '서연님, 이번 주도 잔디 심어볼까요' })).toBeInTheDocument();
    const progress = screen.getByRole('region', { name: '이번 주 진행' });
    expect(within(progress).getByText(sentences('아직 통과 전이에요. 1일 더 인증하면 통과!'))).toBeInTheDocument();
    expect(screen.getByRole('region', { name: '내 경고' })).toBeInTheDocument();
    expect(within(card).getByText(BODY1)).toBeInTheDocument();
    expect(within(card).getByText(BODY2)).toBeInTheDocument();
    expect(within(card).getByText(BODY3)).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: '팀 만들기' })).toHaveAttribute('href', '/teams/new');
    expect(within(card).getByRole('link', { name: '팀 참가' })).toHaveAttribute('href', '/teams/join');
    // [팀 만들기] 채운 초록 → [팀 참가] 테두리 (채움 시각규격 10-8 §1-1, 순서 흐름문구 26-8)
    expect(within(card).getAllByRole('link').map((a) => a.textContent)).toEqual(['팀 만들기', '팀 참가']);
    expect(within(card).getByRole('link', { name: '팀 만들기' })).toHaveClass('primary');
    expect(within(card).getByRole('link', { name: '팀 참가' })).toHaveClass('outline');
    // [기록글 쓰기]는 팀 잃음 카드에 넣지 않는다 (③ 아래 버튼이 맡는다)
    expect(within(card).queryByRole('link', { name: '기록글 쓰기' })).not.toBeInTheDocument();
    expect(screen.queryByText(TEAMLESS_COPY.title)).not.toBeInTheDocument();
    // 자리: 이번 주 진행 뒤 · 공지 앞
    const notices = await screen.findByRole('region', { name: '공지' });
    expect(progress.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.compareDocumentPosition(notices) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('T2: live CONDITION_MET — 본문 1 있음 · ③ 진행 안내 그대로', async () => {
    installTeamLost(currentWeek({ passExpected: true, verifiedDays: 3 }));
    renderRoute('/', { as: 'noteam', bridge: true });
    const card = await teamLostCard();
    expect(within(card).getByText(BODY1)).toBeInTheDocument();
    expect(screen.getByText(sentences('이번 주 조건을 채웠어요. 월요일 판정에서 확정돼요.'))).toBeInTheDocument();
  });

  it('T3: live EXCLUDED/FIRST_WEEK — ② 있음 · E-36 배너 · 본문 1 · 3 없음(사용자 결정 2026-12-10) · 본문 2 있음', async () => {
    installTeamLost(currentWeek({ banner: 'FIRST_WEEK', passExpected: null }));
    renderRoute('/', { as: 'noteam', bridge: true });
    const card = await teamLostCard();
    expect(screen.getByText('처음 팀에 들어간 주라 이번 주는 인증하지 않아도 괜찮아요.')).toBeInTheDocument();
    expect(within(card).queryByText(BODY1)).not.toBeInTheDocument();
    expect(within(card).getByText(BODY2)).toBeInTheDocument();
    expect(within(card).queryByText(BODY3)).not.toBeInTheDocument();
    expect(within(card).getByRole('link', { name: '팀 참가' })).toBeInTheDocument();
  });

  it('T4: live EXEMPT — E-46 배너 · 본문 1 · 3 없음 · 본문 2 있음', async () => {
    installTeamLost(currentWeek({ banner: 'EXEMPTION_WEEK' }));
    renderRoute('/', { as: 'noteam', bridge: true });
    const card = await teamLostCard();
    expect(screen.getByText('이번 주는 면제 주간이라 인증하지 않아도 괜찮아요.')).toBeInTheDocument();
    expect(within(card).queryByText(BODY1)).not.toBeInTheDocument();
    expect(within(card).getByText(BODY2)).toBeInTheDocument();
    expect(within(card).queryByText(BODY3)).not.toBeInTheDocument();
  });

  it('M15-3: 이용 정지가 있던 주에 마지막 팀을 잃음 — 정지 배너 · 본문 1 · 3 없음 · 본문 2 · 두 버튼 (흐름문구 40-7)', async () => {
    installTeamLost(currentWeek({ banner: 'SUSPENDED_WEEK' }));
    renderRoute('/', { as: 'noteam', bridge: true });
    const card = await teamLostCard();
    expect(screen.getByText('이번 주는 이용 정지가 있던 주라 인증하지 않아도 괜찮아요.')).toBeInTheDocument();
    expect(within(card).queryByText(BODY1)).not.toBeInTheDocument();
    expect(within(card).getByText(BODY2)).toBeInTheDocument();
    expect(within(card).queryByText(BODY3)).not.toBeInTheDocument();
    expect(within(card).getAllByRole('link').map((a) => a.textContent)).toEqual(['팀 만들기', '팀 참가']);
  });

  it('T6: 팀 있음인데 이번 주 NO_TEAM(D, 참가 전 캐시) — 팀 있음 모양으로 그리고 myWeek를 한 번 다시 받는다', async () => {
    let first = true;
    backend.on('myWeeklyActivity', () => {
      if (first) {
        first = false;
        return currentWeek({ inTeam: false, passExpected: null });
      }
      return currentWeek();
    });
    renderRoute('/', { bridge: true });
    const progress = await progressRegion();
    expect(screen.getByRole('heading', { level: 1, name: '한동관님, 이번 주도 잔디 심어볼까요' })).toBeInTheDocument();
    expect(await within(progress).findByText(sentences('아직 통과 전이에요. 1일 더 인증하면 통과!'))).toBeInTheDocument();
    expect(backend.calls('myWeeklyActivity')).toHaveLength(2);
    expect(screen.queryByText(TEAMLESS_COPY.title)).not.toBeInTheDocument();
    expect(screen.queryByText(TEAM_LOST_COPY.title)).not.toBeInTheDocument();
  });

  it('T7: 팀 없음 · HomeQuery 실패 — 오류 + [다시 시도], 팀 없음 카드로 대신하지 않는다', async () => {
    installTeamLost();
    backend.on('myWeeklyActivity', () => {
      throw backendError('INTERNAL_ERROR');
    });
    renderRoute('/', { as: 'noteam', bridge: true });
    // 서버 오류 화면 제목 (front-a 2-6에서 제목 · 보조 문장이 나뉘어도 맞게 앞부분으로 본다)
    expect(await screen.findByRole('heading', { name: /^잠시 문제가 생겼어요/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument();
    expect(screen.queryByText(TEAMLESS_COPY.title)).not.toBeInTheDocument();
    expect(screen.queryByText(TEAM_LOST_COPY.title)).not.toBeInTheDocument();
  });
});

// 시각규격 16-11 B안(사용자 결정 2026-12-14): 카드 2개 2 : 1 · 결론 맨 위 · 머리 오른쪽 묶음 · 바닥 줄 · '더 보기' 버튼 outline xs.
// 배치 숫자(폭별 격자 · 높이 · 바닥 선 y)는 jsdom이 재지 않는다 — 개발 서버 실측(1280 · 960 · 375)으로 따로 본다
describe('CM-01 홈 — B안 배치 (시각규격 16-11)', () => {
  it('H8 · 2항: 이번 주 · 내 경고는 카드 둘, 머리 = 제목 + 기간 · 오른쪽 기준 시각 + [새로고침], 결론이 숫자보다 위 · 문장 단위', async () => {
    renderRoute('/', { bridge: true });
    const progress = await progressRegion();
    const warning = screen.getByRole('region', { name: '내 경고' });
    expect(progress).toHaveAttribute('data-card');
    expect(warning).toHaveAttribute('data-card');
    // 위 묶음: 이번 주 카드 | 오른쪽 단(경고 카드 → 초대)
    const top = progress.parentElement!;
    expect(top).toHaveClass('top');
    expect(top.lastElementChild).toHaveClass('side');
    expect(top.lastElementChild).toContainElement(warning);
    // 머리
    const head = within(progress).getByRole('heading', { level: 2, name: '이번 주 진행' }).parentElement!;
    expect(head).toHaveClass('head');
    expect(within(head).getByText('9/28 ~ 10/4')).toBeInTheDocument();
    expect(within(head).getByText('오늘 오전 6시 기준')).toBeInTheDocument();
    expect(within(head).getByRole('button', { name: /^새로고침/ })).toHaveClass('btn', 'outline', 'xs');
    // 결론: 머리 바로 다음, 문장마다 .sent
    const concl = head.nextElementSibling!;
    expect(concl).toHaveClass('concl');
    expect(Array.from(concl.querySelectorAll('.sent')).map((x) => x.textContent)).toEqual(['아직 통과 전이에요.', '1일 더 인증하면 통과!']);
    const stats = progress.querySelector('.stats')!;
    expect(stats).toHaveTextContent(/^인증일/);
    expect(concl.compareDocumentPosition(stats) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // 범례 네 개 — '남은 날'은 뺀다(16-11 ⑥). 오늘 뒤 점선 칸은 그대로
    expect(within(progress).queryByText('남은 날')).not.toBeInTheDocument();
    for (const t of ['잔디(진할수록 기여 많음)', '기록글', '인증일', '오늘']) expect(progress.querySelector('.weekStrip')).toHaveTextContent(t);
    expect(progress.querySelectorAll('.sq.future')).toHaveLength(3);
    // 반영 안내도 문장 단위
    expect(Array.from(within(progress).getByText(sentences(NOTE)).children).map((x) => x.textContent)).toEqual([
      '오늘 GitHub 기여는 보통 몇 분이면 보여요.',
      'GitHub에서 늦을 때도 있어요.',
      '기록글은 바로 반영돼요.',
    ]);
  });

  it('H9 · H11 · 1항: 내 경고 [자세히]는 머리 오른쪽 outline xs 링크 — 이름은 숨김 글자로 구분, aria-label 없음, [새로고침]과 같은 크기', async () => {
    renderRoute('/', { bridge: true });
    const progress = await progressRegion();
    const warning = screen.getByRole('region', { name: '내 경고' });
    const more = within(warning).getByRole('link', { name: WARN_MORE });
    expect(more).toHaveAttribute('href', '/warnings');
    expect(more).toHaveClass('btn', 'outline', 'xs');
    expect(more).not.toHaveAttribute('aria-label');
    // 보이는 글자는 '자세히' 그대로, 숨김 글자는 그 뒤
    expect(more.firstChild?.textContent).toBe('자세히');
    expect(within(more).getByText(', 내 경고')).toHaveClass('visually-hidden');
    // 링크다(다른 화면으로 간다) — 버튼이 아니다
    expect(within(warning).queryByRole('button', { name: /자세히/ })).not.toBeInTheDocument();
    // 같은 머리 줄: 제목 '내 경고'와 형제 묶음
    const head = within(warning).getByRole('heading', { level: 2, name: '내 경고' }).parentElement!;
    expect(head).toHaveClass('head');
    expect(head).toContainElement(more);
    // [새로고침]과 크기 클래스가 같다
    const refresh = within(progress).getByRole('button', { name: /^새로고침/ });
    expect(['btn', 'outline', 'xs'].every((c) => refresh.classList.contains(c) && more.classList.contains(c))).toBe(true);
  });

  it('16-11 ②: 경고 카드 = 머리 → 숫자 · 게이지 → 바닥 줄(다음 차감 문장). 초대는 경고 카드 아래 같은 단', async () => {
    renderRoute('/', { bridge: true });
    await progressRegion();
    const warning = screen.getByRole('region', { name: '내 경고' });
    expect(warning).toHaveClass('warnCard');
    const foot = within(warning).getByText(sentences('다음 차감까지 1주 남았어요.')).parentElement!;
    expect(foot).toHaveClass('cardFoot');
    expect(warning.lastElementChild).toBe(foot);
    const side = warning.parentElement!;
    expect(side).toHaveClass('side');
    expect(side).not.toHaveClass('sideSolo');
    expect(warning.nextElementSibling).toHaveTextContent('받은 초대 2건');
  });

  it('16-11 ④ Q1: 초대가 없으면 오른쪽 단은 경고 카드 혼자(sideSolo) — 경고 0이면 차감 문장 · 바닥 줄도 없다', async () => {
    backend.on('receivedTeamInvitations', invitations(0)).on('myWarningSummary', NO_WARNINGS);
    renderRoute('/', { as: 'plain', bridge: true });
    await progressRegion();
    const warning = screen.getByRole('region', { name: '내 경고' });
    const side = warning.parentElement!;
    expect(side).toHaveClass('side', 'sideSolo');
    expect(side.children).toHaveLength(1);
    expect(warning.querySelector('.cardFoot')).toBeNull();
    expect(screen.queryByText(/다음 차감까지/)).not.toBeInTheDocument();
  });

  it('16-2 P7: 배너는 인사 바로 아래 · 위 묶음 위 — 면제 주는 배너만(W9) · 첫 주도 배너만', async () => {
    backend.on('myWeeklyActivity', weeklyActivity(currentWeek({ banner: 'EXEMPTION_WEEK' })));
    renderRoute('/', { bridge: true });
    const banner = (await screen.findByText('이번 주는 면제 주간이라 인증하지 않아도 괜찮아요.')).closest('.banner')!;
    const title = screen.getByRole('heading', { level: 1 });
    const progress = screen.getByRole('region', { name: '이번 주 진행' });
    expect(title.compareDocumentPosition(banner) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(banner.nextElementSibling).toHaveClass('top');
    expect(banner.nextElementSibling).toContainElement(progress);
    expect(progress.querySelector('.concl')).toBeNull();
  });

  it('16-2 P7: 첫 주 배너도 같은 자리 · 결론 없음', async () => {
    backend.on('myWeeklyActivity', weeklyActivity(currentWeek({ banner: 'FIRST_WEEK', passExpected: null })));
    renderRoute('/', { bridge: true });
    const banner = (await screen.findByText('처음 팀에 들어간 주라 이번 주는 인증하지 않아도 괜찮아요.')).closest('.banner')!;
    expect(banner.nextElementSibling).toHaveClass('top');
    expect(screen.getByRole('region', { name: '이번 주 진행' }).querySelector('.concl')).toBeNull();
  });

  // 흐름문구 40-7 · 40-13 M15: 판정하지 않는 주라 passExpected 값과 상관없이 배너만
  it.each([true, false, null])('M15: 이용 정지가 있던 주 — 첫 주와 같은 자리 배너 하나 · 결론 없음 (passExpected %s)', async (passExpected) => {
    backend.on('myWeeklyActivity', weeklyActivity(currentWeek({ banner: 'SUSPENDED_WEEK', passExpected })));
    renderRoute('/', { bridge: true });
    const banner = (await screen.findByText('이번 주는 이용 정지가 있던 주라 인증하지 않아도 괜찮아요.')).closest('.banner')!;
    expect(banner.nextElementSibling).toHaveClass('top');
    expect(document.querySelectorAll('.banner')).toHaveLength(1);
    const progress = screen.getByRole('region', { name: '이번 주 진행' });
    expect(progress.querySelector('.concl')).toBeNull();
    expect(screen.queryByText(/이번 주 조건을 채웠어요|아직 통과 전이에요|이번 주는 면제/)).not.toBeInTheDocument();
    expect(within(progress).queryByRole('link', { name: '기록글 쓰기' })).not.toBeInTheDocument();
    // 숫자 · 7칸은 그대로
    expect(progress).toHaveTextContent(/인증일\s*2\s*\/\s*3일/);
    expect(progress).toHaveTextContent(/기록글.*1\s*\/\s*1개/);
    expect(progress.querySelector('.weekStrip')).not.toBeNull();
  });

  it('M15-2: 이용 정지 주 + 잔디 못 불러옴 → 정지 배너만, 인증일 "—"', async () => {
    backend.on('myWeeklyActivity', weeklyActivity(currentWeek({ banner: 'SUSPENDED_WEEK', grassAvailable: false, grassFetchedAt: null, verifiedDays: null, passExpected: null })));
    renderRoute('/', { bridge: true });
    expect(await screen.findByText('이번 주는 이용 정지가 있던 주라 인증하지 않아도 괜찮아요.')).toBeInTheDocument();
    expect(screen.queryByText(/잔디를 불러오지 못했어요/)).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: '이번 주 진행' })).toHaveTextContent(/인증일\s*—/);
  });

  it('M15-2: 첫 주 + 잔디 못 불러옴은 지금처럼 잔디 배너', async () => {
    backend.on('myWeeklyActivity', weeklyActivity(currentWeek({ banner: 'FIRST_WEEK', grassAvailable: false, grassFetchedAt: null, verifiedDays: null, passExpected: null })));
    renderRoute('/', { bridge: true });
    expect(await screen.findByText(sentences('잔디를 불러오지 못했어요. 새로고침을 누르면 다시 불러와요.'))).toBeInTheDocument();
    expect(screen.queryByText('처음 팀에 들어간 주라 이번 주는 인증하지 않아도 괜찮아요.')).not.toBeInTheDocument();
  });

  it('M15-4: 이용 정지 주 + 이번 주 내내 팀 없음 → 팀이 없을 때 화면, 정지 배너 없음', async () => {
    installTeamless();
    backend.on('myWeeklyActivity', weeklyActivity(currentWeek({ inTeam: false, banner: 'SUSPENDED_WEEK', passExpected: null })));
    renderRoute('/', { as: 'noteam', bridge: true });
    expect(await screen.findByText(TEAMLESS_COPY.title)).toBeInTheDocument();
    expect(screen.queryByText(/이용 정지/)).not.toBeInTheDocument();
  });

  it('16-11 ④ (나): 팀 없음 안내는 가로 카드 — 아이콘 · 글 · 버튼 한 줄, 가운데 정렬 빈 상태가 아니다 · 초대는 그 아래', async () => {
    installTeamless();
    backend.on('receivedTeamInvitations', invitations(1));
    renderRoute('/', { as: 'noteam', bridge: true });
    const card = await screen.findByRole('region', { name: '팀 참가 안내' });
    expect(card).toHaveAttribute('data-card');
    expect(card.querySelector('.empty')).toBeNull();
    const row = card.firstElementChild!;
    expect(row).toHaveClass('tlCard');
    expect(Array.from(row.children).map((c) => c.className)).toEqual(['tlIcon', 'tlText', 'tlActions']);
    expect(row.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    // 글자는 TEAMLESS_COPY 그대로 (32절 U-C1 = A)
    expect(within(row.children[1] as HTMLElement).getByText(TEAMLESS_COPY.title)).toHaveClass('tlTitle');
    expect(within(row.children[2] as HTMLElement).getAllByRole('link').map((a) => a.textContent)).toEqual(['팀 만들기', '팀 참가']);
    // 초대 띠는 안내 카드 바로 아래
    expect(card.parentElement!.nextElementSibling).toHaveTextContent('받은 초대 1건');
  });

  it('팀 잃음(B): 팀 잃음 카드는 위 묶음 바로 아래 · 공지 위 — 지금 모양(가운데 빈 상태) 그대로', async () => {
    installTeamLost();
    renderRoute('/', { as: 'noteam', bridge: true });
    const progress = await progressRegion();
    const lost = screen.getByRole('region', { name: '팀 참가 안내' });
    expect(progress.parentElement!.nextElementSibling).toContainElement(lost);
    expect(lost.querySelector('.empty')).not.toBeNull();
  });
});
