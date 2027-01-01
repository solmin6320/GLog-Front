/**
 * CT-01 팀 채팅 화면 — 메시지 목록 · 자리 지키기 · 입력칸 · 수정과 삭제 · 쓰기 보호 (흐름문구 49-5 · 49-7 ~ 49-11 · 49-14, CT 표).
 */
import { act, createEvent, fireEvent, screen, within } from '@testing-library/react';
import { tokenStore } from '@/shared/api/tokenStore';
import { backend, backendError, type BackendCtx } from '@/test/backend';
import { breakRequests } from '@/test/chat';
import { button, fakeLayout, field, heading, inRow, lines, openChatScreen, openRoom, rowOf, said, scroller, scrollTo, setDevice } from '@/test/chatScreen';
import { chatWorld, messageId, serveChat, type ChatWorld } from '@/test/fixtures/chat';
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

const editField = () => screen.getByRole<HTMLTextAreaElement>('textbox', { name: '메시지 수정' });
const sentTexts = () => backend.calls('sendChatMessage').map((c) => c.args.content);
/** 맨 아래에서 떨어진 거리 */
const gap = () => scroller().scrollHeight - scroller().clientHeight - scroller().scrollTop;
const topOf = (text: string) => rowOf(text).getBoundingClientRect().top;

describe('메시지 줄 (49-5)', () => {
  it('날짜 줄 · 이어 쓴 줄 · 수정됨 · 작성자를 모르는 메시지', async () => {
    world.put('11', '2', '어제 글', { createdAt: '2026-09-30T23:59:00' });
    world.put('11', '2', '하나', { createdAt: '2026-10-01T09:00:00' });
    world.put('11', '2', '둘', { createdAt: '2026-10-01T09:01:00', editedAt: '2026-10-01T09:02:00' });
    world.put('11', '1', '내 글', { createdAt: '2026-10-01T09:03:00' });
    world.put('11', null as unknown as string, '떠난 사람', { createdAt: '2026-10-01T09:04:00' });
    world.readTo('11', '1', messageId(9));
    await openRoom();
    const [older, first, yesterday, today, ...rest] = lines();
    expect(older).toBe('채널의 첫 메시지예요.');
    expect(first).toMatch(/9월 30일/);
    expect(yesterday).toBe('어제 글');
    expect(today).toMatch(/오늘|10월 1일/);
    expect(rest).toEqual(['하나', '둘 (수정됨)', '내 글', '떠난 사람']);
    expect(inRow('하나').getByRole('link', { name: '김철수', hidden: true })).toHaveAttribute('href', '/profile/2');
    expect(rowOf('둘').querySelector('.head')).toBeNull();
    expect(rowOf('내 글')).toHaveAccessibleName(/^한동관, 나, .*, 내 글$/);
    expect(rowOf('둘')).toHaveAccessibleName(/^김철수, .*, 둘, 수정됨$/);
    expect(inRow('떠난 사람').getByText('알 수 없는 회원')).toBeInTheDocument();
    expect(inRow('떠난 사람').queryByRole('link')).toBeNull();
  });

  it('CT20: 글자 그대로 보이고 http 주소만 새 탭 링크다', async () => {
    const raw = '<b>굵게</b> **별** javascript:alert(1) https://example.com/a?b=1 끝';
    world.put('11', '2', raw);
    await openRoom();
    const row = screen.getByRole('list', { name: '일반 메시지' }).querySelector('.msg')!;
    expect(row.querySelector('.text')!.textContent!.replace(', 새 탭에서 열려요', '')).toBe(raw);
    expect(row.querySelector('b, strong, script')).toBeNull();
    const links = Array.from(row.querySelectorAll('.text a'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['https://example.com/a?b=1']);
    expect(links[0]).toHaveAttribute('target', '_blank');
    expect(links[0]).toHaveAttribute('rel', 'noopener noreferrer');
    expect(links[0]).toHaveAccessibleName(/^https:\/\/example\.com\/a\?b=1 ?, 새 탭에서 열려요$/);
  });
});

describe('자리와 읽음 (49-7)', () => {
  it('CT11: 위를 읽는 중에는 스크롤이 그대로이고 읽음을 보내지 않는다. 버튼을 누르면 맨 아래로 가고 읽는다', async () => {
    fakeLayout();
    for (let i = 1; i <= 20; i += 1) world.put('11', '2', `m${i}`);
    world.readTo('11', '1', messageId(20));
    const r = await openRoom();
    expect(gap()).toBe(0);
    scrollTo(100);
    const top = topOf('m8');
    world.say('11', '2', '새 글');
    await quiet();
    expect(scroller().scrollTop).toBe(100);
    expect(topOf('m8')).toBe(top);
    expect(count('markChannelRead')).toBe(0);
    await r.user.click(button('새 메시지 1개, 맨 아래로'));
    await pass(3000);
    expect(gap()).toBe(0);
    expect(count('markChannelRead')).toBe(1);
    expect(screen.queryByRole('button', { name: /맨 아래로$/ })).toBeNull();
    expect(rowOf('새 글')).toHaveFocus();
  });

  it('맨 아래를 보고 있으면 새 메시지가 와도, 칸이 낮아져도 맨 아래를 지킨다', async () => {
    const layout = fakeLayout();
    for (let i = 1; i <= 20; i += 1) world.put('11', '1', `m${i}`);
    await openRoom();
    world.say('11', '2', '새 글');
    await quiet();
    expect(gap()).toBe(0);
    layout.view = 180;
    layout.resized();
    expect(gap()).toBe(0);
    layout.view = 400;
    layout.resized();
    expect(gap()).toBe(0);
  });

  it('위를 읽는 중에 칸이 낮아지거나 옛 메시지가 위에 더해져도, 위의 메시지가 삭제돼도 보던 줄은 제자리다', async () => {
    const layout = fakeLayout();
    for (let i = 1; i <= 45; i += 1) world.put('11', i % 2 ? '1' : '2', `m${i}`);
    world.readTo('11', '1', messageId(45));
    const r = await openRoom();
    scrollTo(200);
    const top = topOf('m32');
    layout.view = 250;
    layout.resized();
    expect(topOf('m32')).toBe(top);
    await r.user.click(button('이전 메시지 더 보기'));
    await settle(() => void rowOf('m6'));
    expect(topOf('m32')).toBe(top);
    expect(said()).toBe('이전 메시지 20개를 불러왔어요.');
    act(() => world.tellDeleted('11', messageId(10)));
    await quiet();
    expect(topOf('m32')).toBe(top);
  });

  it('CH-21: 폭이 좁아져 위가 잘린 줄이 길어져도 온전히 보이던 줄은 제자리다', async () => {
    const layout = fakeLayout();
    for (let i = 1; i <= 20; i += 1) world.put('11', i % 2 ? '1' : '2', `m${i}`);
    world.readTo('11', '1', messageId(20));
    await openRoom();
    scrollTo(210);
    const first = Array.from(scroller().querySelectorAll('.msg')).find((el) => el.getBoundingClientRect().bottom > 0)!;
    expect(first.getBoundingClientRect().top).toBeLessThan(0);
    const next = first.nextElementSibling!;
    const top = next.getBoundingClientRect().top;
    layout.extra = (el) => (el === first ? 22 : 0);
    layout.resized();
    expect(next.getBoundingClientRect().top).toBe(top);
  });

  it('CT12: 안 읽은 셋 위에 줄이 있고, 그 줄이 목록 위쪽에 오게 연다. 아래까지 보기 전에는 읽음을 보내지 않는다', async () => {
    fakeLayout();
    for (let i = 1; i <= 6; i += 1) world.put('11', '2', `읽음${i}`);
    world.readTo('11', '1', messageId(6));
    world.put('11', '2', '하나');
    world.put('11', '1', '내 것');
    for (let i = 2; i <= 12; i += 1) world.put('11', '3', `새${i}`);
    await openRoom();
    const all = lines();
    expect(all.slice(all.indexOf('여기부터 새 메시지'), all.indexOf('여기부터 새 메시지') + 3)).toEqual(['여기부터 새 메시지', '하나', '내 것']);
    expect(screen.getByText('여기부터 새 메시지').closest('li')!.getBoundingClientRect().top).toBe(60);
    expect(count('markChannelRead')).toBe(0);
    scrollTo(10_000);
    await quiet();
    expect(count('markChannelRead')).toBe(1);
  });

  it('안 읽은 곳이 불러온 것보다 위면 수를 말하고, 맨 위에 닿으면 저절로 이어 부른다', async () => {
    let see: () => void = () => undefined;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(cb: (e: { isIntersecting: boolean }[]) => void) {
          see = () => cb([{ isIntersecting: true }]);
        }
        observe() {}
        disconnect() {}
      },
    );
    for (let i = 1; i <= 50; i += 1) world.put('11', '2', `m${i}`);
    world.readTo('11', '1', messageId(25));
    await openRoom();
    expect(screen.getByText('안 읽은 메시지 25개')).toBeInTheDocument();
    act(() => see());
    await settle(() => void rowOf('m11'));
    expect(screen.queryByText(/^안 읽은 메시지/)).toBeNull();
    expect(lines()).toContain('여기부터 새 메시지');
  });

  it('옛 메시지를 받지 못하면 그 자리에 말하고 [다시 시도]로 잇는다', async () => {
    for (let i = 1; i <= 25; i += 1) world.put('11', '1', `m${i}`);
    const r = await openRoom();
    backend.on('chatMessages', () => {
      throw backendError('INTERNAL_ERROR');
    });
    await r.user.click(button('이전 메시지 더 보기'));
    await settle(() => expect(screen.getByRole('alert')).toHaveTextContent('불러오지 못했어요.'));
    serveChat(world);
    await r.user.click(button('다시 시도'));
    await settle(() => void rowOf('m1'));
    await quiet();
    expect(screen.getByText('채널의 첫 메시지예요.')).toBeInTheDocument();
    // 누르던 버튼이 사라졌다
    expect(rowOf('m1')).toHaveFocus();
  });
});

describe('입력칸 (49-8)', () => {
  it('Enter로 보내면 칸이 비고 초점은 그대로다. 줄은 하나이고 보냈다고 읽는다', async () => {
    const r = await openRoom();
    await r.user.type(field(), '안녕하세요');
    await r.user.keyboard('{Enter}');
    expect(field()).toHaveValue('');
    expect(lines()).toContain('안녕하세요');
    await quiet();
    expect(lines().filter((t) => t === '안녕하세요')).toHaveLength(1);
    expect(field()).toHaveFocus();
    expect(said()).toBe('보냈어요.');
  });

  it('CT8: 한글 조합 중 Enter는 보내지 않고, 조합이 끝난 Enter가 한 번 보낸다', async () => {
    const r = await openRoom();
    await r.user.type(field(), '안녕');
    const composing = createEvent.keyDown(field(), { key: 'Enter', isComposing: true });
    fireEvent(field(), composing);
    // Safari는 조합을 끝낸 Enter에 isComposing이 없고 keyCode만 229다
    fireEvent(field(), createEvent.keyDown(field(), { key: 'Enter', keyCode: 229 }));
    await quiet();
    expect(composing.defaultPrevented).toBe(false);
    expect(count('sendChatMessage')).toBe(0);
    await r.user.keyboard('{Enter}');
    await quiet();
    expect(sentTexts()).toEqual(['안녕']);
    expect(field()).toHaveValue('');
  });

  it('CT9: 손가락 기기의 Enter와 마우스 기기의 Shift+Enter는 줄바꿈이다', async () => {
    const mouse = await openRoom();
    await mouse.user.type(field(), '하나{Shift>}{Enter}{/Shift}둘');
    expect(field()).toHaveValue('하나\n둘');
    mouse.unmount();
    setDevice({ width: 375, touch: true });
    const r = await openRoom();
    await r.user.clear(field());
    await r.user.type(field(), '하나{Enter}둘');
    expect(field()).toHaveValue('하나\n둘');
    expect(count('sendChatMessage')).toBe(0);
    await r.user.click(button('보내기'));
    await quiet();
    expect(sentTexts()).toEqual(['하나\n둘']);
  });

  it('CT10: 4001자는 자르지 않고 보내지 않으며 칸 아래에 말한다', async () => {
    const r = await openRoom();
    expect(button('보내기')).toBeDisabled();
    fireEvent.change(field(), { target: { value: '가'.repeat(4001) } });
    expect(field().value).toHaveLength(4001);
    expect(field()).toHaveAccessibleDescription(/메시지는 4000자까지 쓸 수 있어요\./);
    expect(field()).toHaveAttribute('aria-invalid', 'true');
    await r.user.click(field());
    await r.user.keyboard('{Enter}');
    await r.user.click(button('보내기'));
    await quiet();
    expect(count('sendChatMessage')).toBe(0);
    expect(field().value).toHaveLength(4001);
    fireEvent.change(field(), { target: { value: '가'.repeat(4000) } });
    expect(field()).not.toHaveAttribute('aria-invalid', 'true');
  });

  it('거절되면 글이 입력칸으로 돌아온다', async () => {
    const r = await openRoom();
    backend.on('sendChatMessage', () => {
      throw backendError('INTERNAL_ERROR');
    });
    await r.user.type(field(), '안녕{Enter}');
    await settle(() => expect(field()).toHaveValue('안녕'));
    expect(lines()).not.toContain('안녕');
    expect(toasts()).toEqual(['메시지를 보내지 못했어요. 조금 뒤에 다시 보내 주세요.']);
  });
});

describe('수정과 삭제 (49-9)', () => {
  it('고쳐서 Enter로 저장하면 [수정]으로 초점이 돌아온다. 남의 메시지에는 [답글]만 있다', async () => {
    world.put('11', '2', '남의 글');
    world.put('11', '1', '내 글');
    const r = await openRoom();
    expect(inRow('남의 글').getAllByRole('button', { hidden: true }).map((b) => b.textContent)).toEqual(['답글']);
    await r.user.click(inRow('내 글').getByRole('button', { name: /^내 메시지 수정/ }));
    expect(editField()).toHaveFocus();
    expect(editField().selectionStart).toBe('내 글'.length);
    await r.user.keyboard(' 고침{Enter}');
    await settle(() => void rowOf('내 글 고침'));
    expect(inRow('내 글 고침').getByText('(수정됨)', { exact: false })).toBeInTheDocument();
    expect(toasts()).toEqual(['메시지를 수정했어요.']);
    expect(button(/^내 메시지 수정/)).toHaveFocus();
  });

  it('Esc는 버리고, 그대로 저장하면 부르지 않고 닫는다', async () => {
    world.put('11', '1', '내 글');
    const r = await openRoom();
    await r.user.click(button(/^내 메시지 수정/));
    await r.user.keyboard('더{Escape}');
    expect(rowOf('내 글')).toBeInTheDocument();
    expect(button(/^내 메시지 수정/)).toHaveFocus();
    await r.user.click(button(/^내 메시지 수정/));
    await r.user.click(button('저장'));
    await quiet();
    expect(rowOf('내 글')).toBeInTheDocument();
    expect(count('editChatMessage')).toBe(0);
  });

  it('저장하지 못하면 칸과 글이 남는다', async () => {
    world.put('11', '1', '내 글');
    const r = await openRoom();
    backend.on('editChatMessage', () => {
      throw backendError('INTERNAL_ERROR');
    });
    await r.user.click(button(/^내 메시지 수정/));
    await r.user.keyboard(' 고침{Enter}');
    await settle(() => expect(toasts()).toHaveLength(1));
    expect(editField()).toHaveValue('내 글 고침');
    expect(editField()).toHaveFocus();
  });

  it('고치는 중에 다른 탭에서 삭제하면 고치던 글이 입력칸으로 간다', async () => {
    const mine = world.put('11', '1', '내 글');
    const r = await openRoom();
    await r.user.click(button(/^내 메시지 수정/));
    await r.user.keyboard(' 고침');
    act(() => world.tellDeleted('11', mine.id));
    await quiet();
    expect(field()).toHaveValue('내 글 고침');
    expect(field()).toHaveFocus();
    expect(toasts()).toEqual(['이미 삭제된 메시지예요.']);
  });

  it('삭제: 묻고 지운 뒤 다음 메시지로, 하나도 없으면 입력칸으로 초점이 간다', async () => {
    world.put('11', '1', '하나');
    world.put('11', '1', '둘');
    const r = await openRoom();
    const removeOf = async (text: string) => {
      await r.user.click(inRow(text).getByRole('button', { name: /^내 메시지 삭제/ }));
      const dialog = screen.getByRole('dialog', { name: '메시지를 삭제할까요?' });
      expect(dialog).toHaveTextContent('삭제한 메시지는 되돌릴 수 없어요.');
      await r.user.click(within(dialog).getByRole('button', { name: '삭제' }));
      await quiet();
      expect(lines()).not.toContain(text);
    };
    await removeOf('하나');
    expect(rowOf('둘')).toHaveFocus();
    await removeOf('둘');
    expect(field()).toHaveFocus();
    expect(screen.getByText('아직 메시지가 없어요.')).toBeInTheDocument();
  });

  it('손가락 기기에서는 ⋯ 메뉴에서 고른다. 수정을 닫으면 ⋯로 돌아온다', async () => {
    setDevice({ width: 375, touch: true });
    world.put('11', '1', '내 글');
    const r = await openRoom();
    await r.user.click(button(/^내 메시지 메뉴/));
    expect(within(screen.getByRole('menu')).getAllByRole('menuitem').map((m) => m.textContent)).toEqual(['답글', '수정', '삭제']);
    await r.user.click(screen.getByRole('menuitem', { name: '수정' }));
    expect(editField()).toHaveFocus();
    await r.user.click(button('취소'));
    expect(button(/^내 메시지 메뉴/)).toHaveFocus();
  });
});

describe('초점 (49-14)', () => {
  it('목록은 Tab으로 한 번 들어가 가장 새 메시지이고, ↑↓ · Home · End로 옮기고 Esc는 입력칸이다', async () => {
    for (const t of ['하나', '둘', '셋']) world.put('11', '2', t);
    const r = await openRoom();
    const rows = Array.from(document.querySelectorAll('.msg'));
    expect(rows.map((e) => e.getAttribute('tabindex'))).toEqual(['-1', '-1', '0']);
    act(() => rowOf('셋').focus());
    await r.user.keyboard('{ArrowUp}');
    expect(rowOf('둘')).toHaveFocus();
    await r.user.keyboard('{Home}');
    expect(rowOf('하나')).toHaveFocus();
    await r.user.keyboard('{End}{ArrowDown}');
    expect(rowOf('셋')).toHaveFocus();
    await r.user.keyboard('{Escape}');
    expect(field()).toHaveFocus();
  });

  it('새 메시지는 이름과 글을 읽고, 3초 안에 셋이 넘으면 수만 읽는다', async () => {
    await openRoom();
    world.say('11', '2', '하나');
    await quiet();
    expect(said()).toBe('김철수: 하나');
    await pass(3000);
    for (const t of ['둘', '셋', '넷', '다섯']) world.say('11', '2', t);
    await pass(3000);
    expect(said()).toBe('새 메시지 4개');
  });
});

describe('연결 안내 줄 (49-10)', () => {
  it('끊기고 4초 뒤에 보이고, [다시 연결]로 이으면 사라진다. 초점은 채널 이름으로', async () => {
    const r = await openRoom();
    realtime.answer = 'dead';
    act(() => realtime.drop());
    await pass(4000);
    expect(screen.getByText('연결이 끊겨 새 메시지가 늦을 수 있어요.', { selector: '.connText' })).toBeInTheDocument();
    realtime.answer = 'accept';
    await r.user.click(button('다시 연결'));
    await settle(() => expect(document.querySelector('.conn')).toBeNull());
    expect(heading('일반')).toHaveFocus();
    await quiet();
    expect(said()).toBe('다시 연결됐어요.');
  });
});

describe('CT16 쓰기 보호 (49-11)', () => {
  let suspended = false;
  beforeEach(() => {
    suspended = false;
    backend.on('me', (_a, ctx: BackendCtx) => {
      if (!ctx.viewer) throw backendError('UNAUTHENTICATED');
      const { id, nickname, githubLogin, profileImageUrl, role } = ctx.viewer;
      return { id, nickname, githubLogin, profileImageUrl, role, status: suspended ? 'SUSPENDED' : 'ACTIVE', suspendReason: null, suspendedAt: null };
    });
  });
  const comeBack = async () => {
    setVisible(false);
    await pass(10_000);
    setVisible(true);
    await pass(1000);
  };
  const clearToken = () => {
    const key = Object.keys(localStorage).find((k) => localStorage.getItem(k) === testTokenFor('member'))!;
    tokenStore.clear();
    window.dispatchEvent(new StorageEvent('storage', { key, newValue: null, storageArea: localStorage }));
  };

  it.each([
    ['로그인이 풀림', () => act(clearToken), /^로그인이 풀렸어요/],
    ['다른 회원', () => act(() => tokenStore.set(testTokenFor('plain'))), /^다른 계정으로 로그인돼 있어요/],
    ['정지', () => (suspended = true), /^이용이 정지된 계정이에요/],
  ])('%s: 쓰던 글이 남고, 상자가 있는 동안 연결도 서버 호출도 없다', async (_n, happen, name) => {
    world.put('11', '1', '내 글');
    world.put('12', '2', '저쪽 글');
    const r = await openRoom();
    await r.user.type(field(), '쓰던 글');
    happen();
    await comeBack();
    const box = await vi.waitFor(() => screen.getByRole('group', { name }));
    expect(field()).toHaveValue('쓰던 글');
    expect(box.compareDocumentPosition(field()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(realtime.live()).toBe(0);
    const calls = () => ['teamChannels', 'chatMessages', 'sendChatMessage', 'markChannelRead', 'editChatMessage', 'deleteChatMessage'].map(count).join();
    const before = calls();
    await r.user.click(field());
    await r.user.keyboard('{Enter}');
    expect(box).toHaveFocus();
    await r.user.click(screen.getByRole('link', { name: '자유' }));
    await r.user.click(button(/^내 메시지 수정/));
    await r.user.click(button(/^내 메시지 삭제/));
    await r.user.click(button('일반 채널 메뉴'));
    await pass(5000);
    expect(r.router.state.location.pathname).toBe('/teams/1/chat/11');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(screen.queryByRole('textbox', { name: '메시지 수정' })).toBeNull();
    expect(calls()).toBe(before);
    expect(realtime.live()).toBe(0);
    expect(document.querySelector('.conn')).toBeNull();
    expect(field()).toHaveValue('쓰던 글');
  });

  it('상자가 있는 동안 뒤로 가기로 아직 읽지 않은 채널에 와도 입력칸과 쓰던 글이 남는다', async () => {
    breakRequests('chatMessages', 502, 1);
    const r = await openChatScreen('/teams/1/chat/12');
    await settle(() => void button('다시 시도'));
    await act(() => r.router.navigate('/teams/1/chat/11'));
    await settle(() => expect(field()).toHaveAccessibleName('일반에 보낼 메시지'));
    await r.user.type(field(), '쓰던 글');
    act(clearToken);
    await comeBack();
    const name = /^로그인이 풀렸어요/;
    await vi.waitFor(() => screen.getByRole('group', { name }));
    await act(() => r.router.navigate(-1));
    await quiet();
    expect(r.router.state.location.pathname).toBe('/teams/1/chat/12');
    expect(field()).toBeInTheDocument();
    await act(() => r.router.navigate(1));
    await quiet();
    expect(screen.getByRole('group', { name })).toBeInTheDocument();
    expect(field()).toHaveValue('쓰던 글');
  });
});
