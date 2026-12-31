/** 채팅 브리지 — 보내기의 '답을 못 받음'과 '거절당함'을 가르는 길(흐름문구 49-8 · 49-13), 답글과 앞뒤로 이어 읽기(49-15 · 49-19) */
import { http, HttpResponse } from 'msw';
import { backend, backendError } from '@/test/backend';
import { chatWorld, serveChat } from '@/test/fixtures/chat';
import { server } from '@/test/server';
import { BackendUnreachable } from './backend';
import { isBridged, runBridged } from './operations';

const AUTH = 'Bearer test.member';
const SEND = { channelId: '11', content: '안녕', clientId: 'k' };
const answer = (make: () => Response) => server.use(http.post('*/__backend/graphql', make));
const codeOf = async (op: string, vars: Record<string, unknown>) => {
  const r = (await runBridged(op, vars, AUTH)) as { errors?: { extensions?: { code?: string } }[] };
  return r.errors?.[0]?.extensions?.code;
};

describe('메시지 보내기', () => {
  it.each([
    ['HTML 502', () => new HttpResponse('<html></html>', { status: 502 })],
    ['GraphQL이 아닌 JSON 500', () => HttpResponse.json({ status: 500, error: 'Internal Server Error' }, { status: 500 })],
  ])('%s는 NO_ANSWER다', async (_n, make) => {
    answer(make);
    expect(await codeOf('ChatSendMessage', SEND)).toBe('NO_ANSWER');
  });

  it('연결 끊김은 네트워크 오류로 던진다', async () => {
    answer(() => HttpResponse.error());
    await expect(runBridged('ChatSendMessage', SEND, AUTH)).rejects.toBeInstanceOf(BackendUnreachable);
  });

  it('서버의 오류 코드와 413은 거절이다', async () => {
    backend.on('sendChatMessage', () => {
      throw backendError('INTERNAL_ERROR');
    });
    expect(await codeOf('ChatSendMessage', SEND)).toBe('INTERNAL_ERROR');
    answer(() => new HttpResponse(null, { status: 413 }));
    expect(await codeOf('ChatSendMessage', SEND)).toBe('VALIDATION_FAILED');
  });
});

it('팀마다 안 읽은 수를 한 요청으로 받는다', async () => {
  backend.on('myTeams', [{ id: '1', name: 'A팀', imageUrl: null, unreadChatCount: 3 }]);
  expect(await runBridged('ChatTeamUnreadQuery', {}, AUTH)).toEqual({ data: { myTeams: [{ __typename: 'Team', id: '1', name: 'A팀', imageUrl: null, unreadChatCount: 3 }] } });
  expect(backend.calls()).toHaveLength(1);
});

it('부를 팀원은 커서를 끝까지 따라가 한 목록으로 받는다', async () => {
  const person = (n: number) => ({ id: String(n), nickname: `회원${n}`, githubLogin: `m${n}`, profileImageUrl: null });
  backend.on('teamMembers', ({ after }) => (after ? { items: [person(21)], nextCursor: null } : { items: Array.from({ length: 20 }, (_, i) => person(i + 1)), nextCursor: 'c20' }));
  const r = (await runBridged('ChatTeamMembersQuery', { teamId: '1' }, AUTH)) as { data: { team: { members: { member: { id: string } }[] } } };
  expect(r.data.team.members.map((m) => m.member.id)).toEqual(Array.from({ length: 21 }, (_, i) => String(i + 1)));
  expect(backend.calls().map((c) => c.args.after ?? null)).toEqual([null, 'c20']);
});

describe('답글과 앞뒤로 이어 읽기', () => {
  type Page = { items: { id: string; content: string; parentId: string | null; replyCount: number; mentions: { githubLogin: string }[]; mentionAll: boolean }[]; nextCursor: string | null; prevCursor: string | null };
  const read = async (op: string, vars: Record<string, unknown>) => {
    const r = (await runBridged(op, vars, AUTH)) as { data: Record<string, Page> };
    return Object.values(r.data)[0]!;
  };
  const contents = (p: Page) => p.items.map((m) => m.content);
  const world = () => {
    const w = chatWorld();
    serveChat(w);
    return w;
  };

  it('채널은 최신순이고 around의 앞뒤로 이어 읽는다', async () => {
    const w = world();
    const all = Array.from({ length: 45 }, (_, i) => w.put('11', '2', String(i + 1)));
    const middle = await read('ChatMessagesQuery', { channelId: '11', around: all[19]!.id });
    expect(contents(middle)).toEqual(Array.from({ length: 20 }, (_, i) => String(30 - i)));
    const newer = await read('ChatMessagesQuery', { channelId: '11', before: middle.prevCursor });
    expect([contents(newer)[0], contents(newer).at(-1), newer.prevCursor]).toEqual(['45', '31', null]);
    const older = await read('ChatMessagesQuery', { channelId: '11', after: middle.nextCursor });
    expect([contents(older)[0], contents(older).at(-1), older.nextCursor]).toEqual(['10', '1', null]);
  });

  it('답글은 오래된 순이고 채널 목록에는 답글 수만 있다', async () => {
    const w = world();
    const root = w.put('11', '1', '처음');
    for (let i = 1; i <= 21; i += 1) w.put('11', '2', `답글 ${i}`, { parentId: root.id });
    const first = await read('ChatThreadQuery', { messageId: root.id });
    expect([contents(first)[0], contents(first).at(-1), first.prevCursor]).toEqual(['답글 1', '답글 20', null]);
    expect(contents(await read('ChatThreadQuery', { messageId: root.id, after: first.nextCursor }))).toEqual(['답글 21']);
    const channel = await read('ChatMessagesQuery', { channelId: '11' });
    expect(channel.items.map((m) => [m.content, m.replyCount])).toEqual([['처음', 21]]);
  });

  it('메시지 하나 — 답글이 남은 삭제 메시지는 삭제된 자리로, 없는 것은 NOT_FOUND', async () => {
    const w = world();
    const root = w.put('11', '1', '처음');
    w.put('11', '2', '답글', { parentId: root.id });
    await runBridged('ChatDeleteMessage', { messageId: root.id }, AUTH);
    expect(await runBridged('ChatMessageQuery', { id: root.id }, AUTH)).toMatchObject({ data: { chatMessage: { deleted: true, content: '', author: null, replyCount: 1 } } });
    expect(await codeOf('ChatMessageQuery', { id: 'f'.repeat(24) })).toBe('NOT_FOUND');
  });

  it('답글을 보내면 원래 메시지와 부른 사람이 함께 온다', async () => {
    const w = world();
    const root = w.put('11', '2', '처음');
    expect(await runBridged('ChatSendMessage', { ...SEND, content: '@Chulsoo-Kim @전체 봐 주세요', parentId: root.id }, AUTH)).toMatchObject({
      data: { sendChatMessage: { parentId: root.id, mentions: [{ __typename: 'TeamPerson', id: '2', githubLogin: 'chulsoo-kim' }], mentionAll: true } },
    });
  });

  it('CN1 채널을 읽으면 보통 메시지만, 스레드를 읽으면 답글만 읽음이다. 나를 부른 것은 남는다', async () => {
    const w = world();
    const root = w.put('11', '1', '처음');
    const plain = w.say('11', '2', '보통');
    w.say('11', '2', '@handong-gwan 여기요');
    const reply = w.reply(root, '2', '답글');
    w.reply(root, '2', '@all 답글');
    const left = () => w.notifications.filter((n) => n.memberId === '1' && !n.read).map((n) => n.type);
    expect(left()).toEqual(['CHANNEL_MESSAGE', 'MENTION', 'THREAD_REPLY', 'MENTION']);
    await runBridged('ChatMarkRead', { channelId: '11', messageId: plain.id }, AUTH);
    expect(left()).toEqual(['MENTION', 'THREAD_REPLY', 'MENTION']);
    expect(await runBridged('ChatMarkThreadRead', { messageId: root.id, replyId: reply.id }, AUTH)).toEqual({ data: { markChatThreadRead: 2 } });
    expect(left()).toEqual(['MENTION', 'MENTION']);
  });

  it('알림을 끈 채널은 나를 부른 것만 알린다', async () => {
    const w = world();
    expect(await runBridged('ChatSetMuted', { channelId: '11', muted: true }, AUTH)).toEqual({ data: { setChannelMuted: { __typename: 'ChatChannel', id: '11', name: '일반', unreadCount: 0, muted: true } } });
    w.say('11', '2', '보통');
    w.say('11', '2', '@전체 모여요');
    expect(w.notifications.filter((n) => n.memberId === '1').map((n) => n.type)).toEqual(['MENTION']);
  });
});

it('3단계 연산은 아직 등록하지 않았다', () => {
  expect(isBridged('ChatCreateAttachmentUpload')).toBe(false);
});
