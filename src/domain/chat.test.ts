import { describe, expect, it } from 'vitest';
import { clientIdFor, EMPTY_DRAFT, restoreToDraft, settleDraft } from './chatDraft';
import { applyLatest, buildTimeline, findUnreadStart, firstUnreadAfter, isDeliveryOf, mergeMessages, messageTime, type ChatMessage, type PendingMessage } from './chatMessages';
import { CHAT, reconnectDelay } from './chatRules';
import { checkChannelName, checkMessage, messageCounter, messageLength, normalizeMessage, splitLinks } from './chatText';

const ME = '1';
const msg = (id: string, author: string | null = '2', o: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  channelId: '11',
  parentId: null,
  author: author === null ? null : { id: author, nickname: `회원${author}`, githubLogin: `m${author}`, profileImageUrl: null },
  content: id,
  mentions: [],
  mentionAll: false,
  replyCount: 0,
  lastReplyAt: null,
  createdAt: '2026-10-01T09:00:00',
  editedAt: null,
  deleted: false,
  clientId: null,
  ...o,
});
const ids = (list: readonly ChatMessage[]) => list.map((m) => m.id);
const ch = (code: number) => String.fromCharCode(code);

describe('글자 규칙 (49-8, 서버와 같게)', () => {
  it('이모지 하나가 1자이고 앞뒤 빈 칸 글자는 세지 않는다', () => {
    expect(messageLength('  😀가 ')).toBe(2);
    expect(messageLength(`${ch(0x3000)}가${ch(0x200b)}`)).toBe(1);
  });

  it('줄바꿈과 탭은 남기고 다른 제어 문자는 지운다', () => {
    expect(normalizeMessage(`가${ch(0)}\n\t나${ch(0x7f)}${ch(0x85)}다${ch(0x1b)}`)).toBe('가\n\t나다');
    expect(normalizeMessage(`${ch(0)} 가`)).toBe('가');
  });

  it('비었는지와 4000자를 본다', () => {
    expect(checkMessage(' \n ')).toBe('empty');
    expect(checkMessage(ch(7))).toBe('empty');
    expect(checkMessage(' ' + '😀'.repeat(4000) + ' ')).toBe('ok');
    expect(checkMessage('가'.repeat(4001))).toBe('tooLong');
  });

  it('글자 수는 3800자부터 보인다', () => {
    expect(messageCounter('가'.repeat(3799))).toBeNull();
    expect(messageCounter('가'.repeat(3812))).toBe('3,812/4,000');
    expect(messageCounter('가'.repeat(3799) + '   ')).toBeNull();
  });

  it('채널 이름은 20자', () => {
    expect(checkChannelName('  ')).toBe('empty');
    expect(checkChannelName(` ${'가'.repeat(20)} `)).toBe('ok');
    expect(checkChannelName('가'.repeat(21))).toBe('tooLong');
  });
});

describe('주소 링크 (49-5)', () => {
  const links = (s: string) => splitLinks(s).flatMap((p) => (p.kind === 'link' ? [p.text] : []));

  it('http와 https만 링크이고 끝의 마침표 · 쉼표 · 닫는 괄호는 뺀다', () => {
    expect(links('보세요 https://a.com/b?c=1. 그리고 (http://b.kr/x), 끝')).toEqual(['https://a.com/b?c=1', 'http://b.kr/x']);
    expect(links('www.a.com ftp://a.com javascript:alert(1) xhttp://a.com')).toEqual([]);
    expect(links('https://')).toEqual([]);
  });

  it('글자를 하나도 잃지 않는다', () => {
    const s = 'a https://a.com/가나). <b> https://b.com\n끝';
    expect(splitLinks(s).map((p) => p.text).join('')).toBe(s);
  });
});

describe('메시지 합치기 (49-6 · 49-10)', () => {
  it('같은 id는 한 줄이고 id 차례로 선다', () => {
    expect(ids(mergeMessages([msg('b'), msg('d')], [msg('c'), msg('b')]))).toEqual(['b', 'c', 'd']);
  });

  it('늦게 온 옛 답이 수정과 삭제를 되돌리지 않는다', () => {
    const edited = msg('b', '2', { content: '새 글', editedAt: '2026-10-01T09:05:00' });
    expect(mergeMessages([edited], [msg('b')])[0]!.content).toBe('새 글');
    const gone = msg('b', null, { deleted: true, content: '' });
    expect(mergeMessages([gone], [edited])[0]!.deleted).toBe(true);
  });

  it('이어지면 옛것을 남기고, 새로 읽은 구간에 없는 것은 뺀다', () => {
    const r = applyLatest([msg('a'), msg('b'), msg('c'), msg('d')], 'cur', { messages: [msg('b'), msg('d'), msg('e')], nextCursor: 'b' }, new Set());
    expect(ids(r.messages)).toEqual(['a', 'b', 'd', 'e']);
    expect(r.nextCursor).toBe('cur');
  });

  it('이어지지 않으면 새것으로 바꾸고 이어 읽을 자리도 새것이다', () => {
    const r = applyLatest([msg('a'), msg('b')], 'cur', { messages: [msg('x'), msg('y')], nextCursor: 'x' }, new Set());
    expect(ids(r.messages)).toEqual(['x', 'y']);
    expect(r.nextCursor).toBe('x');
  });

  it('답을 기다리는 동안 온 메시지는 답에 없어도 남고, 그것만으로 이어졌다고 보지 않는다', () => {
    const r = applyLatest([msg('a'), msg('y'), msg('z')], null, { messages: [msg('x'), msg('y')], nextCursor: 'x' }, new Set(['y', 'z']));
    expect(ids(r.messages)).toEqual(['x', 'y', 'z']);
  });

  it('clientId가 같아도 남의 메시지는 내 것이 아니다', () => {
    expect(isDeliveryOf(msg('a', ME, { clientId: 'k' }), 'k', ME)).toBe(true);
    expect(isDeliveryOf(msg('a', '2', { clientId: 'k' }), 'k', ME)).toBe(false);
  });
});

describe('안 읽은 자리 (49-7)', () => {
  it('내 것과 삭제된 것을 빼고 새것부터 센다', () => {
    const list = [msg('a'), msg('b'), msg('c', ME), msg('d', null, { deleted: true }), msg('e'), msg('f')];
    expect(findUnreadStart(list, 3, ME)).toBe('b');
    expect(findUnreadStart(list, 5, ME)).toBeNull();
    expect(findUnreadStart(list, 0, ME)).toBeNull();
  });
  it('어느 메시지 뒤에 온 첫 남의 메시지', () => {
    expect(firstUnreadAfter([msg('a'), msg('b', ME), msg('c')], 'a', ME)).toBe('c');
    expect(firstUnreadAfter([msg('a')], 'a', ME)).toBeNull();
  });
});

describe('그릴 차례 (49-5)', () => {
  const at = (time: string, date = '2026-10-01') => ({ createdAt: `${date}T${time}` });
  const kinds = (messages: ChatMessage[], o: { pending?: PendingMessage[]; unreadLine?: string } = {}) =>
    buildTimeline({ messages, pending: o.pending ?? [], unreadLine: o.unreadLine ?? null, me: ME }).map((i) =>
      i.kind === 'date' ? i.label : i.kind === 'unread' ? '새 메시지' : `${i.kind === 'pending' ? i.pending.content : i.message.id}${i.continued ? '+' : ''}`,
    );

  it('5분은 바로 앞 메시지부터 재고, 다른 사람이 끼면 끊긴다', () => {
    expect(
      kinds([msg('a', '2', at('09:00:00')), msg('b', '2', at('09:05:00')), msg('c', '2', at('09:10:00')), msg('d', '2', at('09:15:01')), msg('e', '3', at('09:15:02')), msg('f', '2', at('09:15:03'))]),
    ).toEqual(['2026년 10월 1일 목요일', 'a', 'b+', 'c+', 'd', 'e', 'f']);
  });

  it('날짜는 KST로 바뀌고 묶음이 끊긴다', () => {
    expect(kinds([msg('a', '2', at('23:59:00')), msg('b', '2', at('00:01:00', '2026-10-02'))])).toEqual(['2026년 10월 1일 목요일', 'a', '2026년 10월 2일 금요일', 'b']);
    expect(messageTime('2026-10-01T09:05:00.123')).toBe('09:05');
  });

  it('안 읽은 줄과 삭제된 메시지에서 끊긴다', () => {
    expect(kinds([msg('a'), msg('b'), msg('c', null, { deleted: true }), msg('d')], { unreadLine: 'b' })).toEqual(['2026년 10월 1일 목요일', 'a', '새 메시지', 'b', 'c', 'd']);
  });

  it('보내는 중인 줄은 맨 아래에 있고, 그 메시지가 목록에 있으면 그리지 않는다', () => {
    const pending = (clientId: string, content: string): PendingMessage => ({ clientId, channelId: '11', content, createdAt: '2026-10-01T00:01:00.000Z', slow: false });
    const list = [msg('a', ME, { clientId: 'k1' })];
    expect(kinds(list, { pending: [pending('k1', '하나'), pending('k2', '둘')] })).toEqual(['2026년 10월 1일 목요일', 'a', '둘+']);
    expect(kinds([msg('a', '2', { clientId: 'k1' })], { pending: [pending('k1', '하나')] })).toEqual(['2026년 10월 1일 목요일', 'a', '하나']);
  });
});

describe('입력칸으로 돌려놓기 (49-8)', () => {
  const unsent = (clientId: string, content: string) => ({ clientId, content });
  const newId = () => 'new';

  it('혼자 돌아왔고 고치지 않았으면 같은 clientId, 고치면 새 값', () => {
    const { draft, alone } = restoreToDraft(EMPTY_DRAFT, [unsent('k', '안녕')]);
    expect({ text: draft.text, alone }).toEqual({ text: '안녕', alone: true });
    expect(clientIdFor(draft, newId)).toBe('k');
    expect(clientIdFor({ ...draft, text: ' 안녕\n' }, newId)).toBe('k');
    expect(clientIdFor({ ...draft, text: '안녕!' }, newId)).toBe('new');
    expect(clientIdFor(EMPTY_DRAFT, newId)).toBe('new');
  });

  it('쓰던 글이 있으면 앞에 놓고 빈 줄 하나를 둔다. clientId는 잊는다', () => {
    const { draft, alone, inserted } = restoreToDraft({ text: '쓰던 글', resend: null }, [unsent('k', '하나'), unsent('j', '둘')]);
    expect(draft).toEqual({ text: '하나\n\n둘\n\n쓰던 글', resend: null });
    expect(alone).toBe(false);
    expect(draft.text.slice(inserted)).toBe('쓰던 글');
  });

  it('뒤늦게 그 메시지가 나타나면 그대로인 글만 비운다', () => {
    const { draft } = restoreToDraft(EMPTY_DRAFT, [unsent('k', '안녕')]);
    expect(settleDraft(draft, 'k')).toEqual(EMPTY_DRAFT);
    expect(settleDraft({ ...draft, text: '안녕!' }, 'k')).toEqual({ text: '안녕!', resend: null });
    expect(settleDraft(draft, 'other')).toBe(draft);
  });
});

describe('다시 연결 간격 (49-10)', () => {
  it('처음은 바로, 그다음 1 · 2 · 4 … 30초', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 20].map((n) => reconnectDelay(n, 0.5))).toEqual([0, 1000, 2000, 4000, 8000, 16000, 30000, 30000, 30000]);
  });
  it('조금씩 흩뜨린다', () => {
    expect(reconnectDelay(1, 0)).toBe(800);
    expect(reconnectDelay(1, 0.999)).toBeLessThanOrEqual(1200);
  });
  it('답을 못 받으면 1 · 2 · 4초 뒤 세 번까지', () => {
    expect(CHAT.resendDelaysMs).toEqual([1000, 2000, 4000]);
  });
});
