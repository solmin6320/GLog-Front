import { useLayoutEffect, useRef, useState } from 'react';

/** 배율 · 확대에서 끝까지 내려도 스크롤 값이 소수로 조금 모자란다. 이만큼은 끝으로 본다(선이 깜빡이지 않게) */
const SLACK = 2;

/**
 * 스크롤 상자의 내용이 아래로 더 남아 있는지 잰다 (내부용).
 * 스크롤할 때와, 상자(창 크기)나 내용(입력칸이 커짐 · 오류 문장 · 글자 크기)의 크기가 바뀔 때 다시 잰다.
 * jsdom처럼 ResizeObserver가 없으면 window resize로 대신한다.
 */
export function useMoreBelow(active: boolean) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const inner = innerRef.current;
    if (!active || !el || !inner) return;
    const check = () => setMore(el.scrollHeight - el.clientHeight - el.scrollTop > SLACK);
    check();
    el.addEventListener('scroll', check, { passive: true });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check);
    ro?.observe(el);
    ro?.observe(inner);
    if (!ro) window.addEventListener('resize', check);
    return () => {
      el.removeEventListener('scroll', check);
      ro?.disconnect();
      window.removeEventListener('resize', check);
    };
  }, [active]);
  return { scrollRef, innerRef, more: active && more };
}
