import { parseChatEvent } from './chatEvents';

const message = {
  id: 'a1',
  channelId: '11',
  parentId: null,
  author: { id: '2', nickname: '둘', githubLogin: 'two', profileImageUrl: null },
  content: '@one 안녕',
  bot: null,
  mentions: [{ id: '1', nickname: '하나', githubLogin: 'one', profileImageUrl: null }],
  mentionAll: false,
  replyCount: 0,
  lastReplyAt: null,
  createdAt: '2026-10-01T09:00:00.12',
  editedAt: null,
  deleted: false,
  attachments: [],
  clientId: 'k',
};
const reply = { ...message, parentId: 'a0' };

describe('parseChatEvent', () => {
  it('메시지를 화면 모양으로 바꾸고 화면이 쓰지 않는 필드는 버린다', () => {
    const extra = { editHistory: [], author: { ...message.author, isLeader: true } };
    expect(parseChatEvent({ type: 'MESSAGE_CREATED', channelId: '11', message: { ...message, ...extra } })).toEqual({ type: 'created', message });
  });

  it('첨부에는 주소를 받은 때를 적고, 이슈 소식은 레포와 이슈만 남긴다', () => {
    const attachment = { id: 'f1', kind: 'FILE', name: '회의록.pdf', size: 820, url: 'https://storage/f1', downloadUrl: 'https://storage/f1?d' };
    const bot = { repo: 'dongari/web', issueNumber: 3, issueUrl: 'https://github.com/dongari/web/issues/3' };
    const body = { ...message, author: null, bot: { ...bot, event: 'opened', issueTitle: '제목', actorLogin: 'one' }, attachments: [{ ...attachment, contentType: 'application/octet-stream' }] };
    const before = Date.now();
    const e = parseChatEvent({ type: 'MESSAGE_CREATED', channelId: '11', message: body });
    expect(e).toEqual({ type: 'created', message: { ...message, author: null, bot, attachments: [{ ...attachment, receivedAt: expect.any(Number) }] } });
    expect(e?.type === 'created' && e.message.attachments[0]!.receivedAt).toBeGreaterThanOrEqual(before);
  });

  it('답글의 소식은 최상위 메시지의 소식과 종류가 다르다', () => {
    expect(parseChatEvent({ type: 'MESSAGE_CREATED', channelId: '11', message: reply })).toEqual({ type: 'replyCreated', message: reply });
    expect(parseChatEvent({ type: 'MESSAGE_UPDATED', channelId: '11', message: reply })).toEqual({ type: 'replyUpdated', message: reply });
    expect(parseChatEvent({ type: 'MESSAGE_DELETED', channelId: '11', messageId: 'a1', parentId: 'a0' })).toEqual({ type: 'replyDeleted', channelId: '11', parentId: 'a0', messageId: 'a1' });
  });

  it('답글 수의 소식. 답글이 하나도 남지 않으면 시각이 빠져 온다', () => {
    expect(parseChatEvent({ type: 'THREAD_UPDATED', channelId: '11', messageId: 'a0', replyCount: 2, lastReplyAt: '2026-10-01T09:30:00' })).toEqual({ type: 'threadUpdated', channelId: '11', messageId: 'a0', replyCount: 2, lastReplyAt: '2026-10-01T09:30:00' });
    expect(parseChatEvent({ type: 'THREAD_UPDATED', channelId: '11', messageId: 'a0', replyCount: 0 })).toMatchObject({ replyCount: 0, lastReplyAt: null });
  });

  it('모르는 종류와 꼴이 틀린 것은 버린다', () => {
    for (const body of [
      { type: 'THREAD_UPDATED', channelId: '11', messageId: 'a0' },
      { type: 'SOMETHING_NEW' },
      { type: 'MESSAGE_CREATED', channelId: '11' },
      null,
      'text',
    ])
      expect(parseChatEvent(body)).toBeNull();
  });

  it('삭제와 채널 소식', () => {
    expect(parseChatEvent({ type: 'MESSAGE_DELETED', channelId: '11', messageId: 'a1' })).toEqual({ type: 'deleted', channelId: '11', messageId: 'a1' });
    expect(parseChatEvent({ type: 'CHANNEL_CREATED', teamId: '1', channelId: '13', name: '새 채널' })).toEqual({ type: 'channelSaved', channelId: '13', name: '새 채널' });
    expect(parseChatEvent({ type: 'CHANNEL_DELETED', teamId: '1', channelId: '13' })).toEqual({ type: 'channelDeleted', channelId: '13' });
  });
});
