import { useEffect, useState } from 'react';
import type { SafeHtmlString } from './safeHtml';

/** 'plain': 변환하지 못했다(너무 오래 걸림 · 너무 깊게 겹침 · 작업자를 못 받음) — 글자 그대로 보인다 */
export type Rendered = SafeHtmlString | 'plain';

/** 정리까지 끝난 결과. 열쇠에 커밋이 들어 있어 바뀌지 않는다. 최근 것만 둔다 — 하나가 수 MB일 수 있다 */
const KEEP = 20;
const done = new Map<string, { value: Rendered }>();

/** 끝나기 전에는 null. key가 null이면 만들지 않는다 */
export function useRendered(key: string | null, make: () => Promise<SafeHtmlString>): Rendered | null {
  const [, setRound] = useState(0);
  useEffect(() => {
    if (key === null || done.has(key)) return;
    let live = true;
    const finish = (value: Rendered) => {
      done.set(key, { value });
      if (done.size > KEEP) done.delete(done.keys().next().value!);
      if (live) setRound((n) => n + 1);
    };
    make().then(finish, () => finish('plain'));
    return () => {
      live = false;
    };
    // 만들 것은 key로 정해진다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return key === null ? null : (done.get(key)?.value ?? null);
}

/** 테스트 전용 */
export const resetRenderedForTest = (): void => done.clear();
