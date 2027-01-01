import { describe, expect, it } from 'vitest';
import { clientIdFor, EMPTY_DRAFT, restoreToDraft, settleDraft } from './chatDraft';
import { applyLatest, buildTimeline, findUnreadStart, firstUnreadAfter, isDeliveryOf, mergeMessages, messageTime, withNewUrls, type ChatMessage, type PendingMessage } from './chatMessages';
import { mentionBefore, mentionOptions, mentionText, splitBody } from './chatMentions';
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
  bot: null,
  attachments: [],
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
    // 사진이나 파일이 있으면 글이 없어도 된다(49-21)
    expect(checkMessage(' \n ', 1)).toBe('ok');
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

describe('부른 글자 (49-16, 백엔드 ChatMentions와 같게)', () => {
  const person = (id: string, githubLogin: string) => ({ id, nickname: `회원${id}`, githubLogin, profileImageUrl: null });
  const kim = person('2', 'Kim-dev');
  const mine = person(ME, 'me');
  /** 부른 글자만 [종류:글자]로 */
  const seen = (content: string, o: Partial<ChatMessage> = {}, author = '3') =>
    splitBody(msg('a', author, { content, mentions: [kim, mine], ...o }), ME)
      .map((p) => (p.kind === 'text' ? p.text : `[${p.kind}:${p.text}]`))
      .join('');

  it('아이디는 대소문자를 가리지 않고, 뒤에 붙은 한글은 넣지 않는다', () => {
    expect(seen('@kim-DEV님 @me, 확인')).toBe('[at:@kim-DEV]님 [me:@me], 확인');
    expect(seen('(@me)')).toBe('([me:@me])');
  });
  it('이메일 · 긴 아이디 · 부르지 않은 사람은 보통 글자다', () => {
    expect(seen('a@me b.@me @mee @me-x @other')).toBe('a@me b.@me @mee @me-x @other');
    expect(seen(`@${'a'.repeat(40)}`)).toBe(`@${'a'.repeat(40)}`);
  });
  it('@전체 · @all은 뒤가 끝 · 빈 칸 · 문장부호일 때만이고, 내가 쓴 것은 남을 부른 것이다', () => {
    expect(seen('@전체 @ALL! @전체분들 @all님', { mentionAll: true })).toBe('[me:@전체] [me:@ALL]! @전체분들 @all님');
    expect(seen('@전체', { mentionAll: true }, ME)).toBe('[at:@전체]');
    expect(seen('@전체 @all')).toBe('@전체 @all');
  });
  it('내가 나를 부른 것은 보통 글자다', () => {
    expect(seen('@me @kim-dev', { mentions: [kim] }, ME)).toBe('@me [at:@kim-dev]');
  });
  it('주소 안의 @는 주소이고, 글자를 하나도 잃지 않는다', () => {
    const text = '앞 https://x.dev/@me 뒤@me @me\n@kim-dev';
    const parts = splitBody(msg('a', '3', { content: text, mentions: [kim, mine] }), ME);
    expect(parts.map((p) => p.text).join('')).toBe(text);
    expect(parts.flatMap((p) => (p.kind === 'link' ? [p.text] : []))).toEqual(['https://x.dev/@me']);
    expect(parts.filter((p) => p.kind === 'me')).toHaveLength(2);
  });

  it('치고 있는 @를 커서 앞에서 찾는다', () => {
    expect(mentionBefore('안녕 @한', 5)).toEqual({ from: 3, query: '한' });
    expect(mentionBefore('@', 1)).toEqual({ from: 0, query: '' });
    expect(mentionBefore('안녕@', 3)).toEqual({ from: 2, query: '' });
    expect(mentionBefore('a@b', 3)).toBeNull();
    expect(mentionBefore('@me ', 4)).toBeNull();
  });
  it("닉네임과 아이디로 찾고 맨 위는 '전체', 나는 없다", () => {
    const list = [mine, kim, person('4', 'lee')];
    const names = (q: string) => mentionOptions(list, q, ME).map(mentionText);
    expect(names('')).toEqual(['@전체 ', '@Kim-dev ', '@lee ']);
    expect(names('DEV')).toEqual(['@Kim-dev ']);
    expect(names('회원4')).toEqual(['@lee ']);
    expect(names('al')).toEqual(['@전체 ']);
    expect(names('me')).toEqual([]);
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

  it('수정하지 않은 메시지는 새로 읽은 답글 수를 따르고, 이미 받은 수정과 삭제는 되돌리지 않는다', () => {
    const shown = [msg('a', '2', { replyCount: 1 }), msg('b', '2', { content: '고침', editedAt: '2026-10-01T10:00:00' }), msg('c', null, { deleted: true })];
    const page = [msg('a', '2', { replyCount: 4, lastReplyAt: '2026-10-01T11:00:00' }), msg('b'), msg('c')];
    const r = applyLatest(shown, null, { messages: page, nextCursor: null }, new Set());
    expect(r.messages.map((m) => [m.replyCount, m.content, m.deleted])).toEqual([
      [4, 'a', false],
      [0, '고침', false],
      [0, 'c', true],
    ]);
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
    const pending = (clientId: string, content: string): PendingMessage => ({ clientId, channelId: '11', content, createdAt: '2026-10-01T00:01:00.000Z', slow: false, attachments: [] });
    const list = [msg('a', ME, { clientId: 'k1' })];
    expect(kinds(list, { pending: [pending('k1', '하나'), pending('k2', '둘')] })).toEqual(['2026년 10월 1일 목요일', 'a', '둘+']);
    expect(kinds([msg('a', '2', { clientId: 'k1' })], { pending: [pending('k1', '하나')] })).toEqual(['2026년 10월 1일 목요일', 'a', '하나']);
  });
});

describe('사진과 파일의 주소 (49-22)', () => {
  const MIN = 60_000;
  const file = (url: string, receivedAt: number) => ({ id: 'f', kind: 'IMAGE' as const, name: 'a.png', size: 1, url, downloadUrl: `${url}?d`, receivedAt });
  const urlOf = (list: readonly ChatMessage[]) => list[0]!.attachments[0]!.url;
  const at = (url: string, receivedAt: number, o: Partial<ChatMessage> = {}) => msg('a', '2', { attachments: [file(url, receivedAt)], ...o });

  it('다시 읽어도 먼저 받은 주소를 쓴다 — 사진이 다시 그려지지 않는다. 50분이 넘었으면 새 주소다', () => {
    expect(urlOf(mergeMessages([at('old', 0)], [at('new', 50 * MIN)]))).toBe('old');
    expect(urlOf(mergeMessages([at('new', 50 * MIN)], [at('old', 0)]))).toBe('old');
    expect(urlOf(mergeMessages([at('old', 0)], [at('new', 50 * MIN + 1)]))).toBe('new');
  });

  it('고친 글은 옮기고 주소는 그대로다. 지워진 자리에는 첨부가 없다', () => {
    const edited = mergeMessages([at('old', 0)], [at('new', 1, { content: '고침', editedAt: '2026-10-01T10:00:00' })]);
    expect([edited[0]!.content, urlOf(edited)]).toEqual(['고침', 'old']);
    expect(mergeMessages([at('old', 0)], [msg('a', null, { deleted: true })])[0]!.attachments).toEqual([]);
  });

  it('깨져서 새로 받은 주소는 바로 쓴다', () => {
    expect(urlOf(withNewUrls([at('old', 0)], at('new', 1)))).toBe('new');
  });
});

it('이슈 소식은 남의 메시지이고 이어 쓴 것으로 묶지 않는다', () => {
  const bot = { repo: 'dongari/web', issueNumber: 1, issueUrl: null };
  const items = buildTimeline({ messages: [msg('a', null, { bot }), msg('b', null, { bot })], pending: [], unreadLine: null, me: ME });
  expect(items.flatMap((i) => (i.kind === 'message' ? [[i.mine, i.continued]] : []))).toEqual([
    [false, false],
    [false, false],
  ]);
  expect(findUnreadStart([msg('a', null, { bot })], 1, ME)).toBe('a');
});

describe('입력칸으로 돌려놓기 (49-8)', () => {
  const unsent = (clientId: string, content: string, files: string[] = []) => ({ clientId, content, files });
  const newId = () => 'new';

  it('혼자 돌아왔고 고치지 않았으면 같은 clientId, 고치면 새 값', () => {
    const { draft, alone } = restoreToDraft(EMPTY_DRAFT, [unsent('k', '안녕')]);
    expect({ text: draft.text, alone }).toEqual({ text: '안녕', alone: true });
    expect(clientIdFor(draft, [], newId)).toBe('k');
    expect(clientIdFor({ ...draft, text: ' 안녕\n' }, [], newId)).toBe('k');
    expect(clientIdFor({ ...draft, text: '안녕!' }, [], newId)).toBe('new');
    expect(clientIdFor(EMPTY_DRAFT, [], newId)).toBe('new');
  });

  it('쓰던 글이 있으면 앞에 놓고 빈 줄 하나를 둔다. clientId는 잊는다', () => {
    const { draft, alone, inserted } = restoreToDraft({ text: '쓰던 글', resend: null }, [unsent('k', '하나'), unsent('j', '둘')]);
    expect(draft).toEqual({ text: '하나\n\n둘\n\n쓰던 글', resend: null });
    expect(alone).toBe(false);
    expect(draft.text.slice(inserted)).toBe('쓰던 글');
  });

  it('뒤늦게 그 메시지가 나타나면 그대로인 글만 비운다', () => {
    const { draft } = restoreToDraft(EMPTY_DRAFT, [unsent('k', '안녕')]);
    expect(settleDraft(draft, [], 'k')).toEqual(EMPTY_DRAFT);
    expect(settleDraft({ ...draft, text: '안녕!' }, [], 'k')).toEqual({ text: '안녕!', resend: null });
    expect(settleDraft(draft, [], 'other')).toBe(draft);
  });

  it('붙인 것이 바뀌었으면 글이 같아도 새 clientId다(49-21)', () => {
    const { draft, alone } = restoreToDraft(EMPTY_DRAFT, [unsent('k', '', ['a', 'b'])]);
    expect({ draft, alone }).toEqual({ draft: { text: '', resend: { clientId: 'k', content: '', files: ['a', 'b'] } }, alone: true });
    expect(clientIdFor(draft, ['a', 'b'], newId)).toBe('k');
    for (const files of [['a'], ['b', 'a'], ['a', 'b', 'c'], []]) expect(clientIdFor(draft, files, newId)).toBe('new');
    expect(settleDraft(draft, ['a'], 'k')).toEqual(EMPTY_DRAFT);
  });

  it('글 없이 보낸 것은 글 사이에 빈 줄을 만들지 않는다. 새로 붙인 것이 있으면 혼자가 아니다', () => {
    expect(restoreToDraft({ text: '쓰던 글', resend: null }, [unsent('k', '', ['a']), unsent('j', '둘')])).toMatchObject({ draft: { text: '둘\n\n쓰던 글' }, inserted: 3 });
    expect(restoreToDraft({ text: '쓰던 글', resend: null }, [unsent('k', '', ['a'])])).toMatchObject({ draft: { text: '쓰던 글' }, inserted: 0 });
    expect(restoreToDraft(EMPTY_DRAFT, [unsent('k', '안녕')], true)).toMatchObject({ draft: { resend: null }, alone: false });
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
