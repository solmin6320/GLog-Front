import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { fakeAnimate } from '@/test/animate';
import { backend } from '@/test/backend';
import { invitations } from '@/test/fixtures/home';
import { renderRoute } from '@/test/render';

describe('AppLayout 접근성', () => {
  it('첫 Tab은 바로 헤더로 간다 — "본문 바로가기"를 두지 않는다 (사용자 결정 2026-12-26)', async () => {
    const { user } = renderRoute('/');
    await screen.findByRole('main');
    await user.tab();
    expect(screen.getByRole('banner')).toContainElement(document.activeElement as HTMLElement);
    expect(screen.queryByRole('link', { name: '본문 바로가기' })).not.toBeInTheDocument();
  });

  it('QA 3-2: 헤더 아바타 링크의 읽기 이름은 "닉네임 내 프로필" 한 번 (첫 글자 아바타는 읽지 않는다)', async () => {
    renderRoute('/', { as: 'plain' });
    const link = await screen.findByRole('link', { name: '김철수 내 프로필' });
    expect(link).toHaveAttribute('href', '/profile/me');
    expect(screen.queryByRole('link', { name: /^김 / })).toBeNull();
  });
});

it('헤더 핵심 메뉴를 옮기면 새 메뉴의 막대가 미끄러져 온다. 강조가 없는 화면(프로필)에 갔다 오면 바로 보인다 (시각규격 38절 2항)', async () => {
  const { calls, restore } = fakeAnimate();
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(80);
  const { user } = renderRoute('/');
  const nav = await screen.findByRole('navigation', { name: '핵심 메뉴' });
  const link = (name: string) => within(nav).getByRole('link', { name });
  const bars = () => calls.filter((c) => nav.contains(c.el)).map((c) => [c.el, c.options.pseudoElement]);
  await user.click(link('공지'));
  await waitFor(() => expect(link('공지')).toHaveAttribute('aria-current', 'page'));
  expect(bars()).toEqual([[link('공지'), '::after']]);

  await user.click(screen.getByRole('link', { name: /내 프로필$/ }));
  await waitFor(() => expect(link('공지')).not.toHaveAttribute('aria-current'));
  await user.click(link('홈'));
  await waitFor(() => expect(link('홈')).toHaveAttribute('aria-current', 'page'));
  expect(bars()).toHaveLength(1);
  restore();
});

/** 흐름문구 18절 M9-2 — 보이는 글자가 있는 링크 · 버튼은 aria-label로 덮지 않는다(WCAG 2.5.3). 숫자 배지는 이름이 아니라 설명 */
describe('M9-2 헤더 · 드로어 읽기 이름', () => {
  // 받은 초대 2건 · (관리자) 벌칙 대상 2명 · 면제 요청 대기 2건
  beforeEach(() => {
    // 드로어 관리자 배지(bridge AdminLayoutCountsQuery)는 서버 adminDashboardSummary(+ adminJudgmentHolds) 한 곳에서 온다 (QA 1-8).
    // 목록 건수(adminPenaltyTargets · personalExemptionRequests)로 모으던 옛 bridge도 같은 숫자를 보도록 함께 둔다
    backend
      .on('receivedTeamInvitations', invitations(2))
      .on('adminDashboardSummary', { judgedWeekStart: '2026-09-21', failedMembers: 0, penaltyTargets: 2, pendingExemptions: 2 })
      .on('adminJudgmentHolds', { items: [], nextCursor: null, totalCount: 0, identityMismatchCount: 0 })
      .on('adminPenaltyTargets', { items: [], nextCursor: null, totalCount: 2 })
      .on('personalExemptionRequests', { items: [{ id: '1' }, { id: '2' }], nextCursor: null })
      .on('notices', { items: [], nextCursor: null, totalCount: 0 })
      .on('systemNotice', null);
  });

  const coreNav = () => screen.getByRole('navigation', { name: '핵심 메뉴' });

  it('T1 헤더 "팀"(받은 초대 2건): 이름 "팀", 설명 "받은 초대 2건", aria-label 없음', async () => {
    renderRoute('/'); // member: 받은 초대 2건
    await waitFor(() => expect(within(coreNav()).getByRole('link', { name: '팀' })).toHaveAccessibleDescription('받은 초대 2건'));
    const team = within(coreNav()).getByRole('link', { name: '팀' });
    expect(team).not.toHaveAttribute('aria-label');
    // 다른 핵심 메뉴는 설명이 없다
    expect(within(coreNav()).getByRole('link', { name: '홈' })).not.toHaveAttribute('aria-describedby');
  });

  it('T2 · U2 헤더 "팀"(받은 초대 0건): 이름 "팀", 설명 없음 (title 툴팁도 없다 — 시각규격 10-6)', async () => {
    backend.on('receivedTeamInvitations', invitations(0));
    renderRoute('/', { as: 'plain' });
    await screen.findByRole('link', { name: '김철수 내 프로필' });
    const team = within(coreNav()).getByRole('link', { name: '팀' });
    expect(team).not.toHaveAttribute('aria-describedby');
    expect(team).toHaveAccessibleDescription('');
  });

  it('T5 아바타(첫 글자 아바타): 이름 "한동관 내 프로필", aria-label 없음', async () => {
    renderRoute('/');
    const me = await screen.findByRole('link', { name: '한동관 내 프로필' });
    expect(me).not.toHaveAttribute('aria-label');
    expect(me).toHaveAttribute('href', '/profile/me');
  });

  it('T6 [글쓰기]: 이름 "글쓰기", aria-label 없음', async () => {
    renderRoute('/');
    const write = await screen.findByRole('link', { name: '글쓰기' });
    expect(write).not.toHaveAttribute('aria-label');
    expect(screen.queryByRole('link', { name: '새 글쓰기' })).toBeNull();
  });

  it('T3 드로어(관리자): 배지 링크 이름은 메뉴 이름, 숫자는 설명. aria-label 없음. 배지 없는 메뉴는 설명 없음', async () => {
    const { user } = renderRoute('/'); // member(관리자): 받은 초대 2 · 벌칙 대상 2 · 면제 요청 대기 2
    await user.click(await screen.findByRole('button', { name: '전체 메뉴 열기' }));
    const drawer = await screen.findByRole('dialog', { name: '전체 메뉴' });
    const link = (name: string) => within(drawer).getByRole('link', { name });

    await waitFor(() => expect(link('경고 복구 · 벌칙')).toHaveAccessibleDescription('벌칙 대상 2명'));
    expect(link('받은 초대')).toHaveAccessibleDescription('받은 초대 2건');
    expect(link('면제 관리')).toHaveAccessibleDescription('대기 면제 요청 2건');
    for (const name of ['받은 초대', '경고 복구 · 벌칙', '면제 관리']) expect(link(name)).not.toHaveAttribute('aria-label');
    // 옛 '회원 · 관리자 권한'은 없고(사용자 결정 2026-12-12) '회원 관리'가 배지 없이 있다 (흐름문구 40-3)
    expect(within(drawer).queryByRole('link', { name: '회원 · 관리자 권한' })).toBeNull();
    expect(link('회원 관리')).toHaveAttribute('href', '/admin/members');
    expect(link('회원 관리')).not.toHaveAttribute('aria-describedby');
    expect(link('공지 관리')).not.toHaveAttribute('aria-describedby');
  });

  it('T3 드로어(받은 초대 0건 · 관리자 아님): "받은 초대" 설명 없음', async () => {
    backend.on('receivedTeamInvitations', invitations(0));
    const { user } = renderRoute('/', { as: 'plain' });
    await user.click(await screen.findByRole('button', { name: '전체 메뉴 열기' }));
    const drawer = await screen.findByRole('dialog', { name: '전체 메뉴' });
    const invitationLink = within(drawer).getByRole('link', { name: '받은 초대' });
    expect(invitationLink).not.toHaveAttribute('aria-describedby');
    expect(invitationLink).toHaveAccessibleDescription('');
  });
});

/** 시각규격 10-6 — 768~1279 아이콘 메뉴 이름은 title 대신 잘라 숨긴 이름(.label)을 말풍선으로 보인다. Esc로 닫는다(WCAG 1.4.13) */
describe('10-6 헤더 아이콘 메뉴 이름 말풍선', () => {
  beforeEach(() => {
    backend.on('receivedTeamInvitations', invitations(2));
  });

  const coreNav = () => screen.getByRole('navigation', { name: '핵심 메뉴' });

  /**
   * 첫 Esc. 헤더는 라우터 초기화 렌더(act 밖)로 붙어서, 그 커밋의 useEffect(document keydown 리스너)가
   * findBy가 끝난 뒤에도 아직 안 돌았을 수 있다 — CPU 부하에서 재현: 요소는 문서에 그대로 붙어 있고 리스너는 0개.
   * 브라우저에서는 사용자가 키를 누르기 전에 effect가 돈다. 리스너가 붙을 때까지 Esc를 다시 누른다(닫기는 몇 번 눌러도 같다)
   */
  const pressFirstEscape = (target: HTMLElement, tipHolder: HTMLElement) =>
    waitFor(() => {
      // fireEvent는 preventDefault되지 않았으면 true를 돌려준다
      expect(fireEvent.keyDown(target, { key: 'Escape' })).toBe(true);
      expect(tipHolder).toHaveAttribute('data-tip-off');
    });

  it('U1 핵심 메뉴 5개와 [글쓰기]에 title 속성이 없다', async () => {
    renderRoute('/');
    const write = await screen.findByRole('link', { name: '글쓰기' });
    const links = within(coreNav()).getAllByRole('link');
    expect(links.map((a) => a.textContent?.replace(/\d+$/, ''))).toEqual(['홈', '내 활동', '팀', '게시판', '공지']);
    for (const a of [...links, write]) expect(a).not.toHaveAttribute('title');
  });

  it('U2 받은 초대 2건: 이름 "팀", 설명 "받은 초대 2건" (T1 그대로)', async () => {
    renderRoute('/');
    await waitFor(() => expect(within(coreNav()).getByRole('link', { name: '팀' })).toHaveAccessibleDescription('받은 초대 2건'));
  });

  it('U3 Esc: 핵심 메뉴 말풍선을 닫고(data-tip-off), 포커스가 옮겨지면 다시 보인다. Esc 이벤트는 막지 않는다', async () => {
    renderRoute('/');
    await screen.findByRole('link', { name: '글쓰기' });
    const nav = coreNav();
    const team = within(nav).getByRole('link', { name: '팀' });
    act(() => team.focus());
    expect(nav).not.toHaveAttribute('data-tip-off');
    await pressFirstEscape(team, nav);
    expect(team).toHaveFocus();
    act(() => within(nav).getByRole('link', { name: '홈' }).focus());
    expect(nav).not.toHaveAttribute('data-tip-off');
    // 포인터가 새로 들어와도 다시 보인다
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(nav).toHaveAttribute('data-tip-off');
    fireEvent.pointerEnter(team);
    expect(nav).not.toHaveAttribute('data-tip-off');
  });

  it('U3 Esc: [글쓰기]도 같다', async () => {
    renderRoute('/');
    const write = await screen.findByRole('link', { name: '글쓰기' });
    act(() => write.focus());
    expect(write).not.toHaveAttribute('data-tip-off');
    await pressFirstEscape(write, write);
    expect(write).toHaveFocus();
    act(() => within(coreNav()).getByRole('link', { name: '홈' }).focus());
    act(() => write.focus());
    expect(write).not.toHaveAttribute('data-tip-off');
  });
});
