import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { backend, backendError, rateLimited, type BackendCtx } from '@/test/backend';
import { findTeam, leaveTeamAs, PEOPLE, postId, sentInvitation, serveTeams, teamAs, teamWorld, type TeamWorld } from '@/test/fixtures/teams';
import { installJudgments, judgmentWorld } from '@/test/fixtures/admin';
import { boardFixture, installBoard, POST_ID } from '@/test/fixtures/posts';
import { installProfiles, profiles } from '@/test/fixtures/profile';
import { renderRoute } from '@/test/render';
import { sentences } from '@/test/sentences';

let world: TeamWorld;
const me = (ctx: BackendCtx) => ctx.viewer!.id;
const teamOf = (id: unknown) => findTeam(world, id)!;
const toastTone = async (text: string) => (await screen.findByText(text, { selector: '[data-tone] > span' })).parentElement?.getAttribute('data-tone');

/** 팀 관리 화면이 부르는 백엔드 뮤테이션 (team.graphqls 규칙) */
function serveManageMutations() {
  backend
    .on('inviteToTeam', ({ teamId, githubLogin }, ctx) => {
      const invitee = Object.values(PEOPLE).find((p) => p.githubLogin === githubLogin);
      if (!invitee) throw backendError('INVITEE_NOT_FOUND');
      const t = teamOf(teamId);
      if (t.memberIds.includes(invitee.id)) throw backendError('INVITEE_ALREADY_MEMBER');
      if ((t.sent ?? []).some((x) => x.inviteeId === invitee.id)) throw backendError('INVITATION_DUPLICATE');
      const sent = { id: '99', inviteeId: invitee.id, createdAt: '2026-10-01T10:00:00+09:00', invitedById: me(ctx) };
      t.sent = [sent, ...(t.sent ?? [])];
      return sentInvitation(t, sent);
    })
    .on('cancelTeamInvitation', ({ invitationId }) => {
      for (const t of world.teams) t.sent = (t.sent ?? []).filter((x) => x.id !== String(invitationId));
      return true;
    })
    .on('kickTeamMember', ({ teamId, memberId }) => {
      const t = teamOf(teamId);
      t.memberIds = t.memberIds.filter((id) => id !== String(memberId));
      return true;
    })
    .on('transferTeamLeadership', ({ teamId, newLeaderId }, ctx) => {
      teamOf(teamId).leaderId = String(newLeaderId);
      return teamAs(world, teamId, ctx);
    })
    .on('updateTeam', ({ teamId, input }, ctx) => {
      // 보낸 값만 바뀐다. null은 그대로, 빈 설명은 지운다 (백엔드 #143)
      const i = input as { name?: string | null; description?: string | null; isPublic?: boolean | null };
      const t = teamOf(teamId);
      if (i.name != null) t.name = i.name;
      if (i.description != null) t.description = i.description || null;
      if (i.isPublic != null) t.isPublic = i.isPublic;
      return teamAs(world, teamId, ctx);
    })
    .on('deleteTeam', ({ teamId }) => {
      // 유효 경고가 남은 팀은 팀장이 삭제할 수 없다 (기능명세서 2장 팀 삭제, 2026-12-09)
      if (teamOf(teamId).hasActiveWarnings) throw backendError('TEAM_HAS_ACTIVE_WARNINGS');
      world.teams = world.teams.filter((t) => t.id !== String(teamId));
      return true;
    })
    .on('leaveTeam', ({ teamId }, ctx) => leaveTeamAs(world, teamId, ctx));
}

beforeEach(() => {
  world = teamWorld();
  serveTeams(world);
  serveManageMutations();
});

const sectionOf = (name: string) => screen.getByRole('heading', { name }).closest('section') as HTMLElement;

describe('TM-06 팀 관리', () => {
  it('ACC-TM06-01 팀원(비팀장) · 관리자(비소속)는 403', async () => {
    renderRoute('/teams/1/manage', { as: 'plain', bridge: true });
    expect(await screen.findByText('이 페이지에 들어올 권한이 없어요.')).toBeInTheDocument();
  });

  it('ACC-TM06-01 관리자가 아닌 비소속 회원은 403', async () => {
    renderRoute('/teams/1/manage', { as: 'noteam', bridge: true });
    expect(await screen.findByText('이 페이지에 들어올 권한이 없어요.')).toBeInTheDocument();
  });

  it('ACC-TM06-02 · 03 · 11 W-10 순서 · 초대코드 · 본인 행에는 버튼 없음 (미결 문구 없음)', async () => {
    const { user } = renderRoute('/teams/1/manage', { bridge: true });
    expect(await screen.findByRole('heading', { level: 1, name: '팀 관리' })).toBeInTheDocument();
    await screen.findByRole('heading', { name: '초대코드' });
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(['초대코드', '아이디로 초대', '팀원', '팀 이름 · 설명 · 이미지', '공개 설정', '레포 연결', '팀 글 관리', '팀 나가기 · 삭제']);

    expect(screen.getByTestId('invite-code')).toHaveTextContent('JD7K-Q2MA');
    expect(screen.getByText('코드는 바뀌지 않아요. 팀원에게 이 코드를 알려 주세요.')).toBeInTheDocument();
    expect(screen.queryByText(/미결|Q-01/)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '초대코드 복사' }));
    expect(await screen.findByText('복사했어요.')).toBeInTheDocument();

    // ③ 보낸 초대
    const sent = screen.getByRole('list', { name: '보낸 초대' });
    expect(sent).toHaveTextContent('@seoyeon-lee');
    expect(sent).toHaveTextContent('대기 중');

    // ④ 팀원 4명, 본인(팀장) 행에는 [팀장 넘기기] [추방]이 없다
    const members = within(screen.getByRole('list', { name: '팀원' })).getAllByRole('listitem');
    expect(members).toHaveLength(4);
    expect(members[0]).toHaveTextContent('한동관@handong-gwan팀장');
    expect(within(members[0] as HTMLElement).queryByRole('button')).not.toBeInTheDocument();
    expect(within(members[1] as HTMLElement).getByRole('button', { name: '팀장 넘기기: 김철수' })).toBeInTheDocument();
    expect(within(members[1] as HTMLElement).getByRole('button', { name: '추방: 김철수' })).toBeInTheDocument();
    expect(within(sectionOf('팀원')).getByText('4명')).toBeInTheDocument();
  });

  // ACC-TM06-03(초대코드 null → ① 숨김)은 지웠다: 서버 teamInviteCode는 팀장에게 늘 코드를 준다(String!).
  // 팀장이 아니면 FORBIDDEN이고 그 경우는 가드가 403으로 막는다(ACC-TM06-01).

  it('ACC-TM06-04 아이디 초대: 가입 안 함(E-15) · 이미 팀원(E-16) · 성공 시 입력칸 비우고 ③에 대기 중', async () => {
    const { user } = renderRoute('/teams/1/manage', { bridge: true });
    const input = await screen.findByRole('textbox', { name: 'GitHub 아이디' });
    const invite = screen.getByRole('button', { name: '초대' });

    await user.type(input, 'no-such-user');
    await user.click(invite);
    expect(await screen.findByText('그 아이디의 회원을 찾을 수 없어요. 먼저 가입해야 초대할 수 있어요.')).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, '@chulsoo-kim');
    await user.click(invite);
    expect(await screen.findByText('이미 팀에 있는 회원이에요.')).toBeInTheDocument();

    await user.clear(input);
    await user.type(input, 'jihoon-park');
    await user.click(invite);
    expect(await screen.findByText('초대를 보냈어요.')).toBeInTheDocument();
    expect(input).toHaveValue('');
    await waitFor(() => expect(screen.getByRole('list', { name: '보낸 초대' })).toHaveTextContent('@jihoon-park'));

    // 이미 초대한 회원을 다시 초대: 서버 INVITATION_DUPLICATE → 입력 형식 오류가 아니라 중복 안내
    await user.type(input, 'jihoon-park');
    await user.click(invite);
    expect(await screen.findByText('이미 초대를 보냈어요. 상대가 수락하면 팀원이 돼요.')).toBeInTheDocument();
    expect(screen.queryByText('GitHub 아이디 형식이 아니에요.')).not.toBeInTheDocument();
  });

  it('ACC-TM06-05 보낸 초대 [취소] → 행이 사라진다', async () => {
    const { user } = renderRoute('/teams/1/manage', { bridge: true });
    await user.click(await screen.findByRole('button', { name: '취소: @seoyeon-lee 초대' }));
    expect(await screen.findByText('초대를 취소했어요.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('list', { name: '보낸 초대' })).not.toBeInTheDocument());
  });

  it("29-12 T16 · 29-13 T28 보낸 초대 [취소]는 테두리 버튼(sm) · 그새 끝난 초대(NOT_FOUND) → 안내 '이미 끝난 초대예요.' → 목록을 다시 받는다", async () => {
    backend.on('cancelTeamInvitation', () => {
      teamOf('1').sent = [];
      throw backendError('NOT_FOUND');
    });
    const { user } = renderRoute('/teams/1/manage', { bridge: true });
    const button = await screen.findByRole('button', { name: '취소: @seoyeon-lee 초대' });
    expect(button).toHaveClass('outline', 'sm');
    await user.click(button);
    expect(await toastTone('이미 끝난 초대예요.')).toBe('info');
    await waitFor(() => expect(screen.queryByRole('list', { name: '보낸 초대' })).not.toBeInTheDocument());
    expect(screen.queryByText('초대를 취소했어요.')).not.toBeInTheDocument();
  });

  it('ACC-TM06-06 [추방] → 확인 문구 · 취소면 그대로 · 확정하면 행 제거 + 토스트 + 경고 삭제 표시', async () => {
    const { user } = renderRoute('/teams/1/manage', { bridge: true });
    await user.click(await screen.findByRole('button', { name: '추방: 이영희' }));
    let dialog = await screen.findByRole('dialog', { name: '이영희님을 추방할까요?' });
    expect(within(dialog).getByText('이 팀 초대코드로는 1년간 다시 들어올 수 없어요.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    expect(within(screen.getByRole('list', { name: '팀원' })).getAllByRole('listitem')).toHaveLength(4);

    await user.click(screen.getByRole('button', { name: '추방: 이영희' }));
    dialog = await screen.findByRole('dialog', { name: '이영희님을 추방할까요?' });
    await user.click(within(dialog).getByRole('button', { name: '추방' }));
    expect(await screen.findByText('추방했어요.')).toBeInTheDocument();
    await waitFor(() => expect(within(screen.getByRole('list', { name: '팀원' })).getAllByRole('listitem')).toHaveLength(3));
    expect(screen.queryByRole('button', { name: '추방: 이영희' })).not.toBeInTheDocument();
    // 경고 카테고리 삭제 표시는 서버가 한다 — 화면은 kickTeamMember만 부른다
    expect(backend.calls('kickTeamMember')[0]?.args).toEqual({ teamId: '1', memberId: '3' });
  });

  // 관리자가 아닌 팀장(김철수)으로 본다 — 관리자는 넘긴 뒤에도 팀 관리 권한이 남는다 (T6)
  it('ACC-TM06-07 · T6 팀장: [팀장 넘기기] → "넘기면 되돌릴 수 없어요." → TM-05로(replace) · manage는 403 · TM-05에 [팀 나가기]', async () => {
    teamOf('1').leaderId = '2';
    const { user, router } = renderRoute('/teams/1/manage', { as: 'plain', bridge: true });
    await user.click(await screen.findByRole('button', { name: '팀장 넘기기: 이영희' }));
    const dialog = await screen.findByRole('dialog', { name: '이영희님에게 팀장을 넘길까요?' });
    expect(within(dialog).getByText('넘기면 되돌릴 수 없어요.')).toBeInTheDocument();
    expect(within(dialog).queryByText('지금 팀장은 팀원이 돼요.')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '팀장 넘기기' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/1'));
    expect(router.state.historyAction).toBe('REPLACE');
    expect(await screen.findByText('팀장을 넘겼어요.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: '팀 나가기' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: '팀장 전용' })).not.toBeInTheDocument();

    await router.navigate('/teams/1/manage');
    expect(await screen.findByText('이 페이지에 들어올 권한이 없어요.')).toBeInTheDocument();
  });

  // 관리자 겸 팀장(한동관)도 본문은 관리자 것 — 넘긴 뒤 이동은 팀장과 같이 TM-05 (흐름문구 26-5 G1 (A))
  it('G1 관리자 겸 팀장: [팀장 넘기기] → 본문 "지금 팀장은 팀원이 돼요." → TM-05로(replace)', async () => {
    const { user, router } = renderRoute('/teams/1/manage', { bridge: true });
    await user.click(await screen.findByRole('button', { name: '팀장 넘기기: 김철수' }));
    const dialog = await screen.findByRole('dialog', { name: '김철수님에게 팀장을 넘길까요?' });
    expect(within(dialog).getByText('지금 팀장은 팀원이 돼요.')).toBeInTheDocument();
    expect(within(dialog).queryByText('넘기면 되돌릴 수 없어요.')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '팀장 넘기기' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/1'));
    expect(router.state.historyAction).toBe('REPLACE');
    expect(await screen.findByText('팀장을 넘겼어요.')).toBeInTheDocument();
  });

  it('ACC-TM06-08 공개 설정 끄기 → 확인 없이 반영 + 토스트, 현황판 배지도 비공개', async () => {
    const { user, router } = renderRoute('/teams/1/manage', { bridge: true });
    const toggle = await screen.findByRole('switch', { name: '공개' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    // P10 (흐름문구 45-7)
    expect(toggle).toHaveAccessibleDescription(
      '프로필과 게시글에 팀 이름이 보여요. 회원 누구나 팀 현황판에서 팀원의 인증 상태와 경고 수를 볼 수 있어요. 끄면 이름을 숨기고, 현황판은 팀원과 관리자만 볼 수 있어요. 글은 그대로 전체 공개예요.',
    );
    await user.click(toggle);
    expect(await screen.findByText('공개 설정을 바꿨어요.')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: '공개' })).toHaveAttribute('aria-checked', 'false');
    expect(backend.calls('updateTeam')[0]?.args).toEqual({ teamId: '1', input: { isPublic: false } });

    await router.navigate('/teams/1');
    expect(await screen.findByRole('heading', { level: 1, name: '사이드 프로젝트 A팀' })).toBeInTheDocument();
    expect(screen.getByText('비공개')).toBeInTheDocument();
  });

  it('ACC-TM06-09 팀 글 관리: 행마다 [수정]만 · 삭제 버튼 없음 · 안내 · 글 [수정] → 글 수정 화면', async () => {
    renderRoute('/teams/1/manage', { bridge: true });
    const list = await screen.findByRole('list', { name: '팀 글' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows.length).toBeGreaterThan(0);
    // [수정]은 링크(BD-04로 이동)다
    for (const row of rows) {
      const controls = [...within(row).queryAllByRole('button'), ...within(row).queryAllByRole('link')];
      expect(controls.some((el) => /^수정/.test(el.textContent ?? ''))).toBe(true);
    }
    expect(within(list).queryByRole('button', { name: /삭제/ })).not.toBeInTheDocument();
    // 기본 시험 회원(한동관)은 관리자라 '관리자에게 문의' 대신 글 상세에서 지우라는 안내
    expect(screen.getByText('관리자라서 글 상세 화면에서 바로 삭제할 수 있어요.')).toBeInTheDocument();

    const postEdit = within(list).getAllByRole('link', { name: /^수정: / })[0];
    expect(postEdit?.getAttribute('href')).toMatch(/^\/posts\/[0-9a-f]{24}\/edit$/);
  });

  it('팀 글 관리에는 글만 — 댓글은 묻지도 않는다. 칩은 글 종류', async () => {
    renderRoute('/teams/1/manage', { bridge: true });
    const list = await screen.findByRole('list', { name: '팀 글' });
    expect(within(list).getAllByRole('listitem').map((row) => row.textContent)).toEqual([
      '개발일지배포 파이프라인 정리김철수수정',
      '트러블슈팅Redis TTL이 적용되지 않던 문제한동관수정',
    ]);
    expect(within(list).queryByRole('button')).not.toBeInTheDocument();
    expect(backend.calls('teamPosts')).toHaveLength(1);
    expect(backend.calls('teamComments')).toHaveLength(0);
  });

  it('팀 글이 한 쪽을 넘으면 [더 보기]로 다음 쪽이 이어 붙고, 마지막 쪽에서 사라진다', async () => {
    const author = { id: '2', nickname: '김철수' };
    backend.on('teamPosts', ({ after }) =>
      after
        ? { items: [{ id: postId(41), type: 'TROUBLESHOOTING', title: '둘째 쪽 글', author, createdAt: '2026-09-01T10:00:00+09:00' }], nextCursor: null }
        : { items: [{ id: postId(40), type: 'DEVLOG', title: '첫 쪽 글', author, createdAt: '2026-09-02T10:00:00+09:00' }], nextCursor: 'p2' },
    );
    const { user } = renderRoute('/teams/1/manage', { bridge: true });
    const list = await screen.findByRole('list', { name: '팀 글' });
    expect(within(list).queryByText('둘째 쪽 글')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '더 보기' }));
    expect(await within(list).findByText('둘째 쪽 글')).toBeInTheDocument();
    expect(within(list).getByText('첫 쪽 글')).toBeInTheDocument();
    expect(backend.calls('teamPosts').map((c) => c.args.after ?? null)).toEqual([null, 'p2']);
    expect(screen.queryByRole('button', { name: '더 보기' })).not.toBeInTheDocument();
  });

  it('ACC-TM06-10 [팀 삭제] → 확인 문구 → /teams + 토스트, 글은 남는다', async () => {
    const { user, router } = renderRoute('/teams/1/manage', { bridge: true });
    const danger = await waitFor(() => sectionOf('팀 나가기 · 삭제'));
    await user.click(within(danger).getByRole('button', { name: '팀 삭제' }));
    const dialog = await screen.findByRole('dialog', { name: '팀을 삭제할까요?' });
    expect(within(dialog).getByText(sentences('팀을 삭제하면 되돌릴 수 없어요. 글은 남지만 팀 이름은 사라져요.'))).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '팀 삭제' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/teams'));
    expect(await screen.findByText('팀을 삭제했어요.')).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: '내 팀' });
    expect(within(list).queryByText('사이드 프로젝트 A팀')).not.toBeInTheDocument();
    // 글이 남는 것은 서버 규칙(team.graphqls deleteTeam) — 화면은 deleteTeam만 부른다
    expect(backend.calls('deleteTeam')[0]?.args).toEqual({ teamId: '1' });
  });

  it('팀 삭제: 유효 경고가 남은 팀(TEAM_HAS_ACTIVE_WARNINGS)은 서버 문구 토스트 · 화면에 머문다', async () => {
    teamOf('1').hasActiveWarnings = true;
    const { user, router } = renderRoute('/teams/1/manage', { bridge: true });
    const danger = await waitFor(() => sectionOf('팀 나가기 · 삭제'));
    await user.click(within(danger).getByRole('button', { name: '팀 삭제' }));
    const dialog = await screen.findByRole('dialog', { name: '팀을 삭제할까요?' });
    await user.click(within(dialog).getByRole('button', { name: '팀 삭제' }));

    expect(await screen.findByText('경고가 남아 있는 팀은 삭제할 수 없어요. 시스템 관리자에게 요청해 주세요.')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/teams/1/manage');
    expect(screen.queryByText('팀을 삭제했어요.')).not.toBeInTheDocument();
    expect(findTeam(world, '1')).toBeDefined();
    expect(within(sectionOf('팀 나가기 · 삭제')).getByRole('button', { name: '팀 삭제' })).toBeEnabled();
  });

});

/* ---------- 팀 이름 · 설명 (흐름문구 44-9 N1 ~ N9) ---------- */

describe('TM-06 팀 이름 · 설명', () => {
  const ZWSP = '\u200b';
  const info = async () => {
    await screen.findByRole('heading', { name: '팀 이름 · 설명 · 이미지' });
    return sectionOf('팀 이름 · 설명 · 이미지');
  };
  const editButton = async () => within(await info()).findByRole('button', { name: '수정: 팀 이름 · 설명 · 이미지' });
  const open = async (user: ReturnType<typeof renderRoute>['user']) => {
    await user.click(await editButton());
    const box = await info();
    return {
      name: within(box).getByRole('textbox', { name: /팀 이름/ }),
      description: within(box).getByRole('textbox', { name: /팀 설명/ }),
      save: within(box).getByRole('button', { name: '저장' }),
      cancel: within(box).getByRole('button', { name: '취소' }),
    };
  };

  it("N1 평소: 지금 이름 · 설명과 [수정]만 있고 입력칸은 없다. 설명이 없으면 '없음'", async () => {
    renderRoute('/teams/1/manage', { bridge: true });
    const box = await info();
    expect(within(box).getAllByRole('term').map((x) => x.textContent)).toEqual(['팀 이름', '팀 설명']);
    expect(within(box).getAllByRole('definition').map((x) => x.textContent)).toEqual(['사이드 프로젝트 A팀', '없음']);
    expect(within(box).queryByRole('textbox')).not.toBeInTheDocument();
    expect(await editButton()).toHaveClass('outline', 'sm');
  });

  it.each([
    ['N2 팀장', 'plain'],
    ['N8 팀원이 아닌 관리자', 'member'],
  ] as const)('%s: [수정] → 지금 값 · 커서는 팀 이름 끝 → [저장] → 토스트 · 제목 아래 · 경로 표시 · 탭 제목이 새 이름, 커서는 [수정]', async (_who, as) => {
    const id = as === 'plain' ? '1' : '3';
    if (as === 'plain') teamOf('1').leaderId = '2';
    teamOf(id).description = '함께 만들어요';
    const before = teamOf(id).name;
    const { user } = renderRoute(`/teams/${id}/manage`, { as, bridge: true });
    const f = await open(user);
    expect(f.name).toHaveValue(before);
    expect(f.description).toHaveValue('함께 만들어요');
    expect(f.name).toHaveFocus();
    expect((f.name as HTMLInputElement).selectionStart).toBe(before.length);

    await user.clear(f.name);
    await user.type(f.name, ' 새 이름 팀 ');
    await user.click(f.save);

    expect(await screen.findByText('저장했어요.')).toBeInTheDocument();
    await waitFor(async () => expect(await editButton()).toHaveFocus());
    expect(within(await info()).getAllByRole('definition').map((x) => x.textContent)).toEqual(['새 이름 팀', '함께 만들어요']);
    expect(within(screen.getByRole('navigation', { name: '현재 위치' })).getByRole('link', { name: '새 이름 팀' })).toBeInTheDocument();
    expect(document.title).toBe('팀 관리 · 새 이름 팀 · 잔디로그');
    expect(screen.queryByText(before)).not.toBeInTheDocument();
    // N7 공개 값은 싣지 않는다
    expect(backend.calls('updateTeam').map((c) => c.args)).toEqual([{ teamId: id, input: { name: '새 이름 팀', description: '함께 만들어요' } }]);
  });

  it('44-5 저장한 뒤 다른 화면(현황판 · 내 팀)에도 옛 이름이 남지 않는다', async () => {
    // 내 팀을 먼저 들러 옛 이름을 캐시에 둔다
    const { user, router } = renderRoute('/teams', { bridge: true });
    expect(await screen.findByText('사이드 프로젝트 A팀')).toBeInTheDocument();
    await router.navigate('/teams/1/manage');
    const f = await open(user);
    await user.clear(f.name);
    await user.type(f.name, '새 이름 팀');
    await user.click(f.save);
    expect(await screen.findByText('저장했어요.')).toBeInTheDocument();

    await router.navigate('/teams/1');
    expect(await screen.findByRole('heading', { level: 1, name: '새 이름 팀' })).toBeInTheDocument();
    expect(screen.queryByText('사이드 프로젝트 A팀')).not.toBeInTheDocument();
    await router.navigate('/teams');
    expect(await screen.findByRole('heading', { level: 2, name: '새 이름 팀' })).toBeInTheDocument();
    expect(screen.queryByText('사이드 프로젝트 A팀')).not.toBeInTheDocument();
  });

  it('44-5 저장한 뒤 이미 봤던 글 목록 · 글 상세 · 프로필(소속 팀 · 팀별 경고)에도 옛 이름이 남지 않는다', async () => {
    const OLD = '사이드 프로젝트 A팀';
    const board = installBoard(boardFixture());
    const people = profiles();
    installProfiles(people);
    serveTeams(world); // 내 팀은 이 세계의 것을 쓴다
    const { user, router } = renderRoute('/posts', { bridge: true });
    const seen = ['/posts', `/posts/${POST_ID.redisTtl}`, '/profile/me'];
    for (const path of seen) {
      await router.navigate(path);
      expect((await screen.findAllByText(OLD)).length).toBeGreaterThan(0);
    }

    await router.navigate('/teams/1/manage');
    const f = await open(user);
    // 서버는 글 · 프로필의 팀 이름을 조회할 때마다 지금 이름으로 준다
    for (const post of board.posts) if (post.teamName === OLD) post.teamName = '새 이름 팀';
    for (const team of [...people['1']!.teams, ...people['1']!.teamWarnings.teams]) if (team.name === OLD) team.name = '새 이름 팀';
    await user.clear(f.name);
    await user.type(f.name, '새 이름 팀');
    await user.click(f.save);
    expect(await screen.findByText('저장했어요.')).toBeInTheDocument();

    for (const path of seen) {
      await router.navigate(path);
      expect((await screen.findAllByText('새 이름 팀')).length).toBeGreaterThan(0);
      await waitFor(() => expect(screen.queryByText(OLD)).not.toBeInTheDocument());
    }
  });

  it('N3 바뀐 것 없이(앞뒤 빈 칸만 더해도) [저장] → 서버를 부르지 않고 닫힌다. 토스트 없음', async () => {
    const { user } = renderRoute('/teams/1/manage', { bridge: true });
    const f = await open(user);
    await user.type(f.name, ' ');
    await user.click(f.save);
    expect(await editButton()).toHaveFocus();
    expect(backend.calls('updateTeam')).toHaveLength(0);
    expect(screen.queryByText('저장했어요.')).not.toBeInTheDocument();
  });

  it('N4 [취소] → 묻지 않고 닫힌다. 다시 열면 처음 값', async () => {
    const { user } = renderRoute('/teams/1/manage', { bridge: true });
    const f = await open(user);
    await user.type(f.name, '버릴 글');
    await user.type(f.description, '버릴 설명');
    await user.click(f.cancel);
    expect(await editButton()).toHaveFocus();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const again = await open(user);
    expect(again.name).toHaveValue('사이드 프로젝트 A팀');
    expect(again.description).toHaveValue('');
    expect(backend.calls('updateTeam')).toHaveLength(0);
  });

  it.each([
    ['공백만', '   '],
    ['보이지 않는 글자만', ZWSP],
  ])('N5 이름이 %s → 칸 아래 안내 · 커서는 이름 · 서버를 부르지 않는다. 고치면 안내가 사라진다', async (_what, text) => {
    const { user } = renderRoute('/teams/1/manage', { bridge: true });
    const f = await open(user);
    await user.clear(f.name);
    await user.type(f.name, text);
    await user.click(f.save);
    expect(await screen.findByText('팀 이름을 입력해 주세요.')).toBeInTheDocument();
    expect(f.name).toHaveFocus();
    expect(f.name).toHaveAccessibleDescription(/팀 이름을 입력해 주세요\./);
    expect(backend.calls('updateTeam')).toHaveLength(0);
    await user.type(f.name, '가');
    expect(screen.queryByText('팀 이름을 입력해 주세요.')).not.toBeInTheDocument();
  });

  it("N6 · N7 설명을 비워 저장 → 빈 글자를 보내고 '없음', 현황판에도 설명 줄이 없다", async () => {
    teamOf('1').description = '지울 설명';
    const { user, router } = renderRoute('/teams/1/manage', { bridge: true });
    const f = await open(user);
    await user.clear(f.description);
    await user.click(f.save);
    expect(await screen.findByText('저장했어요.')).toBeInTheDocument();
    expect(within(await info()).getByText('없음')).toBeInTheDocument();
    expect(backend.calls('updateTeam')[0]?.args).toEqual({ teamId: '1', input: { name: '사이드 프로젝트 A팀', description: '' } });
    await router.navigate('/teams/1');
    expect(await screen.findByRole('heading', { level: 1, name: '사이드 프로젝트 A팀' })).toBeInTheDocument();
    expect(screen.queryByText('지울 설명')).not.toBeInTheDocument();
  });

  it.each([
    ['TEAM_NAME_REQUIRED', '팀 이름을 입력해 주세요.'],
    ['INVALID_INPUT', '팀 이름을 다시 확인해 주세요.'],
  ])('N9 서버가 거절(%s) → 이름 칸 아래 안내, 쓴 것이 남는다', async (code, text) => {
    backend.on('updateTeam', () => {
      throw backendError(code);
    });
    const { user } = renderRoute('/teams/1/manage', { bridge: true });
    const f = await open(user);
    await user.type(f.name, '!');
    await user.type(f.description, '새 설명');
    await user.click(f.save);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(f.name).toHaveFocus();
    expect(f.name).toHaveValue('사이드 프로젝트 A팀!');
    expect(f.description).toHaveValue('새 설명');
  });

  it('44-4 권한 없음 → 공용 토스트, 칸을 연 채로 쓴 것을 남긴다', async () => {
    backend.on('updateTeam', () => {
      throw backendError('FORBIDDEN');
    });
    const { user } = renderRoute('/teams/1/manage', { bridge: true });
    const f = await open(user);
    await user.type(f.name, '!');
    await user.click(f.save);
    expect(await toastTone('이 페이지에 들어올 권한이 없어요.')).toBe('error');
    expect(f.name).toHaveValue('사이드 프로젝트 A팀!');
  });
});

/* ---------- 팀장 나가기 (흐름문구 30절 T1 ~ T6 · 40-13 M17, 시각규격 17절 L2 ~ L4) ---------- */

describe('TM-06 ⑦ 팀 나가기 · 삭제', () => {
  const zone = async () => {
    await screen.findByRole('heading', { name: '팀 나가기 · 삭제' });
    return sectionOf('팀 나가기 · 삭제');
  };
  const box = (danger: HTMLElement, name: '팀 삭제' | '팀 나가기') => within(danger).getByRole('group', { name });
  const NOTE = '나가도 받은 경고는 그대로 남아요. 이번 주 판정은 이 팀 소속으로 해요.';
  const NO_SUCCESSOR = '팀장을 이어받을 수 있는 팀원이 없어 지금은 나갈 수 없어요.';
  const ALONE = '혼자 있는 팀은 나갈 수 없어요. 팀 삭제만 할 수 있어요.';
  const openLeave = async (user: ReturnType<typeof renderRoute>['user']) => {
    await user.click(within(await zone()).getByRole('button', { name: '팀 나가기' }));
    return screen.findByRole('dialog', { name: '팀에서 나갈까요?' });
  };

  it('T1 팀장: 위 나가기 상자, 아래 삭제 상자 — 먼저 들어온 팀원 이름은 서버 nextLeader', async () => {
    renderRoute('/teams/1/manage', { bridge: true });
    const danger = await zone();
    expect(within(danger).getAllByRole('group').map((g) => g.querySelector('b')?.textContent)).toEqual(['팀 나가기', '팀 삭제']);
    expect(within(box(danger, '팀 삭제')).getByText(sentences('되돌릴 수 없어요. 글은 남지만 팀 이름은 사라져요.'))).toBeInTheDocument();
    expect(within(danger).getAllByRole('button').map((b) => b.textContent)).toEqual(['팀 나가기', '팀 삭제']);
    const leave = box(danger, '팀 나가기');
    expect(
      within(leave).getByText(sentences('나가면 가장 먼저 들어온 김철수님이 팀장이 돼요. 다른 팀원에게 넘기려면 팀원 목록에서 [팀장 넘기기]를 눌러 주세요.')),
    ).toBeInTheDocument();
    expect(within(leave).getByRole('button', { name: '팀 나가기' })).toHaveClass('danger');
    expect(leave).not.toHaveClass('zoneOff');
    // 두 상자 모두 연한 빨강 (사용자 결정 2026-12-27)
    expect(leave).toHaveClass('zoneDanger');
    expect(box(danger, '팀 삭제')).toHaveClass('zoneDanger');
    expect(screen.queryByText(/팀장을 넘긴 뒤에 나갈 수 있어요|나가고 삭제/)).not.toBeInTheDocument();
  });

  it('T1 이름은 팀원 목록 차례로 짐작하지 않는다 — 정지된 팀원을 건너뛴 서버 값을 그대로 쓴다', async () => {
    teamOf('1').suspendedIds = ['2'];
    renderRoute('/teams/1/manage', { bridge: true });
    expect(await screen.findByText('나가면 가장 먼저 들어온 이영희님이 팀장이 돼요.')).toBeInTheDocument();
  });

  it('T2 · L3 혼자인 팀장: [팀 삭제]만 있고 나가기 상자에는 까닭만 (점선 · 버튼 없음)', async () => {
    teamOf('1').memberIds = ['1'];
    renderRoute('/teams/1/manage', { bridge: true });
    expect(await screen.findByText(sentences('아직 팀원이 없어요. 초대코드를 알려주거나 아이디로 초대해 보세요.'))).toBeInTheDocument();
    const danger = await zone();
    expect(within(danger).getAllByRole('button').map((b) => b.textContent)).toEqual(['팀 삭제']);
    expect(within(box(danger, '팀 나가기')).getByText(sentences(ALONE))).toBeInTheDocument();
    expect(box(danger, '팀 나가기')).toHaveClass('zoneOff');
    expect(box(danger, '팀 나가기')).not.toHaveClass('zoneDanger');
  });

  it('30-3 팀원은 있는데 이어받을 사람이 없으면(모두 이용 정지) 버튼 없이 까닭만 — 정지라고 말하지 않는다', async () => {
    teamOf('1').suspendedIds = ['2', '3', '4'];
    renderRoute('/teams/1/manage', { bridge: true });
    const danger = await zone();
    expect(within(box(danger, '팀 나가기')).getByText(NO_SUCCESSOR)).toBeInTheDocument();
    expect(within(danger).queryByRole('button', { name: '팀 나가기' })).not.toBeInTheDocument();
    expect(danger).not.toHaveTextContent('정지');
    expect(danger).not.toHaveTextContent('혼자');
  });

  it('T3 · L2 관리자가 아닌 팀장: 확인창 세 문장 + 이어받을 사람 → leaveTeam → 토스트 → /teams(replace)', async () => {
    teamOf('1').leaderId = '2';
    const { user, router } = renderRoute('/teams/1/manage', { as: 'plain', bridge: true });
    const dialog = await openLeave(user);
    expect(within(dialog).getByText('한동관님이 팀장을 이어받아요.')).toBeInTheDocument();
    expect(within(dialog).getByText('한동관')).toBeInTheDocument();
    expect(within(dialog).getByText('@handong-gwan')).toBeInTheDocument();
    expect(within(dialog).queryByRole('link')).not.toBeInTheDocument();
    expect(within(dialog).getByText(sentences(NOTE))).toBeInTheDocument();
    // 화면 읽기는 이어받을 사람까지 본문 전체를 읽는다
    expect(dialog).toHaveAccessibleDescription(
      /^한동관님이 팀장을 이어받아요\. ?한동관 ?@handong-gwan ?나가도 받은 경고는 그대로 남아요\. 이번 주 판정은 이 팀 소속으로 해요\.$/,
    );
    const go = within(dialog).getByRole('button', { name: '나가기' });
    expect(go).toHaveClass('danger');
    await user.click(go);

    await waitFor(() => expect(router.state.location.pathname).toBe('/teams'));
    expect(router.state.historyAction).toBe('REPLACE');
    expect(await toastTone('팀에서 나왔어요. 한동관님이 팀장이 됐어요.')).toBe('success');
    expect(backend.calls('leaveTeam').map((c) => c.args)).toEqual([{ teamId: '1' }]);
    expect(backend.calls('deleteTeam')).toHaveLength(0);
    expect(teamOf('1').leaderId).toBe('1');
    // 김철수는 A팀뿐이었다 → 빈 목록. 주소가 화면보다 먼저 바뀌므로 새 화면이 뜬 뒤에 본다
    expect(await screen.findByText('참가한 팀이 없어요.')).toBeInTheDocument();
    expect(screen.queryByText('사이드 프로젝트 A팀')).not.toBeInTheDocument();
  });

  it('T4 관리자 겸 팀장: 같은 본문(되돌릴 수 없다는 말 없음), 성공 뒤 /admin이 아니라 /teams', async () => {
    const { user, router } = renderRoute('/teams/1/manage', { bridge: true });
    const dialog = await openLeave(user);
    expect(within(dialog).getByText('김철수님이 팀장을 이어받아요.')).toBeInTheDocument();
    expect(within(dialog).getByText(sentences(NOTE))).toBeInTheDocument();
    expect(dialog).not.toHaveTextContent('되돌릴 수 없어요');
    await user.click(within(dialog).getByRole('button', { name: '나가기' }));
    expect(await screen.findByText('팀에서 나왔어요. 김철수님이 팀장이 됐어요.')).toBeInTheDocument();
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams'));
  });

  it.each(['[취소]', 'Esc'])('L2 확인창을 %s로 닫으면 커서가 [팀 나가기]로 돌아가고 아무 일도 없다', async (how) => {
    const { user, router } = renderRoute('/teams/1/manage', { bridge: true });
    const dialog = await openLeave(user);
    if (how === 'Esc') await user.keyboard('{Escape}');
    else await user.click(within(dialog).getByRole('button', { name: '취소' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(within(await zone()).getByRole('button', { name: '팀 나가기' })).toHaveFocus();
    expect(backend.calls('leaveTeam')).toHaveLength(0);
    expect(router.state.location.pathname).toBe('/teams/1/manage');
  });

  it('T6 LEADER_LAST_MEMBER(그새 모두 나감): 토스트 → 화면에 남고 혼자 모양으로 바뀐다. 커서는 그 상자로', async () => {
    const { user, router } = renderRoute('/teams/1/manage', { bridge: true });
    const dialog = await openLeave(user);
    teamOf('1').memberIds = ['1'];
    await user.click(within(dialog).getByRole('button', { name: '나가기' }));

    expect(await toastTone('다른 팀원이 없어 나갈 수 없어요. 팀 삭제만 할 수 있어요.')).toBe('error');
    const danger = await zone();
    const leave = box(danger, '팀 나가기');
    expect(await within(leave).findByText(sentences(ALONE))).toBeInTheDocument();
    expect(within(danger).getAllByRole('button').map((b) => b.textContent)).toEqual(['팀 삭제']);
    expect(within(screen.getByRole('list', { name: '팀원' })).getAllByRole('listitem')).toHaveLength(1);
    await waitFor(() => expect(leave).toHaveFocus());
    expect(router.state.location.pathname).toBe('/teams/1/manage');
    expect(screen.queryByText(/팀에서 나왔어요/)).not.toBeInTheDocument();
  });

  it('M17 LEADER_LAST_MEMBER인데 팀원이 남아 있으면(그새 이용 정지) "다른 팀원이 없어"라고 하지 않는다', async () => {
    const { user } = renderRoute('/teams/1/manage', { bridge: true });
    const dialog = await openLeave(user);
    teamOf('1').memberIds = ['1', '2'];
    teamOf('1').suspendedIds = ['2'];
    await user.click(within(dialog).getByRole('button', { name: '나가기' }));

    expect(await toastTone(NO_SUCCESSOR)).toBe('error');
    expect(within(box(await zone(), '팀 나가기')).getByText(NO_SUCCESSOR)).toBeInTheDocument();
    expect(screen.queryByText(/다른 팀원이 없어/)).not.toBeInTheDocument();
  });

  it('LEADER_LAST_MEMBER 뒤 팀을 다시 받지 못하면 혼자라고 단정하지 않는다', async () => {
    const { user } = renderRoute('/teams/1/manage', { bridge: true });
    const dialog = await openLeave(user);
    teamOf('1').memberIds = ['1'];
    backend.on('team', () => {
      throw backendError('INTERNAL_ERROR');
    });
    await user.click(within(dialog).getByRole('button', { name: '나가기' }));
    expect(await toastTone(NO_SUCCESSOR)).toBe('error');
    expect(screen.queryByText(/다른 팀원이 없어/)).not.toBeInTheDocument();
  });

  it('30-5 NOT_FOUND(그새 관리자가 팀을 지움) → "없어진 팀이에요." → 내 팀', async () => {
    const { user, router } = renderRoute('/teams/1/manage', { bridge: true });
    const dialog = await openLeave(user);
    world.teams = world.teams.filter((t) => t.id !== '1');
    await user.click(within(dialog).getByRole('button', { name: '나가기' }));
    expect(await toastTone('없어진 팀이에요.')).toBe('error');
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams'));
    expect(within(await screen.findByRole('list', { name: '내 팀' })).getByText('알고리즘 스터디')).toBeInTheDocument();
    expect(screen.queryByText('사이드 프로젝트 A팀')).not.toBeInTheDocument();
  });

  it('30-5 그 밖의 오류는 공용 문구, 화면 그대로 다시 누를 수 있다', async () => {
    backend.on('leaveTeam', () => {
      throw backendError('INTERNAL_ERROR');
    });
    const { user, router } = renderRoute('/teams/1/manage', { bridge: true });
    await user.click(within(await openLeave(user)).getByRole('button', { name: '나가기' }));
    expect(await toastTone('잠시 문제가 생겼어요. 조금 뒤에 다시 시도해 주세요.')).toBe('error');
    expect(router.state.location.pathname).toBe('/teams/1/manage');
    const again = within(await zone()).getByRole('button', { name: '팀 나가기' });
    await waitFor(() => expect(again).not.toHaveAttribute('aria-disabled'));
    expect(again).toHaveFocus();
  });

  it('이어받을 사람을 추방하면 나가기 상자의 이름도 다음 사람으로 바뀐다', async () => {
    const { user } = renderRoute('/teams/1/manage', { bridge: true });
    expect(await screen.findByText('나가면 가장 먼저 들어온 김철수님이 팀장이 돼요.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '추방: 김철수' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '추방' }));
    expect(await screen.findByText('나가면 가장 먼저 들어온 이영희님이 팀장이 돼요.')).toBeInTheDocument();
  });

  it('[팀장 넘기기]가 TEAM_MEMBER_NOT_FOUND면 나가기 상자의 이름도 다시 받는다', async () => {
    const { user } = renderRoute('/teams/1/manage', { bridge: true });
    await user.click(await screen.findByRole('button', { name: '팀장 넘기기: 김철수' }));
    const dialog = await screen.findByRole('dialog');
    backend.on('transferTeamLeadership', () => {
      teamOf('1').memberIds = ['1', '3', '4'];
      throw backendError('TEAM_MEMBER_NOT_FOUND');
    });
    await user.click(within(dialog).getByRole('button', { name: '팀장 넘기기' }));
    expect(await screen.findByText('나가면 가장 먼저 들어온 이영희님이 팀장이 돼요.')).toBeInTheDocument();
  });
});

/* ---------- 백엔드 #110: 팀장이 아닌 관리자의 팀 관리 (Q-18 · Q-20, 흐름문구 25-2 ⑤ · 25-3 ②) ---------- */

describe('TM-06 팀장이 아닌 관리자 (한동관 · B팀 비소속)', () => {
  it('T5 들어갈 수 있고 "권한 없음"이 아니다 · 경로 "홈 › 팀 › {팀 이름} › 팀 관리" · 팀 글 관리 · 나가기 안내 없음 · [팀 삭제] 있음', async () => {
    renderRoute('/teams/3/manage', { bridge: true });
    expect(await screen.findByRole('heading', { level: 1, name: '팀 관리' })).toBeInTheDocument();
    await screen.findByRole('heading', { name: '초대코드' });
    expect(screen.queryByText('이 페이지에 들어올 권한이 없어요.')).not.toBeInTheDocument();
    expect(screen.getByTestId('invite-code')).toHaveTextContent('WB3N-7KQX');
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['초대코드', '아이디로 초대', '팀원', '팀 이름 · 설명 · 이미지', '공개 설정', '팀 나가기 · 삭제']);
    const crumbs = within(screen.getByRole('navigation', { name: '현재 위치' }))
      .getAllByRole('listitem')
      .map((li) => li.textContent)
      .filter(Boolean);
    expect(crumbs).toEqual(['홈', '팀', '웹 프로젝트 B팀', '팀 관리']);

    const danger = sectionOf('팀 나가기 · 삭제');
    expect(within(danger).getByRole('button', { name: '팀 삭제' })).toBeInTheDocument();
    // L4 삭제 상자만 — 서버가 관리자에게도 nextLeader를 주지만 쓰지 않는다
    expect(within(danger).getAllByRole('group')).toHaveLength(1);
    expect(danger).not.toHaveTextContent('박지훈');
    expect(within(danger).queryByRole('button', { name: '팀 나가기' })).not.toBeInTheDocument();
    // 팀 글 관리는 관리자 예외가 없어 부르지도 않는다
    expect(backend.calls('teamPosts')).toHaveLength(0);

    // 팀장 행에는 [팀장 넘기기] [추방]이 없다
    const members = within(screen.getByRole('list', { name: '팀원' })).getAllByRole('listitem');
    expect(members[0]).toHaveTextContent('강민호@minho-kang팀장');
    expect(within(members[0] as HTMLElement).queryByRole('button')).not.toBeInTheDocument();
    expect(within(members[1] as HTMLElement).getByRole('button', { name: '추방: 박지훈' })).toBeInTheDocument();
  });

  it('T5 혼자인 팀도 [나가기] 없이 [팀 삭제]만', async () => {
    renderRoute('/teams/6/manage', { bridge: true });
    const danger = await waitFor(() => sectionOf('팀 나가기 · 삭제'));
    expect(within(danger).queryByText(/혼자 있는 팀은/)).not.toBeInTheDocument();
    expect(within(danger).queryByRole('button', { name: '팀 나가기' })).not.toBeInTheDocument();
    expect(within(danger).getByRole('button', { name: '팀 삭제' })).toBeInTheDocument();
  });

  it('T5 같은 관리자의 TM-08(개인 면제 요청)은 "권한 없음"', async () => {
    renderRoute('/teams/3/exemption', { bridge: true });
    expect(await screen.findByText('이 페이지에 들어올 권한이 없어요.')).toBeInTheDocument();
  });

  it('T5 팀원이지만 팀장이 아닌 관리자(알고리즘 스터디)도 같은 화면 (팀 글 관리 없음)', async () => {
    renderRoute('/teams/2/manage', { bridge: true });
    await screen.findByRole('heading', { name: '초대코드' });
    expect(screen.queryByRole('heading', { name: '팀 글 관리' })).not.toBeInTheDocument();
    expect(within(sectionOf('팀 나가기 · 삭제')).getByRole('button', { name: '팀 삭제' })).toBeInTheDocument();
  });

  it('T6 [팀장 넘기기] → 본문 "지금 팀장은 팀원이 돼요." → 확인 뒤 TM-06에 남고 팀장 표시가 옮겨 간다', async () => {
    const { user, router } = renderRoute('/teams/3/manage', { bridge: true });
    await user.click(await screen.findByRole('button', { name: '팀장 넘기기: 박지훈' }));
    const dialog = await screen.findByRole('dialog', { name: '박지훈님에게 팀장을 넘길까요?' });
    expect(within(dialog).getByText('지금 팀장은 팀원이 돼요.')).toBeInTheDocument();
    expect(within(dialog).queryByText('넘기면 되돌릴 수 없어요.')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '팀장 넘기기' }));

    expect(await screen.findByText('팀장을 넘겼어요.')).toBeInTheDocument();
    await waitFor(() => expect(within(screen.getByRole('list', { name: '팀원' })).getAllByRole('listitem')[0]).toHaveTextContent('박지훈@jihoon-park팀장'));
    expect(router.state.location.pathname).toBe('/teams/3/manage');
    expect(screen.queryByText('이 페이지에 들어올 권한이 없어요.')).not.toBeInTheDocument();
    // 초대코드도 그대로 보인다 (관리자 권한)
    expect(screen.getByTestId('invite-code')).toHaveTextContent('WB3N-7KQX');
    const members = within(screen.getByRole('list', { name: '팀원' })).getAllByRole('listitem');
    expect(within(members[1] as HTMLElement).getByRole('button', { name: '팀장 넘기기: 강민호' })).toBeInTheDocument();
  });

  it('흐름문구 40-13 M18: [팀장 넘기기] TEAM_MEMBER_NOT_FOUND → 토스트 + 팀원 목록 다시 받기, 화면은 그대로', async () => {
    const { user, router } = renderRoute('/teams/3/manage', { bridge: true });
    await user.click(await screen.findByRole('button', { name: '팀장 넘기기: 박지훈' }));
    const dialog = await screen.findByRole('dialog', { name: '박지훈님에게 팀장을 넘길까요?' });
    backend.on('transferTeamLeadership', () => {
      // 그새 팀에서 나갔다
      const t = teamOf('3');
      t.memberIds = t.memberIds.filter((id) => id !== '6');
      throw backendError('TEAM_MEMBER_NOT_FOUND');
    });
    await user.click(within(dialog).getByRole('button', { name: '팀장 넘기기' }));

    expect(await toastTone('지금은 팀장을 넘길 수 없는 회원이에요.')).toBe('error');
    await waitFor(() => expect(screen.queryByRole('button', { name: '팀장 넘기기: 박지훈' })).not.toBeInTheDocument());
    expect(screen.getByRole('list', { name: '팀원' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/teams/3/manage');
  });

  it('T7 [팀 삭제] → /admin (전체 팀에 그 팀이 없다). 팀장이 하면 /teams (ACC-TM06-10)', async () => {
    installJudgments(judgmentWorld());
    serveTeams(world);
    const { user, router } = renderRoute('/teams/3/manage', { bridge: true });
    const danger = await waitFor(() => sectionOf('팀 나가기 · 삭제'));
    await user.click(within(danger).getByRole('button', { name: '팀 삭제' }));
    const dialog = await screen.findByRole('dialog', { name: '팀을 삭제할까요?' });
    expect(within(dialog).getByText(sentences('팀을 삭제하면 되돌릴 수 없어요. 글은 남지만 팀 이름은 사라져요.'))).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '팀 삭제' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/admin'));
    expect(await screen.findByText('팀을 삭제했어요.')).toBeInTheDocument();
    const table = await screen.findByRole('table', { name: '전체 팀' });
    expect(within(table).getByRole('link', { name: '사이드 프로젝트 A팀' })).toBeInTheDocument();
    expect(within(table).queryByRole('link', { name: '웹 프로젝트 B팀' })).not.toBeInTheDocument();
  });
});

describe('TM-06 ③ 보낸 초대의 보낸 사람 (Q-20, 흐름문구 25-3 ②)', () => {
  it('T10 invitedBy가 나면 "@아이디 · 대기 중"만, 다른 사람이면 "{닉네임} 님이 보냄"이 붙는다', async () => {
    teamOf('1').sent = [
      { id: '21', inviteeId: '5', createdAt: '2026-09-30T12:00:00+09:00', invitedById: '1' },
      { id: '22', inviteeId: '6', createdAt: '2026-09-29T12:00:00+09:00', invitedById: '7' },
    ];
    renderRoute('/teams/1/manage', { bridge: true });
    const rows = within(await screen.findByRole('list', { name: '보낸 초대' })).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('@seoyeon-lee');
    expect(rows[0]).toHaveTextContent('대기 중');
    expect(rows[0]).not.toHaveTextContent('님이 보냄');
    expect(rows[1]).toHaveTextContent('@jihoon-park');
    expect(within(rows[1] as HTMLElement).getByText('문지아 님이 보냄')).toBeInTheDocument();
  });

  it('T10 관리자가 보면 팀장이 보낸 초대에 팀장 이름이 붙는다', async () => {
    teamOf('3').sent = [{ id: '23', inviteeId: '5', createdAt: '2026-09-30T12:00:00+09:00' }];
    renderRoute('/teams/3/manage', { bridge: true });
    const rows = within(await screen.findByRole('list', { name: '보낸 초대' })).getAllByRole('listitem');
    expect(within(rows[0] as HTMLElement).getByText('강민호 님이 보냄')).toBeInTheDocument();
  });

  it('T10 내가 방금 보낸 초대는 보낸 사람이 붙지 않는다', async () => {
    teamOf('1').sent = [];
    const { user } = renderRoute('/teams/1/manage', { bridge: true });
    await user.type(await screen.findByRole('textbox', { name: 'GitHub 아이디' }), 'jihoon-park');
    await user.click(screen.getByRole('button', { name: '초대' }));
    const rows = within(await screen.findByRole('list', { name: '보낸 초대' })).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('@jihoon-park');
    expect(rows[0]).not.toHaveTextContent('님이 보냄');
  });
});

describe('TM-06 쓰기 빈도 제한 RATE_LIMITED (흐름문구 35-2 · 29-12 ③ · 35-8 R8 · R11)', () => {
  it.each([
    [30, '초대를 너무 자주 보냈어요. 잠시 뒤에 다시 보내 주세요.'],
    [60, '초대를 너무 자주 보냈어요. 잠시 뒤에 다시 보내 주세요.'],
    [61, '오늘은 초대를 더 보낼 수 없어요. 내일 다시 보내 주세요.'],
    [3600, '오늘은 초대를 더 보낼 수 없어요. 내일 다시 보내 주세요.'],
    [undefined, '초대를 너무 자주 보냈어요. 잠시 뒤에 다시 보내 주세요.'],
  ])('29-12 T17 ② 아이디 초대 r = %s → 안내 "%s", 입력칸 그대로 · 칸 아래 오류 없음 · [초대]가 다시 눌린다', async (r, text) => {
    backend.on('inviteToTeam', () => {
      throw rateLimited(r);
    });
    const { user } = renderRoute('/teams/1/manage', { bridge: true });
    const input = await screen.findByRole('textbox', { name: 'GitHub 아이디' });
    await user.type(input, 'jihoon-park');
    await user.click(screen.getByRole('button', { name: '초대' }));
    expect(await toastTone(text)).toBe('info');
    expect(input).toHaveValue('jihoon-park');
    expect(input).not.toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByText('GitHub 아이디 형식이 아니에요.')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: '초대' })).toBeEnabled());
  });
});
