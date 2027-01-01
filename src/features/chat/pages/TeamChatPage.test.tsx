/**
 * CT-01 팀 채팅 화면 — 주소 · 상태 · 채널 (흐름문구 49-3 · 49-5 · 49-6 · 49-10 · 49-12, CT 표). 메시지 쪽은 messages.test.tsx.
 */
import { act, fireEvent, screen, within } from '@testing-library/react';
import { backend, backendError } from '@/test/backend';
import { breakRequests } from '@/test/chat';
import { button, fakeLayout, field, heading, lines, openChatScreen, openRoom, setDevice } from '@/test/chatScreen';
import { chatWorld, serveChat, type ChatWorld } from '@/test/fixtures/chat';
import { serveTeams, teamWorld, type TeamWorld } from '@/test/fixtures/teams';
import { count, pass, quiet, settle, startVisible, toasts } from '@/test/grassLive';
import { realtime } from '@/test/realtime';

let world: ChatWorld;
let teams: TeamWorld;
beforeEach(() => {
  startVisible();
  realtime.install();
  world = chatWorld();
  teams = teamWorld();
  serveTeams(teams);
  serveChat(world);
  setDevice();
});
afterEach(() => vi.unstubAllGlobals());

const MEMBERS_ONLY = '팀 채팅은 팀원만 볼 수 있어요.';
const LEFT = '이 팀의 채팅을 더 볼 수 없어요.';
const channelLink = (name: string) => within(screen.getByRole('list', { name: '채널' })).getByRole('link', { name });
const channelNames = () => within(screen.getByRole('list', { name: '채널' })).getAllByRole('link').map((a) => a.textContent);
const at = (r: { router: { state: { location: { pathname: string } } } }) => r.router.state.location.pathname;
/** 팀에서 나감 — 백엔드는 팀과 채팅을 함께 거절한다 */
const leave = (id: string) => {
  world.memberIds = world.memberIds.filter((m) => m !== id);
  teams.teams[0]!.memberIds = teams.teams[0]!.memberIds.filter((m) => m !== id);
};

describe('CT1 팀원이 아닌 사람', () => {
  it.each([
    ['공개 팀 · 회원', '/teams/1/chat', 'noteam'],
    ['공개 팀 · 관리자, 채널 주소', '/teams/3/chat/11', 'member'],
    ['비공개 팀 · 회원', '/teams/2/chat', 'plain'],
    ['비공개 팀 · 관리자', '/teams/6/chat/12', 'member'],
  ] as const)('%s: 팀원만 볼 수 있다고 말하고 채팅을 조회하지도 구독하지도 않는다', async (_n, path, as) => {
    await openChatScreen(path, { as });
    await settle(() => void screen.getByText(MEMBERS_ONLY));
    await quiet();
    expect(realtime.attempts()).toBe(0);
    expect(count('teamChannels')).toBe(0);
    expect(document.querySelector('[data-chat]')).toBeNull();
  });
});

describe('CT2 · CT3 주소', () => {
  it('넓은 화면의 /chat은 마지막에 본 채널로 바뀌고, 뒤로 가면 채팅 밖으로 나간다', async () => {
    const r = await openChatScreen('/teams/1');
    await settle(() => void screen.getByRole('heading', { level: 1 }));
    await act(() => r.router.navigate('/teams/1/chat/12'));
    await settle(() => void field());
    await act(() => r.router.navigate('/teams'));
    await quiet();
    await act(() => r.router.navigate('/teams/1/chat'));
    await settle(() => void field());
    expect(at(r)).toBe('/teams/1/chat/12');
    await act(() => r.router.navigate(-1));
    await quiet();
    expect(at(r)).toBe('/teams');
  });

  it('휴대폰의 /chat은 목록이다. 채널을 고르면 대화이고 [뒤로]는 기록을 되돌려 그 줄에 초점을 둔다', async () => {
    setDevice({ width: 375, touch: true });
    const r = await openChatScreen('/teams/1/chat');
    await settle(() => void channelLink('자유'));
    await quiet();
    expect(at(r)).toBe('/teams/1/chat');
    expect(document.querySelector('[data-chat]')).toHaveAttribute('data-chat', 'list');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(document.title).toContain('팀 채팅');
    await r.user.click(channelLink('자유'));
    await settle(() => void field());
    expect(at(r)).toBe('/teams/1/chat/12');
    expect(document.querySelector('[data-chat]')).toHaveAttribute('data-chat', 'room');
    // 키보드가 저절로 열리지 않게 채널 이름에
    expect(heading('자유')).toHaveFocus();
    expect(screen.queryByRole('list', { name: '채널' })).toBeNull();
    await r.user.click(screen.getByRole('link', { name: '채널 목록으로' }));
    await quiet();
    expect(at(r)).toBe('/teams/1/chat');
    expect(r.router.state.historyAction).toBe('POP');
    expect(channelLink('자유')).toHaveFocus();
  });

  it('휴대폰에서 채널 주소로 바로 왔으면 [뒤로]가 목록 주소로 바꾼다', async () => {
    setDevice({ width: 375, touch: true });
    const r = await openRoom('/teams/1/chat/11');
    await r.user.click(screen.getByRole('link', { name: '채널 목록으로' }));
    await settle(() => void channelLink('일반'));
    expect(at(r)).toBe('/teams/1/chat');
    expect(r.router.state.historyAction).toBe('REPLACE');
  });

  it.each(['/teams/1/chat', '/teams/1/chat/12'])('경로 표시: %s', async (path) => {
    await openRoom(path);
    const items = within(screen.getByRole('navigation', { name: '현재 위치' })).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['홈', '팀', '내 팀', '사이드 프로젝트 A팀', '팀 채팅']);
  });

  it('탭 제목은 채널과 팀 이름이다. 화면 제목은 읽기에만 있다', async () => {
    await openRoom();
    expect(document.title).toContain('일반 · 사이드 프로젝트 A팀');
    expect(screen.getByRole('heading', { level: 1, name: '팀 채팅' })).toHaveClass('visually-hidden');
    expect(heading('일반').tagName).toBe('H2');
  });
});

describe('두 버튼으로 드나들기 (49-4)', () => {
  /** 백엔드의 unreadChatCount처럼 그 팀의 채널을 모두 더한다 */
  const countUnread = () => {
    const me = '1';
    const unread = world.channels.reduce((n, c) => n + c.messages.filter((m) => m.authorId !== me && m.id > (c.readBy[me] ?? '')).length, 0);
    teams.teams[0]!.unreadChatCount = unread;
  };

  it.each([
    ['현황판 [팀 채팅]', '/teams/1', () => screen.getByRole('link', { name: '팀 채팅' })],
    ['내 팀 카드 [채팅]', '/teams', () => within(screen.getByRole('heading', { name: '사이드 프로젝트 A팀' }).closest('li')!).getByRole('link', { name: /채팅/ })],
  ])('%s: 읽고 뒤로 한 번 오면 그 화면이고 안 읽은 수가 없다', async (_n, path, link) => {
    fakeLayout();
    world.put('11', '2', '하나');
    world.put('11', '3', '둘');
    countUnread();
    const r = await openChatScreen(path);
    await settle(() => expect(link()).toHaveAccessibleDescription('안 읽은 메시지 2개'));
    await r.user.click(link());
    await settle(() => void field());
    await pass(3000);
    expect(at(r)).toBe('/teams/1/chat/11');
    expect(count('markChannelRead')).toBe(1);
    countUnread();
    await act(() => r.router.navigate(-1));
    await settle(() => void link());
    await quiet();
    expect(at(r)).toBe(path);
    expect(link()).not.toHaveAccessibleDescription();
    expect(link().querySelector('svg')).not.toBeNull();
    // 사라진 채팅 화면의 요소에 초점이 남지 않고, 연결은 내 알림만 듣는다(49-17)
    expect(document.activeElement).toBe(document.body);
    expect(realtime.topics()).toEqual(['/user/queue/notifications']);
  });
});

describe('채널 칸', () => {
  it('마우스로 채널을 고르면 입력칸에 초점이 가고 앞 채널의 수는 사라진다', async () => {
    fakeLayout();
    world.put('12', '2', '안녕');
    const r = await openRoom();
    expect(channelLink('자유')).toHaveAccessibleDescription('안 읽은 메시지 1개');
    expect(channelLink('일반')).toHaveAttribute('aria-current', 'page');
    await r.user.click(channelLink('자유'));
    await settle(() => expect(field()).toHaveFocus());
    await quiet();
    expect(field()).toHaveAccessibleName('자유에 보낼 메시지');
    expect(channelLink('자유')).not.toHaveAccessibleDescription();
    expect(channelLink('자유')).toHaveAttribute('aria-current', 'page');
  });

  it('Tab으로 한 번 들어가고 ↑↓로 옮긴다', async () => {
    const r = await openRoom('/teams/1/chat/12');
    expect(channelLink('일반')).toHaveAttribute('tabindex', '-1');
    act(() => channelLink('자유').focus());
    await r.user.keyboard('{ArrowUp}');
    expect(channelLink('일반')).toHaveFocus();
    await r.user.keyboard('{ArrowUp}');
    expect(channelLink('일반')).toHaveFocus();
    expect(channelLink('자유')).toHaveAttribute('tabindex', '-1');
    await r.user.keyboard('{ArrowDown}{Enter}');
    expect(at(r)).toBe('/teams/1/chat/12');
  });

  it('팀 바꾸기: 내 팀이 하나면 버튼이 아니고, 둘이면 메뉴에서 고른 팀의 채팅으로 간다', async () => {
    const one = await openRoom('/teams/1/chat/11', { as: 'plain' });
    expect(screen.queryByRole('button', { name: /팀 바꾸기/ })).toBeNull();
    one.unmount();
    const r = await openRoom();
    await r.user.click(button('사이드 프로젝트 A팀, 팀 바꾸기'));
    await quiet();
    const menu = screen.getByRole('menu', { name: '팀 바꾸기' });
    expect(within(menu).getAllByRole('menuitem').map((m) => m.getAttribute('aria-current'))).toEqual(['true', null]);
    await r.user.click(within(menu).getByRole('menuitem', { name: '알고리즘 스터디' }));
    await quiet();
    expect(at(r)).toMatch(/^\/teams\/2\/chat/);
  });
});

describe('상태 (49-6)', () => {
  it('여는 동안 팀 줄은 바로 보이고 채널과 대화는 뼈대다', async () => {
    realtime.answer = 'silent';
    await openChatScreen('/teams/1/chat/11');
    await settle(() => void document.querySelector('[data-chat]')!.getAttribute('data-chat'));
    expect(screen.getByText('사이드 프로젝트 A팀', { selector: '.teamName' })).toBeInTheDocument();
    expect(document.querySelector('.room [aria-busy="true"]')).not.toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('채널 목록을 받지 못하면 화면 전체가 실패이고 [다시 시도]로 연다', async () => {
    breakRequests('teamChannels', 'network', 1);
    const r = await openChatScreen('/teams/1/chat/11');
    await settle(() => void button('다시 시도'));
    expect(document.querySelector('[data-chat]')).toBeNull();
    await r.user.click(button('다시 시도'));
    await settle(() => void field());
  });

  it('메시지만 받지 못하면 채널 칸은 두고 대화 자리에만 말한다', async () => {
    backend.on('chatMessages', () => {
      throw backendError('INTERNAL_ERROR');
    });
    const r = await openChatScreen('/teams/1/chat/11');
    await settle(() => void button('다시 시도'));
    expect(channelNames()).toEqual(['일반', '자유']);
    expect(heading('일반')).toBeInTheDocument();
    serveChat(world);
    await r.user.click(button('다시 시도'));
    await settle(() => void field());
  });

  it('채널 0개: 팀장은 [채널 만들기], 팀원은 기다리라는 말. 주소에 남은 채널은 지운다', async () => {
    world.channels = [];
    const plain = await openChatScreen('/teams/1/chat/11', { as: 'plain' });
    await settle(() => void screen.getByText('팀장이 채널을 만들면 여기에 보여요.'));
    await quiet();
    expect(at(plain)).toBe('/teams/1/chat');
    expect(screen.queryByRole('button', { name: '채널 만들기' })).toBeNull();
    plain.unmount();
    const r = await openChatScreen('/teams/1/chat');
    await settle(() => void screen.getByText('채널을 만들면 팀원 모두가 바로 쓸 수 있어요.'));
    await r.user.click(button('채널 만들기'));
    await r.user.type(screen.getByRole('textbox', { name: /채널 이름/ }), '잡담');
    await r.user.click(button('만들기'));
    await settle(() => expect(field()).toHaveAccessibleName('잡담에 보낼 메시지'));
    expect(toasts()).toEqual(['채널을 만들었어요.']);
  });

  it('없는 채널의 주소: 찾는 내용이 없다고 말하고 채널 칸은 그대로 쓴다', async () => {
    await openChatScreen('/teams/1/chat/999');
    await settle(() => void heading('찾는 내용이 없어요.'));
    expect(screen.getByText('삭제됐을 수 있어요.')).toBeInTheDocument();
    expect(channelNames()).toEqual(['일반', '자유']);
  });

  it('메시지 0개', async () => {
    await openRoom();
    expect(screen.getByText('아직 메시지가 없어요.')).toBeInTheDocument();
    expect(screen.getByText('첫 메시지를 보내 보세요.')).toBeInTheDocument();
  });
});

describe('없어진 것 (49-10)', () => {
  // user-event가 넣어 둔 클립보드
  const copied = () => navigator.clipboard.readText();

  it('CT17: 보던 채널이 삭제되면 제목으로 초점이 가고, 쓰던 글을 복사할 수 있다', async () => {
    const r = await openRoom();
    await r.user.type(field(), '쓰던 글');
    const gone = world.channels.shift()!;
    act(() => world.tellChannel('CHANNEL_DELETED', gone));
    await settle(() => expect(heading('채널이 삭제됐어요.')).toHaveFocus());
    expect(screen.getByText('다른 채널을 골라 주세요.')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(channelNames()).toEqual(['자유']);
    await r.user.click(button('글 복사'));
    await quiet();
    expect(await copied()).toBe('쓰던 글');
  });

  it('고치던 글도 따로 복사할 수 있다', async () => {
    const mine = world.put('11', '1', '처음 글');
    const r = await openRoom();
    await r.user.type(field(), '쓰던 글');
    await r.user.click(button(/^내 메시지 수정/));
    await r.user.type(screen.getByRole('textbox', { name: '메시지 수정' }), ' 고침');
    expect(mine.content).toBe('처음 글');
    const gone = world.channels.shift()!;
    act(() => world.tellChannel('CHANNEL_DELETED', gone));
    await settle(() => void heading('채널이 삭제됐어요.'));
    const copies = screen.getAllByRole('button', { name: '글 복사' });
    expect(copies).toHaveLength(2);
    await r.user.click(copies[0]!);
    await quiet();
    expect(await copied()).toBe('쓰던 글');
    await r.user.click(copies[1]!);
    await quiet();
    expect(await copied()).toBe('처음 글 고침');
  });

  it('보던 중에 팀을 떠나면 메시지를 지우고 그렇게 말한다. 초점은 제목', async () => {
    world.put('11', '2', '팀 비밀');
    const r = await openRoom('/teams/1/chat/11', { as: 'plain' });
    await r.user.type(field(), '쓰던 글');
    leave('2');
    await r.user.keyboard('{Enter}');
    await settle(() => void screen.getByText(LEFT));
    await quiet();
    expect(screen.getByText('지금 팀원만 볼 수 있어요.')).toBeInTheDocument();
    expect(heading(LEFT)).toHaveFocus();
    expect(screen.queryByText('팀 비밀')).toBeNull();
    expect(screen.getByRole('link', { name: '내 팀으로' })).toHaveAttribute('href', '/teams');
    await r.user.click(button('글 복사'));
    await quiet();
    expect(await copied()).toBe('쓰던 글');
    // 채팅은 그만 듣고, 연결은 내 알림만 듣는다
    expect(realtime.topics()).toEqual(['/user/queue/notifications']);
  });
});

describe('채널 알림 끄기 (49-17)', () => {
  const pick = async (r: Awaited<ReturnType<typeof openRoom>>, name: string) => {
    await r.user.click(button('일반 채널 메뉴'));
    await r.user.click(screen.getByRole('menuitem', { name }));
    await quiet();
  };

  it('끄면 채널 줄에 표시가 있고 안 읽은 수는 그대로다. 켜면 표시가 없다', async () => {
    const r = await openRoom();
    await pick(r, '알림 끄기');
    expect(toasts()).toEqual(['알림을 껐어요. 나를 부른 메시지는 알려 드려요.']);
    expect(channelLink('일반')).toHaveAccessibleDescription('알림 꺼짐');
    expect(world.channels[0]!.mutedBy).toEqual(['1']);
    world.channels[1]!.mutedBy.push('1');
    world.say('12', '2', '조용히');
    await r.user.click(channelLink('자유'));
    await quiet();
    await r.user.click(channelLink('일반'));
    await quiet();
    await pick(r, '알림 켜기');
    expect(toasts()).toContain('알림을 켰어요.');
    expect(channelLink('일반')).not.toHaveAccessibleDescription();
  });

  it('이미 삭제된 채널이면 그렇게 말한다', async () => {
    const r = await openRoom();
    world.channels = world.channels.slice(1);
    await pick(r, '알림 끄기');
    expect(toasts()).toEqual(['이미 삭제된 채널이에요.']);
  });
});

describe('CT18 채널 만들기 · 이름 바꾸기 · 삭제 (49-12)', () => {
  const nameField = () => screen.getByRole<HTMLInputElement>('textbox', { name: /채널 이름/ });
  const openCreate = async () => {
    const r = await openRoom();
    await r.user.click(button('채널 만들기'));
    return r;
  };

  it('팀원에게는 [채널 만들기]가 없고 메뉴에는 알림만 있다', async () => {
    const r = await openRoom('/teams/1/chat/11', { as: 'plain' });
    expect(screen.queryByRole('button', { name: '채널 만들기' })).toBeNull();
    await r.user.click(button('일반 채널 메뉴'));
    expect(screen.getAllByRole('menuitem').map((el) => el.textContent)).toEqual(['알림 끄기']);
  });

  it.each([
    ['비었음', '   ', null, '채널 이름을 입력해 주세요.'],
    ['20자 넘음', '가'.repeat(21), null, '채널 이름은 20자까지 쓸 수 있어요.'],
    ['같은 이름', '자유', null, '이미 있는 채널 이름이에요.'],
    ['서버가 거절', '이상한이름', 'VALIDATION_FAILED', '채널 이름을 다시 확인해 주세요.'],
  ])('%s: 칸 아래에 말하고 칸에 초점, 고치면 지운다', async (_n, text, code, message) => {
    const r = await openCreate();
    if (code)
      backend.on('createChatChannel', () => {
        throw backendError(code);
      });
    await r.user.type(nameField(), text);
    await r.user.click(button('만들기'));
    await settle(() => expect(nameField()).toHaveAccessibleDescription(expect.stringContaining(message)));
    expect(nameField()).toHaveFocus();
    expect(toasts()).toEqual([]);
    await r.user.type(nameField(), '가');
    expect(screen.queryByText(message)).toBeNull();
  });

  it('50개면 [채널 만들기] 대신 안내가 있다', async () => {
    world.channels = Array.from({ length: 50 }, (_, i) => ({ id: String(11 + i), name: `채널${i}`, messages: [], readBy: {}, mutedBy: [] }));
    await openRoom();
    expect(screen.queryByRole('button', { name: '채널 만들기' })).toBeNull();
    expect(screen.getByText('채널은 50개까지 만들 수 있어요.')).toBeInTheDocument();
  });

  it('그새 50개가 됐으면 창을 닫고 알린다', async () => {
    const r = await openCreate();
    backend.on('createChatChannel', () => {
      throw backendError('CHAT_CHANNEL_LIMIT_EXCEEDED');
    });
    await r.user.type(nameField(), '잡담');
    await r.user.click(button('만들기'));
    await settle(() => expect(toasts()).toEqual(['채널은 50개까지 만들 수 있어요.']));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('그새 팀장이 아니면 창을 닫고 알린 뒤 버튼을 없앤다', async () => {
    const r = await openCreate();
    world.leaderId = '2';
    teams.teams[0]!.leaderId = '2';
    await r.user.type(nameField(), '잡담');
    await r.user.click(button('만들기'));
    await settle(() => expect(toasts()).toEqual(['팀장만 할 수 있어요.']));
    await quiet();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('button', { name: '채널 만들기' })).toBeNull();
    expect(field()).toBeInTheDocument();
  });

  it('이름을 바꾸면 목록과 머리가 함께 바뀐다', async () => {
    const r = await openRoom();
    await r.user.click(button('일반 채널 메뉴'));
    await r.user.click(screen.getByRole('menuitem', { name: '이름 바꾸기' }));
    expect(nameField()).toHaveValue('일반');
    await r.user.clear(nameField());
    await r.user.type(nameField(), '공지방');
    await r.user.click(button('저장'));
    await settle(() => void heading('공지방'));
    expect(channelNames()).toEqual(['공지방', '자유']);
    expect(button('공지방 채널 메뉴')).toHaveFocus();
  });

  it('삭제하면 맨 위 채널이 열린다. 주소는 바뀌어 뒤로 가도 삭제한 채널이 아니다', async () => {
    const r = await openRoom();
    await r.user.click(button('일반 채널 메뉴'));
    await r.user.click(screen.getByRole('menuitem', { name: '채널 삭제' }));
    const dialog = screen.getByRole('dialog', { name: "'일반' 채널을 삭제할까요?" });
    expect(dialog).toHaveTextContent('이 채널의 메시지가 모두 사라져요. 이 채널에 연결한 레포도 함께 해제돼요. 되돌릴 수 없어요.');
    await r.user.click(within(dialog).getByRole('button', { name: '삭제' }));
    await settle(() => expect(field()).toHaveAccessibleName('자유에 보낼 메시지'));
    expect(at(r)).toBe('/teams/1/chat/12');
    expect(r.router.state.historyAction).toBe('REPLACE');
    expect(toasts()).toEqual(['채널을 삭제했어요.']);
    expect(lines()).toEqual([]);
  });
});

it('Ctrl로 누른 채널 링크는 브라우저에 맡긴다', async () => {
  const r = await openRoom();
  const allowed = fireEvent.click(channelLink('자유'), { ctrlKey: true });
  expect(allowed).toBe(true);
  expect(at(r)).toBe('/teams/1/chat/11');
});
