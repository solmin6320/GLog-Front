import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { UserEvent } from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tokenStore } from '@/shared/api/tokenStore';
import { backend, backendError, type BackendCtx } from '@/test/backend';
import { adminBaseline, installNotices } from '@/test/fixtures/admin';
import { boardFixture, installBoard, POST_ID, serveBoardMutations, type BoardFixture } from '@/test/fixtures/posts';
import { serveTeams, teamWorld } from '@/test/fixtures/teams';
import { PERSONAS, testTokenFor, type PersonaKey } from '@/test/personas';
import { renderRoute } from '@/test/render';

// 쓰는 중에 로그인이 풀리거나 정지됐을 때 (흐름문구 43-14, 43-11 G15 ~ G20 · G24 ~ G33) — bridge + 가짜 백엔드.
// 막는 것 둘: 쓰던 글이 사라지는 길 · 다른 회원의 토큰으로 등록되는 일

const TOAST = {
  expired: '로그인이 풀렸어요. 쓴 글은 그대로 있어요.',
  other: '다른 계정으로 로그인돼 있어요. 쓴 글은 복사해 둘 수 있어요.',
  suspended: '이용이 정지된 계정이에요. 쓴 글은 복사해 둘 수 있어요.',
  resumed: '다시 로그인했어요. 이어서 쓸 수 있어요.',
  lifted: '이용 정지가 풀렸어요.',
  login: '로그인이 만료됐어요. 다시 로그인해 주세요.',
  switched: '다른 탭에서 로그인한 계정으로 바꿨어요.',
};
const WRITES = ['createPost', 'updatePost', 'createComment', 'updateComment', 'createNotice', 'updateNotice'];

let board: BoardFixture;
/** 서버가 거절하는 토큰 · 정지한 회원 */
let dead: Set<string>;
let suspended: Set<string>;

/** 인터셉터: 죽은 토큰 → UNAUTHENTICATED, 정지 회원 → me 밖은 ACCOUNT_SUSPENDED (실서버와 같다) */
function guardServer() {
  backend.on('me', (_a, ctx: BackendCtx) => {
    if (!ctx.viewer || dead.has(ctx.auth!.slice(7))) throw backendError('UNAUTHENTICATED');
    const { id, nickname, githubLogin, profileImageUrl, role } = ctx.viewer;
    const off = suspended.has(id);
    return { id, nickname, githubLogin, profileImageUrl, role, status: off ? 'SUSPENDED' : 'ACTIVE', suspendReason: off ? '광고 글' : null, suspendedAt: off ? '2026-10-01T09:30:00' : null };
  });
}
const refuse = (field: string, code: string) =>
  backend.on(field, () => {
    throw backendError(code);
  });

beforeEach(() => {
  dead = new Set();
  suspended = new Set();
  board = installBoard(boardFixture());
  serveBoardMutations(board);
  guardServer();
});

const toasts = (text: string) => screen.queryAllByText(text, { selector: '[data-tone] > span' });
const box = (name: RegExp) => screen.findByRole('group', { name });
const BOX = { expired: /^로그인이 풀렸어요/, other: /^다른 계정으로/, suspended: /^이용이 정지된/ };
const anyBox = () => screen.queryAllByRole('group').filter((g) => Object.values(BOX).some((re) => re.test(g.getAttribute('aria-label') ?? '')));
const field = (name: string | RegExp) => screen.getByRole('textbox', { name });
const button = (name: string) => screen.getByRole('button', { name });
const settle = (ms = 60) => act(() => new Promise((r) => setTimeout(r, ms)));
const pings = () => backend.calls('me').length;
const written = () => WRITES.flatMap((f) => backend.calls(f));

/** 다른 탭에 갔다가 돌아온다. 마지막 답에서 10초 지났다 — 쓰는 화면에서는 가벼운 조회가 나간다 */
async function comeBack() {
  vi.setSystemTime(Date.now() + 10_000);
  const spy = vi.spyOn(document, 'visibilityState', 'get');
  await act(async () => {
    spy.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    spy.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await settle();
}
const signInElsewhere = (key: PersonaKey, round = 2) => tokenStore.set(testTokenFor(key, round));
const expire = async (key: PersonaKey = 'plain') => {
  dead.add(testTokenFor(key));
  await comeBack();
};
const suspend = async (key: PersonaKey = 'plain') => {
  suspended.add(PERSONAS[key].id);
  await comeBack();
};

async function writeDevlog(as: PersonaKey = 'plain') {
  const r = renderRoute('/posts/new?type=devlog', { as });
  await screen.findByRole('heading', { level: 1, name: '글쓰기' });
  for (const name of [/^제목/, /^한 일/, /^배운 점/]) await r.user.type(field(name), '쓰던 글');
  return r;
}
async function openComments(user?: UserEvent) {
  const r = user ? null : renderRoute(`/posts/${POST_ID.redisTtl}`, { as: 'plain' });
  await screen.findByRole('textbox', { name: '댓글' });
  return r!;
}

describe('글쓰기 — 로그인이 풀림', () => {
  it('G15: 화면 · 글자 · 커서가 그대로, 토스트 1개 + 상자. [등록] · Enter → 서버를 부르지 않고 커서가 상자로, 다음 Tab이 [로그인]', async () => {
    const { user, router } = await writeDevlog();
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    await expire();
    const guard = await box(BOX.expired);
    expect(router.state.location.pathname).toBe('/posts/new');
    expect(field(/^배운 점/)).toHaveFocus();
    for (const name of [/^제목/, /^한 일/, /^배운 점/]) expect(field(name)).toHaveValue('쓰던 글');
    expect(toasts(TOAST.expired)).toHaveLength(1);
    expect(guard.compareDocumentPosition(button('등록')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(button('등록')).not.toHaveAttribute('aria-disabled');

    await user.click(button('등록'));
    await settle();
    expect(guard).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(open).not.toHaveBeenCalled();
    expect(guard).toHaveFocus();
    expect(backend.calls('createPost')).toHaveLength(0);
    await user.tab();
    const login = within(guard).getByRole('link', { name: /^로그인/ });
    expect(login).toHaveFocus();
    expect(login).toHaveAttribute('href', '/login');
    expect(login).toHaveAttribute('target', '_blank');
    expect(login.getAttribute('rel')).toContain('noopener');
    // PKCE: 로그인은 새 탭이 시작한다. 이 탭에는 증명이 생기지 않고, 토큰만 이어받는다
    expect(sessionStorage.getItem('glog.login.verifier')).toBeNull();
  });

  it('덜 채운 글도 [등록]에 확인창 · 칸 검사가 없다', async () => {
    const { user } = renderRoute('/posts/new?type=devlog', { as: 'plain' });
    await screen.findByRole('heading', { level: 1, name: '글쓰기' });
    await user.type(field(/^한 일/), '제목 없이 쓰던 글');
    await expire();
    await user.click(button('등록'));
    await settle();
    expect(await box(BOX.expired)).toHaveFocus();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText('제목을 입력해 주세요.')).toBeNull();
  });

  it('G16: 새 탭에서 같은 회원으로 로그인하고 돌아옴 → me 1번, 상자가 사라지고 토스트. 저절로 등록하지 않고, [등록]하면 새 토큰으로', async () => {
    const { user } = await writeDevlog();
    await expire();
    await user.click(button('등록'));
    await settle();
    signInElsewhere('plain');
    const before = pings();
    await comeBack();
    expect(pings()).toBe(before + 1);
    expect(anyBox()).toHaveLength(0);
    expect(toasts(TOAST.resumed)).toHaveLength(1);
    expect(button('등록')).toHaveFocus(); // 커서가 상자에 있었다 — body로 떨어지지 않는다
    expect(backend.calls('createPost')).toHaveLength(0);
    await user.click(button('등록'));
    await waitFor(() => expect(backend.calls('createPost')).toHaveLength(1));
    expect(backend.calls('createPost')[0]!.auth).toBe(`Bearer ${testTokenFor('plain', 2)}`);
  });

  it('로그인하지 않고 돌아오면(토큰 없음) 묻지 않고 그대로다', async () => {
    await writeDevlog();
    await expire();
    const before = pings();
    await comeBack();
    expect(pings()).toBe(before);
    expect(anyBox()).toHaveLength(1);
  });

  it('G17: 다른 회원으로 로그인됨 → 상자가 바뀐다. [등록]은 서버를 부르지 않는다. 메뉴 → [나가기] → 홈, 새 회원', async () => {
    const { user, router } = await writeDevlog();
    await expire();
    signInElsewhere('noteam');
    await comeBack();
    const guard = await box(BOX.other);
    expect(anyBox()).toHaveLength(1);
    expect(toasts(TOAST.other)).toHaveLength(1);
    expect(within(guard).getByRole('button', { name: '글 복사' })).toBeInTheDocument();
    expect(button('등록')).toHaveAttribute('aria-disabled', 'true');
    expect(button('등록')).not.toBeDisabled();
    await user.click(button('등록'));
    await settle();
    expect(guard).toHaveFocus();
    expect(written()).toHaveLength(0);

    await user.click(screen.getAllByRole('link', { name: '게시판' })[0]!);
    const dialog = await screen.findByRole('dialog', { name: '쓰던 글이 사라져요. 나갈까요?' });
    await user.click(within(dialog).getByRole('button', { name: '나가기' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    expect(router.state.historyAction).toBe('REPLACE');
    await waitFor(() => expect(toasts(TOAST.switched)).toHaveLength(1));
    expect(screen.queryAllByText('김철수')).toHaveLength(0);
    expect(written()).toHaveLength(0);
  });

  it('G17: 만료를 거치지 않고 바로 다른 회원으로 바뀌어도 [등록]이 남의 토큰으로 나가지 않는다', async () => {
    const { user, router } = await writeDevlog();
    signInElsewhere('noteam');
    await user.click(button('등록')); // 돌아온 것을 알기 전에 누른다
    await box(BOX.other);
    await settle();
    expect(written()).toHaveLength(0);
    expect(router.state.location.pathname).toBe('/posts/new');
    expect(field(/^한 일/)).toHaveValue('쓰던 글');
  });

  it('덜 채운 확인창을 연 채 계정이 바뀐 뒤 [그대로 올리기]를 눌러도 등록되지 않는다. 열린 창은 닫지 않는다', async () => {
    const { user } = renderRoute('/posts/new?type=devlog', { as: 'plain' });
    await screen.findByRole('heading', { level: 1, name: '글쓰기' });
    await user.type(field(/^제목/), '제목만');
    await user.click(button('등록'));
    const dialog = await screen.findByRole('dialog');
    signInElsewhere('noteam');
    await comeBack();
    expect(dialog).toBeInTheDocument();
    const go = within(dialog)
      .getAllByRole('button')
      .find((b) => /올리|등록/.test(b.textContent ?? ''));
    await user.click(go!);
    await settle();
    expect(await box(BOX.other)).toHaveFocus();
    expect(written()).toHaveLength(0);
  });

  it('G18: [등록]의 답이 UNAUTHENTICATED → 화면이 남고 상자. 쓴 것이 없으면 /login + 만료 토스트', async () => {
    const { user, router } = await writeDevlog();
    refuse('createPost', 'UNAUTHENTICATED');
    await user.click(button('등록'));
    await box(BOX.expired);
    expect(router.state.location.pathname).toBe('/posts/new');
    expect(field(/^한 일/)).toHaveValue('쓰던 글');
    expect(toasts(TOAST.expired)).toHaveLength(1);
    expect(toasts(TOAST.login)).toHaveLength(0);
  });

  it('G18: 쓴 것이 없는 글쓰기는 지금처럼 /login + 만료 토스트', async () => {
    const { router } = renderRoute('/posts/new', { as: 'plain' });
    await screen.findByRole('heading', { level: 1, name: '글쓰기' });
    await expire();
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(toasts(TOAST.login)).toHaveLength(1);
  });

  it('[취소] → [계속 쓰기]면 그대로, [나가기]면 /login으로 바꿔 간다. 만료 토스트를 또 띄우지 않는다', async () => {
    const { user, router } = await writeDevlog();
    await expire();
    await user.click(button('취소'));
    await user.click(await screen.findByRole('button', { name: '계속 쓰기' }));
    await settle();
    expect(field(/^한 일/)).toHaveValue('쓰던 글');
    expect(anyBox()).toHaveLength(1);
    await user.click(button('취소'));
    await user.click(await screen.findByRole('button', { name: '나가기' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(router.state.historyAction).toBe('REPLACE');
    expect(toasts(TOAST.login)).toHaveLength(0);
  });

  it('글 수정도 같다 — 다른 회원의 토큰으로 updatePost가 나가지 않고, 저장은 쓴 회원의 새 토큰으로', async () => {
    const { user } = renderRoute(`/posts/${POST_ID.schemaDraft}/edit`, { as: 'plain' });
    await user.type(await screen.findByRole('textbox', { name: /^제목/ }), ' 고침');
    signInElsewhere('noteam');
    await comeBack();
    await user.click(button('수정'));
    await settle();
    expect(written()).toHaveLength(0);
    signInElsewhere('plain', 3);
    await comeBack();
    expect(anyBox()).toHaveLength(0);
    await user.click(button('수정'));
    await waitFor(() => expect(backend.calls('updatePost')).toHaveLength(1));
    expect(backend.calls('updatePost')[0]!.auth).toBe(`Bearer ${testTokenFor('plain', 3)}`);
  });
});

describe('글쓰기 — 이용 정지', () => {
  it.each(['가벼운 조회', '[등록]의 답'])('G19: 정지를 %s로 앎 → 남는다. [등록]은 상자로, [정지 안내 보기] → 확인창 → /pending. 뒤로 가기에 글쓰기가 없다', async (by) => {
    const { user, router } = await writeDevlog();
    if (by === '가벼운 조회') await suspend();
    else {
      suspended.add('2');
      refuse('createPost', 'ACCOUNT_SUSPENDED');
      await user.click(button('등록'));
    }
    const guard = await box(BOX.suspended);
    await settle();
    expect(toasts(TOAST.suspended)).toHaveLength(1);
    expect(within(guard).getAllByRole('button').map((b) => b.textContent)).toEqual(['글 복사', '정지 안내 보기']);
    const sent = written().length;
    await user.click(button('등록'));
    await settle();
    expect(guard).toHaveFocus();
    expect(written()).toHaveLength(sent);

    await user.click(within(guard).getByRole('button', { name: '정지 안내 보기' }));
    const dialog = await screen.findByRole('dialog', { name: '쓰던 글이 사라져요. 나갈까요?' });
    await user.click(within(dialog).getByRole('button', { name: '계속 쓰기' }));
    await settle();
    expect(router.state.location.pathname).toBe('/posts/new');
    expect(field(/^한 일/)).toHaveValue('쓰던 글');
    await user.click(within(guard).getByRole('button', { name: '정지 안내 보기' }));
    await user.click(await screen.findByRole('button', { name: '나가기' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/pending'));
    expect(router.state.historyAction).toBe('REPLACE');
    await act(async () => void router.navigate(-1));
    await settle();
    expect(router.state.location.pathname).toBe('/pending');
  });

  it('G26: 정지가 풀린 뒤 돌아옴 → 상자가 사라지고 "이용 정지가 풀렸어요." [등록] → 저장된다', async () => {
    const { user } = await writeDevlog();
    await suspend();
    await box(BOX.suspended);
    suspended.clear();
    await comeBack();
    expect(anyBox()).toHaveLength(0);
    expect(toasts(TOAST.lifted)).toHaveLength(1);
    expect(toasts(TOAST.resumed)).toHaveLength(0);
    await user.click(button('등록'));
    await waitFor(() => expect(backend.calls('createPost')).toHaveLength(1));
  });

  it('G27: 상자가 뜬 뒤 글자를 다 지워도 화면 · 상자가 그대로. [글 복사]만 꺼진다', async () => {
    const { user, router } = await writeDevlog();
    await suspend();
    const guard = await box(BOX.suspended);
    for (const name of [/^제목/, /^한 일/, /^배운 점/]) await user.clear(field(name));
    await settle();
    expect(router.state.location.pathname).toBe('/posts/new');
    expect(guard).toBeInTheDocument();
    expect(within(guard).getByRole('button', { name: '글 복사' })).toBeDisabled();
  });
});

describe('[글 복사]', () => {
  it('G24: 제목 · 채운 항목만 이름과 함께 · 태그 한 줄. 성공 토스트', async () => {
    const { user } = renderRoute('/posts/new', { as: 'plain' });
    await screen.findByRole('heading', { level: 1, name: '글쓰기' });
    await user.type(field(/^제목/), '제목');
    await user.type(field(/^문제/), '내용');
    await user.type(field(/^태그/), '배포{Enter}cloudfront{Enter}');
    await suspend();
    await user.click(within(await box(BOX.suspended)).getByRole('button', { name: '글 복사' }));
    await waitFor(() => expect(toasts('복사했어요.')).toHaveLength(1));
    expect(await navigator.clipboard.readText()).toBe('제목\n\n문제\n내용\n\n#배포 #cloudfront');
  });

  it('G24: 클립보드가 막히면 오류 토스트, 글자는 그대로', async () => {
    const { user } = await writeDevlog();
    await suspend();
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    await user.click(within(await box(BOX.suspended)).getByRole('button', { name: '글 복사' }));
    await waitFor(() => expect(toasts('복사하지 못했어요. 직접 골라서 복사해 주세요.')).toHaveLength(1));
    expect(field(/^한 일/)).toHaveValue('쓰던 글');
  });
});

describe('공지', () => {
  beforeEach(() => {
    adminBaseline();
    installNotices();
  });
  const openEditor = async () => {
    const r = renderRoute('/admin/notices?editor=new', { as: 'member' });
    await screen.findByRole('heading', { name: '공지 작성' });
    return r;
  };

  it('다른 회원으로 바뀌면 저장이 나가지 않는다. [글 복사]는 제목 · 본문 (G24)', async () => {
    const { user } = await openEditor();
    await user.type(field(/제목/), '제목');
    await user.type(field(/본문/), '본문');
    signInElsewhere('noteam');
    await comeBack();
    const guard = await box(BOX.other);
    await user.click(button('저장'));
    await settle();
    expect(guard).toHaveFocus();
    expect(written()).toHaveLength(0);
    await user.click(within(guard).getByRole('button', { name: '글 복사' }));
    expect(await navigator.clipboard.readText()).toBe('제목\n\n본문');
  });

  it('[저장]을 두 번 눌러도 공지는 하나다', async () => {
    const { user } = await openEditor();
    await user.type(field(/제목/), '제목');
    await user.type(field(/본문/), '본문');
    const form = button('저장').closest('form')!;
    // 버튼은 처리 중에 누름을 삼키지만 칸에서 누른 Enter는 폼으로 바로 온다
    await act(async () => void fireEvent.submit(form));
    await act(async () => void fireEvent.submit(form));
    await settle();
    expect(backend.calls('createNotice')).toHaveLength(1);
  });

  it('G28: 상단 고정만 켠 새 공지에서 정지 → /pending', async () => {
    const { user, router } = await openEditor();
    await user.click(screen.getByRole('switch'));
    await suspend('member');
    await waitFor(() => expect(router.state.location.pathname).toBe('/pending'));
  });
});

it('G28: 새 글에서 소속 팀만 고른 때 정지 → /pending', async () => {
  const { user, router } = renderRoute('/posts/new', { as: 'plain' });
  await screen.findByRole('heading', { level: 1, name: '글쓰기' });
  const team = await screen.findByRole('combobox', { name: /팀/ });
  await waitFor(() => expect(within(team).getAllByRole('option').length).toBeGreaterThan(1));
  await user.selectOptions(team, within(team).getAllByRole('option')[1]!);
  await suspend();
  await waitFor(() => expect(router.state.location.pathname).toBe('/pending'));
});

describe('댓글', () => {
  const edit = async (user: UserEvent, text: string) => {
    await user.click(button('김철수 댓글 수정'));
    await user.type(await screen.findByRole('textbox', { name: '댓글 수정' }), text);
  };

  it('G25: 쓴 칸마다 상자, 토스트는 1개. 수정 칸을 Esc로 닫으면 새 댓글의 상자가 남는다', async () => {
    const { user, router } = await openComments();
    await user.type(field('댓글'), '새 댓글');
    await edit(user, ' 고침');
    await expire();
    await waitFor(() => expect(anyBox()).toHaveLength(2));
    expect(toasts(TOAST.expired)).toHaveLength(1);
    await user.click(field('댓글 수정'));
    await user.keyboard('{Escape}');
    await settle();
    expect(anyBox()).toHaveLength(1);
    expect(field('댓글')).toHaveValue('새 댓글');
    expect(router.state.location.pathname).toBe(`/posts/${POST_ID.redisTtl}`);
    // 새 댓글의 상자는 입력 줄 아래
    expect(button('등록').compareDocumentPosition(anyBox()[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('상자가 떠 있는 수정 칸을 [취소]로 닫아도 커서는 누른 [수정]으로 간다 — 남은 새 댓글의 상자나 버튼으로 가지 않는다', async () => {
    const { user } = await openComments();
    await user.type(field('댓글'), '새 댓글');
    await edit(user, ' 고침');
    await expire();
    await waitFor(() => expect(anyBox()).toHaveLength(2));
    await user.click(button('취소'));
    await settle();
    expect(anyBox()).toHaveLength(1);
    expect(button('김철수 댓글 수정')).toHaveFocus();
  });

  it('G25: 새 댓글이 비어 있었으면 수정 칸을 닫을 때 /login', async () => {
    const { user, router } = await openComments();
    await edit(user, ' 고침');
    await expire();
    await waitFor(() => expect(anyBox()).toHaveLength(1));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });

  it.each(['새 댓글', '댓글 수정'])('%s: 글자를 다 지우고 [로그인]으로 다녀오면 커서가 꺼진 버튼 대신 글 칸으로 간다', async (which) => {
    const { user } = await openComments();
    if (which === '새 댓글') await user.type(field('댓글'), '새 댓글');
    else await edit(user, ' 고침');
    await expire();
    const guard = await box(BOX.expired);
    const input = field(which === '새 댓글' ? '댓글' : '댓글 수정');
    await user.clear(input);
    act(() => within(guard).getByRole('link', { name: /^로그인/ }).focus());
    signInElsewhere('plain');
    await comeBack();
    expect(anyBox()).toHaveLength(0);
    expect(button(which === '새 댓글' ? '등록' : '저장')).toBeDisabled();
    expect(input).toHaveFocus();
  });

  it('댓글에 글자가 있으면 다시 로그인하고 돌아왔을 때 커서가 [등록]으로 간다', async () => {
    const { user } = await openComments();
    await user.type(field('댓글'), '새 댓글');
    await expire();
    const guard = await box(BOX.expired);
    act(() => within(guard).getByRole('link', { name: /^로그인/ }).focus());
    signInElsewhere('plain');
    await comeBack();
    expect(button('등록')).toHaveFocus();
  });

  it('G24 · G30: 정지 → [글 복사]는 내용만, [정지 안내 보기] → "쓰던 댓글이 사라져요. 나갈까요?"', async () => {
    const { user, router } = await openComments();
    await user.type(field('댓글'), '새 댓글');
    await suspend();
    const guard = await box(BOX.suspended);
    await user.click(within(guard).getByRole('button', { name: '글 복사' }));
    expect(await navigator.clipboard.readText()).toBe('새 댓글');
    await user.click(within(guard).getByRole('button', { name: '정지 안내 보기' }));
    const dialog = await screen.findByRole('dialog', { name: '쓰던 댓글이 사라져요. 나갈까요?' });
    await user.click(within(dialog).getByRole('button', { name: '나가기' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/pending'));
  });

  it('G30: 메뉴로 나갈 때는 묻지 않고 /pending', async () => {
    const { user, router } = await openComments();
    await user.type(field('댓글'), '새 댓글');
    await suspend();
    await box(BOX.suspended);
    await user.click(screen.getAllByRole('link', { name: '게시판' })[0]!);
    await waitFor(() => expect(router.state.location.pathname).toBe('/pending'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('다른 회원으로 바뀐 것을 모르고 눌러도 새 댓글 · 댓글 수정이 나가지 않는다', async () => {
    const { user } = await openComments();
    await user.type(field('댓글'), '새 댓글');
    await edit(user, ' 고침');
    signInElsewhere('noteam');
    await user.click(button('등록'));
    await user.click(button('저장'));
    await waitFor(() => expect(anyBox()).toHaveLength(2));
    await settle();
    expect(written()).toHaveLength(0);
    expect(field('댓글')).toHaveValue('새 댓글');
  });

  it('G31: 팀 글 관리에서 댓글을 고치는 중 로그인이 풀림 → 남고, 글 칸 아래 · 버튼 줄 위에 상자. 남의 토큰으로 저장되지 않는다', async () => {
    serveTeams(teamWorld());
    backend.on('post', ({ id }) => {
      const p = board.posts[0]!;
      const items = [{ ...board.comments[POST_ID.redisTtl]![0]!, id: '31', postId: String(id) }];
      return { ...p, id: String(id), comments: { items, nextCursor: null } };
    });
    const { user, router } = renderRoute('/teams/1/manage', { as: 'member' });
    const list = await screen.findByRole('list', { name: '팀 글과 댓글' });
    await user.click((await within(list).findAllByRole('button', { name: /^수정: 댓글/ }))[0]!);
    const editor = await screen.findByRole('textbox', { name: '댓글 수정' });
    await user.type(editor, ' 고침');
    await expire('member');
    const guard = await box(BOX.expired);
    expect(router.state.location.pathname).toBe('/teams/1/manage');
    expect(editor.compareDocumentPosition(guard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(guard.compareDocumentPosition(button('저장')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    signInElsewhere('noteam');
    await user.click(button('저장'));
    await settle();
    expect(written()).toHaveLength(0);
  });
});

describe('짧은 입력칸', () => {
  const openTeam = async () => {
    const r = renderRoute('/teams/new', { as: 'plain' });
    await r.user.type(await screen.findByRole('textbox', { name: /팀 이름/ }), '새 팀');
    return r;
  };

  it('G20: 저절로 안 만료로는 옮기지 않고 말하지 않는다. [팀 만들기] → /login + 만료 토스트', async () => {
    const { user, router } = await openTeam();
    await expire();
    expect(router.state.location.pathname).toBe('/teams/new');
    expect(field(/팀 이름/)).toHaveValue('새 팀');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(anyBox()).toHaveLength(0);
    await user.click(button('팀 만들기'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(toasts(TOAST.login)).toHaveLength(1);
    expect(backend.calls('createTeam')).toHaveLength(0);
  });

  it('G32: 다른 탭에서 다른 회원으로 로그인 → 돌아와도 그대로, 토스트 0개. [팀 만들기] → 서버를 부르지 않고 홈 + 계정 토스트', async () => {
    const { user, router } = await openTeam();
    signInElsewhere('noteam');
    await comeBack();
    expect(router.state.location.pathname).toBe('/teams/new');
    expect(field(/팀 이름/)).toHaveValue('새 팀');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(anyBox()).toHaveLength(0);
    await user.click(button('팀 만들기'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
    await waitFor(() => expect(toasts(TOAST.switched)).toHaveLength(1));
    expect(toasts(TOAST.login)).toHaveLength(0);
    expect(backend.calls('createTeam')).toHaveLength(0);
  });

  it.each(['돌아와서 안 뒤', '알기 전에'])('G33: 다른 탭에서 로그아웃 → %s [팀 만들기]를 눌러도 /login + 만료 토스트 1개', async (when) => {
    const { user, router } = await openTeam();
    tokenStore.clear();
    if (when === '돌아와서 안 뒤') await comeBack();
    expect(router.state.location.pathname).toBe('/teams/new');
    expect(field(/팀 이름/)).toHaveValue('새 팀');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    await user.click(button('팀 만들기'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    await settle();
    expect(toasts(TOAST.login)).toHaveLength(1);
    expect(backend.calls('createTeam')).toHaveLength(0);
  });

  it('쓴 것이 없으면 다른 탭에서 로그아웃했을 때 토스트 없이 /login (43-15)', async () => {
    const { router } = renderRoute('/teams/new', { as: 'plain' });
    await screen.findByRole('textbox', { name: /팀 이름/ });
    tokenStore.clear();
    await comeBack();
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('G29: 정지면 바로 /pending. 토스트 0개', async () => {
    const { router } = await openTeam();
    await suspend();
    await waitFor(() => expect(router.state.location.pathname).toBe('/pending'));
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });
});
