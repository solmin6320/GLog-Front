import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { backend, backendError, rateLimited } from '@/test/backend';
import { adminBaseline, installAdminMembers, memberItem, PEOPLE, type AdminMemberItem } from '@/test/fixtures/admin';
import { PERSONAS } from '@/test/personas';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

// AD-01 회원 관리 — 흐름문구 40-13 M1 ~ M8. 실제 라우트 · 브리지를 타고 네트워크만 가짜다
const REASON = '게시판에 광고 글을 되풀이해서 올렸어요.\n\n안내한 뒤에도 같은 글이 올라와 정지합니다.';

/** 가입 최신순: 최수진 · 정하늘(정지) · 한동관(관리자, 나) · 이민수 */
const seed = (): AdminMemberItem[] => [
  memberItem(PEOPLE.sujin, '2026-09-30T09:00:00+09:00'),
  memberItem(PEOPLE.haneul, '2026-09-20T09:00:00+09:00', { status: 'SUSPENDED', suspendedAt: '2026-09-28T18:49:00+09:00', suspendReason: REASON }),
  memberItem(PEOPLE.member, '2026-09-02T09:00:00+09:00', { role: 'ADMIN' }),
  memberItem(PEOPLE.minsu, '2025-12-31T09:00:00+09:00'),
];

let members: AdminMemberItem[];
beforeEach(() => {
  adminBaseline();
  members = seed();
  installAdminMembers(members);
});

const rowOf = (nickname: string) => {
  const row = within(screen.getByRole('table', { name: '회원 목록' }))
    .getAllByRole('row')
    .slice(1)
    .find((r) => within(r).queryByText(nickname, { exact: true }));
  if (!row) throw new Error(`${nickname} 줄이 없다`);
  return row;
};
const names = () =>
  within(screen.getByRole('table', { name: '회원 목록' }))
    .getAllByRole('row')
    .slice(1)
    .map((r) => within(r).getByText(/^@/).textContent?.slice(1));
const button = (name: string) => screen.getByRole('button', { name });
const lists = () => backend.calls('adminMembers');
const toastTone = async (text: string) => (await screen.findByText(text, { selector: '[data-tone] > span' })).parentElement?.getAttribute('data-tone');
const noDialog = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

async function open(path = '/admin/members') {
  const view = renderRoute(path);
  await screen.findByRole('table', { name: '회원 목록' });
  return view;
}
async function openDialog(user: Awaited<ReturnType<typeof open>>['user'], name: string) {
  await user.click(button(name));
  return screen.findByRole('dialog');
}
/** 그 쓰기만 백엔드에 닿지 못하게 */
const offline = (field: string) =>
  server.use(
    http.post('*/__backend/graphql', async ({ request }) => {
      const body = (await request.clone().json()) as { query: string };
      return body.query.includes(field) ? HttpResponse.error() : undefined;
    }),
  );

describe('AD-01 회원 관리 — 목록', () => {
  it('M1: 관리자 탭 맨 끝이 "회원 관리"(배지 없음)이고 지금 탭이다', async () => {
    await open();
    const tab = screen.getByRole('link', { name: '회원 관리' });
    expect(tab).toHaveAttribute('href', '/admin/members');
    expect(tab).toHaveAttribute('aria-current', 'page');
    const tabs = within(tab.closest('nav') as HTMLElement).getAllByRole('link');
    expect(tabs.at(-1)).toBe(tab);
    expect(tab).toHaveTextContent(/^회원 관리$/);
    expect(screen.getByRole('heading', { level: 2, name: '회원 관리' })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toContain('회원 관리'));
  });

  it('M1: 관리자가 아니면 권한 없음 — 명단을 묻지 않는다', async () => {
    renderRoute('/admin/members', { as: 'plain' });
    expect(await screen.findByText('이 페이지에 들어올 권한이 없어요.')).toBeInTheDocument();
    expect(lists()).toHaveLength(0);
  });

  it('M2: 처음은 전체(status 없이), 상태를 바꾸면 주소와 서버 값이 함께 바뀐다. 사람 수가 없다', async () => {
    const { user, router } = await open();
    expect(screen.getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['회원', '가입', '상태', '처리']);
    expect(names()).toEqual(['sujin-choi', 'haneul-jung', 'handong-gwan', 'minsu-lee']);
    expect(lists()[0]?.args).toEqual({ query: null, status: null, after: null });
    expect(within(rowOf('이민수')).getByText('2025.12.31')).toBeInTheDocument();
    expect(within(rowOf('이민수')).getByText('이용 중')).toBeInTheDocument();
    expect(within(screen.getByRole('main')).queryByText(/\d+(명|건)/)).not.toBeInTheDocument();
    // 한 쪽뿐이면 끝 문구도 없다
    expect(screen.queryByText('여기까지예요.')).not.toBeInTheDocument();

    const filter = screen.getByRole('combobox', { name: '상태' });
    expect(within(filter).getAllByRole('option').map((o) => o.textContent)).toEqual(['전체', '이용 중', '이용 정지']);
    await user.selectOptions(filter, '이용 정지');
    await waitFor(() => expect(names()).toEqual(['haneul-jung']));
    expect(router.state.location.search).toBe('?status=suspended');
    expect(lists().at(-1)?.args).toMatchObject({ status: 'SUSPENDED' });

    await user.selectOptions(filter, '이용 중');
    await waitFor(() => expect(names()).toEqual(['sujin-choi', 'handong-gwan', 'minsu-lee']));
    expect(router.state.location.search).toBe('?status=active');
    await user.selectOptions(filter, '전체');
    await waitFor(() => expect(names()).toHaveLength(4));
    expect(router.state.location.search).toBe('');
  });

  it('주소의 모르는 status는 전체로 본다', async () => {
    await open('/admin/members?status=gone');
    expect(screen.getByRole('combobox', { name: '상태' })).toHaveValue('all');
    expect(lists()[0]?.args).toMatchObject({ status: null });
  });

  it.each(['김', '@김'])('M3: 검색어 "%s" → 칸 아래 안내, 서버를 부르지 않는다', async (word) => {
    const { user, router } = await open();
    const before = lists().length;
    const box = screen.getByRole('searchbox', { name: '회원 검색' });
    expect(box).toHaveAttribute('placeholder', '닉네임 또는 GitHub 아이디');
    await user.type(box, `${word}{Enter}`);
    expect(await screen.findByText('2자 이상 입력해 주세요.')).toBeInTheDocument();
    expect(router.state.location.search).toBe('');
    expect(lists()).toHaveLength(before);
  });

  it('M3: @아이디로 찾고, 0명이면 [검색 지우기]로 상태는 남기고 지운다. 칸을 비우면 바로 돌아간다', async () => {
    const { user, router } = await open('/admin/members?status=active');
    const box = screen.getByRole('searchbox', { name: '회원 검색' });
    await user.type(box, '@minsu{Enter}');
    await waitFor(() => expect(names()).toEqual(['minsu-lee']));
    await user.clear(box);
    await waitFor(() => expect(router.state.location.search).toBe('?status=active'));

    await user.type(box, 'kimm{Enter}');
    expect(await screen.findByText('검색 결과가 없어요. 다른 말로 찾아보세요.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await user.click(button('검색 지우기'));
    await screen.findByRole('table', { name: '회원 목록' });
    expect(router.state.location.search).toBe('?status=active');
    expect(box).toHaveValue('');
  });

  it('이용 정지한 회원이 없으면 버튼 없는 빈 상태', async () => {
    installAdminMembers([memberItem(PEOPLE.sujin, '2026-09-30T09:00:00+09:00')]);
    renderRoute('/admin/members?status=suspended');
    expect(await screen.findByText('이용 정지한 회원이 없어요.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '검색 지우기' })).not.toBeInTheDocument();
  });

  it('M4: 관리자 줄에는 버튼이 없고, 정지 줄은 닉네임이 글자이며 [정지 해제]만 있다', async () => {
    await open();
    const admin = rowOf('한동관');
    expect(within(admin).getByText('관리자')).toBeInTheDocument();
    expect(within(admin).queryByRole('button')).not.toBeInTheDocument();
    expect(within(admin).getByRole('link', { name: '한동관' })).toHaveAttribute('href', '/profile/1');

    const suspended = rowOf('정하늘');
    expect(within(suspended).queryByRole('link', { name: '정하늘' })).not.toBeInTheDocument();
    expect(within(suspended).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['정지 해제: 정하늘']);
    expect(within(suspended).getByText('이용 정지')).toHaveAttribute('data-tone', 'bad');
    expect(within(suspended).getByText('2026.09.28 18:49부터')).toBeInTheDocument();
    expect(within(suspended).getByText(/^사유: 게시판에 광고 글을/)).toBeInTheDocument();

    const active = rowOf('최수진');
    expect(within(active).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['관리자로 지정: 최수진', '정지: 최수진']);
    const github = within(active).getByRole('link', { name: /@sujin-choi/ });
    expect(github).toHaveAttribute('href', 'https://github.com/sujin-choi');
    expect(github).toHaveAttribute('target', '_blank');
    expect(github).toHaveAccessibleName(/새 탭에서 열려요/);
  });

  it('[더 보기]로 20명씩 잇고, 두 쪽을 본 뒤 끝이면 "여기까지예요."', async () => {
    installAdminMembers(Array.from({ length: 23 }, (_, i) => memberItem({ id: String(100 + i), nickname: `회원${i}`, githubLogin: `m-${i}` }, '2026-09-01T09:00:00+09:00')));
    const { user } = await open();
    expect(names()).toHaveLength(20);
    await user.click(button('더 보기'));
    await waitFor(() => expect(names()).toHaveLength(23));
    expect(lists().at(-1)?.args).toMatchObject({ after: '20' });
    expect(screen.getByText('여기까지예요.')).toBeInTheDocument();
    expect(screen.getByText('회원20').closest('tr')).toHaveFocus();
  });
});

describe('AD-01 회원 관리 — 정지', () => {
  it.each(['', '   ', '\u200B'])('M5: 빈 사유(%j)는 칸 아래 안내 · 커서는 칸 · 보내지 않는다', async (text) => {
    const { user } = await open();
    const dialog = await openDialog(user, '정지: 최수진');
    const box = within(dialog).getByRole('textbox', { name: /^정지 사유/ });
    if (text) {
      await user.click(box);
      await user.paste(text);
    }
    await user.click(within(dialog).getByRole('button', { name: '정지' }));
    expect(await within(dialog).findByText('정지 사유를 입력해 주세요.')).toBeInTheDocument();
    expect(box).toHaveFocus();
    expect(backend.calls('suspendMember')).toHaveLength(0);
  });

  it('500자는 칸이 막고, 그래도 넘으면 안내하고 보내지 않는다 (40-4)', async () => {
    const { user } = await open();
    const dialog = await openDialog(user, '정지: 최수진');
    const box = within(dialog).getByRole('textbox', { name: /^정지 사유/ });
    await user.click(box);
    await user.paste('가'.repeat(501));
    expect(box).toHaveValue('가'.repeat(500));
    // 칸의 제한을 지나온 값
    fireEvent.change(box, { target: { value: '가'.repeat(501) } });
    await user.click(within(dialog).getByRole('button', { name: '정지' }));
    expect(await within(dialog).findByText('정지 사유는 500자까지 쓸 수 있어요.')).toBeInTheDocument();
    expect(backend.calls('suspendMember')).toHaveLength(0);
  });

  it('M5 · M6: 앞뒤 빈 칸을 떼고 보내고, 전체에서는 그 줄이 바뀌고 커서는 [정지 해제]', async () => {
    const { user } = await open();
    const dialog = await openDialog(user, '정지: 최수진');
    expect(dialog).toHaveAccessibleName('최수진님의 이용을 정지할까요?');
    expect(within(dialog).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '바로 이용할 수 없게 되고, 관리자가 풀 때까지 이어져요.',
      '이번 주부터 정지를 푼 주까지는 판정하지 않아요.',
      '팀장인 팀은 가장 먼저 들어온 팀원이 이어받아요.',
    ]);
    expect(within(dialog).getByText('정지된 회원에게 이 사유가 그대로 보여요.')).toBeInTheDocument();
    const before = lists().length;
    await user.click(within(dialog).getByRole('textbox', { name: /^정지 사유/ }));
    await user.paste('  광고 글\n반복  ');
    await user.click(within(dialog).getByRole('button', { name: '정지' }));

    expect(await toastTone('이용을 정지했어요.')).toBe('success');
    expect(backend.calls('suspendMember').map((c) => c.args)).toEqual([{ memberId: '8', reason: '광고 글\n반복' }]);
    await noDialog();
    const row = rowOf('최수진');
    expect(within(row).getByText('이용 정지')).toBeInTheDocument();
    expect(within(row).getByText('2026.10.01 10:00부터')).toBeInTheDocument();
    expect(row).toHaveTextContent('사유: 광고 글 반복');
    await waitFor(() => expect(button('정지 해제: 최수진')).toHaveFocus());
    // 서버 답으로 그 줄만 바꾼다 — 목록을 다시 받지 않는다
    expect(lists()).toHaveLength(before);
  });

  it('M6: 이용 중만 보던 때는 줄이 빠지고 커서는 다음 줄의 첫 버튼 (버튼 없는 관리자 줄은 건너뛴다)', async () => {
    const { user } = await open('/admin/members?status=active');
    const dialog = await openDialog(user, '정지: 최수진');
    await user.type(within(dialog).getByRole('textbox', { name: /^정지 사유/ }), '광고');
    await user.click(within(dialog).getByRole('button', { name: '정지' }));
    await waitFor(() => expect(names()).toEqual(['handong-gwan', 'minsu-lee']));
    await waitFor(() => expect(button('관리자로 지정: 이민수')).toHaveFocus());
  });

  it('M6: 빠진 줄 아래에 버튼이 없으면 커서는 제목 "회원 관리"', async () => {
    const { user } = await open('/admin/members?status=active');
    const dialog = await openDialog(user, '정지: 이민수');
    await user.type(within(dialog).getByRole('textbox', { name: /^정지 사유/ }), '광고');
    await user.click(within(dialog).getByRole('button', { name: '정지' }));
    await waitFor(() => expect(names()).toEqual(['sujin-choi', 'handong-gwan']));
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: '회원 관리' })).toHaveFocus());
  });

  it('M7: CONFLICT → 창을 닫고 알린 뒤 목록을 다시 받는다', async () => {
    const { user } = await open();
    const dialog = await openDialog(user, '정지: 최수진');
    // 그새 다른 관리자가 정지했다
    Object.assign(members[0]!, { status: 'SUSPENDED', suspendedAt: '2026-10-01T09:59:00+09:00', suspendReason: '먼저 정지' });
    await user.type(within(dialog).getByRole('textbox', { name: /^정지 사유/ }), '광고');
    const before = lists().length;
    await user.click(within(dialog).getByRole('button', { name: '정지' }));
    expect(await toastTone('지금은 정지할 수 없는 회원이에요. 바뀐 목록을 확인해 주세요.')).toBe('error');
    await noDialog();
    await waitFor(() => expect(within(rowOf('최수진')).getByText('사유: 먼저 정지')).toBeInTheDocument());
    expect(lists()).toHaveLength(before + 1);
    await waitFor(() => expect(button('정지 해제: 최수진')).toHaveFocus());
  });

  it('NOT_FOUND → "찾을 수 없는 회원이에요." + 목록 다시 받기', async () => {
    const { user } = await open();
    const dialog = await openDialog(user, '정지: 최수진');
    members.splice(0, 1);
    await user.type(within(dialog).getByRole('textbox', { name: /^정지 사유/ }), '광고');
    await user.click(within(dialog).getByRole('button', { name: '정지' }));
    expect(await toastTone('찾을 수 없는 회원이에요.')).toBe('error');
    await noDialog();
    await waitFor(() => expect(names()).toEqual(['haneul-jung', 'handong-gwan', 'minsu-lee']));
  });

  it('M7: 연결 끊김 → 공용 토스트, 창과 쓴 사유가 남는다', async () => {
    const { user } = await open();
    const dialog = await openDialog(user, '정지: 최수진');
    const box = within(dialog).getByRole('textbox', { name: /^정지 사유/ });
    await user.type(box, '광고 글');
    offline('suspendMember');
    await user.click(within(dialog).getByRole('button', { name: '정지' }));
    expect(await toastTone('인터넷 연결을 확인해 주세요.')).toBe('error');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(box).toHaveValue('광고 글');
  });

  it.each([
    ['REASON_REQUIRED', '정지 사유를 입력해 주세요.'],
    ['INVALID_INPUT', '정지 사유는 500자까지 쓸 수 있어요.'],
  ])('서버가 %s로 거절하면 칸 아래에 보이고 창은 그대로, 커서는 칸', async (code, text) => {
    backend.on('suspendMember', () => {
      throw backendError(code);
    });
    const { user } = await open();
    const dialog = await openDialog(user, '정지: 최수진');
    const box = within(dialog).getByRole('textbox', { name: /^정지 사유/ });
    await user.type(box, '광고');
    await user.click(within(dialog).getByRole('button', { name: '정지' }));
    expect(await within(dialog).findByText(text)).toBeInTheDocument();
    expect(box).toHaveFocus();
    expect(box).toHaveValue('광고');
    expect(document.querySelectorAll('[data-tone] > span')).toHaveLength(document.querySelectorAll('main [data-tone] > span').length);
  });

  it('RATE_LIMITED는 공용 안내 문구, 창은 남는다', async () => {
    backend.on('suspendMember', () => {
      throw rateLimited(30);
    });
    const { user } = await open();
    const dialog = await openDialog(user, '정지: 최수진');
    await user.type(within(dialog).getByRole('textbox', { name: /^정지 사유/ }), '광고');
    await user.click(within(dialog).getByRole('button', { name: '정지' }));
    expect(await toastTone('너무 자주 시도했어요. 잠시 뒤에 다시 시도해 주세요.')).toBe('info');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('보내는 동안 [취소] · 닫기가 잠기고 Esc로도 닫히지 않는다. 두 번 보내지 않는다', async () => {
    let release = () => {};
    const gate = new Promise<void>((ok) => (release = ok));
    backend.on('suspendMember', async () => {
      await gate;
      return { ...members[0]!, status: 'SUSPENDED', suspendedAt: '2026-10-01T10:00:00+09:00', suspendReason: '광고' };
    });
    const { user } = await open();
    const dialog = await openDialog(user, '정지: 최수진');
    await user.type(within(dialog).getByRole('textbox', { name: /^정지 사유/ }), '광고');
    const submit = within(dialog).getByRole('button', { name: '정지' });
    await user.click(submit);
    await waitFor(() => expect(within(dialog).getByRole('button', { name: '취소' })).toBeDisabled());
    await user.keyboard('{Escape}');
    await user.click(submit);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    release();
    await noDialog();
    expect(backend.calls('suspendMember')).toHaveLength(1);
  });

  it('열면 커서는 사유 칸, [취소]하면 누른 버튼으로 돌아온다', async () => {
    const { user } = await open();
    const dialog = await openDialog(user, '정지: 최수진');
    expect(within(dialog).getByRole('textbox', { name: /^정지 사유/ })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    await noDialog();
    await waitFor(() => expect(button('정지: 최수진')).toHaveFocus());
  });
});

describe('AD-01 회원 관리 — 정지 해제 · 관리자로 지정', () => {
  it('M8: 해제 창에 사유 전체(줄바꿈 그대로)가 보이고, 성공하면 줄이 이용 중으로 바뀐다', async () => {
    const { user } = await open();
    const dialog = await openDialog(user, '정지 해제: 정하늘');
    expect(dialog).toHaveAccessibleName('정하늘님의 정지를 풀까요?');
    expect(within(dialog).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '바로 다시 이용할 수 있어요.',
      '이번 주는 판정하지 않고, 다음 주부터 판정해요.',
      '다른 팀원에게 넘어간 팀장은 되돌리지 않아요.',
    ]);
    expect(within(dialog).getByText('정지 사유').nextElementSibling?.textContent).toBe(REASON);
    await user.click(within(dialog).getByRole('button', { name: '정지 해제' }));
    expect(await toastTone('정지를 풀었어요.')).toBe('success');
    expect(backend.calls('unsuspendMember').map((c) => c.args)).toEqual([{ memberId: '7' }]);
    await noDialog();
    expect(within(rowOf('정하늘')).getByText('이용 중')).toBeInTheDocument();
    expect(within(rowOf('정하늘')).getByRole('link', { name: '정하늘' })).toHaveAttribute('href', '/profile/7');
    await waitFor(() => expect(button('관리자로 지정: 정하늘')).toHaveFocus());
  });

  it('이용 정지만 보다가 마지막 회원을 풀면 빈 상태가 되고 커서는 제목', async () => {
    const { user } = await open('/admin/members?status=suspended');
    const dialog = await openDialog(user, '정지 해제: 정하늘');
    await user.click(within(dialog).getByRole('button', { name: '정지 해제' }));
    expect(await screen.findByText('이용 정지한 회원이 없어요.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { level: 2, name: '회원 관리' })).toHaveFocus());
  });

  it('관리자로 지정: 확인창 → 줄에 "관리자"가 붙고 버튼이 없어진다. 커서는 다음 줄로', async () => {
    const { user } = await open();
    const dialog = await openDialog(user, '관리자로 지정: 최수진');
    expect(dialog).toHaveAccessibleName('최수진님을 관리자로 지정할까요?');
    expect(within(dialog).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '회원 · 경고 · 면제 · 공지 · 게시물을 관리할 수 있어요.',
      '지정하면 이 화면에서 되돌릴 수 없어요.',
    ]);
    await user.click(within(dialog).getByRole('button', { name: '관리자로 지정' }));
    expect(await toastTone('관리자로 지정했어요.')).toBe('success');
    expect(backend.calls('promoteMemberToAdmin').map((c) => c.args)).toEqual([{ memberId: '8' }]);
    await noDialog();
    expect(within(rowOf('최수진')).getByText('관리자')).toBeInTheDocument();
    expect(within(rowOf('최수진')).queryByRole('button')).not.toBeInTheDocument();
    await waitFor(() => expect(button('정지 해제: 정하늘')).toHaveFocus());
  });

  it.each([
    ['정지 해제: 정하늘', '정지 해제', 'unsuspendMember', '이미 정지가 풀린 회원이에요.'],
    ['관리자로 지정: 최수진', '관리자로 지정', 'promoteMemberToAdmin', '지금은 관리자로 지정할 수 없는 회원이에요. 바뀐 목록을 확인해 주세요.'],
  ])('%s CONFLICT → 창을 닫고 알린 뒤 목록을 다시 받는다', async (open_, confirm, field, text) => {
    backend.on(field, () => {
      throw backendError('CONFLICT');
    });
    const { user } = await open();
    const dialog = await openDialog(user, open_);
    const before = lists().length;
    await user.click(within(dialog).getByRole('button', { name: confirm }));
    expect(await toastTone(text)).toBe('error');
    await noDialog();
    await waitFor(() => expect(lists()).toHaveLength(before + 1));
  });
});

it('회원의 사진을 보인다. 없으면 첫 글자 (백엔드 #147)', async () => {
  const photo = 'https://avatars.githubusercontent.com/u/8';
  Object.assign(members[0]!, { profileImageUrl: photo });
  await open();
  expect(rowOf('최수진').querySelector('img')).toHaveAttribute('src', photo);
  expect(rowOf('이민수').querySelector('img')).toBeNull();
});

it('명단이 회원의 사진을 지우지 않는다 — 헤더의 내 사진은 그대로다', async () => {
  const photo = 'https://avatars.githubusercontent.com/u/1';
  const { id, nickname, githubLogin, role, status } = PERSONAS.member;
  backend.on('me', { id, nickname, githubLogin, role, status, profileImageUrl: photo, suspendReason: null, suspendedAt: null });
  await open();
  await waitFor(() => expect(document.querySelector(`header img[src^="${photo}"]`)).not.toBeNull());
});
