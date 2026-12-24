/**
 * 잔디 [새로고침] (흐름문구 27-10 R6~R12 · 시각규격 14절 7항). 홈 CM-01 ② · 내 프로필 PR-01 ④.
 * bridge 전송 → 가짜 백엔드(refreshMyGrass · 백엔드 #115 · #117 모양). 기준 시각: TEST_NOW 2026-10-01(목) 10:00 KST
 */
import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import type { HomeQueryQuery } from '@/gql/graphql';
import { WeekProgress } from '@/features/home/components/HomeSections';
import { useSession } from '@/session';
import { backend, backendError, grassTooSoon } from '@/test/backend';
import { currentWeek, weeklyActivity } from '@/test/fixtures/activity';
import { installHome, installTeamless } from '@/test/fixtures/home';
import { installProfiles, profiles, type ProfileFx } from '@/test/fixtures/profile';
import { renderRoute, renderWithProviders } from '@/test/render';
import { server } from '@/test/server';

/** 화면 읽기 이름 '새로고침, 잔디를 다시 불러와요'. jsdom은 숨김 span 앞에 공백을 하나 넣어 계산한다(ExternalLinkButton.test와 같은 처리) */
const NAME = /^새로고침 ?, 잔디를 다시 불러와요$/;
const SUCCESS = '잔디를 다시 불러왔어요.';
const INTERVAL = '잔디는 10분에 한 번 새로고침할 수 있어요.';
const JUDGMENT = '월요일 판정이 끝나기 전에는 잔디를 새로고침할 수 없어요.';
const QUOTA = '지금은 잔디를 불러오는 사람이 많아요.';
const FETCH_FAILED = 'GitHub 잔디를 불러오지 못했어요. 10분 뒤에 다시 눌러 주세요.';
const IDENTITY = 'GitHub 아이디가 바뀌었어요. 다시 로그인하면 잔디가 연결돼요.';

const REFRESHED = { fetchedAt: '2026-10-01T09:59:00', nextAvailableAt: '2026-10-01T10:09:00' };
const refreshButton = () => screen.getByRole('button', { name: NAME });
/** 토스트 한 줄의 종류(success · error · info) — Toast가 바깥 div에 data-tone을 단다 */
const toastTone = async (text: string) => (await screen.findByText(text, { selector: '[data-tone] > span' })).parentElement?.getAttribute('data-tone');
const tick = () => new Promise((r) => setTimeout(r, 60));

let all: Record<string, ProfileFx>;
beforeEach(() => {
  installHome();
  all = installProfiles(profiles());
  backend.on('refreshMyGrass', REFRESHED);
});

describe('보이는 자리 · 조건 (27-2 · 14절 7항 · R11)', () => {
  // 홈 자리는 '인증일 아래' → '카드 머리 오른쪽'(시각규격 16-11 ⑥, 사용자 결정 2026-12-14 — 프로필과 같은 자리)
  it('홈: 버튼이 이번 주 카드 머리 오른쪽, 기준 시각 글자 바로 뒤에 있다 · 숫자 칸에는 없다', async () => {
    renderRoute('/');
    const progress = await screen.findByRole('region', { name: '이번 주 진행' });
    const asOf = within(progress).getByText('오늘 오전 6시 기준');
    const button = within(progress).getByRole('button', { name: NAME });
    // 기준 시각 → 버튼 한 묶음, 그 묶음은 제목과 같은 머리 줄
    expect(asOf.nextElementSibling).toContainElement(button);
    const head = asOf.parentElement!.parentElement!;
    expect(within(head).getByRole('heading', { name: '이번 주 진행' })).toBeInTheDocument();
    expect(head).not.toHaveTextContent(/인증일|기록글/);
    expect(button).toHaveClass('outline', 'xs');
    expect(button).not.toHaveAttribute('aria-label');
    expect(within(button).getByText('새로고침')).toBeInTheDocument();
  });

  it('홈 기준 시각 없음(V7): 버튼은 그 자리에 혼자 있다', async () => {
    backend.on('myWeeklyActivity', weeklyActivity(currentWeek({ grassFetchedAt: null })));
    renderRoute('/');
    const progress = await screen.findByRole('region', { name: '이번 주 진행' });
    expect(within(progress).queryByText(/기준$/)).not.toBeInTheDocument();
    expect(within(progress).getByRole('button', { name: NAME })).toBeInTheDocument();
  });

  it('홈 잔디 못 불러옴(FAILED): 버튼이 같은 자리 · E-32 배너는 새로고침을 가리킨다 (D1 = A)', async () => {
    backend.on('myWeeklyActivity', weeklyActivity(currentWeek({ banner: 'GRASS_NOT_LOADED', grassAvailable: false, grassFetchedAt: null, verifiedDays: null })));
    renderRoute('/');
    const progress = await screen.findByRole('region', { name: '이번 주 진행' });
    expect(within(progress).getByRole('button', { name: NAME })).toBeInTheDocument();
    // 홈 배너는 문장마다 span(.sent, 시각규격 16-6) — 감싼 요소의 글자 전체로 본다
    expect(screen.getByText('잔디를 불러오지 못했어요.').parentElement).toHaveTextContent(/^잔디를 불러오지 못했어요\. 새로고침을 누르면 다시 불러와요\.$/);
    expect(screen.getAllByRole('button', { name: NAME })).toHaveLength(1);
  });

  it('홈 ②가 없는 팀 없음 회원에게는 없다', async () => {
    installTeamless();
    renderRoute('/', { as: 'noteam' });
    expect(await screen.findByRole('region', { name: '팀 참가 안내' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: NAME })).not.toBeInTheDocument();
  });

  it('홈 E-08(아이디 변경): ② 안에 버튼이 없다 (bridge는 이번 주 E-08을 주지 않아 화면 조각을 바로 그린다)', async () => {
    const week = {
      weekStart: '2026-09-28',
      days: [],
      verifiedDays: null,
      recordCount: 1,
      live: null,
      grassStatus: 'IDENTITY_MISMATCH',
      grassUpdatedAt: '2026-10-01T06:00:00',
      privateContributionSuspected: false,
    } as unknown as HomeQueryQuery['myWeek'];
    // 세션 시계(useClock)가 오기 전에는 그리지 않는다 — 실제 앱은 RequireActiveMember 아래라 늘 있다
    function WhenReady() {
      return useSession().clock ? <WeekProgress week={week} /> : null;
    }
    renderWithProviders(<WhenReady />);
    expect(await screen.findByText('오늘 오전 6시 기준')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: NAME })).not.toBeInTheDocument();
  });

  it('프로필 본인: 버튼이 잔디 머리 오른쪽, 기준 시각 글자 뒤에 있다', async () => {
    renderRoute('/profile/me');
    const grass = await screen.findByRole('region', { name: 'GitHub 잔디' });
    const title = grass.querySelector('#profile-grass-title')!;
    const button = within(grass).getByRole('button', { name: NAME });
    const asOf = within(grass).getByText('오늘 오전 6시 기준');
    // 제목의 형제 right 묶음 안 · DOM 순서 기준 시각 → 버튼
    const right = asOf.parentElement!;
    expect(right).toContainElement(button);
    expect(title.parentElement?.contains(right) && !title.contains(right)).toBe(true);
    expect(asOf.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(button).toHaveClass('outline', 'xs');
  });

  it('프로필 본인 기준 시각 없음(FAILED): 버튼은 머리에 하나뿐 · 빈 상태 안에는 없다', async () => {
    all['1']!.grass = null;
    renderRoute('/profile/me');
    const grass = await screen.findByRole('region', { name: 'GitHub 잔디' });
    expect(within(grass).queryByText(/기준$/)).not.toBeInTheDocument();
    expect(within(grass).getAllByRole('button', { name: /새로고침|다시 시도/ })).toHaveLength(1);
    expect(within(grass).getByText('새로고침을 누르면 다시 불러와요.')).toBeInTheDocument();
  });

  it('남의 프로필: 버튼 없이 기준 시각만 · FAILED도 "매일 아침" 그대로', async () => {
    renderRoute('/profile/2');
    const grass = await screen.findByRole('region', { name: 'GitHub 잔디' });
    expect(within(grass).getByText('오늘 오전 6시 기준')).toBeInTheDocument();
    expect(within(grass).queryByRole('button', { name: NAME })).not.toBeInTheDocument();
  });

  it('남의 프로필 FAILED: "잔디는 매일 아침 다시 불러와요." · 버튼 없음', async () => {
    all['2']!.grass = null;
    renderRoute('/profile/2');
    const grass = await screen.findByRole('region', { name: 'GitHub 잔디' });
    expect(within(grass).getByText('잔디는 매일 아침 다시 불러와요.')).toBeInTheDocument();
    expect(within(grass).queryByRole('button')).not.toBeInTheDocument();
  });

  it('프로필 본인 E-08(서버 grassStatus IDENTITY_MISMATCH): 버튼 없이 E-08 안내 + [다시 로그인]', async () => {
    all['1']!.grassStatus = 'IDENTITY_MISMATCH';
    renderRoute('/profile/me');
    const grass = await screen.findByRole('region', { name: 'GitHub 잔디' });
    expect(within(grass).getByText(IDENTITY)).toBeInTheDocument();
    expect(within(grass).getByRole('button', { name: '다시 로그인' })).toBeInTheDocument();
    expect(within(grass).queryByRole('button', { name: NAME })).not.toBeInTheDocument();
    expect(within(grass).getByText('오늘 오전 6시 기준')).toBeInTheDocument();
  });
});

describe('처리 중 (R6 · 14절 V4)', () => {
  it('누르면 바로 aria-disabled · aria-busy, 글자 · 이름 그대로, 점 묶음 없이 아이콘이 돈다 — 끝나면 다시 켜진다', async () => {
    let release: (v: unknown) => void = () => undefined;
    backend.on('refreshMyGrass', () => new Promise((r) => (release = () => r(REFRESHED))));
    const { user } = renderRoute('/');
    await screen.findByRole('region', { name: '이번 주 진행' });
    await user.click(refreshButton());
    const busy = refreshButton();
    expect(busy).toHaveAttribute('aria-disabled', 'true');
    expect(busy).toHaveFocus();
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(within(busy).getByText('새로고침')).toBeInTheDocument();
    expect(busy.querySelector('[data-loading-dots]')).toBeNull();
    expect(busy.querySelector('svg')).toHaveClass('spinIcon');
    expect(busy).toHaveClass('busy', 'spinMode');
    // 처리 중 다시 눌러도 한 번만 보낸다
    await user.click(busy);
    release(undefined);
    expect(await screen.findByText(SUCCESS)).toBeInTheDocument();
    await waitFor(() => expect(refreshButton()).not.toHaveAttribute('aria-disabled'));
    expect(refreshButton()).not.toHaveAttribute('aria-busy');
    expect(refreshButton().querySelector('svg')).not.toHaveClass('spinIcon');
    expect(backend.calls('refreshMyGrass')).toHaveLength(1);
  });
});

describe('성공 · 다시 조회 (R7 · R8 · R10 · 27-7)', () => {
  it('홈: 다시 조회가 끝난 뒤에 성공 토스트 — 그동안 버튼은 처리 중, 기준 시각은 fetchedAt이 아니라 다시 조회한 값', async () => {
    const { user } = renderRoute('/');
    const progress = await screen.findByRole('region', { name: '이번 주 진행' });
    // 누른 뒤의 다시 조회: 서버 기준 시각 09:30 (fetchedAt 09:59와 일부러 다르게 — B2: 화면은 다시 조회한 값)
    // 같은 이번 주를 담은 활성 조회가 여럿이면 요청도 여럿이다 — 모두 붙잡았다가 한꺼번에 놓는다
    const held: (() => void)[] = [];
    const releaseWeek = () => held.splice(0).forEach((f) => f());
    backend.on(
      'myWeeklyActivity',
      () =>
        new Promise((r) => {
          held.push(() => r(currentWeek({ grassFetchedAt: '2026-10-01T09:30:00' })));
        }),
    );
    const before = backend.calls('myWeeklyActivity').length;
    await user.click(refreshButton());
    await waitFor(() => expect(backend.calls('myWeeklyActivity').length).toBeGreaterThan(before));
    await tick();
    expect(screen.queryByText(SUCCESS)).not.toBeInTheDocument();
    expect(refreshButton()).toHaveAttribute('aria-busy', 'true');
    releaseWeek();
    expect(await toastTone(SUCCESS)).toBe('success');
    expect(within(progress).getByText('오늘 오전 9시 30분 기준')).toBeInTheDocument();
    expect(screen.queryByText('오늘 오전 9시 59분 기준')).not.toBeInTheDocument();
  });

  it('프로필: 성공하면 프로필 잔디를 다시 조회하고 기준 시각이 바뀐다', async () => {
    const { user } = renderRoute('/profile/me');
    const grass = await screen.findByRole('region', { name: 'GitHub 잔디' });
    const before = backend.calls('profile').length;
    all['1']!.grass = { ...all['1']!.grass!, fetchedAt: '2026-10-01T09:59:00' };
    await user.click(within(grass).getByRole('button', { name: NAME }));
    expect(await toastTone(SUCCESS)).toBe('success');
    expect(backend.calls('profile').length).toBeGreaterThan(before);
    expect(within(grass).getByText('오늘 오전 9시 59분 기준')).toBeInTheDocument();
  });

  it('R8 동일성 ①: 프로필에서 성공 → 홈으로 가면 홈 기준 시각도 새 값 (반대도)', async () => {
    const { user, router } = renderRoute('/profile/me');
    const grass = await screen.findByRole('region', { name: 'GitHub 잔디' });
    all['1']!.grass = { ...all['1']!.grass!, fetchedAt: '2026-10-01T09:59:00' };
    backend.on('myWeeklyActivity', weeklyActivity(currentWeek({ grassFetchedAt: '2026-10-01T09:59:00' })));
    await user.click(within(grass).getByRole('button', { name: NAME }));
    expect(await screen.findByText(SUCCESS)).toBeInTheDocument();
    await router.navigate('/');
    const progress = await screen.findByRole('region', { name: '이번 주 진행' });
    expect(await within(progress).findByText('오늘 오전 9시 59분 기준')).toBeInTheDocument();

    // 반대: 홈에서 성공 → 프로필
    all['1']!.grass = { ...all['1']!.grass!, fetchedAt: '2026-10-01T10:00:00' };
    backend.on('myWeeklyActivity', weeklyActivity(currentWeek({ grassFetchedAt: '2026-10-01T10:00:00' })));
    await user.click(within(progress).getByRole('button', { name: NAME }));
    expect(await within(progress).findByText('오늘 오전 10시 기준')).toBeInTheDocument();
    await router.navigate('/profile/me');
    const grass2 = await screen.findByRole('region', { name: 'GitHub 잔디' });
    expect(await within(grass2).findByText('오늘 오전 10시 기준')).toBeInTheDocument();
  });
});

describe('오류별 토스트 · 다시 조회 범위 (R9 · R10 · 27-3 · 27-6)', () => {
  const NOW_PLUS_24000 = '오후 4시 40분부터 다시 누를 수 있어요.'; // 목 10:00 + 6시간 40분

  it.each([
    ['INTERVAL', 530, `${INTERVAL} 9분 뒤에 다시 눌러 주세요.`],
    ['JUDGMENT_PROTECTION', 24000, `${JUDGMENT} ${NOW_PLUS_24000}`],
    ['GLOBAL_QUOTA', 1500, `${QUOTA} 25분 뒤에 다시 눌러 주세요.`],
    [undefined, 530, '9분 뒤에 다시 눌러 주세요.'],
  ])('TOO_SOON reason=%s · r=%s → 안내 토스트, 다시 조회 없음, 버튼 다시 켜짐', async (reason, r, text) => {
    backend.on('refreshMyGrass', () => {
      throw grassTooSoon(r, reason);
    });
    const { user } = renderRoute('/');
    await screen.findByRole('region', { name: '이번 주 진행' });
    await tick();
    const before = backend.calls('myWeeklyActivity').length;
    await user.click(refreshButton());
    expect(await toastTone(text)).toBe('info');
    await tick();
    expect(backend.calls('myWeeklyActivity')).toHaveLength(before);
    expect(refreshButton()).toBeEnabled();
  });

  it('TOO_SOON 남은 초 없음 · reason 없음 → "잠시 뒤에 다시 눌러 주세요."', async () => {
    backend.on('refreshMyGrass', () => {
      throw grassTooSoon();
    });
    const { user } = renderRoute('/profile/me');
    await screen.findByRole('region', { name: 'GitHub 잔디' });
    await user.click(refreshButton());
    expect(await toastTone('잠시 뒤에 다시 눌러 주세요.')).toBe('info');
  });

  it('GRASS_FETCH_FAILED → 오류 토스트 "… 10분 뒤에 다시 눌러 주세요.", 다시 조회 없음 (B3)', async () => {
    backend.on('refreshMyGrass', () => {
      throw backendError('GRASS_FETCH_FAILED');
    });
    const { user } = renderRoute('/profile/me');
    await screen.findByRole('region', { name: 'GitHub 잔디' });
    await tick();
    const before = backend.calls('profile').length;
    await user.click(refreshButton());
    expect(await toastTone(FETCH_FAILED)).toBe('error');
    await tick();
    expect(backend.calls('profile')).toHaveLength(before);
    expect(refreshButton()).toBeEnabled();
  });

  it('GRASS_IDENTITY_MISMATCH → 오류 토스트(E-08 글자) + grassStatus를 담은 조회만 다시 → 서버가 E-08이면 버튼이 사라지고 E-08 안내', async () => {
    backend.on('refreshMyGrass', () => {
      all['1']!.grassStatus = 'IDENTITY_MISMATCH';
      throw backendError('GRASS_IDENTITY_MISMATCH');
    });
    const { user } = renderRoute('/profile/me');
    const grass = await screen.findByRole('region', { name: 'GitHub 잔디' });
    await tick();
    const profileBefore = backend.calls('profile').length;
    await user.click(within(grass).getByRole('button', { name: NAME }));
    expect(await toastTone(IDENTITY)).toBe('error');
    await waitFor(() => expect(within(grass).queryByRole('button', { name: NAME })).not.toBeInTheDocument());
    expect(within(grass).getByRole('button', { name: '다시 로그인' })).toBeInTheDocument();
    expect(backend.calls('profile').length).toBeGreaterThan(profileBefore);
    // 잔디 칸 · 기준 시각은 그대로 (B3)
    expect(within(grass).getByText('오늘 오전 6시 기준')).toBeInTheDocument();
  });

  it('GRASS_IDENTITY_MISMATCH 홈: 토스트는 다시 조회를 기다리지 않는다 · 홈 이번 주를 다시 조회한다', async () => {
    let releaseWeek: () => void = () => undefined;
    const { user } = renderRoute('/');
    await screen.findByRole('region', { name: '이번 주 진행' });
    backend.on('refreshMyGrass', () => {
      throw backendError('GRASS_IDENTITY_MISMATCH');
    });
    backend.on('myWeeklyActivity', () => new Promise((r) => (releaseWeek = () => r(currentWeek()))));
    const before = backend.calls('myWeeklyActivity').length;
    await user.click(refreshButton());
    expect(await toastTone(IDENTITY)).toBe('error');
    await waitFor(() => expect(backend.calls('myWeeklyActivity').length).toBeGreaterThan(before));
    releaseWeek();
  });

  it('연결 끊김 → "인터넷 연결을 확인해 주세요." · 서버 오류 → 공통 문구, 둘 다 다시 조회 없음', async () => {
    server.use(
      http.post('*/__backend/graphql', async ({ request }) => {
        const body = (await request.clone().json()) as { query: string };
        if (body.query.includes('refreshMyGrass')) return HttpResponse.error();
        return undefined;
      }),
    );
    const { user } = renderRoute('/');
    await screen.findByRole('region', { name: '이번 주 진행' });
    await tick();
    const before = backend.calls('myWeeklyActivity').length;
    await user.click(refreshButton());
    expect(await toastTone('인터넷 연결을 확인해 주세요.')).toBe('error');
    await waitFor(() => expect(refreshButton()).toBeEnabled());

    server.resetHandlers();
    backend.on('refreshMyGrass', () => {
      throw backendError('INTERNAL_ERROR');
    });
    await user.click(refreshButton());
    expect(await toastTone('잠시 문제가 생겼어요. 조금 뒤에 다시 시도해 주세요.')).toBe('error');
    await tick();
    expect(backend.calls('myWeeklyActivity')).toHaveLength(before);
    expect(refreshButton()).toBeEnabled();
  });
});
