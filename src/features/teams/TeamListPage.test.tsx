import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { backend, backendError } from '@/test/backend';
import { renderRoute } from '@/test/render';

/** 백엔드 myTeams 한 줄 (team.graphqls Team + team-board.graphqls weekSummary) */
const team = (o: { id: string; name: string; isPublic: boolean; isLeader: boolean; memberCount: number; pass: number; notYet: number; unread?: number | null }) => ({
  id: o.id,
  name: o.name,
  isPublic: o.isPublic,
  isLeader: o.isLeader,
  memberCount: o.memberCount,
  weekSummary: { weekStart: '2026-09-28', passCount: o.pass, failCount: 0, notYetCount: o.notYet },
  unreadChatCount: o.unread ?? null,
});

const invitations = (n: number) => ({ items: Array.from({ length: n }, (_, i) => ({ id: String(i + 1) })), nextCursor: null });

describe('TM-01 내 팀 목록', () => {
  beforeEach(() => {
    backend
      .on('myTeams', [
        team({ id: '1', name: '사이드 프로젝트 A팀', isPublic: true, isLeader: true, memberCount: 4, pass: 1, notYet: 3 }),
        team({ id: '2', name: '알고리즘 스터디', isPublic: false, isLeader: false, memberCount: 6, pass: 3, notYet: 3 }),
      ])
      .on('receivedTeamInvitations', invitations(2));
  });

  it('ACC-TM01-02 카드: 실제 팀 이름 · 내가 팀장인 팀만 팀장 배지 · 공개 설정 배지 · 통과/아직만 (미달 없음)', async () => {
    renderRoute('/teams', { bridge: true });
    const list = await screen.findByRole('list', { name: '내 팀' });
    const cards = within(list).getAllByRole('listitem');
    expect(cards).toHaveLength(2);

    const [a, algo] = cards as [HTMLElement, HTMLElement];
    expect(within(a).getByRole('link', { name: '사이드 프로젝트 A팀' })).toHaveAttribute('href', '/teams/1');
    expect(within(a).getByRole('heading', { name: '사이드 프로젝트 A팀' })).toBeInTheDocument();
    expect(within(a).getByText('팀장')).toBeInTheDocument();
    expect(within(a).getByText('공개')).toBeInTheDocument();
    expect(a).toHaveTextContent('팀원 4명');
    expect(a).toHaveTextContent('이번 주 통과 1명');
    expect(a).toHaveTextContent('아직 3명');

    // 비공개 팀도 본인 소속 목록에서는 실제 이름 (5-2-4) — 서버가 본인에게 실명을 준다
    expect(within(algo).getByRole('heading', { name: '알고리즘 스터디' })).toBeInTheDocument();
    expect(within(algo).getByText('비공개')).toBeInTheDocument();
    expect(within(algo).queryByText('팀장')).not.toBeInTheDocument();
    expect(algo).toHaveTextContent('팀원 6명');

    // M-06: 진행 중인 주에는 '미달'을 쓰지 않는다
    expect(screen.queryByText(/미달/)).not.toBeInTheDocument();
    // ② 상단 액션 — [+ 팀 만들기] 채운 초록 → [팀 참가] 테두리 (채움 시각규격 10-8 §1-1, 순서 흐름문구 26-8 · 화면정의서 TM-01 ①)
    const create = screen.getByRole('link', { name: '팀 만들기' });
    const join = screen.getByRole('link', { name: '팀 참가' });
    expect(create).toHaveAttribute('href', '/teams/new');
    expect(join).toHaveAttribute('href', '/teams/join');
    expect(create).toHaveClass('primary');
    expect(join).toHaveClass('outline');
    expect(create.compareDocumentPosition(join) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('③ 받은 초대 배너: "받은 초대 2건" + [보러 가기] → TM-04', async () => {
    const { user, router } = renderRoute('/teams', { bridge: true });
    // 헤더 '팀' 배지 설명(숨김, 흐름문구 18절 M9-2 ①)도 같은 글자일 수 있어 본문 안에서 찾는다
    expect(await within(await screen.findByRole('main')).findByText('받은 초대 2건')).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: '보러 가기' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/invitations'));
  });

  it('ACC-TM01-01 · Q-04 T13 팀 0개: 빈 상태 "참가한 팀이 없어요." + [팀 만들기] [팀 참가], 상단 ② 버튼은 숨김 (받은 초대 배너는 유지)', async () => {
    backend.on('myTeams', []).on('receivedTeamInvitations', invitations(1));
    renderRoute('/teams', { as: 'noteam', bridge: true });
    expect(await screen.findByText('참가한 팀이 없어요.')).toBeInTheDocument(); // Q-04 T13
    expect(screen.queryByText('아직 참가한 팀이 없어요.')).not.toBeInTheDocument();
    expect(screen.getByText('팀을 만들거나 초대코드로 참가해 보세요.')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: '팀 만들기' })).toHaveLength(1);
    expect(screen.getAllByRole('link', { name: '팀 참가' })).toHaveLength(1);
    // 빈 상태도 머리와 같은 순서 · 모양 (흐름문구 26-8, 동일성 ①)
    const create = screen.getByRole('link', { name: '팀 만들기' });
    const join = screen.getByRole('link', { name: '팀 참가' });
    expect(create).toHaveClass('primary');
    expect(join).toHaveClass('outline');
    expect(create.compareDocumentPosition(join) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // 헤더 '팀' 배지 설명(숨김, 흐름문구 18절 M9-2 ①)도 같은 글자라 본문 안에서 찾는다
    expect(within(screen.getByRole('main')).getByText('받은 초대 1건')).toBeInTheDocument();
  });

  describe('CT4 [채팅] (흐름문구 49-4)', () => {
    const two = (a: number | null, b: number | null) => [
      team({ id: '1', name: 'A팀', isPublic: true, isLeader: true, memberCount: 4, pass: 1, notYet: 3, unread: a }),
      team({ id: '2', name: 'B팀', isPublic: false, isLeader: false, memberCount: 6, pass: 3, notYet: 3, unread: b }),
    ];

    it('카드는 현황판, [채팅]은 채팅으로 간다. 링크 안에 링크 · 버튼이 없고, Tab 차례는 카드 → [채팅]', async () => {
      backend.on('myTeams', two(3, 0));
      const { user, router } = renderRoute('/teams', { bridge: true });
      const list = await screen.findByRole('list', { name: '내 팀' });
      const links = within(list).getAllByRole('link');
      expect(links.map((l) => [l.getAttribute('aria-label') ?? l.textContent, l.getAttribute('href')])).toEqual([
        ['A팀', '/teams/1'],
        ['A팀 채팅', '/teams/1/chat'],
        ['B팀', '/teams/2'],
        ['B팀 채팅', '/teams/2/chat'],
      ]);
      expect(list.querySelector('a a, a button, button a')).toBeNull();
      links[0]?.focus();
      await user.tab();
      expect(links[1]).toHaveFocus();
      // 카드 상자를 덮는 것은 팀 이름 링크다
      expect(links[0]).toHaveClass('teamLink');
      expect(links[0]?.closest('.teamCard')?.tagName).toBe('DIV');
      await user.click(links[1] as HTMLElement);
      await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/teams\/1\/chat/));
    });

    it('안 읽은 수는 숫자와 설명으로. 100부터 99+로 보이고 센 수를 읽는다', async () => {
      backend.on('myTeams', two(3, 137));
      renderRoute('/teams', { bridge: true });
      const a = await screen.findByRole('link', { name: 'A팀 채팅' });
      await waitFor(() => expect(a).toHaveAccessibleDescription('안 읽은 메시지 3개'));
      expect(a).toHaveTextContent('채팅3');
      const b = screen.getByRole('link', { name: 'B팀 채팅' });
      expect(b).toHaveTextContent('채팅99+');
      expect(b).toHaveAccessibleDescription('안 읽은 메시지 137개');
    });

    it('0 · null이면 숫자도 설명도 없다', async () => {
      let asked = 0;
      backend.on('myTeams', (_args, ctx) => {
        if (ctx.query.includes('unreadChatCount')) asked += 1;
        return two(0, null);
      });
      renderRoute('/teams', { bridge: true });
      await screen.findByRole('link', { name: 'A팀 채팅' });
      await waitFor(() => expect(asked).toBe(1));
      for (const name of ['A팀 채팅', 'B팀 채팅']) {
        const link = screen.getByRole('link', { name });
        expect(link.textContent).toBe('채팅');
        expect(link).not.toHaveAttribute('aria-describedby');
      }
    });

    it('수를 받지 못해도 목록은 그대로고 오류로 말하지 않는다', async () => {
      backend.on('myTeams', (_args, ctx) => {
        if (ctx.query.includes('unreadChatCount')) throw backendError('INTERNAL_ERROR');
        return two(null, null);
      });
      renderRoute('/teams', { bridge: true });
      expect((await screen.findByRole('link', { name: 'A팀 채팅' })).textContent).toBe('채팅');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('받은 초대가 0건이면 배너가 없다', async () => {
    backend.on('receivedTeamInvitations', invitations(0));
    renderRoute('/teams', { as: 'plain', bridge: true });
    expect(await screen.findByRole('list', { name: '내 팀' })).toBeInTheDocument();
    expect(screen.queryByText(/받은 초대/)).not.toBeInTheDocument();
  });

  it('서버 요청: 로그인한 회원 토큰으로 myTeams를 묻는다', async () => {
    renderRoute('/teams', { bridge: true });
    await screen.findByRole('list', { name: '내 팀' });
    expect(backend.calls('myTeams').length).toBeGreaterThan(0);
    expect(backend.calls('myTeams').every((c) => c.auth === 'Bearer test.member')).toBe(true);
  });
});
