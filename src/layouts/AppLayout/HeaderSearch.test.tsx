import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApolloProvider } from '@apollo/client/react';
import { createMemoryRouter, Link, Outlet, RouterProvider } from 'react-router';
import { bridgeFetch } from '@/mocks/bridge/transport';
import { createApolloClient } from '@/shared/api/client';
import { backend, backendError } from '@/test/backend';
import { HeaderSearch } from './HeaderSearch';

// 헤더 검색 단독 테스트 — 전체 앱(세션 · 화면) 없이 메모리 라우터의 자리표시 경로와 Apollo(브리지 → 가짜 백엔드)만 쓴다.

function Shell() {
  return (
    <>
      <header>
        <Link to="/posts">게시판 메뉴</Link>
        <HeaderSearch />
      </header>
      <main>
        <Outlet />
      </main>
    </>
  );
}

function setup(path = '/') {
  const router = createMemoryRouter(
    [
      {
        element: <Shell />,
        children: [
          { path: '/', element: <textarea aria-label="본문" /> },
          { path: '/posts', element: <p>게시판</p> },
          { path: '/profile/:id', element: <p>프로필</p> },
        ],
      },
    ],
    { initialEntries: [path] },
  );
  const user = userEvent.setup();
  const client = createApolloClient({ fetch: bridgeFetch });
  render(
    <ApolloProvider client={client}>
      <RouterProvider router={router} />
    </ApolloProvider>,
  );
  const url = () => `${router.state.location.pathname}${router.state.location.search}`;
  return { user, router, url, client };
}

// 넓은 화면 검색창 버튼 · 좁은 화면 돋보기 버튼 모두 이름이 "글 · 회원 검색" (QA 2026-12-08 U8) — DOM 순서상 검색창이 먼저
const trigger = () => screen.getAllByRole('button', { name: '글 · 회원 검색' })[0]!;
const combobox = () => screen.getByRole('combobox', { name: '글 · 회원 검색' });
const options = () => screen.getAllByRole('option');
/** E-61 · E-63 메시지 줄 (입력칸 설명의 앞쪽) · 회원 숨김 알림 — 둘 다 role="status"라 자리로 가른다 */
const message = () => document.getElementById(combobox().getAttribute('aria-describedby')!.split(' ')[0]!)!;
const announced = () => screen.getAllByRole('status').find((el) => el !== message())!;
const selected = () => screen.getByRole('option', { selected: true });

async function openAndType(user: ReturnType<typeof userEvent.setup>, text: string) {
  await user.click(trigger());
  await user.type(combobox(), text);
}

describe('HeaderSearch — 열기 · 닫기', () => {
  it('닫힘: "글 · 회원 검색" + 오른쪽 끝 "/" 키 표시 검색창, 콤보박스 없음 (W-02 · 흐름문구 18절 T4 · 시각규격 10-4)', () => {
    setup();
    expect(screen.getByRole('search')).toBeInTheDocument();
    // 이름은 보이는 글자에서 — aria-label로 덮지 않는다(WCAG 2.5.3)
    expect(trigger()).not.toHaveAttribute('aria-label');
    expect(trigger()).toHaveAttribute('aria-keyshortcuts', '/');
    // toHaveTextContent는 aria-hidden 안 글자도 센다 → "글 · 회원 검색" 뒤에 키 표시 "/"
    expect(trigger()).toHaveTextContent(/^글 · 회원 검색\/$/);
    expect(trigger()).not.toHaveTextContent('를 눌러');
    // 키 표시 "/"는 꾸밈 — 감싸는 요소가 aria-hidden
    const kbd = trigger().querySelector('kbd');
    expect(kbd).toHaveTextContent('/');
    expect(kbd?.closest('[aria-hidden="true"]')).not.toBeNull();
    // 좁은 화면 돋보기도 같은 이름 · 같은 단축키
    const mobile = screen.getAllByRole('button', { name: '글 · 회원 검색' })[1]!;
    expect(mobile).toHaveAttribute('aria-keyshortcuts', '/');
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('입력 중에는 "/" 키 표시가 없고 같은 자리에 Esc (시각규격 10-4)', async () => {
    const { user } = setup();
    await user.click(trigger());
    expect(combobox()).toHaveFocus();
    expect(screen.queryByText('/', { selector: 'kbd' })).toBeNull();
    expect(screen.getByText('Esc', { selector: 'kbd' }).closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('ACC-HS-01 본문에서 / → 열리고 입력칸에 /가 들어가지 않는다', async () => {
    const { user } = setup();
    await user.keyboard('/');
    expect(combobox()).toHaveFocus();
    expect(combobox()).toHaveValue('');
    expect(screen.getByText('Esc')).toBeInTheDocument();
  });

  it('클릭으로 열면 빈 입력: 제안 목록 없이 안내 줄만', async () => {
    const { user } = setup();
    await user.click(trigger());
    expect(combobox()).toHaveFocus();
    expect(combobox()).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.getByText('글은 제목 · 내용 · 태그로, 회원은 닉네임 · 아이디로 찾아요. 팀은 찾지 않아요.')).toBeInTheDocument();
    // 회원 줄에서 Enter는 프로필 열기라 '검색'이 아니라 '선택'이다 (흐름문구 29-9 T8)
    expect(screen.getByText('이동')).toHaveTextContent('↑ ↓ 이동');
    expect(screen.getByText('선택')).toHaveTextContent('Enter 선택');
  });

  it('좁은 화면용 돋보기 버튼으로도 열린다 (ACC-HS-15)', async () => {
    const { user } = setup();
    await user.click(screen.getAllByRole('button', { name: '글 · 회원 검색' })[1]!);
    expect(combobox()).toHaveFocus();
  });

  it('ACC-HS-02 textarea에 포커스가 있으면 / 가 글자로 들어간다', async () => {
    const { user } = setup();
    await user.click(screen.getByLabelText('본문'));
    await user.keyboard('/');
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.getByLabelText('본문')).toHaveValue('/');
  });

  it('ACC-HS-02 열린 모달이 있으면 / 를 가로채지 않는다', async () => {
    const { user } = setup();
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    document.body.appendChild(dialog);
    await user.keyboard('/');
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    dialog.remove();
  });

  it('ACC-HS-03 한글 조합 중이면 가로채지 않는다', () => {
    setup();
    fireEvent.keyDown(document.body, { key: '/', isComposing: true });
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('ACC-HS-10 Esc → 닫히고 입력이 비워지며 검색창으로 포커스가 돌아온다', async () => {
    const { user } = setup();
    await openAndType(user, 'Redis');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(trigger()).toHaveFocus();
    await user.click(trigger());
    expect(combobox()).toHaveValue('');
  });

  it('ACC-HS-10 바깥 클릭 → 닫힌다', async () => {
    const { user, url } = setup();
    await openAndType(user, 'Redis');
    await user.click(screen.getByLabelText('본문'));
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(url()).toBe('/');
  });

  // 누르는 순간 닫히면 1024 이상에서 밀려 있던 메뉴가 손을 떼기 전에 움직여 클릭이 빗나간다 (사용자 요청 2026-12-26)
  it('연 채로 헤더 메뉴를 누르면 손을 뗄 때까지 열려 있다가, 한 번에 그 화면으로 가며 닫힌다', async () => {
    const { user, url } = setup();
    await openAndType(user, 'Redis');
    const menu = screen.getByRole('link', { name: '게시판 메뉴' });
    await user.pointer({ keys: '[MouseLeft>]', target: menu });
    expect(menu).toHaveFocus(); // 초점은 이미 메뉴로 갔다 — 그래도 아직 닫지 않는다
    expect(combobox()).toHaveValue('Redis');
    await user.pointer('[/MouseLeft]');
    expect(url()).toBe('/posts');
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('밖을 누르다 스크롤로 바뀌거나(pointercancel) 오른쪽 단추를 눌러도 닫힌다', async () => {
    const { user } = setup();
    const body = screen.getByLabelText('본문');
    await openAndType(user, 'Redis');
    fireEvent.pointerDown(body);
    expect(combobox()).toBeInTheDocument();
    fireEvent.pointerCancel(body);
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    await openAndType(user, 'Redis');
    await user.pointer({ keys: '[MouseRight]', target: body });
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('767 이하: 본문 가림이 하단 탭을 덮지 않아 탭을 바로 누를 수 있다', async () => {
    const fsModule = 'node:fs';
    const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as { readFileSync: (path: string, encoding: 'utf8') => string };
    const css = readFileSync('src/layouts/AppLayout/HeaderSearch.module.css', 'utf8');
    expect(css).toMatch(/max-width: 767px\)\s*\{\s*\.scrim\s*\{\s*bottom:\s*calc\(56px \+ env\(safe-area-inset-bottom\)\)/);
  });

  it('포커스가 검색 영역 밖으로 나가면 닫힌다 (Tab)', async () => {
    const { user } = setup();
    await openAndType(user, 'Redis');
    act(() => screen.getByLabelText('본문').focus());
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('칸의 테두리 · 돋보기 자리를 눌러도 입력칸 포커스와 글자가 그대로다 (767 이하 칸 44가 누름 영역)', async () => {
    const { user } = setup();
    await openAndType(user, 'Redis');
    const field = combobox().parentElement!;
    const down = fireEvent.mouseDown(field);
    expect(down).toBe(false); // preventDefault — 포커스가 body로 빠지지 않는다
    expect(combobox()).toHaveFocus();
    expect(combobox()).toHaveValue('Redis');
    // 입력칸 자체는 막지 않는다(글자 위치 지정)
    expect(fireEvent.mouseDown(combobox())).toBe(true);
  });

  // jsdom은 미디어 조건을 계산하지 않고 vitest는 CSS 모듈을 처리하지 않아 파일을 직접 읽는다(Drawer.test와 같은 방법).
  it('767 이하: 열린 칸 높이 44 · 입력 글자 16 · 제안 줄 최소 44 (시각규격 5절 입력칸, 사용자 결정 12-14)', async () => {
    const fsModule = 'node:fs';
    const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as {
      readFileSync: (path: string, encoding: 'utf8') => string;
    };
    const css = readFileSync('src/layouts/AppLayout/HeaderSearch.module.css', 'utf8'); // 저장소 뿌리 기준
    const start = css.indexOf('@media screen and (max-width: 767px)');
    expect(start).toBeGreaterThan(-1);
    const media = css.slice(start, css.indexOf('@media screen and (min-width: 768px)'));
    const rule = (sel: string) => new RegExp(`${sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\{([^}]*)\\}`).exec(media)?.[1] ?? '';
    expect(rule('.open .field')).toMatch(/height:\s*var\(--tap\);/);
    expect(rule('.open .input')).toMatch(/font-size:\s*var\(--fs-lg\);/);
    expect(rule('.option')).toMatch(/min-height:\s*var\(--tap\);/);
  });

  it('닫기 버튼(좁은 화면) → 닫힌다', async () => {
    const { user } = setup();
    await openAndType(user, 'Redis');
    await user.click(screen.getByRole('button', { name: '검색 닫기' }));
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });
});

describe('HeaderSearch — 제안 · 이동', () => {
  it('ACC-HS-05 "Redis" → 제안 3줄, ⓐ 기본 선택 · ARIA combobox', async () => {
    const { user } = setup();
    await openAndType(user, 'Redis');

    const box = combobox();
    const listbox = screen.getByRole('listbox', { name: '검색 제안' });
    expect(box).toHaveAttribute('aria-expanded', 'true');
    expect(box).toHaveAttribute('aria-controls', listbox.id);
    expect(box).toHaveAttribute('aria-autocomplete', 'list');

    expect(options().map((o) => o.getAttribute('aria-label'))).toEqual([
      'Redis 트러블슈팅에서 검색',
      'Redis 개발일지에서 검색',
      '#redis 태그 글 모아보기',
    ]);
    expect(within(screen.getByRole('group', { name: '게시판에서 찾기' })).getAllByRole('option')).toHaveLength(2);
    expect(within(screen.getByRole('group', { name: '태그' })).getAllByRole('option')).toHaveLength(1);

    expect(selected()).toHaveAccessibleName('Redis 트러블슈팅에서 검색');
    expect(box).toHaveAttribute('aria-activedescendant', selected().id);
    expect(box).toHaveFocus();
  });

  it('ACC-HS-07 Enter → /posts?type=troubleshooting&q=Redis, 닫힌다', async () => {
    const { user, url } = setup();
    await openAndType(user, 'Redis');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(url()).toBe('/posts?type=troubleshooting&q=Redis'));
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    expect(screen.getByText('게시판')).toBeInTheDocument();
  });

  it('ACC-HS-08 ↓ ↓ Enter → /posts?tag=redis (태그는 서버에 저장될 모양 — 흐름문구 21-3 ②)', async () => {
    const { user, url } = setup();
    await openAndType(user, 'Redis');
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(selected()).toHaveAccessibleName('#redis 태그 글 모아보기');
    expect(combobox()).toHaveAttribute('aria-activedescendant', selected().id);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(url()).toBe('/posts?tag=redis'));
  });

  it('↓ Enter → 개발일지, ↑는 처음에서 끝으로 돈다', async () => {
    const { user, url } = setup();
    await openAndType(user, 'Redis');
    await user.keyboard('{ArrowUp}');
    expect(selected()).toHaveAccessibleName('#redis 태그 글 모아보기');
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(selected()).toHaveAccessibleName('Redis 개발일지에서 검색');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(url()).toBe('/posts?type=devlog&q=Redis'));
  });

  it('ACC-HS-09 BD-01 개발일지 탭을 보던 중이면 ⓑ가 기본 선택', async () => {
    const { user, url } = setup('/posts?type=devlog');
    await user.keyboard('/');
    await user.type(combobox(), 'Redis');
    expect(selected()).toHaveAccessibleName('Redis 개발일지에서 검색');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(url()).toBe('/posts?type=devlog&q=Redis'));
  });

  it('제안 줄을 누르면 그 경로로 간다 · 마우스를 올리면 선택이 옮겨진다', async () => {
    const { user, url } = setup();
    await openAndType(user, 'Redis');
    const tag = screen.getByRole('option', { name: '#redis 태그 글 모아보기' });
    await user.hover(tag);
    expect(tag).toHaveAttribute('aria-selected', 'true');
    await user.click(tag);
    await waitFor(() => expect(url()).toBe('/posts?tag=redis'));
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('ACC-HS-12 앞뒤 공백 제거 / 공백만이면 무동작', async () => {
    const { user, url } = setup();
    await openAndType(user, '   ');
    await user.keyboard('{Enter}');
    expect(url()).toBe('/');
    expect(combobox()).toBeInTheDocument();
    expect(message()).toHaveTextContent('');

    await user.type(combobox(), 'Redis  ');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(url()).toBe('/posts?type=troubleshooting&q=Redis'));
  });

  it('ACC-HS-13 "C++ 에러" → q가 인코딩되고 원문으로 복원된다', async () => {
    const { user, router } = setup();
    await openAndType(user, 'C++ 에러');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/posts'));
    expect(router.state.location.search).not.toContain(' ');
    expect(new URLSearchParams(router.state.location.search).get('q')).toBe('C++ 에러');
  });

  it('검색어가 #으로 시작하면 태그 줄은 #을 떼고 모은다', async () => {
    const { user, url } = setup();
    await openAndType(user, '#Redis');
    expect(screen.getByRole('option', { name: '#redis 태그 글 모아보기' })).toBeInTheDocument();
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    await waitFor(() => expect(url()).toBe('/posts?tag=redis'));
  });

  it('흐름문구 21-3 ② · 태그 줄은 글쓰기 태그와 같이 정리한 값(전각 → 반각 · 소문자)으로 보이고 그 값으로 간다', async () => {
    const { user, url } = setup();
    await openAndType(user, 'ＲＥＡＣＴ');
    expect(options().map((o) => o.getAttribute('aria-label'))).toEqual([
      'ＲＥＡＣＴ 트러블슈팅에서 검색',
      'ＲＥＡＣＴ 개발일지에서 검색',
      '#react 태그 글 모아보기',
    ]);
    await user.keyboard('{ArrowUp}{Enter}');
    await waitFor(() => expect(url()).toBe('/posts?tag=react'));
  });

  it('태그 규칙(20자)을 넘는 검색어면 태그 줄을 뺀다', async () => {
    const { user } = setup();
    await openAndType(user, 'a'.repeat(21));
    expect(options()).toHaveLength(2);
    expect(screen.queryByRole('group', { name: '태그' })).not.toBeInTheDocument();
  });
});

describe('HeaderSearch — 검증 · 네트워크', () => {
  it('ACC-HS-04 1자 → 제안 대신 "2자 이상 입력해 주세요.", Enter 무동작', async () => {
    const { user, url } = setup();
    await openAndType(user, 'R');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(combobox()).toHaveAttribute('aria-expanded', 'false');
    expect(message()).toHaveTextContent('2자 이상 입력해 주세요.');
    expect(combobox()).toHaveAccessibleDescription(expect.stringContaining('2자 이상 입력해 주세요.'));
    await user.keyboard('{Enter}');
    expect(url()).toBe('/');
    expect(combobox()).toHaveValue('R');
  });

  it('5-2-8 · 보이지 않는 글자(제로폭 · 소프트 하이픈)를 앞뒤에서 지운 뒤 2자로 본다', async () => {
    const { user, url } = setup();
    // 보이지 않는 글자만 = 빈 칸 = 안내 없음 · Enter 무동작
    await openAndType(user, '\u200B\u00AD');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(message()).toHaveTextContent('');
    await user.keyboard('{Enter}');
    expect(url()).toBe('/');

    // 보이는 글자 1자 = E-61
    await user.clear(combobox());
    await user.type(combobox(), 'R\u200B');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(message()).toHaveTextContent('2자 이상 입력해 주세요.');

    // 2자 = 제안, 보내는 검색어에는 보이지 않는 글자가 없다
    await user.clear(combobox());
    await user.type(combobox(), '\u200BRe\u00AD');
    expect(selected()).toHaveAccessibleName('Re 트러블슈팅에서 검색');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(url()).toBe('/posts?type=troubleshooting&q=Re'));
  });

  it('ACC-HS-11 50자에서 입력이 막히고 안내가 나온다', async () => {
    const { user } = setup();
    await openAndType(user, 'a'.repeat(51));
    expect(combobox()).toHaveAttribute('maxLength', '50');
    expect(combobox()).toHaveValue('a'.repeat(50));
    expect(message()).toHaveTextContent('검색어는 50자까지 쓸 수 있어요.');
    expect(options()).toHaveLength(2);
  });

  it('ACC-HS-06 게시판 · 태그 줄은 서버를 부르지 않는다 — 입력하는 동안 묻는 것은 회원 하나뿐', async () => {
    const { user } = setup();
    await openAndType(user, 'Redis 캐시');
    expect(options()).toHaveLength(3);
    await waitFor(() => expect(announced()).toHaveTextContent('맞는 회원이 없어요.'));
    await user.keyboard('{ArrowDown}{ArrowUp}');
    expect(backend.calls().filter((c) => c.field !== 'popularTags').map((c) => c.field)).toEqual(['searchMembers']);
  });
});

/** 헤더 회원 검색 (흐름문구 29-2 · 29-9 T1~T9, 사용자 결정 2026-12-14) */
describe('HeaderSearch — 회원', () => {
  const person = (id: string, nickname: string, githubLogin: string) => ({ id, nickname, githubLogin, profileImageUrl: null });
  const KIMS = [person('7', '김하늘', 'kim'), person('3', '김철수', 'kimcs'), person('9', '이영희', 'younghee-kim')];
  const asked = () => backend.calls('searchMembers').map((c) => c.args.query);
  const memberGroup = () => screen.getByRole('group', { name: '회원' });
  const memberNames = () => within(memberGroup()).getAllByRole('option').map((o) => o.getAttribute('aria-label'));
  const wait = (ms: number) => act(() => new Promise<void>((done) => setTimeout(done, ms)));

  /** 검색어마다 응답을 손으로 푼다 */
  function manual() {
    const pending = new Map<string, (rows: unknown[]) => void>();
    backend.on('searchMembers', ({ query }: Record<string, unknown>) => new Promise((resolve) => pending.set(String(query), resolve)));
    return async (query: string, rows: unknown[]) => {
      await waitFor(() => expect(pending.has(query)).toBe(true));
      await act(async () => pending.get(query)!(rows));
    };
  }

  it('T2 회원 3명: 맨 아래 "회원" 그룹에 서버 순서 그대로, 숨김 알림 "회원 3명을 찾았어요."', async () => {
    backend.on('searchMembers', KIMS);
    const { user } = setup();
    await openAndType(user, 'kim');
    await waitFor(() => expect(memberNames()).toEqual(['김하늘 @kim 프로필 보기', '김철수 @kimcs 프로필 보기', '이영희 @younghee-kim 프로필 보기']));
    expect(within(screen.getByRole('listbox', { name: '검색 제안' })).getAllByRole('group').map((g) => g.getAttribute('aria-labelledby'))).toHaveLength(3);
    expect(options()).toHaveLength(6);
    expect(options().slice(3)).toEqual(within(memberGroup()).getAllByRole('option'));
    expect(announced()).toHaveTextContent('회원 3명을 찾았어요.');
    // 아바타는 꾸밈
    expect(within(memberGroup()).getAllByRole('option')[0]!.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    // 최대 5명만 청한다
    expect(backend.calls('searchMembers')[0]!.args).toEqual({ query: 'kim', first: 5 });
  });

  it('T3 결과가 와도 선택은 게시판 줄 그대로 — 화살표 없이 Enter는 글 검색', async () => {
    const answer = manual();
    const { user, url } = setup();
    await openAndType(user, 'kim');
    const before = combobox().getAttribute('aria-activedescendant');
    await answer('kim', KIMS);
    await waitFor(() => expect(memberNames()).toHaveLength(3));
    expect(combobox()).toHaveAttribute('aria-activedescendant', before);
    expect(selected()).toHaveAccessibleName('kim 트러블슈팅에서 검색');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(url()).toBe('/posts?type=troubleshooting&q=kim'));
  });

  it('T4 ↓ 세 번 → Enter: 회원 1의 프로필. 검색이 닫히고 입력이 빈다. 게시판 표시(fromHeaderSearch)는 넘기지 않는다', async () => {
    backend.on('searchMembers', KIMS);
    const { user, url, router } = setup();
    await openAndType(user, 'kim');
    await waitFor(() => expect(memberNames()).toHaveLength(3));
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(selected()).toHaveAccessibleName('김하늘 @kim 프로필 보기');
    expect(combobox()).toHaveAttribute('aria-activedescendant', selected().id);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(url()).toBe('/profile/7'));
    expect(router.state.location.state).toBeNull();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    await user.click(trigger());
    expect(combobox()).toHaveValue('');
  });

  it('↑↓는 회원 끝에서 게시판 처음으로 돈다 · 회원 줄을 누르면 프로필', async () => {
    backend.on('searchMembers', KIMS);
    const { user, url } = setup();
    await openAndType(user, 'kim');
    await waitFor(() => expect(memberNames()).toHaveLength(3));
    await user.keyboard('{ArrowUp}');
    expect(selected()).toHaveAccessibleName('이영희 @younghee-kim 프로필 보기');
    await user.keyboard('{ArrowDown}');
    expect(selected()).toHaveAccessibleName('kim 트러블슈팅에서 검색');
    await user.click(screen.getByRole('option', { name: '김철수 @kimcs 프로필 보기' }));
    await waitFor(() => expect(url()).toBe('/profile/3'));
  });

  it('T5 1자 · "@a"는 묻지 않는다(회원 자리도 없다). "@ab"는 "ab"로 묻고 게시판 줄은 "@ab" 그대로', async () => {
    const { user } = setup();
    await openAndType(user, 'a');
    await wait(400);
    await user.clear(combobox());
    await user.type(combobox(), '@a');
    await wait(400);
    expect(asked()).toEqual([]);
    expect(options()[0]).toHaveAccessibleName('@a 트러블슈팅에서 검색');
    expect(screen.queryByText('회원')).not.toBeInTheDocument();
    await user.type(combobox(), 'b');
    await waitFor(() => expect(asked()).toEqual(['ab']));
    expect(options()[0]).toHaveAccessibleName('@ab 트러블슈팅에서 검색');
  });

  it('이모지 한 글자는 1자다 — 서버가 코드포인트로 세므로 묻지 않는다. "@@ab"는 서버가 하나를 떼도 "@ab"를 찾게 보낸다', async () => {
    const { user } = setup();
    await openAndType(user, '🌱');
    await wait(400);
    expect(asked()).toEqual([]);
    await user.clear(combobox());
    await user.type(combobox(), '@@ab');
    await waitFor(() => expect(asked()).toEqual(['@@ab']));
  });

  it('입력이 300ms 멈춘 뒤 한 번만 묻는다. 기다리는 동안 "회원을 찾는 중이에요."(listbox 밖 · 알림 없음)', async () => {
    const { user } = setup();
    await openAndType(user, 'kimch');
    expect(asked()).toEqual([]);
    const state = screen.getByText('회원을 찾는 중이에요.');
    expect(state.closest('[role="listbox"]')).toBeNull();
    expect(state.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(announced()).toHaveTextContent('');
    await waitFor(() => expect(asked()).toEqual(['kimch']));
  });

  it('T6 "ab" 응답이 늦게 와도 "abc" 결과만 보이고, "abc"를 기다리는 동안 "ab" 줄이 없다', async () => {
    const answer = manual();
    const { user } = setup();
    await openAndType(user, 'ab');
    await waitFor(() => expect(asked()).toEqual(['ab']));
    await user.type(combobox(), 'c');
    await waitFor(() => expect(asked()).toEqual(['ab', 'abc']));
    await answer('ab', [person('1', '늦은 사람', 'ab')]);
    await wait(50);
    expect(screen.queryByText('늦은 사람')).not.toBeInTheDocument();
    expect(screen.getByText('회원을 찾는 중이에요.')).toBeInTheDocument();
    await answer('abc', [person('2', '맞는 사람', 'abc')]);
    await waitFor(() => expect(memberNames()).toEqual(['맞는 사람 @abc 프로필 보기']));
  });

  it('검색어를 바꾸면 앞 결과는 바로 사라지고, 고른 회원이 새 결과에 또 있어도 선택은 게시판 줄이다', async () => {
    backend.on('searchMembers', KIMS);
    const { user } = setup();
    await openAndType(user, 'ki');
    await waitFor(() => expect(memberNames()).toHaveLength(3));
    await user.keyboard('{ArrowUp}');
    expect(selected()).toHaveAccessibleName('이영희 @younghee-kim 프로필 보기');
    await user.type(combobox(), 'm');
    expect(screen.queryByRole('group', { name: '회원' })).not.toBeInTheDocument();
    expect(selected()).toHaveAccessibleName('kim 트러블슈팅에서 검색');
    await waitFor(() => expect(memberNames()).toHaveLength(3));
    expect(selected()).toHaveAccessibleName('kim 트러블슈팅에서 검색');
  });

  it('목록을 스크롤한 채 검색어를 바꾸면 맨 위로 돌아가 기본 선택(게시판 줄)이 보인다', async () => {
    const { user } = setup();
    await openAndType(user, 'ki');
    const scroll = screen.getByRole('listbox').parentElement!;
    scroll.scrollTop = 120;
    await user.keyboard('{ArrowDown}');
    expect(scroll.scrollTop).toBe(120);
    await user.type(combobox(), 'm');
    expect(scroll.scrollTop).toBe(0);
  });

  it('같은 검색어를 다시 치면 쉬지 않고 바로 보인다 (29-5)', async () => {
    backend.on('searchMembers', KIMS);
    const { user } = setup();
    await openAndType(user, 'kim');
    await waitFor(() => expect(memberNames()).toHaveLength(3));
    await user.type(combobox(), 'x');
    expect(screen.queryByRole('group', { name: '회원' })).not.toBeInTheDocument();
    await user.keyboard('{Backspace}');
    expect(memberNames()).toHaveLength(3);
  });

  it.each([
    ['0명', () => [], '맞는 회원이 없어요.'],
    [
      '오류',
      () => {
        throw backendError('INTERNAL_ERROR');
      },
      '회원을 불러오지 못했어요.',
    ],
  ])('T7 %s: 글자는 listbox 밖에 보이고 숨김 알림으로 읽힌다. 빈 회원 그룹 없음 · 게시판 줄과 Enter는 그대로', async (_name, reply, text) => {
    backend.on('searchMembers', reply);
    const { user, url } = setup();
    await openAndType(user, 'kim');
    await waitFor(() => expect(announced()).toHaveTextContent(text));
    const shown = screen.getAllByText(text).find((el) => el !== announced())!;
    expect(shown.closest('[role="listbox"]')).toBeNull();
    expect(shown.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.queryByRole('group', { name: '회원' })).not.toBeInTheDocument();
    expect(options()).toHaveLength(3);
    expect(screen.queryByRole('button', { name: /다시/ })).not.toBeInTheDocument();
    // ↑↓는 상태 줄을 건너뛴다
    await user.keyboard('{ArrowUp}');
    expect(selected()).toHaveAccessibleName('#kim 태그 글 모아보기');
    await user.keyboard('{ArrowDown}{Enter}');
    await waitFor(() => expect(url()).toBe('/posts?type=troubleshooting&q=kim'));
  });

  it('오류 뒤 글자를 더하거나 지우면 다시 묻는다 (같은 검색어로 곧바로 돌아와도)', async () => {
    let broken = true;
    backend.on('searchMembers', () => {
      if (broken) throw backendError('INTERNAL_ERROR');
      return KIMS;
    });
    const { user } = setup();
    await openAndType(user, 'kim');
    await waitFor(() => expect(announced()).toHaveTextContent('회원을 불러오지 못했어요.'));
    broken = false;
    await user.type(combobox(), 'x');
    await user.keyboard('{Backspace}');
    expect(screen.getByText('회원을 찾는 중이에요.')).toBeInTheDocument();
    await waitFor(() => expect(memberNames()).toHaveLength(3));
    expect(asked()).toEqual(['kim', 'kim']);
  });

  it('멈춘 마우스 아래로 줄이 들어온 것만으로는 선택이 바뀌지 않는다 — 움직였을 때만', async () => {
    backend.on('searchMembers', KIMS);
    const { user } = setup();
    await openAndType(user, 'kim');
    await waitFor(() => expect(memberNames()).toHaveLength(3));
    const row = screen.getByRole('option', { name: '김하늘 @kim 프로필 보기' });
    const move = (movementX: number) => {
      const e = new MouseEvent('mousemove', { bubbles: true });
      Object.defineProperties(e, { movementX: { value: movementX }, movementY: { value: 0 } });
      fireEvent(row, e);
    };
    fireEvent.mouseEnter(row);
    move(0);
    expect(selected()).toHaveAccessibleName('kim 트러블슈팅에서 검색');
    move(1);
    expect(selected()).toHaveAccessibleName('김하늘 @kim 프로필 보기');
  });

  it('T1 닫힘 단추 · 돋보기 · 입력칸 이름이 모두 "글 · 회원 검색"이고 자리표시 글자는 없다', async () => {
    const { user } = setup();
    expect(screen.getAllByRole('button').map((b) => b.textContent || b.getAttribute('aria-label'))).toEqual(['글 · 회원 검색/', '글 · 회원 검색']);
    await user.click(trigger());
    expect(combobox()).toHaveAccessibleName('글 · 회원 검색');
    expect(combobox()).not.toHaveAttribute('placeholder');
  });

  it('T9 · 시각규격 22-4 목록 최대 높이는 화면 키보드를 뺀 높이를 따르고, 제안 부분만 스크롤한다', async () => {
    const viewport = Object.assign(new EventTarget(), { height: 400 });
    vi.stubGlobal('visualViewport', viewport);
    const { user } = setup();
    await user.click(trigger());
    const root = screen.getByRole('search');
    expect(root.style.getPropertyValue('--hs-vvh')).toBe('400px');
    viewport.height = 308;
    viewport.dispatchEvent(new Event('resize'));
    expect(root.style.getPropertyValue('--hs-vvh')).toBe('308px');
    await user.keyboard('{Escape}');
    expect(root.style.getPropertyValue('--hs-vvh')).toBe('');
    vi.unstubAllGlobals();

    const fsModule = 'node:fs';
    const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as { readFileSync: (path: string, encoding: 'utf8') => string };
    const css = readFileSync('src/layouts/AppLayout/HeaderSearch.module.css', 'utf8');
    expect(/\n\.pop \{([^}]*)\}/.exec(css)?.[1]).toMatch(/max-height:\s*calc\(var\(--hs-vvh, 100dvh\) - var\(--header-h\) - 12px\)/);
    expect(/\n\.scroll \{([^}]*)\}/.exec(css)?.[1]).toMatch(/overflow-y:\s*auto/);
  });
});

/** 빈 칸 추천 — 자주 쓰는 태그 (흐름문구 39-12 T1~T12, 사용자 결정 2026-12-22 A안 · 3개) */
describe('HeaderSearch — 빈 칸 태그 추천', () => {
  const TAGS: Record<string, string[]> = {
    TROUBLESHOOTING: ['spring', 'redis', 'docker', 'jpa', 'react', 'mysql', 'aws', 'nginx', 'flyway', 'kotlin'],
    DEVLOG: ['회고', 'redis', 'til', 'react', 'graphql', 'css', 'vite', 'git', 'figma', 'expo'],
  };
  const counted = (tags: string[]) => tags.map((tag, i) => ({ tag, count: 90 - i }));
  const TS = '트러블슈팅에서 자주 쓰는 태그';
  const DEV = '개발일지에서 자주 쓰는 태그';
  const groups = () => screen.queryAllByRole('group').map((g) => document.getElementById(g.getAttribute('aria-labelledby')!)!.textContent);
  const names = () => options().map((o) => o.getAttribute('aria-label'));
  const active = () => screen.queryByRole('option', { selected: true });
  const shown = () => screen.findByRole('group', { name: TS });

  beforeEach(() => {
    backend.on('popularTags', ({ type }: Record<string, unknown>) => counted(TAGS[String(type)]!));
  });

  it('T1 · T9 · T10 두 묶음이 트러블슈팅 → 개발일지 순서로 앞 3개씩. 같은 태그도 이름이 다르고, 횟수 · "검색된" 글자가 없다', async () => {
    const { user } = setup();
    await user.keyboard('/');
    await shown();
    expect(groups()).toEqual([TS, DEV]);
    expect(names()).toEqual([
      '#spring 트러블슈팅 태그 글 모아보기',
      '#redis 트러블슈팅 태그 글 모아보기',
      '#docker 트러블슈팅 태그 글 모아보기',
      '#회고 개발일지 태그 글 모아보기',
      '#redis 개발일지 태그 글 모아보기',
      '#til 개발일지 태그 글 모아보기',
    ]);
    // 보이는 글자가 읽기 이름 앞에 그대로 있다(WCAG 2.5.3). option 안에 링크 · 버튼 없음
    for (const o of options()) {
      expect(o.getAttribute('aria-label')!.startsWith(o.textContent)).toBe(true);
      expect(o.querySelector('a, button')).toBeNull();
    }
    const list = screen.getByRole('listbox', { name: '검색 제안' });
    expect(list.textContent).toBe(`${TS}#spring#redis#docker${DEV}#회고#redis#til`);
    expect(combobox()).toHaveAttribute('aria-expanded', 'true');
    expect(combobox()).toHaveAttribute('aria-controls', list.id);
    // 추천이 떴다고 읽지 않는다
    expect(announced()).toHaveTextContent('');
    // 안내 줄은 그대로
    expect(screen.getByText(/^글은 제목 · 내용 · 태그로/)).toBeInTheDocument();
  });

  it('T1 개발일지 탭을 보던 중이면 개발일지 묶음이 먼저다', async () => {
    const { user } = setup('/posts?type=devlog');
    await user.click(trigger());
    await shown();
    expect(groups()).toEqual([DEV, TS]);
    expect(names()[0]).toBe('#회고 개발일지 태그 글 모아보기');
  });

  it('T2 연 직후에는 고른 것이 없고 Enter는 무동작이다', async () => {
    const { user, url } = setup();
    await user.keyboard('/');
    await shown();
    expect(combobox()).not.toHaveAttribute('aria-activedescendant');
    expect(active()).toBeNull();
    await user.keyboard('{Enter}');
    expect(url()).toBe('/');
    expect(combobox()).toBeInTheDocument();
  });

  it('T3 ↓는 첫 추천, 묶음을 넘어 돌고 Enter로 그 종류 · 태그 주소로 간다', async () => {
    const { user, url } = setup();
    await user.click(trigger());
    await shown();
    await user.keyboard('{ArrowDown}');
    expect(selected()).toHaveAccessibleName('#spring 트러블슈팅 태그 글 모아보기');
    expect(combobox()).toHaveAttribute('aria-activedescendant', selected().id);
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(selected()).toHaveAccessibleName('#회고 개발일지 태그 글 모아보기');
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(selected()).toHaveAccessibleName('#spring 트러블슈팅 태그 글 모아보기');
    await user.keyboard('{ArrowUp}{ArrowUp}{Enter}');
    await waitFor(() => expect(url()).toBe('/posts?type=devlog&tag=redis'));
  });

  it('T3 고른 것이 없을 때 ↑는 마지막 추천', async () => {
    const { user } = setup();
    await user.click(trigger());
    await shown();
    await user.keyboard('{ArrowUp}');
    expect(selected()).toHaveAccessibleName('#til 개발일지 태그 글 모아보기');
  });

  it('T4 추천을 고른 채 글자를 치면 사라지고 Enter는 글 검색. 다 지우면 고른 것 없이 돌아온다', async () => {
    const { user, url } = setup();
    await user.click(trigger());
    await shown();
    await user.keyboard('{ArrowDown}{ArrowDown}');
    await user.type(combobox(), 'R');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(message()).toHaveTextContent('2자 이상 입력해 주세요.');
    await user.keyboard('{Backspace}');
    expect(groups()).toEqual([TS, DEV]);
    expect(active()).toBeNull();

    await user.keyboard('{ArrowDown}');
    await user.type(combobox(), 'Re');
    expect(groups()).not.toContain(TS);
    expect(selected()).toHaveAccessibleName('Re 트러블슈팅에서 검색');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(url()).toBe('/posts?type=troubleshooting&q=Re'));
  });

  it('T5 빈 칸 글자만 넣으면 추천이 그대로, 한글 조합 첫 글자에서는 사라진다', async () => {
    const { user } = setup();
    await user.click(trigger());
    await shown();
    await user.type(combobox(), '  ');
    expect(groups()).toEqual([TS, DEV]);
    fireEvent.compositionStart(combobox());
    fireEvent.change(combobox(), { target: { value: 'ㄹ' } });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('T6 한 종류가 늦으면 아무 묶음도 없다가 함께 나온다 — 글자 · 뼈대도 없다', async () => {
    let answer: (rows: unknown[]) => void = () => {};
    backend.on('popularTags', ({ type }: Record<string, unknown>) =>
      type === 'DEVLOG' ? new Promise((resolve) => (answer = resolve)) : counted(TAGS.TROUBLESHOOTING!),
    );
    const { user } = setup();
    await user.click(trigger());
    await waitFor(() => expect(backend.calls('popularTags')).toHaveLength(2));
    await act(() => new Promise<void>((done) => setTimeout(done, 100)));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(combobox()).toHaveAttribute('aria-expanded', 'false');
    await act(async () => answer(counted(TAGS.DEVLOG!)));
    await shown();
    expect(groups()).toEqual([TS, DEV]);
  });

  it('T6 한 종류가 실패하거나 0개면 다른 묶음만, 1~2개면 있는 만큼', async () => {
    backend.on('popularTags', ({ type }: Record<string, unknown>) => {
      if (type === 'DEVLOG') throw backendError('INTERNAL_ERROR');
      return counted(['spring']);
    });
    const { user } = setup();
    await user.click(trigger());
    await shown();
    expect(groups()).toEqual([TS]);
    expect(options()).toHaveLength(1);
  });

  it('T6 둘 다 실패하면 안내 줄만 있고 오류 글자가 없다. 다음에 열 때 다시 부른다', async () => {
    backend.on('popularTags', () => {
      throw backendError('INTERNAL_ERROR');
    });
    const { user } = setup();
    await user.click(trigger());
    await waitFor(() => expect(backend.calls('popularTags')).toHaveLength(2));
    await act(() => new Promise<void>((done) => setTimeout(done, 100)));
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(message()).toHaveTextContent('');
    expect(screen.queryByText(/못했어요/)).not.toBeInTheDocument();

    backend.on('popularTags', ({ type }: Record<string, unknown>) => counted(TAGS[String(type)]!));
    await user.keyboard('{Escape}');
    await user.keyboard('{Enter}');
    await shown();
    expect(groups()).toEqual([TS, DEV]);
    expect(backend.calls('popularTags')).toHaveLength(4);
  });

  it('T7 열기 전에는 부르지 않고, 한 번 받았으면 다시 열어도 부르지 않는다', async () => {
    const { user } = setup();
    expect(backend.calls('popularTags')).toEqual([]);
    await user.click(trigger());
    await shown();
    expect(backend.calls('popularTags').map((c) => c.args.type)).toEqual(['TROUBLESHOOTING', 'DEVLOG']);
    await user.keyboard('{Escape}');
    await user.click(trigger());
    expect(groups()).toEqual([TS, DEV]);
    expect(backend.calls('popularTags')).toHaveLength(2);
  });

  it('T8 멈춘 마우스 아래에 목록이 열려도 고른 것이 없다. 움직이면 고른다', async () => {
    const { user } = setup();
    await user.click(trigger());
    await shown();
    const chip = options()[1]!;
    const still = new MouseEvent('mousemove', { bubbles: true });
    Object.defineProperties(still, { movementX: { value: 0 }, movementY: { value: 0 } });
    fireEvent.mouseOver(chip);
    fireEvent.mouseEnter(chip);
    fireEvent(chip, still);
    expect(active()).toBeNull();
    await user.hover(chip);
    expect(active()).toBe(chip);
  });

  it('T11 칩을 누르면 그 묶음 종류의 태그 글로 가고, 검색이 닫히며 입력은 비어 있다', async () => {
    const { user, url } = setup();
    await user.click(trigger());
    await shown();
    await user.click(screen.getByRole('option', { name: '#redis 개발일지 태그 글 모아보기' }));
    await waitFor(() => expect(url()).toBe('/posts?type=devlog&tag=redis'));
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    await user.click(trigger());
    expect(combobox()).toHaveValue('');
  });
});

// PC 헤더 검색 펼침 — 덮지 않고 메뉴를 왼쪽으로 민다 (시각규격 18절, 사용자 결정 2026-12-14).
// jsdom은 미디어 조건 · :has() · 전환을 계산하지 않아 CSS 파일을 직접 읽는다(위 767 이하 테스트와 같은 방법). 실측은 브라우저에서 했다.
describe('HeaderSearch — PC 펼침 (시각규격 18절)', () => {
  async function readCss(path: string) {
    const fsModule = 'node:fs';
    const { readFileSync } = (await import(/* @vite-ignore */ fsModule)) as {
      readFileSync: (path: string, encoding: 'utf8') => string;
    };
    return readFileSync(path, 'utf8'); // 저장소 뿌리 기준
  }

  /** `head` 바로 뒤 `{ … }` 한 묶음(중괄호 짝 맞춤)의 안쪽. 같은 머리가 여럿이면 모두 이어 붙인다 */
  function blocks(css: string, head: string) {
    let out = '';
    for (let at = css.indexOf(head); at > -1; at = css.indexOf(head, at + 1)) {
      const open = css.indexOf('{', at);
      let depth = 0;
      for (let i = open; i < css.length; i++) {
        if (css[i] === '{') depth++;
        else if (css[i] === '}' && --depth === 0) {
          out += css.slice(open + 1, i);
          break;
        }
      }
    }
    return out;
  }

  const esc = (sel: string) => sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  /** 묶음 안에서 선택자가 정확히 `sel`인 규칙들의 선언 (여럿이면 이어 붙임) */
  const rule = (media: string, sel: string) =>
    [...media.matchAll(new RegExp(`(?:^|[}\\s])${esc(sel)}\\s*\\{([^}]*)\\}`, 'g'))].map((m) => m[1]).join(';');

  const PC = '@media screen and (min-width: 768px) {';
  const MID = '@media screen and (min-width: 768px) and (max-width: 1279px)';
  const COVER = '@media screen and (min-width: 768px) and (max-width: 1023px)';
  const REDUCE = '@media (prefers-reduced-motion: reduce)';

  it('열면 검색 뿌리에 data-open이 붙고, 닫으면 떨어진다 — 뿌리 요소는 그대로(그래야 flex-basis 전환이 걸린다)', async () => {
    const { user } = setup();
    const root = screen.getByRole('search');
    expect(root).not.toHaveAttribute('data-open');
    await user.keyboard('/');
    expect(screen.getByRole('search')).toBe(root);
    expect(root).toHaveAttribute('data-open');
    await user.keyboard('{Escape}');
    expect(screen.getByRole('search')).toBe(root);
    expect(root).not.toHaveAttribute('data-open');
    expect(trigger()).toHaveFocus();
  });

  it('1024 이상: 뿌리 flex-basis 288 → 420(1280 이상) · 180 → 400(768~1279), 200ms 곡선. 칸 · 목록은 뿌리 폭을 따른다(덮지 않음)', async () => {
    const css = await readCss('src/layouts/AppLayout/HeaderSearch.module.css');
    const pc = blocks(css, PC);
    const root = rule(pc, '.root');
    expect(root).toMatch(/--hs-closed:\s*288px/);
    expect(root).toMatch(/--hs-open:\s*420px/);
    expect(root).toMatch(/flex:\s*0 1 var\(--hs-closed\)/);
    expect(root).toMatch(/min-width:\s*var\(--hs-closed\)/);
    expect(root).toMatch(/transition:\s*flex-basis 200ms cubic-bezier\(0\.2, 0\.8, 0\.2, 1\)/);
    expect(rule(pc, '.open')).toMatch(/flex-basis:\s*var\(--hs-open\)/);
    expect(rule(pc, '.open .field')).toMatch(/position:\s*static/);
    expect(rule(pc, '.open .field')).toMatch(/width:\s*100%/);
    expect(rule(pc, '.open .pop')).toMatch(/width:\s*100%/);
    // 지금까지의 '덮기' 폭(470 · 52vw)은 768 이상에 남지 않는다
    expect(pc).not.toMatch(/470px/);

    const mid = rule(blocks(css, MID), '.root');
    expect(mid).toMatch(/--hs-closed:\s*180px/);
    expect(mid).toMatch(/--hs-open:\s*400px/);
    // .root · .open은 같은 요소 · 같은 강도(클래스 하나) — 열림 규칙이 뒤에 있어야 이긴다
    expect(pc.search(/(?:^|[}\s])\.open\s*\{/)).toBeGreaterThan(pc.search(/(?:^|[}\s])\.root\s*\{/));
  });

  it('768~1023: 칸 자리는 180 그대로, 입력칸 · 목록이 오른쪽을 고정하고 400까지 겹쳐 펴진다', async () => {
    const css = await readCss('src/layouts/AppLayout/HeaderSearch.module.css');
    const cover = blocks(css, COVER);
    expect(rule(cover, '.open')).toMatch(/flex-basis:\s*var\(--hs-closed\)/);
    const field = rule(cover, '.open .field');
    expect(field).toMatch(/position:\s*absolute/);
    expect(field).toMatch(/right:\s*0/);
    expect(field).toMatch(/width:\s*var\(--hs-open\)/);
    expect(field).toMatch(/animation:\s*\S+ 200ms cubic-bezier\(0\.2, 0\.8, 0\.2, 1\) both/);
    expect(rule(cover, '.open .pop')).toMatch(/width:\s*var\(--hs-open\)/);
    expect(rule(cover, '.open .pop')).toMatch(/animation:\s*\S+ 200ms cubic-bezier\(0\.2, 0\.8, 0\.2, 1\) both/);
  });

  it('움직임 줄이기: 칸 전환 · 펼침 움직임 · 메뉴 흐려짐 모두 없다', async () => {
    const search = blocks(await readCss('src/layouts/AppLayout/HeaderSearch.module.css'), REDUCE);
    expect(rule(search, '.root')).toMatch(/transition:\s*none/);
    expect(search).toMatch(/\.open \.field,\s*\.open \.pop\s*\{[^}]*animation:\s*none/);
    // 감추는 규칙(header:has(...) .nav)보다 약하면 열 때 흐려짐이 남는다 — 같은 선택자로 끈다
    const nav = blocks(await readCss('src/layouts/AppLayout/HeaderNav.module.css'), REDUCE);
    expect(nav).toMatch(/header:has\(\[role='search'\]\[data-open\]\) \.nav\s*\{[^}]*transition:\s*none/);
  });

  it('768~1023: 검색이 열리면 메뉴가 opacity 120ms로 사라지고 visibility hidden(Tab이 가지 않음). 1024 이상은 로고와 메뉴 사이 16을 남긴다', async () => {
    const nav = blocks(await readCss('src/layouts/AppLayout/HeaderNav.module.css'), COVER);
    expect(rule(nav, '.nav')).toMatch(/transition:\s*opacity 120ms linear, visibility 0s linear 0s/);
    const hidden = rule(nav, "header:has([role='search'][data-open]) .nav");
    expect(hidden).toMatch(/opacity:\s*0/);
    expect(hidden).toMatch(/visibility:\s*hidden/);
    expect(hidden).toMatch(/transition:\s*opacity 120ms linear, visibility 0s linear 120ms/);

    const layout = blocks(await readCss('src/layouts/AppLayout/AppLayout.module.css'), '@media screen and (min-width: 1024px)');
    expect(rule(layout, '.grow')).toMatch(/min-width:\s*16px/);
  });
});
