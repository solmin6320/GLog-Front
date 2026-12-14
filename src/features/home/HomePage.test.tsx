import { screen, within } from '@testing-library/react';
import { backend, backendError } from '@/test/backend';
import { currentWeek, MEMBER_WARNINGS, NO_WARNINGS, PENALTY_WARNINGS, weeklyActivity } from '@/test/fixtures/activity';
import { installHome, installTeamless, installTeamLost, invitations, noticePage } from '@/test/fixtures/home';
import { TEAMLESS_COPY } from '@/features/teams/components/Teamless';
import { TEAM_LOST_COPY } from '@/features/teams/lib';
import { renderRoute } from '@/test/render';

// CM-01 홈 (화면설계서 5-1-3 · 목업 W-02). 기준 시각: TEST_NOW 2026-10-01(목) 10:00 KST · 이번 주 9/28 ~ 10/4

const NOTE = '오늘 GitHub 기여는 늦어도 내일 아침에 반영돼요. 기록글은 바로 반영돼요.';
const E40 = '벌칙을 이행해야 경고가 사라져요. 지금은 차감되지 않아요.';
/** 팀 없음 안내 제목 · 본문 (흐름문구 32 U-C1 = A) — WeeklyPage.test T9와 같은 글자(32-3 T1) */
const TEAMLESS_LINES = [
  '팀과 함께 잔디를 심어 보세요',
  '팀에 들어가면 팀원과 서로의 이번 주 활동을 볼 수 있어요.',
  '처음 팀에 들어간 주는 판정하지 않아요.',
  '기록글은 지금도 쓸 수 있어요. 기록글 쓰기',
];

async function progressRegion() {
  return screen.findByRole('region', { name: '이번 주 진행' });
}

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
    expect(within(progress).getByText('아직 통과 전이에요. 1일 더 인증하면 통과!')).toBeInTheDocument();
    expect(within(progress).getByText('다음 차감까지 1주 남았어요.')).toBeInTheDocument();
    // 요일 7칸 (스크린리더 문구)
    expect(within(progress).getByText('9월 29일 화요일, 기여 1회, 기록글 1개, 인증됨')).toBeInTheDocument();
  });

  it('H-01 T6: 잔디 정상이면 진행 안내 바로 아래 반영 안내 한 줄', async () => {
    renderRoute('/', { bridge: true });
    const progress = await progressRegion();
    expect(within(progress).getByText(NOTE).previousElementSibling).toHaveTextContent('아직 통과 전이에요. 1일 더 인증하면 통과!');
  });

  it('ACC-HOME-03 · ④: 경고 1/3 + [자세히] → /warnings(M-11) · 받은 초대 2건 + [보러 가기]', async () => {
    renderRoute('/', { bridge: true });
    await progressRegion();
    const warning = screen.getByRole('region', { name: '내 경고' });
    expect(warning).toHaveTextContent(/1\s*\/\s*3회/); // 2-4: 세 화면 같은 단위
    expect(within(warning).getByText('경고 3회 중 1회')).toBeInTheDocument();
    expect(within(warning).getByRole('link', { name: '자세히' })).toHaveAttribute('href', '/warnings');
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
    // 흐름문구 32-3 T1 · T2 (U-C1 = A): 주간 활동 ④와 글자까지 같은 제목 · 본문, 팀 문장 → 첫 주 문장 → 기록글 문장 + [기록글 쓰기]
    const card = screen.getByRole('region', { name: '팀 참가 안내' });
    expect(within(card).getByText('팀과 함께 잔디를 심어 보세요')).toBeInTheDocument();
    expect(Array.from(card.querySelectorAll('p')).map((p) => p.textContent)).toEqual(TEAMLESS_LINES);
    expect(within(card).getByRole('link', { name: '기록글 쓰기' })).toHaveAttribute('href', '/posts/new');
    expect(within(card).getAllByRole('link').map((a) => a.textContent)).toEqual(['기록글 쓰기', '팀 만들기', '팀 참가']);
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

  // 배너 우선순위(E-39 → E-32 → E-36 → E-46)는 서버가 정해 하나만 내려준다(ActivityBanner) — 화면은 그 하나를 그린다
  it('ACC-HOME-05: 잔디 미조회(GRASS_NOT_LOADED)면 E-32 배너 하나 · 면제 배너 없음 · 인증일 "—"', async () => {
    backend.on(
      'myWeeklyActivity',
      weeklyActivity(currentWeek({ banner: 'GRASS_NOT_LOADED', grassAvailable: false, grassFetchedAt: null, verifiedDays: null, passExpected: null })),
    );
    renderRoute('/', { bridge: true });
    // D1 = A (흐름문구 27-8): 본인 홈은 기준 시각 자리의 [새로고침]을 가리킨다
    expect(await screen.findByText('잔디를 불러오지 못했어요. 새로고침을 누르면 다시 불러와요.')).toBeInTheDocument();
    expect(screen.queryByText('이번 주는 면제 주간이라 인증하지 않아도 괜찮아요.')).not.toBeInTheDocument();
    // 잔디를 못 불러오면 인증일은 서버가 비워 준다 → '—'
    expect(screen.getByRole('region', { name: '이번 주 진행' })).toHaveTextContent(/인증일\s*—/);
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument(); // H-01 T6: E-32 배너가 이미 있다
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
    expect(within(warning).getByText(E40)).toBeInTheDocument();
    expect(screen.getAllByText(E40)).toHaveLength(1);
  });

  // bridge의 HomeQuery도 잔디 규칙 공지 id를 위해 notices를 묻지만, 그 실패는 홈 전체 실패로 만들지 않는다 → 공지 영역만 바뀐다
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
    expect(within(warning).getByText('판정을 확인하는 중이에요. 확인이 끝나면 경고 수를 보여 드려요.')).toBeInTheDocument();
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
    expect(within(progress).getByText('아직 통과 전이에요. 1일 더 인증하면 통과!')).toBeInTheDocument();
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
    // 기록글 쓰기 글자 링크는 카드에 넣지 않는다 (③ 아래 버튼이 맡는다)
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
    expect(screen.getByText('이번 주 조건을 채웠어요. 월요일 판정에서 확정돼요.')).toBeInTheDocument();
  });

  it('T3: live EXCLUDED/FIRST_WEEK — ② 있음 · E-36 배너 · 본문 1 · 3 없음(사용자 결정 2026-12-10) · 본문 2 있음', async () => {
    installTeamLost(currentWeek({ banner: 'FIRST_WEEK', passExpected: null }));
    renderRoute('/', { as: 'noteam', bridge: true });
    const card = await teamLostCard();
    expect(screen.getByText('이번 주는 첫 주라 인증하지 않아도 괜찮아요.')).toBeInTheDocument();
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
    expect(await within(progress).findByText('아직 통과 전이에요. 1일 더 인증하면 통과!')).toBeInTheDocument();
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
