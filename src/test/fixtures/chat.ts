/**
 * 팀 채팅 가짜 백엔드 (chat.graphqls 1단계). 응답은 백엔드 스키마 모양이고 늘 world를 그때그때 읽는다.
 * 쓰기는 백엔드처럼 실시간 소식도 낸다(ChatRealtimePublisher). 소식의 author.id는 숫자이고 null 필드는 빠진다.
 *
 *   const world = chatWorld();          // 1번 팀: member(1, 팀장) · plain(2) · 이영희(3), 채널 '일반'(11) · '자유'(12)
 *   serveChat(world);
 *   world.say('11', '2', '안녕하세요');  // 2번 회원이 다른 기기에서 보냄 — 저장하고 소식을 낸다
 */
import { backend, backendError, type BackendCtx } from '@/test/backend';
import { realtime } from '@/test/realtime';
import { PEOPLE } from './teams';

export type MessageFx = { id: string; channelId: string; authorId: string | null; content: string; createdAt: string; editedAt: string | null; deleted: boolean; clientId: string | null };
export type ChannelFx = { id: string; name: string; messages: MessageFx[]; /** 회원 id → 마지막으로 읽은 메시지 */ readBy: Record<string, string> };

export const TEAM = '1';
const PAGE = 20;
const topicOf = (channelId: string) => `/topic/channels/${channelId}`;
const teamTopic = `/topic/teams/${TEAM}/channels`;

/** 만든 차례대로 커지는 24자리 id (Mongo ObjectId 꼴) */
export const messageId = (n: number) => n.toString(16).padStart(24, '0');

const compact = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null));

export function chatWorld() {
  let serial = 0;
  const world = {
    memberIds: ['1', '2', '3'],
    leaderId: '1',
    /** false면 저장은 하지만 소식을 내지 않는다 */
    broadcast: true,
    channels: [
      { id: '11', name: '일반', messages: [], readBy: {} },
      { id: '12', name: '자유', messages: [], readBy: {} },
    ] as ChannelFx[],

    channel(id: string): ChannelFx {
      const c = world.channels.find((x) => x.id === id);
      if (!c) throw backendError('NOT_FOUND');
      return c;
    },
    /** 소식 없이 저장만 한다 — 처음부터 있던 메시지, 끊긴 동안 온 메시지 */
    put(channelId: string, authorId: string, content: string, o: Partial<MessageFx> = {}): MessageFx {
      serial += 1;
      // 서버 시각은 오프셋 없는 KST다. 기본은 9시부터 1초 간격
      const at = new Date(Date.UTC(2026, 9, 1, 9, 0, serial)).toISOString().slice(0, 19);
      const m: MessageFx = { id: messageId(serial), channelId, authorId, content, createdAt: at, editedAt: null, deleted: false, clientId: null, ...o };
      world.channel(channelId).messages.push(m);
      return m;
    },
    /** 다른 기기에서 보냄 — 저장하고 소식을 낸다 */
    say(channelId: string, authorId: string, content: string, o: Partial<MessageFx> = {}): MessageFx {
      const m = world.put(channelId, authorId, content, o);
      world.tell(m);
      return m;
    },
    tell(m: MessageFx, type = 'MESSAGE_CREATED', extra: Record<string, unknown> = {}) {
      return realtime.emit(topicOf(m.channelId), { type, channelId: m.channelId, message: compact({ ...eventMessage(m), ...extra }) });
    },
    tellDeleted(channelId: string, id: string) {
      realtime.emit(topicOf(channelId), { type: 'MESSAGE_DELETED', channelId, messageId: id });
    },
    tellChannel(type: 'CHANNEL_CREATED' | 'CHANNEL_RENAMED' | 'CHANNEL_DELETED', c: { id: string; name: string }) {
      realtime.emit(teamTopic, compact({ type, teamId: TEAM, channelId: c.id, name: type === 'CHANNEL_DELETED' ? null : c.name }));
    },
    /** 여기까지 읽은 것으로 한다 */
    readTo(channelId: string, memberId: string, id: string) {
      world.channel(channelId).readBy[memberId] = id;
    },
  };
  return world;
}
export type ChatWorld = ReturnType<typeof chatWorld>;

const personOf = (id: string) => {
  const { nickname, githubLogin, profileImageUrl } = PEOPLE[id]!;
  return { nickname, githubLogin, profileImageUrl };
};
export const gqlMessage = (m: MessageFx) => ({
  id: m.id,
  channelId: m.channelId,
  author: m.authorId && { id: m.authorId, ...personOf(m.authorId) },
  content: m.content,
  createdAt: m.createdAt,
  editedAt: m.editedAt,
  deleted: m.deleted,
  clientId: m.clientId,
});
const eventMessage = (m: MessageFx) => ({ ...gqlMessage(m), author: m.authorId ? compact({ id: Number(m.authorId), ...personOf(m.authorId) }) : null });

const unreadOf = (c: ChannelFx, me: string) => c.messages.filter((m) => m.id > (c.readBy[me] ?? '') && m.authorId !== me && !m.deleted).length;

export function serveChat(world: ChatWorld) {
  const meOf = (ctx: BackendCtx) => {
    if (!ctx.viewer) throw backendError('UNAUTHENTICATED');
    if (ctx.viewer.status !== 'ACTIVE') throw backendError('ACCOUNT_SUSPENDED');
    if (!world.memberIds.includes(ctx.viewer.id)) throw backendError('FORBIDDEN');
    return ctx.viewer.id;
  };
  const leaderOf = (ctx: BackendCtx) => {
    if (meOf(ctx) !== world.leaderId) throw backendError('FORBIDDEN');
  };
  const gqlChannel = (c: ChannelFx, me: string) => ({ id: c.id, name: c.name, unreadCount: unreadOf(c, me) });
  const own = (id: unknown, me: string) => {
    const m = world.channels.flatMap((c) => c.messages).find((x) => x.id === id);
    if (!m) throw backendError('NOT_FOUND');
    if (m.authorId !== me) throw backendError('FORBIDDEN');
    return m;
  };

  backend.on('teamChannels', ({ teamId }, ctx) => {
    const me = meOf(ctx);
    if (teamId !== TEAM) throw backendError('NOT_FOUND');
    return world.channels.map((c) => gqlChannel(c, me));
  });
  backend.on('chatMessages', ({ channelId, after }, ctx) => {
    meOf(ctx);
    const all = [...world.channel(channelId as string).messages].reverse().filter((m) => !after || m.id < (after as string));
    const items = all.slice(0, PAGE);
    return { items: items.map(gqlMessage), nextCursor: all.length > PAGE ? items[items.length - 1]!.id : null };
  });
  backend.on('sendChatMessage', ({ channelId, content, clientId }, ctx) => {
    const me = meOf(ctx);
    const known = world.channel(channelId as string).messages.find((m) => m.clientId === clientId && m.authorId === me);
    if (known) return gqlMessage(known);
    const m = world.put(channelId as string, me, content as string, { clientId: clientId as string });
    if (world.broadcast) world.tell(m);
    return gqlMessage(m);
  });
  backend.on('editChatMessage', ({ messageId: id, content }, ctx) => {
    const m = own(id, meOf(ctx));
    Object.assign(m, { content, editedAt: '2026-10-01T10:00:00' });
    if (world.broadcast) world.tell(m, 'MESSAGE_UPDATED');
    return gqlMessage(m);
  });
  backend.on('deleteChatMessage', ({ messageId: id }, ctx) => {
    const m = own(id, meOf(ctx));
    const c = world.channel(m.channelId);
    c.messages = c.messages.filter((x) => x !== m);
    if (world.broadcast) world.tellDeleted(c.id, m.id);
    return true;
  });
  backend.on('markChannelRead', ({ channelId, messageId: id }, ctx) => {
    const me = meOf(ctx);
    const c = world.channel(channelId as string);
    if ((id as string) > (c.readBy[me] ?? '')) c.readBy[me] = id as string;
    return gqlChannel(c, me);
  });
  backend.on('createChatChannel', ({ name }, ctx) => {
    leaderOf(ctx);
    if (world.channels.some((c) => c.name.toLowerCase() === (name as string).toLowerCase())) throw backendError('CHAT_CHANNEL_NAME_DUPLICATE');
    const c: ChannelFx = { id: String(11 + world.channels.length + 10), name: name as string, messages: [], readBy: {} };
    world.channels.push(c);
    if (world.broadcast) world.tellChannel('CHANNEL_CREATED', c);
    return gqlChannel(c, world.leaderId);
  });
  backend.on('renameChatChannel', ({ channelId, name }, ctx) => {
    leaderOf(ctx);
    const c = world.channel(channelId as string);
    if (world.channels.some((x) => x !== c && x.name.toLowerCase() === (name as string).toLowerCase())) throw backendError('CHAT_CHANNEL_NAME_DUPLICATE');
    c.name = name as string;
    if (world.broadcast) world.tellChannel('CHANNEL_RENAMED', c);
    return gqlChannel(c, world.leaderId);
  });
  backend.on('deleteChatChannel', ({ channelId }, ctx) => {
    leaderOf(ctx);
    const c = world.channel(channelId as string);
    world.channels = world.channels.filter((x) => x !== c);
    if (world.broadcast) world.tellChannel('CHANNEL_DELETED', c);
    return true;
  });
}
