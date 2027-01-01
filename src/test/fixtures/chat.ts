/**
 * 팀 채팅과 알림의 가짜 백엔드 (chat.graphqls · notification.graphqls). 응답은 백엔드 스키마 모양이고 늘 world를 그때그때 읽는다.
 * 쓰기는 백엔드처럼 실시간 소식도 낸다(ChatRealtimePublisher). 채널 소식의 겉에서는 null 필드가 빠진다.
 * 새 메시지는 받는 사람을 골라 알림도 만든다(NotificationTargets). put은 메시지만 저장하고 알림은 만들지 않는다.
 *
 *   const world = chatWorld();          // 1번 팀: member(1, 팀장) · plain(2) · 이영희(3), 채널 '일반'(11) · '자유'(12)
 *   serveChat(world);
 *   world.say('11', '2', '안녕하세요');  // 2번 회원이 다른 기기에서 보냄 — 저장하고 소식과 알림을 낸다
 *   world.reply(root, '2', '답글');      // root에 답글 — 저장하고 답글 소식 · THREAD_UPDATED · 알림을 낸다
 *   world.say('11', '2', '@전체 모여요'); // 본문의 @아이디 · @전체 · @all은 백엔드처럼 찾는다
 *   world.say('11', '2', '', { attachments: [fileFx('회의록.pdf')] }); // 파일이 있는 메시지
 *   world.issue('11', { repo: 'dongari/web', issueNumber: 3, issueUrl: null }, '…'); // 이슈 소식
 * 올린 첨부는 저장소에 있어야 보낼 수 있다(stored). test/chatStorage.ts의 installChatStorage(world)가 PUT을 받으면 넣는다.
 */
import { backend, backendError, type BackendCtx } from '@/test/backend';
import { realtime } from '@/test/realtime';
import { PEOPLE } from './teams';

export type AttachmentFx = { id: string; kind: 'IMAGE' | 'FILE'; name: string; size: number };
export type BotFx = { repo: string; issueNumber: number | null; issueUrl: string | null };
export type MessageFx = {
  id: string;
  channelId: string;
  /** 답글이면 최상위 메시지 id */
  parentId: string | null;
  authorId: string | null;
  /** 이슈 소식이면 있다. 쓴 사람이 없다 */
  bot: BotFx | null;
  attachments: AttachmentFx[];
  content: string;
  mentionIds: string[];
  mentionAll: boolean;
  createdAt: string;
  editedAt: string | null;
  deleted: boolean;
  clientId: string | null;
};
/** messages에는 답글도 함께 있다(parentId) */
export type ChannelFx = { id: string; name: string; messages: MessageFx[]; /** 회원 id → 마지막으로 읽은 메시지 */ readBy: Record<string, string>; /** 알림을 끈 회원 */ mutedBy: string[] };
export type NotificationTypeFx = 'CHANNEL_MESSAGE' | 'MENTION' | 'THREAD_REPLY' | 'BOT' | 'TEAM_LEADER_ASSIGNED';
/** 알림 한 건. 팀 이름 · 채널 이름 · 보낸 사람은 읽을 때 붙인다 */
export type NotificationFx = {
  id: string;
  memberId: string;
  type: NotificationTypeFx;
  accessible: boolean;
  channelId: string | null;
  messageId: string | null;
  parentId: string | null;
  actorId: string | null;
  preview: string | null;
  createdAt: string;
  read: boolean;
};

export const TEAM = '1';
export const TEAM_NAME = '사이드 프로젝트 A팀';
const PAGE = 20;
const topicOf = (channelId: string) => `/topic/channels/${channelId}`;
const teamTopic = `/topic/teams/${TEAM}/channels`;

/** 만든 차례대로 커지는 24자리 id (Mongo ObjectId 꼴) */
export const messageId = (n: number) => n.toString(16).padStart(24, '0');

/** 저장소의 출처. 실제 S3는 부르지 않는다 */
export const CHAT_STORAGE = 'https://jandilog-chat-a5be93.s3.ap-northeast-2.amazonaws.com';
let attachmentSerial = 0;
let signed = 0;
/** 이미 올라간 첨부 하나 */
export const fileFx = (name: string, o: Partial<AttachmentFx> = {}): AttachmentFx => {
  attachmentSerial += 1;
  return { id: messageId(0xf0000 + attachmentSerial), kind: /\.(png|jpe?g|gif|webp)$/i.test(name) ? 'IMAGE' : 'FILE', name, size: 820 * 1024, ...o };
};
/** 주소는 읽을 때마다 새로 서명한다. 사진은 보는 것과 내려받는 것이 다르고, 파일은 같다 */
const gqlAttachment = (a: AttachmentFx) => {
  signed += 1;
  const downloadUrl = `${CHAT_STORAGE}/chat/${a.id}?response-content-disposition=attachment&X-Amz-Signature=${signed}`;
  return { id: a.id, kind: a.kind, name: a.name, contentType: a.kind === 'IMAGE' ? 'image/png' : 'application/octet-stream', size: a.size, url: a.kind === 'IMAGE' ? `${CHAT_STORAGE}/chat/${a.id}?X-Amz-Signature=${signed}` : downloadUrl, downloadUrl };
};

const compact = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null));

/** 답글과 흔적 없이 지워진 것을 뺀 채널의 메시지 */
const topLevel = (c: ChannelFx) => c.messages.filter((m) => m.parentId === null);
const repliesOf = (c: ChannelFx, id: string) => c.messages.filter((m) => m.parentId === id);

export function chatWorld() {
  let serial = 0;
  let notificationSerial = 0;
  const world = {
    memberIds: ['1', '2', '3'],
    leaderId: '1',
    /** false면 저장은 하지만 소식을 내지 않는다 */
    broadcast: true,
    channels: [
      { id: '11', name: '일반', messages: [], readBy: {}, mutedBy: [] },
      { id: '12', name: '자유', messages: [], readBy: {}, mutedBy: [] },
    ] as ChannelFx[],
    /** 주소를 받은 첨부. 보내면 메시지로 옮겨 간다 */
    uploads: new Map<string, AttachmentFx & { channelId: string; memberId: string }>(),
    /** 저장소에 올라간 첨부의 id */
    stored: new Set<string>(),
    /** 만든 차례(오래된 것이 앞) */
    notifications: [] as NotificationFx[],

    channel(id: string): ChannelFx {
      const c = world.channels.find((x) => x.id === id);
      if (!c) throw backendError('NOT_FOUND');
      return c;
    },
    /** 소식 없이 저장만 한다 — 처음부터 있던 메시지, 끊긴 동안 온 메시지 */
    put(channelId: string, authorId: string | null, content: string, o: Partial<MessageFx> = {}): MessageFx {
      serial += 1;
      // 서버 시각은 오프셋 없는 KST다. 기본은 9시부터 1초 간격
      const at = new Date(Date.UTC(2026, 9, 1, 9, 0, serial)).toISOString().slice(0, 19);
      const called = [...content.matchAll(/(?<![\w.-])@([A-Za-z0-9][A-Za-z0-9-]{0,38})/g)].map((x) => x[1]!.toLowerCase());
      const m: MessageFx = {
        id: messageId(serial),
        channelId,
        parentId: null,
        authorId,
        bot: null,
        attachments: [],
        content,
        mentionIds: world.memberIds.filter((id) => id !== authorId && called.includes(PEOPLE[id]!.githubLogin.toLowerCase())),
        mentionAll: /(?<![\w.-])@(전체|all)(?=$|[\s\p{P}])/iu.test(content),
        createdAt: at,
        editedAt: null,
        deleted: false,
        clientId: null,
        ...o,
      };
      world.channel(channelId).messages.push(m);
      return m;
    },
    /** 다른 기기에서 보냄 — 저장하고 소식을 낸다 */
    say(channelId: string, authorId: string, content: string, o: Partial<MessageFx> = {}): MessageFx {
      const m = world.put(channelId, authorId, content, o);
      world.announce(m);
      return m;
    },
    /** 연결한 레포의 이슈 소식 */
    issue(channelId: string, bot: BotFx, content: string): MessageFx {
      const m = world.put(channelId, null, content, { bot, mentionIds: [], mentionAll: false });
      world.announce(m);
      return m;
    },
    /** root에 답글을 단다. 답글이 달린 뒤의 소식까지 백엔드의 차례대로 낸다 */
    reply(root: MessageFx, authorId: string, content: string, o: Partial<MessageFx> = {}): MessageFx {
      return world.say(root.channelId, authorId, content, { ...o, parentId: root.id });
    },
    /** 저장한 메시지의 소식 — 만들어짐, 답글이면 THREAD_UPDATED, 받는 사람마다 알림 */
    announce(m: MessageFx) {
      world.tell(m);
      if (m.parentId) world.tellThread(m.channelId, m.parentId);
      world.notifyFor(m);
    },
    tellThread(channelId: string, id: string) {
      const replies = repliesOf(world.channel(channelId), id);
      realtime.emit(topicOf(channelId), compact({ type: 'THREAD_UPDATED', channelId, messageId: id, replyCount: replies.length, lastReplyAt: replies[replies.length - 1]?.createdAt ?? null }));
    },
    unreadNotifications: (memberId: string) => world.notifications.filter((n) => n.memberId === memberId && !n.read).length,
    /** 알림을 저장만 한다 — 처음부터 쌓여 있던 것. 기본은 1번 회원이 받은 2번 회원의 메시지 */
    putNotification(o: Partial<NotificationFx> = {}): NotificationFx {
      notificationSerial += 1;
      const at = new Date(Date.UTC(2026, 9, 1, 9, 0, notificationSerial)).toISOString().slice(0, 19);
      const n: NotificationFx = { id: messageId(0xa0000 + notificationSerial), memberId: '1', type: 'CHANNEL_MESSAGE', accessible: true, channelId: '11', messageId: messageId(1), parentId: null, actorId: '2', preview: '안녕하세요', createdAt: at, read: false, ...o };
      world.notifications.push(n);
      return n;
    },
    /** 알림 하나가 새로 왔다 — 저장하고 그 회원에게 소식을 낸다 */
    notify(o: Partial<NotificationFx> = {}): NotificationFx {
      const n = world.putNotification(o);
      realtime.emitTo(n.memberId, { notification: gqlNotification(world, n), unreadCount: world.unreadNotifications(n.memberId) });
      return n;
    },
    /** 알림 없이 수만 바뀐 소식 — 다른 탭에서 읽음 */
    tellUnread(memberId: string) {
      realtime.emitTo(memberId, { notification: null, unreadCount: world.unreadNotifications(memberId) });
    },
    /** 한 사람에게 하나만: 부름 > 답글 > 보통 메시지. 채널 알림을 꺼도 부름은 온다 */
    notifyFor(m: MessageFx) {
      const c = world.channel(m.channelId);
      const joined = m.parentId ? c.messages.filter((x) => x !== m && (x.id === m.parentId || x.parentId === m.parentId)).map((x) => x.authorId) : [];
      for (const memberId of world.memberIds) {
        if (memberId === m.authorId) continue;
        const muted = c.mutedBy.includes(memberId);
        const type = m.bot ? (muted ? null : 'BOT') : m.mentionAll || m.mentionIds.includes(memberId) ? 'MENTION' : muted ? null : !m.parentId ? 'CHANNEL_MESSAGE' : joined.includes(memberId) ? 'THREAD_REPLY' : null;
        if (type) world.notify({ memberId, type, channelId: c.id, messageId: m.id, parentId: m.parentId, actorId: m.authorId, preview: m.content.slice(0, 100), createdAt: m.createdAt });
      }
    },
    /** 읽음으로 바꾼다. 바뀐 것이 있으면 그 회원의 모든 탭에 수를 보낸다 */
    readNotifications(memberId: string, pick: (n: NotificationFx) => boolean, tell = true) {
      const changed = world.notifications.filter((n) => n.memberId === memberId && !n.read && pick(n));
      for (const n of changed) n.read = true;
      if (changed.length && tell) world.tellUnread(memberId);
      return world.unreadNotifications(memberId);
    },
    tell(m: MessageFx, type = 'MESSAGE_CREATED', extra: Record<string, unknown> = {}) {
      return realtime.emit(topicOf(m.channelId), { type, channelId: m.channelId, message: { ...gqlMessage(world, m), ...extra } });
    },
    tellDeleted(channelId: string, id: string, parentId: string | null = null) {
      realtime.emit(topicOf(channelId), compact({ type: 'MESSAGE_DELETED', channelId, messageId: id, parentId }));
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
  return { id, nickname, githubLogin, profileImageUrl };
};
/** 메시지 하나. GraphQL과 실시간 소식이 같은 모양이다(ChatMessageView) */
export const gqlMessage = (world: { channel(id: string): ChannelFx }, m: MessageFx) => {
  const replies = m.parentId ? [] : repliesOf(world.channel(m.channelId), m.id);
  return {
    id: m.id,
    channelId: m.channelId,
    parentId: m.parentId,
    author: m.deleted || !m.authorId ? null : personOf(m.authorId),
    bot: m.deleted || !m.bot ? null : { event: 'opened', issueTitle: null, actorLogin: null, ...m.bot },
    content: m.deleted ? '' : m.content,
    mentions: m.deleted ? [] : m.mentionIds.map(personOf),
    mentionAll: !m.deleted && m.mentionAll,
    replyCount: replies.length,
    lastReplyAt: replies[replies.length - 1]?.createdAt ?? null,
    createdAt: m.createdAt,
    editedAt: m.deleted ? null : m.editedAt,
    deleted: m.deleted,
    attachments: m.deleted ? [] : m.attachments.map(gqlAttachment),
    clientId: m.clientId,
  };
};
/** 알림 하나. 볼 수 없는 것은 팀 · 채널 · 메시지 · 보낸 사람 · 미리보기가 비어 온다 */
export const gqlNotification = (world: { channels: ChannelFx[] }, n: NotificationFx) => {
  const { id, type, accessible, createdAt, read } = n;
  if (!accessible) return { id, type, accessible, teamId: null, teamName: null, channelId: null, channelName: null, messageId: null, parentId: null, actor: null, preview: null, createdAt, read };
  const actor = n.actorId ? personOf(n.actorId) : null;
  return {
    id,
    type,
    accessible,
    teamId: TEAM,
    teamName: TEAM_NAME,
    channelId: n.channelId,
    channelName: world.channels.find((c) => c.id === n.channelId)?.name ?? null,
    messageId: n.messageId,
    parentId: n.parentId,
    actor: actor && { id: actor.id, nickname: actor.nickname, profileImageUrl: actor.profileImageUrl },
    preview: n.preview,
    createdAt,
    read,
  };
};

const unreadOf = (c: ChannelFx, me: string) => topLevel(c).filter((m) => m.id > (c.readBy[me] ?? '') && m.authorId !== me && !m.deleted).length;

/** 종과 알림 화면. 팀원이 아니어도 자기 알림은 본다. 채팅을 쓰지 않는 테스트는 이것만 부른다 */
export function serveNotifications(world: ChatWorld) {
  const meOf = (ctx: BackendCtx) => {
    if (!ctx.viewer) throw backendError('UNAUTHENTICATED');
    if (ctx.viewer.status !== 'ACTIVE') throw backendError('ACCOUNT_SUSPENDED');
    return ctx.viewer.id;
  };
  backend.on('unreadNotificationCount', (_a, ctx) => world.unreadNotifications(meOf(ctx)));
  backend.on('myNotifications', ({ after }, ctx) => {
    const me = meOf(ctx);
    const all = world.notifications.filter((n) => n.memberId === me && (!after || n.id < (after as string))).sort((a, b) => (a.id < b.id ? 1 : -1));
    const items = all.slice(0, PAGE);
    return { items: items.map((n) => gqlNotification(world, n)), nextCursor: all.length > PAGE ? items[items.length - 1]!.id : null };
  });
  // 이 둘은 실시간 소식을 내지 않는다 — 다른 탭은 돌아올 때 새로 읽는다
  backend.on('markNotificationsRead', ({ ids }, ctx) => world.readNotifications(meOf(ctx), (n) => (ids as string[]).includes(n.id), false));
  backend.on('markAllNotificationsRead', (_a, ctx) => world.readNotifications(meOf(ctx), () => true, false));
}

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
  const gqlChannel = (c: ChannelFx, me: string) => ({ id: c.id, name: c.name, unreadCount: unreadOf(c, me), muted: c.mutedBy.includes(me) });
  /** 보이는 메시지: 지워지지 않았거나 답글이 남은 최상위 메시지 */
  const visible = (id: unknown) => {
    const m = world.channels.flatMap((c) => c.messages).find((x) => x.id === id);
    if (!m) throw backendError('NOT_FOUND');
    return m;
  };
  const own = (id: unknown, me: string) => {
    const m = visible(id);
    if (m.deleted) throw backendError('NOT_FOUND');
    if (m.authorId !== me) throw backendError('FORBIDDEN');
    return m;
  };
  /**
   * 한 구간 (ChatMessageQueryService.page). rows = 화면에 주는 차례 전체. after는 그 뒤, before는 그 앞,
   * around는 그 메시지 앞 10개 + 그 메시지부터 10개. 커서는 가짜에서는 메시지 id 그대로다
   */
  const pageOf = (rows: MessageFx[], { after, before, around }: Record<string, unknown>) => {
    if ([after, before, around].filter((x) => x != null).length > 1) throw backendError('INVALID_INPUT');
    const at = rows.findIndex((m) => m.id === (after ?? before ?? around));
    if (around != null && at < 0) throw backendError('INVALID_INPUT');
    // 커서의 메시지가 그새 지워졌어도 이어 읽는다
    const place = (id: string, past: boolean) => {
      const newestFirst = rows.length > 1 && rows[0]!.id > rows[1]!.id;
      const n = rows.findIndex((m) => (newestFirst ? (past ? m.id < id : m.id <= id) : past ? m.id > id : m.id >= id));
      return n < 0 ? rows.length : n;
    };
    const [from, to] = around != null ? [Math.max(0, at - PAGE / 2), at + PAGE / 2] : before != null ? [Math.max(0, place(before as string, false) - PAGE), place(before as string, false)] : after != null ? [place(after as string, true), place(after as string, true) + PAGE] : [0, PAGE];
    const items = rows.slice(from, to);
    return { items: items.map((m) => gqlMessage(world, m)), nextCursor: items.length && to < rows.length ? items[items.length - 1]!.id : null, prevCursor: items.length && from > 0 ? items[0]!.id : null };
  };

  backend.on('teamChannels', ({ teamId }, ctx) => {
    const me = meOf(ctx);
    if (teamId !== TEAM) throw backendError('NOT_FOUND');
    return world.channels.map((c) => gqlChannel(c, me));
  });
  backend.on('chatMessages', ({ channelId, ...at }, ctx) => {
    meOf(ctx);
    const c = world.channel(channelId as string);
    if (at.around != null) visible(at.around);
    return pageOf(topLevel(c).reverse(), at);
  });
  backend.on('chatThread', ({ messageId: id, ...at }, ctx) => {
    meOf(ctx);
    const root = visible(id);
    if (root.parentId) throw backendError('INVALID_INPUT');
    if (at.around != null) visible(at.around);
    return pageOf(repliesOf(world.channel(root.channelId), root.id), at);
  });
  backend.on('chatMessage', ({ id }, ctx) => {
    meOf(ctx);
    return gqlMessage(world, visible(id));
  });
  backend.on('sendChatMessage', ({ channelId, content, clientId, parentId, attachmentIds }, ctx) => {
    const me = meOf(ctx);
    const c = world.channel(channelId as string);
    const known = world.channels.flatMap((x) => x.messages).find((m) => m.clientId === clientId && m.authorId === me);
    if (known) {
      if (known.channelId !== channelId || known.parentId !== (parentId ?? null)) throw backendError('INVALID_INPUT');
      return gqlMessage(world, known);
    }
    if (parentId != null) {
      const root = visible(parentId);
      if (root.parentId || root.channelId !== c.id) throw backendError('INVALID_INPUT');
    }
    const wanted = (attachmentIds as string[] | null | undefined) ?? [];
    if (wanted.length > 4 || new Set(wanted).size !== wanted.length || (!wanted.length && !(content as string))) throw backendError('INVALID_INPUT');
    const attachments = wanted.map((id) => {
      const u = world.uploads.get(id);
      if (!u || u.memberId !== me || u.channelId !== channelId || !world.stored.has(id)) throw backendError('CHAT_ATTACHMENT_INVALID');
      return { id: u.id, kind: u.kind, name: u.name, size: u.size };
    });
    for (const a of attachments) world.uploads.delete(a.id);
    const m = world.put(channelId as string, me, content as string, { clientId: clientId as string, parentId: (parentId as string | null | undefined) ?? null, attachments });
    if (world.broadcast) world.announce(m);
    return gqlMessage(world, m);
  });
  backend.on('createChatAttachmentUpload', ({ channelId, contentType, size, fileName }, ctx) => {
    const me = meOf(ctx);
    world.channel(channelId as string);
    const image = /^image\/(png|jpeg|gif|webp)$/.test(contentType as string);
    if ((size as number) < 1 || (size as number) > (image ? 10 : 25) * 1024 * 1024 || (!image && !fileName)) throw backendError('INVALID_INPUT');
    if (/\.(exe|msi|bat|sh|apk)$/i.test(fileName as string)) throw backendError('CHAT_ATTACHMENT_EXECUTABLE');
    const a = fileFx(((fileName as string | null) ?? 'image.png').replace(/[\\/:*?"<>|]/g, '_'), { kind: image ? 'IMAGE' : 'FILE', size: size as number });
    world.uploads.set(a.id, { ...a, channelId: channelId as string, memberId: me });
    const requiredHeaders = [
      { name: 'content-type', value: image ? contentType : 'application/octet-stream' },
      { name: 'if-none-match', value: '*' },
    ];
    return { attachmentId: a.id, kind: a.kind, name: a.name, uploadUrl: `${CHAT_STORAGE}/chat/${a.id}?X-Amz-Signature=put`, requiredHeaders, expiresAt: '2026-10-01T09:05:00' };
  });
  backend.on('editChatMessage', ({ messageId: id, content }, ctx) => {
    const m = own(id, meOf(ctx));
    Object.assign(m, { content, editedAt: '2026-10-01T10:00:00' });
    if (world.broadcast) world.tell(m, 'MESSAGE_UPDATED');
    return gqlMessage(world, m);
  });
  backend.on('deleteChatMessage', ({ messageId: id }, ctx) => {
    const m = own(id, meOf(ctx));
    const c = world.channel(m.channelId);
    if (repliesOf(c, m.id).length) {
      m.deleted = true;
      if (world.broadcast) world.tell(m, 'MESSAGE_UPDATED');
      return true;
    }
    c.messages = c.messages.filter((x) => x !== m);
    if (world.broadcast) world.tellDeleted(c.id, m.id, m.parentId);
    if (!m.parentId) return true;
    // 마지막 답글이 지워진 삭제 자리는 함께 사라진다
    const root = c.messages.find((x) => x.id === m.parentId);
    if (root?.deleted && !repliesOf(c, root.id).length) {
      c.messages = c.messages.filter((x) => x !== root);
      if (world.broadcast) world.tellDeleted(c.id, root.id);
    } else if (world.broadcast) world.tellThread(c.id, m.parentId);
    return true;
  });
  backend.on('markChannelRead', ({ channelId, messageId: id }, ctx) => {
    const me = meOf(ctx);
    const c = world.channel(channelId as string);
    if ((id as string) > (c.readBy[me] ?? '')) c.readBy[me] = id as string;
    world.readNotifications(me, (n) => n.channelId === c.id && (n.type === 'CHANNEL_MESSAGE' || n.type === 'BOT') && n.messageId! <= (id as string));
    return gqlChannel(c, me);
  });
  backend.on('markChatThreadRead', ({ messageId: root, replyId }, ctx) => world.readNotifications(meOf(ctx), (n) => n.type === 'THREAD_REPLY' && n.parentId === root && n.messageId! <= (replyId as string)));
  backend.on('setChannelMuted', ({ channelId, muted }, ctx) => {
    const me = meOf(ctx);
    const c = world.channel(channelId as string);
    c.mutedBy = [...c.mutedBy.filter((x) => x !== me), ...(muted ? [me] : [])];
    return gqlChannel(c, me);
  });
  serveNotifications(world);
  backend.on('createChatChannel', ({ name }, ctx) => {
    leaderOf(ctx);
    if (world.channels.some((c) => c.name.toLowerCase() === (name as string).toLowerCase())) throw backendError('CHAT_CHANNEL_NAME_DUPLICATE');
    const c: ChannelFx = { id: String(11 + world.channels.length + 10), name: name as string, messages: [], readBy: {}, mutedBy: [] };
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
