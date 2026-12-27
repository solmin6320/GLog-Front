/** 팀 이미지 (TM-06 · TM-05 · TM-01 · PR-01, 흐름문구 47-9 G5 ~ G12) */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpResponse } from 'msw';
import { tokenStore } from '@/shared/api/tokenStore';
import { backend, backendError, rateLimited } from '@/test/backend';
import { installHome } from '@/test/fixtures/home';
import { findTeam, serveTeams, teamAs, teamWorld, type TeamFx, type TeamWorld } from '@/test/fixtures/teams';
import { installProfiles, profiles, profileTeam } from '@/test/fixtures/profile';
import { testTokenFor, type PersonaKey } from '@/test/personas';
import { renderRoute } from '@/test/render';
import { sentences } from '@/test/sentences';
import { installImageCodec, installStorage, STORAGE, type ImageCodec } from '@/test/teamImage';

const OLD = 'https://api.test/team-images/old';
const NEW = 'https://api.test/team-images/new';
const HINT = 'png · jpg · webp 이미지를 올릴 수 있어요. 가운데만 네모로 잘려 보여요.';

let world: TeamWorld;
let codec: ImageCodec;
let storage: ReturnType<typeof installStorage>;
let uploads: number;
const team = (): TeamFx => findTeam(world, '1')!;

beforeEach(() => {
  installHome();
  world = teamWorld();
  serveTeams(world);
  codec = installImageCodec();
  storage = installStorage();
  uploads = 0;
  backend
    .on('createTeamImageUpload', ({ contentType }) => {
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
    })
    .on('setTeamImage', ({ teamId }, ctx) => {
      team().imageUrl = NEW;
      return teamAs(world, teamId, ctx);
    })
    .on('removeTeamImage', ({ teamId }, ctx) => {
      team().imageUrl = null;
      return teamAs(world, teamId, ctx);
    });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const section = async () => (await screen.findByRole('heading', { name: '팀 이미지' })).closest('section') as HTMLElement;
const manage = async (as: PersonaKey = 'member') => {
  const view = renderRoute('/teams/1/manage', { as });
  const box = await section();
  return { ...view, box, button: (name: string) => within(box).getByRole('button', { name }) };
};
const shown = (box: HTMLElement) => box.querySelector('img')?.getAttribute('src') ?? null;
const picture = (name = '로고.png', type = 'image/png') => new File(['x'], name, { type });
const fileInput = (box: HTMLElement) => box.querySelector<HTMLInputElement>('input[type="file"]')!;
/** 기기의 파일 고르기에서 고른다. accept는 '모든 파일'로 넘을 수 있어 막지 않는다 */
const pick = (box: HTMLElement, file: File) => fireEvent.change(fileInput(box), { target: { files: [file] } });
const toast = (text: string) => screen.findByText(text, { selector: '[data-tone] > span' });
const toastTone = async (text: string) => (await toast(text)).parentElement?.getAttribute('data-tone');
const toasts = () => screen.queryAllByText(/./, { selector: '[data-tone] > span' }).length;
const steps = () => ['createTeamImageUpload', 'setTeamImage'].map((f) => backend.calls(f).length);

describe('TM-06 팀 이미지', () => {
  it.each(['member', 'plain'] as const)('G5 이미지 없음: 첫 글자 + [이미지 올리기], [지우기] 없음 (%s)', async (as) => {
    if (as === 'plain') team().leaderId = '2';
    const { box, button } = await manage(as);
    expect(shown(box)).toBeNull();
    expect(box.querySelector('.s72')).toHaveTextContent(/^사$/);
    expect(button('이미지 올리기')).toBeEnabled();
    expect(within(box).getAllByRole('button')).toHaveLength(1);
    expect(within(box).getByText(sentences(HINT))).toBeInTheDocument();
    expect(fileInput(box)).toHaveAttribute('accept', 'image/png,image/jpeg,image/webp');
  });

  it('G5 이미지 있음: 이미지 + [이미지 바꾸기] [지우기]', async () => {
    team().imageUrl = OLD;
    const { box } = await manage();
    expect(shown(box)).toBe(OLD);
    expect(within(box).getAllByRole('button').map((b) => b.textContent)).toEqual(['이미지 바꾸기', '지우기']);
    expect(within(box).getByRole('button', { name: '팀 이미지 지우기' })).toBeInTheDocument();
  });

  it('[이미지 올리기]는 기기의 파일 고르기를 연다. 고르지 않고 닫으면 아무 일도 없다', async () => {
    const { user, box, button } = await manage();
    const click = vi.spyOn(fileInput(box), 'click');
    await user.click(button('이미지 올리기'));
    expect(click).toHaveBeenCalledTimes(1);
    fireEvent.change(fileInput(box), { target: { files: [] } });
    expect(steps()).toEqual([0, 0]);
    expect(toasts()).toBe(0);
  });

  it('G6 세 걸음을 차례로 부르고 받은 헤더를 그대로 싣는다 → 토스트, 새 이미지, 커서는 누른 버튼', async () => {
    const { user, box, button } = await manage();
    await user.click(button('이미지 올리기'));
    pick(box, picture('사진.jpg', 'image/jpeg'));
    expect(await toastTone('팀 이미지를 올렸어요.')).toBe('success');
    expect(backend.calls('createTeamImageUpload').map((c) => c.args)).toEqual([{ teamId: '1', contentType: 'image/jpeg', size: 1000 }]);
    expect(storage.puts).toHaveLength(1);
    expect(storage.puts[0]).toMatchObject({ url: `PUT ${STORAGE}/team/1/1?X-Amz-Signature=s`, credentials: 'omit' });
    expect(storage.puts[0]?.headers).toMatchObject({ 'content-type': 'image/jpeg', 'if-none-match': '*' });
    expect(storage.puts[0]?.headers).not.toHaveProperty('authorization');
    expect(backend.calls('setTeamImage').map((c) => c.args)).toEqual([{ teamId: '1', uploadId: 'u1' }]);
    expect(shown(box)).toBe(NEW);
    expect(button('이미지 바꾸기')).toHaveFocus();
  });

  it('바꾸면 "바꿨어요", 같은 파일을 다시 골라도 올라간다', async () => {
    team().imageUrl = OLD;
    const { user, box } = await manage();
    const file = picture();
    await user.upload(fileInput(box), file);
    await toast('팀 이미지를 바꿨어요.');
    expect(fileInput(box).value).toBe('');
    await user.upload(fileInput(box), file);
    await waitFor(() => expect(steps()).toEqual([2, 2]));
  });

  it('올리는 중: 이미지는 그대로, 안내 자리에 "올리는 중이에요."(status), 두 버튼이 잠긴다', async () => {
    team().imageUrl = OLD;
    let finish = () => {};
    storage.answer = () => new Promise((r) => (finish = () => r(new HttpResponse(null, { status: 200 }))));
    const { user, box, button } = await manage();
    pick(box, picture());
    await waitFor(() => expect(storage.puts).toHaveLength(1));
    expect(within(box).getByRole('status')).toHaveTextContent('올리는 중이에요.');
    expect(within(box).queryByText(sentences(HINT))).not.toBeInTheDocument();
    expect(shown(box)).toBe(OLD);
    const click = vi.spyOn(fileInput(box), 'click');
    expect(button('이미지 바꾸기')).toHaveAttribute('aria-disabled', 'true');
    expect(button('팀 이미지 지우기')).toBeDisabled();
    for (const name of ['이미지 바꾸기', '팀 이미지 지우기']) await user.click(button(name));
    expect(click).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    finish();
    await toast('팀 이미지를 바꿨어요.');
    expect(within(box).getByRole('status')).toBeEmptyDOMElement();
    expect(within(box).getByText(sentences(HINT))).toBeInTheDocument();
    expect(button('이미지 바꾸기')).not.toHaveAttribute('aria-disabled');
    expect(button('팀 이미지 지우기')).toBeEnabled();
  });

  it.each([
    ['움직임.gif', 'image/gif'],
    ['로고.svg', 'image/svg+xml'],
    ['사진.heic', 'image/heic'],
    ['모름.heic', ''],
  ])('G7 %s → 서버를 부르지 않고 형식 안내', async (name, type) => {
    const { box } = await manage();
    pick(box, picture(name, type));
    expect(await toastTone('png · jpg · webp 이미지만 올릴 수 있어요.')).toBe('error');
    expect(steps()).toEqual([0, 0]);
  });

  it('열지 못하는 파일 → 서버를 부르지 않고 안내', async () => {
    codec.opens = false;
    const { box, button } = await manage();
    pick(box, picture());
    expect(await toastTone('이미지를 열지 못했어요. 다른 이미지를 골라 주세요.')).toBe('error');
    expect(steps()).toEqual([0, 0]);
    expect(button('이미지 올리기')).not.toHaveAttribute('aria-disabled');
  });

  const INVALID = '올릴 수 없는 이미지예요. 다른 이미지를 골라 주세요.';
  const AGAIN = '이미지를 올리지 못했어요. 다시 올려 주세요.';
  const CLOSED = '지금은 이미지를 올릴 수 없어요. 조금 뒤에 다시 시도해 주세요.';
  const SERVER = '잠시 문제가 생겼어요. 조금 뒤에 다시 시도해 주세요.';
  it.each([
    ['createTeamImageUpload', () => backendError('TEAM_IMAGE_INVALID'), 'error', INVALID],
    ['createTeamImageUpload', () => backendError('TEAM_IMAGE_UNAVAILABLE'), 'error', CLOSED],
    ['createTeamImageUpload', () => rateLimited(37), 'info', '팀 이미지를 너무 자주 올렸어요. 잠시 뒤에 다시 올려 주세요.'],
    ['createTeamImageUpload', () => rateLimited(), 'info', '팀 이미지를 너무 자주 올렸어요. 잠시 뒤에 다시 올려 주세요.'],
    ['createTeamImageUpload', () => rateLimited(3600), 'info', '오늘은 팀 이미지를 더 올릴 수 없어요. 내일 다시 올려 주세요.'],
    ['createTeamImageUpload', () => backendError('FORBIDDEN'), 'error', '이 페이지에 들어올 권한이 없어요.'],
    ['createTeamImageUpload', () => backendError('INTERNAL_ERROR'), 'error', SERVER],
    ['setTeamImage', () => backendError('TEAM_IMAGE_INVALID'), 'error', INVALID],
    ['setTeamImage', () => backendError('TEAM_IMAGE_UPLOAD_EXPIRED'), 'error', AGAIN],
    ['setTeamImage', () => backendError('TEAM_IMAGE_UNAVAILABLE'), 'error', CLOSED],
    ['setTeamImage', () => backendError('NOT_FOUND'), 'error', '찾는 내용이 없어요. 삭제됐을 수 있어요.'],
  ])('G8 %s 실패 %#: 문구 · 이미지 그대로 · 저절로 다시 하지 않음 · 다시 누르면 주소 받기부터', async (field, fail, tone, text) => {
    team().imageUrl = OLD;
    let broken = true;
    const ok = field === 'setTeamImage';
    const { box, button } = await manage();
    backend.on(field, ({ teamId, contentType }, ctx) => {
      if (broken) throw fail();
      if (ok) {
        team().imageUrl = NEW;
        return teamAs(world, teamId, ctx);
      }
      return { uploadId: 'u9', uploadUrl: `${STORAGE}/team/1/9`, requiredHeaders: [{ name: 'content-type', value: contentType }], expiresAt: '2026-10-01T10:05:00+09:00' };
    });
    pick(box, picture());
    expect(await toastTone(text)).toBe(tone);
    expect(steps()).toEqual(ok ? [1, 1] : [1, 0]);
    expect(storage.puts).toHaveLength(ok ? 1 : 0);
    expect(shown(box)).toBe(OLD);
    expect(button('이미지 바꾸기')).not.toHaveAttribute('aria-disabled');
    expect(button('팀 이미지 지우기')).toBeEnabled();
    broken = false;
    pick(box, picture());
    await toast('팀 이미지를 바꿨어요.');
    expect(steps()).toEqual(ok ? [2, 2] : [2, 1]);
    expect(shown(box)).toBe(NEW);
  });

  it('G8 저장소 PUT 실패 → 확정을 부르지 않는다. 412면 이어 간다', async () => {
    storage.answer = () => new HttpResponse(null, { status: 403 });
    const { box } = await manage();
    pick(box, picture());
    expect(await toastTone(AGAIN)).toBe('error');
    expect(steps()).toEqual([1, 0]);
    expect(storage.puts).toHaveLength(1);
    storage.answer = () => new HttpResponse(null, { status: 412 });
    pick(box, picture());
    await toast('팀 이미지를 올렸어요.');
    expect(backend.calls('setTeamImage').map((c) => c.args.uploadId)).toEqual(['u2']);
  });

  it('G9 [지우기] → 확인창 → 첫 글자, 커서는 [이미지 올리기]', async () => {
    team().imageUrl = OLD;
    const { user, box, button } = await manage();
    await user.click(button('팀 이미지 지우기'));
    const dialog = await screen.findByRole('dialog', { name: '팀 이미지를 지울까요?' });
    expect(dialog).toHaveAccessibleDescription('이미지 대신 팀 이름의 첫 글자가 보여요. 지운 이미지는 되돌릴 수 없어요.');
    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    expect(backend.calls('removeTeamImage')).toHaveLength(0);
    await user.click(button('팀 이미지 지우기'));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '지우기' }));
    expect(await toastTone('팀 이미지를 지웠어요.')).toBe('success');
    expect(backend.calls('removeTeamImage').map((c) => c.args)).toEqual([{ teamId: '1' }]);
    expect(shown(box)).toBeNull();
    expect(within(box).getAllByRole('button')).toHaveLength(1);
    await waitFor(() => expect(button('이미지 올리기')).toHaveFocus());
  });

  it('지우기 실패 → 공용 문구, 이미지 그대로', async () => {
    team().imageUrl = OLD;
    backend.on('removeTeamImage', () => {
      throw backendError('INTERNAL_ERROR');
    });
    const { user, box, button } = await manage();
    await user.click(button('팀 이미지 지우기'));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '지우기' }));
    expect(await toastTone(SERVER)).toBe('error');
    expect(shown(box)).toBe(OLD);
    expect(button('팀 이미지 지우기')).toHaveFocus();
  });

  it('G11 비공개로 바꾸면 이미지가 새 주소가 된다', async () => {
    team().imageUrl = OLD;
    backend.on('updateTeam', ({ teamId }, ctx) => {
      Object.assign(team(), { isPublic: false, imageUrl: NEW });
      return teamAs(world, teamId, ctx);
    });
    // 뒤따르는 다시 받기가 아니라 이 답이 새 주소를 준다
    const { user, box } = await manage();
    backend.on('team', () => new Promise(() => {}));
    await user.click(screen.getByRole('switch', { name: '공개' }));
    await waitFor(() => expect(shown(box)).toBe(NEW));
  });

  it('G12 팀장이 아닌 관리자도 올리고 지울 수 있다', async () => {
    Object.assign(team(), { leaderId: '2', memberIds: ['2', '3'] });
    const { user, box, button } = await manage('member');
    pick(box, picture());
    await toast('팀 이미지를 올렸어요.');
    await user.click(button('팀 이미지 지우기'));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '지우기' }));
    await toast('팀 이미지를 지웠어요.');
    expect(button('이미지 올리기')).toBeInTheDocument();
  });

  it('G12 팀원에게는 이 구역이 없다', async () => {
    renderRoute('/teams/1/manage', { as: 'plain' });
    expect(await screen.findByText('이 페이지에 들어올 권한이 없어요.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '팀 이미지' })).not.toBeInTheDocument();
  });

  it('올리는 중 다른 화면으로 가도 끝까지 올라간다', async () => {
    let finish = () => {};
    storage.answer = () => new Promise((r) => (finish = () => r(new HttpResponse(null, { status: 200 }))));
    const { router, box } = await manage();
    pick(box, picture());
    await waitFor(() => expect(storage.puts).toHaveLength(1));
    await act(() => router.navigate('/teams'));
    const card = await screen.findByRole('link', { name: /사이드 프로젝트 A팀/ });
    expect(shown(card)).toBeNull();
    finish();
    await toast('팀 이미지를 올렸어요.');
    expect(shown(card)).toBe(NEW);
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
    const { box } = await manage('member');
    pick(box, picture());
    await waitFor(() => expect(storage.puts).toHaveLength(1));
    await act(() => new Promise((r) => setTimeout(r, 200)));
    expect(steps()).toEqual([1, 0]);
    expect(screen.queryByText('팀 이미지를 올렸어요.')).not.toBeInTheDocument();
  });

  it('고르는 사이 다른 회원으로 바뀌었으면 주소도 받지 않는다', async () => {
    const { box } = await manage('member');
    tokenStore.set(testTokenFor('noteam', 2));
    pick(box, picture());
    await act(() => new Promise((r) => setTimeout(r, 200)));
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
    ['TM-01', '/teams', () => screen.findByRole('link', { name: /사이드 프로젝트 A팀/ }), 's44'],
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
    if (id === 'TM-06') expect(within(box).getAllByRole('button').map((b) => b.textContent)).toEqual(['이미지 바꾸기', '지우기']);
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
      return section();
    };
    let box = await seen(OLD);
    pick(box, picture());
    await toast('팀 이미지를 바꿨어요.');
    serveProfile();
    box = await seen(NEW);
    await user.click(within(box).getByRole('button', { name: '팀 이미지 지우기' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: '지우기' }));
    await toast('팀 이미지를 지웠어요.');
    serveProfile();
    box = await seen(null);
    expect(within(box).getByRole('button', { name: '이미지 올리기' })).toBeInTheDocument();
  });
});
