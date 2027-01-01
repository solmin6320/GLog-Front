import { useCallback, useSyncExternalStore } from 'react';

/** 화면 조건(미디어 쿼리)이 맞는지. 창을 줄이거나 돌리면 다시 그린다 */
export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (fn: () => void) => {
      const mq = window.matchMedia(query);
      mq.addEventListener('change', fn);
      return () => mq.removeEventListener('change', fn);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches);
}
