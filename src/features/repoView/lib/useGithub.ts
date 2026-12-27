import { useCallback, useEffect, useState } from 'react';
import { GithubError, type GithubResource } from '@/shared/api/github';

export type GithubState<T> = { status: 'idle' | 'loading' } | { status: 'ok'; data: T } | { status: 'error'; error: GithubError; retry: () => void };

/** GitHub에서 받을 것 하나. null이면 부르지 않는다. 이미 받은 것은 첫 그리기부터 있다 — 뒤로 가기가 바로 그려진다 */
export function useGithub<T>(resource: GithubResource<T> | null): GithubState<T> {
  const key = resource?.key ?? null;
  const [failure, setFailure] = useState<{ key: string; error: GithubError } | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!resource || resource.peek() !== undefined) return;
    let live = true;
    resource.load().then(
      () => live && setRound((n) => n + 1),
      (e: unknown) => live && setFailure({ key: resource.key, error: e instanceof GithubError ? e : new GithubError('failed') }),
    );
    return () => {
      live = false;
    };
    // 받을 것은 key로 정해진다. round: [다시 시도]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, round]);
  const retry = useCallback(() => {
    setFailure(null);
    setRound((n) => n + 1);
  }, []);
  if (!resource) return { status: 'idle' };
  const data = resource.peek();
  if (data !== undefined) return { status: 'ok', data };
  if (failure && failure.key === key) return { status: 'error', error: failure.error, retry };
  return { status: 'loading' };
}
