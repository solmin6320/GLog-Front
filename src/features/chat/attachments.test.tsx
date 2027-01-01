/**
 * 사진과 파일의 데이터 (흐름문구 49-25의 CF 표). 화면 없이 훅만 붙여 실제 브리지 · 세션 · STOMP로 보고, 저장소만 가짜다.
 */
import { act, renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { backend, backendError, rateLimited } from '@/test/backend';
import { breakRequests, openReady, texts, type ChatProbe } from '@/test/chat';
import { installChatStorage, photo, pickedFile } from '@/test/chatStorage';
import { CHAT_STORAGE, chatWorld, fileFx, serveChat, type ChatWorld } from '@/test/fixtures/chat';
import { count, pass, quiet, settle, startVisible, toasts } from '@/test/grassLive';
import { realtime } from '@/test/realtime';
import { server } from '@/test/server';
import { ToastProvider } from '@/shared/ui';
import type { Picked } from '@/domain/chatFiles';
import { useChatImage, useFileDownload } from './attachments';

const MIN = 60_000;
let world: ChatWorld;
let storage: ReturnType<typeof installChatStorage>;

beforeEach(() => {
  startVisible();
  realtime.install();
  world = chatWorld();
  serveChat(world);
  storage = installChatStorage(world);
});
afterEach(() => vi.unstubAllGlobals());

const of = (...files: File[]): Picked => ({ files, folders: 0 });
const attach = (chat: ChatProbe, ...files: File[]) => chat.act((v) => v.actions.attach(of(...files)));
const files = (chat: ChatProbe) => chat.view().composer.files;
const states = (chat: ChatProbe) => files(chat).map((f) => `${f.name} ${f.state}`);
const allDone = (chat: ChatProbe, n: number) =>
  settle(() => {
    expect(files(chat).map((f) => f.state)).toEqual(Array.from({ length: n }, () => 'done'));
  });
const send = async (chat: ChatProbe) => {
  let result = '';
  await chat.act((v) => void (result = v.actions.send()));
  return result;
};
/** 보내기의 답을 붙잡는다 — 흐린 줄을 본다 */
function holdSend(): () => void {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  server.use(
    http.post('*/__backend/graphql', async ({ request }) => {
      const { query } = (await request.clone().json()) as { query: string };
      if (query.includes('sendChatMessage(')) await gate;
      return undefined;
    }),
  );
  return release;
}
const sentIds = () => backend.calls('sendChatMessage').map((c) => c.args.attachmentIds);

describe('올리기 (49-21)', () => {
  it('붙이면 차례로 하나씩 올라가고, 서버가 고친 이름으로 바뀐다. 저절로 보내지 않는다', async () => {
    const chat = await openReady();
    storage.hold();
    await attach(chat, pickedFile('회의/록.pdf', { type: '', size: 820 }), photo('a.png'));
    await settle(() => expect(storage.puts).toHaveLength(1));
    await quiet();
    expect(states(chat)).toEqual(['회의_록.pdf uploading', 'a.png waiting']);
    expect(files(chat).map((f) => [f.kind, f.size, f.previewUrl])).toEqual([
      ['FILE', 820, null],
      ['IMAGE', 3, 'blob:preview/1'],
    ]);
    expect(count('createChatAttachmentUpload')).toBe(1);
    expect(backend.calls('createChatAttachmentUpload')[0]!.args).toMatchObject({ channelId: '11', contentType: '', size: 820, fileName: '회의/록.pdf' });
    expect(await send(chat)).toBe('uploading');
    expect(toasts()).toEqual([expect.stringContaining('아직 올리는 중이에요. 다 올라가면 보내 주세요.')]);
    storage.release();
    await allDone(chat, 2);
    expect(count('sendChatMessage')).toBe(0);
  });

  it('글 없이 보낸다. 흐린 줄에 그림과 이름이 보이고, 보낸 뒤에는 미리보기를 지운다', async () => {
    const chat = await openReady();
    await attach(chat, photo('a.png'), pickedFile('b.pdf'));
    await allDone(chat, 2);
    const release = holdSend();
    expect(await send(chat)).toBe('sent');
    expect(files(chat)).toEqual([]);
    const pending = chat.view().timeline.find((i) => i.kind === 'pending');
    expect(pending?.kind === 'pending' && pending.pending).toMatchObject({ content: '', attachments: [{ kind: 'IMAGE', name: 'a.png', previewUrl: 'blob:preview/1' }, { kind: 'FILE', name: 'b.pdf', previewUrl: null }] });
    expect(storage.previews.size).toBe(1);
    release();
    await settle(() => expect(chat.view().composer.pending).toEqual([]));
    const message = chat.view().channel!.messages.at(-1)!;
    expect(message.attachments.map((a) => a.name)).toEqual(['a.png', 'b.pdf']);
    expect(message.attachments[0]!.receivedAt).toBeGreaterThan(0);
    expect(storage.previews.size).toBe(0);
  });

  it('CF5 하나가 실패해도 나머지와 글은 그대로다. [보내기]는 까닭을 말하고, 빼면 보내진다', async () => {
    const chat = await openReady();
    let n = 0;
    storage.put = () => new HttpResponse(null, { status: (n += 1) === 2 ? 500 : 200 });
    await chat.act((v) => v.actions.write('봐 주세요'));
    await attach(chat, pickedFile('1.pdf'), pickedFile('2.pdf'), pickedFile('3.pdf'));
    await settle(() => expect(states(chat)).toEqual(['1.pdf done', '2.pdf failed', '3.pdf done']));
    expect(toasts()).toEqual([]);
    expect(await send(chat)).toBe('uploadFailed');
    expect(toasts()).toEqual([expect.stringContaining('올리지 못한 것이 있어요. 다시 올리거나 빼고 보내 주세요.')]);
    await chat.act((v) => v.actions.removeFile(files(chat)[1]!.key));
    expect(await send(chat)).toBe('sent');
    await settle(() => expect(texts(chat.view())).toEqual(['봐 주세요']));
    expect(chat.view().channel!.messages[0]!.attachments.map((a) => a.name)).toEqual(['1.pdf', '3.pdf']);
  });

  it('[다시 시도]는 주소 받기부터 새로 한다', async () => {
    const chat = await openReady();
    storage.put = () => new HttpResponse(null, { status: 500 });
    await attach(chat, pickedFile('1.pdf'));
    await settle(() => expect(states(chat)).toEqual(['1.pdf failed']));
    await pass(60_000);
    expect(count('createChatAttachmentUpload')).toBe(1);
    storage.put = () => new HttpResponse(null, { status: 412 });
    await chat.act((v) => v.actions.retryFile(files(chat)[0]!.key));
    await allDone(chat, 1);
    expect(count('createChatAttachmentUpload')).toBe(2);
    expect(storage.puts[0]!.id).not.toBe(storage.puts[1]!.id);
  });

  it('CF6 올리는 중 [취소]하면 요청이 끊기고 다음 것이 올라간다', async () => {
    const chat = await openReady();
    const abort = vi.spyOn(XMLHttpRequest.prototype, 'abort');
    storage.hold();
    await attach(chat, photo('1.png'), pickedFile('2.pdf'));
    await settle(() => expect(storage.puts).toHaveLength(1));
    await chat.act((v) => v.actions.removeFile(files(chat)[0]!.key));
    expect(abort).toHaveBeenCalledTimes(1);
    expect(storage.previews.size).toBe(0);
    await settle(() => expect(storage.puts).toHaveLength(2));
    storage.release();
    await allDone(chat, 1);
    expect(states(chat)).toEqual(['2.pdf done']);
    expect(toasts()).toEqual([]);
  });

  it.each([
    ['CHAT_ATTACHMENT_EXECUTABLE', '실행 파일은 올릴 수 없어요.'],
    ['INVALID_INPUT', '올릴 수 없는 파일이에요.'],
  ])('%s는 그것만 빼고 다음 것을 올린다', async (code, text) => {
    const chat = await openReady();
    let n = 0;
    backend.on('createChatAttachmentUpload', (args, ctx) => {
      n += 1;
      if (n === 1) throw backendError(code);
      return issueUpload(args, ctx);
    });
    await attach(chat, pickedFile('1.exe'), pickedFile('2.pdf'));
    await settle(() => expect(states(chat)).toEqual(['2.pdf done']));
    expect(toasts()).toEqual([expect.stringContaining(text)]);
  });

  it.each([
    ['RATE_LIMITED', '사진과 파일을 너무 자주 올렸어요. 잠시 뒤에 다시 올려 주세요.'],
    ['CHAT_ATTACHMENT_DAILY_LIMIT_EXCEEDED', '오늘 올릴 수 있는 양을 넘었어요. 내일 다시 올려 주세요.'],
    ['CHAT_ATTACHMENT_PENDING_LIMIT_EXCEEDED', '올리고 보내지 않은 것이 너무 많아요. 내일 다시 올려 주세요.'],
    ['CHAT_ATTACHMENT_UNAVAILABLE', '지금은 사진과 파일을 올릴 수 없어요. 조금 뒤에 다시 시도해 주세요.'],
  ])('%s는 그것과 뒤의 것이 실패하고 말은 한 번이다. 글만은 보낼 수 있다', async (code, text) => {
    const chat = await openReady();
    backend.on('createChatAttachmentUpload', () => {
      throw code === 'RATE_LIMITED' ? rateLimited(30) : backendError(code);
    });
    await attach(chat, pickedFile('1.pdf'), pickedFile('2.pdf'));
    await settle(() => expect(states(chat)).toEqual(['1.pdf failed', '2.pdf failed']));
    await quiet();
    expect(count('createChatAttachmentUpload')).toBe(1);
    expect(toasts()).toEqual([expect.stringContaining(text)]);
  });

  it('다른 채널로 가도 붙인 것은 남고 올리기는 이어진다. 거절되면 그 자리에서 말한다', async () => {
    const chat = await openReady();
    storage.hold();
    await attach(chat, pickedFile('1.pdf'), pickedFile('2.pdf'));
    await settle(() => expect(storage.puts).toHaveLength(1));
    await chat.go({ channel: '12' });
    expect(files(chat)).toEqual([]);
    backend.on('createChatAttachmentUpload', () => {
      throw backendError('CHAT_ATTACHMENT_DAILY_LIMIT_EXCEEDED');
    });
    storage.release();
    await settle(() => expect(toasts()).toEqual([expect.stringContaining('오늘 올릴 수 있는 양을 넘었어요.')]));
    await chat.go({ channel: '11' });
    expect(states(chat)).toEqual(['1.pdf done', '2.pdf failed']);
  });

  it('답글의 입력칸에 붙인 것은 답글에 실린다', async () => {
    const root = world.put('11', '2', '처음');
    const chat = await openReady({ thread: root.id });
    await settle(() => expect(chat.view().thread?.stage).toBe('ready'));
    await chat.act((v) => v.actions.reply.attach(of(pickedFile('1.pdf'))));
    await settle(() => expect(chat.view().replyComposer.files.map((f) => f.state)).toEqual(['done']));
    expect(files(chat)).toEqual([]);
    await chat.act((v) => void v.actions.reply.send());
    await settle(() => expect(chat.view().thread!.messages.map((m) => m.attachments.map((a) => a.name))).toEqual([['1.pdf']]));
  });

  it('로그인이 풀리면 올리기를 멈춘다. 붙인 것은 [다시 시도]가 된다', async () => {
    const chat = await openReady();
    await chat.act((v) => v.actions.write('쓰던 글'));
    backend.on('createChatAttachmentUpload', () => {
      throw backendError('UNAUTHENTICATED');
    });
    await attach(chat, pickedFile('1.pdf'), pickedFile('2.pdf'));
    await settle(() => expect(states(chat)).toEqual(['1.pdf failed', '2.pdf failed']));
    await quiet();
    expect(count('createChatAttachmentUpload')).toBe(1);
    // 세션이 하는 말뿐이다(49-11)
    expect(toasts()).toEqual(['로그인이 풀렸어요. 쓴 글은 그대로 있어요.']);
    expect(chat.view().composer.draft.text).toBe('쓰던 글');
  });
});

/** 앞의 답만 바꾸고 나머지는 올릴 주소를 준다 */
function issueUpload(args: Record<string, unknown>, ctx: { viewer: { id: string } | null }) {
  const a = fileFx(args.fileName as string, { size: args.size as number });
  world.uploads.set(a.id, { ...a, channelId: args.channelId as string, memberId: ctx.viewer!.id });
  return { attachmentId: a.id, kind: a.kind, name: a.name, uploadUrl: `${CHAT_STORAGE}/chat/${a.id}`, requiredHeaders: [], expiresAt: '2026-10-01T09:05:00' };
}

describe('보내지 못함 (49-21)', () => {
  const ready = async (chat: ChatProbe, ...list: File[]) => {
    await chat.act((v) => v.actions.write('봐 주세요'));
    await attach(chat, ...list);
    await allDone(chat, list.length);
  };

  it('CF7 CHAT_ATTACHMENT_INVALID면 글이 돌아오고 붙인 것이 모두 [다시 시도]다', async () => {
    const chat = await openReady();
    await ready(chat, photo('1.png'), pickedFile('2.pdf'));
    world.stored.clear();
    await send(chat);
    await settle(() => expect(states(chat)).toEqual(['1.png failed', '2.pdf failed']));
    expect(chat.view().composer.draft.text).toBe('봐 주세요');
    expect(files(chat)[0]!.previewUrl).toBe('blob:preview/1');
    expect(toasts()).toEqual([expect.stringContaining('사진이나 파일을 확인하지 못했어요. 다시 올려 주세요.')]);
  });

  it('CHAT_ATTACHMENT_UNAVAILABLE이면 다시 올리지 않고 그대로 다시 보낼 수 있다. 같은 clientId다', async () => {
    const chat = await openReady();
    await ready(chat, pickedFile('1.pdf'));
    backend.on('sendChatMessage', () => {
      throw backendError('CHAT_ATTACHMENT_UNAVAILABLE');
    });
    await send(chat);
    await settle(() => expect(states(chat)).toEqual(['1.pdf done']));
    expect(toasts()).toEqual([expect.stringContaining('지금은 사진과 파일을 보낼 수 없어요. 조금 뒤에 다시 보내 주세요.')]);
    serveChat(world);
    await send(chat);
    await settle(() => expect(texts(chat.view())).toEqual(['봐 주세요']));
    const ids = backend.calls('sendChatMessage').map((c) => c.args.clientId);
    expect(ids[1]).toBe(ids[0]);
    expect(storage.puts).toHaveLength(1);
  });

  it('붙인 것을 빼고 다시 보내면 글이 같아도 새 clientId다', async () => {
    const chat = await openReady();
    await ready(chat, pickedFile('1.exe.pdf'), pickedFile('2.pdf'));
    backend.on('sendChatMessage', () => {
      throw backendError('CHAT_ATTACHMENT_EXECUTABLE');
    });
    await send(chat);
    await settle(() => expect(files(chat)).toHaveLength(2));
    expect(toasts()).toEqual([expect.stringContaining('실행 파일이 있어 보내지 못했어요. 빼고 다시 보내 주세요.')]);
    await chat.act((v) => v.actions.removeFile(files(chat)[0]!.key));
    serveChat(world);
    await send(chat);
    await settle(() => expect(texts(chat.view())).toEqual(['봐 주세요']));
    const [first, second] = backend.calls('sendChatMessage').map((c) => c.args.clientId);
    expect(second).not.toBe(first);
    expect(sentIds()[1]).toEqual([(sentIds()[0] as string[])[1]]);
  });

  it('돌려놓은 것과 새로 붙인 것이 합쳐 4개를 넘으면 보내지 않고 말한다', async () => {
    const chat = await openReady();
    const names = (n: number, from: number) => Array.from({ length: n }, (_, i) => pickedFile(`${from + i}.pdf`));
    await ready(chat, ...names(3, 1));
    backend.on('sendChatMessage', async () => {
      await new Promise((r) => setTimeout(r, 1000));
      throw backendError('CHAT_ATTACHMENT_UNAVAILABLE');
    });
    await send(chat);
    await attach(chat, ...names(2, 4));
    await allDone(chat, 2);
    await pass(1000);
    await settle(() => expect(files(chat).map((f) => f.name)).toEqual(['1.pdf', '2.pdf', '3.pdf', '4.pdf', '5.pdf']));
    expect(await send(chat)).toBe('tooManyFiles');
    expect(toasts().at(-1)).toContain('사진과 파일은 합쳐서 4개까지 보낼 수 있어요.');
  });

  it('답을 못 받아 돌아온 뒤 그 메시지가 나타나면 이미 붙은 것을 칸에서 뺀다', async () => {
    const chat = await openReady();
    await ready(chat, pickedFile('1.pdf'));
    world.broadcast = false;
    breakRequests('sendChatMessage', 502, 4);
    await send(chat);
    await pass(1000);
    await pass(2000);
    await pass(4000);
    await settle(() => expect(files(chat)).toHaveLength(1));
    const call = chat.view().composer.draft.resend!;
    // 첫 요청은 저장됐고 답만 사라졌다. 그사이 글을 고쳤다
    await chat.act((v) => v.actions.write('고친 글'));
    await act(async () => void world.say('11', '1', '봐 주세요', { clientId: call.clientId, attachments: [fileFx('1.pdf', { id: call.files[0]! })] }));
    await settle(() => expect(files(chat)).toEqual([]));
    expect(chat.view().composer.draft.text).toBe('고친 글');
  });
});

describe('보기와 내려받기 (49-22)', () => {
  const wrapper = ({ children }: { children: ReactNode }) => <ToastProvider>{children}</ToastProvider>;
  let clicked: string[];
  beforeEach(() => {
    clicked = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this.href);
    });
  });
  const openDownloads = async (o: Parameters<typeof world.say>[3] = {}) => {
    world.put('11', '2', '', { attachments: [fileFx('1.pdf')], ...o });
    const chat = await openReady();
    const hook = renderHook(() => useFileDownload(chat.view().actions.renewFiles), { wrapper });
    const message = () => chat.view().channel!.messages[0]!;
    const press = () =>
      act(() => {
        void hook.result.current.download(message(), message().attachments[0]!);
      });
    return { chat, hook, message, press };
  };

  it('바로 내려받는다. 주소가 살아 있는지 먼저 보고, 보던 화면은 그대로다', async () => {
    const { chat, hook, message, press } = await openDownloads();
    const place = window.location.href;
    press();
    expect([...hook.result.current.busy]).toEqual([message().attachments[0]!.id]);
    press();
    await settle(() => expect(clicked).toEqual([message().attachments[0]!.downloadUrl]));
    expect(storage.gets).toEqual([message().attachments[0]!.downloadUrl]);
    expect([count('chatMessage'), hook.result.current.busy.size, window.location.href, chat.view().stage]).toEqual([0, 0, place, 'ready']);
  });

  it('사진은 보는 주소가 아니라 내려받는 주소로 받는다', async () => {
    const { message, press } = await openDownloads({ attachments: [fileFx('1.png')] });
    const { url, downloadUrl } = message().attachments[0]!;
    press();
    await settle(() => expect(clicked).toEqual([downloadUrl]));
    expect(downloadUrl).not.toBe(url);
    expect(storage.gets).toEqual([downloadUrl]);
  });

  it('CF9 받은 지 50분이 넘었으면 chatMessage 한 번 뒤 새 주소로 받는다', async () => {
    const { message, press } = await openDownloads();
    const old = message().attachments[0]!.downloadUrl;
    vi.setSystemTime(Date.now() + 51 * MIN);
    press();
    await settle(() => expect(clicked).toHaveLength(1));
    expect(count('chatMessage')).toBe(1);
    expect(clicked[0]).not.toBe(old);
    expect(message().attachments[0]!.downloadUrl).toBe(clicked[0]);
  });

  it('CF9 실패하면 열지 않고 말한다 — 주소와 화면이 그대로다', async () => {
    const { chat, hook, press } = await openDownloads();
    const place = window.location.href;
    storage.get = () => new HttpResponse('<Error/>', { status: 403 });
    press();
    await settle(() => expect(document.body.textContent).toContain('파일을 내려받지 못했어요. 조금 뒤에 다시 시도해 주세요.'));
    vi.setSystemTime(Date.now() + 51 * MIN);
    breakRequests('chatMessage(', 500);
    press();
    await settle(() => expect(hook.result.current.busy.size).toBe(0));
    expect([clicked, window.location.href, chat.view().stage, texts(chat.view())]).toEqual([[], place, 'ready', ['---', '']]);
  });

  it('사진을 내려받지 못하면 사진이라고 말한다', async () => {
    const { press } = await openDownloads({ attachments: [fileFx('1.png')] });
    storage.get = () => new HttpResponse('<Error/>', { status: 403 });
    press();
    await settle(() => expect(toasts()).toEqual([expect.stringContaining('사진을 내려받지 못했어요. 조금 뒤에 다시 시도해 주세요.')]));
    expect(clicked).toEqual([]);
  });

  it('그새 지워진 메시지면 말하고 목록에서 뺀다', async () => {
    const { chat, press } = await openDownloads();
    world.channel('11').messages = [];
    vi.setSystemTime(Date.now() + 51 * MIN);
    press();
    await settle(() => expect(texts(chat.view())).toEqual([]));
    expect(toasts()).toEqual([expect.stringContaining('이미 삭제된 메시지예요.')]);
    expect(clicked).toEqual([]);
  });

  it('CF10 사진이 깨지면 chatMessage 한 번으로 모두 다시 그리고, 또 깨지면 저절로 부르지 않는다', async () => {
    world.put('11', '2', '', { attachments: [fileFx('1.png'), fileFx('2.png')] });
    const chat = await openReady();
    const message = () => chat.view().channel!.messages[0]!;
    const useImage = (n: number) => useChatImage(message(), message().attachments[n]!, chat.view().actions.renewFiles);
    const { result, rerender } = renderHook(() => [useImage(0), useImage(1)], { wrapper });
    const before = result.current.map((i) => i.src);
    act(() => result.current.forEach((i) => i.onError()));
    expect(result.current.map((i) => i.state)).toEqual(['renewing', 'renewing']);
    await settle(() => expect(result.current.map((i) => i.state)).toEqual(['shown', 'shown']));
    rerender();
    expect(count('chatMessage')).toBe(1);
    expect(result.current.map((i) => i.src)).not.toEqual(before);
    act(() => result.current[0]!.onError());
    await quiet();
    expect([result.current[0]!.state, count('chatMessage')]).toEqual(['failed', 1]);
    act(() => result.current[0]!.retry());
    await settle(() => expect(result.current[0]!.state).toBe('shown'));
    expect(count('chatMessage')).toBe(2);
  });

  it('첨부가 있는 메시지는 글을 비워 저장할 수 있다', async () => {
    world.put('11', '1', '설명', { attachments: [fileFx('1.pdf')] });
    const chat = await openReady();
    expect(await chat.run((v) => v.actions.edit(v.channel!.messages[0]!, ' '))).toBe('saved');
    expect(chat.view().channel!.messages[0]).toMatchObject({ content: '', attachments: [{ name: '1.pdf' }] });
  });
});
