import styles from './CountBadge.module.css';

/**
 * 빨간 숫자 (시각규격 37절 3항) — 받은 초대 수, 안 읽은 메시지 수. 100부터 '99+', 0이거나 모르면(null) 그리지 않는다.
 * 읽지 않는다(aria-hidden). 센 수는 쓰는 쪽이 설명(aria-describedby)으로 그대로 읽는다: '안 읽은 메시지 137개'.
 */
export function CountBadge({ count }: { count: number | null | undefined }) {
  if (!count || count < 0) return null;
  return (
    <span className={styles.count} aria-hidden="true">
      {count > 99 ? '99+' : count}
    </span>
  );
}
