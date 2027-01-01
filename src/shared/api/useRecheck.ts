/**
 * 받은 답의 `refreshing`이 true인 동안 다시 묻는다 (흐름문구 41-21 ① · 38-18 ①).
 *
 *   const { asked, done } = useRecheck({
 *     refreshing: view?.refreshing ?? false,
 *     resetKey: nameWithOwner,                       // 다른 것을 보면 횟수를 새로 센다
 *     ask: async () => (await client.query({ …, fetchPolicy: 'network-only' })).data.…refreshing,
 *   });
 *
 * - ask는 한 번 묻고 **새 답의 refreshing을 돌려준다.** 실패하면 그대로 던진다(오류를 알리지 않는다). 여러 조회를 함께 물으면
 *   모두 끝난 뒤에 던진다 — 빈도 제한이 섞여 있으면 그것을 던져야 그친다
 * - 간격 · 횟수 · 탭 숨김은 recheck.ts가 정한다. refreshing이 false가 되거나 화면을 떠나면 그친다
 * - max = 최대 횟수. 주지 않으면 다섯 번
 * - asked = 이번에 물은 횟수. done = 더 묻지 않는다(받는 중이 아니거나, 횟수를 다 썼거나, 빈도 제한)
 */
import { useEffect, useRef, useState } from 'react';
import { normalizeError } from './errors';
import { createRecheck } from './recheck';

export function useRecheck({
  refreshing,
  resetKey,
  max,
  ask,
}: {
  refreshing: boolean;
  resetKey?: string | number;
  max?: number;
  ask: () => Promise<boolean>;
}): { asked: number; done: boolean } {
  const latest = useRef(ask);
  useEffect(() => {
    latest.current = ask;
  });

  const [progress, setProgress] = useState<{ key: typeof resetKey; asked: number; done: boolean } | null>(null);
  useEffect(() => {
    if (!refreshing) return;
    let asked = 0;
    let gone = false;
    const recheck = createRecheck({
      max,
      ask: () =>
        latest.current().then(
          (more) => (more ? 'more' : 'stop'),
          (err: unknown) => (normalizeError(err).code === 'RATE_LIMITED' ? 'stop' : 'failed'),
        ),
      onAsked: (left) => {
        if (gone) return;
        asked += 1;
        setProgress({ key: resetKey, asked, done: left === 0 });
      },
    });
    recheck.start();
    return () => {
      gone = true;
      recheck.stop();
      setProgress(null);
    };
  }, [refreshing, resetKey, max]);

  const mine = progress?.key === resetKey ? progress : null;
  return { asked: mine?.asked ?? 0, done: !refreshing || (mine?.done ?? false) };
}
