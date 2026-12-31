import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from '../cx';
import { Icon } from '../Icon';
import { VisuallyHidden } from '../VisuallyHidden';
import { createNumberMemory, rollNumber, type NumberMemory } from './rollNumber';
import styles from './BigStat.module.css';

/**
 * 값이 눈앞에서 바뀌면 굴러가는 숫자 (시각규격 38절 3항). 숫자가 아닌 값('—')이 끼면 바로 바뀐다.
 * 다른 대상의 숫자가 되는 자리(다른 회원의 프로필)는 부르는 쪽이 `key`로 가른다.
 */
function RollingValue({ value, memory }: { value: ReactNode; memory?: NumberMemory }) {
  const box = useRef<HTMLSpanElement>(null);
  const [own] = useState(createNumberMemory);
  const seen = memory ?? own;

  useLayoutEffect(() => {
    const before = seen.get();
    seen.set(typeof value === 'number' ? { value } : null);
    if (!box.current || !before || typeof value !== 'number') return;
    const roll = rollNumber(box.current, before, value);
    // 굴러가던 중에 값이 또 바뀌거나 사라지면 보이던 자리를 적어 둔다 → 다음은 거기서 이어 간다
    return () => {
      const stopped = roll?.stop();
      if (stopped) seen.set(stopped);
    };
  }, [value, seen]);

  return (
    <span ref={box} className={styles.num}>
      <span className={styles.val}>{value}</span>
    </span>
  );
}

/**
 * 라벨 + 큰 숫자 ("2 / 3일"). check면 라벨 옆 초록 체크(조건 채움).
 * memory: 받는 동안 뼈대가 되어 이 부품이 사라지는 화면(주간 활동)만 준다 — 남아 있는 부모가 앞 값을 들고 있는다
 */
export function BigStat({
  label,
  value,
  unit,
  check,
  size = 'lg',
  memory,
}: {
  label: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  check?: boolean;
  size?: 'md' | 'lg';
  memory?: NumberMemory;
}) {
  return (
    <div>
      <div className={styles.kl}>
        {label}
        {check ? (
          <span className={styles.check}>
            <Icon name="check" size={14} strokeWidth={2.4} />
            <VisuallyHidden>채웠어요</VisuallyHidden>
          </span>
        ) : null}
      </div>
      <div className={cx(styles.big, size === 'md' && styles.md)}>
        <RollingValue value={value} memory={memory} />
        {unit ? <small>{unit}</small> : null}
      </div>
    </div>
  );
}
