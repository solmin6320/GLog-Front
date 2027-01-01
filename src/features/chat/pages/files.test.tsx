/**
 * 사진 · 파일 · 이슈 소식의 화면 (흐름문구 49-20 ~ 49-23, CF 표). 데이터만 보는 것은 attachments.test.tsx에 있다.
 */
import { act, createEvent, fireEvent, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { backend, backendError } from '@/test/backend';
import { button, fakeLayout, field, inRow, openRoom, replyField, rowOf, said, setDevice, type ChatScreenProbe } from '@/test/chatScreen';
import { installChatStorage, photo, pickedFile } from '@/test/chatStorage';
import { chatWorld, fileFx, serveChat, type ChatWorld, type MessageFx } from '@/test/fixtures/chat';
import { serveTeams, teamWorld } from '@/test/fixtures/teams';
import { count, pass, quiet, settle, startVisible, toasts } from '@/test/grassLive';
import { realtime } from '@/test/realtime';
import { server } from '@/test/server';

const MB = 1024 * 1024;
const NOTE = '검사하지 않은 파일이에요. 믿을 수 있을 때만 받아 주세요.';
let world: ChatWorld;
let storage: ReturnType<typeof installChatStorage>;
let clicked: string[];
beforeEach(() => {
  startVisible();
  realtime.install();
  world = chatWorld();
  serveTeams(teamWorld());
  serveChat(world);
  storage = installChatStorage(world);
  setDevice();
  clicked = [];
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push(this.href);
  });
});
afterEach(() => vi.unstubAllGlobals());

const at = (r: ChatScreenProbe) => r.router.state.location.pathname + r.router.state.location.search;
const row = (m: MessageFx, inside: ParentNode = document) => inside.querySelector<HTMLElement>(`[data-message="${m.id}"]`)!;
const roomEl = () => document.querySelector<HTMLElement>('.room:not(.thread)')!;
const threadEl = () => document.querySelector<HTMLElement>('.thread')!;
const tray = (inside: ParentNode = roomEl()) => [...inside.querySelectorAll('.tray > li')];
/** 칸마다 화면 읽기가 읽는 글 */
const trayText = (inside?: ParentNode) => tray(inside).map((li) => li.querySelector('img')?.alt ?? li.querySelector('.visually-hidden')!.textContent);
const pick = async (files: File[], inside: HTMLElement = roomEl()) => {
  const input = inside.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  fireEvent.change(input);
  await quiet();
};
const uploaded = (n: number) => settle(() => expect(document.querySelectorAll('.tray > li:not(:has(.veil, .bar, .badText))')).toHaveLength(n));
/** 붙여넣거나 끌어 온 것 */
const transfer = (files: File[], text = '') => ({
  types: [...(files.length ? ['Files'] : []), ...(text ? ['text/plain'] : [])],
  getData: () => text,
  items: files.map((f) => ({ kind: 'file', getAsFile: () => f })),
  dropEffect: 'none',
});
const toldOnce = (text: string) => expect(toasts()).toEqual([expect.stringContaining(text)]);

describe('붙이기 (49-20 · 49-21)', () => {
  it('[사진 · 파일 붙이기]가 고르기 창을 열고, CF1 앞의 4개만 붙고 말은 한 번이다', async () => {
    const r = await openRoom();
    const opened = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => undefined);
    await r.user.click(button('사진 · 파일 붙이기'));
    expect(opened).toHaveBeenCalledTimes(1);
    await pick([photo('a.png'), photo('b.png'), pickedFile('1.pdf'), pickedFile('2.pdf'), pickedFile('3.pdf')]);
    await uploaded(4);
    expect(trayText()).toEqual(['a.png', 'b.png', '1.pdf', '2.pdf']);
    expect(toasts()).toHaveLength(1);
  });

  it('CF2 너무 크면 부르지 않고 까닭을 말한다', async () => {
    await openRoom();
    await pick([photo('a.png', 11 * MB)]);
    toldOnce('사진은 10MB까지 올릴 수 있어요.');
    await pick([pickedFile('1.pdf', { size: 26 * MB })]);
    expect(toasts().join()).toContain('파일은 25MB까지 올릴 수 있어요.');
    expect([count('createChatAttachmentUpload'), tray().length]).toEqual([0, 0]);
  });

  it('CF3 글자가 함께 든 붙여넣기는 글자만 넣고, 그림만이면 붙는다', async () => {
    await openRoom();
    const both = createEvent.paste(field(), { clipboardData: transfer([photo('a.png')], '표') });
    fireEvent(field(), both);
    await quiet();
    expect([both.defaultPrevented, tray().length]).toEqual([false, 0]);
    const only = createEvent.paste(field(), { clipboardData: transfer([photo('a.png')]) });
    fireEvent(field(), only);
    await uploaded(1);
    expect([only.defaultPrevented, trayText()]).toEqual([true, ['a.png']]);
  });

  it('올리는 중 · 취소 · 기다림을 보이고 끝나면 읽어 준다. 초점은 입력칸에 남는다', async () => {
    const r = await openRoom();
    storage.hold();
    await r.user.click(field());
    await pick([photo('a.png'), pickedFile('1.pdf')]);
    expect(button('a.png 올리기 취소')).toBeTruthy();
    expect(tray()[0]!.textContent).toContain('올리는 중 0%');
    expect(tray()[1]!.textContent).toContain('기다리는 중');
    // 글이 없으면 다 올라간 것이 있을 때 켜진다
    expect(button('보내기')).toBeDisabled();
    await r.user.click(button('a.png 올리기 취소'));
    await quiet();
    expect([trayText(), document.activeElement === field()]).toEqual([['1.pdf'], true]);
    act(() => storage.release());
    await uploaded(1);
    expect(said()).toContain('1.pdf, 올렸어요.');
    expect(button('1.pdf 빼기')).toBeTruthy();
    expect(button('보내기')).toBeEnabled();
  });

  it('CF5 실패한 것만 [다시 시도]가 되고 [보내기]는 까닭을 말한다. 키보드로 눌러도 초점이 남는다', async () => {
    const r = await openRoom();
    await r.user.type(field(), '보고서');
    storage.put = () => new HttpResponse(null, { status: 403 });
    await pick([pickedFile('1.pdf')]);
    await settle(() => void button('1.pdf 다시 올리기'));
    expect(said()).toContain('1.pdf, 올리지 못했어요.');
    await r.user.click(button('보내기'));
    await quiet();
    expect(toasts().join()).toContain('올리지 못한 것이 있어요. 다시 올리거나 빼고 보내 주세요.');
    expect([field().value, count('sendChatMessage')]).toEqual(['보고서', 0]);

    storage.put = () => new HttpResponse(null, { status: 200 });
    act(() => button('1.pdf 다시 올리기').focus());
    await r.user.keyboard('{Enter}');
    expect(document.activeElement).toBe(tray()[0]!.querySelector('.x'));
    await uploaded(1);
    await r.user.click(button('보내기'));
    await settle(() => expect(count('sendChatMessage')).toBe(1));
  });

  it('키보드로 빼면 초점이 다음 것, 앞 것, 붙이는 버튼의 차례로 간다', async () => {
    const r = await openRoom();
    await pick([pickedFile('1.pdf'), pickedFile('2.pdf'), pickedFile('3.pdf')]);
    await uploaded(3);
    const remove = async (name: string) => {
      act(() => button(`${name} 빼기`).focus());
      await r.user.keyboard('{Enter}');
      await quiet();
      return document.activeElement!.getAttribute('aria-label');
    };
    expect(await remove('2.pdf')).toBe('3.pdf 빼기');
    expect(await remove('3.pdf')).toBe('1.pdf 빼기');
    expect(await remove('1.pdf')).toBe('사진 · 파일 붙이기');
  });

  it('CF20 파일을 끌면 그 칸에만 놓는 자리가 나오고 그 입력칸에 붙는다. 글자를 끌 때는 안 나온다', async () => {
    const root = world.put('11', '2', '원글');
    await openRoom(`/teams/1/chat/11?thread=${root.id}`);
    await settle(() => void replyField());
    fireEvent.dragEnter(field(), { dataTransfer: transfer([], '글자') });
    expect(document.querySelector('.drop')).toBeNull();
    const dataTransfer = transfer([pickedFile('1.pdf')]);
    fireEvent.dragOver(roomEl(), { dataTransfer });
    expect([roomEl().querySelector('.drop')?.textContent, threadEl().querySelector('.drop')]).toEqual(['여기에 놓으면 붙어요.', null]);
    fireEvent.dragLeave(roomEl(), { dataTransfer, relatedTarget: threadEl() });
    fireEvent.dragOver(threadEl(), { dataTransfer });
    expect([roomEl().querySelector('.drop'), threadEl().querySelector('.drop')?.textContent]).toEqual([null, '여기에 놓으면 붙어요.']);
    fireEvent.drop(threadEl(), { dataTransfer });
    await uploaded(1);
    expect([document.querySelector('.drop'), trayText(roomEl()), trayText(threadEl())]).toEqual([null, [], ['1.pdf']]);
  });

  it('CF4 대화 밖에 놓은 파일은 막기만 한다', async () => {
    const r = await openRoom();
    await r.user.type(field(), '쓰던 글');
    const drop = createEvent.drop(document.body, { dataTransfer: transfer([pickedFile('1.pdf')]) });
    fireEvent(document.body, drop);
    expect([drop.defaultPrevented, tray().length, field().value]).toEqual([true, 0, '쓰던 글']);
  });

  it('CF21 떠난 뒤 하루 한도에 걸리면 지금 화면에서 한 번 말한다', async () => {
    const r = await openRoom();
    let fail: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (fail = resolve));
    backend.on('createChatAttachmentUpload', async () => {
      await gate;
      throw backendError('CHAT_ATTACHMENT_DAILY_LIMIT_EXCEEDED');
    });
    await pick([pickedFile('1.pdf')]);
    await act(() => r.router.navigate('/teams/1/chat/12'));
    await settle(() => void screen.getByRole('textbox', { name: /자유에 보낼 메시지$/ }));
    act(() => fail());
    await settle(() => expect(toasts()).toHaveLength(1));
    await pass(1_000);
    expect(toasts()).toHaveLength(1);
  });

  it.each([
    ['사진만', '', 500, "'일반'에 메시지를 보냈는지 확인하지 못했어요. 보내지 못한 것은 그 채널 입력칸에 있어요."],
    ['글과 함께', '설명', 500, "'일반'에 메시지를 보냈는지 확인하지 못했어요. 쓴 글은 그 채널 입력칸에 있어요."],
    ['사진만, 거절', '', 200, "'일반'에 메시지를 보내지 못했어요. 보내지 못한 것은 그 채널 입력칸에 있어요."],
  ])('CF34 %s 보내고 떠난 뒤 실패하면 무엇이 남았는지 말한다', async (_, text, status, told) => {
    const r = await openRoom();
    if (text) await r.user.type(field(), text);
    await pick([photo('a.png')]);
    await uploaded(1);
    let fail: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (fail = resolve));
    if (status === 200)
      backend.on('sendChatMessage', async () => {
        await gate;
        throw backendError('CHAT_ATTACHMENT_INVALID');
      });
    else
      server.use(
        http.post('*/__backend/graphql', async ({ request }) => {
          const { query } = (await request.clone().json()) as { query: string };
          if (!query.includes('sendChatMessage(')) return undefined;
          await gate;
          return new HttpResponse(null, { status });
        }),
      );
    await r.user.click(button('보내기'));
    await act(() => r.router.navigate('/teams/1/chat/12'));
    await settle(() => void screen.getByRole('textbox', { name: /자유에 보낼 메시지$/ }));
    act(() => fail());
    // 답을 못 받으면 세 번 더 보낸 뒤에 말한다
    if (status !== 200) await pass(7_000);
    await settle(() => toldOnce(told));
  });
});

describe('떠난 뒤의 답글 (49-15)', () => {
  it('CF34 사진만 단 답글이 실패하면 그 답글 입력칸에 있다고 한다', async () => {
    const root = world.put('11', '2', '원글');
    const r = await openRoom(`/teams/1/chat/11?thread=${root.id}`);
    await settle(() => void replyField());
    await pick([photo('a.png')], threadEl());
    await uploaded(1);
    let fail: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (fail = resolve));
    backend.on('sendChatMessage', async () => {
      await gate;
      throw backendError('CHAT_ATTACHMENT_INVALID');
    });
    await r.user.click(within(threadEl()).getByRole('button', { name: '보내기' }));
    await act(() => r.router.navigate('/teams/1/chat/12'));
    await settle(() => void screen.getByRole('textbox', { name: /자유에 보낼 메시지$/ }));
    act(() => fail());
    await settle(() => toldOnce("'일반'에 답글을 보내지 못했어요. 보내지 못한 것은 그 답글 입력칸에 있어요."));
  });
});

describe('보기 (49-22)', () => {
  it('CF8 파일이 있으면 안내가 한 번 있고 사진만이면 없다. 줄의 이름에 무엇이 있는지 읽는다', async () => {
    const files = world.put('11', '2', '', { attachments: [fileFx('1.png'), fileFx('회의록.pdf'), fileFx('2.zip')] });
    const photos = world.put('11', '2', '사진', { attachments: [fileFx('1.png'), fileFx('2.png')] });
    await openRoom();
    expect(row(files).textContent!.split(NOTE)).toHaveLength(2);
    expect(row(photos).textContent).not.toContain('검사하지 않은');
    const link = within(row(files)).getByRole('link', { name: '회의록.pdf, 820KB, 내려받기' });
    expect(document.getElementById(link.getAttribute('aria-describedby')!)!.textContent).toBe(NOTE);
    expect(row(files).querySelector('.text')).toBeNull();
    expect(row(files).getAttribute('aria-label')).toMatch(/사진 1장.*파일 2개/);
    expect(within(row(photos)).getAllByRole('button', { name: /보낸 사진/ }).map((b) => b.getAttribute('aria-label'))).toEqual([expect.stringMatching(/님이 보낸 사진 1$/), expect.stringMatching(/님이 보낸 사진 2$/)]);
  });

  it('CF9 파일을 누르면 처리 중이 되고 확인한 뒤 내려받는다. 새 탭으로 여는 누름은 막지 않는다', async () => {
    const m = world.put('11', '2', '', { attachments: [fileFx('1.pdf')] });
    const r = await openRoom();
    const place = at(r);
    const link = within(row(m)).getByRole<HTMLAnchorElement>('link', { name: /내려받기$/ });
    const plain = createEvent.click(link);
    fireEvent(link, plain);
    expect([plain.defaultPrevented, link.getAttribute('aria-busy')]).toEqual([true, 'true']);
    await settle(() => expect(clicked).toEqual([link.href]));
    expect([link.hasAttribute('aria-busy'), at(r)]).toEqual([false, place]);
    const newTab = createEvent.click(link, { ctrlKey: true });
    fireEvent(link, newTab);
    expect(newTab.defaultPrevented).toBe(false);
  });

  it('CF10 사진이 또 깨지면 그 자리에 말하고, [다시 시도]를 누르면 초점이 사진으로 돌아온다', async () => {
    const m = world.put('11', '2', '', { attachments: [fileFx('1.png')] });
    const r = await openRoom();
    const img = () => row(m).querySelector('img')!;
    fireEvent.error(img());
    await settle(() => expect(count('chatMessage')).toBe(1));
    await quiet();
    fireEvent.error(img());
    expect(row(m).textContent).toContain('사진을 불러오지 못했어요.');
    await pass(5_000);
    expect(count('chatMessage')).toBe(1);
    act(() => within(row(m)).getByRole('button', { name: '다시 시도' }).focus());
    await r.user.keyboard('{Enter}');
    await settle(() => void img());
    expect([count('chatMessage'), document.activeElement]).toEqual([2, img().closest('button')]);
  });

  it('새 메시지는 글 뒤에 무엇을 보냈는지 읽어 준다', async () => {
    await openRoom();
    act(() => void world.say('11', '2', '', { attachments: [fileFx('1.png'), fileFx('2.png')] }));
    await settle(() => expect(said()).toMatch(/: 사진 2장/));
  });

  it('첨부가 있는 메시지를 고칠 때 바꿀 수 없다고 말하고, 글을 비워 저장할 수 있다', async () => {
    world.put('11', '1', '설명', { attachments: [fileFx('1.pdf')] });
    const r = await openRoom();
    await r.user.click(inRow('설명').getByRole('button', { name: /^내 메시지 수정/ }));
    await quiet();
    expect(screen.getByText('붙인 사진과 파일은 바꿀 수 없어요.')).toBeTruthy();
    await r.user.clear(screen.getByRole('textbox', { name: '메시지 수정' }));
    await r.user.click(button('저장'));
    await settle(() => expect(count('editChatMessage')).toBe(1));
  });
});

describe('사진을 크게 보는 창 (49-22)', () => {
  const four = () => world.put('11', '2', '넷', { attachments: [fileFx('1.png'), fileFx('2.png'), fileFx('3.png'), fileFx('4.png')] });
  const dialog = () => screen.getByRole('dialog');
  const closed = () => settle(() => expect(screen.queryByRole('dialog')).toBeNull());
  const title = () => within(dialog()).getByRole('heading').textContent;
  const pane = (n: number) => dialog().querySelectorAll<HTMLElement>('.pane')[n - 1]!;
  const load = (n: number) => fireEvent.load(pane(n).querySelector('img')!);
  const thumb = (m: MessageFx, n: number, inside?: ParentNode) => row(m, inside).querySelectorAll<HTMLElement>('button.pic')[n - 1]!;
  const openPhoto = async (r: ChatScreenProbe, m: MessageFx, n: number, inside?: ParentNode) => {
    await r.user.click(thumb(m, n, inside));
    await settle(() => void dialog());
  };
  const swipe = (from: number, to: number, o: { fingers?: number; ms?: number } = {}) => {
    const stage = dialog().querySelector('.stage')!;
    const t = (x: number) => Array.from({ length: o.fingers ?? 1 }, () => ({ clientX: x, clientY: 200 }));
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, ms: number) => {
      const e = createEvent[type](stage, type === 'touchEnd' ? { touches: [], changedTouches: t(x) } : { touches: t(x), changedTouches: t(x) });
      Object.defineProperty(e, 'timeStamp', { value: ms });
      fireEvent(stage, e);
    };
    const ms = o.ms ?? 1_000;
    send('touchStart', from, 0);
    send('touchMove', (from + to) / 2, ms / 2);
    send('touchMove', to, ms);
    send('touchEnd', to, ms + 200);
  };

  it('CF13 누른 사진부터 보이고 초점은 [닫기]다. Esc로 닫으면 그 사진으로 돌아온다', async () => {
    const m = four();
    const r = await openRoom();
    await openPhoto(r, m, 2);
    expect([title(), document.activeElement?.getAttribute('aria-label')]).toEqual(['사진 2/4', '닫기']);
    expect([...dialog().querySelectorAll('.pane')].map((p) => p.querySelectorAll('img').length)).toEqual([1, 1, 1, 0]);
    await r.user.keyboard('{Escape}');
    await closed();
    expect(document.activeElement).toBe(thumb(m, 2));
  });

  it('한 장이면 제목이 사진이고 앞뒤 버튼이 없다', async () => {
    const m = world.put('11', '2', '', { attachments: [fileFx('1.png')] });
    const r = await openRoom();
    await openPhoto(r, m, 1);
    expect([title(), within(dialog()).queryByRole('button', { name: /사진$/ })]).toEqual(['사진', null]);
  });

  it('CF14 끝에서 멈추고 그쪽 버튼은 aria-disabled다', async () => {
    const m = four();
    const r = await openRoom();
    await openPhoto(r, m, 2);
    const next = within(dialog()).getByRole('button', { name: '다음 사진' });
    act(() => next.focus());
    await r.user.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}');
    expect([title(), next.getAttribute('aria-disabled'), document.activeElement === next]).toEqual(['사진 4/4', 'true', true]);
    await r.user.click(next);
    expect(title()).toBe('사진 4/4');
    await r.user.keyboard('{ArrowLeft}');
    expect([title(), next.getAttribute('aria-disabled')]).toEqual(['사진 3/4', null]);
  });

  it('CF15 뒤로 가기는 창만 닫고, [닫기] 뒤의 뒤로 가기 한 번은 앞 화면이다', async () => {
    const m = four();
    const r = await openRoom('/teams/1/chat/12');
    await act(() => r.router.navigate('/teams/1/chat/11'));
    await settle(() => void rowOf('넷'));
    await quiet();
    await r.user.type(field(), '쓰던 글');
    await openPhoto(r, m, 1);
    await act(() => r.router.navigate(-1));
    await closed();
    expect([at(r), field().value]).toEqual(['/teams/1/chat/11', '쓰던 글']);

    await openPhoto(r, m, 1);
    await r.user.click(within(dialog()).getByRole('button', { name: '닫기' }));
    await closed();
    await quiet();
    expect(at(r)).toBe('/teams/1/chat/11');
    await act(() => r.router.navigate(-1));
    await settle(() => expect(at(r)).toBe('/teams/1/chat/12'));
  });

  it('앞으로 가기로 창의 기록에 와도 창 없이 돌아온다', async () => {
    const m = four();
    const r = await openRoom();
    await openPhoto(r, m, 1);
    await act(() => r.router.navigate(-1));
    await closed();
    await act(() => r.router.navigate(1));
    await settle(() => expect(r.router.state.location.state).toBeNull());
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('CF16 · CF17 밀어서 넘긴다. 조금 밀거나 끝이거나 키운 동안이면 그대로다', async () => {
    setDevice({ width: 375, touch: true });
    vi.stubGlobal('innerWidth', 375);
    const m = four();
    const r = await openRoom();
    await openPhoto(r, m, 1);
    swipe(300, 150);
    expect(title()).toBe('사진 2/4');
    swipe(300, 260);
    expect(title()).toBe('사진 2/4');
    swipe(100, 250);
    swipe(100, 250);
    expect(title()).toBe('사진 1/4');
    swipe(10, 200);
    swipe(300, 150, { fingers: 2 });
    vi.stubGlobal('visualViewport', { scale: 2, addEventListener: () => undefined, removeEventListener: () => undefined });
    swipe(300, 150);
    expect(title()).toBe('사진 1/4');
  });

  it('CF18 받는 중과 깨진 동안에는 [내려받기]가 없고, 사라진 버튼의 초점은 [닫기]로 간다', async () => {
    const m = four();
    const r = await openRoom();
    await openPhoto(r, m, 1);
    const download = () => within(dialog()).queryByRole('button', { name: /내려받기$/ });
    expect(download()).toBeNull();
    load(1);
    act(() => download()!.focus());
    await r.user.keyboard('{ArrowRight}');
    expect([title(), download(), document.activeElement?.getAttribute('aria-label')]).toEqual(['사진 2/4', null, '닫기']);

    fireEvent.error(pane(2).querySelector('img')!);
    await settle(() => expect(count('chatMessage')).toBe(1));
    await quiet();
    fireEvent.error(pane(2).querySelector('img')!);
    expect(pane(2).textContent).toContain('사진을 불러오지 못했어요.');
    act(() => within(pane(2)).getByRole('button', { name: '다시 시도' }).focus());
    await r.user.keyboard('{Enter}');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('닫기');
    await settle(() => expect(count('chatMessage')).toBe(2));
    await settle(() => void pane(2).querySelector('img')!.src);
    load(2);
    expect(download()).not.toBeNull();
  });

  it('CF19 보이는 사진만 내려받고, 다른 장으로 넘기면 처리 중이 아니다. 거절되면 말한다', async () => {
    const m = four();
    const r = await openRoom();
    await openPhoto(r, m, 2);
    load(2);
    load(3);
    const place = at(r);
    const download = () => within(dialog()).getByRole('button', { name: /내려받기$/ });
    expect(download().getAttribute('aria-label')).toBe('사진 2/4, 820KB, 내려받기');
    fireEvent.click(download());
    expect(download().getAttribute('aria-busy')).toBe('true');
    await r.user.keyboard('{ArrowRight}');
    expect([download().getAttribute('aria-label'), download().getAttribute('aria-busy')]).toEqual(['사진 3/4, 820KB, 내려받기', null]);
    await settle(() => expect(clicked).toHaveLength(1));
    expect(clicked[0]).toContain('response-content-disposition=attachment');
    storage.get = () => new HttpResponse('<Error/>', { status: 403 });
    fireEvent.click(download());
    await settle(() => toldOnce('사진을 내려받지 못했어요. 조금 뒤에 다시 시도해 주세요.'));
    expect([clicked.length, title(), at(r)]).toEqual([1, '사진 3/4', place]);
  });

  it('CF31 보는 동안 지워지면 닫고 말한다. 초점은 입력칸, 손가락이면 채널 이름이다', async () => {
    const m = four();
    const r = await openRoom();
    await openPhoto(r, m, 1);
    act(() => {
      world.channel('11').messages = [];
      world.tellDeleted('11', m.id);
    });
    await closed();
    await quiet();
    toldOnce('이미 삭제된 메시지예요.');
    expect([document.activeElement === field(), r.router.state.location.state]).toEqual([true, null]);
  });

  it('CF31 손가락 기기의 답글에서는 답글 칸의 제목이다', async () => {
    setDevice({ width: 375, touch: true });
    const root = world.put('11', '2', '원글');
    const reply = world.put('11', '2', '답', { parentId: root.id, attachments: [fileFx('1.png')] });
    const r = await openRoom(`/teams/1/chat/11?thread=${root.id}`);
    await settle(() => void thumb(reply, 1, threadEl()));
    await openPhoto(r, reply, 1, threadEl());
    act(() => {
      world.channel('11').messages = [root];
      world.tellDeleted('11', reply.id, root.id);
    });
    await closed();
    await quiet();
    toldOnce('이미 삭제된 메시지예요.');
    expect(document.activeElement).toBe(within(threadEl()).getAllByRole('heading')[0]);
  });
});

describe('이슈 소식 (49-23)', () => {
  it('CF12 이름 자리에 레포가 있고 수정과 삭제가 없다. 주소가 없으면 [이슈 보기]도 없다', async () => {
    fakeLayout();
    const url = 'https://github.com/dongari/web/issues/3';
    const linked = world.put('11', null, '이슈가 열렸어요', { bot: { repo: 'dongari/web', issueNumber: 3, issueUrl: url } });
    const bare = world.put('11', null, '이슈가 닫혔어요', { bot: { repo: 'dongari/api', issueNumber: 4, issueUrl: null } });
    await openRoom();
    expect([row(linked).querySelector('.name')?.textContent, row(linked).querySelector('.tag')?.textContent]).toEqual(['dongari/web', '이슈 소식']);
    expect(within(row(linked)).getByRole('link', { name: /이슈 보기/ }).getAttribute('href')).toBe(url);
    expect(within(row(bare)).queryByRole('link')).toBeNull();
    for (const m of [linked, bare]) {
      expect(within(row(m)).queryByRole('button', { name: /수정|삭제/ })).toBeNull();
      expect(within(row(m)).getByRole('button', { name: /이슈 소식 메시지에 답글/ })).toBeTruthy();
    }
  });
});
