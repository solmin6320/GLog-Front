import { cx } from '../cx';
import styles from './Button.module.css';

export type BtnVariant = 'primary' | 'outline' | 'danger' | 'text' | 'dark';
export type BtnSize = 'xs' | 'sm' | 'md' | 'lg'; // 28 · 32 · 40 · 52px

export const ICON_SIZE: Record<BtnSize, number> = { xs: 13, sm: 14, md: 15, lg: 16 };

/** 처리 중 모양: 'dots' 라벨 자리에 점 3개(10-1절, 기본) · 'spin' 라벨 그대로 아이콘만 회전(14절 V4) */
export type LoadingStyle = 'dots' | 'spin';

export function buttonClass(o: {
  variant: BtnVariant;
  size: BtnSize;
  fullWidth?: boolean;
  busy?: boolean;
  spin?: boolean;
  className?: string;
}) {
  return cx(
    styles.btn,
    styles[o.variant],
    o.size !== 'md' && styles[o.size],
    o.fullWidth && styles.full,
    o.busy && styles.busy,
    o.busy && o.spin && styles.spinMode,
    o.className,
  );
}

/** 라벨 · 아이콘 묶음 — 로딩 중에는 화면에서만 숨긴다(자리 · 화면 읽기 이름 유지) */
export const contentClass = styles.content;
/** 로딩 점 3개 자리 — 버튼 전체 위에 가운데 정렬 */
export const busyDotsClass = styles.busyDots;
/** 처리 중 아이콘 회전(loadingStyle 'spin') — 300ms 뒤 시작, 0.8s · reduce 2.4s */
export const spinIconClass = styles.spinIcon;
