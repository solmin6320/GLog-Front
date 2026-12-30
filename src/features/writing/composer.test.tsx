import { useState } from 'react';
import { act, screen, waitFor, within } from '@testing-library/react';
import type { RouteObject } from 'react-router';
import { LEAVE_COPY } from '@/domain/writeHold';
import { RequireActiveMember } from '@/guards';
import { tokenStore } from '@/shared/api/tokenStore';
import { backend, backendError, type BackendCtx } from '@/test/backend';
import { testTokenFor } from '@/test/personas';
import { renderRoute } from '@/test/render';
import { useHoldGate, useWriteGuard, WriteGuardBox } from './index';

// 채팅 입력칸이 쓰는 쓰기 보호 (흐름문구 49-11) — 채팅 화면이 없어 같은 꼴의 입력칸으로 본다. 글 · 댓글 · 공지는 WriteGuard.test.tsx
const TOAST = { expired: '로그인이 풀렸어요. 쓴 글은 그대로 있어요.', suspended: '이용이 정지된 계정이에요. 쓴 글은 복사해 둘 수 있어요.' };
const sent = vi.fn();
const switched = vi.fn();

function Room() {
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const guard = useWriteGuard({ text, written: text !== '', saving: pending });
  const hold = useHoldGate();
  return (
    <>
      <p>{hold.held ? '연결 끊음' : '연결됨'}</p>
      <button type="button" onClick={() => !hold.stop() && switched()}>
        다른 채널
      </button>
      <button type="button" onClick={() => setPending(true)}>
        보내는 중으로
      </button>
      <WriteGuardBox guard={guard} at="composer" leaveCopy={LEAVE_COPY.message} />
      <textarea id={guard.fieldId} aria-label="입력칸" value={text} onChange={(e) => setText(e.target.value)} />
      <button type="button" id={guard.saveId} aria-disabled={guard.blocked} onClick={() => !guard.intercept() && sent()}>
        보내기
      </button>
    </>
  );
}
const routes: RouteObject[] = [
  { Component: RequireActiveMember, children: [{ path: 'room', Component: Room }] },
  { path: 'login', element: <p>로그인 화면</p> },
  { path: 'pending', element: <p>정지 안내</p> },
];

let dead: boolean;
let suspended: boolean;
beforeEach(() => {
  dead = suspended = false;
  backend.on('me', (_a, ctx: BackendCtx) => {
    if (!ctx.viewer || dead) throw backendError('UNAUTHENTICATED');
    const { id, nickname, githubLogin, profileImageUrl, role } = ctx.viewer;
    return { id, nickname, githubLogin, profileImageUrl, role, status: suspended ? 'SUSPENDED' : 'ACTIVE', suspendReason: null, suspendedAt: null };
  });
});
afterEach(() => vi.clearAllMocks());

const toasts = (text: string) => screen.queryAllByText(text, { selector: '[data-tone] > span' });
const button = (name: string) => screen.getByRole('button', { name });
const box = () => screen.findByRole('group', { name: /^(로그인이 풀렸어요|이용이 정지된)/ });

/** 다른 탭에 갔다가 돌아온다 — 저절로 하는 조회가 나간다 */
async function comeBack() {
  vi.setSystemTime(Date.now() + 10_000);
  const spy = vi.spyOn(document, 'visibilityState', 'get');
  await act(async () => {
    spy.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    spy.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise((r) => setTimeout(r, 60));
  });
}
async function openRoom(text = '쓰던 메시지') {
  const r = renderRoute('/room', { as: 'plain', routes });
  const input = await screen.findByRole('textbox', { name: '입력칸' });
  // 저절로 하는 조회가 켜질 때까지 기다린다 — 화면이 그려진 직후, 켜지기 전의 탭 전환은 세지 않는다(방금 회원을 확인했다)
  await act(async () => {});
  if (text) await r.user.type(input, text);
  return { ...r, input };
}

describe('채팅 입력칸의 쓰기 보호', () => {
  it('상자는 입력칸 바로 위. [보내기]는 보내지 않고 커서가 상자로 간다', async () => {
    const { user, input } = await openRoom();
    dead = true;
    await comeBack();
    const guard = await box();
    expect(guard.compareDocumentPosition(input) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(guard.parentElement).toHaveClass('composer');
    await user.click(button('보내기'));
    expect(guard).toHaveFocus();
    expect(sent).not.toHaveBeenCalled();
    expect(input).toHaveValue('쓰던 메시지');
  });

  it('상자가 있는 동안: held이고, 다른 버튼은 서버를 부르지 않고 토스트를 다시 띄운다. 돌아오면 풀린다', async () => {
    const { user } = await openRoom();
    expect(screen.getByText('연결됨')).toBeInTheDocument();
    await user.click(button('다른 채널'));
    expect(switched).toHaveBeenCalledTimes(1);

    dead = true;
    await comeBack();
    await box();
    expect(screen.getByText('연결 끊음')).toBeInTheDocument();
    // 처음 토스트가 사라진 뒤에 누른다
    await waitFor(() => expect(toasts(TOAST.expired)).toHaveLength(0), { timeout: 5000 });
    const calls = backend.calls('me').length;
    await user.click(button('다른 채널'));
    expect(switched).toHaveBeenCalledTimes(1);
    expect(toasts(TOAST.expired)).toHaveLength(1);
    expect(backend.calls('me')).toHaveLength(calls);

    dead = false;
    tokenStore.set(testTokenFor('plain', 2));
    await comeBack();
    expect(screen.getByText('연결됨')).toBeInTheDocument();
    await user.click(button('다른 채널'));
    expect(switched).toHaveBeenCalledTimes(2);
  });

  it('[정지 안내 보기] → "쓰던 메시지가 사라져요. 나갈까요?" [계속 쓰기] [나가기]', async () => {
    const { user, router } = await openRoom();
    suspended = true;
    await comeBack();
    const guard = await box();
    expect(toasts(TOAST.suspended)).toHaveLength(1);
    expect(button('보내기')).toHaveAttribute('aria-disabled', 'true');
    await user.click(within(guard).getByRole('button', { name: '정지 안내 보기' }));
    const dialog = await screen.findByRole('dialog', { name: '쓰던 메시지가 사라져요. 나갈까요?' });
    expect(within(dialog).getByRole('button', { name: '계속 쓰기' })).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: '나가기' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/pending'));
  });

  it('입력칸이 비어 있어도 보내는 중이면 화면에 남는다. 비어 있기만 하면 /login', async () => {
    const { user, router, unmount } = await openRoom('');
    await user.click(button('보내는 중으로'));
    dead = true;
    await comeBack();
    await box();
    expect(router.state.location.pathname).toBe('/room');
    unmount();

    dead = false;
    const empty = await openRoom('');
    dead = true;
    await comeBack();
    await waitFor(() => expect(empty.router.state.location.pathname).toBe('/login'));
  });
});
