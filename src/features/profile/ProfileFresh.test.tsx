// PR-01 GitHub 구역을 열 때 최신으로 (흐름문구 38-18 PF1 ~ PF6). 다시 묻는 차례 자체는 shared/api/useRecheck.test.tsx가 본다
import { act, fireEvent, screen, within } from '@testing-library/react';
import { resetMarksForTest } from '@/features/repoView/lib/marks';
import { backend, backendError } from '@/test/backend';
import { githubEmptyFx, githubFx, repoFx, reposFx, type GitHubFx } from '@/test/fixtures/github';
import { installHome } from '@/test/fixtures/home';
import { installProfiles, profiles, type ProfileFx } from '@/test/fixtures/profile';
import { count, NEW, NEW_AT, OLD, open, pass, quiet, region, S, settle, startVisible, toasts } from '@/test/grassLive';

const ME = '/profile/me';
const OTHER = '/profile/2';
const NOTICE = '새 내용이 있어요.';
const UPDATE = { name: '새로고침, 새 내용으로 바꿔요' };
const UPDATED = '새 내용을 불러왔어요.';

let all: Record<string, ProfileFx>;
/** 지켜보는 구역마다 마지막 것. jsdom은 보이는지를 모른다 */
let watching: { el: Element; cb: IntersectionObserverCallback }[];
beforeEach(() => {
  resetMarksForTest();
  startVisible();
  installHome();
  all = installProfiles(profiles());
  watching = [];
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      private readonly cb: IntersectionObserverCallback;
      constructor(cb: IntersectionObserverCallback) {
        this.cb = cb;
      }
      observe(el: Element) {
        watching.push({ el, cb: this.cb });
      }
      unobserve() {}
      disconnect() {
        watching = watching.filter((w) => w.cb !== this.cb);
      }
    },
  );
});
afterEach(() => vi.unstubAllGlobals());

const section = () => region('GitHub');
/** GitHub 구역이 화면에 들어오거나 나간다 */
const show = (isIntersecting: boolean) =>
  act(() => watching.filter((w) => w.el === section()).forEach((w) => w.cb([{ isIntersecting } as IntersectionObserverEntry], {} as IntersectionObserver)));
const rows = () => within(within(section()).getByRole('list', { name: '전체 레포' })).getAllByRole('listitem').map((li) => li.querySelector('a')!.textContent);
const names = (n: number, from = 1) => Array.from({ length: n }, (_, i) => `repo-${i + from}`);
const github = (o: Partial<GitHubFx>) => {
  for (const id of ['1', '2']) all[id]!.github = githubFx(o);
};
const old = reposFx('x', 8);
const fresh = [repoFx('x/new'), ...old];
const ready = async () => {
  await settle(() => expect(within(section()).getByText(OLD)).toBeInTheDocument());
  await quiet();
};
/** 부른 때부터 나간 프로필 · 잔디 조회. 앱 셸의 조회(알림 수 · 가벼운 조회)는 빼고 센다 */
function watchAsks() {
  const spy = vi.spyOn(globalThis, 'fetch');
  const from = spy.mock.calls.length;
  return () =>
    spy.mock.calls.slice(from).flatMap(([, init]) => {
      const q = String((init as RequestInit | undefined)?.body ?? '');
      if (q.includes('github {')) return ['github'];
      return /profile\(memberId|ActivityLog\(/.test(q) ? ['그 밖'] : [];
    });
}
/** 옛 값을 받은 뒤 서버가 새 값을 가진다 */
const openOld = async (path: string) => {
  github({ repositories: old, refreshing: true });
  const view = open(path);
  await ready();
  return view;
};

describe('GitHub 구역을 열 때 최신으로', () => {
  it.each([ME, OTHER])('PF1: 화면 밖이면 안내 없이 바뀐다. 이 구역의 조회 하나만 더 나간다 (%s)', async (path) => {
    await openOld(path);
    github({ repositories: fresh, fetchedAt: NEW_AT });
    const asks = watchAsks();
    await pass(2 * S);
    expect(rows()).toEqual(['new', ...names(5)]);
    expect(within(section()).getByText(NEW)).toBeInTheDocument();
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
    await pass(30 * S);
    expect(asks()).toEqual(['github']);
    expect(toasts()).toEqual([]);
  });

  it('PF2: 보는 중에 줄이 바뀌면 그대로 두고 안내를 띄운다. 누르면 바뀌고, 펼친 목록은 그대로, 초점은 제목', async () => {
    await openOld(OTHER);
    fireEvent.click(within(section()).getByRole('button', { name: '더 보기' }));
    show(true);
    github({ repositories: fresh, fetchedAt: NEW_AT });
    await pass(2 * S);
    expect(screen.getByText(NOTICE)).toHaveAttribute('role', 'status');
    expect(rows()).toEqual(names(8));
    expect(within(section()).getByText(OLD)).toBeInTheDocument();
    const asks = watchAsks();
    fireEvent.click(screen.getByRole('button', UPDATE));
    await quiet();
    expect(rows()).toEqual(['new', ...names(8)]);
    expect(within(section()).getByText(NEW)).toBeInTheDocument();
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
    expect(toasts()).toEqual([UPDATED]);
    expect(within(section()).getByRole('heading', { level: 2, name: 'GitHub' })).toHaveFocus();
    expect(asks()).toEqual([]);
  });

  it('PF3: 누르지 않고 구역이 화면을 벗어나면 안내가 없어지고 바뀐다. 토스트는 없다', async () => {
    await openOld(OTHER);
    show(true);
    github({ repositories: fresh, fetchedAt: NEW_AT });
    await pass(2 * S);
    expect(screen.getByText(NOTICE)).toBeInTheDocument();
    show(false);
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
    expect(rows()[0]).toBe('new');
    expect(toasts()).toEqual([]);
  });

  it('PF4: 보는 중이어도 별 수와 기준 시각만 바뀌면 안내 없이 바뀐다', async () => {
    await openOld(OTHER);
    show(true);
    github({ repositories: [{ ...old[0]!, stargazerCount: 7 }, ...old.slice(1)], fetchedAt: NEW_AT });
    await pass(2 * S);
    expect(within(section()).getByText('별 7개')).toBeInTheDocument();
    expect(within(section()).getByText(NEW)).toBeInTheDocument();
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });

  describe('PF5: 처음 받는 중', () => {
    const busy = () => section().querySelector('[aria-busy="true"]');
    const FAILED = 'GitHub 정보를 불러오지 못했어요.';
    beforeEach(() => {
      all['2']!.github = { ...githubEmptyFx('NOT_LOADED'), refreshing: true };
    });

    it('뼈대를 보이다가 목록이 오면 보는 중이어도 바로 보인다', async () => {
      open(OTHER);
      await settle(() => expect(busy()).not.toBeNull());
      await quiet();
      expect(busy()).not.toBeNull();
      show(true);
      github({ repositories: old });
      await pass(2 * S);
      expect(rows()).toEqual(names(6));
      expect(busy()).toBeNull();
      expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
    });

    it('다섯 번 모두 오지 않으면 그때 못 불러왔다고 한다', async () => {
      open(OTHER);
      await settle(() => expect(busy()).not.toBeNull());
      for (const s of [2, 3, 3, 3]) await pass(s * S);
      expect(busy()).not.toBeNull();
      expect(screen.queryByText(FAILED)).not.toBeInTheDocument();
      await pass(3 * S);
      expect(busy()).toBeNull();
      expect(within(section()).getByText(FAILED)).toBeInTheDocument();
    });

    it('서버가 더 받지 않으면(false) 바로 그렇게 말한다', async () => {
      open(OTHER);
      await settle(() => expect(busy()).not.toBeNull());
      all['2']!.github = githubEmptyFx('NOT_LOADED');
      await pass(2 * S);
      expect(within(section()).getByText(FAILED)).toBeInTheDocument();
    });
  });

  it.each(['RATE_LIMITED', 'INTERNAL'])('PF6: 다시 조회가 %s여도 목록이 그대로고 오류 글이 없다', async (code) => {
    await openOld(OTHER);
    backend.on('profile', () => {
      throw backendError(code);
    });
    const asks = watchAsks();
    await pass(2 * S);
    await pass(60 * S);
    expect(asks()).toEqual(Array(code === 'RATE_LIMITED' ? 1 : 5).fill('github'));
    expect(rows()).toEqual(names(6));
    expect(within(section()).getByText(OLD)).toBeInTheDocument();
    expect(section()).not.toHaveTextContent('불러오지 못했어요');
    expect(toasts()).toEqual([]);
  });

  it('잔디 [새로고침] 뒤에 받은 답이 refreshing이면 다시 이어서 묻는다', async () => {
    github({ repositories: old });
    open(ME);
    await ready();
    backend.on('refreshMyGrass', () => {
      github({ repositories: old, refreshing: true });
      return { fetchedAt: NEW_AT, nextAvailableAt: '2026-10-01T10:12:00' };
    });
    fireEvent.click(screen.getByRole('button', { name: /^새로고침/ }));
    await settle(() => expect(toasts()).toEqual(['잔디를 다시 불러왔어요.']));
    await quiet();
    github({ repositories: fresh, fetchedAt: NEW_AT });
    await pass(2 * S);
    expect(rows()[0]).toBe('new');
    expect(count('refreshMyGrass')).toBe(1);
    expect(screen.queryByText(NOTICE)).not.toBeInTheDocument();
  });
});
