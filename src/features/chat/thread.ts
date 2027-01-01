/**
 * 열어 둔 스레드 하나의 답글 (흐름문구 49-15 · 49-18 · 49-19). teamChat.ts가 갖고 있고 닫으면 버린다. 쓰던 답글은 desk.ts에 남는다.
 *
 * - 오래된 것부터 20개씩 받는다. 새 답글은 끝까지 불러왔을 때(newer === null)만 바로 붙인다. 아니면 [답글 더 보기]가 가져온다
 * - 끊긴 동안의 소식은 오지 않는다. 이어지면 원래 메시지를 다시 묻고, 빈틈이 없던 마지막 답글(sure)부터 이어 읽는다
 */
import { keepUrls, mergeMessages, withNewUrls, type ChatMessage, type MessageSpan } from '@/domain/chatMessages';
import { CHAT } from '@/domain/chatRules';
import { normalizeError, type AppError } from '@/shared/api/errors';
import type { RealtimeSession } from '@/shared/api/realtime';
import { realtimeHub } from '@/shared/api/realtimeHub';
import type { ChatApi, SpanAt } from './api';

/** gone = 원래 메시지가 없다. failed = 답글을 받지 못했다(error). 원래 메시지를 알면 loading · failed에도 root가 있다 */
export type ThreadStage = 'loading' | 'ready' | 'failed' | 'gone';
export type MoreState = 'more' | 'loading' | 'failed' | 'end';
/** 그 메시지로 간다. n이 바뀌면 다시 간다 */
export type GoTo = { id: string; n: number };

export type ThreadView = {
  /** 원래 메시지 id */
  id: string;
  stage: ThreadStage;
  error: AppError | null;
  root: ChatMessage | null;
  /** 오래된 것이 앞 */
  messages: readonly ChatMessage[];
  /** 받은 수가 아니라 전체 수 */
  count: number;
  older: MoreState;
  newer: MoreState;
  /** 바뀌면 맨 아래로 간다(내가 보냄) */
  jump: number;
  go: GoTo | null;
};

export type ThreadHost = {
  api: ChatApi;
  /** 지금 서버를 불러도 되나 — 화면에 있고 안내 상자가 없다 */
  mayAsk(): boolean;
  session(): RealtimeSession | null;
  changed(): void;
  /** 다시 읽은 답글 — 보내던 줄을 바꾼다 */
  settle(list: readonly ChatMessage[]): void;
  refused(e: AppError): void;
  /** 주소의 답글이 이미 지워졌다 */
  targetGone(): void;
  /** 이 답글까지 읽었다 */
  read(replyId: string): void;
};

export type Thread = ReturnType<typeof createThread>;

const newestId = (list: readonly ChatMessage[]) => list[list.length - 1]?.id ?? null;
const isMissing = (e: AppError) => e.code === 'NOT_FOUND' || e.code === 'VALIDATION_FAILED';

/** root = 대화에서 이미 알고 있는 원래 메시지, fresh = 그것을 다시 묻지 않아도 된다 */
export function createThread(host: ThreadHost, o: { channelId: string; id: string; root: ChatMessage | null; fresh: boolean; target: string | null }) {
  const { api } = host;
  const { id: rootId, channelId } = o;
  let stage: ThreadStage = 'loading';
  let error: AppError | null = null;
  let root = o.root;
  let rootFresh = o.fresh && root !== null;
  let messages: readonly ChatMessage[] = [];
  let loaded = false;
  let olderCursor: string | null = null;
  let newerCursor: string | null = null;
  let older: 'idle' | 'loading' | 'failed' = 'idle';
  let newer: 'idle' | 'loading' | 'failed' = 'idle';
  let jump = 0;
  let go: GoTo | null = null;
  let target = o.target;
  let asked = o.target;
  let atBottom = false;
  /** 화면이 아직 자리를 알리지 않았다 — 맨 아래를 본 것으로 치지 않는다 */
  let placing = true;
  let closed = false;
  /** 이어진 연결에서 끝까지 읽어 빈틈이 없다 */
  let synced = false;
  /** 여기까지는 빈틈이 없다 */
  let sure: string | null = null;
  /** 목록을 새로 읽을 때마다 새 값. 그 전에 나간 조회의 답을 버린다 */
  let turn = 0;
  /** 나가 있는 조회의 수와 그 사이에 온 답글 · 수정 */
  let reading = 0;
  const arrived = new Map<string, ChatMessage>();
  const edits = new Map<string, ChatMessage>();
  const gone = new Set<string>();
  let syncing: Promise<void> | null = null;
  let pulling: Promise<boolean> | null = null;

  /** 조회 하나. 끝날 때까지 온 답글과 수정을 모아 둔다 */
  const during = async <T>(work: () => Promise<T>): Promise<T> => {
    reading += 1;
    try {
      return await work();
    } finally {
      reading -= 1;
      if (reading === 0) {
        arrived.clear();
        edits.clear();
      }
    }
  };
  const clean = (list: readonly ChatMessage[]) => {
    const kept = list.filter((m) => !gone.has(m.id));
    return mergeMessages(kept, kept.flatMap((m) => edits.get(m.id) ?? []));
  };
  /** 끝까지 읽었다 — 읽는 동안 온 것을 붙인다 */
  const joinArrived = (connected: RealtimeSession | null) => {
    sure = newestId(messages);
    if (newerCursor !== null) {
      synced = false;
      return;
    }
    messages = mergeMessages(messages, clean([...arrived.values()]));
    synced = connected !== null && connected === host.session();
    if (synced) sure = newestId(messages);
  };

  const readIfSeen = () => {
    const newest = newestId(messages);
    if (stage === 'ready' && newerCursor === null && atBottom && !placing && newest && host.mayAsk() && document.visibilityState === 'visible') host.read(newest);
  };

  const vanish = () => {
    turn += 1;
    stage = 'gone';
    root = null;
    messages = [];
    host.changed();
  };

  const readRoot = async () => {
    const m = await api.message(rootId);
    // 다른 채널의 메시지이거나 답글이면 이 채널의 스레드가 아니다
    if (m.channelId !== channelId || m.parentId !== null) return null;
    return m;
  };

  /** 처음 여는 구간. 주소의 답글이 지워졌으면 처음부터 */
  const readFirst = async (): Promise<{ span: MessageSpan; missed: boolean }> => {
    if (target === null) return { span: await api.thread(rootId), missed: false };
    try {
      return { span: await api.thread(rootId, { around: target }), missed: false };
    } catch (err) {
      const e = normalizeError(err);
      if (!isMissing(e)) throw e;
      target = null;
      return { span: await api.thread(rootId), missed: e.code === 'NOT_FOUND' };
    }
  };

  const refusedBy = (err: unknown) => {
    const e = normalizeError(err);
    if (isMissing(e)) vanish();
    else if (!loaded) {
      stage = 'failed';
      error = e;
      host.changed();
    }
    host.refused(e);
  };

  const load = () =>
    during(async () => {
      const mine = (turn += 1);
      const connected = host.session();
      try {
        const [now, first] = await Promise.all([rootFresh ? root : readRoot(), readFirst()]);
        if (mine !== turn || closed) return;
        if (!now) return vanish();
        // 읽는 동안 온 수정과 답글 수가 더 새것이다
        const latest = clean([now])[0] ?? now;
        root = root ? keepUrls(root, latest) : latest;
        rootFresh = true;
        messages = clean(first.span.messages);
        olderCursor = first.span.olderCursor;
        newerCursor = first.span.newerCursor;
        loaded = true;
        stage = 'ready';
        error = null;
        joinArrived(connected);
        if (target !== null) go = { id: target, n: (go?.n ?? 0) + 1 };
        target = null;
        host.changed();
        host.settle(messages);
        if (first.missed) host.targetGone();
      } catch (err) {
        if (mine === turn && !closed) refusedBy(err);
      }
    });

  /** 다시 이어졌다 — 원래 메시지와, 빈틈이 없던 자리부터의 답글을 새로 읽는다. 끝까지 보고 있었으면 끝까지(다섯 번) */
  const refresh = () =>
    during(async () => {
      const mine = (turn += 1);
      const connected = host.session();
      const wasEnd = newerCursor === null;
      newer = 'idle';
      try {
        const [now, first] = await Promise.all([
          readRoot(),
          sure === null
            ? api.thread(rootId)
            : api.thread(rootId, { around: sure }).catch((err: unknown) => {
                if (isMissing(normalizeError(err))) return api.thread(rootId);
                throw err;
              }),
        ]);
        if (mine !== turn || closed) return;
        if (!now) return vanish();
        const latest = clean([now])[0] ?? now;
        root = root ? keepUrls(root, latest) : latest;
        const from = first.messages[0]?.id;
        const kept = from === undefined || first.olderCursor === null ? [] : messages.filter((m) => m.id < from);
        const known = new Map(messages.map((m) => [m.id, m]));
        messages = mergeMessages(
          kept,
          clean(first.messages).map((m) => (known.has(m.id) ? keepUrls(known.get(m.id)!, m) : m)),
        );
        if (!kept.length) olderCursor = first.olderCursor;
        newerCursor = first.newerCursor;
        for (let read = 1; wasEnd && newerCursor !== null && read < CHAT.catchUpPages; read += 1) {
          const span = await api.thread(rootId, { newer: newerCursor });
          if (mine !== turn || closed) return;
          messages = mergeMessages(messages, clean(span.messages));
          newerCursor = span.newerCursor;
        }
        joinArrived(connected);
        host.changed();
        host.settle(messages);
        readIfSeen();
      } catch (err) {
        if (mine === turn && !closed) refusedBy(err);
      }
    });

  /** 저절로 하는 읽기면 세션이 먼저 누구인지 확인한다(43-14) */
  const mayRead = async (auto: boolean) => host.mayAsk() && (!auto || (await realtimeHub.mayRead())) && host.mayAsk() && !closed;

  /** 이쪽으로 20개 더. 받았으면 true */
  const pull = async (side: 'older' | 'newer'): Promise<boolean> => {
    const cursor = side === 'older' ? olderCursor : newerCursor;
    if (cursor === null) return false;
    const mine = turn;
    const connected = host.session();
    const at: SpanAt = side === 'older' ? { older: cursor } : { newer: cursor };
    const say = (s: typeof older) => {
      if (side === 'older') older = s;
      else newer = s;
    };
    say('loading');
    host.changed();
    return during(async () => {
      try {
        const span = await api.thread(rootId, at);
        say('idle');
        if (mine !== turn || closed) {
          host.changed();
          return false;
        }
        messages = mergeMessages(messages, clean(span.messages));
        if (side === 'older') olderCursor = span.olderCursor;
        else {
          newerCursor = span.newerCursor;
          joinArrived(connected);
        }
        host.changed();
        host.settle(span.messages);
        return true;
      } catch (err) {
        if (mine === turn && !closed) {
          say('failed');
          const e = normalizeError(err);
          if (isMissing(e)) vanish();
          else host.changed();
          host.refused(e);
        }
        return false;
      }
    });
  };
  const pullNewer = async (): Promise<boolean> => {
    await syncing;
    pulling ??= pull('newer').finally(() => {
      pulling = null;
    });
    return pulling;
  };

  /** 처음 받거나, 다시 이어진 뒤(again) 새로 읽는다. 이미 하는 중이면 새로 하지 않는다 */
  const sync = async (again = false): Promise<void> => {
    if (closed || stage === 'gone' || !host.mayAsk()) return;
    if (!again && (loaded || syncing)) return syncing ?? undefined;
    if (stage === 'failed') {
      stage = 'loading';
      error = null;
      host.changed();
    }
    const mine = loaded ? refresh() : load();
    syncing = mine;
    await mine;
    if (syncing === mine) syncing = null;
  };

  return {
    id: rootId,
    /** 주소의 답글로 이미 갔거나 가는 중이다 */
    asked: () => asked,
    stage: () => stage,
    root: () => root,
    view(): ThreadView {
      const side = (cursor: string | null, s: typeof older): MoreState => (cursor === null ? 'end' : s === 'idle' ? 'more' : s);
      const count = loaded && olderCursor === null && newerCursor === null ? messages.length : Math.max(root?.replyCount ?? 0, messages.length);
      return { id: rootId, stage, error, root, messages, count, older: side(olderCursor, older), newer: side(newerCursor, newer), jump, go };
    },

    sync,
    /** 열린 채로 다른 답글로 간다 */
    goTo(replyId: string) {
      asked = replyId;
      if (loaded && messages.some((m) => m.id === replyId)) {
        go = { id: replyId, n: (go?.n ?? 0) + 1 };
        return host.changed();
      }
      target = replyId;
      loaded = false;
      placing = true;
      stage = 'loading';
      host.changed();
      void sync(true);
    },
    /** 연결이 끊겼다 */
    lost() {
      synced = false;
    },
    close() {
      closed = true;
      turn += 1;
    },

    /** 답글 하나가 왔다 — 실시간 소식 · 보내기의 답 */
    receive(m: ChatMessage) {
      if (gone.has(m.id) || stage === 'gone') return;
      if (reading > 0) arrived.set(m.id, m);
      if (!loaded || newerCursor !== null) return;
      messages = mergeMessages(messages, [m]);
      if (synced) sure = newestId(messages);
      host.changed();
      readIfSeen();
    },
    /** 고친 답글이나 원래 메시지 */
    update(m: ChatMessage) {
      if (reading > 0) edits.set(m.id, m);
      if (m.id === rootId) root = root ? mergeMessages([root], [m])[0]! : root;
      else if (messages.some((x) => x.id === m.id)) messages = mergeMessages(messages, [m]);
      else return;
      host.changed();
    },
    /** 사진과 파일의 주소를 새로 받았다 */
    renew(m: ChatMessage) {
      if (m.id === rootId) root = root && withNewUrls([root], m)[0]!;
      else messages = withNewUrls(messages, m);
      host.changed();
    },
    /** 답글이 지워졌다 */
    drop(replyId: string) {
      gone.add(replyId);
      messages = messages.filter((m) => m.id !== replyId);
      if (sure === replyId) sure = messages.findLast((m) => m.id < replyId)?.id ?? null;
      host.changed();
    },
    /** 원래 메시지의 답글 수가 바뀌었다 */
    count(replyCount: number, lastReplyAt: string | null) {
      if (!root) return;
      root = { ...root, replyCount, lastReplyAt };
      if (reading > 0) edits.set(rootId, root);
      host.changed();
    },
    vanish,
    /** 남은 답글 가운데 마지막. 끝까지 불러오지 않았으면 undefined */
    last: (): ChatMessage | null | undefined => (loaded && newerCursor === null ? (messages[messages.length - 1] ?? null) : undefined),

    setAtBottom(now: boolean) {
      if (stage !== 'ready') return;
      atBottom = now;
      placing = false;
      readIfSeen();
    },
    readIfSeen,
    async loadOlder(auto = false): Promise<void> {
      const busy = () => stage !== 'ready' || older === 'loading';
      if (busy() || !(await mayRead(auto)) || busy()) return;
      await pull('older');
    },
    async loadNewer(auto = false): Promise<void> {
      if (stage !== 'ready' || pulling || !(await mayRead(auto))) return;
      await pullNewer();
    },
    /** 내가 보냈다 — 끝까지 불러온 뒤 맨 아래로 간다 */
    async toEnd(): Promise<void> {
      await syncing;
      while (newerCursor !== null && !closed && (await pullNewer()));
      if (closed || newerCursor !== null) return;
      jump += 1;
      host.changed();
    },
  };
}
