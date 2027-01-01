/**
 * 팀 하나의 채팅 상태 (흐름문구 49-6 ~ 49-10 · 49-15 ~ 49-19) — 구독 → 조회 → 합치기, 안 읽은 수와 자리, 읽음, 옛 메시지, 그 메시지로, 채널, 팀을 떠남.
 * React 밖에 둔다: 실시간 소식 · 타이머 · 여러 조회의 답이 저마다 다른 때에 와서, 늘 지금 값을 보고 바꿔야 한다. 화면은 hooks.ts로 본다.
 *
 * - 순서: teamChannels로 팀원 확인 → 연결 · 구독 → teamChannels와 chatMessages를 다시 읽어 id로 합친다.
 *   3초 안에 연결되지 않으면 기다리지 않고 읽고, 나중에 연결되면 다시 읽는다. 끊긴 동안의 소식은 오지 않으므로 이어질 때마다 다시 읽는다
 * - 알림을 눌러 오래된 메시지로 가면 목록의 아래가 끊어져 있다(Log.newer). 그동안은 새 메시지를 붙이지 않고 수만 세고, 읽음을 보내지 않는다(49-19)
 * - 열어 둔 스레드의 답글은 thread.ts에, 보내는 줄 · 쓰던 글은 desk.ts에 있다
 */
import {
  applyLatest,
  findUnreadStart,
  firstUnreadAfter,
  isMine,
  joinsUp,
  mergeMessages,
  withNewUrls,
  type ChatMessage,
  type ChatPerson,
  type MessagePage,
  type MessageSpan,
} from '@/domain/chatMessages';
import type { Picked } from '@/domain/chatFiles';
import { CHAT } from '@/domain/chatRules';
import { normalizeMessage } from '@/domain/chatText';
import type { ChatNotice } from '@/domain/messages';
import { chatTopics, parseChatEvent } from '@/shared/api/chatEvents';
import { appError, normalizeError, type AppError } from '@/shared/api/errors';
import type { RealtimeLink, RealtimeSession } from '@/shared/api/realtime';
import { realtimeHub } from '@/shared/api/realtimeHub';
import { isBigintId } from '@/shared/lib/ids';
import type { ChatChannel } from './api';
import type { MemberChat, SendPlace, SendResult } from './desk';
import { createReadMarks } from './readMarks';
import { createThread, type GoTo, type MoreState, type Thread, type ThreadView } from './thread';

/**
 * loading = 뼈대, ready = 쓸 수 있음, failed = teamChannels를 받지 못함(error), forbidden = 처음부터 팀원이 아님,
 * notFound = 없는 팀, left = 보던 중에 팀을 떠남(나감 · 내보내짐 · 팀 삭제)
 */
export type TeamStage = 'loading' | 'ready' | 'failed' | 'forbidden' | 'notFound' | 'left';
/** missing = 주소의 채널이 없음, deleted = 보고 있는데 삭제됨. failed = 채널은 받고 메시지만 실패(error) */
export type ChannelStage = 'loading' | 'ready' | 'failed' | 'missing' | 'deleted';

export type ChannelView = {
  id: string;
  name: string;
  stage: ChannelStage;
  error: AppError | null;
  /** 오래된 것이 앞 */
  messages: readonly ChatMessage[];
  /** '여기부터 새 메시지'를 이 메시지 바로 위에. 없으면 null */
  unreadLine: string | null;
  /** 그 자리가 아직 불러오지 않은 위쪽에 있다 — '안 읽은 메시지 {N}개'. 0이면 그리지 않는다 */
  unreadAbove: number;
  /** 위를 읽는 동안 아래에 온 남의 메시지 수 — '새 메시지 {N}개' */
  newBelow: number;
  /** 바뀌면 맨 아래로 간다(내가 보냄 · 이어 읽지 못해 목록을 바꿈 · 최근 메시지로) */
  jump: number;
  /** 바뀌면 그 메시지로 간다(49-19) */
  go: GoTo | null;
  older: MoreState;
  /** end가 아니면 아래가 끊어져 있다 — '최근 메시지로' */
  newer: MoreState;
  /** '최근 메시지로'를 처리하는 중 */
  latest: boolean;
  /** 연 뒤 아직 새로 읽지 못했다. false가 되면 unreadLine이 정해졌다 — 화면이 처음 자리를 잡고 setAtBottom으로 알린다 */
  opening: boolean;
};

export type TeamChatState = {
  stage: TeamStage;
  error: AppError | null;
  /** 만든 순서 */
  channels: readonly ChatChannel[];
  /** 연결 안내 줄. ok면 그리지 않는다 */
  link: RealtimeLink;
  /** [다시 연결]을 처리하는 중 */
  reconnecting: boolean;
  /** 주소의 채널. 채널 목록만 보고 있으면 null */
  channel: ChannelView | null;
  /** 주소의 스레드. 열지 않았으면 null */
  thread: ThreadView | null;
};

/** 주소의 나머지(49-19). thread = 답글을 연 원래 메시지, message = 가서 강조할 메시지(thread가 있으면 그 답글) */
export type ChatPlace = { thread?: string | null; message?: string | null };

/** 화면이 토스트로 말할 것 — 주소의 메시지가 이미 지워짐 · '최근 메시지로'가 실패함 */
export type ChatTold = { kind: 'messageGone' } | { kind: 'latestFailed'; error: AppError };

/** 채널마다 가진 메시지. 다른 채널로 가도 남는다 */
type Log = {
  loaded: boolean;
  messages: readonly ChatMessage[];
  cursor: string | null;
  /** 더 새것 쪽으로 이어 읽을 자리. null이면 맨 아래까지 있다 */
  newer: string | null;
  /** 지금 나가 있는 조회마다, 그 사이에 실시간이나 보내기의 답으로 온 메시지 */
  inFlight: Set<Map<string, ChatMessage>>;
  /** 조회가 나가 있는 동안 온 수정 — 아직 목록에 없는 메시지의 것도 잃지 않게 */
  edits: Map<string, ChatMessage>;
  /** 조회가 나가 있는 동안 바뀐 답글 수 — 그 전에 만들어진 답이 되돌리지 않게 */
  threads: Map<string, Replies>;
  /** 삭제된 id. 삭제되기 전에 만들어진 답에 섞여 와도 다시 그리지 않는다 */
  gone: Set<string>;
  /** 이어진 연결에서 읽어 빈틈이 없다. 끊기면 false */
  synced: boolean;
  /** 빈틈이 있을 수 있는 동안 받은 id — 새로 읽은 것과 이어지는지 볼 때 뺀다 */
  loose: Set<string>;
  asked: number;
  applied: number;
};

type Replies = Pick<ChatMessage, 'replyCount' | 'lastReplyAt'>;

/** 보고 있는 채널에만 있는 것. 채널을 바꾸면 새로 시작한다 */
type Look = {
  id: string;
  name: string;
  stage: ChannelStage;
  error: AppError | null;
  /** 연 뒤 아직 새로 읽지 못했다 — 안 읽은 자리를 찾기 전이라 읽음으로 바꾸지 않는다 */
  opening: boolean;
  unreadLine: string | null;
  unreadAbove: number;
  /** 안 읽은 자리까지 더 세어야 하는 수 */
  unreadLeft: number;
  atBottom: boolean;
  /** 안 읽은 줄에서 열었는데 화면이 아직 자리를 알리지 않았다 — 맨 아래를 본 것으로 치지 않는다 */
  placing: boolean;
  /** 맨 아래를 떠날 때의 가장 새 메시지 */
  bottomId: string | null;
  jump: number;
  older: 'idle' | 'loading' | 'failed';
  newer: 'idle' | 'loading' | 'failed';
  latest: boolean;
  /** 아직 가지 못한 주소의 메시지. asked = 마지막으로 가려던 것 — 스레드를 닫아 같은 주소로 돌아와도 다시 가지 않는다 */
  target: string | null;
  asked: string | null;
  go: GoTo | null;
  /** 아래가 끊어진 동안, 열 때의 안 읽은 수 — 그 뒤에 온 것만 센다 */
  unreadBase: number;
  /** 탭이 숨을 때의 가장 새 메시지. 그 뒤 처음 온 남의 메시지 위로 줄을 옮기면 null이 된다 */
  away: { after: string | null } | null;
};

const INITIAL: TeamChatState = { stage: 'loading', error: null, channels: [], link: 'ok', reconnecting: false, channel: null, thread: null };
/** 답글이 남은 메시지를 지운 자리 (서버의 ChatMessageViews와 같은 모양) */
const toDeleted = (m: ChatMessage): ChatMessage => ({ ...m, author: null, bot: null, content: '', mentions: [], mentionAll: false, editedAt: null, deleted: true, attachments: [] });

const isVisible = () => document.visibilityState === 'visible';
const newestId = (list: readonly ChatMessage[]) => list[list.length - 1]?.id ?? null;
const isRefusal = (e: AppError) => e.code === 'FORBIDDEN' || e.code === 'NOT_FOUND';

export type TeamChat = ReturnType<typeof createTeamChat>;

export function createTeamChat({ api, desk, memberId: me }: MemberChat, teamId: string) {
  let state = INITIAL;
  const listeners = new Set<() => void>();
  const logs = new Map<string, Log>();
  let look: Look | null = null;
  let thread: Thread | null = null;
  /** 답글이 대화를 덮고 있다 — 대화는 보이지 않으니 읽음으로 바꾸지 않는다 */
  let covered = false;
  let session: RealtimeSession | null = null;
  /** start마다 새 값. 멈춘 뒤나 다시 시작한 뒤에 온 옛 답을 버린다 */
  let run = 0;
  let running = false;
  let paused = false;
  let entered = false;
  let connectWait: (() => void) | null = null;
  let channelsAsked = 0;
  let channelsApplied = 0;
  let channelsReadAt = -Infinity;
  /** 내가 삭제하는 중인 채널 — 소식이 답보다 먼저 와도 '채널이 삭제됐어요.'를 보이지 않는다 */
  const deleting = new Set<string>();
  /** 끊긴 동안 내가 보내 답글 수에 더한 답글 */
  const counted = new Set<string>();
  let members: Promise<readonly ChatPerson[]> | null = null;
  /** 첨부의 주소를 새로 받는 중인 메시지 — 사진 여러 장이 함께 깨져도 한 번만 묻는다 */
  const renewing = new Map<string, Promise<ChatMessage | null>>();
  let onTold: ((t: ChatTold) => void) | null = null;

  const marking = (send: (id: string, to: string) => Promise<void>) =>
    createReadMarks((id, to) =>
      send(id, to).catch((err: unknown) => {
        onRefused(normalizeError(err));
        throw err;
      }),
    );
  const marks = marking(api.markRead);
  const threadMarks = marking(api.markThreadRead);
  const flushMarks = () => {
    marks.flush();
    threadMarks.flush();
  };

  /* ---------- 상태 ---------- */

  const emit = () => {
    for (const fn of [...listeners]) fn();
  };
  const unreadOf = (channelId: string) => state.channels.find((c) => c.id === channelId)?.unread ?? 0;
  /** 아래가 끊어진 동안 새로 온 수. 다른 탭에서 읽어 줄었으면 거기서부터 다시 센다 */
  const newSince = (l: Look) => {
    l.unreadBase = Math.min(l.unreadBase, unreadOf(l.id));
    return unreadOf(l.id) - l.unreadBase;
  };
  const viewOf = (l: Look | null): ChannelView | null => {
    if (!l) return null;
    const log = l.stage === 'ready' ? logs.get(l.id) : undefined;
    const messages = log?.messages ?? [];
    const newBelow = log && log.newer !== null ? newSince(l) : l.atBottom ? 0 : messages.filter((m) => !m.deleted && !isMine(m, me) && (l.bottomId === null || m.id > l.bottomId)).length;
    const side = (cursor: string | null | undefined, s: Look['older']): MoreState => (cursor == null ? 'end' : s === 'idle' ? 'more' : s);
    return { id: l.id, name: l.name, stage: l.stage, error: l.error, messages, unreadLine: l.unreadLine, unreadAbove: l.unreadAbove, newBelow, jump: l.jump, go: l.go, older: side(log?.cursor, l.older), newer: side(log?.newer, l.newer), latest: l.latest, opening: l.opening };
  };
  const set = (patch: Partial<TeamChatState> = {}) => {
    state = { ...state, ...patch };
    state = { ...state, channel: viewOf(look), thread: thread?.view() ?? null };
    emit();
  };
  const setUnread = (channelId: string, next: (n: number) => number) =>
    set({ channels: state.channels.map((c) => (c.id === channelId ? { ...c, unread: next(c.unread) } : c)) });

  const logOf = (channelId: string): Log => {
    let log = logs.get(channelId);
    if (!log) {
      log = { loaded: false, messages: [], cursor: null, newer: null, inFlight: new Set(), edits: new Map(), threads: new Map(), gone: new Set(), synced: false, loose: new Set(), asked: 0, applied: 0 };
      logs.set(channelId, log);
    }
    return log;
  };
  const isLooking = (channelId: string) => look?.id === channelId;

  /* ---------- 읽음과 안 읽은 자리 ---------- */

  const readIfSeen = () => {
    if (!look || look.stage !== 'ready' || look.opening || look.placing || !look.atBottom || covered || paused || !isVisible() || logs.get(look.id)?.newer != null) return;
    const { id } = look;
    const channel = state.channels.find((c) => c.id === id);
    const newest = newestId(logs.get(id)?.messages ?? []);
    if (!channel || !newest || (channel.unread === 0 && !marks.isWaiting(id))) return;
    if (channel.unread > 0) setUnread(id, () => 0);
    marks.mark(id, newest);
  };

  /** 안 읽은 수만큼 세어 줄 자리를 찾는다. 가진 것보다 위면 남은 수를 기억한다 */
  const seekUnread = (l: Look, list: readonly ChatMessage[], count: number) => {
    const line = findUnreadStart(list, count, me);
    if (line) {
      Object.assign(l, { unreadLine: line, unreadAbove: 0, unreadLeft: 0 });
      return;
    }
    const counted = list.filter((m) => !m.deleted && !isMine(m, me)).length;
    l.unreadLeft = Math.max(0, count - counted);
    if (l.unreadLeft > 0 && logs.get(l.id)?.cursor === null) {
      // 채널의 처음까지 읽었는데 모자란다(그새 삭제됨) — 가진 것 가운데 첫 메시지다
      Object.assign(l, { unreadLine: firstUnreadAfter(logs.get(l.id)!.messages, null, me), unreadAbove: 0, unreadLeft: 0 });
    }
  };

  /** 탭이 숨은 동안 온 첫 메시지 위로 줄을 옮긴다 */
  const moveLineForAway = (l: Look, list: readonly ChatMessage[]) => {
    if (!l.away || l.opening) return;
    const first = firstUnreadAfter(list, l.away.after, me);
    if (!first) return;
    Object.assign(l, { unreadLine: first, unreadAbove: 0, unreadLeft: 0, away: null });
  };

  /* ---------- 팀을 떠남 · 채널이 없어짐 ---------- */

  /** 채팅의 어느 요청이든 FORBIDDEN이면 아직 팀원인지, NOT_FOUND면 그 채널이 남았는지 확인한다(49-10) */
  function onRefused(e: AppError) {
    if (isRefusal(e)) void readChannels();
  }

  const refuseTeam = (e: AppError) => {
    const stage: TeamStage = entered ? 'left' : e.code === 'FORBIDDEN' ? 'forbidden' : 'notFound';
    run += 1;
    running = false;
    realtime.stop();
    session = null;
    connectWait?.();
    closeThread(true);
    for (const c of state.channels) {
      marks.forget(c.id);
      // 보고 있던 채널에 쓰던 글은 [글 복사] 상자가 있는 동안 둔다
      if (!isLooking(c.id)) desk.forgetChannel(c.id);
    }
    logs.clear();
    if (look) Object.assign(look, { name: '', stage: 'loading', error: null, unreadLine: null, unreadAbove: 0 });
    set({ stage, error: null, channels: [], link: 'ok', reconnecting: false });
  };

  const removeChannel = (channelId: string) => {
    logs.delete(channelId);
    marks.forget(channelId);
    if (isLooking(channelId)) closeThread(true);
    if (look && look.id === channelId && !deleting.has(channelId)) Object.assign(look, { stage: 'deleted', error: null, unreadLine: null, unreadAbove: 0 });
    else if (!isLooking(channelId)) desk.forgetChannel(channelId);
    set({ channels: state.channels.filter((c) => c.id !== channelId) });
    follow();
  };

  /* ---------- 채널 목록 ---------- */

  const follow = () => session?.follow([chatTopics.team(teamId), ...state.channels.map((c) => chatTopics.channel(c.id))]);

  const applyChannels = (next: readonly ChatChannel[]) => {
    channelsReadAt = Date.now();
    const before = new Map(state.channels.map((c) => [c.id, c]));
    const channels = next.map((c) => {
      const known = before.get(c.id);
      // 읽음을 아직 알리지 못한 채널은 서버의 수가 낡았다
      return known && marks.isWaiting(c.id) ? { ...c, unread: known.unread } : c;
    });
    const ids = new Set(next.map((c) => c.id));
    set({ channels });
    for (const id of before.keys()) if (!ids.has(id)) removeChannel(id);
    if (look) {
      const mine = channels.find((c) => c.id === look!.id);
      if (mine && look.name !== mine.name) {
        look.name = mine.name;
        set();
      }
    }
    follow();
    readIfSeen();
  };

  /** 채널 목록을 새로 읽는다. 팀을 떠났으면 그 화면으로 바꾼다. 다른 실패는 돌려주기만 한다. null = 받음 */
  async function readChannels(): Promise<AppError | null> {
    const mine = run;
    const seq = (channelsAsked += 1);
    try {
      const channels = await api.channels(teamId);
      if (mine === run && seq > channelsApplied) {
        channelsApplied = seq;
        applyChannels(channels);
      }
      return null;
    } catch (err) {
      const e = normalizeError(err);
      if (mine === run && running && isRefusal(e)) refuseTeam(e);
      return e;
    }
  }

  /* ---------- 메시지 ---------- */

  /** 새 목록을 넣는다. seen = 새로 온 메시지 — 보내던 줄을 바꾸고 쓰던 글을 맞춘다 */
  const putMessages = (channelId: string, log: Log, messages: readonly ChatMessage[], seen: readonly ChatMessage[]) => {
    log.messages = messages;
    if (look && look.id === channelId) moveLineForAway(look, messages);
    set();
    for (const m of seen) desk.settle(m);
  };

  /** 답글 수와 마지막 시각을 원래 메시지에 적는다 */
  const countReplies = (channelId: string, id: string, replies: Replies) => {
    const log = logs.get(channelId);
    if (log?.inFlight.size) log.threads.set(id, replies);
    if (log) log.messages = log.messages.map((m) => (m.id === id ? { ...m, ...replies } : m));
    if (thread?.id === id) thread.count(replies.replyCount, replies.lastReplyAt);
    set();
  };
  const rootOf = (channelId: string, id: string) => logs.get(channelId)?.messages.find((m) => m.id === id) ?? (thread?.id === id ? thread.root() : null);

  /** 보내기의 답. 끊긴 동안에는 답글 수의 소식이 오지 않으니 여기서 센다 */
  const delivered = (m: ChatMessage) => {
    if (!m.parentId) return receive(m);
    if (thread?.id === m.parentId) thread.receive(m);
    const root = session === null && !counted.has(m.id) ? rootOf(m.channelId, m.parentId) : null;
    if (!root) return;
    counted.add(m.id);
    countReplies(m.channelId, root.id, { replyCount: root.replyCount + 1, lastReplyAt: m.createdAt });
  };

  /** 실시간이나 보내기의 답으로 온 최상위 메시지 하나. 아래가 끊어져 있으면 붙이지 않는다 */
  const receive = (m: ChatMessage) => {
    const log = logs.get(m.channelId);
    if (!log || log.gone.has(m.id)) return;
    for (const fresh of log.inFlight) fresh.set(m.id, m);
    if (log.newer !== null) return desk.settle(m);
    if (!log.synced) log.loose.add(m.id);
    putMessages(m.channelId, log, mergeMessages(log.messages, [m]), [m]);
  };

  /** 읽은 답에, 읽는 동안 온 수정 · 삭제 · 답글 수를 덮는다 */
  const upToDate = (log: Log, list: readonly ChatMessage[]): ChatMessage[] =>
    mergeMessages(
      list.filter((m) => !log.gone.has(m.id)),
      list.flatMap((m) => log.edits.get(m.id) ?? []),
    ).map((m) => ({ ...m, ...log.threads.get(m.id) }));
  const arrivedOf = (log: Log, fresh: ReadonlyMap<string, ChatMessage>) => [...fresh.values()].filter((m) => !log.gone.has(m.id));
  /** 조회 하나가 끝났다 */
  const landed = (log: Log, fresh: Map<string, ChatMessage>) => {
    log.inFlight.delete(fresh);
    if (log.inFlight.size) return;
    log.edits.clear();
    log.threads.clear();
  };

  const solidOf = (log: Log, fresh?: ReadonlyMap<string, unknown>) => log.messages.filter((m) => !log.loose.has(m.id) && !fresh?.has(m.id));

  /** 위를 읽는 중이면 가진 메시지가 나올 때까지 이어 읽는다(49-10). 다섯 번을 읽어도 이어지지 않으면 있는 데까지 */
  const readUntilJoined = async (channelId: string, log: Log, first: MessagePage, mine: number): Promise<MessagePage> => {
    let page = first;
    const mustJoin = () => log.loaded && log.messages.length > 0 && isLooking(channelId) && !look!.atBottom && !look!.opening;
    for (let read = 1; read < CHAT.catchUpPages && mustJoin() && !joinsUp(solidOf(log), page); read += 1) {
      const older = await api.messages(channelId, page.nextCursor!);
      if (mine !== run) break;
      page = { messages: mergeMessages(older.messages, page.messages), nextCursor: older.nextCursor };
    }
    return page;
  };

  /** 맨 아래까지 있는 목록에서 안 읽은 자리를 찾는다 */
  const seekFromOpening = (l: Look, log: Log) => {
    const count = unreadOf(l.id);
    seekUnread(l, log.messages, count);
    l.unreadAbove = l.unreadLeft > 0 ? count : 0;
    l.placing = l.unreadLine !== null;
  };

  /** 맨 아래쪽을 새로 읽어 합친다. after = 함께 나간 채널 목록 — 안 읽은 자리를 그 수로 찾는다 */
  const readLatest = async (channelId: string, after?: Promise<unknown>): Promise<AppError | null> => {
    const mine = run;
    const log = logOf(channelId);
    const seq = (log.asked += 1);
    const fresh = new Map<string, ChatMessage>();
    const connected = session;
    log.inFlight.add(fresh);
    const isStale = () => mine !== run || logs.get(channelId) !== log || seq < log.applied;
    let failure: AppError | null = null;
    let page: MessagePage | null = null;
    try {
      page = await readUntilJoined(channelId, log, await api.messages(channelId), mine);
    } catch (err) {
      failure = normalizeError(err);
    }
    await after;
    if (isStale()) {
      landed(log, fresh);
      return failure;
    }
    if (page) {
      log.applied = seq;
      const arrived = { ...page, messages: upToDate(log, page.messages) };
      const solid = solidOf(log, fresh);
      const replaced = log.loaded && solid.length > 0 && !joinsUp(solid, page);
      // 아래가 끊어져 있었으면 그동안 온 것이 목록에 없다
      const next = applyLatest(mergeMessages(log.messages, arrivedOf(log, fresh)), log.cursor, arrived, new Set(fresh.keys()), solid);
      if (look && look.id === channelId && log.newer !== null) look.opening = true;
      log.newer = null;
      log.loaded = true;
      // 구독한 뒤에 읽기 시작했고 그 연결이 그대로여야 빈틈이 없다
      log.synced = connected !== null && connected === session;
      log.loose = new Set(log.synced ? [] : [...fresh.keys()].filter((id) => !arrived.messages.some((m) => m.id === id)));
      log.cursor = next.nextCursor;
      if (look && look.id === channelId) {
        if (look.stage === 'loading' || look.stage === 'failed') Object.assign(look, { stage: 'ready', error: null });
        if (replaced) {
          look.older = 'idle';
          if (!look.atBottom) Object.assign(look, { atBottom: true, bottomId: null, jump: look.jump + 1 });
        }
      }
      landed(log, fresh);
      putMessages(channelId, log, next.messages, arrived.messages);
      if (look && look.id === channelId && replaced && look.unreadLeft > 0) look.opening = true;
    } else {
      landed(log, fresh);
      if (look && look.id === channelId && !log.loaded) Object.assign(look, { stage: 'failed', error: failure });
    }
    if (look && look.id === channelId) {
      // 주소의 메시지가 이 목록에 없으면 그 앞뒤를 받을 때까지 자리를 잡지 않는다
      const { target } = look;
      if (look.opening && log.loaded && (target === null || log.messages.some((m) => m.id === target))) {
        look.opening = false;
        seekFromOpening(look, log);
        if (target !== null) goTo(look, target);
      }
      if (isVisible() && page) look.away = null;
    }
    set();
    if (failure) onRefused(failure);
    readIfSeen();
    return failure;
  };

  const goTo = (l: Look, id: string) => {
    l.target = null;
    l.go = { id, n: (l.go?.n ?? 0) + 1 };
    // 화면이 그 자리를 알릴 때까지 맨 아래를 본 것으로 치지 않는다
    l.placing = true;
  };

  /** 이어 읽은 끝이 맨 아래에 닿았다 — 그동안 온 것을 붙이고 안 읽은 자리를 찾는다 */
  const reachBottom = (l: Look, log: Log, fresh: ReadonlyMap<string, ChatMessage>, connected: RealtimeSession | null) => {
    const below = newSince(l);
    const known = new Set(log.messages.map((m) => m.id));
    log.messages = mergeMessages(log.messages, arrivedOf(log, fresh));
    log.synced = connected !== null && connected === session;
    log.loose = new Set(log.synced ? [] : [...fresh.keys()].filter((id) => !known.has(id)));
    seekFromOpening(l, log);
    // 떠 있는 버튼의 수가 그대로 이어지게 — 새로 온 첫 메시지의 바로 앞까지를 본 것으로 한다
    const first = findUnreadStart(log.messages, below, me);
    l.bottomId = first ? (log.messages.findLast((m) => m.id < first)?.id ?? null) : newestId(log.messages);
  };

  /** 주소의 메시지를 가운데 둔 구간으로 목록을 바꾼다(49-19). 지워졌으면 맨 아래로 열고 말한다 */
  const readAround = async (l: Look, id: string, after?: Promise<unknown>): Promise<void> => {
    const mine = run;
    const log = logOf(l.id);
    const seq = (log.asked += 1);
    const fresh = new Map<string, ChatMessage>();
    const connected = session;
    log.inFlight.add(fresh);
    let span: MessageSpan | null = null;
    let failure: AppError | null = null;
    try {
      span = await api.messagesAt(l.id, { around: id });
    } catch (err) {
      failure = normalizeError(err);
    }
    await after;
    const stale = mine !== run || look !== l || logs.get(l.id) !== log || seq < log.applied || l.target !== id;
    if (stale || !span) {
      landed(log, fresh);
      if (stale || !failure) return;
      if (failure.code === 'NOT_FOUND' || failure.code === 'VALIDATION_FAILED') {
        // 다른 곳의 메시지(VALIDATION_FAILED)는 지워진 것이 아니라 말하지 않는다
        l.target = null;
        if (!(await readLatest(l.id)) && failure.code === 'NOT_FOUND') onTold?.({ kind: 'messageGone' });
        return;
      }
      Object.assign(l, { stage: 'failed', error: failure });
      set();
      return onRefused(failure);
    }
    log.applied = seq;
    Object.assign(log, { loaded: true, messages: upToDate(log, span.messages), cursor: span.olderCursor, newer: span.newerCursor, synced: false, loose: new Set() });
    Object.assign(l, { stage: 'ready', error: null, opening: false, atBottom: false, older: 'idle', newer: 'idle', unreadLine: null, unreadAbove: 0, unreadLeft: 0, unreadBase: unreadOf(l.id) });
    if (isVisible()) l.away = null;
    if (log.newer === null) reachBottom(l, log, fresh, connected);
    goTo(l, id);
    landed(log, fresh);
    putMessages(l.id, log, log.messages, log.messages);
  };

  /** 보고 있는 채널을 읽는다 — 주소의 메시지가 있으면 거기로, 없으면 맨 아래 */
  const readLooked = async (l: Look, after?: Promise<unknown>): Promise<void> => {
    const { target } = l;
    const log = logs.get(l.id);
    // 끊어진 목록은 회원이 이어 읽거나 [최근 메시지로]를 누를 때 새로 읽는다
    if (target === null && log?.loaded && log.newer !== null) return void (await after);
    if (target === null) return void (await readLatest(l.id, after));
    if (log?.loaded && log.newer === null) {
      await readLatest(l.id, after);
      if (look !== l || l.target !== target) return;
    }
    await readAround(l, target, after);
  };

  /** 구독했거나 연결을 기다리지 않기로 했다 — 채널 목록과 보고 있는 채널을 새로 읽는다 */
  const reread = async (): Promise<AppError | null> => {
    const channels = readChannels();
    // 아직 목록에 없는 채널이면(주소로 바로 들어옴) 목록을 받은 뒤에 본다
    const known = look !== null && look.stage !== 'missing' && look.stage !== 'deleted' && state.channels.some((c) => c.id === look!.id);
    void thread?.sync(true);
    const reading = known ? readLooked(look!, channels) : null;
    const failure = await channels;
    await (reading ?? openLooked());
    return failure;
  };

  /* ---------- 채널 열기 ---------- */

  const lookAt = (channelId: string, target: string | null) => {
    const known = state.channels.find((c) => c.id === channelId);
    // 아래가 끊어졌거나 갈 메시지가 없는 목록은 처음부터 받는다
    const has = logs.get(channelId);
    if (has && (has.newer !== null || (target !== null && !has.messages.some((m) => m.id === target)))) logs.delete(channelId);
    const loaded = logs.get(channelId)?.loaded === true;
    look = {
      id: channelId,
      name: known?.name ?? '',
      stage: !isBigintId(channelId) ? 'missing' : loaded ? 'ready' : 'loading',
      error: null,
      opening: true,
      unreadLine: null,
      unreadAbove: 0,
      unreadLeft: 0,
      atBottom: true,
      placing: false,
      bottomId: null,
      jump: look?.id === channelId ? look.jump : 0,
      older: 'idle',
      newer: 'idle',
      latest: false,
      target,
      asked: target,
      go: null,
      unreadBase: 0,
      away: isVisible() ? null : { after: newestId(logs.get(channelId)?.messages ?? []) },
    };
  };

  const openLooked = async (): Promise<void> => {
    const mine = look;
    if (!mine || mine.stage === 'missing' || state.stage !== 'ready' || !running) return;
    if (!state.channels.some((c) => c.id === mine.id)) {
      // 방금 만들어진 채널일 수 있다 — 없다고 말하기 전에 한 번 새로 읽는다
      await readChannels();
      if (look !== mine || state.stage !== 'ready') return;
      if (!state.channels.some((c) => c.id === mine.id)) {
        mine.stage = 'missing';
        return set();
      }
    }
    await readLooked(mine);
  };

  /* ---------- 답글 (49-15) ---------- */

  /** keep = 회원이 닫은 것이 아니라 채널이나 팀이 없어졌다. 쓰던 답글은 [글 복사] 상자가 있는 동안 둔다 */
  const closeThread = (keep = false) => {
    if (!thread) return;
    if (!keep && !paused) threadMarks.flush();
    // 원래 메시지가 없으면 쓰던 답글을 보낼 곳도 없다
    if (!keep && thread.stage() === 'gone') desk.forget(thread.id);
    thread.close();
    thread = null;
  };
  const openThread = (channelId: string, id: string, target: string | null) => {
    if (thread?.id === id) {
      if (target !== null && target !== thread.asked()) thread.goTo(target);
      return;
    }
    closeThread();
    const log = logs.get(channelId);
    const root = log?.messages.find((m) => m.id === id) ?? null;
    thread = createThread(
      {
        api,
        mayAsk: () => running && !paused && state.stage === 'ready',
        session: () => session,
        changed: () => set(),
        settle: (list) => list.forEach(desk.settle),
        refused: onRefused,
        targetGone: () => onTold?.({ kind: 'messageGone' }),
        read: (replyId) => threadMarks.mark(id, replyId),
      },
      { channelId, id, root, fresh: log?.synced === true, target },
    );
    void thread.sync();
  };
  /** 보이는 입력칸을 desk에 알린다 */
  const showFields = () => desk.view([look?.id, thread?.id].filter((x) => x !== undefined), covered ? (look?.id ?? null) : null);

  /* ---------- 실시간 ---------- */

  const onEvent = (body: unknown) => {
    const e = parseChatEvent(body);
    if (!e || !running) return;
    switch (e.type) {
      case 'created': {
        const m = e.message;
        const known = logs.get(m.channelId)?.messages.some((x) => x.id === m.id) === true;
        if (!known && !m.deleted && !isMine(m, me)) setUnread(m.channelId, (n) => n + 1);
        receive(m);
        if (!logs.has(m.channelId)) desk.settle(m);
        return readIfSeen();
      }
      case 'updated': {
        const log = logs.get(e.message.channelId);
        if (thread?.id === e.message.id) thread.update(e.message);
        if (!log) return;
        // 답글이 남은 메시지를 지웠다 — 내가 지우고 먼저 뺀 것이면 그 자리를 되살린다
        const back = e.message.deleted && log.gone.delete(e.message.id);
        if (log.inFlight.size) log.edits.set(e.message.id, e.message);
        if (back || log.messages.some((m) => m.id === e.message.id)) putMessages(e.message.channelId, log, mergeMessages(log.messages, [e.message]), []);
        return;
      }
      case 'deleted':
        return dropMessage(e.channelId, e.messageId);
      case 'replyCreated':
        if (thread?.id === e.message.parentId) thread.receive(e.message);
        return desk.settle(e.message);
      case 'replyUpdated':
        return thread?.id === e.message.parentId ? thread.update(e.message) : undefined;
      case 'replyDeleted':
        return thread?.id === e.parentId ? thread.drop(e.messageId) : undefined;
      case 'threadUpdated':
        return countReplies(e.channelId, e.messageId, { replyCount: e.replyCount, lastReplyAt: e.lastReplyAt });
      case 'channelSaved': {
        const known = state.channels.some((c) => c.id === e.channelId);
        if (known) {
          if (look && look.id === e.channelId) look.name = e.name;
          return set({ channels: state.channels.map((c) => (c.id === e.channelId ? { ...c, name: e.name } : c)) });
        }
        addChannel({ id: e.channelId, name: e.name, unread: 0, muted: false });
        // 구독하기 전에 올라온 메시지가 있을 수 있다
        void readChannels();
        return;
      }
      case 'channelDeleted':
        if (state.channels.some((c) => c.id === e.channelId)) removeChannel(e.channelId);
    }
  };

  /** 지워진 메시지를 목록에서 없앤다. 답글이 남은 것이면 삭제된 자리로 둔다 */
  const dropGone = (m: ChatMessage) => {
    const { channelId, parentId } = m;
    if (parentId) {
      const known = thread?.id === parentId ? thread : null;
      known?.drop(m.id);
      const root = session === null ? rootOf(channelId, parentId) : null;
      // 이어져 있으면 서버가 남은 수를 알려 준다
      if (!root) return;
      const last = known?.last();
      const replyCount = Math.max(0, root.replyCount - 1);
      if (replyCount === 0 && root.deleted) return dropMessage(channelId, parentId);
      return countReplies(channelId, parentId, { replyCount, lastReplyAt: last === undefined ? root.lastReplyAt : (last?.createdAt ?? null) });
    }
    const now = rootOf(channelId, m.id) ?? m;
    if (now.replyCount === 0) return dropMessage(channelId, m.id);
    const left = toDeleted(now);
    if (thread?.id === m.id) thread.update(left);
    const log = logs.get(channelId);
    if (log) putMessages(channelId, log, mergeMessages(log.messages, [left]), []);
  };

  const dropMessage = (channelId: string, messageId: string) => {
    if (thread?.id === messageId) thread.vanish();
    const log = logs.get(channelId);
    if (!log) return;
    log.gone.add(messageId);
    if (look && look.id === channelId && look.unreadLine === messageId) look.unreadLine = log.messages.find((m) => m.id > messageId)?.id ?? null;
    log.messages = log.messages.filter((m) => m.id !== messageId);
    set();
  };

  const addChannel = (c: ChatChannel) => {
    if (!state.channels.some((x) => x.id === c.id)) set({ channels: [...state.channels, c] });
    follow();
  };

  // 연결은 사이트 전체의 것을 함께 쓴다. 여기서 start · stop은 이 화면의 구독을 더하고 푸는 일이다(49-17)
  const realtime = realtimeHub.join({
    onOpen(opened) {
      session = opened;
      follow();
      // 처음 여는 중이면 start가 읽는다
      if (connectWait) connectWait();
      else void reread();
    },
    onClose() {
      session = null;
      for (const log of logs.values()) log.synced = false;
      thread?.lost();
    },
    // 서버는 스레드에서 읽은 자리를 저장하지 않는다 — 보고 있는 답글의 알림이면 한 번 더 읽음을 보낸다(49-18)
    onNotification(n) {
      if (n.type === 'THREAD_REPLY' && n.parentId && n.messageId && thread?.id === n.parentId) threadMarks.again(n.parentId, n.messageId);
    },
    onEvent: (_destination, body) => onEvent(body),
    onLink: (link) => set({ link }),
    // 누구인지(me)는 세션이 먼저 묻는다
    async mayRetry() {
      const failure = await readChannels();
      if (!failure) return true;
      if (isRefusal(failure)) return false;
      throw failure;
    },
  });

  const onVisibility = () => {
    if (!running) return;
    if (!isVisible()) {
      if (look) look.away = { after: newestId(logs.get(look.id)?.messages ?? []) };
      return flushMarks();
    }
    if (paused) return;
    // 끊겨 있으면 연결된 뒤에 새로 읽는다 — 그때까지 숨어 있던 자리를 기억한다
    if (realtime.isOpen()) {
      if (look) look.away = null;
      if (state.stage === 'ready' && Date.now() - channelsReadAt >= CHAT.rereadGapMs) void rereadChannels();
    }
    readIfSeen();
    thread?.readIfSeen();
  };
  /** 저절로 하는 읽기라 세션이 먼저 누구인지 확인한다(43-14) */
  const rereadChannels = async () => {
    if ((await realtimeHub.mayRead()) && running && !paused) await readChannels();
  };

  /* ---------- 시작과 끝 ---------- */

  const connectAndRead = async (mine: number): Promise<AppError | null> => {
    await new Promise<void>((resolve) => {
      const go = () => {
        clearTimeout(timer);
        if (connectWait === go) connectWait = null;
        resolve();
      };
      const timer = setTimeout(go, CHAT.lostNoticeMs);
      connectWait = go;
      realtime.start();
    });
    return mine === run ? reread() : null;
  };

  const load = async () => {
    const mine = run;
    set({ stage: 'loading', error: null });
    const failure = await readChannels();
    if (mine !== run) return;
    if (failure) return set({ stage: 'failed', error: failure });
    await connectAndRead(mine);
    if (mine !== run) return;
    entered = true;
    set({ stage: 'ready' });
    void thread?.sync();
    if (look?.stage === 'loading') await openLooked();
    else readIfSeen();
  };

  /** 가장 새 20개를 새로 받아 맨 아래로 간다(49-19) */
  const toLatest = async (): Promise<void> => {
    const mine = look;
    if (!mine || mine.stage !== 'ready' || mine.latest || paused) return;
    if (logs.get(mine.id)?.newer != null) {
      Object.assign(mine, { latest: true, atBottom: true });
      set();
      const failure = await readLatest(mine.id);
      mine.latest = false;
      if (look !== mine) return;
      if (logs.get(mine.id)?.newer != null) {
        mine.atBottom = false;
        set();
        if (failure) onTold?.({ kind: 'latestFailed', error: failure });
        return;
      }
    }
    Object.assign(mine, { atBottom: true, placing: false, bottomId: null, target: null, jump: mine.jump + 1 });
    set();
    readIfSeen();
  };

  let member = true;
  /** 거절당한 쓰기 — 아직 팀원인지 확인한 뒤에 화면에 알린다 */
  const change = async <T>(work: Promise<T>): Promise<T> => {
    try {
      return await work;
    } catch (err) {
      const e = normalizeError(err);
      if (e.code === 'FORBIDDEN') member = (await readChannels()) === null;
      throw e;
    }
  };

  /** 지금 쓸 수 있는 입력칸. 아니면 null */
  const fieldOf = (reply: boolean): SendPlace | null => {
    if (!look || paused) return null;
    if (!reply) return look.stage === 'ready' ? { channelId: look.id, parentId: null, name: look.name } : null;
    return thread && thread.stage() !== 'gone' && thread.root() ? { channelId: look.id, parentId: thread.id, name: look.name } : null;
  };

  const renew = async (message: ChatMessage, auto: boolean): Promise<ChatMessage | null> => {
    if (paused || (auto && !(await realtimeHub.mayRead()))) throw appError('NO_ANSWER');
    let now: ChatMessage;
    try {
      now = await change(api.message(message.id));
    } catch (err) {
      if ((err as AppError).code !== 'NOT_FOUND') throw err;
      dropGone(message);
      onTold?.({ kind: 'messageGone' });
      return null;
    }
    if (now.deleted) {
      dropGone(message);
      onTold?.({ kind: 'messageGone' });
      return null;
    }
    const log = logs.get(now.channelId);
    if (log) log.messages = withNewUrls(log.messages, now);
    thread?.renew(now);
    set();
    return now;
  };

  return {
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    getState: () => state,

    /** 화면에 들어옴. stop 뒤에 다시 부를 수 있다(StrictMode) */
    start() {
      if (running) return;
      running = true;
      run += 1;
      document.addEventListener('visibilitychange', onVisibility);
      desk.deliverTo(delivered);
      showFields();
      if (!paused) void load();
    },
    /** 화면을 떠남 — 남은 읽음을 보내고, 구독을 풀고, 끊는다. 보내던 메시지는 desk가 이어서 보낸다 */
    stop() {
      document.removeEventListener('visibilitychange', onVisibility);
      if (!paused) flushMarks();
      running = false;
      run += 1;
      realtime.stop();
      session = null;
      connectWait?.();
      desk.deliverTo(null);
      desk.view([]);
      if (look && (state.stage === 'left' || look.stage === 'deleted')) desk.forgetChannel(look.id);
      if (thread?.stage() === 'gone') desk.forget(thread.id);
    },
    /** 안내 상자가 있는 동안(49-11) — 끊고 서버를 부르지 않는다. 보이던 대화는 둔다 */
    pause() {
      if (paused) return;
      paused = true;
      run += 1;
      realtime.stop();
      session = null;
      connectWait?.();
      desk.stopUploads();
      set({ link: 'ok', reconnecting: false });
    },
    resume() {
      if (!paused) return;
      paused = false;
      if (!running) return;
      run += 1;
      if (state.stage === 'ready') void connectAndRead(run);
      else if (state.stage === 'loading' || state.stage === 'failed') void load();
    },
    /** 채널 목록을 받지 못했을 때의 [다시 시도] */
    retry() {
      if (state.stage !== 'failed' || paused || !running) return;
      run += 1;
      void load();
    },
    /** [다시 연결] — 연결되지 않아도 목록은 새로 읽는다 */
    async reconnect(): Promise<void> {
      if (state.reconnecting || paused || !running) return;
      const mine = run;
      set({ reconnecting: true });
      // 연결되면 onOpen이 읽는다
      if (!(await realtime.reconnect()) && mine === run) await reread();
      if (mine === run) set({ reconnecting: false });
    },

    /** 주소의 채널 · 스레드 · 메시지를 연다. 목록만 보는 화면이면 null */
    open(channelId: string | null, at: ChatPlace = {}) {
      const threadId = channelId === null ? null : (at.thread ?? null);
      const message = at.message ?? null;
      const target = threadId === null ? message : null;
      const before = look;
      const moved = (before?.id ?? null) !== channelId;
      let reads = moved;
      if (moved) {
        if (!paused) flushMarks();
        closeThread();
        if (channelId === null) look = null;
        else lookAt(channelId, target);
      } else if (before && target !== null && target !== before.asked && before.stage !== 'deleted' && before.stage !== 'missing') {
        // 같은 채널의 다른 메시지로
        lookAt(before.id, target);
        reads = true;
      }
      if (channelId === null || threadId === null || look?.stage === 'deleted' || look?.stage === 'missing') closeThread();
      else openThread(channelId, threadId, message);
      showFields();
      if (moved && before?.stage === 'deleted') desk.forgetChannel(before.id);
      set();
      if (reads && !paused) void openLooked();
    },
    /** 답글이 대화를 덮었나(1280 미만) */
    setCovered(on: boolean) {
      if (covered === on) return;
      covered = on;
      showFields();
      readIfSeen();
    },
    /** 토스트로 말할 것을 받을 곳 */
    tellTo(fn: (t: ChatTold) => void) {
      onTold = fn;
    },
    /** 팀원 고르기의 팀원 전체. 한 번 받으면 채팅을 떠날 때까지 쓴다(49-16) */
    loadMembers(): Promise<readonly ChatPerson[]> {
      members ??= api.members(teamId).catch((err: unknown) => {
        members = null;
        onRefused(normalizeError(err));
        throw err;
      });
      return members;
    },
    /** 답글 칸의 [다시 시도] */
    retryThread: () => void thread?.sync(true),
    setThreadAtBottom: (atBottom: boolean) => thread?.setAtBottom(atBottom),
    loadOlderReplies: async (auto = false) => thread?.loadOlder(auto),
    loadNewerReplies: async (auto = false) => thread?.loadNewer(auto),
    toLatest,
    /** 대화 자리의 [다시 시도] */
    retryChannel() {
      if (look?.stage !== 'failed' || paused) return;
      Object.assign(look, { stage: 'loading', error: null });
      set();
      void openLooked();
    },
    /** 맨 아래의 가장 새 메시지가 화면에 들어왔나 — 스크롤할 때마다 알린다 */
    setAtBottom(atBottom: boolean) {
      if (!look || (look.atBottom === atBottom && !look.placing)) return;
      Object.assign(look, { atBottom, placing: false, bottomId: atBottom ? null : look.atBottom ? newestId(logs.get(look.id)?.messages ?? []) : look.bottomId });
      set();
      readIfSeen();
    },
    /** 옛 메시지 20개를 더. 실패한 뒤에는 회원이 [다시 시도]를 눌렀을 때만 부른다. auto = 화면에 들어와 저절로 */
    async loadOlder(auto = false): Promise<void> {
      const mine = look;
      const log = mine && logs.get(mine.id);
      const able = () => mine && log && look === mine && mine.stage === 'ready' && mine.older !== 'loading' && log.cursor !== null && !paused && running;
      if (!able() || (auto && !(await realtimeHub.mayRead())) || !able()) return;
      if (!mine || !log || log.cursor === null) return;
      const { cursor } = log;
      const at = run;
      mine.older = 'loading';
      set();
      try {
        const page = await api.messages(mine.id, cursor);
        mine.older = 'idle';
        // 그사이 목록을 바꿨으면 이 답은 이어지지 않는다
        if (at === run && logs.get(mine.id) === log && log.cursor === cursor) {
          const older = upToDate(log, page.messages);
          log.messages = mergeMessages(older, log.messages);
          log.cursor = page.nextCursor;
          if (mine.unreadLeft > 0) seekUnread(mine, older, mine.unreadLeft);
        }
      } catch (err) {
        mine.older = 'failed';
        onRefused(normalizeError(err));
      }
      set();
    },
    /** 아래가 끊어져 있을 때 새 메시지 쪽으로 20개를 더(49-19). 맨 아래에 닿으면 그동안 온 것을 붙인다 */
    async loadNewer(auto = false): Promise<void> {
      const mine = look;
      const log = mine && logs.get(mine.id);
      const able = () => mine && log && look === mine && mine.stage === 'ready' && mine.newer !== 'loading' && !mine.latest && log.newer !== null && !paused && running;
      if (!able() || (auto && !(await realtimeHub.mayRead())) || !able()) return;
      if (!mine || !log || log.newer === null) return;
      const cursor = log.newer;
      const at = run;
      const connected = session;
      const fresh = new Map<string, ChatMessage>();
      log.inFlight.add(fresh);
      mine.newer = 'loading';
      set();
      try {
        const span = await api.messagesAt(mine.id, { newer: cursor });
        mine.newer = 'idle';
        if (at === run && logs.get(mine.id) === log && log.newer === cursor) {
          log.messages = mergeMessages(log.messages, upToDate(log, span.messages));
          log.newer = span.newerCursor;
          if (log.newer === null) reachBottom(mine, log, fresh, connected);
        }
      } catch (err) {
        mine.newer = 'failed';
        onRefused(normalizeError(err));
      }
      landed(log, fresh);
      set();
      readIfSeen();
    },

    /** 쓰던 글을 보낸다. 'sent'가 아니면 글은 입력칸에 그대로 있다 */
    send(): SendResult {
      const place = fieldOf(false);
      if (!look || !place) return 'empty';
      const result = desk.send(place);
      if (result === 'sent' && logs.get(look.id)?.newer != null) void toLatest();
      else if (result === 'sent') {
        Object.assign(look, { atBottom: true, placing: false, bottomId: null, jump: look.jump + 1 });
        set();
      }
      return result;
    },
    /** 답글을 보낸다. 끝까지 불러오지 않았으면 불러온 뒤 붙인다(49-15) */
    sendReply(): SendResult {
      const place = fieldOf(true);
      if (!thread || !place) return 'empty';
      const result = desk.send(place);
      if (result === 'sent') void thread.toEnd();
      return result;
    },
    /** 고른 사진과 파일을 입력칸에 붙인다(49-20). 붙이지 못한 것이 있으면 그 말 */
    attach(picked: Picked, reply = false): ChatNotice | null {
      const place = fieldOf(reply);
      return place && desk.attach(place, picked);
    },
    removeFile(key: string, reply = false) {
      const place = fieldOf(reply);
      if (place) desk.removeFile(place, key);
    },
    retryFile(key: string, reply = false) {
      const place = fieldOf(reply);
      if (place) desk.retryFile(place, key);
    },
    /**
     * 첨부의 보는 주소를 새로 받아 목록에도 옮긴다(49-22). null = 이미 지워졌다 — 말하고 목록에서 뺐다. 그 밖의 실패는 AppError로 던진다.
     * auto = 사진이 깨져서 저절로
     */
    renewFiles(message: ChatMessage, auto = false): Promise<ChatMessage | null> {
      let work = renewing.get(message.id);
      if (!work) {
        work = renew(message, auto).finally(() => renewing.delete(message.id));
        renewing.set(message.id, work);
      }
      return work;
    },
    /** 보내기가 거절당했다 — 팀 · 채널 · 원래 메시지가 남았는지 확인한다(49-13) */
    checkAfterSend: (e: AppError, parentId: string | null) => {
      if (!running || paused) return;
      onRefused(e);
      if (isRefusal(e) && parentId !== null && thread?.id === parentId) void thread.sync(true);
    },
    /**
     * 내 메시지 수정. unchanged = 같은 글이라 서버를 부르지 않음, gone = 이미 삭제됨(목록에서 뺐고 고치던 글은 입력칸으로 옮겼다).
     * 그 밖의 실패는 AppError로 던진다
     */
    async edit(message: ChatMessage, text: string): Promise<'saved' | 'unchanged' | 'gone'> {
      const content = normalizeMessage(text);
      if (content === message.content) return 'unchanged';
      try {
        const saved = await change(api.edit(message.id, content));
        if (thread) thread.update(saved);
        const log = logs.get(message.channelId);
        if (log?.messages.some((m) => m.id === saved.id)) {
          if (log.inFlight.size) log.edits.set(saved.id, saved);
          putMessages(message.channelId, log, mergeMessages(log.messages, [saved]), []);
        }
        return 'saved';
      } catch (err) {
        if ((err as AppError).code !== 'NOT_FOUND') throw err;
        dropGone(message);
        if (content) desk.putBack(message, content);
        return 'gone';
      }
    },
    /** 고치는 중에 그 메시지가 삭제됐다는 소식이 왔다 — 고치던 글을 입력칸 앞에 옮긴다(49-9) */
    putBack(message: ChatMessage, text: string) {
      const content = normalizeMessage(text);
      if (content) desk.putBack(message, content);
    },
    /** 마지막 FORBIDDEN 뒤에 물어 아직 팀원인 것을 확인했나 — 팀을 다시 받아도 되는지(49-12) */
    isStillMember: () => member && state.stage === 'ready',
    /** 내 메시지 삭제. gone = 이미 삭제됨 */
    async remove(message: ChatMessage): Promise<'deleted' | 'gone'> {
      let result: 'deleted' | 'gone' = 'deleted';
      try {
        await change(api.remove(message.id));
      } catch (err) {
        if ((err as AppError).code !== 'NOT_FOUND') throw err;
        result = 'gone';
      }
      dropGone(message);
      return result;
    },

    /** 채널 만들기(팀장). 만든 채널을 화면이 연다 */
    async createChannel(name: string): Promise<ChatChannel> {
      try {
        const channel = await change(api.createChannel(teamId, name));
        addChannel(channel);
        return channel;
      } catch (err) {
        const { code } = err as AppError;
        if (code === 'CHAT_CHANNEL_LIMIT_EXCEEDED' || code === 'NOT_FOUND') void readChannels();
        throw err;
      }
    },
    /** 이름 바꾸기(팀장). gone = 이미 삭제된 채널(목록에서 뺐다) */
    async renameChannel(channelId: string, name: string): Promise<'saved' | 'gone'> {
      try {
        const saved = await change(api.renameChannel(channelId, name));
        if (look && look.id === channelId) look.name = saved.name;
        set({ channels: state.channels.map((c) => (c.id === channelId ? { ...c, name: saved.name } : c)) });
        return 'saved';
      } catch (err) {
        if ((err as AppError).code !== 'NOT_FOUND') throw err;
        removeChannel(channelId);
        return 'gone';
      }
    },
    /** 이 채널의 알림을 끄거나 켠다(49-17). 안 읽은 수는 그대로 센다. gone = 이미 삭제된 채널(목록에서 뺐다) */
    async setMuted(channelId: string, muted: boolean): Promise<'saved' | 'gone'> {
      try {
        const saved = await change(api.setMuted(channelId, muted));
        set({ channels: state.channels.map((c) => (c.id === channelId ? { ...c, muted: saved.muted } : c)) });
        return 'saved';
      } catch (err) {
        if ((err as AppError).code !== 'NOT_FOUND') throw err;
        removeChannel(channelId);
        return 'gone';
      }
    },
    /** 채널 삭제(팀장). 끝나면 화면이 맨 위 채널이나 목록으로 간다 */
    async deleteChannel(channelId: string): Promise<'deleted' | 'gone'> {
      deleting.add(channelId);
      let result: 'deleted' | 'gone' = 'deleted';
      try {
        await change(api.deleteChannel(channelId));
      } catch (err) {
        if ((err as AppError).code !== 'NOT_FOUND') {
          deleting.delete(channelId);
          throw err;
        }
        result = 'gone';
      }
      if (result === 'gone') deleting.delete(channelId);
      removeChannel(channelId);
      if (result === 'deleted') desk.forgetChannel(channelId);
      return result;
    },
  };
}
