import type { ButtonHTMLAttributes, MouseEvent, Ref } from 'react';
import { Icon, type IconName } from '../Icon';
import { LoadingDots } from '../LoadingDots';
import {
  type BtnSize,
  type BtnVariant,
  type LoadingStyle,
  ICON_SIZE,
  buttonClass,
  busyDotsClass,
  contentClass,
  spinIconClass,
} from './buttonClass';

/**
 * 기본 type="button" (폼 제출 버튼은 type="submit"을 넘긴다).
 * loading이면 aria-disabled + aria-busy를 바로 걸고 **누름을 삼킨다**(폼 제출 · Enter 포함) — 두 번 눌려도 한 번만 보낸다.
 * disabled를 쓰지 않는 까닭: 누른 버튼이 꺼지는 순간 초점이 body로 떨어져, 서버가 거절한 뒤 키보드 · 화면 읽기가 자리를 잃는다.
 * 그래서 부르는 쪽이 disabled를 함께 줘도 처리 중에는 끄지 않는다. 처리 중 모양은 loadingStyle로 고른다.
 * - 'dots'(기본): 300ms 뒤 라벨 자리를 점 3개로 바꾼다 (design-a visual 10-1절).
 *   라벨 · 아이콘은 DOM에 둔 채 화면에서만 숨겨(opacity 0) 화면 읽기 이름과 버튼 폭 · 높이가 그대로다.
 * - 'spin': 라벨 · 아이콘을 그대로 두고 `icon`만 300ms 뒤부터 시계 방향으로 돈다 (14절 V4, 잔디 [새로고침]).
 *   `icon`이 없으면 돌릴 것이 없으니 'dots'로 그린다(14절 4항).
 * 로딩 중에는 disabled 모양(흐림)을 쓰지 않는다 — 평소 색 그대로 대비 3:1 이상.
 * aria-disabled를 직접 주면 흐리지만 누를 수 있는 버튼이다(시각규격 29절 1항) — 누르면 왜 안 되는지 알리는 자리로 보낸다.
 */
export function Button({
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  loadingStyle = 'dots',
  fullWidth = false,
  className,
  disabled,
  type = 'button',
  children,
  onClick,
  'aria-disabled': ariaDisabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: BtnVariant;
  size?: BtnSize;
  icon?: IconName;
  loading?: boolean;
  /** 처리 중 모양. 'spin'은 `icon`이 있을 때만 돌고, 없으면 'dots'로 그린다 */
  loadingStyle?: LoadingStyle;
  fullWidth?: boolean;
  /** 실제 button — 커서를 옮길 때 */
  ref?: Ref<HTMLButtonElement>;
}) {
  const spin = loading && loadingStyle === 'spin' && icon !== undefined;
  const swallow = (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
  };
  return (
    <button
      type={type}
      className={buttonClass({ variant, size, fullWidth, busy: loading, spin, className })}
      disabled={disabled && !loading}
      aria-disabled={loading || ariaDisabled || undefined}
      aria-busy={loading || undefined}
      {...rest}
      onClick={loading ? swallow : onClick}
    >
      <span className={contentClass}>
        {icon ? <Icon name={icon} size={ICON_SIZE[size]} className={spin ? spinIconClass : undefined} /> : null}
        {children}
      </span>
      {loading && !spin ? (
        <span className={busyDotsClass}>
          <LoadingDots size={size === 'xs' || size === 'sm' ? 'sm' : 'md'} />
        </span>
      ) : null}
    </button>
  );
}
