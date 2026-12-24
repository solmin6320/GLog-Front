import { act, screen, waitFor, within } from '@testing-library/react';
import { installHome } from '@/test/fixtures/home';
import { boardFixture, installBoard, POST_ID } from '@/test/fixtures/posts';
import { renderRoute } from '@/test/render';
import { TABS } from './bottomTabs';

/**
 * 휴대폰 하단 탭 화면 옆으로 밀기 (흐름문구 36-9 S1 ~ S11 · 시각규격 24절).
 * S12(실제 기기의 가장자리 뒤로 가기 · 세로 스크롤)와 S9의 스크롤 자리, touch-action은 jsdom에 없다 — 실제 브라우저에서 본다.
 */

let width = 375;
let reduce = false;

beforeEach(() => {
  width = 375;
  reduce = false;
  installHome();
  installBoard(boardFixture());
  vi.spyOn(window, 'innerWidth', 'get').mockImplementation(() => width);
  const real = window.matchMedia;
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...real(query),
    matches: query.includes('prefers-reduced-motion') ? reduce : query === '(max-width: 767px)' && width <= 767,
  }));
});

type Point = [x: number, y: number];
let clock = 0;

function fire(type: string, target: Element, [clientX, clientY]: Point, o: PointerEventInit = {}) {
  // 테스트 환경에는 PointerEvent가 없다
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY });
  const props = { pointerId: 1, pointerType: 'touch', isPrimary: true, ...o, timeStamp: clock };
  for (const [name, value] of Object.entries(props)) Object.defineProperty(e, name, { value });
  act(() => void target.dispatchEvent(e));
}

/** 첫 점에서 눌러 나머지 점을 지난다. 한 걸음 200ms — 튕김이 아닌 느린 밀기 */
function drag(target: Element, points: Point[], o: PointerEventInit = {}, step = 200) {
  const [first, ...rest] = points as [Point, ...Point[]];
  fire('pointerdown', target, first, o);
  for (const p of rest) {
    clock += step;
    fire('pointermove', target, p, o);
  }
  return points[points.length - 1]!;
}
function swipe(target: Element, points: Point[], o: PointerEventInit = {}, step?: number) {
  const last = drag(target, points, o, step);
  clock += step ?? 200;
  fire('pointerup', target, last, o);
}
/** 가로로 dx만큼 */
const across = (dx: number, from = dx < 0 ? 300 : 60): Point[] => [[from, 300], [from + dx / 2, 300], [from + dx, 300]];

const main = () => screen.findByRole('main');
const stage = async () => (await main()).parentElement!;
const nav = () => screen.getByRole('navigation', { name: '주요 메뉴' });
const currentTab = () => within(nav()).getAllByRole('link').filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.textContent);
/** 옮기기 200ms가 지나도 그대로인지 */
const settle = () => act(() => new Promise((r) => setTimeout(r, 260)));

type Router = ReturnType<typeof renderRoute>['router'];
const urlOf = (router: Router) => router.state.location.pathname + router.state.location.search;
/** 주소와 화면(판이 쉬는 상태)이 모두 바뀔 때까지 */
const arrive = (router: Router, url: string) =>
  waitFor(() => {
    expect(urlOf(router)).toBe(url);
    const active = TABS.find((t) => t.to === url);
    if (active) expect(currentTab()).toEqual([active.label]);
    expect(document.querySelector('.dragging')).toBeNull();
  });
async function expectStay(router: Router, url: string) {
  await settle();
  expect(urlOf(router)).toBe(url);
}

describe('하단 탭 밀기', () => {
  it('S1 홈에서 왼쪽 30% → /weekly · 내 활동 강조, 오른쪽 → 홈', async () => {
    const { router } = renderRoute('/');
    swipe(await main(), across(-113));
    await arrive(router, '/weekly');
    expect(currentTab()).toEqual(['내 활동']);
    swipe(await main(), across(113));
    await arrive(router, '/');
    expect(currentTab()).toEqual(['홈']);
  });

  // 화면을 여러 번 옮겨 무거우므로 방향마다 나눈다
  it.each([
    { name: '왼쪽으로 홈 → 공지', dx: -150, order: [0, 1, 2, 3, 4] },
    { name: '오른쪽으로 공지 → 홈', dx: 150, order: [4, 3, 2, 1, 0] },
  ])('S2 $name: 차례와 가는 곳이 탭 링크의 href와 같다', async ({ dx, order }) => {
    const { router } = renderRoute(TABS[order[0]!]!.to);
    await main();
    const hrefs = within(nav()).getAllByRole('link').map((a) => a.getAttribute('href') ?? '');
    expect(hrefs).toEqual(TABS.map((t) => t.to));
    for (const i of order.slice(1)) {
      swipe(await main(), across(dx));
      await arrive(router, hrefs[i]!);
    }
  });

  it('S3 끝 탭: 홈에서 오른쪽 · 공지에서 왼쪽은 그대로. 판은 최대 32, 옆 탭 이름 없음', async () => {
    const { router } = renderRoute('/');
    const el = await stage();
    const last = drag(await main(), across(200));
    expect(el.style.transform).toBe('translateX(32px)');
    expect(document.querySelector('.gutter')).toBeInTheDocument();
    expect(document.querySelector('.gutter')).toHaveTextContent('');
    fire('pointerup', await main(), last);
    await expectStay(router, '/');

    await act(() => router.navigate('/notices'));
    swipe(await main(), across(-200));
    await expectStay(router, '/notices');
  });

  it.each(['/warnings', '/teams/1', '/teams/new', '/posts/new', `/posts/${POST_ID.redisTtl}`, '/profile/me'])(
    'S4 탭이 여는 화면이 아니면(%s) 그대로',
    async (path) => {
      const { router } = renderRoute(path);
      const el = await stage();
      expect(el).not.toHaveClass('swipeable');
      drag(await main(), across(-200));
      expect(el.style.transform).toBe('');
      fire('pointerup', await main(), [100, 300]);
      await expectStay(router, path);
    },
  );

  it('S5 세로로 시작하면 옆으로 꺾어도 그대로 · 20% 그대로 · 되돌려 떼면 그대로', async () => {
    const { router } = renderRoute('/weekly');
    const el = await stage();
    drag(await main(), [[300, 500], [292, 480], [150, 400], [100, 300]]);
    expect(el.style.transform).toBe('');
    fire('pointerup', await main(), [100, 300]);
    await expectStay(router, '/weekly');

    swipe(await main(), across(-75));
    await expectStay(router, '/weekly');
    expect(el.style.transform).toBe('');

    swipe(await main(), [[300, 300], [187, 300], [250, 300], [298, 300]]);
    await expectStay(router, '/weekly');
  });

  it('S5 30 ~ 45°는 세로다 — 브라우저가 스크롤하지 않는 각도라 직접 스크롤하고 탭은 그대로', async () => {
    const { router } = renderRoute('/weekly');
    const by = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    swipe(await main(), [[300, 500], [260, 466], [180, 400], [100, 390]]);
    expect(by.mock.calls).toEqual([[0, 34], [0, 66], [0, 10]]);
    await expectStay(router, '/weekly');
  });

  it('가로로 정해진 동안만 touchmove를 막는다 (넘치지 않는 스크롤 상자 안)', async () => {
    renderRoute('/weekly');
    const el = await main();
    const touchmove = () => {
      const e = new Event('touchmove', { bubbles: true, cancelable: true });
      el.dispatchEvent(e);
      return e.defaultPrevented;
    };
    fire('pointerdown', el, [300, 300]);
    expect(touchmove()).toBe(false);
    fire('pointermove', el, [280, 300]);
    expect(touchmove()).toBe(true);
    fire('pointercancel', el, [280, 300]);
    expect(touchmove()).toBe(false);
  });

  it('S5 빠른 튕김(40px 이상)은 옮긴다', async () => {
    const { router } = renderRoute('/weekly');
    swipe(await main(), across(-60), {}, 20);
    await arrive(router, '/teams');
  });

  it('S6 경로 표시 줄(넘칠 때) · 게시판 종류 탭에서 시작하면 그대로, 넘치지 않는 경로 줄은 된다', async () => {
    const { router } = renderRoute('/posts?type=troubleshooting');
    const seg = await screen.findByRole('tablist');
    swipe(seg, across(-200));
    await expectStay(router, '/posts?type=troubleshooting');

    const crumbs = screen.getByRole('navigation', { name: '현재 위치' }).querySelector('ol')!;
    crumbs.style.overflowX = 'auto';
    const wide = vi.spyOn(crumbs, 'scrollWidth', 'get').mockReturnValue(500);
    vi.spyOn(crumbs, 'clientWidth', 'get').mockReturnValue(375);
    swipe(crumbs.querySelector('a')!, across(-200));
    await expectStay(router, '/posts?type=troubleshooting');
    wide.mockReturnValue(375);
    swipe(crumbs.querySelector('a')!, across(-200));
    await arrive(router, '/notices');
  });

  it('S6 data-no-tab-swipe를 단 부품 안에서 시작하면 그대로 (활동 내역 그래프가 다는 표시)', async () => {
    const { router } = renderRoute('/weekly');
    const el = await main();
    el.firstElementChild!.setAttribute('data-no-tab-swipe', '');
    swipe(el.firstElementChild!, across(-200));
    await expectStay(router, '/weekly');
  });

  it('S7 양 끝 24px 안에서 시작하면 그대로', async () => {
    const { router } = renderRoute('/weekly');
    swipe(await main(), across(200, 23));
    await expectStay(router, '/weekly');
    swipe(await main(), across(-200, 352));
    await expectStay(router, '/weekly');
    swipe(await main(), across(-200, 351));
    await arrive(router, '/teams');
  });

  it('S8 드로어 · 헤더 검색이 열려 있으면 그대로', async () => {
    const { router, user } = renderRoute('/weekly');
    await user.click(await screen.findByRole('button', { name: '전체 메뉴 열기' }));
    swipe(document.querySelector('main')!, across(-200));
    await expectStay(router, '/weekly');
    await user.keyboard('{Escape}');

    await user.click(screen.getAllByRole('button', { name: '글 · 회원 검색' })[0]!);
    const input = await screen.findByRole('combobox');
    await user.type(input, 're');
    act(() => input.blur());
    swipe(await main(), across(-200));
    await expectStay(router, '/weekly');
    expect(input).toHaveValue('re');
  });

  it('S8 대화상자가 열려 있으면 그대로(뒤 화면 스크롤을 잠근 층)', async () => {
    const { router } = renderRoute('/weekly');
    const el = await main();
    document.body.classList.add('scroll-locked');
    swipe(el, across(-200));
    document.body.classList.remove('scroll-locked');
    await expectStay(router, '/weekly');
  });

  it('36-4 글자 칸에 초점이 있으면 그대로', async () => {
    const { router } = renderRoute('/posts');
    const box = await screen.findByRole('searchbox', { name: '게시판 검색' });
    act(() => box.focus());
    const url = urlOf(router);
    swipe(await main(), across(-200));
    await expectStay(router, url);
  });

  it('36-4 두 손가락이면 밀던 것도 그만둔다', async () => {
    const { router } = renderRoute('/weekly');
    const el = await main();
    drag(el, across(-200));
    fire('pointerdown', el, [200, 200], { pointerId: 2, isPrimary: false });
    fire('pointerup', el, [100, 300]);
    await expectStay(router, '/weekly');

  });

  it('36-4 확대한 화면에서는 시작하지 않고, 한 손가락으로 옆으로 볼 수 있게 touch-action도 푼다', async () => {
    const viewport = Object.assign(new EventTarget(), { scale: 1 });
    vi.stubGlobal('visualViewport', viewport);
    const { router } = renderRoute('/weekly');
    const el = await stage();
    // 확대 감시(useSyncExternalStore)는 그린 뒤에 붙는다 → 붙을 때까지 다시 알린다
    const zoom = (scale: number, check: () => void) =>
      waitFor(() => {
        viewport.scale = scale;
        act(() => void viewport.dispatchEvent(new Event('resize')));
        check();
      });
    expect(el).toHaveClass('swipeable');
    await zoom(2, () => expect(el).not.toHaveClass('swipeable'));
    swipe(await main(), across(-200));
    await expectStay(router, '/weekly');
    await zoom(1, () => expect(el).toHaveClass('swipeable'));
    vi.unstubAllGlobals();
  });

  it('브라우저가 스크롤로 가져가면(pointercancel) 제자리로 돌아온다', async () => {
    const { router } = renderRoute('/weekly');
    const el = await stage();
    drag(await main(), across(-200));
    expect(el.style.transform).toBe('translateX(-200px)');
    fire('pointercancel', await main(), [0, 0]);
    await expectStay(router, '/weekly');
    expect(el.style.transform).toBe('');
    expect(el).not.toHaveClass('dragging');
  });

  it('S9 기록은 쌓인다 — 밀어서 팀으로 간 뒤 뒤로 가기는 내 활동', async () => {
    const { router } = renderRoute('/weekly');
    swipe(await main(), across(-150));
    await arrive(router, '/teams');
    expect(router.state.historyAction).toBe('PUSH');
    await act(() => router.navigate(-1));
    await arrive(router, '/weekly');
    // 뒤로 가기에서는 판이 움직이지 않는다
    expect((await stage()).style.transform).toBe('');
    expect(await stage()).not.toHaveClass('entering');
  });

  it('S10 768 이상 · 마우스 · 펜은 아무 일도 없다', async () => {
    const { router } = renderRoute('/weekly');
    const el = await stage();
    for (const pointerType of ['mouse', 'pen']) {
      drag(await main(), across(-200), { pointerType });
      expect(el.style.transform).toBe('');
      fire('pointerup', await main(), [100, 300], { pointerType });
    }
    width = 768;
    swipe(await main(), across(-400, 600));
    await expectStay(router, '/weekly');
  });

  it('S11 움직임 줄이기: 판은 따라오지 않고 떼면 바로 바뀐다', async () => {
    reduce = true;
    const { router } = renderRoute('/');
    const el = await stage();
    const last = drag(await main(), across(-150));
    expect(el.style.transform).toBe('');
    expect(document.querySelector('.gutter')).toBeNull();
    fire('pointerup', await main(), last);
    await arrive(router, '/weekly');
    expect(el).not.toHaveClass('entering');
  });

  it('24절 1항: 따라오며 옆 탭 이름(25%부터 초록), 떼면 막대가 먼저 옮고 200ms 동안 새 밀기는 받지 않는다. 쉴 때 transform이 남지 않는다', async () => {
    const { router } = renderRoute('/');
    const el = await stage();
    const target = await main();
    const bar = () => nav().querySelector<HTMLElement>('.bar')!.style.getPropertyValue('--i');
    const label = () => document.querySelector<HTMLElement>('.gutter .label')!;

    fire('pointerdown', target, [300, 300]);
    clock += 200;
    fire('pointermove', target, [268, 300]);
    expect(el.style.transform).toBe('translateX(-32px)');
    expect(label()).toHaveTextContent('내 활동');
    expect(label().closest('[aria-hidden="true"]')).not.toBeNull();
    expect(label().style.opacity).toBe('0.5');
    expect(label().style.transform).toBe('translateX(359px)');
    expect(label()).not.toHaveClass('ready');
    clock += 200;
    fire('pointermove', target, [206, 300]);
    expect(label()).toHaveClass('ready');
    expect(bar()).toBe('0');

    clock += 200;
    fire('pointerup', target, [206, 300]);
    expect(el.style.transform).toBe('translateX(-375px)');
    expect(bar()).toBe('1');
    expect(currentTab()).toEqual(['홈']);
    // 움직이는 중 새 밀기
    swipe(target, across(-200));
    await arrive(router, '/weekly');
    expect(el.style.transform).toBe('');
    expect(el).not.toHaveClass('dragging');
    expect(document.querySelector('.gutter')).toBeNull();
    await expectStay(router, '/weekly');
  });

  it('36-5 가로로 민 뒤의 click은 누르기가 아니다. 새로 누르면 눌린다', async () => {
    const { router } = renderRoute('/weekly');
    await main();
    const link = within(nav()).getByRole('link', { name: '공지' });
    swipe(await main(), across(-40));
    act(() => link.click());
    await expectStay(router, '/weekly');
    fire('pointerdown', link, [350, 700]);
    fire('pointerup', link, [350, 700]);
    act(() => link.click());
    await arrive(router, '/notices');
  });

  it('강조가 없는 화면에는 막대가 없고, 누르기로 옮겨도 판은 움직이지 않는다', async () => {
    const { router, user } = renderRoute('/profile/me');
    await main();
    expect(nav().querySelector('.bar')).toBeNull();
    await user.click(within(nav()).getByRole('link', { name: '팀' }));
    await waitFor(() => expect(currentTab()).toEqual(['팀']));
    expect(urlOf(router)).toBe('/teams');
    expect(nav().querySelector<HTMLElement>('.bar')!.style.getPropertyValue('--i')).toBe('2');
    expect(await stage()).not.toHaveClass('dragging');
    expect(await stage()).not.toHaveClass('entering');
  });
});
