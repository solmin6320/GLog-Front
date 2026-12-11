import type { MouseEvent } from 'react';
import s from './SkipLink.module.css';

/** 본문 랜드마크 id — AppLayout · BareLayout의 <main>이 같이 쓴다 */
export const MAIN_ID = 'main';

/**
 * QA 3-1 "본문 바로가기" — 레이아웃의 첫 Tab 대상. 포커스를 받을 때만 보인다.
 * 주소에 #main을 남기지 않도록(라우터 위치 · 스크롤 복원이 바뀌지 않게) 기본 이동을 막고 본문에 직접 포커스를 옮긴다.
 */
export function SkipLink({ inert }: { inert?: boolean }) {
  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    const main = document.getElementById(MAIN_ID);
    if (!main) return;
    e.preventDefault();
    main.focus();
    main.scrollIntoView({ block: 'start' });
  };
  return (
    <a href={`#${MAIN_ID}`} className={s.skip} onClick={onClick} inert={inert}>
      본문 바로가기
    </a>
  );
}
