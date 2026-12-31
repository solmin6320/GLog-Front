import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach } from 'vitest';
import { addDays } from '@/shared/lib/kst';
import { backend } from '@/test/backend';
import { installHome, myTeam } from '@/test/fixtures/home';
import { grassShort, installProfiles, profileHeldWeek, profiles, profileWeek, type ProfileFx } from '@/test/fixtures/profile';
import { renderRoute as renderRouteRaw, type RenderRouteOptions } from '@/test/render';
import { sentences } from '@/test/sentences';

// bridge + 가짜 백엔드 (profile · profile-history · profile-warning.graphqls)
let all: Record<string, ProfileFx>;
beforeEach(() => {
  installHome();
  all = installProfiles(profiles());
});
const renderRoute = (path: string, o: RenderRouteOptions = {}) => renderRouteRaw(path, { ...o, bridge: true });

// PR-01 프로필 (화면설계서 5-1-9 · 목업 W-14). 회원 id: 한동관 1 · 김철수 2 · 박지훈 6

const GITHUB_SYNC = '사진과 이름은 GitHub에서 바꾸고 다시 로그인하면 반영돼요.';
const DOUBLE_COUNT = '경고 1개에 여러 팀이 함께 붙을 수 있어서, 팀별 합계는 누적 경고 수와 다를 수 있어요.';

function rowsOf(table: HTMLElement): string[] {
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((r) => r.textContent ?? '');
}

describe('PR-01 프로필', () => {
  it('1-4 정상 1년: from이 1년 전 다음 날(2025-10-02)이어도 "지난 1년 동안 기여 N회" (1년 전 + 7일 여유)', async () => {
    renderRoute('/profile/2');
    const grass = await screen.findByRole('region', { name: 'GitHub 잔디' });
    expect(within(grass).getByText(/동안 기여|부터 기여/)).toHaveTextContent(/^지난 1년 동안 기여 \d/);
  });

  it('1-4 짧은 범위: 받은 잔디가 1년보다 짧으면 "9월 21일부터 기여 N회" — 1년이면 "지난 1년 동안"', async () => {
    all['1']!.grass = grassShort();
    renderRoute('/profile/me');
    const grass = await screen.findByRole('region', { name: 'GitHub 잔디' });
    expect(within(grass).getByText(/9월 21일부터 기여/)).toHaveTextContent('9월 21일부터 기여 11회');
    expect(within(grass).queryByText(/지난 1년 동안/)).not.toBeInTheDocument();
  });

  it('ACC-PR01-02: 본인 + 관리자 — [GitHub에서 바꾸기](새 탭) · [관리자 메뉴]→/admin · 활동 수 · 잔디 갱신 기준', async () => {
    renderRoute('/profile/me');
    expect(await screen.findByRole('heading', { level: 1, name: '한동관' })).toBeInTheDocument();
    const gh = screen.getByRole('link', { name: /@handong-gwan/ });
    expect(gh).toHaveAttribute('href', 'https://github.com/handong-gwan');
    expect(gh).toHaveAttribute('target', '_blank');
    // 1-3(2026-12-05): 프로필 수정 화면 대신 GitHub 설정으로 가는 바깥 링크
    const edit = screen.getByRole('link', { name: /GitHub에서 바꾸기/ });
    expect(edit).toHaveAttribute('href', 'https://github.com/settings/profile');
    expect(edit).toHaveAttribute('target', '_blank');
    expect(screen.queryByRole('link', { name: '프로필 수정' })).not.toBeInTheDocument();
    // 1-2: 버튼 줄 아래 안내 한 줄
    const sync = screen.getByText(GITHUB_SYNC);
    expect(edit.compareDocumentPosition(sync) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('link', { name: '관리자 메뉴' })).toHaveAttribute('href', '/admin');
    expect(screen.getByRole('link', { name: '관리자 메뉴' })).toHaveClass('outline');
    expect(screen.getByRole('button', { name: '로그아웃' })).toHaveClass('danger');
    expect(screen.getAllByRole('term').map((t) => t.textContent)).toEqual(['게시글', '댓글']);
    expect(screen.getAllByRole('definition').map((d) => d.textContent)).toEqual(['12', '34']);
    const grass = screen.getByRole('region', { name: 'GitHub 잔디' });
    expect(within(grass).getByText('오늘 오전 6시 기준')).toBeInTheDocument();
    expect(within(grass).getByRole('region', { name: '잔디 기록' })).toBeInTheDocument();
  });

  it('ACC-PR01-03 · ⑨⑫: 비공개 팀은 "비공개 팀"으로 집계 + 중복 집계 안내, 소속 팀에서는 빠진다', async () => {
    renderRoute('/profile/me');
    const warning = await screen.findByRole('region', { name: '경고' });
    expect(warning).toHaveTextContent(/1\s*\/\s*3/);
    const byTeam = within(warning).getByRole('list', { name: '팀별 경고' });
    expect(within(byTeam).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['사이드 프로젝트 A팀1회', '비공개 팀1회']);
    expect(within(warning).getByText(DOUBLE_COUNT)).toBeInTheDocument();
    const teams = screen.getByRole('region', { name: '소속 팀' });
    expect(within(teams).getAllByRole('listitem')).toHaveLength(1);
    expect(within(teams).getByRole('link', { name: '사이드 프로젝트 A팀' })).toHaveAttribute('href', '/teams/1');
    expect(screen.queryByText(/알고리즘 스터디/)).not.toBeInTheDocument();
  });

  it('ACC-PR01-04: 주간 판정 이력 — 첫 줄 "진행 중", 미달은 프로필도 "미달"(QA 2026-12-08 C2)', async () => {
    const { user } = renderRoute('/profile/me');
    const table = await screen.findByRole('table', { name: '주간 판정 이력' });
    // '진행 중' 줄은 세지 않는다 — 그 아래로 4주
    const first = ['9/28 ~ 10/42일1개진행 중', '9/21 ~ 9/274일1개통과', '9/14 ~ 9/201일0개미달', '9/7 ~ 9/13——면제', '8/31 ~ 9/63일2개통과'];
    expect(rowsOf(table)).toEqual(first);
    await user.click(screen.getByRole('button', { name: '더 보기' }));
    expect(rowsOf(table)).toEqual([...first, '8/24 ~ 8/30——첫 참가']);
    expect(screen.queryByRole('button', { name: '더 보기' })).not.toBeInTheDocument();
  });

  it.each(['/profile/me', '/profile/2'])('M14: 사유 없는 제외 주(이용 정지)는 "제외" — "첫 참가"도 "정지"도 쓰지 않는다 (%s, 흐름문구 40-7)', async (path) => {
    for (const id of ['1', '2']) all[id]!.history = [profileWeek('2026-09-21', 'PASS', 4, 1), profileWeek('2026-09-14', 'EXCLUDED', null, null)];
    renderRoute(path);
    const table = await screen.findByRole('table', { name: '주간 판정 이력' });
    await waitFor(() => expect(rowsOf(table)).toEqual(['9/21 ~ 9/274일1개통과', '9/14 ~ 9/20——제외']));
    expect(screen.queryByText(/정지/)).not.toBeInTheDocument();
  });

  // 흐름문구 20-9 R4 · R13, 시각규격 10-5 V5(잴 수 있는 것): 서버 IN_PROGRESS · onHold true = 저장된 보류 주
  it('R4 F-R1: 지난 보류 주는 "확인 중" · "—" · "—" + 표 아래 holdNote, "진행 중"은 이번 주 첫 줄 하나뿐', async () => {
    const me = all['1']!;
    me.warning = { onHold: true, warningCount: null, penaltyTarget: null };
    me.teamWarnings = { onHold: true, teams: [] };
    me.history = [
      profileWeek('2026-09-28', 'IN_PROGRESS', 2, 1),
      profileWeek('2026-09-21', 'PASS', 4, 1),
      profileHeldWeek('2026-09-14'),
      profileWeek('2026-09-07', 'FAIL', 1, 0),
    ];
    renderRoute('/profile/me');
    const table = await screen.findByRole('table', { name: '주간 판정 이력' });
    await waitFor(() =>
      expect(rowsOf(table)).toEqual(['9/28 ~ 10/42일1개진행 중', '9/21 ~ 9/274일1개통과', '9/14 ~ 9/20——확인 중', '9/7 ~ 9/131일0개미달']),
    );
    expect(within(table).getAllByText('진행 중')).toHaveLength(1);
    // R13 동일성 ①: 경고 칸과 이력 칸의 '확인 중'이 같은 배지(mute)다 — 주간 활동 · 팀 현황판도 같은 배지를 쓴다
    const held = within(table).getByText('확인 중');
    const warning = screen.getByRole('region', { name: '경고' });
    expect(held).toHaveAttribute('data-tone', 'mute');
    expect(within(warning).getByText('확인 중')).toHaveAttribute('data-tone', 'mute');
    expect(screen.getByText(sentences('확인 중인 주는 잔디를 불러오지 못해 판정을 미뤘어요. 다시 판정하면 결과가 나와요.'))).toBeInTheDocument();
  });

  it("T12 인증일 '—' 미달 주가 있으면 확인 중 각주 다음에 주간 활동과 같은 각주 (흐름문구 25-5 W8)", async () => {
    const W8 = "인증일이 '—'인 미달 주는 잔디를 끝내 불러오지 못한 주예요. 잘못된 결과라면 관리자에게 문의해 주세요.";
    const me = all['1']!;
    me.history = [profileWeek('2026-09-21', 'PASS', 4, 1), profileHeldWeek('2026-09-14'), profileWeek('2026-09-07', 'FAIL', null, null)];
    renderRoute('/profile/me');
    const table = await screen.findByRole('table', { name: '주간 판정 이력' });
    await waitFor(() => expect(rowsOf(table)).toContain('9/7 ~ 9/13——미달'));
    const w8 = screen.getByText(sentences(W8));
    expect(w8.previousElementSibling).toHaveTextContent('확인 중인 주는 잔디를 불러오지 못해 판정을 미뤘어요. 다시 판정하면 결과가 나와요.');
  });

  it("T12 인증일이 있는 미달만 있으면 '—' 각주가 없다", async () => {
    renderRoute('/profile/me');
    await screen.findByRole('table', { name: '주간 판정 이력' });
    expect(screen.queryByText(/인증일이 '—'인 미달/)).not.toBeInTheDocument();
  });

  it('R4: 보류 주가 없으면 holdNote가 없다', async () => {
    renderRoute('/profile/me');
    await screen.findByRole('table', { name: '주간 판정 이력' });
    expect(screen.queryByText(/확인 중인 주는/)).not.toBeInTheDocument();
  });

  const yearOf = (n: number) => [profileWeek('2026-09-28', 'IN_PROGRESS', 3, 1), ...Array.from({ length: n }, (_, i) => profileWeek(addDays('2026-09-21', -7 * i), 'PASS', 3, 1))];

  it('ACC-PR01-04 · ⑪: [더 보기]마다 4주씩 이어 붙이고 끝이면 "여기까지예요." (서버는 20주씩)', async () => {
    // 김철수에게 지난 판정 25주 — 받은 20주를 4주씩 보이고, 다 보이면 나머지 5주를 받는다. 맨 위 '진행 중' 1줄은 따로다
    all['2']!.history = yearOf(25);
    const { user } = renderRoute('/profile/2');
    const table = await screen.findByRole('table', { name: '주간 판정 이력' });
    await waitFor(() => expect(rowsOf(table)).toHaveLength(1 + 4));
    for (const n of [8, 12, 16, 20, 24, 25]) {
      expect(screen.queryByText('여기까지예요.')).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: '더 보기' }));
      await waitFor(() => expect(rowsOf(table)).toHaveLength(1 + n));
    }
    expect(screen.getByText('여기까지예요.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '더 보기' })).not.toBeInTheDocument();
  });

  it.each([0, 4])('지난 판정이 %i주면 처음부터 다 보인다 — [더 보기]도 끝 문구도 없다', async (n) => {
    all['2']!.history = yearOf(n);
    renderRoute('/profile/2');
    const table = await screen.findByRole('table', { name: '주간 판정 이력' });
    await waitFor(() => expect(rowsOf(table)).toHaveLength(1 + n));
    expect(screen.queryByRole('button', { name: '더 보기' })).not.toBeInTheDocument();
    expect(screen.queryByText('여기까지예요.')).not.toBeInTheDocument();
  });

  it('펼친 채 이미 받아 둔 다른 회원으로 옮기면 4주부터 보인다', async () => {
    all['2']!.history = yearOf(12);
    all['6']!.history = yearOf(12);
    const { user, router } = renderRoute('/profile/6');
    const rows = () => rowsOf(screen.getByRole('table', { name: '주간 판정 이력' }));
    const go = async (path: string, name: string) => {
      await act(() => router.navigate(path));
      await screen.findByRole('heading', { level: 1, name });
      await screen.findByRole('table', { name: '주간 판정 이력' });
    };
    await screen.findByRole('table', { name: '주간 판정 이력' });
    await go('/profile/2', '김철수');
    await user.click(screen.getByRole('button', { name: '더 보기' }));
    expect(rows()).toHaveLength(1 + 8);
    await go('/profile/6', '박지훈');
    expect(rows()).toHaveLength(1 + 4);
  });

  it('ACC-PR01-01: 타인 — [GitHub에서 바꾸기] · [관리자 메뉴] 없음, 비공개 팀 카테고리는 "비공개 팀", 소속 팀에서 빠진다', async () => {
    backend.on('myTeams', [myTeam('1', false)]);
    renderRoute('/profile/6', { as: 'plain' });
    expect(await screen.findByRole('heading', { level: 1, name: '박지훈' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /GitHub에서 바꾸기/ })).not.toBeInTheDocument();
    expect(screen.queryByText(GITHUB_SYNC)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '관리자 메뉴' })).not.toBeInTheDocument();
    const warning = screen.getByRole('region', { name: '경고' });
    expect(within(warning).getByText('벌칙 대상')).toBeInTheDocument();
    expect(within(warning).getByText(sentences('벌칙을 이행해야 경고가 사라져요. 지금은 차감되지 않아요.'))).toBeInTheDocument();
    const byTeam = within(warning).getByRole('list', { name: '팀별 경고' });
    expect(within(byTeam).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['비공개 팀3회', '사이드 프로젝트 A팀2회']);
    // 박지훈의 소속 팀은 비공개 팀뿐 → 목록이 비어 있다 (EX-PR01-02)
    expect(within(screen.getByRole('region', { name: '소속 팀' })).getByText('공개된 소속 팀이 없어요.')).toBeInTheDocument();
    expect(screen.queryByText(/알고리즘 스터디/)).not.toBeInTheDocument();
  });

  it('P7 타인 프로필의 공개 팀은 내가 그 팀 소속이 아니어도 현황판 링크 (흐름문구 45-5)', async () => {
    backend.on('myTeams', []); // 박지훈은 A팀 소속이 아니다
    renderRoute('/profile/2', { as: 'penalty' });
    const teams = await screen.findByRole('region', { name: '소속 팀' });
    expect(within(teams).getByRole('link', { name: '사이드 프로젝트 A팀' })).toHaveAttribute('href', '/teams/1');
    // 경고 0 (EX-PR01-01)
    const warning = screen.getByRole('region', { name: '경고' });
    expect(within(warning).getByText('받은 경고가 없어요. 잘하고 있어요.')).toBeInTheDocument();
    // 2-4: 숫자 단위 '/ 3회' + 게이지 — 홈 · 내 경고와 같은 모양
    expect(warning).toHaveTextContent(/0\s*\/\s*3회/);
    expect(within(warning).getByText('경고 3회 중 0회')).toBeInTheDocument();
  });

  it('/profile/<내 id>는 본인 화면', async () => {
    renderRoute('/profile/1');
    expect(await screen.findByRole('link', { name: /GitHub에서 바꾸기/ })).toBeInTheDocument();
  });

  it('1-3: 없앤 /profile/edit는 /profile/me로 넘어간다', async () => {
    const r = renderRoute('/profile/edit');
    expect(await screen.findByRole('heading', { level: 1, name: '한동관' })).toBeInTheDocument();
    expect(r.router.state.location.pathname).toBe('/profile/me');
  });

  it('E-53: 형식이 틀린 userId는 조회 없이 404 · 없는 회원도 404', async () => {
    const bad = renderRoute('/profile/abc');
    expect(await screen.findByRole('heading', { name: '찾는 내용이 없어요.' })).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 30));
    expect(backend.calls('me').length).toBeGreaterThan(0);
    expect(backend.calls('profile')).toHaveLength(0);
    bad.unmount();
    renderRoute('/profile/999');
    expect(await screen.findByRole('heading', { name: '찾는 내용이 없어요.' })).toBeInTheDocument();
    // 흐름문구 40-8 · 40-13 M16: 정지된 회원도 같은 문장 — 정지를 드러내지 않는다
    expect(screen.getByText('없는 회원이거나 지금은 볼 수 없는 회원이에요.')).toBeInTheDocument();
    expect(screen.queryByText('삭제됐을 수 있어요.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '뒤로' })).toBeInTheDocument();
  });

  it('E-32 본인: 잔디 캐시가 없으면(grass: null) ⑦ 빈 상태 "새로고침을 누르면 다시 불러와요." — 빈 상태 안 버튼 없이 머리의 [새로고침] 하나 (D1 = A)', async () => {
    all['1']!.grass = null;
    renderRoute('/profile/me');
    const grass = await screen.findByRole('region', { name: 'GitHub 잔디' });
    expect(within(grass).getByText('GitHub 잔디를 불러오지 못했어요.')).toBeInTheDocument();
    expect(within(grass).getByText('새로고침을 누르면 다시 불러와요.')).toBeInTheDocument();
    expect(within(grass).queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument();
    expect(within(grass).getAllByRole('button')).toHaveLength(1);
    expect(within(grass).getByRole('button', { name: /^새로고침 ?, 잔디를 다시 불러와요$/ })).toBeInTheDocument();
  });

  it('⑧ 판정 보류 중(서버 onHold): 경고 0 · 팀별 경고 대신 "확인 중" + 안내', async () => {
    all['1']!.warning = { onHold: true, warningCount: null, penaltyTarget: null };
    all['1']!.teamWarnings = { onHold: true, teams: [] };
    renderRoute('/profile/me');
    const warning = await screen.findByRole('region', { name: '경고' });
    expect(within(warning).getByText('확인 중')).toBeInTheDocument();
    expect(within(warning).getByText(sentences('판정을 확인하는 중이에요. 확인이 끝나면 경고 수를 보여 드려요.'))).toBeInTheDocument();
    expect(within(warning).queryByText(/0\s*\/\s*3/)).not.toBeInTheDocument();
    expect(within(warning).queryByText('받은 경고가 없어요. 잘하고 있어요.')).not.toBeInTheDocument();
  });

  it('Q-04 T11: 이번 주 "진행 중" 행만 있고 지난 판정 0개 — 빈 상태가 아니라 표에 한 줄 (팀을 잃은 서연)', async () => {
    backend.on('myTeams', []);
    renderRoute('/profile/5', { as: 'noteam' });
    const table = await screen.findByRole('table', { name: '주간 판정 이력' });
    expect(rowsOf(table)).toEqual(['9/28 ~ 10/42일1개진행 중']);
    expect(screen.queryByText('아직 판정 기록이 없어요.')).not.toBeInTheDocument();
  });

  it('Q-04 T11: 이번 주 행도 지난 판정도 없으면 "아직 판정 기록이 없어요."', async () => {
    backend.on('myTeams', []);
    all['5']!.history = [];
    renderRoute('/profile/5', { as: 'noteam' });
    expect(await screen.findByText('아직 판정 기록이 없어요.')).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: '주간 판정 이력' })).not.toBeInTheDocument();
  });
});

// 시각규격 8절 C-8 — 높이는 실제 Chrome으로 잰다. 여기서는 어떤 구역의 자리를 두는지와 읽기 · 키보드에서 빠지는지를 본다
describe('프로필 뼈대 (C-8)', () => {
  const skeleton = async () => {
    // 프로필 조회만 답을 주지 않는다
    backend.on('profile', () => new Promise(() => undefined));
    // 안쪽 표 · 그래프 뼈대에도 같은 글자가 있지만 읽기에서 숨겼다 — 읽히는 것은 이것 하나다
    return within(await screen.findByRole('main')).findByRole('status');
  };
  const text = (el: HTMLElement) => el.textContent ?? '';

  it('내 프로필: 활동 수 · 구역 제목 · 활동 내역 카드 · 버튼 줄의 자리가 있고, 누르거나 읽을 수 있는 것은 없다', async () => {
    renderRoute('/profile/me');
    const sk = await skeleton();
    for (const part of ['게시글', 'GitHub 잔디', '새로고침', '활동 내역', '경고', '주간 판정 이력', 'GitHub에서 바꾸기', '관리자 메뉴', GITHUB_SYNC]) expect(text(sk)).toContain(part);
    expect(within(sk).queryAllByRole('button')).toHaveLength(0);
    expect(within(sk).queryAllByRole('link')).toHaveLength(0);
    expect(within(sk).queryAllByRole('heading')).toHaveLength(0);
  });

  it('남의 프로필: 본인에게만 있는 버튼 줄 · 안내 · [새로고침]의 자리는 두지 않는다', async () => {
    renderRoute('/profile/2');
    const sk = await skeleton();
    for (const part of ['게시글', 'GitHub 잔디', '활동 내역', '경고', '주간 판정 이력']) expect(text(sk)).toContain(part);
    for (const part of ['새로고침', 'GitHub에서 바꾸기', '관리자 메뉴', '로그아웃', GITHUB_SYNC]) expect(text(sk)).not.toContain(part);
  });
});
