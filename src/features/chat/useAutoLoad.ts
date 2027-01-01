import { useEffect, type RefObject } from 'react';

/** ref가 스크롤 칸 안에 보이면 부른다. again이 바뀌면 다시 본다 — 더 받은 뒤에도 보이면 이어서 부른다 (흐름문구 49-7 · 49-19) */
export function useAutoLoad(on: boolean, ref: RefObject<HTMLElement | null>, boxRef: RefObject<HTMLElement | null>, load: (auto: boolean) => Promise<void>, again: unknown) {
  useEffect(() => {
    if (!on || !ref.current) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) void load(true);
    }, { root: boxRef.current });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [on, ref, boxRef, load, again]);
}
