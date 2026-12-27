import { memo, type Ref, useMemo } from 'react';
import type { SafeHtmlString } from '../lib/safeHtml';

/**
 * 정리를 마친 HTML을 화면에 넣는다. `dangerouslySetInnerHTML`은 이 파일에서만 쓴다 —
 * 받는 형식이 `SafeHtmlString`이라 safeHtml.ts를 거치지 않은 글자는 넣을 수 없다.
 */
export const SafeHtml = memo(function SafeHtml({ html, as: Tag, className, ref }: { html: SafeHtmlString; as: 'div' | 'code'; className?: string; ref?: Ref<HTMLDivElement> }) {
  // 같은 객체를 준다 — 새 객체면 React가 내용을 다시 넣어 초점 · 펼친 details가 사라진다
  const inner = useMemo(() => ({ __html: html }), [html]);
  return <Tag ref={ref} className={className} dangerouslySetInnerHTML={inner} />;
});
