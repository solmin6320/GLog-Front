import { cx } from '../cx';
import styles from './Button.module.css';

export type BtnVariant = 'primary' | 'outline' | 'danger' | 'text' | 'dark';
export type BtnSize = 'xs' | 'sm' | 'md' | 'lg'; // 28 · 32 · 40 · 52px

export const ICON_SIZE: Record<BtnSize, number> = { xs: 13, sm: 14, md: 15, lg: 16 };

export function buttonClass(o: { variant: BtnVariant; size: BtnSize; fullWidth?: boolean; busy?: boolean; className?: string }) {
  return cx(
    styles.btn,
    styles[o.variant],
    o.size !== 'md' && styles[o.size],
    o.fullWidth && styles.full,
    o.busy && styles.busy,
    o.className,
  );
}

/** 라벨 · 아이콘 묶음 — 로딩 중에는 화면에서만 숨긴다(자리 · 화면 읽기 이름 유지) */
export const contentClass = styles.content;
/** 로딩 점 3개 자리 — 버튼 전체 위에 가운데 정렬 */
export const busyDotsClass = styles.busyDots;
