import type { ReactNode } from 'react';
import { cx } from '../cx';
import styles from './PageContainer.module.css';

/**
 * 본문 폭 700 · 960(기본) · 1120 — 콘텐츠 폭 기준이고 좌우 패딩 24(모바일 16)는 바깥에 더한다.
 * data-page-width로 AppLayout의 경로 표시 줄이 같은 폭 · 같은 시작선을 쓴다 (QA 2-7, design-a visual 4-1절).
 */
export function PageContainer({ width = 'lg', children }: { width?: 'md' | 'lg' | 'xl'; children: ReactNode }) {
  return (
    <div className={cx(styles.container, styles[width])} data-page-width={width}>
      {children}
    </div>
  );
}
