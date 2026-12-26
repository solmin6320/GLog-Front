import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { backend, backendError, rateLimited, type BackendCtx } from '@/test/backend';
import { comment, post } from '@/test/fixtures/posts';
import { findTeam, PEOPLE, postId, sentInvitation, serveTeams, teamAs, teamWorld, type TeamWorld } from '@/test/fixtures/teams';
import { installJudgments, judgmentWorld } from '@/test/fixtures/admin';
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
      teamOf(teamId).isPublic = (input as { isPublic: boolean }).isPublic;
      return teamAs(world, teamId, ctx);
    })
    .on('deleteTeam', ({ teamId }) => {
      // 유효 경고가 남은 팀은 팀장이 삭제할 수 없다 (기능명세서 2장 팀 삭제, 2026-12-09)
      if (teamOf(teamId).hasActiveWarnings) throw backendError('TEAM_HAS_ACTIVE_WARNINGS');
      world.teams = world.teams.filter((t) => t.id !== String(teamId));
      return true;
    })
    .on('leaveTeam', ({ teamId }, ctx) => {
      const t = teamOf(teamId);
      if (t.leaderId === me(ctx)) throw backendError(t.memberIds.length > 1 ? 'LEADER_MUST_TRANSFER' : 'LEADER_LAST_MEMBER');
      t.memberIds = t.memberIds.filter((id) => id !== me(ctx));
      return true;
    });
}

/** 팀장이 남의 댓글을 고치는 흐름: 원문은 post(id).comments, 저장은 updateComment */
function serveCommentEdit() {
  const comments = { '31': comment(31, postId(1), '3', '2026-10-01 09:00', '파이프라인 캐시도 같이 정리하면 좋겠어요') };
  backend
    .on('post', ({ id }) => ({
      ...post({ id: String(id), type: 'DEVLOG', title: '배포 파이프라인 정리', author: '2', team: '1', at: '2026-10-01 08:30', tags: [], body: ['한 일', '배운 점'], commentCount: 1 }),
      comments: { items: Object.values(comments).filter((c) => c.postId === String(id)), nextCursor: null },
    }))
    .on('updateComment', ({ id, content }) => {
      const c = comments[String(id) as '31'];
      c.content = String(content);
      // 화면 목록은 teamComments로 다시 읽는다
      const fx = teamOf('1').comments?.find((x) => x.id === String(id));
      if (fx) fx.content = String(content);
      return { ...c, updatedAt: '2026-10-01T10:00:00' };
    });
}

beforeEach(() => {
  world = teamWorld();
  serveTeams(world);
  serveManageMutations();
  serveCommentEdit();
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

  it('ACC-TM06-02 · 03 · 11 W-10 순서 · 초대코드 · 본인 행에는 버튼 없음 · 나가기 안내 (미결 문구 없음)', async () => {
    const { user } = renderRoute('/teams/1/manage', { bridge: true });
    expect(await screen.findByRole('heading', { level: 1, name: '팀 관리' })).toBeInTheDocument();
    await screen.findByRole('heading', { name: '초대코드' });
    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(['초대코드', '아이디로 초대', '팀원', '공개 설정', '팀 글 관리', '팀 나가기 · 삭제']);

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

    // ⑩ 팀원이 있으면 나가기 버튼 없이 안내만 (E-19)
    const danger = sectionOf('팀 나가기 · 삭제');
    expect(within(danger).getByText('팀장은 다른 팀원에게 팀장을 넘긴 뒤에 나갈 수 있어요.')).toBeInTheDocument();
    expect(within(danger).queryByRole('button', { name: '팀 나가기' })).not.toBeInTheDocument();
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
    const list = await screen.findByRole('list', { name: '팀 글과 댓글' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows.length).toBeGreaterThan(0);
    // 글 행은 [수정]이 링크(BD-04로 이동), 댓글 행은 버튼(그 자리 편집)이다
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

  it('ACC-TM06-09 댓글 [수정] → 그 자리에서 편집 · 저장하면 목록이 바뀐다', async () => {
    const { user } = renderRoute('/teams/1/manage', { bridge: true });
    const list = await screen.findByRole('list', { name: '팀 글과 댓글' });
    const editButtons = await within(list).findAllByRole('button', { name: /^수정: 댓글/ });
    await user.click(editButtons[0] as HTMLElement);
    const editor = await screen.findByRole('textbox', { name: '댓글 수정' });
    expect((editor as HTMLTextAreaElement).value.length).toBeGreaterThan(0);
    await user.clear(editor);
    await user.type(editor, '팀장이 고친 댓글이에요');
    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(await screen.findByText('저장했어요.')).toBeInTheDocument();
    expect(await within(list).findByText('팀장이 고친 댓글이에요')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: '댓글 수정' })).not.toBeInTheDocument();
  });

  it.each(['[취소]', '[저장]'])('팀 글 관리의 댓글 수정 칸을 %s로 닫으면 커서가 누른 [수정]으로 돌아간다', async (how) => {
    const { user } = renderRoute('/teams/1/manage', { bridge: true });
    const list = await screen.findByRole('list', { name: '팀 글과 댓글' });
    const row = (await within(list).findAllByRole('button', { name: /^수정: 댓글/ }))[0]!.closest('li') as HTMLElement;
    await user.click(within(row).getByRole('button', { name: /^수정: 댓글/ }));
    const editor = await screen.findByRole('textbox', { name: '댓글 수정' });
    expect(editor).toHaveFocus();
    if (how === '[저장]') await user.type(editor, '!');
    await user.click(screen.getByRole('button', { name: how.slice(1, -1) }));
    await waitFor(() => expect(screen.queryByRole('textbox', { name: '댓글 수정' })).not.toBeInTheDocument());
    expect(within(row).getByRole('button', { name: /^수정: 댓글/ })).toHaveFocus();
  });

  it('ACC-TM06-10 [팀 삭제] → 확인 문구 → /teams + 토스트, 글은 남는다', async () => {
    const { user, router } = renderRoute('/teams/1/manage', { bridge: true });
    const danger = await waitFor(() => sectionOf('팀 나가기 · 삭제'));
    await user.click(within(danger).getByRole('button', { name: '팀 삭제' }));
    const dialog = await screen.findByRole('dialog', { name: '팀을 삭제할까요?' });
    expect(within(dialog).getByText('팀을 삭제하면 되돌릴 수 없어요. 글은 남지만 팀 이름은 사라져요.')).toBeInTheDocument();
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

  it('ACC-TM06-12 팀장 혼자인 팀: 빈 상태 + [팀 나가기] → E-20 확인 → 삭제', async () => {
    world.teams.push({ id: '50', name: '혼자 팀', isPublic: true, leaderId: '1', memberIds: ['1'], inviteCode: 'SOLO-TEAM' });
    const { user, router } = renderRoute('/teams/50/manage', { bridge: true });
    expect(await screen.findByText(sentences('아직 팀원이 없어요. 초대코드를 알려주거나 아이디로 초대해 보세요.'))).toBeInTheDocument();
    await user.click(within(sectionOf('팀 나가기 · 삭제')).getByRole('button', { name: '팀 나가기' }));
    const dialog = await screen.findByRole('dialog', { name: '혼자 있는 팀이에요.' });
    expect(within(dialog).getByText('나가면 팀이 삭제돼요. 삭제할까요?')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '나가고 삭제' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams'));
    expect(await screen.findByText('팀을 삭제했어요.')).toBeInTheDocument();
    expect(backend.calls('deleteTeam').some((c) => c.args.teamId === '50')).toBe(true);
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
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['초대코드', '아이디로 초대', '팀원', '공개 설정', '팀 나가기 · 삭제']);
    const crumbs = within(screen.getByRole('navigation', { name: '현재 위치' }))
      .getAllByRole('listitem')
      .map((li) => li.textContent)
      .filter(Boolean);
    expect(crumbs).toEqual(['홈', '팀', '웹 프로젝트 B팀', '팀 관리']);

    const danger = sectionOf('팀 나가기 · 삭제');
    expect(within(danger).getByRole('button', { name: '팀 삭제' })).toBeInTheDocument();
    expect(within(danger).queryByText('팀장은 다른 팀원에게 팀장을 넘긴 뒤에 나갈 수 있어요.')).not.toBeInTheDocument();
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
    expect(within(danger).queryByText('혼자 있는 팀이라 나가면 팀이 삭제돼요.')).not.toBeInTheDocument();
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
    expect(within(dialog).getByText('팀을 삭제하면 되돌릴 수 없어요. 글은 남지만 팀 이름은 사라져요.')).toBeInTheDocument();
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

  it('R8 팀 글 관리 댓글 [저장] → 안내 "댓글을 너무 자주 수정했어요. …", 수정 칸이 열린 채 글자 그대로', async () => {
    backend.on('updateComment', () => {
      throw rateLimited(10);
    });
    const { user } = renderRoute('/teams/1/manage', { bridge: true });
    const list = await screen.findByRole('list', { name: '팀 글과 댓글' });
    const editButtons = await within(list).findAllByRole('button', { name: /^수정: 댓글/ });
    await user.click(editButtons[0] as HTMLElement);
    const editor = await screen.findByRole('textbox', { name: '댓글 수정' });
    await user.clear(editor);
    await user.type(editor, '막혀도 남는 댓글');
    await user.click(screen.getByRole('button', { name: '저장' }));
    expect(await toastTone('댓글을 너무 자주 수정했어요. 잠시 뒤에 다시 수정해 주세요.')).toBe('info');
    expect(screen.getByRole('textbox', { name: '댓글 수정' })).toHaveValue('막혀도 남는 댓글');
    await waitFor(() => expect(screen.getByRole('button', { name: '저장' })).toBeEnabled());
  });
});
