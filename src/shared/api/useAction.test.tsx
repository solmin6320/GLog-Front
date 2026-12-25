import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { appError } from './errors';
import { useAction } from './useAction';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock('@/shared/ui', () => ({ useToast: () => toast }));

describe('useAction', () => {
  beforeEach(() => {
    toast.success.mockReset();
    toast.error.mockReset();
    toast.info.mockReset();
  });

  it('성공: 결과를 돌려주고 success 문구를 토스트', async () => {
    const { result } = renderHook(() => useAction(async (n: number) => n * 2, { success: (r) => `${r}개 저장했어요.` }));
    let out: number | undefined;
    await act(async () => {
      out = await result.current.run(21);
    });
    expect(out).toBe(42);
    expect(toast.success).toHaveBeenCalledWith('42개 저장했어요.');
    expect(result.current.pending).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('진행 중에는 pending', async () => {
    let resolve!: () => void;
    const { result } = renderHook(() => useAction(() => new Promise<void>((r) => (resolve = r))));
    let running!: Promise<unknown>;
    act(() => {
      running = result.current.run();
    });
    expect(result.current.pending).toBe(true);
    await act(async () => {
      resolve();
      await running;
    });
    expect(result.current.pending).toBe(false);
  });

  it('실패: 던지지 않고 messageFor 문구를 토스트 (errorOverrides 우선)', async () => {
    const { result } = renderHook(() =>
      useAction(
        async () => {
          throw appError('ALREADY_TEAM_MEMBER');
        },
        { errorOverrides: { ALREADY_TEAM_MEMBER: '이미 팀에 있는 회원이에요.' } },
      ),
    );
    let out: unknown = 'x';
    await act(async () => {
      out = await result.current.run();
    });
    expect(out).toBeUndefined();
    expect(toast.error).toHaveBeenCalledWith('이미 팀에 있는 회원이에요.');
    expect(result.current.error).toEqual({ code: 'ALREADY_TEAM_MEMBER', category: 'validation' });
    act(() => result.current.reset());
    expect(result.current.error).toBeNull();
  });

  it('onError가 true면 토스트하지 않는다 (인라인 처리)', async () => {
    const onError = vi.fn(() => true);
    const { result } = renderHook(() =>
      useAction(async () => {
        throw appError('INVITE_CODE_NOT_FOUND');
      }, { onError }),
    );
    await act(async () => {
      await result.current.run();
    });
    expect(onError).toHaveBeenCalledWith({ code: 'INVITE_CODE_NOT_FOUND', category: 'validation' });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it.each(['UNAUTHENTICATED', 'ACCOUNT_SUSPENDED'] as const)('%s는 토스트하지 않는다 (세션이 처리한다)', async (code) => {
    const { result } = renderHook(() =>
      useAction(async () => {
        throw appError(code);
      }),
    );
    await act(async () => {
      await result.current.run();
    });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('연결 실패는 표준 네트워크 문구', async () => {
    const { result } = renderHook(() =>
      useAction(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    await act(async () => {
      await result.current.run();
    });
    expect(toast.error).toHaveBeenCalledWith('인터넷 연결을 확인해 주세요.');
  });

  describe('쓰기 빈도 제한 (흐름문구 35-3)', () => {
    const limited = (retryAfterSeconds?: number) => () =>
      Promise.reject(retryAfterSeconds === undefined ? appError('RATE_LIMITED') : { ...appError('RATE_LIMITED'), retryAfterSeconds });

    it('rateLimit 종류를 주면 그 쓰기의 문구를 안내 토스트로 (오류 토스트 아님) · 자동으로 다시 부르지 않는다', async () => {
      const call = vi.fn(limited(30));
      const { result } = renderHook(() => useAction(call, { rateLimit: 'createComment' }));
      await act(async () => {
        await result.current.run();
      });
      expect(toast.info).toHaveBeenCalledWith('댓글을 너무 자주 등록했어요. 잠시 뒤에 다시 등록해 주세요.');
      expect(toast.error).not.toHaveBeenCalled();
      expect(call).toHaveBeenCalledTimes(1);
      expect(result.current.pending).toBe(false);
    });

    it('r > 60이면 하루 문구', async () => {
      const { result } = renderHook(() => useAction(limited(3600), { rateLimit: 'createComment' }));
      await act(async () => {
        await result.current.run();
      });
      expect(toast.info).toHaveBeenCalledWith('오늘은 댓글을 더 등록할 수 없어요. 내일 다시 등록해 주세요.');
    });

    it('종류가 없으면 "너무 자주 시도했어요. …" 안내 토스트', async () => {
      const { result } = renderHook(() => useAction(limited()));
      await act(async () => {
        await result.current.run();
      });
      expect(toast.info).toHaveBeenCalledWith('너무 자주 시도했어요. 잠시 뒤에 다시 시도해 주세요.');
      expect(toast.error).not.toHaveBeenCalled();
    });

    it('팀 레포 상한도 안내 토스트', async () => {
      const { result } = renderHook(() => useAction(() => Promise.reject(appError('TEAM_REPO_LIMIT_EXCEEDED'))));
      await act(async () => {
        await result.current.run();
      });
      expect(toast.info).toHaveBeenCalledWith('레포는 팀당 20개까지 연결할 수 있어요.');
    });

    it('onError가 true면 화면이 맡는다', async () => {
      const { result } = renderHook(() => useAction(limited(5), { rateLimit: 'createPost', onError: () => true }));
      await act(async () => {
        await result.current.run();
      });
      expect(toast.info).not.toHaveBeenCalled();
    });
  });
});
