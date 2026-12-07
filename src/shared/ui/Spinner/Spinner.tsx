import { LoadingDots } from '../LoadingDots';
import styles from './Spinner.module.css';

/**
 * 진행 표시(점 3개) + 문구. AU-02(로그인 처리 중) 전용 — 다른 화면은 스켈레톤을 쓴다.
 * 버튼 로딩과 같은 점 3개(design-a visual 10-1절, 사용자 결정 2026-12-08). 보여 줄 다른 것이 없는 화면이라 지연 없이 바로 그린다.
 */
export function Spinner({ label }: { label: string }) {
  return (
    <div className={styles.wrap} role="status">
      <LoadingDots size="page" className={styles.dots} />
      <span>{label}</span>
    </div>
  );
}
