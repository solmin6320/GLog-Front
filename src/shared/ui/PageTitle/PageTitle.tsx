import type { ReactNode } from 'react';
import { useMarkPageHeading } from '@/shared/lib/pageHeading';
import { cx } from '../cx';
import styles from './PageTitle.module.css';

/**
 * h1 제목 + 보조 문구. meta는 제목 바로 옆(예: '공개' 배지), actions는 오른쪽(좁으면 아래로 줄바꿈).
 * mark는 제목 묶음 왼쪽의 56 표시(팀 화면 머리, 시각규격 32절 3항). 없으면 아무것도 달라지지 않는다.
 * actionsBelow면 actions가 제목 옆에 들어갈 폭이어도 늘 제목 아래 한 줄을 쓴다 — 버튼 폭이 나중에 바뀌어도 아래 내용이 밀리지 않는다 (시각규격 37절 2항).
 * 떠 있는 동안 화면 제목 h1이 있다고 알린다 — 같은 화면의 예외 상태(FullState)는 h2로 그린다.
 */
export function PageTitle({
  title,
  sub,
  actions,
  actionsBelow = false,
  meta,
  mark,
}: {
  title: ReactNode;
  sub?: ReactNode;
  actions?: ReactNode;
  actionsBelow?: boolean;
  meta?: ReactNode;
  mark?: ReactNode;
}) {
  useMarkPageHeading();
  const text = (
    <>
      <div className={styles.row}>
        <h1 className={styles.pt}>{title}</h1>
        {meta}
      </div>
      {sub ? <p className={styles.sub}>{sub}</p> : null}
    </>
  );
  return (
    <div className={styles.head}>
      {mark ? (
        <div className={styles.marked}>
          {mark}
          <div className={styles.text}>{text}</div>
        </div>
      ) : (
        <div className={styles.main}>{text}</div>
      )}
      {actions ? <div className={cx(styles.actions, actionsBelow && styles.below)}>{actions}</div> : null}
    </div>
  );
}
