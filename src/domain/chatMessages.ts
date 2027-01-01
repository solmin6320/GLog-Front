/**
 * 메시지 목록 규칙 (흐름문구 49-5 · 49-7 · 49-10) — 합치기, 안 읽은 자리, 화면에 그릴 차례.
 * 목록은 늘 오래된 것이 앞이다. 서버와 같이 id(Mongo ObjectId) 차례로 세운다.
 */
import { formatFullDate } from '@/shared/lib/format';
import { kstPartsOf, parseServerDateTime } from '@/shared/lib/kst';
import { isUrlOld } from './chatFiles';
import { CHAT } from './chatRules';

export type ChatPerson = { id: string; nickname: string; githubLogin: string; profileImageUrl: string | null };

/** 사진 · 파일 하나 (49-22) */
export type ChatAttachment = {
  id: string;
  /** IMAGE = 그림으로 보인다, FILE = 내려받기만 */
  kind: 'IMAGE' | 'FILE';
  /** 늘 있다 */
  name: string;
  /** 바이트 */
  size: number;
  /** 보는 주소. 1시간 뒤에는 열리지 않는다 */
  url: string;
  /** 내려받는 주소. 사진도 이것은 열리지 않고 내려받는다. 1시간 */
  downloadUrl: string;
  /** 주소를 받은 때(이 기기의 시각) */
  receivedAt: number;
};

/** 이슈 소식 (49-23) */
export type ChatBot = { repo: string; issueNumber: number | null; issueUrl: string | null };

export type ChatMessage = {
  id: string;
  channelId: string;
  /** 답글이면 원래(최상위) 메시지 id */
  parentId: string | null;
  /** 삭제된 자리 · 이슈 소식 · 모르는 회원이면 null */
  author: ChatPerson | null;
  /** 이슈 소식이면 있다 */
  bot: ChatBot | null;
  content: string;
  /** 보낼 때 부른 팀원 — 쓴 사람과 수정으로 새로 부른 사람은 없다 */
  mentions: readonly ChatPerson[];
  /** @전체 · @all */
  mentionAll: boolean;
  /** 남은 답글 수와 마지막 답글 시각. 답글 자신은 늘 0 · null */
  replyCount: number;
  lastReplyAt: string | null;
  createdAt: string;
  editedAt: string | null;
  /** 답글이 남은 삭제 메시지 — '삭제된 메시지예요.' */
  deleted: boolean;
  /** 붙인 차례 */
  attachments: readonly ChatAttachment[];
  /** 보낼 때 화면이 준 값. 채널 사람 모두에게 보이므로 author.id와 함께 본다 */
  clientId: string | null;
};

/** 보내는 중인 줄에 보이는 사진과 파일. previewUrl = 이 기기에서 만든 그림의 주소, 파일이면 null */
export type PendingAttachment = { key: string; kind: ChatAttachment['kind']; name: string; size: number; previewUrl: string | null };

/** 보내는 중인 줄 */
export type PendingMessage = {
  clientId: string;
  channelId: string;
  content: string;
  /** 누른 때(이 기기의 시각) */
  createdAt: string;
  /** 0.3초가 넘었다 — '보내는 중'을 보인다 */
  slow: boolean;
  attachments: readonly PendingAttachment[];
};

const byId = (a: ChatMessage, b: ChatMessage) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export const isMine = (m: ChatMessage, me: string): boolean => m.author?.id === me;

/** 내가 보낸 그 메시지인가. 남이 같은 clientId를 써도 내 흐린 줄이 바뀌지 않게 쓴 사람도 본다(49-8) */
export const isDeliveryOf = (m: ChatMessage, clientId: string, me: string): boolean => m.clientId === clientId && isMine(m, me);

/** 안 읽음으로 세는 메시지 — 내 것이 아니고 삭제되지 않은 것(서버 unreadCounts와 같은 기준) */
const countsAsUnread = (m: ChatMessage, me: string) => !m.deleted && !isMine(m, me);

/**
 * 보는 주소는 읽을 때마다 새로 온다. 목록을 다시 읽을 때마다 사진이 다시 그려지지 않게 먼저 받은 주소를 쓴다.
 * 그것이 오래됐으면 새 주소를 쓴다
 */
export function keepUrls(known: ChatMessage, m: ChatMessage): ChatMessage {
  if (!known.attachments.length || !m.attachments.length) return m;
  const attachments = m.attachments.map((b) => {
    const a = known.attachments.find((x) => x.id === b.id);
    if (!a) return b;
    const [first, second] = a.receivedAt <= b.receivedAt ? [a, b] : [b, a];
    return isUrlOld(first, second.receivedAt) ? second : first;
  });
  return { ...m, attachments };
}

/** 사진이 깨졌거나 주소가 오래돼 새로 받았다 — 첨부만 새것으로 바꾼다 */
export const withNewUrls = (list: readonly ChatMessage[], m: ChatMessage): ChatMessage[] => list.map((x) => (x.id === m.id ? { ...x, attachments: m.attachments } : x));

/** 같은 메시지 둘 중 나중 것. 늦게 온 옛 조회의 답이 실시간으로 받은 수정 · 삭제를 되돌리지 않게 한다 */
function newer(a: ChatMessage, b: ChatMessage): ChatMessage {
  if (a.deleted !== b.deleted) return a.deleted ? a : b;
  const at = (m: ChatMessage) => (m.editedAt ? parseServerDateTime(m.editedAt) : 0);
  return at(a) > at(b) ? keepUrls(b, a) : keepUrls(a, b);
}

/** id로 합친다. 같은 메시지는 한 줄이다 */
export function mergeMessages(list: readonly ChatMessage[], incoming: readonly ChatMessage[]): ChatMessage[] {
  const map = new Map(list.map((m) => [m.id, m]));
  for (const m of incoming) {
    const known = map.get(m.id);
    map.set(m.id, known ? newer(known, m) : m);
  }
  return [...map.values()].sort(byId);
}

export type MessagePage = { messages: readonly ChatMessage[]; nextCursor: string | null };

/**
 * 목록의 한 구간(49-15 · 49-19). 채널이든 답글이든 오래된 것이 앞이다. 커서는 그쪽으로 이어 읽을 자리이고, 더 없으면 null이다.
 * 이어 읽은 답이 비었으면 두 커서가 모두 null이다 — 반대쪽 커서는 가지고 있던 것을 그대로 쓴다
 */
export type MessageSpan = { messages: readonly ChatMessage[]; olderCursor: string | null; newerCursor: string | null };

/** 그 메시지가 지워졌나 — 가진 구간 안인데 없다. 구간 밖이면 아직(또는 더는) 갖고 있지 않은 것이라 모른다 */
export function isGoneFrom(o: { messages: readonly ChatMessage[]; older: string; newer: string }, id: string): boolean {
  const { messages: list } = o;
  if (list.some((m) => m.id === id)) return false;
  return (o.older === 'end' || (list[0]?.id ?? id) < id) && (o.newer === 'end' || (list[list.length - 1]?.id ?? id) > id);
}

/** 새로 읽은 것이 가진 것과 이어지나 — 겹치는 메시지가 있거나, 채널의 처음까지 읽었다 */
export const joinsUp = (list: readonly ChatMessage[], page: MessagePage): boolean =>
  page.nextCursor === null || page.messages.some((m) => list.some((k) => k.id === m.id));

/**
 * 맨 아래쪽을 새로 읽은 답을 목록에 옮긴다. page가 덮는 구간은 page가 옳다 — 거기 없는 것은 그새 삭제된 것이다.
 * - 답글 수가 바뀌어도 editedAt은 그대로라, 같은 시각이면 가진 것이 아니라 page를 고른다
 * - 이어지면 그보다 오래된 것을 남긴다. 이어지지 않으면 새것으로 바꾼다(가운데가 빈 목록을 만들지 않는다)
 * - fresh = 이 답을 기다리는 동안 실시간이나 보내기의 답으로 온 id. page에 없어도 남긴다
 * - solid = 빈틈 없이 이어진 목록. 끊겼다가 받은 것을 뺀 것이고, 이어지는지는 이것으로 본다
 */
export function applyLatest(
  list: readonly ChatMessage[],
  cursor: string | null,
  page: MessagePage,
  fresh: ReadonlySet<string>,
  solid: readonly ChatMessage[] = list.filter((m) => !fresh.has(m.id)),
): MessagePage {
  const oldest = page.messages[0]?.id;
  const older = oldest !== undefined && joinsUp(solid, page) ? solid.filter((m) => m.id < oldest) : [];
  // 채널의 처음까지 읽었으면 그보다 오래된 것은 없다
  const kept = page.nextCursor === null ? [] : older;
  const known = new Set(page.messages.map((m) => m.id));
  const held = list.filter((m) => fresh.has(m.id) || known.has(m.id));
  return { messages: mergeMessages([...kept, ...held], page.messages), nextCursor: kept.length ? cursor : page.nextCursor };
}

/* ---------- 안 읽은 자리 (49-7) ---------- */

/** 새것부터 거슬러 안 읽은 메시지를 count개 센 자리. 이 id 바로 위가 '여기부터 새 메시지'다. 가진 것 안에 없으면 null */
export function findUnreadStart(list: readonly ChatMessage[], count: number, me: string): string | null {
  if (count <= 0) return null;
  let left = count;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const m = list[i]!;
    if (countsAsUnread(m, me) && (left -= 1) === 0) return m.id;
  }
  return null;
}

/** after(없으면 처음) 뒤에 온 첫 안 읽은 메시지 — 탭이 숨은 동안 온 것 위로 줄을 옮길 때 */
export const firstUnreadAfter = (list: readonly ChatMessage[], after: string | null, me: string): string | null =>
  list.find((m) => (after === null || m.id > after) && countsAsUnread(m, me))?.id ?? null;

/* ---------- 화면에 그릴 차례 (49-5) ---------- */

export type TimelineItem =
  | { kind: 'date'; key: string; label: string }
  | { kind: 'unread'; key: string }
  /** continued = 같은 사람이 5분 안에 이어 쓴 것. 아바타 · 닉네임 · 시각을 다시 그리지 않는다 */
  | { kind: 'message'; key: string; message: ChatMessage; mine: boolean; continued: boolean }
  | { kind: 'pending'; key: string; pending: PendingMessage; continued: boolean };

/** '14:05' (KST) */
export function messageTime(iso: string): string {
  const p = kstPartsOf(iso);
  return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
}

export function buildTimeline(o: { messages: readonly ChatMessage[]; pending: readonly PendingMessage[]; unreadLine: string | null; me: string }): TimelineItem[] {
  const items: TimelineItem[] = [];
  let date: string | null = null;
  /** 바로 앞 메시지. 묶음이 끊기는 자리(날짜 줄 · 안 읽은 줄 · 삭제된 메시지 · 모르는 회원)에서는 null */
  let before: { author: string; at: number } | null = null;

  const startDay = (at: number) => {
    const day = kstPartsOf(at).date;
    if (day === date) return;
    date = day;
    before = null;
    items.push({ kind: 'date', key: `d:${day}`, label: formatFullDate(day) });
  };
  const follows = (author: string | null, at: number) => {
    const continued = before !== null && before.author === author && at - before.at <= CHAT.groupMs;
    before = author === null ? null : { author, at };
    return continued;
  };

  let last = 0;
  const delivered = new Set<string>();
  for (const message of o.messages) {
    const at = parseServerDateTime(message.createdAt);
    last = at;
    startDay(at);
    if (message.id === o.unreadLine) {
      before = null;
      items.push({ kind: 'unread', key: 'unread' });
    }
    const mine = isMine(message, o.me);
    if (mine && message.clientId) delivered.add(message.clientId);
    // 보내는 중인 줄이 메시지로 바뀌어도 같은 줄로 남게 clientId를 열쇠로 쓴다
    const key = mine && message.clientId ? `c:${message.clientId}` : message.id;
    items.push({ kind: 'message', key, message, mine, continued: follows(message.deleted ? null : (message.author?.id ?? null), at) });
  }
  for (const pending of o.pending) {
    if (delivered.has(pending.clientId)) continue;
    // 기기 시각이 서버보다 늦어도 앞 메시지보다 앞선 날짜 줄을 그리지 않는다
    const at = Math.max(last, Date.parse(pending.createdAt));
    startDay(at);
    items.push({ kind: 'pending', key: `c:${pending.clientId}`, pending, continued: follows(o.me, at) });
  }
  return items;
}
