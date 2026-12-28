import { screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { backend, backendError, rateLimited, type BackendCtx } from '@/test/backend';
import { dropInvitation, findTeam, serveTeams, teamAs, teamWorld, type TeamWorld } from '@/test/fixtures/teams';
import { currentWeek, NO_WARNINGS } from '@/test/fixtures/activity';
import { noticePage, systemNotice } from '@/test/fixtures/home';
import { renderRoute } from '@/test/render';

let world: TeamWorld;
const me = (ctx: BackendCtx) => ctx.viewer!.id;

/** 초대코드로 참가 (team.graphqls joinTeamByCode 규칙: 대소문자 무시) */
function joinByCode(code: unknown, ctx: BackendCtx, blocked: string[] = []) {
  const t = world.teams.find((x) => x.inviteCode === String(code).toUpperCase());
  if (!t) throw backendError('TEAM_CODE_NOT_FOUND');
  if (t.memberIds.includes(me(ctx))) throw backendError('TEAM_ALREADY_JOINED');
  if (blocked.includes(t.id)) throw backendError('TEAM_JOIN_BLOCKED');
  t.memberIds.push(me(ctx));
  return teamAs(world, t.id, ctx);
}

beforeEach(() => {
  world = teamWorld();
  serveTeams(world);
  backend.on('joinTeamByCode', ({ code }, ctx) => joinByCode(code, ctx));
  backend.on('createTeam', ({ input }, ctx) => {
    const i = input as { name: string; isPublic: boolean };
    const t = { id: '9', name: i.name, isPublic: i.isPublic, leaderId: me(ctx), memberIds: [me(ctx)], inviteCode: 'K7QM-3XPA' };
    world.teams.push(t);
    return { inviteCode: t.inviteCode, team: teamAs(world, t.id, ctx) };
  });
  backend.on('acceptTeamInvitation', ({ invitationId }, ctx) => {
    const inv = (world.received[me(ctx)] ?? []).find((i) => i.id === String(invitationId));
    dropInvitation(world, me(ctx), invitationId);
    const t = inv && findTeam(world, inv.teamId);
    if (!t) throw backendError('TEAM_GONE');
    if (t.memberIds.includes(me(ctx))) throw backendError('INVITATION_ALREADY_JOINED');
    t.memberIds.push(me(ctx));
    return teamAs(world, t.id, ctx);
  });
  backend.on('declineTeamInvitation', ({ invitationId }, ctx) => {
    dropInvitation(world, me(ctx), invitationId);
    return true;
  });
});

describe('TM-02 팀 생성', () => {
  it('ACC-TM02-01 이름을 비우고 [팀 만들기] → 인라인 오류 · 21자는 입력이 막힌다', async () => {
    const { user } = renderRoute('/teams/new', { as: 'noteam', bridge: true });
    await user.click(await screen.findByRole('button', { name: '팀 만들기' }));
    expect(await screen.findByText('팀 이름을 입력해 주세요.')).toBeInTheDocument();
    const name = screen.getByRole('textbox', { name: /팀 이름/ });
    expect(name).toHaveFocus();
    await user.type(name, '가'.repeat(21));
    expect(name).toHaveValue('가'.repeat(20));
    expect(screen.queryByText('팀 이름을 입력해 주세요.')).not.toBeInTheDocument();
  });

  it('흐름문구 21 T14: 팀 이름에 보이지 않는 글자만 → "팀 이름을 입력해 주세요." · 요청 없음, 보낼 때는 앞뒤를 지운다', async () => {
    const { user } = renderRoute('/teams/new', { as: 'noteam', bridge: true });
    const name = await screen.findByRole('textbox', { name: /팀 이름/ });
    await user.type(name, '\u200D');
    await user.click(screen.getByRole('button', { name: '팀 만들기' }));
    expect(await screen.findByText('팀 이름을 입력해 주세요.')).toBeInTheDocument();
    expect(backend.calls('createTeam')).toHaveLength(0);
    await user.type(name, '스터디\u00A0');
    await user.click(screen.getByRole('button', { name: '팀 만들기' }));
    await waitFor(() => expect(backend.calls('createTeam')).toHaveLength(1));
    expect(backend.calls('createTeam')[0]?.args).toMatchObject({ input: { name: '스터디' } });
  });

  it('P10 공개 설정: 고르기 전에 무엇이 보이는지 말한다 (흐름문구 45-7)', async () => {
    renderRoute('/teams/new', { as: 'noteam', bridge: true });
    expect(await screen.findByRole('radio', { name: '공개' })).toHaveAccessibleDescription(
      '프로필과 게시글에 팀 이름이 보여요. 회원 누구나 팀 현황판에서 팀원의 인증 상태와 경고 수를 볼 수 있어요.',
    );
    expect(screen.getByRole('radio', { name: '비공개' })).toHaveAccessibleDescription(
      '팀 이름을 숨겨요. 현황판은 팀원과 관리자만 볼 수 있어요. 글은 그대로 전체 공개예요.',
    );
  });

  it('ACC-TM02-02 생성 성공: 초대코드 + 재발급 불가 안내 + [복사](토스트) + [팀 보러 가기] → TM-05', async () => {
    const { user, router } = renderRoute('/teams/new', { as: 'noteam', bridge: true });
    await user.type(await screen.findByRole('textbox', { name: /팀 이름/ }), '스터디 C팀');
    await user.click(screen.getByRole('radio', { name: '비공개' }));
    await user.click(screen.getByRole('button', { name: '팀 만들기' }));

    expect(await screen.findByRole('heading', { name: '팀을 만들었어요.' })).toBeInTheDocument(); // C16 h1 마침표
    const code = screen.getByTestId('invite-code').textContent ?? '';
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(screen.getByText('팀 관리 화면에서 언제든 다시 볼 수 있어요.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '초대코드 복사' }));
    expect(await screen.findByText('복사했어요.')).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(code);

    expect(code).toBe('K7QM-3XPA');
    expect(backend.calls('createTeam')[0]?.args.input).toMatchObject({ name: '스터디 C팀', isPublic: false });
    await user.click(screen.getByRole('link', { name: '팀 보러 가기' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/9'));
    expect(await screen.findByRole('heading', { level: 1, name: '스터디 C팀' })).toBeInTheDocument();
  });
});

describe('TM-02 쓰기 빈도 제한 RATE_LIMITED (흐름문구 35-2 · 35-8 R9 · R11)', () => {
  it('R9 → 안내 "팀을 너무 자주 만들었어요. …", 이름 칸 아래 "팀 이름을 다시 확인해 주세요."가 없다 · 값 그대로 · 버튼이 다시 눌린다', async () => {
    backend.on('createTeam', () => {
      throw rateLimited(3600); // 하루 상한이 없는 쓰기 — r > 60이어도 1분 문구
    });
    const { user } = renderRoute('/teams/new', { as: 'noteam', bridge: true });
    const name = await screen.findByRole('textbox', { name: /팀 이름/ });
    await user.type(name, '스터디 D팀');
    await user.type(screen.getByRole('textbox', { name: /팀 설명/ }), '설명');
    await user.click(screen.getByRole('radio', { name: '비공개' }));
    const submit = screen.getByRole('button', { name: '팀 만들기' });
    await user.click(submit);
    const toast = await screen.findByText('팀을 너무 자주 만들었어요. 잠시 뒤에 다시 만들어 주세요.', { selector: '[data-tone] > span' });
    expect(toast.parentElement).toHaveAttribute('data-tone', 'info');
    expect(screen.queryByText('팀 이름을 다시 확인해 주세요.')).not.toBeInTheDocument();
    expect(name).not.toHaveAttribute('aria-invalid', 'true');
    expect(name).toHaveValue('스터디 D팀');
    expect(screen.getByRole('textbox', { name: /팀 설명/ })).toHaveValue('설명');
    expect(screen.getByRole('radio', { name: '비공개' })).toBeChecked();
    expect(screen.queryByRole('heading', { name: '팀을 만들었어요.' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: '팀 만들기' })).toBeEnabled());
    expect(backend.calls('createTeam')).toHaveLength(1);
  });
});

describe('TM-03 팀 참가', () => {
  async function submitCode(code: string, as: 'plain' | 'noteam' = 'noteam') {
    const r = renderRoute('/teams/join', { as, bridge: true });
    await r.user.type(await screen.findByRole('textbox', { name: '초대코드' }), code);
    await r.user.click(screen.getByRole('button', { name: '팀 참가' }));
    return r;
  }

  it('ACC-TM03-01 없는 코드(E-10): 인라인 오류, 화면 이동 없음', async () => {
    const { router } = await submitCode('NOPE-0000');
    expect(await screen.findByText('그런 초대코드가 없어요. 다시 확인해 주세요.')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/teams/join');
  });

  it('ACC-TM03-01 이미 속한 팀(E-11): "이미 참가한 팀이에요." + [팀 보러 가기]', async () => {
    await submitCode('jd7k-q2ma', 'plain');
    expect(await screen.findByText('이미 참가한 팀이에요.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '팀 보러 가기' })).toHaveAttribute('href', '/teams');
  });

  it('ACC-TM03-01 추방 차단(E-12): 이유 · 남은 기간 없이 안내', async () => {
    backend.on('joinTeamByCode', ({ code }, ctx) => joinByCode(code, ctx, ['3']));
    await submitCode('WB3N-7KQX');
    expect(await screen.findByText('이 팀에는 참가할 수 없어요. 팀장에게 문의해 주세요.')).toBeInTheDocument();
    expect(screen.queryByText(/2027|추방/)).not.toBeInTheDocument();
  });

  it('형식이 틀린 코드는 보내지 않고 인라인 안내', async () => {
    await submitCode('가나');
    expect(await screen.findByText('초대코드는 영문, 숫자, -로 되어 있어요.')).toBeInTheDocument();
  });

  it('ACC-TM03-02 성공: /teams/:id로 이동 + 토스트 "팀에 참가했어요."', async () => {
    const { router } = await submitCode('wb3n-7kqx');
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/3'));
    expect(await screen.findByText('팀에 참가했어요.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1, name: '웹 프로젝트 B팀' })).toBeInTheDocument();
  });

  it('④ 37-9 K6: 묻는 문장 + 테두리 sm 버튼 모양 [받은 초대 보기] → TM-04', async () => {
    renderRoute('/teams/join', { as: 'noteam', bridge: true });
    const link = await screen.findByRole('link', { name: '받은 초대 보기' });
    expect(link).toHaveAttribute('href', '/teams/invitations');
    expect(link).toHaveClass('btn', 'outline', 'sm');
    expect(link).not.toHaveAttribute('aria-label');
    expect(link.previousElementSibling).toHaveTextContent(/^초대코드 대신 아이디로 초대받았나요\?$/);
  });
});

describe('TM-04 받은 초대', () => {
  async function openDrawerBadge(user: ReturnType<typeof renderRoute>['user']) {
    await user.click(screen.getByRole('button', { name: '전체 메뉴 열기' }));
    const drawer = await screen.findByRole('dialog', { name: '전체 메뉴' });
    // 이름은 메뉴 이름 "받은 초대" 그대로, 배지 숫자는 설명으로 읽는다 (흐름문구 18절 M9-2 ②)
    const link = within(drawer).getByRole('link', { name: '받은 초대' });
    const descId = link.getAttribute('aria-describedby');
    const description = descId ? (document.getElementById(descId)?.textContent ?? '') : '';
    await user.click(within(drawer).getByRole('button', { name: '메뉴 닫기' }));
    return description;
  }

  it('ACC-TM04-01 카드 2장: 팀 이름(비공개도 실명) · "{팀장} 님이 초대했어요" · 받은 날짜', async () => {
    renderRoute('/teams/invitations', { bridge: true });
    const list = await screen.findByRole('list', { name: '받은 초대' });
    const cards = within(list).getAllByRole('listitem');
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveTextContent('클라우드 인프라 스터디');
    expect(cards[0]).toHaveTextContent('문지아 님이 초대했어요');
    expect(cards[0]).toHaveTextContent('9/30');
    expect(cards[1]).toHaveTextContent('웹 프로젝트 B팀');
  });

  // Q-20 · 흐름문구 25-3 ①: 글자는 그대로, 값은 실제로 보낸 사람(서버 invitedBy). '(관리자)' 꼬리표 없음
  it('T9 관리자가 보낸 초대는 그 관리자 닉네임으로 "… 님이 초대했어요" (지금 팀장 이름이 아니다)', async () => {
    world.received['2'] = [{ id: '61', teamId: '6', teamName: '클라우드 인프라 스터디', inviterId: '7', invitedById: '1', createdAt: '2026-09-30T18:00:00+09:00' }];
    renderRoute('/teams/invitations', { as: 'plain', bridge: true });
    const list = await screen.findByRole('list', { name: '받은 초대' });
    const [card] = within(list).getAllByRole('listitem');
    expect(card).toHaveTextContent('한동관 님이 초대했어요');
    expect(card).not.toHaveTextContent('문지아');
    expect(card).not.toHaveTextContent('관리자');
  });

  it('ACC-TM04-02 [수락] → 확인 없이 참가 · TM-05로 · 토스트 · 드로어 받은 초대 배지 2 → 1', async () => {
    const { user, router } = renderRoute('/teams/invitations', { bridge: true });
    await screen.findByRole('list', { name: '받은 초대' });
    expect(await openDrawerBadge(user)).toBe('받은 초대 2건');

    await user.click(screen.getByRole('button', { name: '웹 프로젝트 B팀 초대 수락' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/teams/3'));
    expect(await screen.findByText('팀에 참가했어요.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1, name: '웹 프로젝트 B팀' })).toBeInTheDocument();
    expect(await openDrawerBadge(user)).toBe('받은 초대 1건');
  });

  it('ACC-TM04-03 [거절] → 확인 없이 카드 제거 + 토스트 "거절했어요."', async () => {
    const { user } = renderRoute('/teams/invitations', { bridge: true });
    await user.click(await screen.findByRole('button', { name: '클라우드 인프라 스터디 초대 거절' }));
    expect(await screen.findByText('거절했어요.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('클라우드 인프라 스터디')).not.toBeInTheDocument());
    expect(screen.getByText('웹 프로젝트 B팀')).toBeInTheDocument();
  });

  it('버튼 로딩(2026-12-08): 처리 중에는 누른 카드의 [거절]만 aria-busy · 다른 버튼은 disabled · 읽기 이름 그대로', async () => {
    let release: () => void = () => {};
    backend.on('declineTeamInvitation', async ({ invitationId }, ctx) => {
      await new Promise<void>((r) => (release = r));
      dropInvitation(world, me(ctx), invitationId);
      return true;
    });
    const { user } = renderRoute('/teams/invitations', { bridge: true });
    await user.click(await screen.findByRole('button', { name: '클라우드 인프라 스터디 초대 거절' }));
    const pressed = screen.getByRole('button', { name: '클라우드 인프라 스터디 초대 거절' });
    await waitFor(() => expect(pressed).toHaveAttribute('aria-busy', 'true'));
    expect(pressed).toHaveAttribute('aria-disabled', 'true');
    for (const name of ['클라우드 인프라 스터디 초대 수락', '웹 프로젝트 B팀 초대 수락', '웹 프로젝트 B팀 초대 거절']) {
      const other = screen.getByRole('button', { name });
      expect(other).toBeDisabled();
      expect(other).not.toHaveAttribute('aria-busy');
    }
    release();
    expect(await screen.findByText('거절했어요.')).toBeInTheDocument();
  });

  it('ACC-TM04-04 수락 순간 팀이 삭제됨(E-18) → "없어진 팀이에요." + 카드 사라짐', async () => {
    const { user } = renderRoute('/teams/invitations', { bridge: true });
    await screen.findByRole('list', { name: '받은 초대' });
    world.teams = world.teams.filter((t) => t.id !== '6');
    await user.click(screen.getByRole('button', { name: '클라우드 인프라 스터디 초대 수락' }));
    expect(await screen.findByText('없어진 팀이에요.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('클라우드 인프라 스터디')).not.toBeInTheDocument());
  });

  it('ACC-TM04-04 이미 다른 경로로 참가함(E-17) → "이미 참가한 팀이에요. 초대는 정리했어요."', async () => {
    findTeam(world, '3')?.memberIds.push('1');
    const { user } = renderRoute('/teams/invitations', { bridge: true });
    await user.click(await screen.findByRole('button', { name: '웹 프로젝트 B팀 초대 수락' }));
    expect(await screen.findByText('이미 참가한 팀이에요. 초대는 정리했어요.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('웹 프로젝트 B팀')).not.toBeInTheDocument());
  });

  it('ACC-TM04-05 받은 초대 0건 → "받은 초대가 없어요."', async () => {
    renderRoute('/teams/invitations', { as: 'plain', bridge: true });
    expect(await screen.findByText('받은 초대가 없어요.')).toBeInTheDocument();
  });
});

// Q-04 T14 (디자인_흐름문구 19-5 D 막기): 팀이 없던 주의 옛 myWeek(NO_TEAM)가 캐시에 남지 않게, 팀이 생기는 세 뮤테이션 뒤 myWeek를 지운다
describe('Q-04 T14 팀이 생긴 뒤 홈은 이번 주를 서버에서 다시 받는다', () => {
  /** 이번 주 inTeam = 지금 world에서 소속 팀이 있는가 (이 테스트 안에서는 '그 주에 하루라도 소속'과 같다) */
  beforeEach(() => {
    backend
      .on('myWeeklyActivity', (_a, ctx) => {
        const inTeam = world.teams.some((t) => t.memberIds.includes(me(ctx)));
        return currentWeek(inTeam ? {} : { inTeam: false, passExpected: null });
      })
      .on('myWarningSummary', NO_WARNINGS)
      .on('notices', noticePage())
      .on('systemNotice', systemNotice);
  });

  /** 홈(C)을 한 번 그려 캐시에 옛 myWeek를 넣고, 팀을 얻은 뒤 홈으로 돌아온다 */
  async function homeAfter(gainTeam: (r: ReturnType<typeof renderRoute>) => Promise<void>) {
    const r = renderRoute('/', { as: 'noteam', bridge: true });
    expect(await screen.findByText('팀과 함께 잔디를 심어 보세요')).toBeInTheDocument();
    expect(backend.calls('myWeeklyActivity')).toHaveLength(1);
    await gainTeam(r);
    await r.router.navigate('/');
    // 옛 myWeek가 지워졌으면 캐시로 바로 그리지 않고 서버에서 다시 받는다 (뼈대 먼저)
    expect(screen.queryByRole('region', { name: '이번 주 진행' })).not.toBeInTheDocument();
    expect(await screen.findByRole('region', { name: '이번 주 진행' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '서연님, 이번 주도 잔디 심어볼까요' })).toBeInTheDocument();
    expect(backend.calls('myWeeklyActivity')).toHaveLength(2);
    expect(screen.queryByText('팀과 함께 잔디를 심어 보세요')).not.toBeInTheDocument();
    expect(screen.queryByText('지금 소속된 팀이 없어요')).not.toBeInTheDocument();
  }

  it('팀 참가 뒤', async () => {
    await homeAfter(async ({ user, router }) => {
      await router.navigate('/teams/join');
      await user.type(await screen.findByRole('textbox', { name: '초대코드' }), 'WB3N-7KQX');
      await user.click(screen.getByRole('button', { name: '팀 참가' }));
      await waitFor(() => expect(router.state.location.pathname).toBe('/teams/3'));
    });
  });

  it('팀 만들기 뒤', async () => {
    await homeAfter(async ({ user, router }) => {
      await router.navigate('/teams/new');
      await user.type(await screen.findByRole('textbox', { name: /팀 이름/ }), '스터디 C팀');
      await user.click(screen.getByRole('button', { name: '팀 만들기' }));
      expect(await screen.findByRole('heading', { name: '팀을 만들었어요.' })).toBeInTheDocument();
    });
  });

  it('초대 수락 뒤', async () => {
    world.received['5'] = [{ id: '51', teamId: '3', teamName: '웹 프로젝트 B팀', inviterId: '8', createdAt: '2026-09-29T11:00:00+09:00' }];
    await homeAfter(async ({ user, router }) => {
      await router.navigate('/teams/invitations');
      await user.click(await screen.findByRole('button', { name: '웹 프로젝트 B팀 초대 수락' }));
      await waitFor(() => expect(router.state.location.pathname).toBe('/teams/3'));
    });
  });
});
