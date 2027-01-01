import { useCallback, useSyncExternalStore } from 'react';

function useMedia(query: string): boolean {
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

/** 휴대폰 폭 — 채널 목록과 대화가 한 화면씩이다 (흐름문구 49-5) */
export const usePhone = () => useMedia('(max-width: 767px)');
/** 답글을 셋째 칸에 둘 만큼 넓다 (흐름문구 49-15) */
export const useWide = () => useMedia('(min-width: 1280px)');
/** 손가락 기기 — Enter는 줄바꿈, 내 메시지에 ⋯, 채널을 골라도 키보드를 열지 않는다 (49-5 · 49-8 · 49-14) */
export const useTouch = () => useMedia('(pointer: coarse)');
