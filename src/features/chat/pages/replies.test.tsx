/**
 * CT-02 답글 · 나를 부르기 · 그 메시지로의 화면 (흐름문구 49-15 · 49-16 · 49-19, CN 표).
 */
import { act, createEvent, fireEvent, screen, within } from '@testing-library/react';
import { tokenStore } from '@/shared/api/tokenStore';
import { backend, backendError } from '@/test/backend';
import { breakRequests } from '@/test/chat';
import { button, fakeLayout, field, heading, inRow, lines, openRoom, replyField, rowOf, said, scroller, scrollTo, setDevice, threadScroller, type ChatScreenProbe } from '@/test/chatScreen';
import { chatWorld, messageId, serveChat, type ChatWorld, type MessageFx } from '@/test/fixtures/chat';
import { serveTeams, teamWorld } from '@/test/fixtures/teams';
import { count, pass, quiet, setVisible, settle, startVisible, toasts } from '@/test/grassLive';
import { testTokenFor } from '@/test/personas';
import { realtime } from '@/test/realtime';

let world: ChatWorld;
beforeEach(() => {
  startVisible();
  realtime.install();
  world = chatWorld();
  serveTeams(teamWorld());
  serveChat(world);
  setDevice();
});
afterEach(() => vi.unstubAllGlobals());

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
const putReplies = (root: MessageFx, n: number, by = '2') => range(1, n).map((t) => world.put('11', by, `답${t}`, { parentId: root.id }));
const at = (r: ChatScreenProbe) => r.router.state.location.pathname + r.router.state.location.search;
const rowById = (id: string, inside: ParentNode = document) => inside.querySelector<HTMLElement>(`[data-message="${id}"]`)!;
const openReplies = async (r: ChatScreenProbe, text: string) => {
  await r.user.click(inRow(text).getByRole('button', { name: /메시지에 답글, / }));
  await settle(() => void replyField());
  await quiet();
};
/** [글 복사]를 눌러 user-event의 클립보드에 들어간 글 */
const copied = async (r: ChatScreenProbe) => {
  await r.user.click(button('글 복사'));
  await quiet();
  return navigator.clipboard.readText();
};
const options = () => screen.queryAllByRole('option').map((o) => o.textContent);

describe('답글 (49-15)', () => {
  it('메시지마다 [답글]이 있고 이름으로 누구의 것인지 읽는다. 누르면 주소가 쌓이고 입력칸에 초점이 간다', async () => {
    const root = world.put('11', '2', '처음');
    world.put('11', '1', '내 글');
    const r = await openRoom();
    expect(inRow('처음').getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([expect.stringMatching(/^김철수님의 메시지에 답글, /)]);
    expect(inRow('내 글').getAllByRole('button').map((b) => b.textContent)).toEqual(['답글', '수정', '삭제']);
    await openReplies(r, '처음');
    expect(at(r)).toBe(`/teams/1/chat/11?thread=${root.id}`);
    expect(heading('답글')).toBeInTheDocument();
    expect(replyField()).toHaveFocus();
    expect(replyField()).toHaveAccessibleName('김철수님의 메시지에 달 답글');
    expect(screen.getByText('아직 답글이 없어요.')).toBeInTheDocument();
    expect(within(threadScroller()).queryByRole('button', { name: /에 답글, / })).toBeNull();
  });

  it('보내면 답글 칸에만 붙고 메시지 아래 버튼에 수와 시각이 있다', async () => {
    const root = world.put('11', '2', '처음');
    const r = await openRoom();
    await openReplies(r, '처음');
    await r.user.type(replyField(), '내 답글{Enter}');
    await quiet();
    expect(lines(threadScroller())).toEqual(['처음', '답글 1개', '내 답글']);
    expect(lines()).not.toContain('내 답글');
    expect(rowById(root.id, scroller()).querySelector('[data-replies]')).toHaveTextContent(/^답글 1개 · 마지막 \d+\/\d+ \d\d:\d\d$/);
    expect(rowById(root.id, scroller()).querySelector('[data-replies]')).toHaveAttribute('aria-expanded', 'true');
    expect(field()).toHaveValue('');
  });

  it('CN9: 마우스 기기에서 닫으면 초점이 답글 N개, 답글이 없으면 그 메시지다', async () => {
    const root = world.put('11', '2', '처음');
    putReplies(root, 1);
    const none = world.put('11', '2', '없음');
    const r = await openRoom();
    await openReplies(r, '처음');
    await r.user.click(button('답글 닫기'));
    await quiet();
    expect(at(r)).toBe('/teams/1/chat/11');
    expect(button(/^답글 1개/)).toHaveFocus();
    await openReplies(r, '없음');
    await r.user.click(button('답글 닫기'));
    await quiet();
    expect(rowById(none.id)).toHaveFocus();
  });

  it('CN9: 손가락 기기는 ⋯에서 열고 제목에 초점, 닫으면 ⋯로 돌아온다. 남의 글에는 [답글]만 있다', async () => {
    setDevice({ width: 375, touch: true });
    world.put('11', '2', '처음');
    const r = await openRoom();
    await r.user.click(button(/^김철수님의 메시지 메뉴/));
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['답글']);
    await r.user.click(screen.getByRole('menuitem', { name: '답글' }));
    await settle(() => expect(heading('답글')).toHaveFocus());
    expect(document.querySelector('.room:not(.thread)')).toHaveClass('covered');
    await r.user.click(button('대화로 돌아가기'));
    await quiet();
    expect(button(/^김철수님의 메시지 메뉴/)).toHaveFocus();
    expect(document.querySelector('.covered')).toBeNull();
  });

  it('주소로 바로 들어왔으면 닫을 때 thread를 뺀 주소로 바꾼다', async () => {
    const root = world.put('11', '2', '처음');
    const r = await openRoom(`/teams/1/chat/11?thread=${root.id}`);
    await settle(() => void replyField());
    await r.user.click(button('답글 닫기'));
    await quiet();
    expect([at(r), r.router.state.historyAction]).toEqual(['/teams/1/chat/11', 'REPLACE']);
  });

  it('원래 메시지가 없으면 삭제된 메시지라고 하고 [대화로 돌아가기]가 있다', async () => {
    const r = await openRoom(`/teams/1/chat/11?thread=${messageId(999)}`);
    await settle(() => void heading('삭제된 메시지예요.'));
    expect(screen.queryByRole('textbox', { name: /달 답글$/ })).toBeNull();
    await r.user.click(button('대화로 돌아가기'));
    await quiet();
    expect(at(r)).toBe('/teams/1/chat/11');
  });

  it('보던 중에 원래 메시지가 사라지면 쓰던 답글을 보인다', async () => {
    const root = world.put('11', '2', '처음');
    const r = await openRoom();
    await openReplies(r, '처음');
    await r.user.type(replyField(), '쓰던 답글');
    world.channel('11').messages = [];
    act(() => world.tellDeleted('11', root.id, null));
    await settle(() => void heading('삭제된 메시지예요.'));
    expect(await copied(r)).toBe('쓰던 답글');
  });

  it('답글을 쓰는 동안 채널이 삭제되면 채널의 안내에 쓰던 답글이 있다', async () => {
    world.put('11', '2', '처음');
    const r = await openRoom();
    await openReplies(r, '처음');
    await r.user.type(replyField(), '쓰던 답글');
    const [gone] = world.channels.splice(0, 1);
    act(() => world.tellChannel('CHANNEL_DELETED', gone!));
    await settle(() => expect(screen.queryByRole('heading', { name: '답글' })).toBeNull());
    expect(heading('채널이 삭제됐어요.')).toHaveFocus();
    expect(await copied(r)).toBe('쓰던 답글');
  });

  it('답글을 받지 못하면 그 자리에 말하고 [다시 시도]로 잇는다. 입력칸은 있다', async () => {
    const root = world.put('11', '2', '처음');
    putReplies(root, 1);
    const r = await openRoom();
    breakRequests('chatThread', 502, 1);
    await r.user.click(inRow('처음').getByRole('button', { name: /메시지에 답글, / }));
    await settle(() => expect(within(threadScroller()).getByRole('alert')).toHaveTextContent('불러오지 못했어요.'));
    expect(replyField()).toBeInTheDocument();
    await r.user.click(within(threadScroller()).getByRole('button', { name: '다시 시도' }));
    await settle(() => expect(lines(threadScroller())).toContain('답1'));
  });

  it('더 있으면 [답글 더 보기]로 잇고 구분 줄은 전체 수다', async () => {
    const root = world.put('11', '2', '처음');
    putReplies(root, 23);
    const r = await openRoom();
    await openReplies(r, '처음');
    expect(lines(threadScroller())).toContain('답글 23개');
    expect(lines(threadScroller())).not.toContain('답23');
    await r.user.click(button('답글 더 보기'));
    await settle(() => expect(lines(threadScroller())).toContain('답23'));
    expect(screen.queryByRole('button', { name: '답글 더 보기' })).toBeNull();
  });

  it('답글을 고치고 지운다. 끝나면 초점은 답글 칸에 있다', async () => {
    const root = world.put('11', '2', '처음');
    putReplies(root, 1, '1');
    const r = await openRoom();
    await openReplies(r, '처음');
    const row = within(threadScroller());
    await r.user.click(row.getByRole('button', { name: /^내 메시지 수정/ }));
    const edit = screen.getByRole('textbox', { name: '메시지 수정' });
    expect(threadScroller()).toContainElement(edit);
    await r.user.clear(edit);
    await r.user.type(edit, '고친 답{Enter}');
    await quiet();
    expect(lines(threadScroller())).toContain('고친 답');
    await r.user.click(row.getByRole('button', { name: /^내 메시지 삭제/ }));
    await r.user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '삭제' }));
    await quiet();
    expect(lines(threadScroller())).toEqual(['처음', '', '아직 답글이 없어요.']);
    expect(document.activeElement?.closest('.thread')).not.toBeNull();
  });

  it('새 답글을 읽어 준다', async () => {
    const root = world.put('11', '2', '처음');
    const r = await openRoom();
    await openReplies(r, '처음');
    world.reply(root, '3', '새 답글');
    await quiet();
    expect(said()).toBe('이영희: 새 답글');
  });
});

describe('대화를 덮은 답글 칸 (1280 미만)', () => {
  const openCovering = async (draft = '') => {
    setDevice({ width: 1024 });
    world.put('11', '2', '처음');
    const r = await openRoom();
    if (draft) await r.user.type(field(), draft);
    await openReplies(r, '처음');
    return r;
  };
  const inThread = () => within(document.querySelector<HTMLElement>('.thread')!);

  it('끊기면 답글 칸의 머리 아래에도 안내 줄과 [다시 연결]이 있다 (49-10)', async () => {
    const r = await openCovering();
    realtime.answer = 'dead';
    act(() => realtime.drop());
    await pass(4000);
    expect(inThread().getByText('연결이 끊겨 새 메시지가 늦을 수 있어요.', { selector: '.connText' })).toBeInTheDocument();
    realtime.answer = 'accept';
    await r.user.click(inThread().getByRole('button', { name: '다시 연결' }));
    await settle(() => expect(document.querySelector('.conn')).toBeNull());
    expect(heading('답글')).toHaveFocus();
  });

  it('1280에서는 대화의 안내 줄 하나뿐이다', async () => {
    world.put('11', '2', '처음');
    const r = await openRoom();
    await openReplies(r, '처음');
    realtime.answer = 'dead';
    act(() => realtime.drop());
    await pass(4000);
    expect(document.querySelectorAll('.conn')).toHaveLength(1);
    expect(inThread().queryByRole('button', { name: '다시 연결' })).toBeNull();
  });

  it('덮인 대화에 쓰던 글이 있어 화면이 남으면 상자가 답글 입력칸 위에 보인다 (49-11)', async () => {
    await openCovering('쓰던 글');
    const key = Object.keys(localStorage).find((k) => localStorage.getItem(k) === testTokenFor('member'))!;
    act(() => {
      tokenStore.clear();
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: null, storageArea: localStorage }));
    });
    setVisible(false);
    await pass(10_000);
    setVisible(true);
    await pass(1000);
    await settle(() => void inThread().getByRole('group', { name: /^로그인이 풀렸어요/ }));
    expect(inThread().getByRole('link', { name: /로그인/ })).toBeInTheDocument();
  });
});

describe('나를 부르기 (49-16)', () => {
  it('CN4 · CN8: @를 치면 전체와 나를 뺀 팀원이 뜬다. Enter는 고르기이고 보내지 않는다', async () => {
    const r = await openRoom();
    expect(count('teamMembers')).toBe(0);
    await r.user.type(field(), '@');
    await settle(() => expect(options().length).toBeGreaterThan(1));
    expect(options()[0]).toContain('전체팀원 모두에게 알려요.');
    expect(options().join()).not.toContain('handong-gwan');
    expect(field()).toHaveAttribute('aria-activedescendant', screen.getAllByRole('option')[0]!.id);
    await r.user.type(field(), '김');
    expect(options()).toEqual([expect.stringMatching(/김철수@chulsoo-kim$/)]);
    await r.user.keyboard('{Enter}');
    expect(field()).toHaveValue('@chulsoo-kim ');
    expect(options()).toEqual([]);
    expect(count('sendChatMessage')).toBe(0);
    await r.user.keyboard('{Enter}');
    await quiet();
    expect(count('sendChatMessage')).toBe(1);
    expect(count('teamMembers')).toBe(1);
  });

  it('Esc로 닫으면 그 @에서는 다시 열지 않는다. 이메일에는 열지 않는다', async () => {
    const r = await openRoom();
    await r.user.type(field(), '@');
    await settle(() => expect(options().length).toBeGreaterThan(1));
    await r.user.keyboard('{Escape}');
    await r.user.type(field(), '김');
    expect(options()).toEqual([]);
    await r.user.clear(field());
    await r.user.type(field(), 'a@');
    expect(options()).toEqual([]);
    await r.user.type(field(), ' @');
    expect(options().length).toBeGreaterThan(1);
  });

  it('한글 조합 중의 Enter는 고르지 않는다', async () => {
    const r = await openRoom();
    await r.user.type(field(), '@김');
    await settle(() => expect(options()).toHaveLength(1));
    const enter = createEvent.keyDown(field(), { key: 'Enter', isComposing: true });
    fireEvent(field(), enter);
    expect(field()).toHaveValue('@김');
  });

  it('팀원을 받지 못하면 목록 없이 칠 수 있고, 다음 @에서 다시 청한다', async () => {
    const r = await openRoom();
    backend.on('teamMembers', () => {
      throw backendError('INTERNAL_ERROR');
    });
    await r.user.type(field(), '@abc');
    await quiet();
    const asked = count('teamMembers');
    await r.user.type(field(), 'def');
    await quiet();
    expect([field().value, options(), count('teamMembers')]).toEqual(['@abcdef', [], asked]);
    serveTeams(teamWorld());
    await r.user.type(field(), ' @');
    await settle(() => expect(options().length).toBeGreaterThan(1));
  });

  it('답글 입력칸에서도 고른다', async () => {
    world.put('11', '2', '처음');
    const r = await openRoom();
    await openReplies(r, '처음');
    await r.user.type(replyField(), '@이');
    await settle(() => expect(options()).toHaveLength(1));
    await r.user.click(screen.getByRole('option'));
    expect(replyField()).toHaveValue('@younghee-lee ');
    expect(replyField()).toHaveFocus();
  });

  it('CN8: 나를 부른 메시지는 시각 뒤에 나를 부름을 읽고, 내가 나를 부른 것은 보통 글자다', async () => {
    world.put('11', '2', '@handong-gwan 봐요');
    world.put('11', '1', '@handong-gwan 나');
    world.put('11', '3', '@chulsoo-kim @nobody 확인');
    await openRoom();
    const row = (i: number) => document.querySelectorAll('.msg')[i]!;
    expect(row(0).getAttribute('aria-label')).toMatch(/^김철수, .+, 나를 부름, @handong-gwan 봐요$/);
    expect(row(0).querySelector('.atMe')).toHaveTextContent('@handong-gwan');
    expect(row(1).getAttribute('aria-label')).not.toContain('나를 부름');
    expect(row(1).querySelector('.at, .atMe')).toBeNull();
    expect(Array.from(row(2).querySelectorAll('.at')).map((e) => e.textContent)).toEqual(['@chulsoo-kim']);
  });
});

describe('그 메시지로 (49-19)', () => {
  const many = () => range(1, 60).map((t) => world.put('11', '2', `m${t}`));

  it('CN3: 그 메시지가 가운데에 보이고 초점과 강조가 있다. 그동안 온 것은 붙지 않고 읽음을 보내지 않는다', async () => {
    fakeLayout();
    const all = many();
    world.readTo('11', '1', all[59]!.id);
    await openRoom(`/teams/1/chat/11?message=${all[19]!.id}`);
    const row = rowOf('m20');
    expect(row).toHaveFocus();
    expect(row).toHaveClass('flash');
    expect(row.getBoundingClientRect().top).toBe(180);
    expect(button('최근 메시지로')).toBeInTheDocument();
    world.say('11', '3', '새것');
    await pass(3000);
    expect(lines()).not.toContain('새것');
    expect(button('새 메시지 1개, 맨 아래로')).toBeInTheDocument();
    expect(count('markChannelRead')).toBe(0);
    expect(row).not.toHaveClass('flash');
    expect(row).not.toHaveClass('flashOut');
  });

  it('[최근 메시지로]를 누르면 맨 아래로 가고 주소에서 message를 뺀다', async () => {
    fakeLayout();
    const all = many();
    const r = await openRoom(`/teams/1/chat/11?message=${all[19]!.id}`);
    await r.user.click(button('최근 메시지로'));
    await quiet();
    expect(at(r)).toBe('/teams/1/chat/11');
    expect(rowOf('m60')).toHaveFocus();
    expect(scroller().scrollTop).toBe(scroller().scrollHeight - scroller().clientHeight);
    expect(screen.queryByRole('button', { name: '최근 메시지로' })).toBeNull();
  });

  it('아래가 끊어져 있으면 맨 아래까지 내려도 읽음이 아니다', async () => {
    fakeLayout();
    const all = many();
    await openRoom(`/teams/1/chat/11?message=${all[19]!.id}`);
    scrollTo(10_000);
    await pass(3000);
    expect(count('markChannelRead')).toBe(0);
  });

  it('답글 알림의 주소는 그 답글이 보이고 초점이 거기 있다', async () => {
    fakeLayout();
    const root = world.put('11', '1', '내 글');
    const replies = putReplies(root, 30);
    await openRoom(`/teams/1/chat/11?thread=${root.id}&message=${replies[14]!.id}`);
    await settle(() => expect(rowById(replies[14]!.id)).toHaveFocus());
    expect(rowById(replies[14]!.id)).toHaveClass('flash');
    expect(button('이전 답글 더 보기')).toBeInTheDocument();
  });

  it.each([
    ['마우스', false, () => field()],
    ['손가락', true, () => heading('일반')],
  ])('답글 알림으로 덮인 대화는 닫을 때까지 읽음이 아니다. 원래 메시지가 목록에 없으면 초점은 입력칸 · 채널 이름이다 (%s)', async (_n, touch, landing) => {
    setDevice({ width: 1024, touch });
    const root = world.put('11', '1', '오래된 글');
    const [reply] = putReplies(root, 1);
    const later = many();
    world.readTo('11', '1', later[58]!.id);
    const r = await openRoom(`/teams/1/chat/11?thread=${root.id}&message=${reply!.id}`);
    await settle(() => expect(rowById(reply!.id)).toHaveFocus());
    await pass(4000);
    expect([count('markChannelRead'), count('markChatThreadRead')]).toEqual([0, 1]);
    await r.user.click(button('대화로 돌아가기'));
    await pass(4000);
    expect(rowById(root.id)).toBeNull();
    expect(landing()).toHaveFocus();
    expect(count('markChannelRead')).toBe(1);
  });

  it('지워진 메시지면 맨 아래로 열고 말한다', async () => {
    many();
    await openRoom(`/teams/1/chat/11?message=${messageId(999)}`);
    expect(toasts()).toEqual(['이미 삭제된 메시지예요.']);
    expect(lines()).toContain('m60');
  });
});
