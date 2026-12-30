/** 팀 이미지 (TM-02 · TM-06 · TM-05 · TM-01 · PR-01, 흐름문구 47-9) */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpResponse } from 'msw';
import { tokenStore } from '@/shared/api/tokenStore';
import { backend, backendError, rateLimited, type Resolver } from '@/test/backend';
import { installHome } from '@/test/fixtures/home';
import { findTeam, serveTeams, teamAs, teamWorld, type TeamFx, type TeamWorld } from '@/test/fixtures/teams';
import { installProfiles, profiles, profileTeam } from '@/test/fixtures/profile';
import { testTokenFor, type PersonaKey } from '@/test/personas';
import { renderRoute } from '@/test/render';
import { installImageCodec, installStorage, STORAGE, type ImageCodec } from '@/test/teamImage';

const OLD = 'https://api.test/team-images/old';
const NEW = 'https://api.test/team-images/new';
const HINT = 'png · jpg · webp 이미지를 올릴 수 있어요. 가운데만 네모로 잘려 보여요.';

/** 미리 보기 주소 — 고른 그림을 그대로 보인다 */
const PREVIEW = /^data:image\/(png|jpeg);base64,/;

let world: TeamWorld;
let codec: ImageCodec;
let storage: ReturnType<typeof installStorage>;
let uploads: number;
const team = (id: unknown = '1'): TeamFx => findTeam(world, id)!;

const uploadTarget: Resolver = ({ contentType }) => {
  uploads += 1;
  return {
    uploadId: `u${uploads}`,
    uploadUrl: `${STORAGE}/team/1/${uploads}?X-Amz-Signature=s`,
    requiredHeaders: [
      { name: 'content-type', value: contentType },
      { name: 'if-none-match', value: '*' },
    ],
    expiresAt: '2026-10-01T10:05:00+09:00',
  };
};
const confirmImage: Resolver = ({ teamId }, ctx) => {
  team(teamId).imageUrl = NEW;
  return teamAs(world, teamId, ctx);
};

beforeEach(() => {
  installHome();
  world = teamWorld();
  serveTeams(world);
  codec = installImageCodec();
  storage = installStorage();
  uploads = 0;
  backend
    .on('createTeamImageUpload', uploadTarget)
    .on('setTeamImage', confirmImage)
    .on('createTeam', ({ input }, ctx) => {
      const { name, isPublic } = input as { name: string; isPublic: boolean };
      const id = ctx.viewer!.id;
      world.teams.push({ id: '9', name, isPublic, leaderId: id, memberIds: [id], inviteCode: 'K7QM-3XPA' });
      return { inviteCode: 'K7QM-3XPA', team: teamAs(world, '9', ctx) };
    })
    .on('updateTeam', ({ teamId, input }, ctx) => {
      Object.assign(team(teamId), input);
      return teamAs(world, teamId, ctx);
    })
    .on('removeTeamImage', ({ teamId }, ctx) => {
      team(teamId).imageUrl = null;
      return teamAs(world, teamId, ctx);
    });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const shown = (box: HTMLElement) => box.querySelector('img')?.getAttribute('src') ?? null;
/** 내 팀 화면(TM-01)의 카드 한 장. 팀 이름 링크가 카드를 덮고, 카드 상자는 링크가 아니다 (시각규격 37절 2항) */
const teamCard = async (name: string) => (await screen.findByRole('link', { name })).closest('li') as HTMLElement;
const picture = (name = '로고.png', type = 'image/png') => new File(['x'], name, { type });
const field = () => screen.getByRole('group', { name: /^팀 이미지/ });
const fileInput = () => field().querySelector<HTMLInputElement>('input[type="file"]')!;
/** 기기의 파일 고르기에서 고른다. accept는 '모든 파일'로 넘을 수 있어 막지 않는다 */
const pick = (file = picture()) => fireEvent.change(fileInput(), { target: { files: [file] } });
/** 골라서 미리 보기까지 */
const picked = async (file?: File) => {
  pick(file);
  await waitFor(() => expect(shown(field())).toMatch(PREVIEW));
};
const hint = () => within(field()).getByRole('status').textContent;
const imageButtons = () => within(field()).getAllByRole('button').map((b) => b.textContent);
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const nameField = () => screen.getByRole('textbox', { name: /팀 이름/ });
const toast = (text: string) => screen.findByText(text, { selector: '[data-tone] > span' });
const toastTone = async (text: string) => (await toast(text)).parentElement?.getAttribute('data-tone');
const toasts = () => screen.queryAllByText(/./, { selector: '[data-tone] > span' }).length;
/** 안내 상자(InfoBox)의 글과 색 */
const notice = () => {
  const box = screen.getAllByRole('status').find((el) => el.hasAttribute('data-tone'));
  return box ? { tone: box.getAttribute('data-tone'), text: box.firstElementChild!.nextElementSibling!.textContent } : null;
};
const called = (...fields: string[]) => fields.map((f) => backend.calls(f).length);
const steps = () => called('createTeamImageUpload', 'setTeamImage');
const settle = (ms = 200) => act(() => new Promise((r) => setTimeout(r, ms)));
/** 저장소 PUT을 붙잡아 둔다. 돌려준 함수로 답한다 */
const holdStorage = () => {
  let finish = (_status: number) => {};
  storage.answer = () => new Promise((r) => (finish = (status) => r(new HttpResponse(null, { status }))));
  return (status = 200) => finish(status);
};
const fail = (field: string, error: () => Error) =>
  backend.on(field, () => {
    throw error();
  });

const HEADING = '팀 이름 · 설명 · 이미지';
const section = async () => (await screen.findByRole('heading', { name: HEADING })).closest('section') as HTMLElement;
const editButton = () => screen.findByRole('button', { name: `수정: ${HEADING}` });
const manage = async (as: PersonaKey = 'member', id = '1') => {
  const view = renderRoute(`/teams/${id}/manage`, { as });
  await view.user.click(await editButton());
  return view;
};
const create = async (name = '스터디 C팀') => {
  const view = renderRoute('/teams/new', { as: 'noteam' });
  const box = await screen.findByRole('textbox', { name: /팀 이름/ });
  if (name) await view.user.type(box, name);
  return view;
};

describe('팀 이미지 칸 (TM-02 · TM-06)', () => {
  it('TI1 고르면 서버도 저장소도 부르지 않고 미리 보인다. [빼기] → 첫 글자, 커서는 첫 버튼', async () => {
    const { user } = await create();
    await user.tab();
    expect(hint()).toBe(HINT);
    expect(imageButtons()).toEqual(['이미지 고르기']);
    expect(fileInput()).toHaveAttribute('accept', 'image/png,image/jpeg,image/webp');
    await user.click(button('이미지 고르기'));
    await picked();
    expect(hint()).toBe('팀을 만들면 올라가요.');
    expect(imageButtons()).toEqual(['이미지 바꾸기', '빼기']);
    expect(button('이미지 바꾸기')).toHaveFocus();
    await user.click(button('고른 이미지 빼기'));
    expect(shown(field())).toBeNull();
    expect(field().querySelector('.s72')).toHaveTextContent(/^스$/);
    expect(hint()).toBe(HINT);
    expect(button('이미지 고르기')).toHaveFocus();
    expect(steps()).toEqual([0, 0]);
    expect(storage.puts).toHaveLength(0);
  });

  it('TI13 TM-02 첫 글자는 이름 칸을 벗어날 때 바뀌고, 이름이 비면 점선 칸이다', async () => {
    const { user } = await create('가나');
    const initial = () => field().querySelector('.s72')?.textContent ?? null;
    expect(initial()).toBeNull();
    expect(field().querySelector('.slot')).toBeInTheDocument();
    await user.tab();
    expect(initial()).toBe('가');
    await user.clear(nameField());
    expect(initial()).toBeNull();
    await user.type(nameField(), '다라');
    expect(initial()).toBeNull();
    await user.tab();
    expect(initial()).toBe('다');
  });

  it('TI13 TM-06 첫 글자도 이름 칸을 벗어날 때 바뀐다. 비우면 지금 이름의 글자다', async () => {
    const { user } = await manage();
    const initial = () => field().querySelector('.s72')?.textContent;
    await user.clear(nameField());
    await user.type(nameField(), '다라');
    expect(initial()).toBe('사');
    await user.tab();
    expect(initial()).toBe('다');
    await user.clear(nameField());
    await user.tab();
    expect(initial()).toBe('사');
  });

  it('버튼은 기기의 파일 고르기를 열고 폼을 보내지 않는다. 고르지 않고 닫으면 고른 것이 그대로다', async () => {
    const { user } = await create();
    const click = vi.spyOn(fileInput(), 'click');
    await user.click(button('이미지 고르기'));
    expect(click).toHaveBeenCalledTimes(1);
    fireEvent.change(fileInput(), { target: { files: [] } });
    expect(imageButtons()).toEqual(['이미지 고르기']);
    await picked();
    fireEvent.change(fileInput(), { target: { files: [] } });
    expect(imageButtons()).toEqual(['이미지 바꾸기', '빼기']);
    expect(toasts()).toBe(0);
    expect(called('createTeam')).toEqual([0]);
  });

  it.each([
    ['움직임.gif', 'image/gif'],
    ['로고.svg', 'image/svg+xml'],
    ['사진.heic', 'image/heic'],
    ['모름.heic', ''],
  ])('TI10 · G7 %s → 형식 안내, 앞에 고른 이미지는 그대로', async (name, type) => {
    await create();
    await picked();
    const before = shown(field());
    pick(picture(name, type));
    expect(await toastTone('png · jpg · webp 이미지만 올릴 수 있어요.')).toBe('error');
    expect(shown(field())).toBe(before);
    expect(imageButtons()).toEqual(['이미지 바꾸기', '빼기']);
  });

  it('열지 못하는 파일 → 안내, 앞에 고른 이미지는 그대로. 같은 파일을 다시 골라도 된다', async () => {
    const { user } = await create();
    const file = picture();
    await user.upload(fileInput(), file);
    await waitFor(() => expect(shown(field())).toMatch(PREVIEW));
    expect(fileInput().value).toBe('');
    codec.opens = false;
    await user.upload(fileInput(), file);
    expect(await toastTone('이미지를 열지 못했어요. 다른 이미지를 골라 주세요.')).toBe('error');
    expect(shown(field())).toMatch(PREVIEW);
    expect(hint()).toBe('팀을 만들면 올라가요.');
    expect(button('이미지 바꾸기')).not.toHaveAttribute('aria-disabled');
  });

  it('여는 중: 앞의 그림 그대로 · 버튼이 잠긴다 · 그동안 [팀 만들기]를 눌러도 이미지 없이 만들지 않는다', async () => {
    const { user } = await create();
    await picked();
    let open = () => {};
    const slow = new Promise<void>((r) => (open = r));
    const real = globalThis.createImageBitmap;
    vi.stubGlobal('createImageBitmap', async (f: File) => slow.then(() => real(f)));
    pick();
    expect(hint()).toBe('이미지를 여는 중이에요.');
    expect(shown(field())).toMatch(PREVIEW);
    expect(button('이미지 바꾸기')).toHaveAttribute('aria-disabled', 'true');
    expect(button('고른 이미지 빼기')).toBeDisabled();
    await user.click(button('팀 만들기'));
    await user.type(nameField(), '{Enter}');
    expect(called('createTeam')).toEqual([0]);
    open();
    await waitFor(() => expect(hint()).toBe('팀을 만들면 올라가요.'));
    await user.click(button('팀 만들기'));
    await waitFor(() => expect(steps()).toEqual([1, 1]));
  });
});

const AGAIN = '이미지는 올리지 못했어요. 팀 관리에서 다시 올려 주세요.';
const UNCONFIRMED = '이미지가 올라갔는지는 확인하지 못했어요. 팀 관리에서 확인해 주세요.';

describe('TM-02 팀 만들기 — 이미지', () => {
  const submit = async (user: Awaited<ReturnType<typeof create>>['user']) => {
    await user.click(button('팀 만들기'));
    return screen.findByRole('heading', { level: 1, name: '팀을 만들었어요.' });
  };

  it('TI2 팀을 한 번 만들고 완료 화면에서 세 걸음을 차례로 부른다. 받은 헤더를 그대로 싣는다', async () => {
    const finish = holdStorage();
    const { user } = await create();
    await picked(picture('사진.jpg', 'image/jpeg'));
    const h1 = await submit(user);
    expect(h1.closest('[tabindex="-1"]')).toHaveFocus();
    expect(notice()).toEqual({ tone: 'mute', text: '팀 이미지를 올리는 중이에요.' });
    expect(screen.getByTestId('invite-code')).toHaveTextContent('K7QM-3XPA');
    expect(shown(h1.closest('.head') as HTMLElement)).toMatch(PREVIEW);
    await waitFor(() => expect(storage.puts).toHaveLength(1));
    expect(steps()).toEqual([1, 0]);
    finish();
    await waitFor(() => expect(notice()).toEqual({ tone: 'ok', text: '팀 이미지를 올렸어요.' }));
    expect(backend.calls('createTeamImageUpload').map((c) => c.args)).toEqual([{ teamId: '9', contentType: 'image/jpeg', size: 1000 }]);
    expect(storage.puts[0]).toMatchObject({ url: `PUT ${STORAGE}/team/1/1?X-Amz-Signature=s`, credentials: 'omit' });
    expect(storage.puts[0]?.headers).toMatchObject({ 'content-type': 'image/jpeg', 'if-none-match': '*' });
    expect(storage.puts[0]?.headers).not.toHaveProperty('authorization');
    expect(backend.calls('setTeamImage').map((c) => c.args)).toEqual([{ teamId: '9', uploadId: 'u1' }]);
    expect(called('createTeam')).toEqual([1]);
    expect(toasts()).toBe(0);
    expect(screen.queryByRole('link', { name: '팀 관리로 가기' })).not.toBeInTheDocument();
  });

  it('이미지를 고르지 않았으면 표시도 상자도 없고 이미지를 부르지 않는다', async () => {
    const { user } = await create();
    const h1 = await submit(user);
    expect(notice()).toBeNull();
    expect((h1.closest('.head') as HTMLElement).querySelector('.s56')).toBeNull();
    expect(steps()).toEqual([0, 0]);
  });

  it.each([
    ['createTeamImageUpload', () => backendError('TEAM_IMAGE_INVALID'), '이미지는 올리지 못했어요. 팀 관리에서 다른 이미지를 올려 주세요.'],
    ['createTeamImageUpload', () => backendError('TEAM_IMAGE_UNAVAILABLE'), '이미지는 올리지 못했어요. 조금 뒤에 팀 관리에서 다시 올려 주세요.'],
    ['createTeamImageUpload', () => rateLimited(37), '이미지는 올리지 못했어요. 잠시 뒤에 팀 관리에서 다시 올려 주세요.'],
    ['createTeamImageUpload', () => rateLimited(3600), '이미지는 올리지 못했어요. 내일 팀 관리에서 다시 올려 주세요.'],
    ['createTeamImageUpload', () => backendError('FORBIDDEN'), AGAIN],
    ['createTeamImageUpload', () => backendError('INTERNAL_ERROR'), AGAIN],
    ['storage', null, AGAIN],
    ['setTeamImage', () => backendError('TEAM_IMAGE_UPLOAD_EXPIRED'), AGAIN],
    ['setTeamImage', () => backendError('TEAM_IMAGE_UNAVAILABLE'), '이미지는 올리지 못했어요. 조금 뒤에 팀 관리에서 다시 올려 주세요.'],
    // TI11 답만 못 받았다 — 이미 올라가 있을 수 있다
    ['setTeamImage', () => backendError('INTERNAL_ERROR'), UNCONFIRMED],
    ['setTeamImage', 'offline', UNCONFIRMED],
  ] as const)('TI3 · TI11 %s 실패 %#: 팀은 한 번만 만들고, 초대코드와 까닭과 [팀 관리로 가기]가 보인다', async (at, error, text) => {
    if (error === 'offline') backend.on(at, () => Promise.reject(new TypeError('Failed to fetch')));
    else if (error) fail(at, error);
    else storage.answer = () => new HttpResponse(null, { status: 403 });
    const { user, router } = await create();
    await picked();
    const h1 = await submit(user);
    await waitFor(() => expect(notice()).toEqual({ tone: 'warn', text: `팀은 만들었어요. ${text}` }));
    expect(screen.getByTestId('invite-code')).toHaveTextContent('K7QM-3XPA');
    const head = h1.closest('.head') as HTMLElement;
    expect(shown(head)).toBeNull();
    expect(head.querySelector('.s56')).toHaveTextContent(/^스$/);
    await settle();
    expect(called('createTeam')).toEqual([1]);
    expect(steps()).toEqual(at === 'setTeamImage' ? [1, 1] : [1, 0]);
    expect(storage.puts).toHaveLength(at === 'createTeamImageUpload' ? 0 : 1);
    expect(toasts()).toBe(0);
    await user.click(screen.getByRole('link', { name: '팀 관리로 가기' }));
    expect(router.state.location.pathname).toBe('/teams/9/manage');
  });

  it('TI4 팀 만들기가 실패하면 이미지를 보내지 않는다. 칸과 고른 이미지가 남고, 다시 누르면 이어진다', async () => {
    fail('createTeam', () => backendError('INTERNAL_ERROR'));
    const { user } = await create();
    await picked();
    await user.click(button('팀 만들기'));
    await toast('잠시 문제가 생겼어요. 조금 뒤에 다시 시도해 주세요.');
    expect(steps()).toEqual([0, 0]);
    expect(nameField()).toHaveValue('스터디 C팀');
    expect(shown(field())).toMatch(PREVIEW);
    expect(hint()).toBe('팀을 만들면 올라가요.');
    expect(button('고른 이미지 빼기')).toBeEnabled();
  });

  it('팀은 생겼는데 뒤따르는 세션 조회만 실패해도 완료 화면으로 간다 — 다시 눌러 팀이 둘이 되지 않게', async () => {
    const { user } = await create();
    await picked();
    fail('me', () => backendError('INTERNAL_ERROR'));
    await submit(user);
    await waitFor(() => expect(notice()?.text).toBe('팀 이미지를 올렸어요.'));
    expect(called('createTeam')).toEqual([1]);
    expect(toasts()).toBe(0);
  });

  it.each([
    [200, 'success', '팀 이미지를 올렸어요.'],
    [403, 'error', `팀은 만들었어요. ${AGAIN}`],
  ])('올리는 중에 다른 화면으로 가도 이어지고, 결과(%i)를 토스트로 알린다', async (status, tone, text) => {
    const finish = holdStorage();
    const { user, router } = await create();
    await picked();
    await submit(user);
    await waitFor(() => expect(storage.puts).toHaveLength(1));
    await user.click(screen.getByRole('link', { name: '팀 보러 가기' }));
    await screen.findByRole('heading', { level: 1, name: '스터디 C팀' });
    expect(toasts()).toBe(0);
    finish(status);
    expect(await toastTone(text)).toBe(tone);
    expect(router.state.location.pathname).toBe('/teams/9');
    expect(called('createTeam')).toEqual([1]);
  });

  it.each([
    ['다른 탭에서 다른 회원으로 로그인', () => tokenStore.set(testTokenFor('plain', 2)), 200],
    ['로그아웃', () => tokenStore.clear(), 200],
  ])('올리는 중 %s → 확정되지 않고, 이미지 이야기를 하지 않는다', async (_n, change, status) => {
    storage.answer = () => {
      change();
      return new HttpResponse(null, { status });
    };
    const { user } = await create();
    await picked();
    await user.click(button('팀 만들기'));
    await waitFor(() => expect(storage.puts).toHaveLength(1));
    await settle();
    expect(steps()).toEqual([1, 0]);
    expect(screen.queryByText(/팀 이미지를 올렸어요|이미지는 올리지|확인하지 못했어요/)).not.toBeInTheDocument();
  });

  it('회원이 바뀐 뒤에 온 실패를 새 회원에게 말하지 않는다', async () => {
    const finish = holdStorage();
    const { user, router } = await create();
    await picked();
    await submit(user);
    await waitFor(() => expect(storage.puts).toHaveLength(1));
    tokenStore.set(testTokenFor('plain', 2));
    await act(() => router.navigate('/teams'));
    await toast('다른 탭에서 로그인한 계정으로 바꿨어요.');
    finish(403);
    await settle();
    expect(screen.queryByText(/이미지는 올리지/)).not.toBeInTheDocument();
    expect(steps()).toEqual([1, 0]);
  });

  it('이미지만 골라도 쓴 것이다: 다른 탭에서 로그아웃한 것을 알아도 화면에 남고, 버튼을 누르면 만료 토스트 (43-14 ①)', async () => {
    const { user, router } = await create('');
    await picked();
    tokenStore.clear();
    // 다른 탭에 갔다가 돌아온다 — 그때 로그아웃한 것을 안다
    vi.setSystemTime(Date.now() + 10_000);
    const visibility = vi.spyOn(document, 'visibilityState', 'get');
    for (const state of ['hidden', 'visible'] as const) {
      visibility.mockReturnValue(state);
      await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    }
    await settle();
    expect(router.state.location.pathname).toBe('/teams/new');
    expect(shown(field())).toMatch(PREVIEW);
    await user.type(nameField(), '팀');
    await user.click(button('팀 만들기'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    await toast('로그인이 만료됐어요. 다시 로그인해 주세요.');
    expect(called('createTeam', 'createTeamImageUpload')).toEqual([0, 0]);
  });
});

describe('TM-06 팀 관리 — 이미지', () => {
  const save = () => button('저장');
  const SAVED = '이름 · 설명은 저장했어요. ';

  it.each(['member', 'plain'] as const)('TI5 · G5 이미지 구역이 따로 없다. 평소에는 표시만, 버튼은 [수정] 뒤에 (%s)', async (as) => {
    if (as === 'plain') team().leaderId = '2';
    const { user } = renderRoute('/teams/1/manage', { as });
    const box = await section();
    expect(screen.queryByRole('heading', { name: '팀 이미지' })).not.toBeInTheDocument();
    expect(box.querySelector('.s72')).toHaveTextContent(/^사$/);
    expect(within(box).getAllByRole('button')).toHaveLength(1);
    await user.click(await editButton());
    expect(imageButtons()).toEqual(['이미지 고르기']);
    expect(hint()).toBe(HINT);
    await picked();
    expect(hint()).toBe('[저장]을 누르면 올라가요.');
    expect(imageButtons()).toEqual(['이미지 바꾸기', '빼기']);
  });

  it('TI5 이미지만 바꿔 [저장] → 이름은 보내지 않고 "저장했어요." 하나, 새 이미지, 커서는 [수정]', async () => {
    team().imageUrl = OLD;
    const { user } = await manage();
    expect(shown(field())).toBe(OLD);
    expect(imageButtons()).toEqual(['이미지 바꾸기', '지우기']);
    await picked();
    expect(hint()).toBe('[저장]을 누르면 바뀌어요.');
    expect(button('팀 이미지 되돌리기')).toHaveTextContent('되돌리기');
    await user.click(save());
    expect(await toastTone('저장했어요.')).toBe('success');
    expect(toasts()).toBe(1);
    expect(called('updateTeam')).toEqual([0]);
    expect(steps()).toEqual([1, 1]);
    expect(shown(await section())).toBe(NEW);
    expect(await editButton()).toHaveFocus();
  });

  it('이름과 이미지를 함께 바꾸면 이름이 먼저다. 올리는 동안 모두 잠그고 "올리는 중이에요."', async () => {
    team().imageUrl = OLD;
    const finish = holdStorage();
    const { user } = await manage();
    await user.type(nameField(), '!');
    await picked();
    await user.click(save());
    await waitFor(() => expect(storage.puts).toHaveLength(1));
    expect(backend.calls().map((c) => c.field).filter((f) => f === 'updateTeam' || f === 'createTeamImageUpload')).toEqual(['updateTeam', 'createTeamImageUpload']);
    expect(hint()).toBe('올리는 중이에요.');
    expect(shown(field())).toMatch(PREVIEW);
    for (const name of ['이미지 바꾸기', '팀 이미지 되돌리기', '취소']) expect(button(name)).toBeDisabled();
    expect(nameField()).toHaveAttribute('readonly');
    expect(save()).toHaveAttribute('aria-disabled', 'true');
    await user.click(save());
    finish();
    await toast('저장했어요.');
    expect(called('updateTeam')).toEqual([1]);
    expect(steps()).toEqual([1, 1]);
    expect(within(await section()).getByText('사이드 프로젝트 A팀!')).toBeInTheDocument();
  });

  const INVALID = '올릴 수 없는 이미지예요. 다른 이미지를 골라 주세요.';
  const RETRY = '이미지를 올리지 못했어요. [저장]을 다시 눌러 주세요.';
  const CLOSED = '지금은 이미지를 올릴 수 없어요. 조금 뒤에 다시 시도해 주세요.';
  const UNKNOWN = '이미지가 바뀌었는지 확인하지 못했어요. [저장]을 다시 눌러 주세요.';
  it.each([
    ['createTeamImageUpload', () => backendError('TEAM_IMAGE_INVALID'), INVALID],
    ['createTeamImageUpload', () => backendError('TEAM_IMAGE_UNAVAILABLE'), CLOSED],
    ['createTeamImageUpload', () => rateLimited(37), '팀 이미지를 너무 자주 올렸어요. 잠시 뒤에 다시 올려 주세요.'],
    ['createTeamImageUpload', () => rateLimited(), '팀 이미지를 너무 자주 올렸어요. 잠시 뒤에 다시 올려 주세요.'],
    ['createTeamImageUpload', () => rateLimited(3600), '오늘은 팀 이미지를 더 올릴 수 없어요. 내일 다시 올려 주세요.'],
    ['createTeamImageUpload', () => backendError('FORBIDDEN'), '이 페이지에 들어올 권한이 없어요.'],
    ['createTeamImageUpload', () => backendError('INTERNAL_ERROR'), '잠시 문제가 생겼어요. 조금 뒤에 다시 시도해 주세요.'],
    ['storage', null, RETRY],
    ['setTeamImage', () => backendError('TEAM_IMAGE_INVALID'), INVALID],
    ['setTeamImage', () => backendError('TEAM_IMAGE_UPLOAD_EXPIRED'), RETRY],
    ['setTeamImage', () => backendError('TEAM_IMAGE_UNAVAILABLE'), CLOSED],
    ['setTeamImage', () => backendError('NOT_FOUND'), '찾는 내용이 없어요. 삭제됐을 수 있어요.'],
    ['setTeamImage', () => backendError('INTERNAL_ERROR'), UNKNOWN],
  ] as const)('TI6 · G8 %s 실패 %#: 이름은 저장됐다고 알리고 칸을 열어 둔다. 다시 [저장]하면 이미지만 주소 받기부터', async (at, error, text) => {
    team().imageUrl = OLD;
    const { user } = await manage();
    // 다시 누를 때는 처음 등록한 답이 나온다
    const works = { createTeamImageUpload: uploadTarget, setTeamImage: confirmImage };
    if (error) fail(at, error);
    else storage.answer = () => new HttpResponse(null, { status: 500 });
    await user.type(nameField(), '!');
    await picked();
    await user.click(save());
    await waitFor(() => expect(notice()).toEqual({ tone: 'warn', text: SAVED + text }));
    expect(toasts()).toBe(0);
    expect(nameField()).toHaveValue('사이드 프로젝트 A팀!');
    expect(shown(field())).toMatch(PREVIEW);
    expect(save()).toHaveFocus();
    expect(save()).not.toHaveAttribute('aria-disabled');
    await settle(50);
    expect(steps()).toEqual(at === 'setTeamImage' ? [1, 1] : [1, 0]);

    if (at === 'storage') storage.answer = () => new HttpResponse(null, { status: 200 });
    else backend.on(at, works[at]);
    await user.click(save());
    await toast('저장했어요.');
    expect(called('updateTeam')).toEqual([1]);
    expect(steps()).toEqual(at === 'setTeamImage' ? [2, 2] : [2, 1]);
    expect(shown(await section())).toBe(NEW);
  });

  it('이미지만 바꿨는데 실패하면 까닭만 말한다. 다시 고르거나 되돌리면 상자가 사라진다. 412는 올라간 것이다', async () => {
    storage.answer = () => new HttpResponse(null, { status: 403 });
    const { user } = await manage();
    await picked();
    await user.click(save());
    await waitFor(() => expect(notice()?.text).toBe(RETRY));
    pick();
    await waitFor(() => expect(notice()).toBeNull());
    await user.click(save());
    await waitFor(() => expect(notice()?.text).toBe(RETRY));
    await user.click(button('고른 이미지 빼기'));
    expect(notice()).toBeNull();
    storage.answer = () => new HttpResponse(null, { status: 412 });
    await picked();
    await user.click(save());
    await toast('저장했어요.');
    expect(backend.calls('setTeamImage').map((c) => c.args.uploadId)).toEqual(['u3']);
  });

  it('이미지만 실패한 뒤 이름을 또 고치면 이름도 다시 보낸다. [취소]하면 저장된 이름은 남고 이미지만 버린다', async () => {
    storage.answer = () => new HttpResponse(null, { status: 403 });
    const { user } = await manage();
    await user.type(nameField(), '!');
    await picked();
    await user.click(save());
    await waitFor(() => expect(notice()?.text).toBe(SAVED + RETRY));
    await user.type(nameField(), '?');
    await user.click(save());
    await waitFor(() => expect(steps()).toEqual([2, 0]));
    expect(backend.calls('updateTeam').map((c) => (c.args.input as { name: string }).name)).toEqual(['사이드 프로젝트 A팀!', '사이드 프로젝트 A팀!?']);
    await waitFor(() => expect(button('취소')).toBeEnabled());
    await user.click(button('취소'));
    const box = await section();
    expect(within(box).getByText('사이드 프로젝트 A팀!?')).toBeInTheDocument();
    expect(shown(box)).toBeNull();
  });

  it('TI7 이름이 거절되면 이미지를 보내지 않는다. 고른 이미지는 남는다', async () => {
    fail('updateTeam', () => backendError('INVALID_INPUT'));
    const { user } = await manage();
    await user.type(nameField(), '!');
    await picked();
    await user.click(save());
    expect(await screen.findByText('팀 이름을 다시 확인해 주세요.')).toBeInTheDocument();
    expect(nameField()).toHaveFocus();
    await settle();
    expect(steps()).toEqual([0, 0]);
    expect(shown(field())).toMatch(PREVIEW);
    expect(notice()).toBeNull();
  });

  it('TI8 · G9 [지우기]는 [저장]해야 지워진다. [되돌리기] → 원래 이미지, 커서는 첫 버튼', async () => {
    team().imageUrl = OLD;
    const { user } = await manage();
    await user.click(button('팀 이미지 지우기'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(shown(field())).toBeNull();
    expect(hint()).toBe('[저장]을 누르면 지워져요. 지운 이미지는 되돌릴 수 없어요.');
    expect(imageButtons()).toEqual(['이미지 고르기', '되돌리기']);
    expect(button('이미지 고르기')).toHaveFocus();
    await user.click(button('팀 이미지 되돌리기'));
    expect(shown(field())).toBe(OLD);
    expect(button('이미지 바꾸기')).toHaveFocus();
    expect(called('removeTeamImage')).toEqual([0]);
    await user.click(button('팀 이미지 지우기'));
    await user.click(save());
    await toast('저장했어요.');
    expect(backend.calls('removeTeamImage').map((c) => c.args)).toEqual([{ teamId: '1' }]);
    expect(called('updateTeam', 'createTeamImageUpload')).toEqual([0, 0]);
    expect(shown(await section())).toBeNull();
  });

  it.each([
    ['INTERNAL_ERROR', '이미지를 지우지 못했어요. [저장]을 다시 눌러 주세요.'],
    ['FORBIDDEN', '이 페이지에 들어올 권한이 없어요.'],
  ])('지우기 실패(%s) → 상자, 이미지는 그대로', async (code, text) => {
    team().imageUrl = OLD;
    fail('removeTeamImage', () => backendError(code));
    const { user } = await manage();
    await user.click(button('팀 이미지 지우기'));
    await user.click(save());
    await waitFor(() => expect(notice()).toEqual({ tone: 'warn', text }));
    await user.click(button('취소'));
    expect(shown(await section())).toBe(OLD);
  });

  it('TI9 [취소] → 서버를 부르지 않고, 다시 열면 원래 이미지다', async () => {
    team().imageUrl = OLD;
    const { user } = await manage();
    await picked();
    await user.click(button('취소'));
    expect(shown(await section())).toBe(OLD);
    await user.click(await editButton());
    expect(shown(field())).toBe(OLD);
    expect(imageButtons()).toEqual(['이미지 바꾸기', '지우기']);
    expect(called('updateTeam', 'createTeamImageUpload', 'removeTeamImage')).toEqual([0, 0, 0]);
  });

  it('G11 비공개로 바꾸면 이미지가 새 주소가 된다', async () => {
    team().imageUrl = OLD;
    backend.on('updateTeam', ({ teamId }, ctx) => {
      Object.assign(team(), { isPublic: false, imageUrl: NEW });
      return teamAs(world, teamId, ctx);
    });
    // 뒤따르는 다시 받기가 아니라 이 답이 새 주소를 준다
    const { user } = renderRoute('/teams/1/manage');
    const box = await section();
    backend.on('team', () => new Promise(() => {}));
    await user.click(screen.getByRole('switch', { name: '공개' }));
    await waitFor(() => expect(shown(box)).toBe(NEW));
  });

  it('G12 팀장이 아닌 관리자도 올리고 지울 수 있다', async () => {
    Object.assign(team(), { leaderId: '2', memberIds: ['2', '3'] });
    const { user } = await manage('member');
    await picked();
    await user.click(save());
    await waitFor(async () => expect(shown(await section())).toBe(NEW));
    await user.click(await editButton());
    await user.click(button('팀 이미지 지우기'));
    await user.click(save());
    await waitFor(async () => expect(shown(await section())).toBeNull());
    expect(called('setTeamImage', 'removeTeamImage')).toEqual([1, 1]);
  });

  it('G12 팀원에게는 이 구역이 없다', async () => {
    renderRoute('/teams/1/manage', { as: 'plain' });
    expect(await screen.findByText('이 페이지에 들어올 권한이 없어요.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: HEADING })).not.toBeInTheDocument();
  });

  it('TI12 떠난 뒤의 실패 토스트: RATE_LIMITED는 안내. 이름을 저장하지 않았으면 까닭만', async () => {
    let refuse = () => {};
    backend.on('createTeamImageUpload', () => new Promise((_r, reject) => (refuse = () => reject(rateLimited(3600)))));
    const { user, router } = await manage();
    await picked();
    await user.click(save());
    await waitFor(() => expect(steps()).toEqual([1, 0]));
    await act(() => router.navigate('/teams'));
    refuse();
    expect(await toastTone('이미지는 올리지 못했어요. 내일 팀 관리에서 다시 올려 주세요.')).toBe('info');
  });

  it('TI12 떠난 뒤 지우기 실패 → 오류 토스트', async () => {
    team().imageUrl = OLD;
    let refuse = () => {};
    backend.on('removeTeamImage', () => new Promise((_r, reject) => (refuse = () => reject(backendError('INTERNAL_ERROR')))));
    const { user, router } = await manage();
    await user.click(button('팀 이미지 지우기'));
    await user.click(save());
    await waitFor(() => expect(called('removeTeamImage')).toEqual([1]));
    await act(() => router.navigate('/teams'));
    refuse();
    expect(await toastTone('이미지를 지우지 못했어요. 팀 관리에서 확인해 주세요.')).toBe('error');
  });

  it.each([
    [200, 'success', '저장했어요.'],
    [403, 'error', SAVED + AGAIN],
  ])('TI12 저장하는 중 다른 화면으로 가도 끝까지 가고, 결과(%i)를 토스트로 알린다', async (status, tone, text) => {
    const finish = holdStorage();
    const { user, router } = await manage();
    await user.type(nameField(), '!');
    await picked();
    await user.click(save());
    await waitFor(() => expect(storage.puts).toHaveLength(1));
    await act(() => router.navigate('/teams'));
    const card = await teamCard('사이드 프로젝트 A팀!');
    expect(shown(card)).toBeNull();
    finish(status);
    expect(await toastTone(text)).toBe(tone);
    expect(shown(card)).toBe(status === 200 ? NEW : null);
    expect(router.state.location.pathname).toBe('/teams');
  });

  it.each([
    ['다른 탭에서 다른 회원으로 로그인', () => tokenStore.set(testTokenFor('noteam', 2))],
    ['로그아웃', () => tokenStore.clear()],
  ])('올리는 중 %s → 다른 이름으로 확정되지 않는다', async (_n, change) => {
    storage.answer = () => {
      change();
      return new HttpResponse(null, { status: 200 });
    };
    const { user } = await manage('member');
    await picked();
    await user.click(save());
    await waitFor(() => expect(storage.puts).toHaveLength(1));
    await settle();
    expect(steps()).toEqual([1, 0]);
    expect(screen.queryByText('저장했어요.')).not.toBeInTheDocument();
  });

  it('고르는 사이 다른 회원으로 바뀌었으면 주소도 받지 않는다', async () => {
    const { user } = await manage('member');
    await picked();
    tokenStore.set(testTokenFor('noteam', 2));
    await user.click(save());
    await settle();
    expect(steps()).toEqual([0, 0]);
    expect(storage.puts).toHaveLength(0);
  });
});

describe('팀 이미지를 보이는 네 자리', () => {
  const serveProfile = () => {
    const all = profiles();
    all['1']!.teams = [profileTeam('1', '사이드 프로젝트 A팀', { imageUrl: team().imageUrl ?? null })];
    installProfiles(all);
  };
  const PLACES = [
    ['TM-01', '/teams', () => teamCard('사이드 프로젝트 A팀'), 's44'],
    ['TM-05', '/teams/1', async () => (await screen.findByRole('heading', { level: 1, name: '사이드 프로젝트 A팀' })).closest('.head') as HTMLElement, 's56'],
    ['TM-06', '/teams/1/manage', section, 's72'],
    ['PR-01', '/profile/1', async () => (await screen.findByRole('heading', { name: '소속 팀' })).closest('section') as HTMLElement, 's44'],
  ] as const;

  it.each(PLACES)('%s: 이미지가 보이고, 못 불러오면(G10) 토스트 없이 첫 글자다', async (id, path, find, size) => {
    team().imageUrl = OLD;
    serveProfile();
    renderRoute(path);
    const box = await find();
    await waitFor(() => expect(shown(box)).toBe(OLD));
    expect(box.querySelector(`.${size}`)).toHaveAttribute('aria-hidden', 'true');
    fireEvent.error(box.querySelector('img')!);
    expect(shown(box)).toBeNull();
    expect(box.querySelector(`.${size}`)).toHaveTextContent(/^사$/);
    expect(toasts()).toBe(0);
    if (id !== 'TM-06') return;
    // 버튼은 보이는 그림이 아니라 주소가 있는지로 정한다
    fireEvent.click(await editButton());
    fireEvent.error(field().querySelector('img')!);
    expect(imageButtons()).toEqual(['이미지 바꾸기', '지우기']);
  });

  it('팀원이 아닌 회원이 보는 공개 팀 현황판에도 이미지가 보인다', async () => {
    team().imageUrl = OLD;
    renderRoute('/teams/1', { as: 'noteam' });
    const h1 = await screen.findByRole('heading', { level: 1, name: '사이드 프로젝트 A팀' });
    expect(shown(h1.closest('.head') as HTMLElement)).toBe(OLD);
  });

  it('올리고 지운 뒤 이미 열어 본 내 팀 · 현황판 · 프로필에 옛 이미지가 남지 않는다', async () => {
    team().imageUrl = OLD;
    serveProfile();
    const { user, router } = renderRoute('/teams');
    const seen = async (want: string | null) => {
      for (const [id, path, find] of PLACES) {
        if (id === 'TM-06') continue;
        await act(() => router.navigate(path));
        // 캐시에서 바로 그린 첫 모습부터 새 값이다
        expect(shown(await find()), id).toBe(want);
      }
      await act(() => router.navigate('/teams/1/manage'));
      const box = await section();
      expect(shown(box)).toBe(want);
      return box;
    };
    const save = async (box: HTMLElement, want: string | null) => {
      await user.click(button('저장'));
      await waitFor(() => expect(within(box).queryByRole('button', { name: '저장' })).not.toBeInTheDocument());
      expect(shown(box)).toBe(want);
      serveProfile();
    };
    let box = await seen(OLD);
    await user.click(await editButton());
    await picked();
    await save(box, NEW);
    box = await seen(NEW);
    await user.click(await editButton());
    await user.click(button('팀 이미지 지우기'));
    await save(box, null);
    await seen(null);
  });
});
