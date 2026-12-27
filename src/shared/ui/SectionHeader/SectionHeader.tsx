import type { ReactNode } from 'react';
import styles from './SectionHeader.module.css';

/** focusTarget: 화면 안에서 자리를 옮긴 뒤 커서를 받을 제목 (PR-03, 흐름문구 41-11). Tab 차례에는 들지 않는다 */
export function SectionHeader({
  title,
  right,
  as: H = 'h2',
  id,
  focusTarget = false,
}: {
  title: ReactNode;
  right?: ReactNode;
  as?: 'h2' | 'h3';
  id?: string;
  focusTarget?: boolean;
}) {
  return (
    <div className={styles.sh}>
      <H className={styles.title} id={id} {...(focusTarget ? { tabIndex: -1, 'data-focus-target': '' } : {})}>
        {title}
      </H>
      {right ? <div className={styles.right}>{right}</div> : null}
    </div>
  );
}
