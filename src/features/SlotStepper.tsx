import type { ReactNode, Ref } from 'react';
import { Button } from '@/shared/ui';
import s from './SlotStepper.module.css';

/**
 * 막대그래프에서 고른 칸의 줄 — ‹ 글 ›. useSlotPicker와 짝이다 (활동 내역의 '고른 날' · '고른 달', GitHub 호출 기록의 '고른 시간').
 * 끝에 닿은 버튼은 aria-disabled로 두어 초점을 잃지 않는다. 읽힐 문장(spoken)이 있는 동안 보이는 글자는 숨겨 두 번 읽히지 않게 한다.
 * 줄과 글의 모양은 쓰는 쪽이 정하고, 버튼 모양(보이는 32 · 누름 44)만 여기서 정한다
 */
export function SlotStepper({
  rowRef,
  className,
  textClassName,
  label,
  prev,
  next,
  index,
  lastIndex,
  spoken,
  onStep,
  children,
}: {
  rowRef: Ref<HTMLDivElement>;
  className?: string;
  textClassName?: string;
  /** 묶음 이름 */
  label: string;
  prev: string;
  next: string;
  index: number;
  lastIndex: number;
  spoken: string | null;
  onStep: (to: number) => void;
  children: ReactNode;
}) {
  const button = (icon: 'chevL' | 'chevR', name: string, enabled: boolean, to: number) => (
    <Button
      variant="outline"
      size="sm"
      icon={icon}
      className={s.btn}
      aria-label={name}
      aria-disabled={enabled ? undefined : true}
      onClick={() => {
        if (enabled) onStep(to);
      }}
    />
  );
  return (
    <div ref={rowRef} className={className} role="group" aria-label={label}>
      {button('chevL', prev, index > 0, index - 1)}
      <p className={textClassName} aria-hidden={spoken !== null ? true : undefined}>
        {children}
      </p>
      {button('chevR', next, index < lastIndex, index + 1)}
      <p className="visually-hidden" aria-live="polite">
        {spoken}
      </p>
    </div>
  );
}
