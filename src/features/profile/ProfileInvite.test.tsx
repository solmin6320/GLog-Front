import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { backend, backendError, rateLimited } from '@/test/backend';
import { installHome } from '@/test/fixtures/home';
import { installProfiles, profiles, type InviteOptionFx, type ProfileFx } from '@/test/fixtures/profile';
import { renderRoute } from '@/test/render';
import { server } from '@/test/server';

// PR-01 ② 남의 프로필 [팀에 초대] · 대기 줄 · [초대 취소] (흐름문구 29-3 · 29-12 · 29-13). 한동관(1)이 김철수(2)를 본다
const A = '백엔드 스터디';
const B = '프론트 같이 하기';
const C = '토요 모각코';
const W = '알고리즘 모임';
const free = (teamId: string, teamName: string): InviteOptionFx => ({ teamId, teamName, invited: false, myInvitationId: null });
const pending = (teamId: string, teamName: string, myInvitationId: string | null = null): InviteOptionFx => ({ teamId, teamName, invited: true, myInvitationId });
const THREE = () => [free('11', A), free('12', B), free('13', C), pending('14', W)];

let all: Record<string, ProfileFx>;
/** 팀 id → 이번에 그 팀에 보내면 나올 오류. 없으면 성공 */
let failures: Map<string, () => Error>;
const setOptions = (o: InviteOptionFx[]) => {
  all['2']!.inviteOptions = o;
};
const patch = (teamId: unknown, p: Partial<InviteOptionFx>) => setOptions(all['2']!.inviteOptions!.map((o) => (o.teamId === String(teamId) ? { ...o, ...p } : o)));

beforeEach(() => {
  installHome();
  all = installProfiles(profiles());
  failures = new Map();
  backend
    .on('inviteToTeam', ({ teamId, memberId }) => {
      const failure = failures.get(String(teamId));
      if (failure) throw failure();
      patch(teamId, { invited: true, myInvitationId: `9${String(teamId)}` });
      const brief = { id: String(memberId), nickname: '김철수', githubLogin: 'chulsoo-kim' };
      return { id: `9${String(teamId)}`, createdAt: '2026-10-01T10:00:00+09:00', invitee: brief, invitedBy: { id: '1', nickname: '한동관' } };
    })
    .on('cancelTeamInvitation', ({ invitationId }) => {
      setOptions(all['2']!.inviteOptions!.map((o) => (o.myInvitationId === String(invitationId) ? { ...o, invited: false, myInvitationId: null } : o)));
      return true;
    });
});

const sentTeams = () => backend.calls('inviteToTeam').map((c) => c.args.teamId);
/** 백엔드 profile 조회 수 — 누르기 전과의 차이로 다시 받은 횟수를 본다 */
const profileCalls = () => backend.calls('profile').length;
const toast = async (text: string) => (await screen.findByText(text, { selector: '.toast > span' })).parentElement!.getAttribute('data-tone');
const toasts = () => document.querySelectorAll('.toast').length;
/** 보이는 '초대 취소' + 숨김 ', {팀 이름}' — jsdom은 숨김 span 앞에 공백을 하나 넣어 계산한다(홈 WARN_MORE와 같음) */
const cancelName = (team: string) => new RegExp(`^초대 취소 ?, ${team}$`);
/** 그 팀이 연결 끊김이 되게 — 백엔드에 닿지 못한다 */
const offlineFor = (teamId: string) =>
  server.use(
    http.post('*/__backend/graphql', async ({ request }) => {
      const body = (await request.clone().json()) as { query: string; variables?: { teamId?: string } };
      return body.query.includes('inviteToTeam') && body.variables?.teamId === teamId ? HttpResponse.error() : undefined;
    }),
  );

async function openPick(options = THREE()) {
  setOptions(options);
  const view = renderRoute('/profile/2');
  await view.user.click(await screen.findByRole('button', { name: '팀에 초대' }));
  return { ...view, dialog: await screen.findByRole('dialog', { name: '어느 팀에 초대할까요?' }) };
}
const box = (name: string) => screen.getByRole('checkbox', { name });
const summary = (dialog: HTMLElement) => within(dialog).getByRole('status');

describe('PR-01 [팀에 초대] · 대기 줄', () => {
  it('T10 초대 가능 1: 확인창 → [초대] → 성공 토스트 → 버튼 대신 대기 글자, 커서가 그 줄에 있다 · memberId로 보낸다', async () => {
    setOptions([free('11', A)]);
    const { user } = renderRoute('/profile/2');
    const button = await screen.findByRole('button', { name: '팀에 초대' });
    expect(button).toHaveClass('outline', 'sm');
    await user.click(button);
    const dialog = await screen.findByRole('dialog', { name: `${A}에 초대할까요?` });
    expect(within(dialog).getByText('김철수 님이 수락하면 팀원이 돼요.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '초대' }));
    expect(await toast('초대를 보냈어요.')).toBe('success');
    const line = (await screen.findByText(`초대 대기 중 · ${A}`)).closest('li')!;
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '팀에 초대' })).not.toBeInTheDocument();
    await waitFor(() => expect(line).toHaveFocus());
    expect(backend.calls('inviteToTeam').map((c) => c.args)).toEqual([{ teamId: '11', memberId: '2' }]);
  });

  it('확인창 [취소] · Esc → 커서가 [팀에 초대]로 돌아오고 아무것도 보내지 않는다', async () => {
    setOptions([free('11', A), pending('14', W)]);
    const { user } = renderRoute('/profile/2');
    const button = await screen.findByRole('button', { name: '팀에 초대' });
    await user.click(button);
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '취소' }));
    expect(button).toHaveFocus();
    await user.click(button);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(button).toHaveFocus();
    expect(sentTeams()).toEqual([]);
  });

  it('T12 내 프로필 · 초대할 팀도 대기 중 팀도 없음 → 버튼 · 대기 글자 둘 다 없음', async () => {
    const mine = renderRoute('/profile/me');
    await screen.findByRole('heading', { level: 1, name: '한동관' });
    expect(screen.queryByRole('button', { name: '팀에 초대' })).not.toBeInTheDocument();
    mine.unmount();
    renderRoute('/profile/2');
    await screen.findByRole('heading', { level: 1, name: '김철수' });
    expect(screen.queryByRole('button', { name: '팀에 초대' })).not.toBeInTheDocument();
    expect(screen.queryByText(/초대 대기 중/)).not.toBeInTheDocument();
  });

  it.each([
    ['INVITATION_DUPLICATE', '이미 초대를 보냈어요. 상대가 수락하면 팀원이 돼요.'],
    ['INVITEE_ALREADY_MEMBER', '이미 팀에 있는 회원이에요.'],
    ['INVITEE_NOT_FOUND', '지금은 초대할 수 없는 회원이에요.'],
    ['FORBIDDEN', '이 팀에 초대할 수 없어요.'],
    ['NOT_FOUND', '없어진 팀이에요.'],
  ])('T13 확인창 %s → 창을 닫고 안내 "%s" → 프로필을 다시 받는다. 남은 것이 없으면 커서는 이름', async (code, text) => {
    setOptions([free('11', A)]);
    failures.set('11', () => {
      setOptions([]);
      return backendError(code);
    });
    const { user } = renderRoute('/profile/2');
    await user.click(await screen.findByRole('button', { name: '팀에 초대' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '초대' }));
    expect(await toast(text)).toBe('info');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: '팀에 초대' })).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: '김철수' })).toHaveFocus());
  });

  it.each([
    [30, '초대를 너무 자주 보냈어요. 잠시 뒤에 다시 보내 주세요.'],
    [60, '초대를 너무 자주 보냈어요. 잠시 뒤에 다시 보내 주세요.'],
    [undefined, '초대를 너무 자주 보냈어요. 잠시 뒤에 다시 보내 주세요.'],
    [61, '오늘은 초대를 더 보낼 수 없어요. 내일 다시 보내 주세요.'],
    [3600, '오늘은 초대를 더 보낼 수 없어요. 내일 다시 보내 주세요.'],
  ])('T17 확인창 RATE_LIMITED r = %s → 안내 "%s", 창은 열린 채 [초대]가 다시 눌린다', async (r, text) => {
    setOptions([free('11', A)]);
    failures.set('11', () => rateLimited(r));
    const { user } = renderRoute('/profile/2');
    await user.click(await screen.findByRole('button', { name: '팀에 초대' }));
    const send = within(await screen.findByRole('dialog')).getByRole('button', { name: '초대' });
    await user.click(send);
    expect(await toast(text)).toBe('info');
    await waitFor(() => expect(send).toBeEnabled());
    expect(send).toHaveFocus();
  });

  it('T13 확인창 연결 끊김 → 오류 토스트, 창은 열린 채', async () => {
    setOptions([free('11', A)]);
    offlineFor('11');
    const { user } = renderRoute('/profile/2');
    await user.click(await screen.findByRole('button', { name: '팀에 초대' }));
    const send = within(await screen.findByRole('dialog')).getByRole('button', { name: '초대' });
    await user.click(send);
    expect(await toast('인터넷 연결을 확인해 주세요.')).toBe('error');
    await waitFor(() => expect(send).toBeEnabled());
  });

  it('T28 · 29-12 ① [초대 취소]: 내가 보낸 줄에만 테두리 버튼 · 확인 없이 취소 → 성공 토스트 → [팀에 초대]로 커서', async () => {
    setOptions([pending('11', A, '41'), pending('14', W)]);
    const { user } = renderRoute('/profile/2');
    const cancel = await screen.findByRole('button', { name: cancelName(A) });
    expect(cancel).toHaveClass('outline', 'sm');
    expect(cancel).not.toHaveAttribute('aria-label');
    expect(within(screen.getByText(`초대 대기 중 · ${W}`).closest('li')!).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '팀에 초대' })).not.toBeInTheDocument();
    await user.click(cancel);
    expect(await toast('초대를 취소했어요.')).toBe('success');
    const invite = await screen.findByRole('button', { name: '팀에 초대' });
    await waitFor(() => expect(invite).toHaveFocus());
    expect(screen.queryByText(`초대 대기 중 · ${A}`)).not.toBeInTheDocument();
    expect(backend.calls('cancelTeamInvitation')[0]?.args).toEqual({ invitationId: '41' });
  });

  it("T16 [초대 취소] NOT_FOUND → 안내 '이미 끝난 초대예요.' → 다시 받은 프로필에 그 초대가 없고 커서는 남은 대기 줄", async () => {
    setOptions([pending('11', A, '41'), pending('14', W)]);
    backend.on('cancelTeamInvitation', () => {
      setOptions([pending('14', W)]);
      throw backendError('NOT_FOUND');
    });
    const { user } = renderRoute('/profile/2');
    await user.click(await screen.findByRole('button', { name: cancelName(A) }));
    expect(await toast('이미 끝난 초대예요.')).toBe('info');
    await waitFor(() => expect(screen.queryByText(`초대 대기 중 · ${A}`)).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByText(`초대 대기 중 · ${W}`).closest('li')).toHaveFocus());
  });
});

describe('PR-01 팀 고르기 창 (29-13)', () => {
  it('T11 · T18 체크박스 3개(체크 없음) + 끈 줄 "{팀} · 초대 대기 중" · 본문 두 문장이 목록 앞', async () => {
    const { dialog } = await openPick();
    const boxes = within(dialog).getAllByRole('checkbox');
    expect(boxes.map((b) => (b as HTMLInputElement).checked)).toEqual([false, false, false, false]);
    expect([box(A), box(B), box(C), box(`${W} · 초대 대기 중`)]).toEqual(boxes);
    expect(boxes.map((b) => (b as HTMLInputElement).disabled)).toEqual([false, false, false, true]);
    const lead = within(dialog).getByText('김철수 님이 수락하면 팀원이 돼요.').parentElement!;
    expect(lead).toHaveTextContent('김철수 님이 수락하면 팀원이 돼요. 여러 팀을 고를 수 있어요.');
    const group = within(dialog).getByRole('group', { name: '어느 팀에 초대할까요?' });
    expect(lead.compareDocumentPosition(group) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // 대기 줄은 창 밖 프로필에도 그대로 (버튼 아래)
    expect(screen.getByText(`초대 대기 중 · ${W}`)).toBeInTheDocument();
  });

  it('T19 버튼 글자: 0개 초대 → 1개 팀에 초대 → 2개 팀에 초대 → 풀면 줄어든다', async () => {
    const { user, dialog } = await openPick();
    expect(within(dialog).getByRole('button', { name: '초대' })).toBeInTheDocument();
    await user.click(box(A));
    expect(within(dialog).getByRole('button', { name: '1개 팀에 초대' })).toBeInTheDocument();
    await user.click(box(C));
    expect(within(dialog).getByRole('button', { name: '2개 팀에 초대' })).toBeInTheDocument();
    await user.click(box(A));
    expect(within(dialog).getByRole('button', { name: '1개 팀에 초대' })).toBeInTheDocument();
  });

  it('T20 0개로 누름 → 안내 + 첫 체크박스에 커서, 체크하면 안내가 지워진다', async () => {
    const { user, dialog } = await openPick();
    await user.click(within(dialog).getByRole('button', { name: '초대' }));
    const group = within(dialog).getByRole('group');
    expect(group).toHaveAttribute('aria-invalid', 'true');
    expect(group).toHaveAccessibleDescription('초대할 팀을 골라 주세요.');
    expect(box(A)).toHaveFocus();
    await user.click(box(B));
    expect(screen.queryByText('초대할 팀을 골라 주세요.')).not.toBeInTheDocument();
    expect(group).not.toHaveAttribute('aria-invalid');
  });

  it('T20 11개 고르고 누름 → "한 번에 10개 팀까지 초대할 수 있어요.", 요청 0건, 첫 번째로 고른 줄에 커서', async () => {
    const teams = Array.from({ length: 11 }, (_, i) => free(String(20 + i), `팀 ${i + 1}번`));
    const { user, dialog } = await openPick(teams);
    await user.click(box('팀 3번'));
    for (const t of teams) if (t.teamName !== '팀 3번') await user.click(box(t.teamName));
    await user.click(within(dialog).getByRole('button', { name: '11개 팀에 초대' }));
    expect(within(dialog).getByRole('group')).toHaveAccessibleDescription('한 번에 10개 팀까지 초대할 수 있어요.');
    expect(box('팀 3번')).toHaveFocus();
    expect(sentTeams()).toEqual([]);
  });

  it('T21 3개 모두 성공: 목록 순서대로 하나씩 · 보내는 동안 잠금 · 창 닫힘 · 성공 토스트 · 프로필 다시 받기 1번', async () => {
    const gates: (() => void)[] = [];
    backend.on('inviteToTeam', async ({ teamId }) => {
      await new Promise<void>((go) => gates.push(go));
      patch(teamId, { invited: true, myInvitationId: `9${String(teamId)}` });
      return { id: '1', createdAt: '2026-10-01T10:00:00+09:00', invitee: { id: '2', nickname: '김철수', githubLogin: 'k' }, invitedBy: { id: '1', nickname: '한동관' } };
    });
    const { user, dialog } = await openPick();
    // 고른 차례가 달라도 목록 차례로 보낸다
    for (const t of [C, A, B]) await user.click(box(t));
    const before = profileCalls();
    await user.click(within(dialog).getByRole('button', { name: '3개 팀에 초대' }));
    await waitFor(() => expect(gates).toHaveLength(1));
    expect(sentTeams()).toEqual(['11']);
    expect(within(dialog).getByRole('button', { name: '취소' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: '닫기' })).toBeDisabled();
    expect(box(A)).toBeDisabled();
    await user.keyboard('{Escape}');
    expect(dialog).toBeInTheDocument();
    gates[0]!();
    await waitFor(() => expect(sentTeams()).toEqual(['11', '12']));
    gates[1]!();
    await waitFor(() => expect(sentTeams()).toEqual(['11', '12', '13']));
    gates[2]!();
    expect(await toast('3개 팀에 초대를 보냈어요.')).toBe('success');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const first = (await screen.findByText(`초대 대기 중 · ${A}`)).closest('li')!;
    await waitFor(() => expect(first).toHaveFocus());
    expect(profileCalls() - before).toBe(1);
  });

  it('1개만 골라 성공하면 토스트는 "초대를 보냈어요." · 커서는 남아 있는 [팀에 초대]', async () => {
    const { user, dialog } = await openPick();
    await user.click(box(B));
    await user.click(within(dialog).getByRole('button', { name: '1개 팀에 초대' }));
    expect(await toast('초대를 보냈어요.')).toBe('success');
    await screen.findByText(`초대 대기 중 · ${B}`);
    expect(screen.getByRole('button', { name: '팀에 초대' })).toHaveFocus();
  });

  it('T22 둘째 INVITATION_DUPLICATE → 셋째도 보냄 · 창 열림 · 토스트 없음 · 줄 글자 · 결과 줄 · [닫기] 하나에 커서', async () => {
    failures.set('12', () => backendError('INVITATION_DUPLICATE'));
    const { user, dialog } = await openPick();
    for (const t of [A, B, C]) await user.click(box(t));
    await user.click(within(dialog).getByRole('button', { name: '3개 팀에 초대' }));
    await waitFor(() => expect(summary(dialog)).toHaveTextContent('2개 팀에 초대를 보냈어요. 1개 팀은 보내지 못했어요.'));
    expect(sentTeams()).toEqual(['11', '12', '13']);
    expect(toasts()).toBe(0);
    expect(within(dialog).getAllByRole('checkbox').map((b) => b.closest('label')!.textContent)).toEqual([
      `${A}초대를 보냈어요.`,
      `${B}이미 초대를 보낸 팀이에요.`,
      `${C}초대를 보냈어요.`,
      `${W} · 초대 대기 중`,
    ]);
    expect(box(A)).toHaveAccessibleDescription('초대를 보냈어요.');
    expect(within(dialog).getAllByRole('checkbox').map((b) => (b as HTMLInputElement).checked)).toEqual([true, false, true, false]);
    for (const b of within(dialog).getAllByRole('checkbox')) expect(b).toBeDisabled();
    expect(within(dialog).queryByText('여러 팀을 고를 수 있어요.')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /초대/ })).not.toBeInTheDocument();
    // 머리의 닫기(X)와 바닥의 [닫기]
    const closes = within(dialog).getAllByRole('button', { name: '닫기' });
    expect(closes).toHaveLength(2);
    expect(closes[1]).toHaveFocus();
  });

  it.each([
    ['INVITEE_ALREADY_MEMBER', '이미 팀에 있는 회원이에요.'],
    ['FORBIDDEN', '이 팀에 초대할 수 없어요.'],
    ['NOT_FOUND', '없어진 팀이에요.'],
  ])('⑥ 하나도 못 보냄(%s): 줄 "%s" · 결과 줄 "고른 팀에 초대를 보내지 못했어요." · 남은 팀은 다시 고를 수 있다', async (code, text) => {
    failures.set('11', () => backendError(code));
    const { user, dialog } = await openPick();
    await user.click(box(A));
    await user.click(within(dialog).getByRole('button', { name: '1개 팀에 초대' }));
    await waitFor(() => expect(summary(dialog)).toHaveTextContent(/^고른 팀에 초대를 보내지 못했어요\.$/));
    expect(box(A)).toHaveAccessibleDescription(text);
    expect(box(A)).toBeDisabled();
    expect(box(B)).toBeEnabled();
    expect(within(dialog).getByRole('button', { name: '초대' })).toHaveFocus();
  });

  it.each([
    [30, '초대를 너무 자주 보냈어요. 잠시 뒤에 다시 보내 주세요.'],
    [3600, '오늘은 초대를 더 보낼 수 없어요. 내일 다시 보내 주세요.'],
  ])('T23 · T24 둘째 RATE_LIMITED(r = %s) → 셋째는 보내지 않음 · 막힌 줄은 체크된 채 켬 → 다시 보내면 둘만 요청하고 닫힌다', async (r, reason) => {
    failures.set('12', () => rateLimited(r));
    const { user, dialog } = await openPick();
    for (const t of [A, B, C]) await user.click(box(t));
    await user.click(within(dialog).getByRole('button', { name: '3개 팀에 초대' }));
    await waitFor(() => expect(summary(dialog)).toHaveTextContent(`1개 팀에 초대를 보냈어요. 2개 팀은 보내지 못했어요. ${reason}`));
    expect(sentTeams()).toEqual(['11', '12']);
    expect(toasts()).toBe(0);
    expect(box(A)).toBeDisabled();
    for (const t of [B, C]) {
      expect(box(t)).toBeEnabled();
      expect(box(t)).toBeChecked();
      expect(box(t)).toHaveAccessibleDescription('보내지 못했어요.');
    }
    const again = within(dialog).getByRole('button', { name: '2개 팀에 초대' });
    expect(again).toHaveFocus();
    failures.clear();
    await user.click(again);
    expect(await toast('3개 팀에 초대를 보냈어요.')).toBe('success');
    expect(sentTeams()).toEqual(['11', '12', '12', '13']);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('T23 첫 팀부터 막히면 결과 줄은 까닭 문장만', async () => {
    failures.set('11', () => rateLimited(30));
    const { user, dialog } = await openPick();
    for (const t of [A, B]) await user.click(box(t));
    await user.click(within(dialog).getByRole('button', { name: '2개 팀에 초대' }));
    await waitFor(() => expect(summary(dialog)).toHaveTextContent(/^초대를 너무 자주 보냈어요\. 잠시 뒤에 다시 보내 주세요\.$/));
    expect(sentTeams()).toEqual(['11']);
  });

  it('T25 둘째 연결 끊김 → 셋째 보내지 않음 · 창 열림 · 결과 줄에 E-51', async () => {
    offlineFor('12');
    const { user, dialog } = await openPick();
    for (const t of [A, B, C]) await user.click(box(t));
    await user.click(within(dialog).getByRole('button', { name: '3개 팀에 초대' }));
    await waitFor(() => expect(summary(dialog)).toHaveTextContent('1개 팀에 초대를 보냈어요. 2개 팀은 보내지 못했어요. 인터넷 연결을 확인해 주세요.'));
    expect(sentTeams()).toEqual(['11']);
    expect(toasts()).toBe(0);
  });

  it('T25 다시 받기까지 끊겨도 프로필이 오류 화면으로 바뀌지 않고 창 · 결과가 남는다', async () => {
    const { user, dialog } = await openPick();
    for (const t of [A, B]) await user.click(box(t));
    server.use(http.post('*/__backend/graphql', () => HttpResponse.error()));
    await user.click(within(dialog).getByRole('button', { name: '2개 팀에 초대' }));
    await waitFor(() => expect(summary(dialog)).toHaveTextContent(/^인터넷 연결을 확인해 주세요\.$/));
    await user.click(within(dialog).getAllByRole('button', { name: '닫기' })[1]!);
    expect(screen.getByRole('heading', { level: 1, name: '김철수' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '팀에 초대' })).toHaveFocus();
  });

  it('T26 첫 팀 INVITEE_NOT_FOUND → 나머지 보내지 않음 · 창 닫힘 · 안내 토스트', async () => {
    failures.set('11', () => backendError('INVITEE_NOT_FOUND'));
    const { user, dialog } = await openPick();
    for (const t of [A, B, C]) await user.click(box(t));
    await user.click(within(dialog).getByRole('button', { name: '3개 팀에 초대' }));
    expect(await toast('지금은 초대할 수 없는 회원이에요.')).toBe('info');
    expect(sentTeams()).toEqual(['11']);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('T29 한 차례 뒤 [닫기] · 다시 받은 상태가 와도 창 목록은 그대로 · 닫아도 토스트 없음 · 커서는 첫 대기 줄', async () => {
    failures.set('12', () => backendError('FORBIDDEN'));
    failures.set('13', () => {
      // 그사이 B는 빠지고 C는 이미 초대됨 — 다시 받은 프로필에는 초대할 팀이 없다
      setOptions([pending('14', W), pending('11', A, '911'), pending('13', C)]);
      return backendError('INVITATION_DUPLICATE');
    });
    const { user, dialog } = await openPick();
    expect(within(dialog).getByRole('button', { name: '취소' })).toBeInTheDocument();
    for (const t of [A, B, C]) await user.click(box(t));
    await user.click(within(dialog).getByRole('button', { name: '3개 팀에 초대' }));
    // 창 밖 프로필은 다시 받은 값으로 바뀐다
    await screen.findByText(`초대 대기 중 · ${C}`);
    expect(within(dialog).queryByRole('button', { name: '취소' })).not.toBeInTheDocument();
    expect(within(dialog).getAllByRole('checkbox').map((b) => b.closest('label')!.textContent)).toEqual([
      `${A}초대를 보냈어요.`,
      `${B}이 팀에 초대할 수 없어요.`,
      `${C}이미 초대를 보낸 팀이에요.`,
      `${W} · 초대 대기 중`,
    ]);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(toasts()).toBe(0);
    await waitFor(() => expect(screen.getByText(`초대 대기 중 · ${W}`).closest('li')).toHaveFocus());
  });

  it('T30 결과 줄이 있는 채 체크를 0개로 하고 누름 → 목록 아래 안내가 보이고 결과 줄은 그대로', async () => {
    failures.set('11', () => rateLimited(30));
    const { user, dialog } = await openPick();
    await user.click(box(A));
    await user.click(within(dialog).getByRole('button', { name: '1개 팀에 초대' }));
    await waitFor(() => expect(summary(dialog)).toHaveTextContent(/초대를 너무 자주 보냈어요/));
    await user.click(box(A));
    await user.click(within(dialog).getByRole('button', { name: '초대' }));
    expect(within(dialog).getByRole('group')).toHaveAccessibleDescription('초대할 팀을 골라 주세요.');
    expect(summary(dialog)).toHaveTextContent('초대를 너무 자주 보냈어요. 잠시 뒤에 다시 보내 주세요.');
    expect(sentTeams()).toEqual(['11']);
  });

  it('⑤ 앞 차례에 못 보낸 팀이 있으면 나머지를 다 보내도 창이 열린 채 결과만 바뀐다', async () => {
    failures.set('11', () => backendError('FORBIDDEN'));
    failures.set('12', () => rateLimited(30));
    const { user, dialog } = await openPick();
    for (const t of [A, B]) await user.click(box(t));
    await user.click(within(dialog).getByRole('button', { name: '2개 팀에 초대' }));
    await waitFor(() => expect(summary(dialog)).toHaveTextContent(/초대를 너무 자주 보냈어요/));
    failures.delete('12');
    await user.click(within(dialog).getByRole('button', { name: '1개 팀에 초대' }));
    await waitFor(() => expect(summary(dialog)).toHaveTextContent(/^1개 팀에 초대를 보냈어요\. 1개 팀은 보내지 못했어요\.$/));
    expect(box(B)).toHaveAccessibleDescription('초대를 보냈어요.');
    expect(toasts()).toBe(0);
  });
});
