import { notificationPath } from '@/domain/notifications';
import { parseNotificationPush, type BackendNotification } from './notificationEvents';

const base: BackendNotification = {
  id: 'n1',
  type: 'CHANNEL_MESSAGE',
  accessible: true,
  teamId: '1',
  teamName: 'A팀',
  channelId: '11',
  channelName: '일반',
  messageId: 'm1',
  parentId: null,
  actor: { id: '2', nickname: '김철수', profileImageUrl: null },
  preview: '안녕하세요',
  createdAt: '2026-10-01T09:00:00',
  read: false,
};

describe('parseNotificationPush', () => {
  it('새 알림과 수를 읽는다. 빠진 필드는 null이다', () => {
    expect(parseNotificationPush({ notification: base, unreadCount: 3 })).toEqual({ notification: base, unreadCount: 3 });
    const { parentId: _p, preview: _v, actor: _a, ...rest } = base;
    expect(parseNotificationPush({ notification: rest, unreadCount: 1 })?.notification).toMatchObject({ parentId: null, preview: null, actor: null });
  });
  it('notification이 null이면 수만 바뀐 것이다. 모르는 종류도 수는 쓴다', () => {
    expect(parseNotificationPush({ notification: null, unreadCount: 0 })).toEqual({ notification: null, unreadCount: 0 });
    expect(parseNotificationPush({ notification: { ...base, type: 'NEW_KIND' }, unreadCount: 4 })).toEqual({ notification: null, unreadCount: 4 });
  });
  it.each([[null], ['x'], [{}], [{ notification: base }], [{ notification: base, unreadCount: '3' }]])('꼴이 틀리면 버린다: %j', (body) => {
    expect(parseNotificationPush(body)).toBeNull();
  });
});

describe('notificationPath (49-19)', () => {
  it.each([
    ['채널의 메시지', {}, '/teams/1/chat/11?message=m1'],
    ['이슈 소식', { type: 'BOT', actor: null }, '/teams/1/chat/11?message=m1'],
    ['답글', { type: 'THREAD_REPLY', parentId: 'm0' }, '/teams/1/chat/11?thread=m0&message=m1'],
    ['답글에서 나를 부름', { type: 'MENTION', parentId: 'm0' }, '/teams/1/chat/11?thread=m0&message=m1'],
    ['팀장이 됨', { type: 'TEAM_LEADER_ASSIGNED', channelId: null, channelName: null, messageId: null, actor: null }, '/teams/1'],
    ['채널이 지워짐', { channelName: null }, '/teams/1/chat'],
    ['볼 수 없음', { accessible: false, teamId: null }, null],
  ] as [string, Partial<BackendNotification>, string | null][])('%s', (_name, o, path) => {
    expect(notificationPath({ ...base, ...o })).toBe(path);
  });
});
