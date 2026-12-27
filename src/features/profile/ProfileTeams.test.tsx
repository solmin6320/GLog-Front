import { act, screen, waitFor, within } from '@testing-library/react';
import { backend, backendError } from '@/test/backend';
import { installHome } from '@/test/fixtures/home';
import { installProfiles, profiles, profileTeam, type ProfileFx } from '@/test/fixtures/profile';
import { renderRoute as renderRouteRaw, type RenderRouteOptions } from '@/test/render';

// PR-01 ⑦ 소속 팀 카드 (흐름문구 47-2 · 47-9 G1~G4, 시각규격 32절 2항). 한동관 1(나) · 김철수 2
let all: Record<string, ProfileFx>;
beforeEach(() => {
  installHome();
  all = profiles();
  install();
});

/** 이번 주 요약을 물은 횟수 — 프로필 본문과 따로 묻는다 */
let weekAsked = 0;
function install(onTeamWeeks?: () => void | Promise<void>) {
  weekAsked = 0;
  installProfiles(all, () => {
    weekAsked += 1;
    return onTeamWeeks?.();
  });
}

const renderRoute = (path: string, o: RenderRouteOptions = {}) => renderRouteRaw(path, { ...o, bridge: true });
const region = () => screen.findByRole('region', { name: '소속 팀' });
const cards = (el: HTMLElement) => within(el).getAllByRole('listitem');

describe('PR-01 소속 팀 카드', () => {
  it('G1: 팀마다 카드 하나, 받은 순서대로 모두 — 내가 팀원이 아닌 팀도 현황판 링크이고 읽기 이름은 팀 이름이다', async () => {
    all['2']!.teams = Array.from({ length: 7 }, (_, i) => profileTeam(String(i + 1), `팀 ${i + 1}번`));
    backend.on('myTeams', []);
    install();
    renderRoute('/profile/2');
    const el = await region();
    expect(within(el).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual(
      Array.from({ length: 7 }, (_, i) => [`팀 ${i + 1}번`, `/teams/${i + 1}`]),
    );
    expect(cards(el)).toHaveLength(7);
    expect(within(el).getByRole('link', { name: '팀 3번' })).toBeInTheDocument();
    expect(within(el).queryByRole('button')).not.toBeInTheDocument();
  });

  it('카드의 값: 첫 글자 표시 · 이름 · 설명 · 팀원 수 · 이번 주 통과', async () => {
    all['2']!.teams = [profileTeam('1', 'side 프로젝트', { description: '매주 하나씩', memberCount: 12, weekSummary: { passCount: 5 } })];
    install();
    renderRoute('/profile/2');
    const card = cards(await region())[0]!;
    await waitFor(() => expect(card).toHaveTextContent(/^Sside 프로젝트매주 하나씩팀원 12명이번 주 통과 5명$/));
  });

  it("G2: '팀장'은 프로필 주인 기준 — 보는 내가 그 팀 팀장이어도 남의 카드에는 없고, 두 프로필을 오가도 섞이지 않는다", async () => {
    all['1']!.teams = [profileTeam('1', 'A팀', { isLeader: true })];
    all['2']!.teams = [profileTeam('1', 'A팀', { isLeader: false }), profileTeam('2', 'B팀', { isLeader: true })];
    install();
    const { router } = renderRoute('/profile/me');
    // 화면이 바뀌는 동안에는 구역이 잠깐 없다
    const leaders = () => {
      const el = screen.queryByRole('region', { name: '소속 팀' });
      return el && cards(el).map((c) => within(c).queryByText('팀장') !== null);
    };
    await waitFor(() => expect(leaders()).toEqual([true]));
    // act 없이 옮기면 새 화면이 5초 넘게 늦게 그려진다(실측 6초 → 1초)
    await act(() => router.navigate('/profile/2'));
    await waitFor(() => expect(leaders()).toEqual([false, true]));
    await act(() => router.navigate('/profile/me'));
    await waitFor(() => expect(leaders()).toEqual([true]));
  });

  it.each([null, ''])('G3: 설명이 %j이면 설명 줄이 없다', async (description) => {
    all['2']!.teams = [profileTeam('1', 'A팀', { description })];
    install();
    renderRoute('/profile/2');
    const card = cards(await region())[0]!;
    await within(card).findByText('3명');
    expect(card.querySelectorAll('p')).toHaveLength(1);
  });

  it("G4: '이번 주 통과' 조회가 실패하면 '팀원 N명'만 — 프로필의 다른 구역은 그대로이고 안내도 없다", async () => {
    install(() => {
      throw backendError('INTERNAL_ERROR');
    });
    renderRoute('/profile/2');
    const card = cards(await region())[0]!;
    await waitFor(() => expect(weekAsked).toBe(1));
    expect(await screen.findByRole('table', { name: '주간 판정 이력' })).toBeInTheDocument();
    expect(card).toHaveTextContent(/팀원 4명$/);
    expect(screen.getByRole('heading', { level: 1, name: '김철수' })).toBeInTheDocument();
    expect(within(await region()).queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText(/통과 \d+명|통과 —/)).not.toBeInTheDocument();
  });

  it('G4: 늦게 와도 카드가 먼저 보이고, 오면 같은 줄에 붙는다', async () => {
    let send!: () => void;
    install(() => new Promise<void>((r) => (send = r)));
    renderRoute('/profile/2');
    const card = cards(await region())[0]!;
    await waitFor(() => expect(weekAsked).toBe(1));
    expect(card).toHaveTextContent(/팀원 4명$/);
    send();
    await waitFor(() => expect(card).toHaveTextContent(/팀원 4명이번 주 통과 3명$/));
  });

  it("G4: 0명이면 '이번 주 통과 0명'", async () => {
    all['2']!.teams = [profileTeam('1', 'A팀', { weekSummary: { passCount: 0 } })];
    install();
    renderRoute('/profile/2');
    const card = cards(await region())[0]!;
    await waitFor(() => expect(card).toHaveTextContent(/이번 주 통과 0명$/));
  });

  it('공개 팀이 없으면 지금 문구 그대로이고 이번 주 요약을 묻지 않는다', async () => {
    all['2']!.teams = [];
    install();
    renderRoute('/profile/2');
    expect(within(await region()).getByText('공개된 소속 팀이 없어요.')).toBeInTheDocument();
    await screen.findByRole('table', { name: '주간 판정 이력' });
    expect(weekAsked).toBe(0);
  });

  it('내 잔디 [새로고침]이 성공하면 이번 주 통과도 다시 받는다 — 팀 현황판과 같은 기준이다', async () => {
    backend.on('refreshMyGrass', { fetchedAt: '2026-10-01T09:59:00', nextAvailableAt: '2026-10-01T10:09:00' });
    const { user } = renderRoute('/profile/me');
    const card = cards(await region())[0]!;
    await within(card).findByText('3명');
    all['1']!.teams[0]!.weekSummary.passCount = 4;
    await user.click(screen.getByRole('button', { name: /새로고침/ }));
    await within(card).findByText('4명', { selector: 'b' });
  });
});
