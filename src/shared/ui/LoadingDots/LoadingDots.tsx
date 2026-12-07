import { cx } from '../cx';
import styles from './LoadingDots.module.css';

export type LoadingDotsSize = 'sm' | 'md' | 'page';

/**
 * 점 3개가 차례로 커지고 진해지는 진행 표시 (design-a visual 10-1절). 장식이라 화면 읽기에서는 숨긴다 —
 * 진행 중이라는 사실은 쓰는 쪽이 aria-busy · role="status" 문구로 알린다.
 * 크기: sm 5/3(버튼 xs · sm) · md 6/4(버튼 md · lg) · page 10/6(로그인 처리 화면). 색은 currentColor.
 */
export function LoadingDots({ size = 'md', className }: { size?: LoadingDotsSize; className?: string }) {
  return (
    <span className={cx(styles.dots, styles[size], className)} aria-hidden="true" data-loading-dots={size}>
      <i />
      <i />
      <i />
    </span>
  );
}
