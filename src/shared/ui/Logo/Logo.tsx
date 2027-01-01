import { Link } from 'react-router';
import { cx } from '../cx';
import styles from './Logo.module.css';

/** 2×2 잔디 마크 + '잔디로그'. to가 있으면 링크. compact면 359 이하에서 표시만 44 × 44 가운데에 보인다 — 글자는 읽기 이름으로 남는다 (시각규격 37절 14-5) */
export function Logo({ to, compact = false }: { to?: string; compact?: boolean }) {
  const inner = (
    <>
      <span className={styles.mark} aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </span>
      <span className={styles.text}>잔디로그</span>
    </>
  );
  return to ? (
    <Link to={to} className={cx(styles.logo, styles.link, compact && styles.compact)}>
      {inner}
    </Link>
  ) : (
    <span className={cx(styles.logo, compact && styles.compact)}>{inner}</span>
  );
}
