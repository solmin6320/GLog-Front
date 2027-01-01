// PR-01 프로필의 저절로 하는 조회 (흐름문구 43-11 G1 · G6 · G10 · G11 · G13)
import { act, fireEvent, screen, within } from '@testing-library/react';
import { addDays } from '@/shared/lib/kst';
import { backend } from '@/test/backend';
import { THIS_WEEK } from '@/test/fixtures/activity';
import { yearLog } from '@/test/fixtures/activityLog';
import { installHome, myTeam } from '@/test/fixtures/home';
import { boardFixture, installBoard } from '@/test/fixtures/posts';
import { installProfiles, profiles, profileWeek, type ProfileFx } from '@/test/fixtures/profile';
import { count, inTurn, NEW, NEW_AT, NEW_YEAR, OLD, open, pass, pings, quiet, region, S, settle, spoken, SPOKEN, startVisible, toasts, watchRequests, watchSkeleton } from '@/test/grassLive';
import { rolling, stubAnimations } from '@/test/roll';

let all: Record<string, ProfileFx>;
beforeEach(() => {
  startVisible();
  installHome();
  all = installProfiles(profiles());
});

describe('내 프로필 · 남의 프로필', () => {
  const HISTORY = '주간 판정 이력';
  const profileReady = (asOf = OLD) =>
    settle(() => {
      expect(within(region('GitHub 잔디')).getByText(asOf)).toBeInTheDocument();
      expect(screen.getByRole('table', { name: HISTORY })).toBeInTheDocument();
      expect(within(region(/활동 내역$/)).getByRole('group', { name: '달별 활동' })).toBeInTheDocument();
    });
  /** ProfileQuery · ProfileHistoryQuery · ProfileGitHubQuery · ProfileTeamWeeksQuery는 백엔드에서 같은 profile이다 — 묻는 필드로 가른다 */
  function countProfile() {
    const n = { profile: 0, history: 0, github: 0, teamWeeks: 0 };
    const install = installProfiles(all);
    const spy = vi.spyOn(globalThis, 'fetch');
    const read = () => {
      n.profile = 0;
      n.history = 0;
      n.github = 0;
      n.teamWeeks = 0;
      for (const [, init] of spy.mock.calls) {
        const q = String((init as RequestInit | undefined)?.body ?? '');
        if (q.includes('judgmentHistory')) n.history += 1;
        else if (q.includes('github {')) n.github += 1;
        else if (q.includes('weekSummary')) n.teamWeeks += 1;
        else if (q.includes('profile(memberId')) n.profile += 1;
      }
      return { ...n };
    };
    return { read, install };
  }

  it('MV-12: 다른 회원의 프로필로 가면 누적 경고가 구르지 않는다. 같은 사람의 값이 바뀌면 굴러간다 (시각규격 38절 3항)', async () => {
    const played = stubAnimations();
    const { router } = open('/profile/me');
    await profileReady();
    const warnings = (n: number) => settle(() => expect(region('경고').querySelector('.val')).toHaveTextContent(String(n)));
    await warnings(1);
    // 6 → 5 → 6: 받아 둔 프로필로 돌아올 때는 뼈대 없이 숫자만 바뀐다
    for (const [path, n] of [['/profile/6', 3], ['/profile/5', 0], ['/profile/6', 3], ['/profile/me', 1]] as const) {
      await act(() => router.navigate(path));
      await warnings(n);
    }
    await quiet();
    expect(played).toHaveLength(0);
    all['1']!.warning = { ...all['1']!.warning, warningCount: 2 };
    await pass(131 * S);
    await warnings(2);
    expect(rolling(region('경고'))).toBe('1 2');
  });

  it('G6: 내 프로필 — 판정 이력을 [더 보기]로 편 채 2분 10초. 잔디 두 조회만 다시 나가고 줄 수가 그대로다', async () => {
    all['1']!.history = [profileWeek(THIS_WEEK, 'IN_PROGRESS', 2, 1), ...Array.from({ length: 25 }, (_, i) => profileWeek(addDays('2026-09-21', -7 * i), 'PASS', 3, 1))];
    const { read } = countProfile();
    open('/profile/me');
    await profileReady();
    const rows = () => within(screen.getByRole('table', { name: HISTORY })).getAllByRole('row').length;
    // 머리 1 + 진행 중 1 + 4주씩. 받은 20주 다음에 서버에서 나머지 5주를 받는다
    for (const n of [8, 12, 16, 20, 24, 25]) {
      fireEvent.click(screen.getByRole('button', { name: '더 보기' }));
      await settle(() => expect(rows()).toBe(2 + n));
    }
    await quiet();
    const before = read();
    const skeleton = watchSkeleton();
    all['1']!.grass = { ...all['1']!.grass!, fetchedAt: NEW_AT };
    await pass(131 * S);
    await profileReady(NEW);
    // GitHub 구역은 refreshing일 때만 따로 묻는다 (38-18 ①)
    expect(before.github).toBe(1);
    expect(read()).toEqual({ profile: before.profile + 1, history: before.history, github: 1, teamWeeks: before.teamWeeks });
    expect(count('myActivityLog')).toBe(2);
    expect(rows()).toBe(27);
    expect(skeleton()).toBe(false);
    expect(toasts()).toEqual([]);
  });

  it('저절로 하는 조회 한 번에 백엔드 요청 2개. 그사이 나간 팀은 그 조회로 카드에서 사라진다', async () => {
    open('/profile/me');
    await profileReady();
    // 실시간 연결이 이어지면 종의 숫자를 한 번 새로 읽는다(49-17). 그 뒤부터 센다
    await pass(2 * S);
    const bell = count('unreadNotificationCount');
    expect(bell).toBe(2);
    const team = all['1']!.teams[0]!.name;
    expect(within(region('소속 팀')).getByText(team)).toBeInTheDocument();
    all['1']!.teams = all['1']!.teams.slice(1);
    const requests = watchRequests();
    await pass(131 * S);
    expect(requests()).toBe(2);
    expect(count('unreadNotificationCount')).toBe(bell);
    expect(count('notices')).toBe(0);
    expect(region('소속 팀')).toHaveTextContent('공개된 소속 팀이 없어요.');
  });

  it('G1 · G10: 내 프로필 — true면 2초 뒤 새 값, 한 번 읽는다', async () => {
    all['1']!.grassRefreshing = true;
    open('/profile/me');
    await profileReady();
    all['1'] = Object.assign(all['1']!, { grassRefreshing: false, grass: { ...all['1']!.grass!, fetchedAt: NEW_AT } });
    await pass(2 * S);
    await profileReady(NEW);
    expect(spoken()).toEqual([SPOKEN]);
  });

  it('38-18 ③: 최근 1년을 새로 받는 중이면 1년 달력과 활동 그래프가 2초 뒤 함께 바뀐다', async () => {
    backend.on('myActivityLog', inTurn({ ...yearLog(), grassRefreshing: true }, NEW_YEAR));
    all['1']!.grassRefreshing = true;
    open('/profile/me');
    await profileReady();
    const total = () => Number(region('GitHub 잔디').querySelector('strong')!.textContent!.replace(',', ''));
    const october = () => within(within(region(/활동 내역$/)).getByRole('group', { name: '달별 활동' })).getAllByRole('button')[9];
    const before = total();
    expect(october()).not.toHaveAccessibleName(/기여 5회/);
    const grass = all['1']!.grass!;
    // 1년 달력의 첫날
    all['1'] = Object.assign(all['1']!, { grassRefreshing: false, grass: { ...grass, fetchedAt: NEW_AT, days: grass.days.map((d, i) => (i === 0 ? { ...d, count: d.count + 4 } : d)) } });
    await pass(2 * S);
    await profileReady(NEW);
    expect(total()).toBe(before + 4);
    expect(october()).toHaveAccessibleName(/기여 5회/);
  });

  it('G11: 남의 프로필은 저절로 다시 나가지 않고 가벼운 조회만 돈다', async () => {
    const { read } = countProfile();
    open('/profile/2');
    await profileReady();
    await quiet();
    const before = { ...read(), pings: pings() };
    await pass(131 * S);
    expect({ ...read(), pings: pings() }).toEqual({ ...before, pings: before.pings + 1 });
    expect(count('memberActivityLog')).toBe(1);
  });

  it('G13: 게시판에 4분 있다가 프로필로 — 서버로 나가고 새 값이 보인다. 가진 값이 있어 뼈대가 없다', async () => {
    const { read } = countProfile();
    installBoard(boardFixture());
    backend.on('myTeams', [myTeam()]);
    const { router } = open('/profile/me');
    await profileReady();
    await quiet();
    await act(() => router.navigate('/posts'));
    await settle(() => expect(screen.getByRole('list', { name: '트러블슈팅 글 목록' })).toBeInTheDocument());
    await quiet();
    const before = { ...read(), pings: pings() };
    // 게시판에 있는 동안 — 가벼운 조회(2분 10초에 한 번)가 서버의 잔디를 새로 받게 한다
    await pass(240 * S);
    expect({ ...read(), pings: pings() }).toEqual({ ...before, pings: before.pings + 1 });
    all['1']!.grass = { ...all['1']!.grass!, fetchedAt: NEW_AT };

    const skeleton = watchSkeleton();
    await act(() => router.navigate('/profile/me'));
    await profileReady(NEW);
    expect(read().profile).toBe(before.profile + 1);
    expect(skeleton()).toBe(false);
    // 들어왔을 때 이미 새 값이면 읽지 않는다 (43-7)
    expect(spoken()).toEqual([]);
  });
});
