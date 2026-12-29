import { useLayoutEffect, useRef, type RefObject } from 'react';

/**
 * 돌려준 ref의 자리가 사라질 때 그 안에 초점이 있었으면 onLost를 부른다 — 초점이 body로 떨어지지 않게 (흐름문구 49-14).
 * DOM에서 빠지기 직전(레이아웃 정리 단계)에 본다.
 */
export function useHandOver<T extends HTMLElement>(onLost: () => void): RefObject<T | null> {
  const ref = useRef<T>(null);
  const latest = useRef(onLost);
  useLayoutEffect(() => {
    latest.current = onLost;
  });
  useLayoutEffect(() => {
    const el = ref.current;
    return () => {
      if (el?.contains(document.activeElement)) latest.current();
    };
  }, []);
  return ref;
}

/** 초점이 아무 데도 없다. 누른 버튼이 사라졌거나, 버튼을 눌러도 초점이 가지 않는 브라우저(Safari)다 */
export const isFocusLost = () => !document.activeElement || document.activeElement === document.body;
