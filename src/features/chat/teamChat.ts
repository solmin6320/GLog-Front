/**
 * 팀 하나의 채팅 상태 (흐름문구 49-6 ~ 49-10) — 구독 → 조회 → 합치기, 안 읽은 수와 자리, 읽음, 옛 메시지, 채널, 팀을 떠남.
 * React 밖에 둔다: 실시간 소식 · 타이머 · 여러 조회의 답이 저마다 다른 때에 와서, 늘 지금 값을 보고 바꿔야 한다. 화면은 hooks.ts로 본다.
 *
 * - 순서: teamChannels로 팀원 확인 → 연결 · 구독 → teamChannels와 chatMessages를 다시 읽어 id로 합친다.
 *   3초 안에 연결되지 않으면 기다리지 않고 읽고, 나중에 연결되면 다시 읽는다. 끊긴 동안의 소식은 오지 않으므로 이어질 때마다 다시 읽는다
 * - 보내는 줄 · 쓰던 글은 desk.ts에 있다
 */
import {
  applyLatest,
  findUnreadStart,
  firstUnreadAfter,
  isMine,
  joinsUp,
  mergeMessages,
  type ChatMessage,
  type MessagePage,
} from '@/domain/chatMessages';
import { CHAT } from '@/domain/chatRules';
import { normalizeMessage } from '@/domain/chatText';
import { chatTopics, parseChatEvent } from '@/shared/api/chatEvents';
import { normalizeError, type AppError } from '@/shared/api/errors';
import type { RealtimeLink, RealtimeSession } from '@/shared/api/realtime';
import { realtimeHub } from '@/shared/api/realtimeHub';
import { isBigintId } from '@/shared/lib/ids';
import type { ChatChannel } from './api';
import type { MemberChat, SendResult } from './desk';
import { createReadMarks } from './readMarks';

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
  /** 바뀌면 맨 아래로 간다(내가 보냄 · 이어 읽지 못해 목록을 바꿈) */
  jump: number;
  older: 'more' | 'loading' | 'failed' | 'end';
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
};

/** 채널마다 가진 메시지. 다른 채널로 가도 남는다 */
type Log = {
  loaded: boolean;
  messages: readonly ChatMessage[];
  cursor: string | null;
  /** 지금 나가 있는 조회마다, 그 사이에 실시간이나 보내기의 답으로 온 id */
  inFlight: Set<Set<string>>;
  /** 조회가 나가 있는 동안 온 수정 — 아직 목록에 없는 메시지의 것도 잃지 않게 */
  edits: Map<string, ChatMessage>;
  /** 삭제된 id. 삭제되기 전에 만들어진 답에 섞여 와도 다시 그리지 않는다 */
  gone: Set<string>;
  /** 이어진 연결에서 읽어 빈틈이 없다. 끊기면 false */
  synced: boolean;
  /** 빈틈이 있을 수 있는 동안 받은 id — 새로 읽은 것과 이어지는지 볼 때 뺀다 */
  loose: Set<string>;
  asked: number;
  applied: number;
};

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
  /** 탭이 숨을 때의 가장 새 메시지. 그 뒤 처음 온 남의 메시지 위로 줄을 옮기면 null이 된다 */
  away: { after: string | null } | null;
};

const INITIAL: TeamChatState = { stage: 'loading', error: null, channels: [], link: 'ok', reconnecting: false, channel: null };

const isVisible = () => document.visibilityState === 'visible';
const newestId = (list: readonly ChatMessage[]) => list[list.length - 1]?.id ?? null;
const isRefusal = (e: AppError) => e.code === 'FORBIDDEN' || e.code === 'NOT_FOUND';

export type TeamChat = ReturnType<typeof createTeamChat>;

export function createTeamChat({ api, desk, memberId: me }: MemberChat, teamId: string) {
  let state = INITIAL;
  const listeners = new Set<() => void>();
  const logs = new Map<string, Log>();
  let look: Look | null = null;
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

  const marks = createReadMarks((channelId, messageId) =>
    api.markRead(channelId, messageId).catch((err: unknown) => {
      onRefused(normalizeError(err));
      throw err;
    }),
  );

  /* ---------- 상태 ---------- */

  const emit = () => {
    for (const fn of [...listeners]) fn();
  };
  const viewOf = (l: Look | null): ChannelView | null => {
    if (!l) return null;
    const log = l.stage === 'ready' ? logs.get(l.id) : undefined;
    const messages = log?.messages ?? [];
    const newBelow = l.atBottom ? 0 : messages.filter((m) => !m.deleted && !isMine(m, me) && (l.bottomId === null || m.id > l.bottomId)).length;
    const older = log && log.cursor !== null ? (l.older === 'idle' ? 'more' : l.older) : 'end';
    return { id: l.id, name: l.name, stage: l.stage, error: l.error, messages, unreadLine: l.unreadLine, unreadAbove: l.unreadAbove, newBelow, jump: l.jump, older, opening: l.opening };
  };
  const set = (patch: Partial<TeamChatState> = {}) => {
    state = { ...state, ...patch, channel: viewOf(look) };
    emit();
  };
  const setUnread = (channelId: string, next: (n: number) => number) =>
    set({ channels: state.channels.map((c) => (c.id === channelId ? { ...c, unread: next(c.unread) } : c)) });

  const logOf = (channelId: string): Log => {
    let log = logs.get(channelId);
    if (!log) {
      log = { loaded: false, messages: [], cursor: null, inFlight: new Set(), edits: new Map(), gone: new Set(), synced: false, loose: new Set(), asked: 0, applied: 0 };
      logs.set(channelId, log);
    }
    return log;
  };
  const isLooking = (channelId: string) => look?.id === channelId;

  /* ---------- 읽음과 안 읽은 자리 ---------- */

  const readIfSeen = () => {
    if (!look || look.stage !== 'ready' || look.opening || look.placing || !look.atBottom || paused || !isVisible()) return;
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
    for (const c of state.channels) {
      marks.forget(c.id);
      // 보고 있던 채널에 쓰던 글은 [글 복사] 상자가 있는 동안 둔다
      if (!isLooking(c.id)) desk.forget(c.id);
    }
    logs.clear();
    if (look) Object.assign(look, { name: '', stage: 'loading', error: null, unreadLine: null, unreadAbove: 0 });
    set({ stage, error: null, channels: [], link: 'ok', reconnecting: false });
  };

  const removeChannel = (channelId: string) => {
    logs.delete(channelId);
    marks.forget(channelId);
    if (look && look.id === channelId && !deleting.has(channelId)) Object.assign(look, { stage: 'deleted', error: null, unreadLine: null, unreadAbove: 0 });
    else if (!isLooking(channelId)) desk.forget(channelId);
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

  /** 실시간이나 보내기의 답으로 온 메시지 하나 */
  const receive = (m: ChatMessage) => {
    const log = logs.get(m.channelId);
    if (!log || log.gone.has(m.id)) return;
    for (const fresh of log.inFlight) fresh.add(m.id);
    if (!log.synced) log.loose.add(m.id);
    putMessages(m.channelId, log, mergeMessages(log.messages, [m]), [m]);
  };

  const solidOf = (log: Log, fresh?: ReadonlySet<string>) => log.messages.filter((m) => !log.loose.has(m.id) && !fresh?.has(m.id));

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

  /** 맨 아래쪽을 새로 읽어 합친다. after = 함께 나간 채널 목록 — 안 읽은 자리를 그 수로 찾는다 */
  const readLatest = async (channelId: string, after?: Promise<unknown>): Promise<void> => {
    const mine = run;
    const log = logOf(channelId);
    const seq = (log.asked += 1);
    const fresh = new Set<string>();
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
    log.inFlight.delete(fresh);
    if (isStale()) {
      if (!log.inFlight.size) log.edits.clear();
      return;
    }
    if (page) {
      log.applied = seq;
      const arrived = { ...page, messages: mergeMessages(page.messages.filter((m) => !log.gone.has(m.id)), page.messages.flatMap((m) => log.edits.get(m.id) ?? [])) };
      const solid = solidOf(log, fresh);
      const replaced = log.loaded && solid.length > 0 && !joinsUp(solid, page);
      const next = applyLatest(log.messages, log.cursor, arrived, fresh, solid);
      log.loaded = true;
      // 구독한 뒤에 읽기 시작했고 그 연결이 그대로여야 빈틈이 없다
      log.synced = connected !== null && connected === session;
      log.loose = new Set(log.synced ? [] : [...fresh].filter((id) => !arrived.messages.some((m) => m.id === id)));
      log.cursor = next.nextCursor;
      if (look && look.id === channelId) {
        if (look.stage === 'loading' || look.stage === 'failed') Object.assign(look, { stage: 'ready', error: null });
        if (replaced) {
          look.older = 'idle';
          if (!look.atBottom) Object.assign(look, { atBottom: true, bottomId: null, jump: look.jump + 1 });
        }
      }
      if (!log.inFlight.size) log.edits.clear();
      putMessages(channelId, log, next.messages, arrived.messages);
      if (look && look.id === channelId && replaced && look.unreadLeft > 0) look.opening = true;
    } else if (look && look.id === channelId && !log.loaded) {
      Object.assign(look, { stage: 'failed', error: failure });
    }
    if (look && look.id === channelId) {
      if (look.opening && log.loaded) {
        look.opening = false;
        const count = state.channels.find((c) => c.id === channelId)?.unread ?? 0;
        seekUnread(look, log.messages, count);
        look.unreadAbove = look.unreadLeft > 0 ? count : 0;
        look.placing = look.unreadLine !== null;
      }
      if (isVisible() && page) look.away = null;
    }
    set();
    if (failure) onRefused(failure);
    readIfSeen();
  };

  /** 구독했거나 연결을 기다리지 않기로 했다 — 채널 목록과 보고 있는 채널을 새로 읽는다 */
  const reread = async (): Promise<AppError | null> => {
    const channels = readChannels();
    // 아직 목록에 없는 채널이면(주소로 바로 들어옴) 목록을 받은 뒤에 본다
    const known = look !== null && look.stage !== 'missing' && look.stage !== 'deleted' && state.channels.some((c) => c.id === look!.id);
    const reading = known ? readLatest(look!.id, channels) : null;
    const failure = await channels;
    await (reading ?? openLooked());
    return failure;
  };

  /* ---------- 채널 열기 ---------- */

  const lookAt = (channelId: string) => {
    const known = state.channels.find((c) => c.id === channelId);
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
      jump: 0,
      older: 'idle',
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
    await readLatest(mine.id);
  };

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
        if (!log) return;
        if (log.inFlight.size) log.edits.set(e.message.id, e.message);
        if (log.messages.some((m) => m.id === e.message.id)) putMessages(e.message.channelId, log, mergeMessages(log.messages, [e.message]), []);
        return;
      }
      case 'deleted':
        return dropMessage(e.channelId, e.messageId);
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

  const dropMessage = (channelId: string, messageId: string) => {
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
      return marks.flush();
    }
    if (paused) return;
    // 끊겨 있으면 연결된 뒤에 새로 읽는다 — 그때까지 숨어 있던 자리를 기억한다
    if (realtime.isOpen()) {
      if (look) look.away = null;
      if (state.stage === 'ready' && Date.now() - channelsReadAt >= CHAT.rereadGapMs) void readChannels();
    }
    readIfSeen();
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
    if (look?.stage === 'loading') await openLooked();
    else readIfSeen();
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
      desk.deliverTo(receive);
      desk.view(look?.id ?? null);
      if (!paused) void load();
    },
    /** 화면을 떠남 — 남은 읽음을 보내고, 구독을 풀고, 끊는다. 보내던 메시지는 desk가 이어서 보낸다 */
    stop() {
      document.removeEventListener('visibilitychange', onVisibility);
      if (!paused) marks.flush();
      running = false;
      run += 1;
      realtime.stop();
      session = null;
      connectWait?.();
      desk.deliverTo(null);
      desk.view(null);
      if (look && (state.stage === 'left' || look.stage === 'deleted')) desk.forget(look.id);
    },
    /** 안내 상자가 있는 동안(49-11) — 끊고 서버를 부르지 않는다. 보이던 대화는 둔다 */
    pause() {
      if (paused) return;
      paused = true;
      run += 1;
      realtime.stop();
      session = null;
      connectWait?.();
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

    /** 주소의 채널을 연다. 목록만 보는 화면이면 null */
    open(channelId: string | null) {
      if (look?.id === channelId || (!look && channelId === null)) return;
      if (!paused) marks.flush();
      const before = look;
      desk.view(channelId);
      if (before?.stage === 'deleted') desk.forget(before.id);
      if (channelId === null) look = null;
      else lookAt(channelId);
      set();
      if (!paused) void openLooked();
    },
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
      Object.assign(look, { atBottom, placing: false, bottomId: atBottom ? null : newestId(logs.get(look.id)?.messages ?? []) });
      set();
      readIfSeen();
    },
    /** 옛 메시지 20개를 더. 실패한 뒤에는 회원이 [다시 시도]를 눌렀을 때만 부른다 */
    async loadOlder(): Promise<void> {
      const mine = look;
      const log = mine && logs.get(mine.id);
      if (!mine || !log || mine.stage !== 'ready' || mine.older === 'loading' || log.cursor === null || paused) return;
      const { cursor } = log;
      const at = run;
      mine.older = 'loading';
      set();
      try {
        const page = await api.messages(mine.id, cursor);
        mine.older = 'idle';
        // 그사이 목록을 바꿨으면 이 답은 이어지지 않는다
        if (at === run && logs.get(mine.id) === log && log.cursor === cursor) {
          const older = page.messages.filter((m) => !log.gone.has(m.id));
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

    /** 쓰던 글을 보낸다. 'sent'가 아니면 글은 입력칸에 그대로 있다 */
    send(): SendResult {
      if (!look || look.stage !== 'ready' || paused) return 'empty';
      const result = desk.send({ id: look.id, name: look.name });
      if (result === 'sent') {
        Object.assign(look, { atBottom: true, placing: false, bottomId: null, jump: look.jump + 1 });
        set();
      }
      return result;
    },
    /** 보내기가 거절당했다 — 팀이나 채널이 남았는지 확인한다(49-13) */
    checkAfterSend: (e: AppError) => {
      if (running && !paused) onRefused(e);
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
        const log = logs.get(message.channelId);
        if (log?.messages.some((m) => m.id === saved.id)) {
          if (log.inFlight.size) log.edits.set(saved.id, saved);
          putMessages(message.channelId, log, mergeMessages(log.messages, [saved]), []);
        }
        return 'saved';
      } catch (err) {
        if ((err as AppError).code !== 'NOT_FOUND') throw err;
        dropMessage(message.channelId, message.id);
        desk.putBack(message.channelId, content);
        return 'gone';
      }
    },
    /** 고치는 중에 그 메시지가 삭제됐다는 소식이 왔다 — 고치던 글을 입력칸 앞에 옮긴다(49-9) */
    putBack(channelId: string, text: string) {
      const content = normalizeMessage(text);
      if (content) desk.putBack(channelId, content);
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
      dropMessage(message.channelId, message.id);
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
      if (result === 'deleted') desk.forget(channelId);
      return result;
    },
  };
}
