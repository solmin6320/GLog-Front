/**
 * 종 · 알림 화면 · 사이트 전체 연결 (흐름문구 49-17 ~ 49-19). 실제 라우트 · 세션 · 브리지 · STOMP를 타고 네트워크만 가짜다. 시계는 가짜다.
 */
import { act, fireEvent, screen, within } from '@testing-library/react';
import { backend, backendError } from '@/test/backend';
import { breakRequests } from '@/test/chat';
import { chatWorld, serveChat, serveNotifications, type ChatWorld } from '@/test/fixtures/chat';
import { serveTeams, teamWorld } from '@/test/fixtures/teams';
import { count, open, pass, quiet, setVisible, settle, startVisible, toasts, watchSkeleton } from '@/test/grassLive';
import { realtime } from '@/test/realtime';

const QUEUE = '/user/queue/notifications';
let world: ChatWorld;

beforeEach(() => {
  startVisible();
  realtime.install();
  world = chatWorld();
  serveNotifications(world);
  // 이 화면이 보려는 것은 헤더와 연결이다
  backend.on('notices', { items: [], nextCursor: null });
});

const bell = () => screen.getByRole('link', { name: '알림' });
/** 종의 숫자. 없으면 '' */
const badge = () => bell().querySelector('.count')?.textContent ?? '';
const rows = () => within(screen.getByRole('list', { name: '알림' })).getAllByRole('listitem');
const unreadRows = () => rows().filter((r) => r.classList.contains('unread')).length;
const readAll = () => screen.queryByRole('button', { name: '모두 읽음' });

/** 화면을 열고 실시간 연결까지 기다린다 */
async function openAt(path = '/notices', o: Parameters<typeof open>[1] = {}) {
  const app = open(path, o);
  await settle(() => bell());
  await pass(1_500);
  return app;
}
async function openList(o: Parameters<typeof open>[1] = {}) {
  const app = await openAt('/notifications', o);
  await settle(() => rows());
  return app;
}

describe('사이트 전체 연결', () => {
  it('CN7 탭마다 하나고, 채팅이 아닌 화면은 내 알림만 듣는다. 화면을 옮겨도 그대로다', async () => {
    const { router } = await openAt();
    expect(realtime.topics()).toEqual([QUEUE]);
    expect(realtime.tokens).toEqual(['Bearer test.member']);
    await act(() => router.navigate('/notifications'));
    await quiet();
    expect(realtime.attempts()).toBe(1);
    expect(realtime.live()).toBe(1);
  });

  it('CN7 끊겨도 안내가 없고, 다시 이어지면 수를 새로 읽는다', async () => {
    await openAt();
    realtime.answer = 'dead';
    realtime.drop();
    world.putNotification();
    await pass(5_000);
    expect(toasts()).toEqual([]);
    expect(screen.queryByText(/연결이 끊/)).toBeNull();
    expect(badge()).toBe('');
    realtime.answer = 'accept';
    await pass(40_000);
    expect(realtime.live()).toBe(1);
    expect(badge()).toBe('1');
  });

  it('거절당하면(1008) me만 묻고 다시 연결한다', async () => {
    await openAt();
    const me = count('me');
    realtime.drop(1008);
    await pass(500);
    expect(count('me')).toBe(me + 1);
    expect(count('teamChannels')).toBe(0);
    expect(realtime.topics()).toEqual([QUEUE]);
  });

  it('로그인하지 않은 화면과 이용 정지 화면에서는 연결하지도 묻지도 않는다', async () => {
    const { unmount } = open('/login', { as: null });
    await pass(3_000);
    unmount();
    open('/pending', { as: 'suspended' });
    await pass(3_000);
    expect(realtime.attempts()).toBe(0);
    expect(count('unreadNotificationCount')).toBe(0);
  });

  it('숨은 채로 열린 탭은 보일 때 연결하고, 숨은 동안 끊기면 돌아올 때 잇는다', async () => {
    setVisible(false);
    await openAt();
    expect(realtime.attempts()).toBe(0);
    setVisible(true);
    await pass(1_500);
    expect(realtime.live()).toBe(1);
    setVisible(false);
    realtime.drop();
    await pass(60_000);
    expect(realtime.attempts()).toBe(1);
    setVisible(true);
    await quiet();
    expect(realtime.live()).toBe(1);
  });

  it('로그아웃한 토큰이면 다시 연결하지 않고, 남의 토큰으로도 연결하지 않는다', async () => {
    await openAt();
    window.localStorage.removeItem('glog.token');
    realtime.drop();
    await pass(5_000);
    expect(realtime.tokens).toEqual(['Bearer test.member']);
    expect(realtime.live()).toBe(0);
  });

  it('다른 탭에서 다른 회원이 로그인했으면 그 회원의 화면이 된 뒤에 그 토큰으로 연결한다', async () => {
    world.putNotification();
    await openAt();
    expect(badge()).toBe('1');
    window.localStorage.setItem('glog.token', 'test.plain');
    realtime.drop();
    // 새 회원의 화면이 된 뒤에 연결을 기다린다
    await pass(100);
    await settle(() => expect(badge()).toBe(''));
    await pass(1_500);
    expect(realtime.tokens).toEqual(['Bearer test.member', 'Bearer test.plain']);
    expect(realtime.live()).toBe(1);
    expect(badge()).toBe('');
  });

  it('채팅을 열면 같은 연결에 채팅 주소를 더하고, 떠나면 내 알림만 남긴다', async () => {
    serveTeams(teamWorld());
    serveChat(world);
    const { router } = await openAt();
    await act(() => router.navigate('/teams/1/chat/11'));
    await settle(() => expect(realtime.topics()).toEqual([QUEUE, '/topic/teams/1/channels', '/topic/channels/11', '/topic/channels/12']));
    await act(() => router.navigate('/notices'));
    await quiet();
    expect(realtime.topics()).toEqual([QUEUE]);
    expect(realtime.attempts()).toBe(1);
  });
});

describe('종', () => {
  it('쌓여 있던 알림의 수가 연결을 기다리지 않고 보인다. 설명으로 읽는다', async () => {
    realtime.answer = 'dead';
    world.putNotification();
    world.putNotification();
    open('/notices');
    await settle(() => expect(badge()).toBe('2'));
    expect(realtime.attempts()).toBe(0);
    expect(bell()).toHaveAccessibleDescription('안 읽은 알림 2개');
    expect(bell()).not.toHaveAttribute('aria-current');
  });

  it('CN5 소식의 수로 덮는다. notification이 null이면 수만 바뀐다', async () => {
    await openAt();
    expect(badge()).toBe('');
    realtime.emitTo('1', { notification: null, unreadCount: 120 });
    await quiet();
    expect(badge()).toBe('99+');
    expect(bell()).toHaveAccessibleDescription('안 읽은 알림 120개');
    realtime.emitTo('1', { notification: null, unreadCount: 0 });
    await quiet();
    expect(badge()).toBe('');
    world.notify();
    await quiet();
    expect(badge()).toBe('1');
  });

  it('탭으로 돌아오면 새로 읽는다. 5초 안이면 건너뛴다', async () => {
    await openAt();
    const asked = count('unreadNotificationCount');
    setVisible(false);
    setVisible(true);
    await quiet();
    expect(count('unreadNotificationCount')).toBe(asked);
    setVisible(false);
    await pass(5_000);
    world.putNotification();
    setVisible(true);
    await quiet();
    expect(count('unreadNotificationCount')).toBe(asked + 1);
    expect(badge()).toBe('1');
  });

  it('받지 못해도 화면은 그대로고 말하지 않는다', async () => {
    breakRequests('unreadNotificationCount', 502);
    await openAt();
    expect(badge()).toBe('');
    expect(toasts()).toEqual([]);
  });
});

describe('알림 화면 NF-01', () => {
  it('CN2 열기만 하면 읽음으로 바꾸지 않는다. 제목 · 경로 · 종의 지금 표시', async () => {
    world.putNotification();
    await openList();
    expect(screen.getByRole('heading', { level: 1, name: '알림' })).toBeInTheDocument();
    expect(document.title).toContain('알림');
    expect(within(screen.getByRole('navigation', { name: '현재 위치' })).getByText('알림')).toHaveAttribute('aria-current', 'page');
    expect(bell()).toHaveAttribute('aria-current', 'page');
    expect(count('markNotificationsRead') + count('markAllNotificationsRead')).toBe(0);
    expect(unreadRows()).toBe(1);
    expect(screen.getByText('알림은 30일 뒤에 사라져요.')).toBeInTheDocument();
  });

  it('종류마다 첫 줄 · 둘째 줄 · 가는 곳이 다르다', async () => {
    world.putNotification({ type: 'CHANNEL_MESSAGE', read: true });
    world.putNotification({ type: 'MENTION' });
    world.putNotification({ type: 'THREAD_REPLY', parentId: 'aa', messageId: 'bb' });
    world.putNotification({ type: 'BOT', actorId: null });
    world.putNotification({ type: 'TEAM_LEADER_ASSIGNED', actorId: null, channelId: null, messageId: null, preview: '팀장이 됐어요' });
    world.putNotification({ accessible: false });
    world.putNotification({ actorId: null });
    world.putNotification({ channelId: '99' });
    await openList();
    const [gone, unknown, locked, leader, bot, reply, mention, message] = rows();
    expect(message).toHaveTextContent(/님이 메시지를 보냈어요\.사이드 프로젝트 A팀 · 일반/);
    expect(message).not.toHaveTextContent('안 읽음');
    expect(mention).toHaveTextContent(/안 읽음, 김철수님이 나를 불렀어요\./);
    expect(reply).toHaveTextContent('님이 답글을 달았어요.');
    expect(within(reply!).getByRole('link')).toHaveAttribute('href', '/teams/1/chat/11?thread=aa&message=bb');
    expect(bot).toHaveTextContent('이슈 소식이 왔어요.');
    expect(leader).toHaveTextContent('사이드 프로젝트 A팀 팀장이 됐어요.');
    expect(leader).not.toHaveTextContent('·');
    // 서버는 첫 줄과 같은 말을 미리보기로 준다
    expect(leader!.querySelector('.preview')).toBeNull();
    expect(within(leader!).getByRole('link')).toHaveAttribute('href', '/teams/1');
    expect(locked).toHaveTextContent('볼 수 없는 알림이에요.지금 그 팀의 팀원이 아니에요.');
    expect(within(locked!).queryByRole('link')).toBeNull();
    expect(unknown).toHaveTextContent('알 수 없는 회원이 메시지를 보냈어요.');
    expect(gone).toHaveTextContent('사이드 프로젝트 A팀 · 삭제된 채널');
    expect(within(gone!).getByRole('link')).toHaveAttribute('href', '/teams/1/chat');
  });

  it('미리보기가 빈 글자면 사진이나 파일을 보냈다고 한다. 볼 수 없는 알림에는 없다', async () => {
    world.putNotification({ preview: '', accessible: false });
    world.putNotification({ preview: '' });
    await openList();
    expect(rows().map((r) => r.querySelector('.preview')?.textContent ?? null)).toEqual(['사진이나 파일을 보냈어요.', null]);
  });

  it('열어 둔 동안 온 알림은 맨 위에 붙는다', async () => {
    world.putNotification({ preview: '먼저' });
    await openList();
    world.notify({ preview: '나중' });
    await quiet();
    expect(rows().map((r) => r.querySelector('.preview')?.textContent)).toEqual(['나중', '먼저']);
    expect(badge()).toBe('2');
  });

  it('비어 있을 때 온 알림도 붙는다', async () => {
    await openAt('/notifications');
    expect(screen.getByText('받은 알림이 없어요.')).toBeInTheDocument();
    expect(readAll()).toBeNull();
    world.notify();
    await quiet();
    expect(rows()).toHaveLength(1);
  });

  it('20개씩 [더 보기]. 다시 이어지면 더 불러온 줄을 두고 놓친 것만 위에 붙인다', async () => {
    for (let i = 1; i <= 25; i += 1) world.putNotification({ preview: `n${i}` });
    await openList();
    expect(rows()).toHaveLength(20);
    fireEvent.click(screen.getByRole('button', { name: '더 보기' }));
    await settle(() => expect(rows()).toHaveLength(25));
    const skeleton = watchSkeleton();
    world.putNotification({ preview: '끊긴 동안' });
    realtime.drop();
    await pass(500);
    expect(rows()).toHaveLength(26);
    expect(rows()[0]).toHaveTextContent('끊긴 동안');
    expect(skeleton()).toBe(false);
  });

  it('누르면 읽음으로 바꾸고 바로 간다', async () => {
    const n = world.putNotification({ type: 'TEAM_LEADER_ASSIGNED', actorId: null, channelId: null, messageId: null });
    const { router } = await openList();
    fireEvent.click(within(rows()[0]!).getByRole('link'));
    await quiet();
    expect(router.state.location.pathname).toBe('/teams/1');
    expect(backend.calls('markNotificationsRead').map((c) => c.args.ids)).toEqual([[n.id]]);
    expect(badge()).toBe('');
  });

  it('읽음이 실패해도 간다. 말하지 않고 수도 그대로다', async () => {
    world.putNotification({ type: 'TEAM_LEADER_ASSIGNED', actorId: null, channelId: null, messageId: null });
    const { router } = await openList();
    backend.on('markNotificationsRead', () => {
      throw backendError('INTERNAL_ERROR');
    });
    fireEvent.click(within(rows()[0]!).getByRole('link'));
    await quiet();
    expect(router.state.location.pathname).toBe('/teams/1');
    expect(badge()).toBe('1');
    expect(toasts()).toEqual([]);
  });

  it('CN10 [모두 읽음] → 모든 줄의 표시와 버튼이 없어지고 초점이 h1로 간다', async () => {
    world.putNotification({ type: 'MENTION' });
    world.putNotification();
    await openList();
    expect(unreadRows()).toBe(2);
    fireEvent.click(readAll()!);
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
    await quiet();
    expect(unreadRows()).toBe(0);
    expect(readAll()).toBeNull();
    expect(badge()).toBe('');
    expect(count('markAllNotificationsRead')).toBe(1);
    expect(toasts()).toEqual([]);
  });

  it('CN10 실패하면 표시 · 버튼 · 수가 돌아오고 공용 문구를 띄운다', async () => {
    world.putNotification({ read: true });
    world.putNotification();
    await openList();
    backend.on('markAllNotificationsRead', () => {
      throw backendError('INTERNAL_ERROR');
    });
    fireEvent.click(readAll()!);
    await quiet();
    expect(unreadRows()).toBe(1);
    expect(readAll()).not.toBeNull();
    expect(badge()).toBe('1');
    expect(toasts()).toHaveLength(1);
  });

  it('채팅에서 읽어 수만 바뀌면 줄의 표시도 맞춘다', async () => {
    world.putNotification({ type: 'MENTION' });
    world.putNotification();
    await openList();
    act(() => void world.readNotifications('1', (n) => n.type === 'CHANNEL_MESSAGE'));
    await quiet();
    expect(badge()).toBe('1');
    expect(unreadRows()).toBe(1);
  });

  it('목록을 받지 못하면 공용 실패 화면이다. [다시 시도]로 연다', async () => {
    world.putNotification();
    breakRequests('myNotifications', 502, 1);
    await openAt('/notifications');
    fireEvent.click(await act(async () => screen.getByRole('button', { name: '다시 시도' })));
    await settle(() => expect(rows()).toHaveLength(1));
  });
});
