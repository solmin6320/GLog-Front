import type { ReactNode, Ref } from 'react';
import styles from './SectionHeader.module.css';

/**
 * focusTarget: 화면 안에서 자리를 옮긴 뒤 커서를 받을 제목 (PR-03, 흐름문구 41-11). Tab 차례에는 들지 않는다.
 * titleRef: 화면이 직접 커서를 옮길 제목 (38-18 ① 누른 뒤). focusTarget과 달리 자리를 옮길 때는 받지 않는다
 */
export function SectionHeader({
  title,
  right,
  as: H = 'h2',
  id,
  focusTarget = false,
  titleRef,
}: {
  title: ReactNode;
  right?: ReactNode;
  as?: 'h2' | 'h3';
  id?: string;
  focusTarget?: boolean;
  titleRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <div className={styles.sh}>
      <H ref={titleRef} className={styles.title} id={id} tabIndex={focusTarget || titleRef ? -1 : undefined} data-focus-target={focusTarget ? '' : undefined}>
        {title}
      </H>
      {right ? <div className={styles.right}>{right}</div> : null}
    </div>
  );
}
