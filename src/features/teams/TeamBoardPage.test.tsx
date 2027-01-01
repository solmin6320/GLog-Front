import { act, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { backend, backendError } from '@/test/backend';
import { findTeam, leaveTeamAs, PEOPLE, postId, serveTeams, teamAs, teamWorld, type TeamWorld } from '@/test/fixtures/teams';
import { PERSONAS } from '@/test/personas';
import { renderRoute } from '@/test/render';
import { sentences } from '@/test/sentences';
import { TEAM_COPY } from './lib';

const NOTE = '팀원의 오늘 GitHub 기여는 조금 늦게 보일 수 있어요. 기록글은 바로 반영돼요.';

let world: TeamWorld;

/** h1 아래 보조 줄(PageTitle sub). 없으면 null */
const titleSub = (h1: HTMLElement) => h1.parentElement?.parentElement?.querySelector(':scope > p') ?? null;
const crumbText = () =>
  within(screen.getByRole('navigation', { name: '현재 위치' }))
    .getAllByRole('listitem')
    .map((li) => li.textContent)
    .filter(Boolean);
const teamA = () => findTeam(world, '1')!;

/** 표 본문 행: [이름, 인증일 수, 기록글, 경고, 상태] (아바타 글자 · 잔디 칸 설명은 뺀다) */
async function boardRows() {
  const table = await screen.findByRole('table', { name: '이번 주 팀원 현황' });
  const rows = within(table).getAllByRole('row').slice(1);
  return rows.map((r) => {
    const cells = within(r).getAllByRole('cell');
    const name = within(cells[0] as HTMLElement).getByRole('link').textContent ?? '';
    const me = within(cells[0] as HTMLElement).queryByText('나') ? '(나)' : '';
    const days = cells[1]?.querySelector('b')?.textContent ?? '';
    return [`${name}${me}`, days, ...cells.slice(2).map((c) => c.textContent?.trim() ?? '')];
  });
}

describe('TM-05 팀 현황판', () => {
  beforeEach(() => {
    world = teamWorld();
    serveTeams(world);
  });

  it('현황판 응답의 사진이 비어 와도 — 헤더와 내 행의 사진을 첫 글자로 바꾸지 않는다 (사용자 신고 2026-12-26)', async () => {
    const photo = 'https://avatars.githubusercontent.com/u/1';
    const { id, nickname, githubLogin, status, role } = PERSONAS.member;
    backend.on('me', { id, nickname, githubLogin, status, role, profileImageUrl: photo });
    renderRoute('/teams/1', { bridge: true });
    await boardRows();
    expect(within(screen.getByRole('banner')).getByRole('link', { name: /내 프로필/ }).querySelector('img')).toHaveAttribute('src', photo);
    const mine = within(screen.getByRole('table', { name: '이번 주 팀원 현황' })).getByRole('row', { name: /한동관/ });
    expect(mine.querySelector('img')).toHaveAttribute('src', photo);
  });

  it('팀원의 사진을 보인다 — 다른 화면에서 받은 적이 없어도 (백엔드 #143)', async () => {
    const photo = 'https://avatars.githubusercontent.com/u/2';
    teamA().board!.rows.find((r) => r.memberId === '2')!.profileImageUrl = photo;
    renderRoute('/teams/1', { bridge: true });
    await boardRows();
    const table = screen.getByRole('table', { name: '이번 주 팀원 현황' });
    expect(within(table).getByRole('row', { name: /김철수/ }).querySelector('img')).toHaveAttribute('src', photo);
    expect(within(table).getByRole('row', { name: /이영희/ }).querySelector('img')).toBeNull();
  });

  it('ACC-TM05-03 · 04 · 06 W-09 A팀: 머리 · 갱신 기준 · 5개 칸 · 본인 행 강조 · 이 팀 경고만 · 미달 없음', async () => {
    renderRoute('/teams/1', { bridge: true });
    expect(await screen.findByRole('heading', { level: 1, name: '사이드 프로젝트 A팀' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: '이번 주 (9/28 ~ 10/4)' })).toBeInTheDocument();
    // H-01 T7: 다른 화면과 같은 모양 ('인증일은'이 없다)
    expect(screen.getByText('오늘 오전 6시 기준')).toBeInTheDocument();
    expect(screen.queryByText(/인증일은/)).not.toBeInTheDocument();
    // 범례 없는 미니 7칸 그대로 — 홈 B안 범례 변경(16-11 ⑥)과 상관없다
    expect(screen.queryByText('남은 날')).not.toBeInTheDocument();

    const table = screen.getByRole('table', { name: '이번 주 팀원 현황' });
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['이름', '인증일', '기록글', '경고', '상태']);

    const rows = await boardRows();
    // 이름 · 인증일 · 기록글 · 경고 · 상태 (목업 W-09 TEAM 배열)
    expect(rows).toEqual([
      ['한동관(나)', '2일', '1개', '1', '아직'],
      ['김철수', '4일', '2개', '0', '통과'],
      ['이영희', '0일', '0개', '2', '아직'],
      ['박민수', '4일', '0개', '0', '아직'],
    ]);
    const viewerRow = within(table).getAllByRole('row')[1];
    expect(viewerRow).toHaveAttribute('data-tone', 'me');
    expect(screen.queryByText('미달')).not.toBeInTheDocument();
    // ACC-TM05-05 벌칙 대상 표시는 넣지 않는다
    expect(screen.queryByText('벌칙 대상')).not.toBeInTheDocument();
    expect(screen.getByText(/경고는 이 팀에서 받은 것만 세요/)).toBeInTheDocument();
    // H-01 T7: 표 아래 첫 줄은 반영 안내, 다음 줄이 경고 문장
    expect(screen.getByText(sentences(NOTE)).nextElementSibling).toHaveTextContent(/^경고는 이 팀에서 받은 것만 세요/);
  });

  // 흐름문구 20-9 R6 · 시각규격 10-5 V1(잴 수 있는 것): 판정 보류가 남은 팀원(서버 warningCount null)
  it('R6 F-R2: 경고 null 팀원은 경고 칸 "확인 중"(회원 화면 배지), 표 아래 같은 문단 끝에 안내 한 문장. 숫자 0 행은 0', async () => {
    teamA().board!.rows.find((r) => r.memberId === '2')!.warningCount = null;
    renderRoute('/teams/1', { bridge: true });
    expect(await boardRows()).toEqual([
      ['한동관(나)', '2일', '1개', '1', '아직'],
      ['김철수', '4일', '2개', '확인 중', '통과'],
      ['이영희', '0일', '0개', '2', '아직'],
      ['박민수', '4일', '0개', '0', '아직'],
    ]);
    // 프로필 · 홈 경고 칸과 같은 배지(mute) — 0도 '—'도 아니다. 벌칙 대상도 없다
    const table = screen.getByRole('table', { name: '이번 주 팀원 현황' });
    const chulsoo = within(table).getAllByRole('row')[2] as HTMLElement;
    expect(within(chulsoo).getByText('확인 중')).toHaveAttribute('data-tone', 'mute');
    expect(screen.queryByText('벌칙 대상')).not.toBeInTheDocument();
    // V1: 새 줄 · 새 문단이 아니라 지금 경고 문단 하나에 덧붙인다
    expect(screen.getByText(sentences(NOTE)).nextElementSibling).toHaveTextContent(
      '경고는 이 팀에서 받은 것만 세요. “아직”은 주가 끝나지 않아 만회할 수 있다는 뜻이에요. 경고 “확인 중”은 판정 확인이 끝나면 숫자로 보여 드려요.',
    );
    expect(screen.getByText(sentences(NOTE)).nextElementSibling?.nextElementSibling ?? null).toBeNull();
  });

  it('R6: 경고 null 행이 없으면 "확인 중" 안내 문장이 없다', async () => {
    renderRoute('/teams/1', { bridge: true });
    await boardRows();
    expect(screen.queryByText(/판정 확인이 끝나면 숫자로 보여 드려요/)).not.toBeInTheDocument();
    expect(screen.queryByText('확인 중')).not.toBeInTheDocument();
  });

  it('ACC-TM05-10 · 13 이 팀의 기록글 5건(전체보기 없음) · 이름 클릭 → PR-01', async () => {
    // 이름 클릭 뒤 PR-01이 부르는 조회 — 이동만 확인한다
    backend.on('profile', () => {
      throw backendError('NOT_FOUND');
    });
    const { user, router } = renderRoute('/teams/1', { bridge: true });
    const section = (await screen.findByRole('heading', { name: '이 팀의 기록글' })).closest('section') as HTMLElement;
    const links = within(section).getAllByRole('link');
    expect(links).toHaveLength(5);
    const redis = links.find((l) => l.textContent?.includes('Redis TTL이 적용되지 않던 문제'));
    // [말머리] 제목 작성자 날짜
    expect(redis).toHaveTextContent(/^트러블슈팅Redis TTL이 적용되지 않던 문제한동관9\/29$/);
    expect(redis?.getAttribute('href')).toMatch(/^\/posts\/[0-9a-f]{24}$/);
    expect(screen.queryByRole('link', { name: '전체보기' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: '김철수' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/profile/2'));
  });

  it('ACC-TM05-08 팀장: "팀장 전용" [팀 관리](QA C1) [개인 면제 요청]', async () => {
    renderRoute('/teams/1', { bridge: true });
    const group = await screen.findByRole('group', { name: '팀장 전용' });
    expect(within(group).getByRole('link', { name: '팀 관리' })).toHaveAttribute('href', '/teams/1/manage');
    expect(within(group).getByRole('link', { name: '개인 면제 요청' })).toHaveAttribute('href', '/teams/1/exemption');
  });

  describe('팀장 [팀 나가기] (흐름문구 30-8, T7 · T9 · T10)', () => {
    beforeEach(() => {
      backend.on('leaveTeam', ({ teamId }, ctx) => leaveTeamAs(world, teamId, ctx));
    });
    const leaveButton = () => screen.findByRole('button', { name: '팀 나가기' });

    it("T7 '팀장 전용' 묶음 뒤, 밖에 있고 확인창 · 토스트 · 이동이 팀 관리와 같다", async () => {
      const { user, router } = renderRoute('/teams/1', { bridge: true });
      const button = await leaveButton();
      const group = screen.getByRole('group', { name: '팀장 전용' });
      expect(group).not.toContainElement(button);
      expect(group.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(button).toHaveClass('danger');

      await user.click(button);
      const dialog = await screen.findByRole('dialog', { name: '팀에서 나갈까요?' });
      expect(within(dialog).getByText('김철수님이 팀장을 이어받아요.')).toBeInTheDocument();
      expect(within(dialog).getByText(sentences('나가도 받은 경고는 그대로 남아요. 이번 주 판정은 이 팀 소속으로 해요.'))).toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: '나가기' }));
      expect(await screen.findByText('팀에서 나왔어요. 김철수님이 팀장이 됐어요.')).toBeInTheDocument();
      await waitFor(() => expect(router.state.location.pathname).toBe('/teams'));
      expect(router.state.historyAction).toBe('REPLACE');
    });

    it('확인창의 사진은 현황판 조회(사진을 주지 않는다)가 뒤에 와도 남는다', async () => {
      const photo = 'https://avatars.githubusercontent.com/u/2?v=4';
      backend.on('team', ({ id }, ctx) => ({ ...teamAs(world, id, ctx), nextLeader: { ...PEOPLE['2'], profileImageUrl: photo } }));
      const { user } = renderRoute('/teams/1', { bridge: true });
      await boardRows();
      await user.click(await leaveButton());
      expect((await screen.findByRole('dialog')).querySelector('img')).toHaveAttribute('src', photo);
    });

    it.each([
      ['혼자', { memberIds: ['1'] }],
      ['팀원은 있는데 이어받을 사람이 없음', { suspendedIds: ['2', '3', '4'] }],
    ])('T9 %s: 버튼도 안내 문장도 없다', async (_label, o) => {
      Object.assign(teamA(), o);
      renderRoute('/teams/1', { bridge: true });
      await boardRows();
      expect(screen.getByRole('group', { name: '팀장 전용' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '팀 나가기' })).not.toBeInTheDocument();
      expect(screen.queryByText(/나갈 수 없어요/)).not.toBeInTheDocument();
    });

    it('T10 LEADER_LAST_MEMBER → 토스트, 화면에 남고 [팀 나가기]가 사라진다. 커서는 그 버튼 줄로', async () => {
      const { user, router } = renderRoute('/teams/1', { bridge: true });
      await boardRows();
      await user.click(await leaveButton());
      const dialog = await screen.findByRole('dialog');
      teamA().memberIds = ['1'];
      await user.click(within(dialog).getByRole('button', { name: '나가기' }));
      expect(await screen.findByText('다른 팀원이 없어 나갈 수 없어요. 팀 삭제만 할 수 있어요.')).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByRole('button', { name: '팀 나가기' })).not.toBeInTheDocument());
      expect(router.state.location.pathname).toBe('/teams/1');
      // 현황판도 다시 받는다
      await waitFor(async () => expect(await boardRows()).toHaveLength(1));
      await waitFor(() => expect(screen.getByRole('link', { name: '이 팀으로 글쓰기' }).parentElement).toHaveFocus());
    });

    it('M17 팀원이 남아 있으면 "이어받을 수 있는 팀원이 없어"라고 말한다', async () => {
      const { user } = renderRoute('/teams/1', { bridge: true });
      await user.click(await leaveButton());
      const dialog = await screen.findByRole('dialog');
      teamA().suspendedIds = ['2', '3', '4'];
      await user.click(within(dialog).getByRole('button', { name: '나가기' }));
      expect(await screen.findByText('팀장을 이어받을 수 있는 팀원이 없어 지금은 나갈 수 없어요.')).toBeInTheDocument();
    });
  });

  describe('[팀 채팅] (흐름문구 49-4)', () => {
    /** 안 읽은 수를 묻는 조회에만 answer로 답한다 — 세션 · 역할 확인도 myTeams를 묻는다 */
    const onUnread = (answer: () => unknown) =>
      backend.on('myTeams', (_args, ctx) =>
        ctx.query.includes('unreadChatCount') ? answer() : world.teams.filter((t) => t.memberIds.includes(ctx.viewer?.id ?? '')).map((t) => teamAs(world, t.id, ctx)),
      );
    const unread = (n: number | null) => onUnread(() => [{ id: '1', name: '사이드 프로젝트 A팀', imageUrl: null, unreadChatCount: n }]);

    it.each([
      ['팀장', 'member', ['팀 채팅', '이 팀으로 글쓰기', '팀 관리', '개인 면제 요청', '팀 나가기']],
      ['팀원', 'plain', ['팀 채팅', '이 팀으로 글쓰기', '팀 나가기']],
    ] as const)('%s: 버튼 줄의 맨 앞이고 뒤의 차례는 그대로다', async (_who, as, names) => {
      unread(0);
      renderRoute('/teams/1', { as, bridge: true });
      await screen.findByRole('button', { name: '팀 나가기' });
      const chat = screen.getByRole('link', { name: '팀 채팅' });
      expect(chat).toHaveAttribute('href', '/teams/1/chat');
      const row = chat.parentElement as HTMLElement;
      expect([...row.querySelectorAll('a, button')].map((e) => e.textContent)).toEqual(names);
    });

    // 폭과 자리는 브라우저에서 잰다. 여기서는 그 모양을 고르는 클래스가 수를 받기 전부터 붙어 있고 바뀌지 않는지 본다
    it.each([
      ['팀장: 버튼 줄이 늘 제목 아래다', 'member', 'actions below', 'titleActions'],
      ['팀원: 휴대폰에서 [팀 나가기]가 늘 둘째 줄이다', 'plain', 'actions', 'titleActions memberActions'],
    ] as const)('%s — 안 읽은 수가 오기 전과 뒤가 같다 (시각규격 37절 2항)', async (_name, as, outer, inner) => {
      let arrive = () => {};
      const late = new Promise<void>((resolve) => (arrive = resolve));
      onUnread(() => late.then(() => [{ id: '1', name: '사이드 프로젝트 A팀', imageUrl: null, unreadChatCount: 7 }]));
      renderRoute('/teams/1', { as, bridge: true });
      await boardRows();
      const chat = screen.getByRole('link', { name: '팀 채팅' });
      const row = chat.parentElement as HTMLElement;
      const classes = () => [row.parentElement?.className, row.className];
      expect(chat).toHaveTextContent(/^팀 채팅$/);
      expect(classes()).toEqual([outer, inner]);
      arrive();
      await waitFor(() => expect(chat).toHaveTextContent('팀 채팅7'));
      expect(classes()).toEqual([outer, inner]);
    });

    it('안 읽은 수는 이름이 아니라 설명으로 읽고, 다시 들어올 때마다 새로 받는다', async () => {
      unread(137);
      const { router } = renderRoute('/teams/1', { bridge: true });
      const chat = await screen.findByRole('link', { name: '팀 채팅' });
      await waitFor(() => expect(chat).toHaveAccessibleDescription('안 읽은 메시지 137개'));
      expect(chat).toHaveTextContent('팀 채팅99+');
      // 채팅을 읽고 돌아왔다
      unread(2);
      await act(() => router.navigate('/notices'));
      await waitFor(() => expect(screen.queryByRole('link', { name: '팀 채팅' })).not.toBeInTheDocument());
      await act(() => router.navigate('/teams/1'));
      const again = await screen.findByRole('link', { name: '팀 채팅' });
      await waitFor(() => expect(again).toHaveAccessibleDescription('안 읽은 메시지 2개'));
    });

    it('받지 못해도 현황판은 그대로고 숫자만 없다', async () => {
      let asked = 0;
      onUnread(() => {
        asked += 1;
        throw backendError('INTERNAL_ERROR');
      });
      renderRoute('/teams/1', { bridge: true });
      await boardRows();
      await waitFor(() => expect(asked).toBe(1));
      const chat = screen.getByRole('link', { name: '팀 채팅' });
      expect(chat.textContent).toBe('팀 채팅');
      expect(chat).not.toHaveAttribute('aria-describedby');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('ACC-TM05-08 · 09 팀원: 보조 메뉴 없음 · [팀 나가기] → 확인 → /teams + 토스트', async () => {
    backend.on('leaveTeam', ({ teamId }) => {
      const t = findTeam(world, teamId)!;
      t.memberIds = t.memberIds.filter((id) => id !== '2');
      return true;
    });
    const { user, router } = renderRoute('/teams/1', { as: 'plain', bridge: true });
    await user.click(await screen.findByRole('button', { name: '팀 나가기' }));
    expect(screen.queryByRole('group', { name: '팀장 전용' })).not.toBeInTheDocument();
    const dialog = await screen.findByRole('dialog', { name: '팀에서 나갈까요?' });
    // Q-04 T12: 나가는 순간 이번 주 판정이 남는다는 것을 알린다 (마지막 팀이든 아니든 같은 문장)
    // T11: 팀원 확인창은 이 두 문장뿐이다 — 이어받을 사람을 말하지 않고, 본문을 설명으로 읽지도 않는다(전과 같음)
    expect(within(dialog).getByText(sentences('나가도 받은 경고는 그대로 남아요. 이번 주 판정은 이 팀 소속으로 해요.'))).toBeInTheDocument();
    expect(dialog).not.toHaveTextContent('이어받아요');
    expect(dialog).not.toHaveAttribute('aria-describedby');
    await user.click(within(dialog).getByRole('button', { name: '나가기' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams'));
    expect(await screen.findByText('팀에서 나왔어요.')).toBeInTheDocument();
    expect(backend.calls('leaveTeam').map((c) => c.args)).toEqual([{ teamId: '1' }]);
    // 김철수는 A팀뿐이었다 → 빈 목록 (나간 팀 카드가 잠깐도 남지 않는다). Q-04 T13: 막 나간 사람에게 '아직'을 쓰지 않는다
    expect(await screen.findByText('참가한 팀이 없어요.')).toBeInTheDocument();
    expect(screen.queryByText('사이드 프로젝트 A팀')).not.toBeInTheDocument();
  });

  it('[팀 나가기] 확인에서 취소하면 아무 일도 없다', async () => {
    const { user, router } = renderRoute('/teams/1', { as: 'plain', bridge: true });
    await user.click(await screen.findByRole('button', { name: '팀 나가기' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '취소' }));
    expect(router.state.location.pathname).toBe('/teams/1');
    expect(screen.getByRole('table', { name: '이번 주 팀원 현황' })).toBeInTheDocument();
  });

  // Q-18: 관리자는 소속과 상관없이 모든 팀 현황판을 본다 (흐름문구 25-2 ④, 화면정의서 3-1)
  it('T4 팀원이 아닌 관리자의 TM-05: 경로 "홈 › 팀 › {팀 이름}" · 이름 · 공개 배지 · 소개, 글쓰기 · 팀장 메뉴 · 나가기 없음, "나" 없음', async () => {
    findTeam(world, '3')!.description = '프론트 · 백엔드가 함께 만드는 웹 프로젝트';
    renderRoute('/teams/3', { bridge: true });
    const h1 = await screen.findByRole('heading', { level: 1, name: '웹 프로젝트 B팀' });
    expect(screen.queryByText('이 페이지에 들어올 권한이 없어요.')).not.toBeInTheDocument();
    expect(screen.getByText('공개')).toBeInTheDocument();
    expect(await screen.findByText('프론트 · 백엔드가 함께 만드는 웹 프로젝트')).toBeInTheDocument();
    expect(titleSub(h1)).toHaveTextContent('프론트 · 백엔드가 함께 만드는 웹 프로젝트');
    await waitFor(() => expect(crumbText()).toEqual(['홈', '팀', '웹 프로젝트 B팀']));

    expect(await boardRows()).toEqual([
      ['강민호', '3일', '1개', '0', '통과'],
      ['박지훈', '1일', '0개', '1', '아직'],
    ]);
    for (const name of ['팀 채팅', '이 팀으로 글쓰기', '팀 관리', '개인 면제 요청', '팀 나가기', '기록 쓰러 가기']) {
      expect(screen.queryByRole('link', { name })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole('group', { name: '팀장 전용' })).not.toBeInTheDocument();
  });

  it('T4 팀원이 아닌 관리자: 활동이 없는 주의 안내에도 [기록 쓰러 가기]가 없다 (비공개 팀도 실제 이름)', async () => {
    renderRoute('/teams/6', { bridge: true });
    expect(await screen.findByRole('heading', { level: 1, name: '클라우드 인프라 스터디' })).toBeInTheDocument();
    expect(screen.getByText('비공개')).toBeInTheDocument();
    expect(await screen.findByText('이번 주 활동이 아직 없어요.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '기록 쓰러 가기' })).not.toBeInTheDocument();
  });

  it('T4 팀원인 관리자(알고리즘 스터디)는 일반 팀원 화면 — 경로에 "내 팀", [이 팀으로 글쓰기] · [팀 나가기]', async () => {
    renderRoute('/teams/2', { bridge: true });
    expect(await screen.findByRole('heading', { level: 1, name: '알고리즘 스터디' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '이 팀으로 글쓰기' })).toHaveAttribute('href', '/posts/new?type=devlog&team=2');
    expect(screen.getByRole('button', { name: '팀 나가기' })).toBeInTheDocument();
    await waitFor(() => expect(crumbText()).toEqual(['홈', '팀', '내 팀', '알고리즘 스터디']));
  });

  it.each([
    ['null', null],
    ['빈 칸', ''],
    ['보이지 않는 글자뿐', ' \u200B\u3000 '],
  ])('T8 소개가 %s이면 h1 아래 줄이 없다 (대체 문구도 없다)', async (_label, description) => {
    findTeam(world, '1')!.description = description;
    renderRoute('/teams/1', { bridge: true });
    const h1 = await screen.findByRole('heading', { level: 1, name: '사이드 프로젝트 A팀' });
    await boardRows();
    expect(titleSub(h1)).toBeNull();
    expect(screen.queryByText(/소개가 없어요/)).not.toBeInTheDocument();
  });

  it('T8 소개가 있으면 팀원에게도 h1 아래 줄', async () => {
    findTeam(world, '1')!.description = '사이드 프로젝트를 함께 끝까지';
    renderRoute('/teams/1', { bridge: true });
    const h1 = await screen.findByRole('heading', { level: 1, name: '사이드 프로젝트 A팀' });
    await waitFor(() => expect(titleSub(h1)).toHaveTextContent('사이드 프로젝트를 함께 끝까지'));
  });

  it('ACC-TM05-02 없는 teamId → 404', async () => {
    renderRoute('/teams/999', { bridge: true });
    expect(await screen.findByText('찾는 내용이 없어요.')).toBeInTheDocument();
  });

  it('ACC-TM05-12 잔디 조회 실패: 인증일 "—" + 배너', async () => {
    // E-32: 잔디를 못 불러온 팀원은 서버가 인증일 null
    teamA().board!.rows[0]!.verifiedDays = null;
    renderRoute('/teams/1', { bridge: true });
    expect(await screen.findByText(sentences('잔디를 불러오지 못했어요. 잠시 뒤에 다시 열어 보세요.'))).toBeInTheDocument();
    const rows = await boardRows();
    expect(rows[0]?.[1]).toBe('—');
  });

  it('ACC-TM05-11 팀원 전원 활동 0: 표 위 안내 + [기록 쓰러 가기] → 글쓰기, 표에는 팀원이 모두 보인다', async () => {
    const before = teamA().board!.rows;
    teamA().board!.rows = before.map((r) => ({ ...r, verifiedDays: 0, recordCount: 0, status: 'NOT_YET' as const }));
    renderRoute('/teams/1', { bridge: true, now: '2026-09-28T03:00:00+09:00' });
    const notice = await screen.findByText('이번 주 활동이 아직 없어요.');
    const write = screen.getByRole('link', { name: '기록 쓰러 가기' });
    expect(write).toHaveAttribute('href', '/posts/new?type=devlog&team=1');
    expect(await boardRows()).toEqual([
      ['한동관(나)', '0일', '0개', '1', '아직'],
      ['김철수', '0일', '0개', '0', '아직'],
      ['이영희', '0일', '0개', '2', '아직'],
      ['박민수', '0일', '0개', '0', '아직'],
    ]);
    // 읽는 차례: 안내 → 버튼 → 표. 처음부터 있는 글이라 알림(role)이 아니다
    expect(notice.compareDocumentPosition(write) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(write.compareDocumentPosition(screen.getByRole('table')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(notice.closest('[role="status"], [role="alert"]')).toBeNull();
    // 표 아래 안내 두 문단은 활동이 없어도 모두 있다
    expect(screen.getByText(sentences(NOTE))).toBeInTheDocument();
    expect(screen.getByText(sentences(TEAM_COPY.boardNote.join(' ')))).toBeInTheDocument();
  });

  it.each([
    ['한 명만', 1],
    ['모두', 4],
  ])('잔디를 %s 모르면 활동이 없다고 말하지 않는다 — 잔디 안내와 표만 있다 (사용자 결정 2026-12-27)', async (_label, unknown) => {
    teamA().board!.rows = teamA().board!.rows.map((r, i) => ({ ...r, verifiedDays: i < unknown ? null : 0, recordCount: 0, status: 'NOT_YET' as const }));
    renderRoute('/teams/1', { bridge: true });
    expect(await screen.findByText(sentences('잔디를 불러오지 못했어요. 잠시 뒤에 다시 열어 보세요.'))).toBeInTheDocument();
    expect((await boardRows()).map((r) => r[1])).toEqual([0, 1, 2, 3].map((i) => (i < unknown ? '—' : '0일')));
    expect(screen.queryByText('이번 주 활동이 아직 없어요.')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '기록 쓰러 가기' })).not.toBeInTheDocument();
  });

  it('활동이 하나라도 있으면 표 위 안내가 없다', async () => {
    teamA().board!.rows = teamA().board!.rows.map((r, i) => ({ ...r, verifiedDays: 0, recordCount: i === 2 ? 1 : 0, status: 'NOT_YET' as const }));
    renderRoute('/teams/1', { bridge: true });
    expect(await boardRows()).toHaveLength(4);
    expect(screen.queryByText('이번 주 활동이 아직 없어요.')).not.toBeInTheDocument();
  });
});

describe('TM-08 개인 면제 요청 — 흐름문구 21 T14', () => {
  beforeEach(() => {
    world = teamWorld();
    serveTeams(world);
    backend.on('myPersonalExemptionRequests', { items: [] });
  });

  it('사유에 보이지 않는 글자만 넣으면 "사유를 입력해 주세요." · 요청 없음', async () => {
    const { user } = renderRoute('/teams/1/exemption', { bridge: true });
    const target = await screen.findByRole('combobox', { name: /대상/ });
    const firstMember = within(target)
      .getAllByRole('option')
      .map((o) => (o as HTMLOptionElement).value)
      .find((v) => v !== '');
    await user.selectOptions(target, firstMember ?? '');
    await user.type(screen.getByRole('textbox', { name: /사유/ }), '​­ ');
    // 빈 목록 안내에도 '면제 요청하기'(입력칸으로 가기)가 있어 폼 안 [면제 요청하기]를 누른다
    await user.click(within(target.closest('form') as HTMLFormElement).getByRole('button', { name: '면제 요청하기' }));
    expect(await screen.findByText('사유를 입력해 주세요.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /사유/ })).toHaveFocus();
    expect(backend.calls('requestPersonalExemption')).toHaveLength(0);
  });

  it('화면정의서 3-3: 사유를 비우고 누르면 커서가 사유 칸으로 간다 · 요청 없음', async () => {
    const { user } = renderRoute('/teams/1/exemption', { bridge: true });
    const target = await screen.findByRole('combobox', { name: /대상/ });
    const firstMember = within(target)
      .getAllByRole('option')
      .map((o) => (o as HTMLOptionElement).value)
      .find((v) => v !== '');
    await user.selectOptions(target, firstMember ?? '');
    await user.click(within(target.closest('form') as HTMLFormElement).getByRole('button', { name: '면제 요청하기' }));
    expect(await screen.findByText('사유를 입력해 주세요.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /사유/ })).toHaveFocus();
    expect(backend.calls('requestPersonalExemption')).toHaveLength(0);
  });

  it('화면정의서 3-3: 대상과 사유가 모두 비면 안내는 둘 다, 커서는 첫 칸인 대상으로 간다', async () => {
    const { user } = renderRoute('/teams/1/exemption', { bridge: true });
    const target = await screen.findByRole('combobox', { name: /대상/ });
    await user.click(within(target.closest('form') as HTMLFormElement).getByRole('button', { name: '면제 요청하기' }));
    expect(await screen.findByText('대상을 골라 주세요.')).toBeInTheDocument();
    expect(screen.getByText('사유를 입력해 주세요.')).toBeInTheDocument();
    expect(target).toHaveFocus();
    expect(backend.calls('requestPersonalExemption')).toHaveLength(0);
  });
});

/* ---------- 요청 취소 (흐름문구 46-6 X1 ~ X7) ---------- */

describe('TM-08 개인 면제 요청 [취소]', () => {
  type RequestFx = { id: string; memberId: string; nickname: string; status: 'PENDING' | 'APPROVED' | 'REJECTED'; canCancel: boolean; weekStart?: string; overlaps?: boolean; rejectReason?: string };
  let requests: RequestFx[];
  const toRequest = (r: RequestFx) => ({
    id: r.id,
    member: { id: r.memberId, nickname: r.nickname },
    weekStart: r.weekStart ?? '2026-09-28',
    weekEnd: '2026-10-04',
    status: r.status,
    rejectReason: r.rejectReason ?? null,
    overlapsExemptionPeriod: r.overlaps ?? false,
    canCancel: r.canCancel,
    createdAt: '2026-09-29T10:00:00+09:00',
  });

  beforeEach(() => {
    world = teamWorld();
    serveTeams(world);
    requests = [
      { id: '11', memberId: '2', nickname: '김철수', status: 'PENDING', canCancel: true },
      { id: '12', memberId: '3', nickname: '이영희', status: 'APPROVED', canCancel: true },
      { id: '13', memberId: '4', nickname: '박민수', status: 'REJECTED', canCancel: false, rejectReason: '사유가 부족해요' },
      { id: '14', memberId: '4', nickname: '박민수', status: 'APPROVED', canCancel: false, weekStart: '2026-09-21' },
    ];
    backend
      .on('myPersonalExemptionRequests', () => ({ items: requests.map(toRequest) }))
      .on('cancelPersonalExemption', ({ id }) => {
        requests = requests.filter((r) => r.id !== String(id));
        return true;
      });
  });

  const PENDING = '취소: 김철수 9/28 ~ 10/4 면제 요청';
  const APPROVED = '취소: 이영희 9/28 ~ 10/4 면제 요청';
  const list = () => screen.findByRole('list', { name: '요청 목록' });

  it('X1 [취소]는 canCancel인 줄에만. 거절 사유는 새 줄이고 앞에 가운뎃점이 없다', async () => {
    renderRoute('/teams/1/exemption', { bridge: true });
    const box = await list();
    expect(within(box).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([PENDING, APPROVED]);
    expect(within(box).getByRole('button', { name: PENDING })).toHaveClass('outline', 'sm');
    expect(within(box).getByText('사유: 사유가 부족해요').tagName).toBe('P');
  });

  it('X2 대기 중 → 확인창 → [요청 취소] → 토스트, 줄이 사라지고 커서는 구역 제목', async () => {
    const { user } = renderRoute('/teams/1/exemption', { bridge: true });
    await user.click(within(await list()).getByRole('button', { name: PENDING }));
    const dialog = await screen.findByRole('dialog', { name: '면제 요청을 취소할까요?' });
    expect(within(dialog).getByText('요청이 목록에서 사라져요.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '요청 취소' })).toHaveClass('primary');
    await user.click(within(dialog).getByRole('button', { name: '요청 취소' }));
    expect(await screen.findByText('요청을 취소했어요.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: PENDING })).not.toBeInTheDocument();
    expect(within(await list()).getAllByRole('listitem')).toHaveLength(3);
    await waitFor(() => expect(within(screen.getByRole('heading', { name: '요청 목록' })).getByText('요청 목록')).toHaveFocus());
    expect(backend.calls('cancelPersonalExemption').map((c) => c.args)).toEqual([{ id: '11' }]);
  });

  it('X3 승인됨 → 본문에 닉네임과 주간 → [면제 취소](위험) → 토스트', async () => {
    const { user } = renderRoute('/teams/1/exemption', { bridge: true });
    await user.click(within(await list()).getByRole('button', { name: APPROVED }));
    const dialog = await screen.findByRole('dialog', { name: '승인된 면제를 취소할까요?' });
    expect(dialog).toHaveAccessibleDescription('취소하면 이영희님은 그 주(9/28 ~ 10/4) 판정을 받아요. 요청은 목록에서 사라져요.');
    const go = within(dialog).getByRole('button', { name: '면제 취소' });
    expect(go).toHaveClass('danger');
    await user.click(go);
    expect(await screen.findByText('면제를 취소했어요.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: APPROVED })).not.toBeInTheDocument();
  });

  it('X4 승인됨 + 전체 면제 기간과 겹침: 판정을 받는다는 말이 없다', async () => {
    requests[1]!.overlaps = true;
    const { user } = renderRoute('/teams/1/exemption', { bridge: true });
    await user.click(within(await list()).getByRole('button', { name: APPROVED }));
    expect(await screen.findByRole('dialog', { name: '승인된 면제를 취소할까요?' })).toHaveAccessibleDescription('요청은 목록에서 사라져요.');
  });

  it.each(['[닫기]', 'Esc'])('X5 %s → 서버를 부르지 않고 커서는 누른 [취소]', async (how) => {
    const { user } = renderRoute('/teams/1/exemption', { bridge: true });
    await user.click(within(await list()).getByRole('button', { name: PENDING }));
    const dialog = await screen.findByRole('dialog', { name: '면제 요청을 취소할까요?' });
    if (how === 'Esc') await user.keyboard('{Escape}');
    // 머리의 X도 이름이 '닫기'다 → 아래 줄의 것
    else await user.click(within(dialog).getByText('닫기'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(await list()).getByRole('button', { name: PENDING })).toHaveFocus();
    expect(backend.calls('cancelPersonalExemption')).toHaveLength(0);
  });

  it.each([
    ['NOT_FOUND', '이미 취소된 요청이에요.'],
    ['ALREADY_HANDLED', '판정이 끝났거나 거절된 요청은 취소할 수 없어요.'],
    ['FORBIDDEN', '요청한 사람만 취소할 수 있어요.'],
  ])('X6 %s → 안내하고 목록을 다시 받는다', async (code, text) => {
    backend.on('cancelPersonalExemption', () => {
      if (code === 'NOT_FOUND') requests = requests.filter((r) => r.id !== '11');
      else requests[0] = { ...requests[0]!, status: 'REJECTED', canCancel: false };
      throw backendError(code);
    });
    const { user } = renderRoute('/teams/1/exemption', { bridge: true });
    await user.click(within(await list()).getByRole('button', { name: PENDING }));
    await user.click(await screen.findByRole('button', { name: '요청 취소' }));
    expect(await screen.findByText(text)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: PENDING })).not.toBeInTheDocument());
    expect(within(await list()).getAllByRole('listitem')).toHaveLength(code === 'NOT_FOUND' ? 3 : 4);
    expect(screen.queryByText('요청을 취소했어요.')).not.toBeInTheDocument();
  });

  it('마지막 요청을 취소하면 빈 상태가 된다 · X7 같은 회원 같은 주를 다시 요청할 수 있다', async () => {
    requests = requests.slice(0, 1);
    backend.on('requestPersonalExemption', ({ memberId, weekStart }) => {
      const r: RequestFx = { id: '20', memberId: String(memberId), nickname: '김철수', status: 'PENDING', canCancel: true, weekStart: String(weekStart) };
      requests = [r, ...requests];
      return toRequest(r);
    });
    const { user } = renderRoute('/teams/1/exemption', { bridge: true });
    await user.click(within(await list()).getByRole('button', { name: PENDING }));
    await user.click(await screen.findByRole('button', { name: '요청 취소' }));
    expect(await screen.findByText('요청한 면제가 없어요.')).toBeInTheDocument();

    const target = screen.getByRole('combobox', { name: /대상/ });
    await user.selectOptions(target, '2');
    await user.type(screen.getByRole('textbox', { name: /사유/ }), '시험');
    await user.click(within(target.closest('form') as HTMLFormElement).getByRole('button', { name: '면제 요청하기' }));
    expect(await screen.findByText('요청을 보냈어요.')).toBeInTheDocument();
    expect(within(await list()).getByRole('button', { name: PENDING })).toBeInTheDocument();
  });
});

/* ---------- 공개 팀 현황판을 회원 누구나 (흐름문구 45-10 P1 ~ P12). 김철수(plain)는 A팀만 팀원이다 ---------- */

describe('TM-05 팀원이 아닌 회원', () => {
  const PRIVATE_NOTE = '비공개 팀은 팀원과 관리자만 볼 수 있어요.';
  const PUBLIC_NOTE = '공개 팀이라 회원 누구나 이 현황판을 볼 수 있어요.';
  const FORBIDDEN = '이 페이지에 들어올 권한이 없어요.';
  const kick = (teamId: string, memberId: string) => {
    const t = findTeam(world, teamId)!;
    t.memberIds = t.memberIds.filter((id) => id !== memberId);
    t.board!.rows = t.board!.rows.filter((r) => r.memberId !== memberId);
  };
  /** 팀원 · 팀장만 쓰는 버튼이 하나도 없다 */
  const expectNoMemberActions = () => {
    for (const name of ['팀 채팅', '이 팀으로 글쓰기', '팀 관리', '개인 면제 요청', '팀 나가기', '기록 쓰러 가기']) {
      expect(screen.queryByRole('link', { name })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole('group', { name: '팀장 전용' })).not.toBeInTheDocument();
  };

  beforeEach(() => {
    world = teamWorld();
    serveTeams(world);
  });

  it('P1 · P3 공개 팀: 이름 · 공개 · 설명 · 현황표 · 기록글이 보이고 버튼과 "나"가 없다. 경로는 "홈 › 팀 › {팀 이름}"', async () => {
    const b = findTeam(world, '3')!;
    b.description = '함께 만드는 웹';
    b.board!.recentPosts = [{ id: postId(9), type: 'DEVLOG', title: '웹 소켓 붙이기', authorId: '8', createdAt: '2026-09-30T21:10:00+09:00' }];
    renderRoute('/teams/3', { as: 'plain', bridge: true });
    const h1 = await screen.findByRole('heading', { level: 1, name: '웹 프로젝트 B팀' });
    expect(titleSub(h1)).toHaveTextContent('함께 만드는 웹');
    expect(screen.getByText('공개')).toBeInTheDocument();
    expect(await boardRows()).toEqual([
      ['강민호', '3일', '1개', '0', '통과'],
      ['박지훈', '1일', '0개', '1', '아직'],
    ]);
    expect(screen.getByRole('link', { name: /웹 소켓 붙이기/ })).toHaveAttribute('href', `/posts/${postId(9)}`);
    expectNoMemberActions();
    await waitFor(() => expect(crumbText()).toEqual(['홈', '팀', '웹 프로젝트 B팀']));
    expect(document.title).toBe('웹 프로젝트 B팀 · 잔디로그');
  });

  it('P2 · P9 활동이 없는 주: 안내에 [기록 쓰러 가기]가 없고, 팀원 표와 공개 팀 각주는 그대로 있다', async () => {
    const b = findTeam(world, '3')!;
    b.board!.rows = b.board!.rows.map((r) => ({ ...r, verifiedDays: 0, recordCount: 0, status: 'NOT_YET' as const }));
    renderRoute('/teams/3', { as: 'plain', bridge: true });
    expect(await screen.findByText('이번 주 활동이 아직 없어요.')).toBeInTheDocument();
    expectNoMemberActions();
    expect((await boardRows()).map((r) => r[0])).toEqual(['강민호', '박지훈']);
    expect(screen.getByText(PUBLIC_NOTE)).toBeInTheDocument();
  });

  it('P9 각주는 공개 팀이면 팀원에게도 맨 아래에 있고, 비공개 팀에는 없다', async () => {
    const { router } = renderRoute('/teams/1', { as: 'member', bridge: true });
    const note = await screen.findByText(PUBLIC_NOTE);
    const posts = screen.getByRole('heading', { name: '이 팀의 기록글' });
    expect(posts.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await router.navigate('/teams/2');
    expect(await screen.findByRole('heading', { level: 1, name: '알고리즘 스터디' })).toBeInTheDocument();
    await screen.findByRole('heading', { name: '이 팀의 기록글' });
    expect(screen.queryByText(PUBLIC_NOTE)).not.toBeInTheDocument();
  });

  it('P4 비공개 팀: 권한 없음 + 까닭 한 줄 + [홈으로]. 주소는 그대로다', async () => {
    const { router } = renderRoute('/teams/6', { as: 'plain', bridge: true });
    expect(await screen.findByRole('heading', { level: 1, name: FORBIDDEN })).toBeInTheDocument();
    expect(screen.getByText(PRIVATE_NOTE)).toBeInTheDocument();
    expect(within(screen.getByRole('main')).getByRole('link', { name: '홈으로' })).toHaveAttribute('href', '/');
    expect(screen.queryByText('클라우드 인프라 스터디')).not.toBeInTheDocument();
    expect(document.title).toBe('권한 없음 · 잔디로그');
    expect(router.state.location.pathname).toBe('/teams/6');
  });

  it.each(['/teams/3/manage', '/teams/3/exemption', '/teams/6/manage', '/teams/6/exemption'])(
    'P6 %s: 권한 없음, 현황판의 까닭 문장은 없다',
    async (path) => {
      const { router } = renderRoute(path, { as: 'plain', bridge: true });
      expect(await screen.findByRole('heading', { level: 1, name: FORBIDDEN })).toBeInTheDocument();
      expect(screen.queryByText(PRIVATE_NOTE)).not.toBeInTheDocument();
      expect(router.state.location.pathname).toBe(path);
      // 팀장 · 관리자만 쓰는 조회를 부르지 않는다
      for (const field of ['teamMembers', 'teamInviteCode', 'sentTeamInvitations', 'teamPosts', 'personalExemptionRequests']) {
        expect(backend.calls(field)).toHaveLength(0);
      }
    },
  );

  it('P11 공개 팀을 보다가 추방됨 → 다시 들어오면 팀원이 아닌 회원의 화면이다. 옛 버튼이 남지 않는다', async () => {
    const { router } = renderRoute('/teams/1', { as: 'plain', bridge: true });
    expect(await screen.findByRole('button', { name: '팀 나가기' })).toBeInTheDocument();
    kick('1', '2');
    await router.navigate('/teams');
    await screen.findByRole('heading', { level: 1, name: '내 팀' });
    await router.navigate('/teams/1');
    await waitFor(async () => expect((await boardRows()).map((r) => r[0])).toEqual(['한동관', '이영희', '박민수']));
    await waitFor(() => expect(crumbText()).toEqual(['홈', '팀', '사이드 프로젝트 A팀']));
    expectNoMemberActions();
  });

  it('보다가 비공개로 바뀜(팀원 아님) → 다시 들어오면 권한 없음 + 까닭', async () => {
    const { router } = renderRoute('/teams/3', { as: 'plain', bridge: true });
    expect(await screen.findByRole('heading', { level: 1, name: '웹 프로젝트 B팀' })).toBeInTheDocument();
    findTeam(world, '3')!.isPublic = false;
    await router.navigate('/teams');
    await screen.findByRole('heading', { level: 1, name: '내 팀' });
    await router.navigate('/teams/3');
    // 현황판의 답과 가드의 답이 차례로 같은 화면을 그린다 — 먼저 찾은 제목이 바뀔 수 있어 요소를 잡아 두지 않는다
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: FORBIDDEN })).toBeInTheDocument());
    await waitFor(() => expect(backend.calls('teamBoard')).toHaveLength(4));
    expect(screen.getByRole('heading', { level: 1, name: FORBIDDEN })).toBeInTheDocument();
    expect(screen.getByText(PRIVATE_NOTE)).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: '이번 주 팀원 현황' })).not.toBeInTheDocument();
  });

  // 팀 관리 → 현황판은 같은 가드(TeamScope) 아래라 팀 기본 정보를 다시 묻지 않고 현황판만 다시 받는다
  describe('팀 관리를 보던 팀장이 추방된 뒤 현황판으로 돌아온다', () => {
    const leaveBehind = async () => {
      findTeam(world, '1')!.leaderId = '2';
      const { router } = renderRoute('/teams/1', { as: 'plain', bridge: true });
      expect(await screen.findByRole('link', { name: '팀 관리' })).toBeInTheDocument();
      await boardRows();
      await router.navigate('/teams/1/manage');
      expect(await screen.findByRole('heading', { level: 1, name: '팀 관리' })).toBeInTheDocument();
      findTeam(world, '1')!.leaderId = '1';
      kick('1', '2');
      return router;
    };

    it('공개 팀: 내 줄이 없는 답을 받으면 버튼이 사라진다', async () => {
      const router = await leaveBehind();
      await router.navigate('/teams/1');
      await waitFor(async () => expect((await boardRows()).map((r) => r[0])).toEqual(['한동관', '이영희', '박민수']));
      expectNoMemberActions();
    });

    it('비공개로 바뀐 팀: 보던 현황판 대신 권한 없음 + 까닭', async () => {
      const router = await leaveBehind();
      findTeam(world, '1')!.isPublic = false;
      await router.navigate('/teams/1');
      expect(await screen.findByRole('heading', { level: 1, name: FORBIDDEN })).toBeInTheDocument();
      expect(screen.getByText(PRIVATE_NOTE)).toBeInTheDocument();
      expectNoMemberActions();
    });
  });

  // 받아 둔 값으로는 팀장이라 화면이 먼저 열리고, 곧 온 답에서 역할이 바뀐다. 현황판으로 보내는 것은 아직 팀원일 때뿐이다
  describe.each([
    ['/teams/1/manage', '팀 관리'],
    ['/teams/1/exemption', '개인 면제 요청'],
  ])('팀장이던 사람이 %s에 있는 사이 바뀐다', (path, title) => {
    const comeBackAfter = async (change: () => void) => {
      findTeam(world, '1')!.leaderId = '2';
      backend.on('myPersonalExemptionRequests', { items: [] });
      const { router } = renderRoute(path, { as: 'plain', bridge: true });
      expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
      await router.navigate('/notices');
      await waitFor(() => expect(screen.queryByRole('heading', { level: 1, name: title })).not.toBeInTheDocument());
      change();
      const asked = backend.calls('team').length;
      await router.navigate(path);
      await waitFor(() => expect(backend.calls('team').length).toBeGreaterThan(asked));
      return router;
    };

    it.each([
      ['공개 팀에서 추방', true],
      ['비공개로 바뀌고 추방', false],
    ])('%s → 현황판으로 보내지 않고 그 자리에서 권한 없음. 현황판의 까닭 문장은 없다', async (_what, isPublic) => {
      const router = await comeBackAfter(() => {
        const t = findTeam(world, '1')!;
        t.leaderId = '1';
        t.isPublic = isPublic;
        kick('1', '2');
      });
      await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: FORBIDDEN })).toBeInTheDocument());
      expect(screen.queryByText(PRIVATE_NOTE)).not.toBeInTheDocument();
      expect(router.state.location.pathname).toBe(path);
    });

    it('팀장을 넘겨 팀원이 됨 → 현황판으로(replace), 팀장 전용 버튼은 없다', async () => {
      const router = await comeBackAfter(() => {
        findTeam(world, '1')!.leaderId = '1';
      });
      await waitFor(() => expect(router.state.location.pathname).toBe('/teams/1'));
      expect(router.state.historyAction).toBe('REPLACE');
      expect(await screen.findByRole('button', { name: '팀 나가기' })).toBeInTheDocument();
      expect(screen.queryByRole('group', { name: '팀장 전용' })).not.toBeInTheDocument();
    });

    it('비공개로 바뀌었어도 아직 팀장이면 그 화면에 남는다', async () => {
      const router = await comeBackAfter(() => {
        findTeam(world, '1')!.isPublic = false;
      });
      await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: title })).toBeInTheDocument());
      expect(router.state.location.pathname).toBe(path);
      expect(screen.queryByRole('heading', { level: 1, name: FORBIDDEN })).not.toBeInTheDocument();
    });
  });

  it('백엔드 #144가 나가기 전(공개 팀도 teamBoard가 FORBIDDEN)에는 지금처럼 권한 없음이다', async () => {
    backend.on('teamBoard', () => {
      throw backendError('FORBIDDEN');
    });
    renderRoute('/teams/3', { as: 'plain', bridge: true });
    expect(await screen.findByRole('heading', { level: 1, name: FORBIDDEN })).toBeInTheDocument();
  });
});
