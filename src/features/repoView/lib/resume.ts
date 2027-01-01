import { useEffect, useState } from 'react';
import { hourLabel } from '@/shared/lib/format';
import { kstPartsOf } from '@/shared/lib/kst';

/** 풀리는 시각이 지났는지. 지나는 순간 다시 그린다 */
export function usePassed(at: number | null): boolean {
  const [passedAt, setPassedAt] = useState(() => (at !== null && Date.now() >= at ? at : null));
  useEffect(() => {
    if (at === null) return;
    const timer = setTimeout(() => setPassedAt(at), Math.max(0, at - Date.now()));
    return () => clearTimeout(timer);
  }, [at]);
  return at === null || passedAt === at;
}

/** 분은 올림, KST. 'N분 뒤'로 쓰지 않는다 — 기기 시계가 틀려도 적힌 시각은 맞다 (흐름문구 41-9) */
export function resumeLabel(at: number): string {
  const p = kstPartsOf(new Date(Math.ceil(at / 60_000) * 60_000).toISOString());
  return hourLabel(p.hour, p.minute);
}
