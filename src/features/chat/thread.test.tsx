/**
 * 답글과 그 메시지로의 데이터 (흐름문구 49-15 · 49-18 · 49-19, CN 표). 화면 없이 훅만 붙여 실제 브리지 · 세션 · STOMP로 본다.
 */
import { backend, backendError } from '@/test/backend';
import type { openChat} from '@/test/chat';
import { breakRequests, openReady, replyTexts, texts, type ChatProbe } from '@/test/chat';
import { chatWorld, messageId, serveChat, type ChatWorld, type MessageFx } from '@/test/fixtures/chat';
import { count, pass, quiet, setVisible, settle, startVisible, toasts } from '@/test/grassLive';
import { realtime } from '@/test/realtime';

let world: ChatWorld;
beforeEach(() => {
  startVisible();
  realtime.install();
  world = chatWorld();
  serveChat(world);
});

const readyThread = async (o: Parameters<typeof openChat>[0]) => {
  const chat = await openReady(o);
  await settle(() => expect(chat.view().thread?.stage).toBe('ready'));
  await quiet();
  return chat;
};
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
const putReplies = (root: MessageFx, n: number, by = '2') => range(1, n).map((t) => world.put('11', by, t, { parentId: root.id }));
const threadReads = () => backend.calls('markChatThreadRead').map((c) => c.args.replyId);
const thread = (c: ChatProbe) => c.view().thread!;

describe('답글 읽기와 실시간 (49-15)', () => {
  it('대화에서 열면 원래 메시지를 다시 묻지 않고 오래된 것부터 보인다. 새 답글 · 수정 · 삭제가 바로 보인다', async () => {
    const root = world.put('11', '2', '처음');
    const [first] = putReplies(root, 2);
    const chat = await openReady();
    await chat.go({ thread: root.id });
    expect(count('chatMessage')).toBe(0);
    expect(thread(chat)).toMatchObject({ stage: 'ready', count: 2, older: 'end', newer: 'end' });
    const third = world.reply(root, '3', '3');
    await quiet();
    expect(replyTexts(chat.view())).toEqual(['1', '2', '3']);
    third.content = '셋';
    world.tell(third, 'MESSAGE_UPDATED', { editedAt: '2026-10-01T10:00:00' });
    world.channel('11').messages = world.channel('11').messages.filter((m) => m !== first);
    world.tellDeleted('11', first!.id, root.id);
    world.tellThread('11', root.id);
    await quiet();
    expect(replyTexts(chat.view())).toEqual(['2', '셋']);
    expect(thread(chat).count).toBe(2);
    expect(chat.view().channel!.messages[0]!.replyCount).toBe(2);
    expect(chat.view().channel!.messages.map((m) => m.content)).toEqual(['처음']);
  });

  it('끝까지 불러오지 않았으면 새 답글을 붙이지 않고 수만 는다. 이어 부르면 있다', async () => {
    const root = world.put('11', '2', '처음');
    putReplies(root, 25);
    const chat = await readyThread({ thread: root.id });
    expect(replyTexts(chat.view())).toEqual(range(1, 20));
    world.reply(root, '3', '26');
    await quiet();
    expect(replyTexts(chat.view())).toHaveLength(20);
    expect(thread(chat)).toMatchObject({ count: 26, newer: 'more' });
    await chat.act((v) => v.actions.loadNewerReplies());
    await quiet();
    expect(replyTexts(chat.view())).toEqual(range(1, 26));
    expect(thread(chat).newer).toBe('end');
  });

  it('내가 보낸 답글은 끝까지 불러온 뒤 붙는다. 채널에는 없고 답글 수만 는다', async () => {
    const root = world.put('11', '2', '처음');
    putReplies(root, 45);
    const chat = await readyThread({ thread: root.id });
    await chat.act((v) => v.actions.reply.write('내 답글'));
    await chat.act((v) => v.actions.reply.send());
    await quiet();
    expect(backend.calls('sendChatMessage')[0]!.args).toMatchObject({ channelId: '11', parentId: root.id, content: '내 답글' });
    expect(replyTexts(chat.view())).toEqual([...range(1, 45), '내 답글']);
    expect(thread(chat).jump).toBe(1);
    expect(chat.view().channel!.messages.map((m) => m.content)).toEqual(['처음']);
    expect(chat.view().channel!.messages[0]!.replyCount).toBe(46);
  });

  it('쓰던 답글은 스레드마다 따로 남고 채널의 글과 섞이지 않는다', async () => {
    const [a, b] = [world.put('11', '2', 'A'), world.put('11', '2', 'B')];
    const chat = await readyThread({ thread: a.id });
    await chat.act((v) => v.actions.write('채널 글'));
    await chat.act((v) => v.actions.reply.write('A 답글'));
    await chat.go({ thread: b.id });
    expect(chat.view().replyComposer.draft.text).toBe('');
    await chat.go({ thread: null });
    await chat.go({ thread: a.id });
    expect([chat.view().composer.draft.text, chat.view().replyComposer.draft.text]).toEqual(['채널 글', 'A 답글']);
  });

  it('원래 메시지가 없거나, 다른 채널의 것이거나, 답글이면 gone이다', async () => {
    const elsewhere = world.put('12', '2', '자유의 글');
    const root = world.put('11', '2', '처음');
    const [reply] = putReplies(root, 1);
    const chat = await openReady({ thread: messageId(999) });
    for (const id of [messageId(999), elsewhere.id, reply!.id]) {
      await chat.go({ thread: id });
      await settle(() => expect(thread(chat).stage).toBe('gone'));
    }
    expect(toasts()).toEqual([]);
  });

  it('답글을 받지 못하면 failed이고 원래 메시지는 있다. 다시 부르면 이어진다', async () => {
    const root = world.put('11', '2', '처음');
    putReplies(root, 1);
    const chat = await openReady();
    breakRequests('chatThread', 502, 1);
    await chat.go({ thread: root.id });
    await settle(() => expect(thread(chat).stage).toBe('failed'));
    expect(thread(chat).root?.content).toBe('처음');
    await chat.act((v) => v.actions.retryThread());
    await settle(() => expect(replyTexts(chat.view())).toEqual(['1']));
  });
});

describe('답글이 있는 메시지를 지움', () => {
  it('삭제된 자리로 남고 답글도 그대로다. 마지막 답글까지 지우면 사라진다', async () => {
    const root = world.put('11', '1', '내 글');
    putReplies(root, 1, '1');
    const chat = await readyThread({ thread: root.id });
    expect(await chat.run((v) => v.actions.remove(v.channel!.messages[0]!))).toBe('deleted');
    await quiet();
    expect(chat.view().channel!.messages).toEqual([expect.objectContaining({ id: root.id, deleted: true, content: '', replyCount: 1 })]);
    expect(thread(chat)).toMatchObject({ stage: 'ready', root: { deleted: true } });
    expect(replyTexts(chat.view())).toEqual(['1']);
    await chat.run((v) => v.actions.remove(v.thread!.messages[0]!));
    await quiet();
    expect(chat.view().channel!.messages).toEqual([]);
    expect(thread(chat).stage).toBe('gone');
  });

  it('답글이 달린 줄 모르고 지웠어도 서버가 남긴 자리가 되살아난다', async () => {
    const root = world.put('11', '1', '내 글');
    const chat = await openReady();
    putReplies(root, 1);
    expect(await chat.run((v) => v.actions.remove(v.channel!.messages[0]!))).toBe('deleted');
    await quiet();
    expect(chat.view().channel!.messages.map((m) => [m.id, m.deleted, m.replyCount])).toEqual([[root.id, true, 1]]);
  });

  it('끊긴 동안 내가 달고 지운 답글도 수에 맞는다', async () => {
    const root = world.put('11', '2', '처음');
    const chat = await readyThread({ thread: root.id });
    world.broadcast = false;
    realtime.answer = 'dead';
    realtime.drop();
    await chat.act((v) => v.actions.reply.write('답'));
    await chat.act((v) => v.actions.reply.send());
    await quiet();
    expect([chat.view().channel!.messages[0]!.replyCount, thread(chat).count]).toEqual([1, 1]);
    await chat.run((v) => v.actions.remove(v.thread!.messages[0]!));
    expect([chat.view().channel!.messages[0]!.replyCount, thread(chat).count]).toEqual([0, 0]);
  });
});

describe('답글의 다시 연결과 실패', () => {
  it('끊긴 동안 온 답글 · 삭제 · 원래 메시지의 수정을 이어질 때 새로 읽는다', async () => {
    const root = world.put('11', '2', '처음');
    const replies = putReplies(root, 3);
    const chat = await readyThread({ thread: root.id });
    world.broadcast = false;
    realtime.drop();
    world.channel('11').messages = world.channel('11').messages.filter((m) => m !== replies[2]);
    range(4, 30).forEach((t) => world.put('11', '3', t, { parentId: root.id }));
    Object.assign(root, { content: '고침', editedAt: '2026-10-01T10:00:00' });
    await settle(() => expect(realtime.live()).toBe(1));
    await settle(() => expect(replyTexts(chat.view())).toEqual(['1', '2', ...range(4, 30)]));
    expect(thread(chat)).toMatchObject({ root: { content: '고침' }, newer: 'end', count: 29 });
    expect(replyTexts(chat.view()).filter((t) => t === '1')).toHaveLength(1);
  });

  it.each([
    ['연', true],
    ['열지 않은', false],
  ])('끊긴 동안 바뀐 답글 수와 마지막 시각을 이어질 때 대화에도 적는다 — 답글을 %s 화면', async (_name, opened) => {
    const root = world.put('11', '2', '처음');
    putReplies(root, 1);
    const chat = opened ? await readyThread({ thread: root.id }) : await openReady();
    expect(chat.view().channel!.messages[0]!.replyCount).toBe(1);
    world.broadcast = false;
    realtime.drop();
    const last = putReplies(root, 3, '3')[2]!;
    await settle(() => expect(realtime.live()).toBe(1));
    await settle(() => expect(chat.view().channel!.messages[0]).toMatchObject({ replyCount: 4, lastReplyAt: last.createdAt }));
  });

  it('목록을 다시 읽는 동안 온 메시지에 답글이 달려도 그 수가 남는다', async () => {
    const chat = await openReady();
    let answer: () => void = () => undefined;
    backend.on('chatMessages', () => new Promise((r) => (answer = () => r({ items: [], nextCursor: null, prevCursor: null }))));
    realtime.drop();
    await settle(() => expect(realtime.live()).toBe(1));
    await quiet();
    const root = world.say('11', '2', '새 글');
    world.reply(root, '3', '답글');
    await quiet();
    expect(chat.view().channel!.messages[0]!.replyCount).toBe(1);
    answer();
    await quiet();
    expect(chat.view().channel!.messages.map((m) => [m.content, m.replyCount])).toEqual([['새 글', 1]]);
  });

  it('끊긴 동안 원래 메시지가 사라졌으면 gone이고 쓰던 답글은 닫을 때까지 있다', async () => {
    const root = world.put('11', '2', '처음');
    const chat = await readyThread({ thread: root.id });
    await chat.act((v) => v.actions.reply.write('쓰던 답글'));
    realtime.drop();
    world.channel('11').messages = [];
    await settle(() => expect(thread(chat).stage).toBe('gone'));
    expect(chat.view().replyComposer.draft.text).toBe('쓰던 답글');
    await chat.go({ thread: null });
    await chat.go({ thread: root.id });
    expect(chat.view().replyComposer.draft.text).toBe('');
  });

  it.each([
    ['INTERNAL_ERROR', "'일반'에 답글을 보내지 못했어요. 쓴 글은 그 답글 입력칸에 있어요."],
    ['NOT_FOUND', '메시지가 삭제돼 답글을 보내지 못했어요.'],
  ])('보내고 닫은 뒤 %s로 거절되면 토스트로 말한다', async (code, text) => {
    const root = world.put('11', '2', '처음');
    const chat = await readyThread({ thread: root.id });
    let refuse: () => void = () => undefined;
    backend.on('sendChatMessage', () => new Promise((_, reject) => (refuse = () => reject(backendError(code)))));
    await chat.act((v) => v.actions.reply.write('답글'));
    await chat.act((v) => v.actions.reply.send());
    await quiet();
    await chat.go({ thread: null });
    refuse();
    await settle(() => expect(toasts()).toEqual([text]));
    await chat.go({ thread: root.id });
    expect(chat.view().replyComposer.draft.text).toBe(code === 'NOT_FOUND' ? '' : '답글');
  });
});

describe('답글의 읽음 (49-18)', () => {
  it('CN1: 채널을 읽으면 보통 알림만, 스레드를 읽으면 답글 알림도 읽음이다. 나를 부른 것은 남는다', async () => {
    const root = world.put('11', '1', '내 글');
    world.say('11', '2', '안녕');
    world.say('11', '2', '@전체 모여요');
    world.reply(root, '2', '답글');
    const left = () => world.notifications.filter((n) => n.memberId === '1' && !n.read).map((n) => n.type);
    expect(left()).toEqual(['CHANNEL_MESSAGE', 'MENTION', 'THREAD_REPLY']);
    const chat = await openReady();
    await pass(3000);
    expect(left()).toEqual(['MENTION', 'THREAD_REPLY']);
    await chat.go({ thread: root.id });
    await pass(3000);
    expect(left()).toEqual(['MENTION']);
  });

  it('보고 있는 스레드의 답글 알림이 늦게 오면 한 번 더 알린다. 끝까지 불러오지 않았으면 부르지 않는다', async () => {
    const root = world.put('11', '1', '내 글');
    const [reply] = putReplies(root, 1);
    await readyThread({ thread: root.id });
    await pass(3000);
    expect(threadReads()).toEqual([reply!.id]);
    world.notify({ type: 'THREAD_REPLY', messageId: reply!.id, parentId: root.id });
    await pass(3000);
    expect(threadReads()).toEqual([reply!.id, reply!.id]);
  });

  it('더 받을 답글이 있거나 탭이 숨어 있으면 읽음을 보내지 않는다', async () => {
    const root = world.put('11', '1', '내 글');
    putReplies(root, 21);
    const chat = await readyThread({ thread: root.id });
    await pass(3000);
    expect(threadReads()).toEqual([]);
    setVisible(false);
    await chat.act((v) => v.actions.loadNewerReplies());
    await pass(3000);
    expect(threadReads()).toEqual([]);
    setVisible(true);
    await pass(3000);
    expect(threadReads()).toHaveLength(1);
  });

  it('답글이 대화를 덮은 동안에는 채널을 읽음으로 바꾸지 않는다', async () => {
    const root = world.put('11', '1', '내 글');
    const chat = await readyThread({ thread: root.id });
    await chat.act((v) => v.actions.setCovered(true));
    world.say('11', '2', '새 메시지');
    await pass(3000);
    expect([count('markChannelRead'), chat.view().channels[0]!.unread]).toEqual([0, 1]);
    await chat.act((v) => v.actions.setCovered(false));
    await pass(3000);
    expect([count('markChannelRead'), chat.view().channels[0]!.unread]).toEqual([1, 0]);
  });
});

describe('그 메시지로 (49-19)', () => {
  const many = (n = 60) => range(1, n).map((t) => world.put('11', '2', t));

  it('CN3: 오래된 메시지는 그 앞뒤부터 받는다. 온 메시지는 붙지 않고 수만 세며 읽음을 보내지 않는다', async () => {
    const all = many();
    world.readTo('11', '1', all[59]!.id);
    const chat = await openReady({ message: all[19]!.id });
    expect(texts(chat.view())).toEqual(range(11, 30));
    expect(chat.view().channel).toMatchObject({ go: { id: all[19]!.id }, older: 'more', newer: 'more', newBelow: 0 });
    world.say('11', '3', '새것');
    await pass(3000);
    expect(texts(chat.view())).toHaveLength(20);
    expect(chat.view().channel!.newBelow).toBe(1);
    expect(count('markChannelRead')).toBe(0);
  });

  it('아래로 이어 받아 끝에 닿으면 그동안 온 것까지 이어지고, 맨 아래를 보면 읽는다', async () => {
    const all = many();
    world.readTo('11', '1', all[59]!.id);
    const chat = await openReady({ message: all[19]!.id });
    await chat.act((v) => v.actions.loadNewer());
    await quiet();
    expect(texts(chat.view())).toEqual(range(11, 50));
    world.say('11', '3', '새것');
    await chat.act((v) => v.actions.loadNewer());
    await quiet();
    expect(texts(chat.view())).toEqual([...range(11, 60), '---', '새것']);
    expect(chat.view().channel).toMatchObject({ newer: 'end', newBelow: 1 });
    expect(count('markChannelRead')).toBe(0);
    world.say('11', '3', '또');
    await quiet();
    expect(texts(chat.view()).at(-1)).toBe('또');
    await chat.act((v) => v.actions.setAtBottom(true));
    await pass(3000);
    expect(count('markChannelRead')).toBe(1);
  });

  it('[최근 메시지로]는 가장 새 20개로 바꾸고 맨 아래로 간다', async () => {
    const all = many();
    const chat = await openReady({ message: all[4]!.id });
    const { jump } = chat.view().channel!;
    await chat.act((v) => v.actions.toLatest());
    await quiet();
    expect(texts(chat.view()).filter((t) => t !== '---')).toEqual(range(41, 60));
    expect(chat.view().channel).toMatchObject({ newer: 'end', newBelow: 0, jump: jump + 1, latest: false });
  });

  it('받지 못하면 말하고 버튼은 남는다', async () => {
    const all = many();
    const chat = await openReady({ message: all[4]!.id });
    breakRequests('chatMessages', 502, 1);
    await chat.act((v) => v.actions.toLatest());
    await quiet();
    expect(toasts()).toHaveLength(1);
    expect(chat.view().channel).toMatchObject({ newer: 'more', latest: false });
    expect(texts(chat.view())).toContain('5');
  });

  it('보내도 먼저 맨 아래로 간다. 보낸 메시지는 한 줄이다', async () => {
    const all = many();
    const chat = await openReady({ message: all[4]!.id });
    await chat.act((v) => v.actions.write('내 글'));
    await chat.act((v) => v.actions.send());
    await quiet();
    expect(texts(chat.view()).filter((t) => t.includes('내 글'))).toEqual(['내 글']);
    expect(texts(chat.view()).at(-2)).toBe('60');
    expect(chat.view().channel!.newer).toBe('end');
  });

  it('끊어진 채 다시 연결되면 채널 목록만 새로 읽는다', async () => {
    const all = many();
    const chat = await openReady({ message: all[4]!.id });
    const asked = count('chatMessages');
    realtime.drop();
    await settle(() => expect(realtime.live()).toBe(1));
    await quiet();
    expect(count('chatMessages')).toBe(asked);
    expect(texts(chat.view())).toContain('5');
  });

  it('지워진 메시지면 맨 아래로 열고 말한다. 다른 채널의 메시지면 말하지 않는다', async () => {
    many(3);
    const elsewhere = world.put('12', '2', '자유의 글');
    const chat = await openReady({ message: messageId(999) });
    expect(texts(chat.view()).filter((t) => t !== '---')).toEqual(['1', '2', '3']);
    expect(toasts()).toEqual(['이미 삭제된 메시지예요.']);
    await chat.go({ message: elsewhere.id });
    await settle(() => expect(chat.view().channel!.stage).toBe('ready'));
    expect(toasts()).toHaveLength(1);
  });

  it('스레드를 닫아 같은 주소로 돌아와도 다시 가지 않는다', async () => {
    const all = many();
    const chat = await openReady({ message: all[19]!.id });
    const { go } = chat.view().channel!;
    await chat.go({ message: null, thread: all[19]!.id });
    await chat.go({ message: all[19]!.id, thread: null });
    expect(chat.view().channel!.go).toBe(go);
  });

  it('답글의 알림: 그 답글의 앞뒤를 받고 위로 이어 부른다. 답글만 지워졌으면 처음부터 열고 말한다', async () => {
    const root = world.put('11', '1', '내 글');
    const replies = putReplies(root, 45);
    const chat = await readyThread({ thread: root.id, message: replies[29]!.id });
    expect(replyTexts(chat.view())).toEqual(range(20, 39));
    expect(thread(chat)).toMatchObject({ go: { id: replies[29]!.id }, older: 'more', newer: 'more', count: 45 });
    await chat.act((v) => v.actions.loadOlderReplies());
    await quiet();
    expect(replyTexts(chat.view())[0]).toBe('1');
    expect(thread(chat).older).toBe('end');
    await chat.go({ message: messageId(999) });
    await settle(() => expect(toasts()).toEqual(['이미 삭제된 메시지예요.']));
    expect(replyTexts(chat.view())).toEqual(range(1, 20));
  });
});
