import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach } from 'vitest';
import { backend, backendError, rateLimited } from '@/test/backend';
import { boardFixture, installBoard, POST_ID, type BoardFixture } from '@/test/fixtures/posts';
import { renderRoute, type RenderRouteOptions } from '@/test/render';

// BD-01 게시판 목록 · 헤더 검색 결과 (ACC-BD01-* · ACC-HS-07 · ACC-HS-08 · ACC-HS-13)

const searchbox = () => screen.getByRole('searchbox', { name: '게시판 검색' });
const tab = (name: RegExp) => screen.getByRole('tab', { name });
const list = (name = '트러블슈팅 글 목록') => screen.findByRole('list', { name });
const titles = (ul: HTMLElement) => within(ul).getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
const tagGroup = () => screen.getByRole('group', { name: '태그로 거르기' });
const search = (router: { state: { location: { search: string } } }) => Object.fromEntries(new URLSearchParams(router.state.location.search));

// 백엔드는 태그를 소문자로 정규화해 돌려준다(post.graphqls Post.tags) — 카드 · 태그 필터 링크도 소문자

let board: BoardFixture;
const open = (path: string, o: RenderRouteOptions = {}) => renderRoute(path, { ...o, bridge: true });

describe('BD-01 게시판 목록', () => {
  beforeEach(() => {
    board = installBoard(boardFixture());
  });

  it('ACC-BD01-01 /posts → 트러블슈팅 탭 · 최신순 20개 · W-11 카드(태그 · 공개 팀 · 작성자 · 날짜 · 댓글)', async () => {
    open('/posts');
    const ul = await list();
    expect(tab(/트러블슈팅/)).toHaveAttribute('aria-selected', 'true');
    expect(within(ul).getAllByRole('listitem')).toHaveLength(20);
    expect(titles(ul).slice(0, 4)).toEqual([
      'Redis TTL이 적용되지 않던 문제',
      'GraphQL N+1을 @BatchMapping으로 해결하기',
      'Expo 딥링크가 안드로이드에서만 열리지 않을 때',
      'Flyway 체크섬 불일치로 서버가 안 뜨는 문제',
    ]);
    const first = within(ul).getAllByRole('listitem')[0] as HTMLElement;
    expect(within(first).getByRole('link', { name: 'Redis TTL이 적용되지 않던 문제' })).toHaveAttribute('href', `/posts/${POST_ID.redisTtl}`);
    expect(within(first).getByRole('link', { name: '#redis' })).toHaveAttribute('href', '/posts?type=troubleshooting&tag=redis');
    expect(within(first).getByRole('link', { name: '소속 팀 사이드 프로젝트 A팀' })).toHaveAttribute('href', '/teams/1');
    expect(within(first).getByRole('link', { name: '한동관' })).toHaveAttribute('href', '/profile/me');
    expect(within(first).getByText('9/29')).toBeInTheDocument();
    expect(within(first).getByText('댓글 3')).toBeInTheDocument();
    // 많이 쓰인 태그 10개 (W-11 순서)
    await waitFor(() => expect(within(tagGroup()).getAllByRole('link')).toHaveLength(10));
    expect(within(tagGroup()).getAllByRole('link').map((a) => a.textContent)).toEqual(
      ['spring', 'redis', 'graphql', 'react', 'expo', 'mariadb', 'docker', '배포', 'flyway', 'mongodb'].map((t) => `#${t}`),
    );
    expect(screen.queryByText('필터 해제')).not.toBeInTheDocument();
    // 서버 요청: 첫 페이지는 종류만 (tag · q 없음) · 태그는 지금 탭 종류로
    expect(backend.calls('posts')[0]?.args).toMatchObject({ type: 'TROUBLESHOOTING', tag: null, q: null, after: null });
    expect(backend.calls('popularTags')[0]?.args).toEqual({ type: 'TROUBLESHOOTING' });
  });

  it('BD-01 ④ 태그는 탭 종류별 순위 — 탭을 바꾸면 그 종류의 태그로 바뀐다(사용자 결정 2026-12-14)', async () => {
    const { user } = open('/posts');
    await list();
    const links = () => within(tagGroup()).getAllByRole('link').map((a) => a.textContent);
    await waitFor(() => expect(links()).toHaveLength(10));
    expect(links()[0]).toBe('#spring');
    await user.click(tab(/개발일지/));
    await list('개발일지 글 목록');
    await waitFor(() => expect(links()).toEqual(['graphql', 'react', 'docker', 'redis', '알고리즘', '배포'].map((t) => `#${t}`)));
    expect(within(tagGroup()).getByRole('link', { name: '#알고리즘' })).toHaveAttribute('href', `/posts?type=devlog&tag=${encodeURIComponent('알고리즘')}`);
    expect(backend.calls('popularTags').map((c) => c.args)).toContainEqual({ type: 'DEVLOG' });
    // 돌아오면 트러블슈팅 순위로
    await user.click(tab(/트러블슈팅/));
    await waitFor(() => expect(links()[0]).toBe('#spring'));
    expect(links()).toHaveLength(10);
  });

  it('ACC-BD01-05 isRecord=false 글만 "인증 미포함" 배지 + 툴팁', async () => {
    open('/posts');
    const ul = await list();
    const items = within(ul).getAllByRole('listitem');
    const n1 = items[1] as HTMLElement;
    const badge = within(n1).getByText('인증 미포함');
    expect(badge.closest('[title]')).toHaveAttribute('title', '필수 항목이 비어 인증에 들어가지 않는 글이에요.');
    // U7: 이 쪽에 배지가 있으면 목록 아래 설명 한 줄
    expect(screen.getByText('인증 미포함: 필수 항목이 비어 인증에 들어가지 않는 글이에요.')).toBeInTheDocument();
    expect(within(items[0] as HTMLElement).queryByText('인증 미포함')).not.toBeInTheDocument();
  });

  it('ACC-BD01-06 비공개 팀 글: plain에게도 글은 보이고 팀 이름표만 없다', async () => {
    open('/posts?type=devlog', { as: 'plain' });
    const ul = await list('개발일지 글 목록');
    const seg = within(ul).getByRole('heading', { name: '세그먼트 트리 지연 전파 정리' }).closest('li') as HTMLElement;
    expect(within(seg).getByRole('link', { name: '#알고리즘' })).toBeInTheDocument();
    expect(screen.queryByText('알고리즘 스터디')).not.toBeInTheDocument();
    expect(within(seg).queryByRole('link', { name: /소속 팀/ })).not.toBeInTheDocument();
    const schema = within(ul).getByRole('heading', { name: 'GraphQL 스키마 초안 정리' }).closest('li') as HTMLElement;
    expect(within(schema).getByText('사이드 프로젝트 A팀')).toBeInTheDocument();
  });

  it('ACC-BD01-07 [더 보기]로 이어 붙이고, 끝에서는 "여기까지예요."', async () => {
    const { user } = open('/posts');
    const ul = await list();
    expect(screen.queryByText('여기까지예요.')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '더 보기' }));
    await waitFor(() => expect(within(ul).getAllByRole('listitem')).toHaveLength(23));
    expect(backend.calls('posts').some((c) => c.args.after === '20')).toBe(true);
    expect(titles(ul)[0]).toBe('Redis TTL이 적용되지 않던 문제');
    expect(screen.getByText('여기까지예요.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '더 보기' })).not.toBeInTheDocument();
    expect(within(within(ul).getAllByRole('listitem')[20]!).getAllByRole('link')[0]).toHaveFocus();
  });

  it('ACC-HS-07 · ACC-BD01-04 헤더 검색 Enter → q가 채워진 BD-01 · 탭별 건수 3 / 1 · 결과 요약 · <mark> 강조', async () => {
    const { user, router } = open('/posts');
    await list();
    await user.click(screen.getAllByRole('button', { name: '글 · 회원 검색' })[0]!);
    await user.type(screen.getByRole('combobox', { name: '글 · 회원 검색' }), 'Redis{Enter}');
    await waitFor(() => expect(search(router)).toEqual({ type: 'troubleshooting', q: 'Redis' }));
    expect(router.state.location.pathname).toBe('/posts');
    await waitFor(() => expect(searchbox()).toHaveValue('Redis'));
    await waitFor(() => expect(tab(/트러블슈팅/)).toHaveTextContent('트러블슈팅3'));
    expect(tab(/개발일지/)).toHaveTextContent('개발일지1');
    const summary = await screen.findByText((_, el) => el?.tagName === 'P' && el.textContent === '‘Redis’ 검색 결과 3건 · 제목 · 내용 · 태그에서 찾았어요');
    expect(summary).toBeInTheDocument();
    const ul = await list();
    expect(titles(ul)).toEqual(['Redis TTL이 적용되지 않던 문제', 'Upstash Redis 명령 수가 갑자기 늘어난 이유', '헬스체크에서 캐시 서버를 뺀 이유']);
    expect(within(ul).getAllByText('Redis', { selector: 'mark' })).toHaveLength(2);
    expect(backend.calls('posts').some((c) => c.args.type === 'DEVLOG' && c.args.q === 'Redis')).toBe(true);
    // 흐름문구 37-9 K3 · 시각규격 23절 L2: 칩 줄 안의 테두리 xs 버튼 모양 링크
    const reset = within(tagGroup()).getByRole('link', { name: '필터 해제' });
    expect(reset).toHaveAttribute('href', '/posts?type=troubleshooting');
    expect(reset).toHaveClass('btn', 'outline', 'xs');
    expect(reset).not.toHaveAttribute('aria-label');
    expect(reset.parentElement).toBe(tagGroup());
  });

  it('흐름문구 39-12 T7 · 26절 WV4 게시판이 이미 받은 태그는 헤더 추천이 새로 부르지 않고, 두 곳의 순서가 같다', async () => {
    const { user } = open('/posts');
    await list();
    await waitFor(() => expect(backend.calls('popularTags').map((c) => c.args.type)).toEqual(['TROUBLESHOOTING', 'DEVLOG']));
    const boardTags = within(tagGroup()).getAllByRole('link', { name: /^#/ }).map((a) => a.textContent);
    await user.click(screen.getAllByRole('button', { name: '글 · 회원 검색' })[0]!);
    const group = await screen.findByRole('group', { name: '트러블슈팅에서 자주 쓰는 태그' });
    expect(within(group).getAllByRole('option').map((o) => o.textContent)).toEqual(boardTags.slice(0, 3));
    expect(screen.getByRole('group', { name: '개발일지에서 자주 쓰는 태그' })).toBeInTheDocument();
    expect(backend.calls('popularTags')).toHaveLength(2);
  });

  it('ACC-HS-08 헤더 검색 태그 줄 → ?tag=redis 목록(정리한 값) · 걸린 태그는 ✕로 푼다', async () => {
    const { user, router } = open('/posts');
    await list();
    await user.click(screen.getAllByRole('button', { name: '글 · 회원 검색' })[0]!);
    await user.type(screen.getByRole('combobox', { name: '글 · 회원 검색' }), 'Redis');
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    await waitFor(() => expect(search(router)).toEqual({ tag: 'redis' }));
    const ul = await list();
    await waitFor(() => expect(titles(ul)).toEqual(['Redis TTL이 적용되지 않던 문제', 'Upstash Redis 명령 수가 갑자기 늘어난 이유', '헬스체크에서 캐시 서버를 뺀 이유']));
    await user.click(within(tagGroup()).getByRole('button', { name: '#redis 태그 지우기' }));
    await waitFor(() => expect(search(router)).toEqual({ type: 'troubleshooting' }));
  });

  it('ACC-HS-13 "C++ 에러" 검색어가 인코딩되고 BD-01 ③에 원문이 돌아온다', async () => {
    open(`/posts?type=troubleshooting&q=${encodeURIComponent('C++ 에러')}`);
    await screen.findByText('검색 결과가 없어요.');
    expect(searchbox()).toHaveValue('C++ 에러');
  });

  it('ACC-BD01-02 탭을 바꿔도 q · tag는 유지된다(tag는 소문자로 정리 — 21-3 ③)', async () => {
    const { user, router } = open('/posts?type=troubleshooting&q=Redis&tag=Spring');
    const ul = await list();
    expect(titles(ul)).toEqual(['Redis TTL이 적용되지 않던 문제']);
    await user.click(tab(/개발일지/));
    await waitFor(() => expect(search(router)).toEqual({ type: 'devlog', q: 'Redis', tag: 'spring' }));
    expect(tab(/개발일지/)).toHaveAttribute('aria-selected', 'true');
    expect(searchbox()).toHaveValue('Redis');
    expect(within(tagGroup()).getByRole('button', { name: '#spring 태그 지우기' })).toBeInTheDocument();
    // spring은 개발일지 순위에 없다 → 걸린 태그를 맨 앞에 두고 뒤에 개발일지 태그(지금 동작). 끝의 '필터 해제' 링크는 뺀다
    await waitFor(() =>
      expect(within(tagGroup()).getAllByRole('link', { name: /^#/ }).map((a) => a.textContent)).toEqual(
        ['graphql', 'react', 'docker', 'redis', '알고리즘', '배포'].map((t) => `#${t}`),
      ),
    );
    expect(within(tagGroup()).getAllByRole('button')[0]).toHaveAccessibleName('#spring 태그 지우기');
  });

  it('태그 필터: 태그를 누르면 ?tag= · 검색어는 유지', async () => {
    const { user, router } = open('/posts?q=Redis');
    await list();
    await waitFor(() => expect(within(tagGroup()).getAllByRole('link').length).toBeGreaterThan(0));
    await user.click(within(tagGroup()).getByRole('link', { name: '#spring' }));
    await waitFor(() => expect(search(router)).toEqual({ type: 'troubleshooting', q: 'Redis', tag: 'spring' }));
    const ul = await list();
    await waitFor(() => expect(titles(ul)).toEqual(['Redis TTL이 적용되지 않던 문제']));
  });

  it('ACC-BD01-03 검색어 1자 → 실행하지 않고 "2자 이상 입력해 주세요."', async () => {
    const { user, router } = open('/posts');
    await list();
    await user.type(searchbox(), 'R{Enter}');
    expect(await screen.findByText('2자 이상 입력해 주세요.')).toBeInTheDocument();
    expect(router.state.location.search).toBe('');
    await user.type(searchbox(), 'edis{Enter}');
    await waitFor(() => expect(search(router)).toEqual({ type: 'troubleshooting', q: 'Redis' }));
    expect(screen.queryByText('2자 이상 입력해 주세요.')).not.toBeInTheDocument();
  });

  it('검색어를 지우면(✕) 검색이 풀린다', async () => {
    const { user, router } = open('/posts?q=Redis');
    await list();
    await user.click(screen.getByRole('button', { name: '검색어 지우기' }));
    await waitFor(() => expect(search(router)).toEqual({ type: 'troubleshooting' }));
    expect(searchbox()).toHaveValue('');
  });

  it('ACC-BD01-08 · ACC-BD01-09 검색 결과 0건 → 안내 + [필터 해제]', async () => {
    open('/posts?tag=없는태그');
    expect(await screen.findByText('검색 결과가 없어요.')).toBeInTheDocument();
    expect(screen.getByText('다른 말로 찾아보세요.')).toBeInTheDocument();
    const resets = screen.getAllByRole('link', { name: '필터 해제' });
    expect(resets.every((a) => a.getAttribute('href') === '/posts?type=troubleshooting')).toBe(true);
  });

  it('37-9 K4: 검색 결과가 다른 탭에만 있으면 글자 "개발일지에 n건 있어요." + [개발일지에서 보기] [필터 해제]', async () => {
    open(`/posts?q=${encodeURIComponent('스키마 초안')}`);
    await screen.findByText('검색 결과가 없어요.');
    const go = await screen.findByRole('link', { name: '개발일지에서 보기' });
    expect(go).toHaveAttribute('href', `/posts?type=devlog&q=${encodeURIComponent('스키마 초안').replace(/%20/g, '+')}`);
    expect(screen.getByText('개발일지에 1건 있어요.').closest('a')).toBeNull();
    expect(screen.queryByRole('link', { name: /1건 있어요/ })).not.toBeInTheDocument();
    // 결과가 있는 탭이 앞, 둘 다 테두리 md
    const actions = within(go.parentElement!).getAllByRole('link');
    expect(actions.map((a) => a.textContent)).toEqual(['개발일지에서 보기', '필터 해제']);
    for (const a of actions) {
      expect(a).toHaveClass('btn', 'outline');
      expect(a).not.toHaveClass('xs');
      expect(a).not.toHaveClass('sm');
    }
    expect(screen.getByRole('main').querySelector('.lnk')).toBeNull(); // K9
  });

  it('ACC-BD01-08 글이 하나도 없으면 "아직 글이 없어요" — 글쓰기 버튼은 헤더 하나만(본문에 중복 없음)', async () => {
    board.posts.length = 0;
    open('/posts?type=devlog');
    expect(await screen.findByText('아직 글이 없어요.')).toBeInTheDocument();
    expect(screen.getByText('첫 글을 남겨보세요.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '게시판' })).toBeInTheDocument();
    expect(within(screen.getByRole('main')).queryByRole('link', { name: /글쓰기/ })).not.toBeInTheDocument();
    // 헤더 글쓰기(데스크톱 · 모바일)는 지금 탭의 글 종류로 연다
    for (const a of screen.getAllByRole('link', { name: '글쓰기' })) expect(a).toHaveAttribute('href', '/posts/new?type=devlog');
  });

  it('ACC-BD01-10 개발일지 탭에서 헤더 [글쓰기] → /posts/new?type=devlog (작성 화면 기본 종류)', async () => {
    const { user, router } = open('/posts?type=devlog');
    await list('개발일지 글 목록');
    await user.click(screen.getAllByRole('link', { name: '글쓰기' })[0] as HTMLElement);
    await waitFor(() => expect(router.state.location.pathname).toBe('/posts/new'));
    expect(await screen.findByRole('tab', { name: '개발일지' })).toHaveAttribute('aria-selected', 'true');
  });

  it('ACC-BD01-11 카드 클릭 → BD-03 · 작성자 → PR-01', async () => {
    const { user, router } = open('/posts', { as: 'plain' });
    const ul = await list();
    const first = within(ul).getAllByRole('listitem')[0] as HTMLElement;
    expect(within(first).getByRole('link', { name: '한동관' })).toHaveAttribute('href', '/profile/1');
    await user.click(within(first).getByRole('link', { name: 'Redis TTL이 적용되지 않던 문제' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/posts/${POST_ID.redisTtl}`));
  });
});

// P-T1(PM 판단 2026-12-14, 흐름문구 31-8) 두 탭 태그 함께 받기 · 시각규격 20절 처음 받는 동안의 태그 줄 자리
describe('BD-01 ④ 자주 쓰는 태그 — 두 탭 미리 받기 · 처음 받는 동안의 자리', () => {
  type Tags = { tag: string; count: number }[];
  /** popularTags를 type별로 붙잡아 둔다 — release(type)로 풀거나 fail(type)로 실패시킨다 */
  function holdTags(hold: ('TROUBLESHOOTING' | 'DEVLOG')[]) {
    const waits: Record<string, { resolve: () => void; reject: (e: unknown) => void }> = {};
    backend.on('popularTags', ({ type }: Record<string, unknown>) => {
      const t = type as 'TROUBLESHOOTING' | 'DEVLOG';
      const answer = (): Tags => board.popularTagsByType[t];
      if (!hold.includes(t)) return answer();
      return new Promise<Tags>((resolve, reject) => {
        waits[t] = { resolve: () => resolve(answer()), reject };
      });
    });
    const ready = async (t: string) => waitFor(() => expect(waits[t]).toBeDefined());
    return {
      release: async (t: string) => {
        await ready(t);
        waits[t]!.resolve();
      },
      fail: async (t: string) => {
        await ready(t);
        waits[t]!.reject(backendError('INTERNAL_ERROR'));
      },
    };
  }
  const skRow = () => document.querySelector('.skRow');
  const tagLinks = () => within(tagGroup()).getAllByRole('link').map((a) => a.textContent);
  const settle = () => new Promise((r) => setTimeout(r, 60));

  beforeEach(() => {
    board = installBoard(boardFixture());
  });

  it('P-T1: 들어오면 지금 탭 태그를 먼저, 이어서 다른 탭 태그도 받는다 · 탭을 바꾸면 기다림 없이 줄이 바로 바뀐다(스켈레톤 · 빈 틈 없음)', async () => {
    const { user } = open('/posts');
    await list();
    await waitFor(() => expect(tagLinks()[0]).toBe('#spring'));
    await waitFor(() => expect(backend.calls('popularTags').map((c) => c.args)).toEqual([{ type: 'TROUBLESHOOTING' }, { type: 'DEVLOG' }]));
    await user.click(tab(/개발일지/));
    // 클릭 직후 같은 그림에서 이미 개발일지 태그 줄이다 — 줄이 사라졌다 나타나지 않으니 목록도 밀리지 않는다 (T-V4)
    expect(tagLinks()).toEqual(['graphql', 'react', 'docker', 'redis', '알고리즘', '배포'].map((t) => `#${t}`));
    expect(skRow()).toBeNull();
    await list('개발일지 글 목록');
    await user.click(tab(/트러블슈팅/));
    expect(tagLinks()[0]).toBe('#spring');
    expect(tagLinks()).toHaveLength(10);
    expect(skRow()).toBeNull();
  });

  it('T-V1: 지금 탭 태그를 처음 받는 동안 — 태그 자리에 스켈레톤 칩 한 줄(5개, 읽지 않음) · 목록도 스켈레톤, 태그가 오면 함께 나타난다', async () => {
    const tags = holdTags(['TROUBLESHOOTING']);
    open('/posts');
    await waitFor(() => expect(backend.calls('posts')).toHaveLength(1));
    await settle();
    // 목록은 이미 왔지만 보이지 않는다
    expect(screen.queryByRole('list', { name: '트러블슈팅 글 목록' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'Redis TTL이 적용되지 않던 문제' })).not.toBeInTheDocument();
    const sk = skRow()!;
    expect(sk).toHaveAttribute('aria-hidden', 'true');
    expect(sk.querySelectorAll('[data-skeleton]')).toHaveLength(5);
    expect(Array.from(sk.querySelectorAll<HTMLElement>('[data-skeleton]')).map((x) => x.style.width)).toEqual(['60px', '52px', '68px', '56px', '48px']);
    // '불러오는 중' 알림은 목록 스켈레톤 하나만
    expect(screen.getAllByText('불러오는 중이에요.')).toHaveLength(1);
    await tags.release('TROUBLESHOOTING');
    const ul = await list();
    expect(within(ul).getAllByRole('listitem')).toHaveLength(20);
    expect(tagLinks()[0]).toBe('#spring');
    expect(skRow()).toBeNull();
  });

  // 서버: 검색어가 있는 posts는 회원당 1분 60번 (백엔드 #146). 걸리면 그 응답의 data 전체가 null이다
  it('검색 제한에 걸리면 조금 뒤에 다시 시도하라고 하고, 풀린 뒤 [다시 시도]로 결과가 나온다', async () => {
    backend.on('posts', () => {
      throw rateLimited(30);
    });
    const { user } = open('/posts?type=troubleshooting&q=Redis');
    expect(await screen.findByRole('heading', { name: '잠시 문제가 생겼어요.' })).toBeInTheDocument();
    expect(screen.getByText('조금 뒤에 다시 시도해 주세요.')).toBeInTheDocument();
    installBoard(board);
    await user.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(titles(await list())).toContain('Redis TTL이 적용되지 않던 문제');
  });

  it('T-V2: 지금 탭 태그가 실패하면 목록은 기다리지 않고 나타나고 줄은 없다', async () => {
    const tags = holdTags(['TROUBLESHOOTING']);
    open('/posts');
    await tags.fail('TROUBLESHOOTING');
    expect(await list()).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: '태그로 거르기' })).not.toBeInTheDocument();
    expect(skRow()).toBeNull();
  });

  it('다른 탭 태그는 기다리지 않는다 — 지금 탭 태그가 오면 목록 · 줄이 나타난다', async () => {
    holdTags(['DEVLOG']);
    open('/posts');
    expect(await list()).toBeInTheDocument();
    await waitFor(() => expect(tagLinks()[0]).toBe('#spring'));
    await waitFor(() => expect(backend.calls('popularTags').map((c) => c.args)).toContainEqual({ type: 'DEVLOG' }));
    expect(skRow()).toBeNull();
  });

  it('거르는 중(?tag=)에 받는 동안은 스켈레톤 없이 고른 태그 · [필터 해제]만 (31-8 ④)', async () => {
    const tags = holdTags(['TROUBLESHOOTING']);
    open('/posts?tag=spring');
    await waitFor(() => expect(within(tagGroup()).getByRole('button', { name: '#spring 태그 지우기' })).toBeInTheDocument());
    expect(within(tagGroup()).getByRole('link', { name: '필터 해제' })).toBeInTheDocument();
    expect(skRow()).toBeNull();
    await tags.release('TROUBLESHOOTING');
    await waitFor(() => expect(within(tagGroup()).getAllByRole('link', { name: /^#/ }).length).toBeGreaterThan(0));
  });
});
