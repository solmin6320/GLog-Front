/**
 * 팀 채팅의 데이터와 실시간 연결 (흐름문구 49-14의 CT 표). 화면 없이 훅만 붙여 실제 브리지 · 세션 · STOMP로 본다.
 */
import { backend, backendError, rateLimited } from '@/test/backend';
import { breakRequests, openChat, openReady, texts } from '@/test/chat';
import { chatWorld, messageId, serveChat, type ChatWorld } from '@/test/fixtures/chat';
import { count, pass, quiet, setVisible, settle, startVisible, toasts } from '@/test/grassLive';
import { realtime } from '@/test/realtime';
import { act } from '@testing-library/react';

let world: ChatWorld;
let isOnline = true;
const setOnline = (on: boolean) =>
  act(() => {
    isOnline = on;
    window.dispatchEvent(new Event(on ? 'online' : 'offline'));
  });

beforeEach(() => {
  startVisible();
  isOnline = true;
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => isOnline);
  realtime.install();
  world = chatWorld();
  serveChat(world);
});

/** 사이트 전체가 듣는 내 알림. 채팅은 같은 연결에 자기 주소를 더한다(49-17) */
const QUEUE = '/user/queue/notifications';
const CHAT_TOPICS = ['/topic/teams/1/channels', '/topic/channels/11', '/topic/channels/12'];
const TOPICS = [QUEUE, ...CHAT_TOPICS];
const clientIds = () => backend.calls('sendChatMessage').map((c) => c.args.clientId);
const readUpTo = () => backend.calls('markChannelRead').map((c) => c.args.messageId);

describe('여는 순서 (49-6)', () => {
  it('팀원인지 확인한 뒤 회원의 토큰으로 연결하고, 구독한 뒤에 다시 읽는다', async () => {
    world.put('11', '2', '안녕하세요');
    const order: string[] = [];
    const channels = world.channels;
    backend.on('teamChannels', () => {
      order.push(`channels:${realtime.topics().length}`);
      return channels.map((c) => ({ id: c.id, name: c.name, unreadCount: 0 }));
    });
    const chat = await openReady();
    expect(order[0]).toBe('channels:0');
    expect(order[order.length - 1]).toBe('channels:4');
    expect(realtime.topics()).toEqual(TOPICS);
    expect(realtime.tokens).toEqual(['Bearer test.member']);
    expect(realtime.urls()[0]).toBe('ws://localhost:3000/__backend/ws');
    expect(texts(chat.view())).toEqual(['안녕하세요']);
  });

  it('3초 안에 연결되지 않으면 기다리지 않고 읽고, 나중에 연결되면 다시 읽는다', async () => {
    realtime.answer = 'silent';
    world.put('11', '1', '하나');
    const chat = openChat();
    await settle(() => expect(realtime.attempts()).toBe(1));
    expect(chat.view().stage).toBe('loading');
    await pass(3000);
    expect(chat.view().stage).toBe('ready');
    expect(texts(chat.view())).toEqual(['하나']);
    expect(chat.view().link).toBe('lost');
    world.put('11', '2', '둘');
    realtime.answer = 'accept';
    await pass(12_000);
    expect(chat.view().link).toBe('ok');
    expect(texts(chat.view())).toEqual(['하나', '둘']);
  });

  it('메시지만 실패하면 채널 목록은 두고 대화 자리만 실패다. [다시 시도]로 연다', async () => {
    backend.on('chatMessages', () => {
      throw backendError('INTERNAL_ERROR');
    });
    const chat = openChat();
    await settle(() => expect(chat.view().channel?.stage).toBe('failed'));
    expect(chat.view().stage).toBe('ready');
    expect(chat.view().channels.map((c) => c.name)).toEqual(['일반', '자유']);
    serveChat(world);
    await chat.act((v) => v.actions.retryChannel());
    await settle(() => expect(chat.view().channel?.stage).toBe('ready'));
  });

  it('처음부터 팀원이 아니면 연결하지 않는다. 없는 팀은 다른 상태다', async () => {
    world.memberIds = ['2'];
    const chat = openChat();
    await settle(() => expect(chat.view().stage).toBe('forbidden'));
    await quiet();
    expect(realtime.attempts()).toBe(0);
    world.memberIds = ['1'];
    await chat.go({ team: '9' });
    await settle(() => expect(chat.view().stage).toBe('notFound'));
  });

  it('없는 채널과 꼴이 틀린 주소는 missing이고, 꼴이 틀리면 메시지를 묻지 않는다', async () => {
    const chat = openChat({ channel: '99' });
    await settle(() => expect(chat.view().channel?.stage).toBe('missing'));
    await chat.go({ channel: 'abc' });
    expect(chat.view().channel?.stage).toBe('missing');
    expect(count('chatMessages')).toBe(0);
  });

  it('채널이 0개여도 팀 채널 소식을 듣고, 만들어지면 나타난다', async () => {
    const made = world.channels[0]!;
    world.channels = [];
    const chat = await openReady({ channel: null });
    expect(realtime.topics()).toEqual(TOPICS.slice(0, 2));
    expect(chat.view().defaultChannelId).toBeNull();
    world.channels = [made];
    world.tellChannel('CHANNEL_CREATED', made);
    await quiet();
    expect(chat.view().channels.map((c) => c.name)).toEqual(['일반']);
    expect(chat.view().defaultChannelId).toBe('11');
    expect(realtime.topics()).toEqual(TOPICS.slice(0, 3));
  });
});

describe('CT5 보낸 메시지는 한 줄이다', () => {
  it.each([
    ['소식이 먼저', true],
    ['답이 먼저', false],
  ])('%s', async (_name, eventFirst) => {
    const chat = await openReady();
    let answer: () => void = () => undefined;
    const waiting = new Promise<void>((r) => (answer = r));
    backend.on('sendChatMessage', async ({ channelId, content, clientId }) => {
      const m = world.put(channelId as string, '1', content as string, { clientId: clientId as string });
      if (eventFirst) world.tell(m);
      await waiting;
      return { ...m, author: { id: '1', nickname: '나', githubLogin: 'me', profileImageUrl: null } };
    });
    await chat.act((v) => v.actions.write('안녕'));
    await chat.act((v) => v.actions.send());
    expect(chat.view().composer.draft.text).toBe('');
    if (!eventFirst) expect(texts(chat.view())).toEqual(['(안녕)']);
    await quiet();
    if (eventFirst) expect(texts(chat.view())).toEqual(['안녕']);
    answer();
    await quiet();
    if (!eventFirst) world.tell(world.channel('11').messages[0]!);
    await quiet();
    expect(texts(chat.view())).toEqual(['안녕']);
    expect(chat.view().composer.pending).toEqual([]);
    expect(count('sendChatMessage')).toBe(1);
  });

  it('남이 같은 clientId를 써도 내 흐린 줄은 바뀌지 않는다', async () => {
    const chat = await openReady();
    backend.on('sendChatMessage', () => new Promise(() => undefined));
    await chat.act((v) => v.actions.write('내 글'));
    await chat.act((v) => v.actions.send());
    await quiet();
    world.say('11', '2', '남의 글', { clientId: clientIds()[0] as string });
    await quiet();
    expect(texts(chat.view())).toEqual(['남의 글', '(내 글)']);
  });

  it("0.3초가 넘으면 '보내는 중'이다", async () => {
    const chat = await openReady();
    backend.on('sendChatMessage', () => new Promise(() => undefined));
    await chat.act((v) => v.actions.write('안녕'));
    await chat.act((v) => v.actions.send());
    expect(chat.view().composer.pending[0]!.slow).toBe(false);
    await pass(300);
    expect(chat.view().composer.pending[0]!.slow).toBe(true);
  });
});

describe('CT6 답을 못 받음과 거절당함', () => {
  const send = async (chat: Awaited<ReturnType<typeof openReady>>, text: string) => {
    await chat.act((v) => v.actions.write(text));
    await chat.act((v) => v.actions.send());
    await quiet();
  };

  it('같은 clientId로 1 · 2 · 4초 뒤 세 번 더 보내고 글을 돌려놓는다. 고치지 않고 다시 보내면 같은 값이다', async () => {
    const chat = await openReady();
    const tries = breakRequests('sendChatMessage', 502, 4);
    await send(chat, '안녕');
    expect(tries()).toBe(1);
    await pass(1000);
    expect(tries()).toBe(2);
    await pass(2000);
    expect(tries()).toBe(3);
    expect(chat.view().composer.draft.text).toBe('');
    await pass(4000);
    expect(tries()).toBe(4);
    expect(chat.view().composer.draft.text).toBe('안녕');
    expect(chat.view().composer.pending).toEqual([]);
    expect(toasts()).toEqual(['보냈는지 확인하지 못했어요. 고치지 않고 다시 보내면 두 번 올라가지 않아요.']);
    const before = chat.view().composer.draft.resend!.clientId;
    await chat.act((v) => v.actions.send());
    await quiet();
    expect(clientIds()).toEqual([before]);
    expect(texts(chat.view())).toEqual(['안녕']);
  });

  it('저장은 됐는데 답만 잃었으면 다시 보내도 한 번만 올라간다', async () => {
    const chat = await openReady();
    let lost = true;
    backend.on('sendChatMessage', ({ channelId, content, clientId }) => {
      const known = world.channel(channelId as string).messages.find((m) => m.clientId === clientId);
      const m = known ?? world.put(channelId as string, '1', content as string, { clientId: clientId as string });
      if (lost) {
        lost = false;
        return new Promise(() => undefined);
      }
      return { ...m, author: { id: '1', nickname: '나', githubLogin: 'me', profileImageUrl: null } };
    });
    await send(chat, '안녕');
    await pass(15_000);
    await pass(1000);
    expect(new Set(clientIds()).size).toBe(1);
    expect(count('sendChatMessage')).toBe(2);
    expect(texts(chat.view())).toEqual(['안녕']);
    expect(toasts()).toEqual([]);
  });

  it('고친 뒤 보내면 새 clientId다', async () => {
    const chat = await openReady();
    breakRequests('sendChatMessage', 'network', 4);
    await send(chat, '안녕');
    await pass(7000);
    const before = chat.view().composer.draft.resend!.clientId;
    await send(chat, '안녕!');
    expect(clientIds()).toHaveLength(1);
    expect(clientIds()[0]).not.toBe(before);
  });

  it('돌려놓은 뒤 그 메시지가 나타나면 그대로인 입력칸을 비운다', async () => {
    const chat = await openReady();
    breakRequests('sendChatMessage', 502, 4);
    await send(chat, '안녕');
    await pass(7000);
    const { clientId } = chat.view().composer.draft.resend!;
    world.say('11', '1', '안녕', { clientId });
    await quiet();
    expect(chat.view().composer.draft.text).toBe('');
    expect(texts(chat.view())).toEqual(['안녕']);
  });

  it('오류 코드로 거절되면 다시 보내지 않고 바로 돌려놓는다', async () => {
    const chat = await openReady();
    backend.on('sendChatMessage', () => {
      throw backendError('INTERNAL_ERROR');
    });
    await send(chat, '안녕');
    await pass(10_000);
    expect(count('sendChatMessage')).toBe(1);
    expect(chat.view().composer.draft.text).toBe('안녕');
  });

  it('다시 보낸 답이 삭제된 메시지면 줄만 없애고 말하지 않는다', async () => {
    const chat = await openReady();
    backend.on('sendChatMessage', ({ channelId, clientId }) => ({ id: messageId(500), channelId, author: null, content: '', createdAt: '2026-10-01T10:00:00', editedAt: null, deleted: true, clientId }));
    await send(chat, '안녕');
    expect(texts(chat.view())).toEqual([]);
    expect(chat.view().composer.draft.text).toBe('');
    expect(toasts()).toEqual([]);
  });

  it('누를 때 오프라인이면 보내지 않고 글을 그대로 둔다', async () => {
    const chat = await openReady();
    setOnline(false);
    await send(chat, '안녕');
    expect(count('sendChatMessage')).toBe(0);
    expect(chat.view().composer.draft.text).toBe('안녕');
    expect(toasts()).toEqual(['인터넷 연결을 확인해 주세요.']);
  });
});

describe('CT7 차례대로 보내기', () => {
  it('첫째가 RATE_LIMITED면 한 번만 부르고 셋이 차례대로 입력칸에 온다', async () => {
    const chat = await openReady();
    let answer: () => void = () => undefined;
    const waiting = new Promise<void>((r) => (answer = r));
    backend.on('sendChatMessage', async () => {
      await waiting;
      throw rateLimited(30);
    });
    for (const t of ['하나', '둘', '셋']) {
      await chat.act((v) => v.actions.write(t));
      await chat.act((v) => v.actions.send());
    }
    await chat.act((v) => v.actions.write('쓰던 글'));
    expect(texts(chat.view())).toEqual(['(하나)', '(둘)', '(셋)']);
    answer();
    await quiet();
    expect(toasts()).toEqual(['메시지를 너무 자주 보냈어요. 잠시 뒤에 다시 보내 주세요.']);
    await pass(10_000);
    expect(count('sendChatMessage')).toBe(1);
    expect(chat.view().composer.draft.text).toBe('하나\n\n둘\n\n셋\n\n쓰던 글');
    expect(chat.view().composer.pending).toEqual([]);
  });

  it('앞의 답이 온 뒤에 다음을 보낸다', async () => {
    const chat = await openReady();
    const answers: (() => void)[] = [];
    backend.on('sendChatMessage', async ({ channelId, content, clientId }) => {
      await new Promise<void>((r) => answers.push(r));
      const m = world.put(channelId as string, '1', content as string, { clientId: clientId as string });
      return { ...m, author: { id: '1', nickname: '나', githubLogin: 'me', profileImageUrl: null } };
    });
    for (const t of ['하나', '둘']) {
      await chat.act((v) => v.actions.write(t));
      await chat.act((v) => v.actions.send());
    }
    await quiet();
    expect(count('sendChatMessage')).toBe(1);
    answers[0]!();
    await settle(() => expect(count('sendChatMessage')).toBe(2));
    answers[1]!();
    await quiet();
    expect(texts(chat.view())).toEqual(['하나', '둘']);
  });

  it('한글 조합 중이면 조합이 끝난 뒤에 돌려놓는다', async () => {
    const chat = await openReady();
    let answer: () => void = () => undefined;
    const waiting = new Promise<void>((r) => (answer = r));
    backend.on('sendChatMessage', async () => {
      await waiting;
      throw backendError('INTERNAL_ERROR');
    });
    await chat.act((v) => v.actions.write('안녕'));
    await chat.act((v) => v.actions.send());
    await chat.act((v) => {
      v.actions.setComposing(true);
      v.actions.write('쓰는 즈');
    });
    answer();
    await quiet();
    expect(chat.view().composer.draft.text).toBe('쓰는 즈');
    await chat.act((v) => v.actions.setComposing(false));
    expect(chat.view().composer.draft.text).toBe('안녕\n\n쓰는 즈');
    expect(chat.view().composer.inserted).toBe('안녕\n\n'.length);
  });
});

describe('떠난 뒤에 끝나면 (49-8 · 49-11)', () => {
  it.each([
    ['다른 채널로', { channel: '12' }],
    ['다른 화면으로', { shown: false }],
  ])('%s 가도 이어서 보내고, 실패하면 그 채널의 쓰던 글로 돌려놓고 말한다', async (_n, to) => {
    const chat = await openReady();
    const tries = breakRequests('sendChatMessage', 'network');
    await chat.act((v) => v.actions.write('안녕'));
    await chat.act((v) => v.actions.send());
    await chat.go(to);
    await pass(7000);
    expect(tries()).toBe(4);
    expect(toasts()).toEqual(["'일반'에 메시지를 보냈는지 확인하지 못했어요. 쓴 글은 그 채널 입력칸에 있어요."]);
    await chat.go({ channel: '11', shown: true });
    await quiet();
    expect(chat.view().composer.draft.text).toBe('안녕');
  });

  it.each([
    ['삭제 소식을 못 받았으면', false],
    ['삭제 소식이 먼저 왔으면', true],
  ])('떠난 채널이 삭제돼 실패하면 그렇게 말하고 쓰던 글을 남기지 않는다 — %s', async (_n, told) => {
    const chat = await openReady();
    let answer: () => void = () => undefined;
    const waiting = new Promise<void>((r) => (answer = r));
    backend.on('sendChatMessage', async () => {
      await waiting;
      throw backendError('NOT_FOUND');
    });
    await chat.act((v) => v.actions.write('안녕'));
    await chat.act((v) => v.actions.send());
    await chat.go({ channel: '12' });
    const gone = world.channels[0]!;
    world.channels = world.channels.slice(1);
    if (told) world.tellChannel('CHANNEL_DELETED', gone);
    await quiet();
    answer();
    await quiet();
    expect(toasts()).toEqual(["'일반' 채널이 삭제돼 메시지를 보내지 못했어요."]);
    expect(chat.view().channels.map((c) => c.id)).toEqual(['12']);
    await chat.go({ channel: '11' });
    expect(chat.view().composer.draft.text).toBe('');
  });

  it('보고 있는 채널이 삭제돼 실패하면 토스트 없이 글을 상자에 쓸 수 있게 둔다', async () => {
    const chat = await openReady();
    world.channels = world.channels.slice(1);
    await chat.act((v) => v.actions.write('안녕'));
    await chat.act((v) => v.actions.send());
    await quiet();
    expect(chat.view().channel!.stage).toBe('deleted');
    expect(chat.view().composer.draft.text).toBe('안녕');
    expect(toasts()).toEqual([]);
  });

  it('채널마다 쓰던 글이 남는다', async () => {
    const chat = await openReady();
    await chat.act((v) => v.actions.write('일반에 쓰던 글'));
    await chat.go({ channel: '12' });
    expect(chat.view().composer.draft.text).toBe('');
    await chat.act((v) => v.actions.write('자유에 쓰던 글'));
    await chat.go({ channel: '11' });
    expect(chat.view().composer.draft.text).toBe('일반에 쓰던 글');
  });
});

describe('CT12 안 읽은 자리', () => {
  it('안 읽은 3개 사이에 내 메시지가 있어도 셋째 남의 메시지 위에 줄을 긋는다', async () => {
    const read = world.put('11', '2', '읽음');
    world.readTo('11', '1', read.id);
    world.put('11', '2', '하나');
    world.put('11', '1', '내 것');
    world.put('11', '3', '둘');
    world.put('11', '2', '셋');
    const chat = await openReady();
    expect(texts(chat.view())).toEqual(['읽음', '---', '하나', '내 것', '둘', '셋']);
    expect(chat.view().channel!.unreadAbove).toBe(0);
    // 읽음으로 바뀐 뒤에도 줄은 그대로다
    expect(chat.view().channels[0]!.unread).toBe(0);
    expect(readUpTo()).toEqual([messageId(5)]);
  });

  it('첫 20개보다 위에 있으면 수를 보이고, 위로 불러오다 나오면 줄로 바뀐다', async () => {
    for (let i = 1; i <= 50; i += 1) world.put('11', '2', `m${i}`);
    world.readTo('11', '1', messageId(25));
    const chat = await openReady();
    expect(chat.view().channel).toMatchObject({ unreadLine: null, unreadAbove: 25, older: 'more' });
    await chat.act((v) => v.actions.loadOlder());
    await quiet();
    expect(chat.view().channel).toMatchObject({ unreadLine: messageId(26), unreadAbove: 0 });
    expect(chat.view().channel!.messages).toHaveLength(40);
    await chat.act((v) => v.actions.loadOlder());
    await quiet();
    expect(chat.view().channel!.older).toBe('end');
    expect(chat.view().channel!.messages).toHaveLength(50);
  });

  it('옛 메시지를 받지 못하면 failed이고 다시 부르면 이어진다', async () => {
    for (let i = 1; i <= 25; i += 1) world.put('11', '1', `m${i}`);
    const chat = await openReady();
    breakRequests('chatMessages', 502, 1);
    await chat.act((v) => v.actions.loadOlder());
    await quiet();
    expect(chat.view().channel!.older).toBe('failed');
    await chat.act((v) => v.actions.loadOlder());
    await quiet();
    expect(chat.view().channel!.older).toBe('end');
  });
});

describe('새 메시지와 읽음 (49-7)', () => {
  it('맨 아래를 보고 있으면 3초에 한 번까지 묶어 읽음을 보낸다', async () => {
    const chat = await openReady();
    const first = world.say('11', '2', '하나');
    await quiet();
    expect(readUpTo()).toEqual([first.id]);
    world.say('11', '2', '둘');
    const last = world.say('11', '2', '셋');
    await quiet();
    expect(count('markChannelRead')).toBe(1);
    await pass(3000);
    expect(readUpTo()).toEqual([first.id, last.id]);
    expect(chat.view().channels[0]!.unread).toBe(0);
  });

  it('위를 읽고 있으면 읽음을 보내지 않고 아래의 새 메시지를 센다', async () => {
    world.put('11', '1', '처음');
    const chat = await openReady();
    await chat.act((v) => v.actions.setAtBottom(false));
    world.say('11', '2', '하나');
    world.say('11', '1', '내가 다른 탭에서');
    world.say('11', '3', '둘');
    await quiet();
    expect(chat.view().channel!.newBelow).toBe(2);
    expect(count('markChannelRead')).toBe(0);
    await chat.act((v) => v.actions.setAtBottom(true));
    await quiet();
    expect(chat.view().channel!.newBelow).toBe(0);
    expect(count('markChannelRead')).toBe(1);
  });

  it('다른 채널의 새 메시지는 그 채널의 수를 올린다. 내 것은 세지 않는다', async () => {
    const chat = await openReady();
    world.say('12', '2', '하나');
    world.say('12', '1', '내가 다른 탭에서');
    await quiet();
    expect(chat.view().channels.map((c) => c.unread)).toEqual([0, 1]);
    expect(chat.view().unreadElsewhere).toBe(1);
  });

  it.each([
    ['숫자', 1],
    ['문자열', '1'],
  ])('소식의 author.id가 %s여도 내 메시지는 내 것이다', async (_n, id) => {
    const chat = await openReady();
    const m = world.put('12', '1', '내 글');
    world.tell(m, 'MESSAGE_CREATED', { author: { id, nickname: '나', githubLogin: 'me' } });
    world.tell({ ...m, id: messageId(700), channelId: '11' }, 'MESSAGE_CREATED', { author: { id, nickname: '나', githubLogin: 'me' } });
    await quiet();
    expect(chat.view().channels.map((c) => c.unread)).toEqual([0, 0]);
    expect(chat.view().timeline.flatMap((i) => (i.kind === 'message' ? [i.mine] : []))).toEqual([true]);
    expect(count('markChannelRead')).toBe(0);
  });

  it('채널을 떠나면 남은 읽음을 바로 보낸다', async () => {
    const chat = await openReady();
    world.say('11', '2', '하나');
    await quiet();
    const last = world.say('11', '2', '둘');
    await chat.go({ channel: '12' });
    expect(readUpTo()).toContain(last.id);
  });

  it('수정과 삭제는 그 줄만 바꾼다', async () => {
    const a = world.put('11', '2', '하나');
    const b = world.put('11', '2', '둘');
    const chat = await openReady();
    world.tell({ ...a, content: '고친 하나', editedAt: '2026-10-01T09:30:00' }, 'MESSAGE_UPDATED');
    world.tellDeleted('11', b.id);
    await quiet();
    expect(texts(chat.view()).filter((t) => t !== '---')).toEqual(['고친 하나']);
  });
});

describe('CT13 숨은 탭', () => {
  it('읽음도 다시 연결도 하지 않는다. 보이면 연결하고 새로 읽어 줄을 그 위로 옮긴다', async () => {
    world.put('11', '1', '처음');
    const chat = await openReady();
    setVisible(false);
    world.say('11', '2', '숨은 동안');
    await quiet();
    expect(count('markChannelRead')).toBe(0);
    expect(texts(chat.view())).toEqual(['처음', '---', '숨은 동안']);
    realtime.drop();
    const attempts = realtime.attempts();
    world.put('11', '3', '끊긴 동안');
    await pass(60_000);
    expect(realtime.attempts()).toBe(attempts);
    expect(chat.view().link).toBe('ok');
    setVisible(true);
    await quiet();
    expect(realtime.attempts()).toBe(attempts + 1);
    expect(texts(chat.view())).toEqual(['처음', '---', '숨은 동안', '끊긴 동안']);
    expect(count('markChannelRead')).toBe(1);
  });

  it('끊긴 채 숨어 있다 돌아와도 그사이 온 첫 메시지 위에 줄을 긋는다', async () => {
    world.put('11', '1', '처음');
    const chat = await openReady();
    setVisible(false);
    realtime.drop();
    world.put('11', '3', '끊긴 동안');
    setVisible(true);
    await quiet();
    expect(texts(chat.view())).toEqual(['처음', '---', '끊긴 동안']);
  });

  it('연결이 살아 있어도 돌아오면 채널 목록을 새로 읽는다. 5초 안이면 건너뛴다', async () => {
    const chat = await openReady();
    const before = count('teamChannels');
    setVisible(false);
    setVisible(true);
    await quiet();
    expect(count('teamChannels')).toBe(before);
    setVisible(false);
    await pass(5000);
    world.put('12', '2', '다른 탭이 모르는 메시지');
    setVisible(true);
    await quiet();
    expect(count('teamChannels')).toBe(before + 1);
    expect(chat.view().channels[1]!.unread).toBe(1);
  });
});

describe('CT14 끊김', () => {
  it('2초에는 말하지 않고 4초에는 알린다. 그동안에도 보낼 수 있다', async () => {
    const chat = await openReady();
    realtime.answer = 'dead';
    realtime.drop();
    await pass(2000);
    expect(chat.view().link).toBe('ok');
    await pass(2000);
    expect(chat.view().link).toBe('lost');
    await chat.act((v) => v.actions.write('끊겨도 보낸다'));
    await chat.act((v) => v.actions.send());
    await quiet();
    expect(texts(chat.view())).toEqual(['끊겨도 보낸다']);
    realtime.answer = 'accept';
    await pass(40_000);
    expect(chat.view().link).toBe('ok');
    expect(realtime.topics()).toEqual(TOPICS);
  });

  it('바로 다시 연결되고, 끊긴 동안 온 메시지를 새로 읽는다', async () => {
    const chat = await openReady();
    world.put('11', '2', '끊긴 동안');
    realtime.drop();
    await pass(100);
    expect(realtime.attempts()).toBe(2);
    expect(texts(chat.view())).toContain('끊긴 동안');
    expect(realtime.tokens).toHaveLength(2);
  });

  it('[다시 연결]은 연결이 안 돼도 목록을 새로 읽는다', async () => {
    const chat = await openReady();
    realtime.answer = 'dead';
    realtime.drop();
    await pass(4000);
    world.put('11', '2', '새 메시지');
    await chat.act((v) => void v.actions.reconnect());
    await quiet();
    expect(chat.view().reconnecting).toBe(false);
    expect(chat.view().link).toBe('lost');
    expect(texts(chat.view())).toContain('새 메시지');
  });

  it('오프라인이면 따로 알리고 시도하지 않다가, 온라인이 되면 바로 연결한다', async () => {
    const chat = await openReady();
    setOnline(false);
    await quiet();
    expect(chat.view().link).toBe('offline');
    const attempts = realtime.attempts();
    await pass(30_000);
    expect(realtime.attempts()).toBe(attempts);
    setOnline(true);
    await quiet();
    expect(chat.view().link).toBe('ok');
    expect(realtime.live()).toBe(1);
  });

  it('하트비트가 끊기면 닫힘을 기다리지 않고 다시 연결한다', async () => {
    await openReady();
    await pass(60_000);
    expect(realtime.attempts()).toBe(1);
    realtime.heartbeats = false;
    await pass(80_000);
    expect(realtime.attempts()).toBe(2);
  });

  it('위를 읽는 중이면 가진 메시지가 나올 때까지 이어 읽는다', async () => {
    world.put('11', '1', '처음');
    const chat = await openReady();
    await chat.act((v) => v.actions.setAtBottom(false));
    for (let i = 1; i <= 50; i += 1) world.put('11', '2', `m${i}`);
    realtime.drop();
    await pass(100);
    expect(chat.view().channel!.messages).toHaveLength(51);
    expect(chat.view().channel).toMatchObject({ jump: 0, newBelow: 50 });
  });

  it('100개를 읽어도 이어지지 않으면 새것으로 바꾸고 맨 아래로 간다', async () => {
    world.put('11', '1', '처음');
    const chat = await openReady();
    await chat.act((v) => v.actions.setAtBottom(false));
    const before = count('chatMessages');
    for (let i = 1; i <= 150; i += 1) world.put('11', '2', `m${i}`);
    realtime.drop();
    await pass(100);
    expect(count('chatMessages')).toBe(before + 5);
    expect(chat.view().channel!.messages).toHaveLength(100);
    expect(chat.view().channel).toMatchObject({ jump: 1, older: 'more', newBelow: 0 });
  });
});

describe('CT15 거절당한 연결', () => {
  it.each([
    ['1008', () => realtime.drop(1008)],
    [
      'ERROR 프레임',
      () => {
        realtime.answer = 'refuse';
        realtime.drop();
      },
    ],
  ])('%s: me는 이용 중이고 teamChannels가 FORBIDDEN이면 팀을 떠난 것이다. 다시 구독하지 않는다', async (_n, refuse) => {
    world.put('11', '2', '비밀');
    const chat = await openReady();
    await chat.act((v) => v.actions.write('쓰던 글'));
    world.memberIds = ['2'];
    refuse();
    await pass(1500);
    realtime.answer = 'accept';
    const from = realtime.log.length;
    await pass(5000);
    const v = chat.view();
    expect(v.stage).toBe('left');
    expect(v.channels).toEqual([]);
    expect(texts(v)).toEqual([]);
    expect(v.channel!.name).toBe('');
    expect(v.composer.draft.text).toBe('쓰던 글');
    // 팀을 떠나도 내 알림은 계속 듣는다
    await pass(60_000);
    expect(realtime.topics()).toEqual([QUEUE]);
    expect(realtime.log.slice(from).filter((l) => l.startsWith('SUBSCRIBE /topic'))).toEqual([]);
  });

  it('아직 팀원이면 채널 목록을 맞춘 뒤 다시 연결한다', async () => {
    const chat = await openReady();
    world.channels = world.channels.filter((c) => c.id !== '12');
    const asked = count('me');
    realtime.drop(1008);
    await pass(100);
    expect(count('me')).toBe(asked + 1);
    expect(realtime.topics()).toEqual(TOPICS.slice(0, 3));
    expect(chat.view().stage).toBe('ready');
  });

  it('묻지 못했으면 다음 차례에 다시 묻는다', async () => {
    const chat = await openReady();
    const asked = count('teamChannels');
    const failed = breakRequests('teamChannels', 502, 1);
    realtime.drop(1008);
    await pass(500);
    expect(failed()).toBe(1);
    expect(realtime.live()).toBe(0);
    await pass(3000);
    expect(count('teamChannels')).toBeGreaterThan(asked);
    expect(realtime.live()).toBe(1);
    expect(chat.view().link).toBe('ok');
  });

  it('어느 요청이든 FORBIDDEN이면 확인한 뒤 팀을 떠난 화면이다', async () => {
    const chat = await openReady();
    world.memberIds = ['2'];
    await chat.act((v) => v.actions.write('안녕'));
    await chat.act((v) => v.actions.send());
    await quiet();
    expect(chat.view().stage).toBe('left');
    expect(chat.view().composer.draft.text).toBe('안녕');
    expect(toasts()).toEqual([]);
  });
});

describe('CT19 답글 소식', () => {
  it('목록에도 채널의 안 읽은 수에도 들어가지 않고 원래 메시지의 답글 수만 바뀐다', async () => {
    const root = world.put('11', '1', '처음');
    const chat = await openReady();
    const reply = world.reply(root, '2', '답글');
    world.tell(reply, 'MESSAGE_UPDATED');
    world.tellDeleted('11', reply.id, root.id);
    await quiet();
    expect(texts(chat.view())).toEqual(['처음']);
    expect(chat.view().channel!.messages[0]).toMatchObject({ replyCount: 1, lastReplyAt: reply.createdAt });
    expect(chat.view().channels.map((c) => c.unread)).toEqual([0, 0]);
  });
});

describe('채널 알림 끄기 (49-17)', () => {
  it('CN6 껐다가 켠다. 꺼도 안 읽은 수는 그대로 는다', async () => {
    const chat = await openReady();
    expect(chat.view().channels.map((c) => c.muted)).toEqual([false, false]);
    expect(await chat.run((v) => v.actions.setMuted('12', true))).toBe('saved');
    expect(chat.view().channels.map((c) => c.muted)).toEqual([false, true]);
    world.say('12', '2', '조용히');
    await quiet();
    expect(chat.view().channels.map((c) => c.unread)).toEqual([0, 1]);
    await chat.run((v) => v.actions.setMuted('12', false));
    expect(chat.view().channels[1]).toEqual({ id: '12', name: '자유', unread: 1, muted: false });
  });

  it('이미 삭제된 채널이면 목록에서 빼고 알린다', async () => {
    const chat = await openReady();
    world.channels = world.channels.filter((c) => c.id !== '12');
    expect(await chat.run((v) => v.actions.setMuted('12', true))).toBe('gone');
    expect(chat.view().channels.map((c) => c.id)).toEqual(['11']);
  });
});

describe('CT21 팀 바꾸기와 StrictMode', () => {
  it('앞 팀의 구독을 모두 푼 뒤에 새 팀을 묻고 구독한다', async () => {
    const chat = await openReady();
    const asked: string[] = [];
    backend.on('teamChannels', ({ teamId }) => {
      asked.push(`${teamId as string}:${realtime.topics().length}`);
      return [{ id: '21', name: '둘째 팀', unreadCount: 0 }];
    });
    backend.on('chatMessages', { items: [], nextCursor: null });
    const before = realtime.log.length;
    await chat.go({ team: '2', channel: '21' });
    await settle(() => expect(chat.view().channel?.stage).toBe('ready'));
    const log = realtime.log.slice(before);
    expect(asked[0]).toBe('2:1');
    expect(log).toEqual([...CHAT_TOPICS.map((t) => `UNSUBSCRIBE ${t}`), 'SUBSCRIBE /topic/teams/2/channels', 'SUBSCRIBE /topic/channels/21']);
    expect(realtime.topics()).toEqual([QUEUE, '/topic/teams/2/channels', '/topic/channels/21']);
  });

  it('effect가 두 번 돌아도 연결 하나에 주소마다 한 번만 구독한다', async () => {
    await openReady();
    expect(realtime.live()).toBe(1);
    expect(realtime.log.filter((l) => l.startsWith('SUBSCRIBE'))).toEqual(TOPICS.map((t) => `SUBSCRIBE ${t}`));
  });

  it('채널을 바꿔도 연결과 구독은 그대로고, 본 채널은 가진 메시지를 바로 그린다', async () => {
    world.put('11', '1', '일반의 글');
    const chat = await openReady();
    const log = [...realtime.log];
    await chat.go({ channel: '12' });
    act(() => undefined);
    backend.on('chatMessages', () => new Promise(() => undefined));
    await chat.go({ channel: '11' });
    expect(chat.view().channel!.stage).toBe('ready');
    expect(texts(chat.view())).toEqual(['일반의 글']);
    expect(realtime.log).toEqual(log);
  });

  it('화면을 떠나면 채팅의 구독만 풀고 연결은 둔다', async () => {
    const chat = await openReady();
    await chat.go({ shown: false });
    await pass(60_000);
    expect(realtime.topics()).toEqual([QUEUE]);
    expect(realtime.attempts()).toBe(1);
  });
});

describe('로그인한 회원 (43-14 · 49-11)', () => {
  it('쓰던 글이 있는데 저장소의 토큰이 다른 회원 것으로 바뀌면 그 토큰으로 연결하지도 묻지도 않는다. 돌아오면 잇는다', async () => {
    world.put('11', '1', '보이던 대화');
    const chat = await openReady();
    await chat.act((v) => v.actions.write('쓰던 글'));
    window.localStorage.setItem('glog.token', 'test.plain');
    realtime.drop();
    await pass(5000);
    expect(realtime.tokens).toEqual(['Bearer test.member']);
    expect(realtime.live()).toBe(0);
    expect(backend.calls('teamChannels').every((c) => c.auth === 'Bearer test.member')).toBe(true);
    expect(chat.view().link).toBe('ok');
    expect(texts(chat.view())).toEqual(['보이던 대화']);
    expect(chat.view().composer.draft.text).toBe('쓰던 글');
    const asked = count('teamChannels') + count('chatMessages');
    await pass(60_000);
    expect(count('teamChannels') + count('chatMessages')).toBe(asked);

    window.localStorage.setItem('glog.token', 'test.member');
    world.put('11', '2', '그사이 온 글');
    setVisible(false);
    setVisible(true);
    await settle(() => expect(realtime.live()).toBe(1));
    await quiet();
    expect(realtime.tokens).toEqual(['Bearer test.member', 'Bearer test.member']);
    expect(texts(chat.view())).toContain('그사이 온 글');
    expect(chat.view().composer.draft.text).toBe('쓰던 글');
  });

  it('쓰던 글이 없으면 새 회원의 화면이 되고, 앞 회원이 쓰던 글은 남지 않는다', async () => {
    const chat = await openReady();
    await chat.act((v) => v.actions.write('앞 회원의 글'));
    await chat.go({ channel: '12' });
    window.localStorage.setItem('glog.token', 'test.plain');
    realtime.drop();
    await settle(() => expect(realtime.tokens).toContain('Bearer test.plain'));
    await quiet();
    await chat.go({ channel: '11' });
    expect(chat.view().composer.draft.text).toBe('');
  });
});

describe('메시지 수정 · 삭제 (49-9)', () => {
  it('같은 글이면 서버를 부르지 않고, 고치면 그 줄이 바뀐다', async () => {
    world.put('11', '1', '처음');
    const chat = await openReady();
    const target = () => chat.view().channel!.messages[0]!;
    expect(await chat.run((v) => v.actions.edit(target(), ' 처음 '))).toBe('unchanged');
    expect(count('editChatMessage')).toBe(0);
    expect(await chat.run((v) => v.actions.edit(target(), '고침'))).toBe('saved');
    expect(texts(chat.view())).toEqual(['고침']);
  });

  it('이미 삭제된 메시지면 목록에서 빼고 고치던 글을 입력칸으로 옮긴다', async () => {
    const m = world.put('11', '1', '처음');
    const chat = await openReady();
    world.channel('11').messages = [];
    const target = chat.view().channel!.messages[0]!;
    expect(target.id).toBe(m.id);
    expect(await chat.run((v) => v.actions.edit(target, '고치던 글'))).toBe('gone');
    expect(texts(chat.view())).toEqual([]);
    expect(chat.view().composer.draft.text).toBe('고치던 글');
    expect(await chat.run((v) => v.actions.remove(target))).toBe('gone');
  });
});

describe('채널 (49-10 · 49-12)', () => {
  it('보고 있는 채널이 삭제되면 deleted이고 쓰던 글은 떠날 때까지 둔다', async () => {
    const chat = await openReady();
    await chat.act((v) => v.actions.write('쓰던 글'));
    const gone = world.channels[0]!;
    world.channels = world.channels.slice(1);
    world.tellChannel('CHANNEL_DELETED', gone);
    await quiet();
    expect(chat.view().channel!.stage).toBe('deleted');
    expect(chat.view().channels.map((c) => c.id)).toEqual(['12']);
    expect(chat.view().composer.draft.text).toBe('쓰던 글');
    expect(realtime.topics()).toEqual([QUEUE, CHAT_TOPICS[0], CHAT_TOPICS[2]]);
    await chat.go({ channel: '12' });
    await chat.go({ channel: '11' });
    expect(chat.view().composer.draft.text).toBe('');
  });

  it('만들기 · 이름 바꾸기 · 삭제가 목록과 구독에 바로 보인다', async () => {
    const chat = await openReady();
    const made = (await chat.run((v) => v.actions.createChannel('새 채널'))).id;
    expect(chat.view().channels.map((c) => c.name)).toEqual(['일반', '자유', '새 채널']);
    expect(realtime.topics()).toContain(`/topic/channels/${made}`);
    expect(await chat.run((v) => v.actions.renameChannel('11', '공지'))).toBe('saved');
    expect(chat.view().channel!.name).toBe('공지');
    expect(await chat.run((v) => v.actions.deleteChannel('11'))).toBe('deleted');
    expect(chat.view().channel!.stage).not.toBe('deleted');
    expect(chat.view().channels.map((c) => c.id)).toEqual(['12', made]);
  });

  it('이름이 겹치면 코드로 알린다', async () => {
    const chat = await openReady();
    await expect(chat.run((v) => v.actions.createChannel('자유'))).rejects.toMatchObject({ code: 'CHAT_CHANNEL_NAME_DUPLICATE' });
  });

  it('마지막에 본 채널을 회원 · 팀마다 기억한다', async () => {
    const chat = await openReady({ channel: '12' });
    await chat.go({ channel: null });
    expect(chat.view().defaultChannelId).toBe('12');
    expect(window.localStorage.getItem('glog.chat.last.1.1')).toBe('12');
  });
});
