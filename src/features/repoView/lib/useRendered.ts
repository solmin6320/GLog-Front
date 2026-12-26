import { useEffect, useState } from 'react';
import { RenderTimeout } from './renderClient';
import type { SafeHtmlString } from './safeHtml';

/** 'plain': 변환하지 못했다 — 글자 그대로 보인다 */
export type Rendered = SafeHtmlString | 'plain';

/**
 * 정리까지 끝난 결과. 열쇠에 커밋이 들어 있어 바뀌지 않는다. 최근 것만 둔다 — 하나가 수 MB일 수 있다.
 * 실패는 시간을 넘긴 글만 기억한다. 작업자를 못 받은 것(끊김 · 배포로 파일이 바뀐 때) 같은 실패는 다시 열면 다시 해 본다
 */
const KEEP = 20;
const done = new Map<string, { value: Rendered }>();

/** 끝나기 전에는 null. key가 null이면 만들지 않는다 */
export function useRendered(key: string | null, make: () => Promise<SafeHtmlString>): Rendered | null {
  const [, setRound] = useState(0);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    if (key === null || done.has(key)) return;
    let live = true;
    const keep = (value: Rendered) => {
      done.set(key, { value });
      if (done.size > KEEP) done.delete(done.keys().next().value!);
      if (live) setRound((n) => n + 1);
    };
    make().then(keep, (e: unknown) => {
      if (e instanceof RenderTimeout) keep('plain');
      else if (live) setFailed(key);
    });
    return () => {
      live = false;
    };
    // 만들 것은 key로 정해진다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (key === null) return null;
  return done.get(key)?.value ?? (failed === key ? 'plain' : null);
}

/** 테스트 전용 */
export const resetRenderedForTest = (): void => done.clear();
