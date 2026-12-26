import { useMemo } from 'react';
import { contentLabel } from '../copy';
import { render } from '../lib/renderClient';
import { safeCode } from '../lib/safeHtml';
import { useRendered } from '../lib/useRendered';
import { SafeHtml } from './SafeHtml';
import s from '../repoView.module.css';

/**
 * 이보다 긴 파일은 색 없이 글자만 (흐름문구 41-7 '아주 긴 파일은 색 없이'). 글자 수로 센다.
 * 색을 나누는 일은 작업자가 하지만, 색칠한 조각을 정리하고 화면에 넣는 일은 화면이 멈춘 채 한다
 */
export const COLOR_MAX_LENGTH = 256 * 1024;

/** 글자를 먼저 보이고 색은 되는 대로 입힌다. 글꼴 · 줄 높이가 같아 자리가 움직이지 않는다 (시각규격 28절 5항) */
export function Code({ docKey, text, language, fileName }: { docKey: string; text: string; language: string | null; fileName: string }) {
  const source = useMemo(() => text.replace(/\r\n?/g, '\n'), [text]);
  const numbers = useMemo(() => {
    const lines = source.replace(/\n$/, '').split('\n').length;
    return Array.from({ length: lines }, (_, i) => i + 1).join('\n');
  }, [source]);
  const colored = useRendered(language && source.length <= COLOR_MAX_LENGTH ? `code:${docKey}` : null, async () =>
    safeCode((await render({ kind: 'code', text: source, language: language! })).html),
  );
  return (
    <div className={s.code} tabIndex={0} role="region" aria-label={contentLabel(fileName)}>
      <pre className={s.gutter} aria-hidden="true">
        {numbers}
      </pre>
      <pre className={s.source}>
        {colored && colored !== 'plain' ? <SafeHtml key="color" as="code" className={s.paint} html={colored} /> : <code key="plain">{source}</code>}
      </pre>
    </div>
  );
}
