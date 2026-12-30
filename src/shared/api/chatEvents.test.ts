import { parseChatEvent } from './chatEvents';

const message = { id: 'a1', channelId: '11', author: { id: 2, nickname: '둘', githubLogin: 'two' }, content: '안녕', createdAt: '2026-10-01T09:00:00.12', deleted: false, clientId: 'k' };

describe('parseChatEvent', () => {
  it('숫자로 온 author.id를 문자열로, 빠진 필드를 null로 바꾼다', () => {
    expect(parseChatEvent({ type: 'MESSAGE_CREATED', channelId: '11', message })).toEqual({
      type: 'created',
      message: { ...message, author: { id: '2', nickname: '둘', githubLogin: 'two', profileImageUrl: null }, editedAt: null },
    });
  });

  it('author.id가 문자열로 와도 같다 (백엔드가 2차에서 문자열로 고친다)', () => {
    const asString = { ...message, author: { ...message.author, id: '2' } };
    expect(parseChatEvent({ type: 'MESSAGE_CREATED', channelId: '11', message: asString })).toEqual(parseChatEvent({ type: 'MESSAGE_CREATED', channelId: '11', message }));
  });

  it('답글의 소식과 스레드 · 모르는 종류 · 꼴이 틀린 것은 버린다', () => {
    const reply = { ...message, parentId: 'a0' };
    for (const body of [
      { type: 'MESSAGE_CREATED', channelId: '11', message: reply },
      { type: 'MESSAGE_UPDATED', channelId: '11', message: reply },
      { type: 'MESSAGE_DELETED', channelId: '11', messageId: 'a1', parentId: 'a0' },
      { type: 'THREAD_UPDATED', channelId: '11', messageId: 'a0', replyCount: 1 },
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
