import type { ReactNode } from 'react';
import { Icon, type IconName } from '../Icon';
import { VisuallyHidden } from '../VisuallyHidden';
import { type BtnSize, type BtnVariant, ICON_SIZE, buttonClass } from './buttonClass';

/**
 * 버튼 모양의 바깥 링크 — 새 탭으로 연다. 끝에 `ext` 아이콘 + 화면 읽기 ", 새 탭에서 열려요"
 * (프로필 @github 링크와 같은 규칙, ProfileSections).
 */
export function ExternalLinkButton({
  href,
  variant = 'outline',
  size = 'md',
  icon,
  children,
  className,
  tabIndex,
}: {
  href: string;
  variant?: BtnVariant;
  size?: BtnSize;
  icon?: IconName;
  children: ReactNode;
  className?: string;
  tabIndex?: number;
}) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={buttonClass({ variant, size, className })} tabIndex={tabIndex}>
      {icon ? <Icon name={icon} size={ICON_SIZE[size]} /> : null}
      {children}
      <Icon name="ext" size={ICON_SIZE[size]} />
      <VisuallyHidden>, 새 탭에서 열려요</VisuallyHidden>
    </a>
  );
}
