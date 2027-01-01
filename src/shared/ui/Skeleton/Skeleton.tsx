import type { ReactNode } from 'react';
import { cx } from '../cx';
import { VisuallyHidden } from '../VisuallyHidden';
import styles from './Skeleton.module.css';

const toCss = (v: number | string | undefined) => (typeof v === 'number' ? `${v}px` : v);

/** 불러오는 동안의 회색 블록. 혼자서는 스크린리더에 안 읽힌다. */
export function Skeleton({ width = '100%', height = 14, radius }: { width?: number | string; height?: number | string; radius?: number }) {
  return (
    <span
      className={styles.sk}
      style={{ width: toCss(width), height: toCss(height), borderRadius: radius }}
      aria-hidden="true"
      data-skeleton=""
    />
  );
}

/**
 * 글자가 정하는 높이는 실제 부품(children)을 숨겨 자리만 잡고, 그 자리 왼쪽 가운데에 회색 줄을 놓는다 (시각규격 8절 C-8).
 * 읽기에서 빼는 것(aria-hidden)은 쓰는 쪽이 뼈대 전체에 건다.
 */
export function Hold({ width, height, children }: { width: number; height: number; children: ReactNode }) {
  return (
    // 숨긴 글자가 짧아도 회색 줄은 정한 폭 그대로
    <div className={styles.holdBox} style={{ minWidth: width }}>
      <div className={styles.hold}>{children}</div>
      <span className={styles.holdBar}>
        <Skeleton width={width} height={height} />
      </span>
    </div>
  );
}

/** 프리셋 공통 — "불러오는 중이에요"를 한 번만 알린다 */
function Busy({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={className} role="status" aria-busy="true">
      <VisuallyHidden>불러오는 중이에요.</VisuallyHidden>
      {children}
    </div>
  );
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <Busy className={styles.list}>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className={styles.listRow} aria-hidden="true">
          <Skeleton width={68} height={24} />
          <span className={styles.grow}>
            <Skeleton width={`${55 + ((i * 17) % 35)}%`} height={16} />
          </span>
          <Skeleton width={72} height={14} />
        </div>
      ))}
    </Busy>
  );
}

/** 카드 한 칸의 높이를 정하는 것 — 글자 한 줄 · 배지 · 사진 · 버튼 · 두 줄(누름 44) */
type CardCell = 'text' | 'badge' | 'photo' | 'button' | 'tall';

/**
 * 767 이하에서는 DataTable이 줄마다 카드로 쌓이므로 뼈대도 카드로 쌓는다 — 받은 뒤 아래가 밀리지 않게 (시각규격 8절 C-8).
 * card: 칸 차례대로 그 칸에 놓일 것. 적지 않은 칸은 글자 한 줄이다.
 * folded: 카드가 아니라 한 줄로 접히는 줄 수, 뒤에서부터 (주간 활동의 활동 없는 날). 768 이상은 둘과 상관없이 표 모양이다.
 */
export function TableSkeleton({ rows = 5, cols = 4, card = [], folded = 0 }: { rows?: number; cols?: number; card?: readonly CardCell[]; folded?: number }) {
  const cells = (h: number) =>
    Array.from({ length: cols }, (_, c) => (
      <span key={c} className={cx(styles.tCell, styles[card[c] ?? 'text'])}>
        {c === 0 ? null : (
          <span className={styles.tLabel}>
            <Skeleton width={40} height={12} />
          </span>
        )}
        <Skeleton width={c === 0 ? '80%' : '50%'} height={h} />
      </span>
    ));
  return (
    <Busy className={styles.table}>
      <div className={`${styles.tRow} ${styles.tHead}`} aria-hidden="true">
        {cells(12)}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className={cx(styles.tRow, r >= rows - folded && styles.folded)} aria-hidden="true">
          {cells(16)}
        </div>
      ))}
    </Busy>
  );
}

export function CardSkeleton({ height = 160 }: { height?: number }) {
  return (
    <Busy className={styles.card}>
      <div style={{ minHeight: height - 44, display: 'flex', flexDirection: 'column', gap: 12 }} aria-hidden="true">
        <Skeleton width="40%" height={18} />
        <Skeleton width="90%" />
        <Skeleton width="70%" />
      </div>
    </Busy>
  );
}

/** 제목 + 카드 2 + 목록 — QueryBoundary 기본 */
export function PageSkeleton() {
  return (
    <Busy className={styles.page}>
      <div aria-hidden="true" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <Skeleton width={220} height={30} />
        <Skeleton width={320} height={14} />
      </div>
      <div className={styles.cards} aria-hidden="true">
        <SkeletonCardBlock />
        <SkeletonCardBlock />
      </div>
      <div className={styles.list} aria-hidden="true">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className={styles.listRow}>
            <span className={styles.grow}>
              <Skeleton width={`${50 + i * 10}%`} height={16} />
            </span>
            <Skeleton width={64} height={14} />
          </div>
        ))}
      </div>
    </Busy>
  );
}

function SkeletonCardBlock() {
  return (
    <div className={styles.card}>
      <Skeleton width="45%" height={16} />
      <Skeleton width="30%" height={36} />
      <Skeleton width="80%" />
    </div>
  );
}
