import type { ButtonHTMLAttributes } from 'react';
import { Icon, type IconName } from '../Icon';
import { LoadingDots } from '../LoadingDots';
import { type BtnSize, type BtnVariant, ICON_SIZE, buttonClass, busyDotsClass, contentClass } from './buttonClass';

/**
 * 기본 type="button" (폼 제출 버튼은 type="submit"을 넘긴다).
 * loading이면 disabled + aria-busy를 바로 걸고, 300ms 뒤 라벨 자리를 점 3개로 바꾼다 (design-a visual 10-1절).
 * 라벨 · 아이콘은 DOM에 둔 채 화면에서만 숨겨(opacity 0) 화면 읽기 이름과 버튼 폭 · 높이가 그대로다.
 * 로딩 중에는 disabled 모양(흐림)을 쓰지 않는다 — 평소 색 그대로 점 대비 3:1 이상.
 */
export function Button({
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  fullWidth = false,
  className,
  disabled,
  type = 'button',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: BtnVariant;
  size?: BtnSize;
  icon?: IconName;
  loading?: boolean;
  fullWidth?: boolean;
}) {
  return (
    <button
      type={type}
      className={buttonClass({ variant, size, fullWidth, busy: loading, className })}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      <span className={contentClass}>
        {icon ? <Icon name={icon} size={ICON_SIZE[size]} /> : null}
        {children}
      </span>
      {loading ? (
        <span className={busyDotsClass}>
          <LoadingDots size={size === 'xs' || size === 'sm' ? 'sm' : 'md'} />
        </span>
      ) : null}
    </button>
  );
}
