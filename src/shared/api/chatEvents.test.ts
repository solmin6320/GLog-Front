import { parseChatEvent } from './chatEvents';

const message = {
  id: 'a1',
  channelId: '11',
  parentId: null,
  author: { id: '2', nickname: '둘', githubLogin: 'two', profileImageUrl: null },
  content: '@one 안녕',
  mentions: [{ id: '1', nickname: '하나', githubLogin: 'one', profileImageUrl: null }],
  mentionAll: false,
  replyCount: 0,
  lastReplyAt: null,
  createdAt: '2026-10-01T09:00:00.12',
  editedAt: null,
  deleted: false,
  clientId: 'k',
};
const reply = { ...message, parentId: 'a0' };

describe('parseChatEvent', () => {
  it('메시지를 화면 모양으로 바꾸고 화면이 쓰지 않는 필드는 버린다', () => {
    expect(parseChatEvent({ type: 'MESSAGE_CREATED', channelId: '11', message: { ...message, bot: null, attachments: [] } })).toEqual({ type: 'created', message });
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
