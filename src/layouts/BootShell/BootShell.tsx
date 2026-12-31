import { tokenStore } from '@/shared/api/tokenStore';
import { cx } from '@/shared/ui/cx';
import { Logo, VisuallyHidden } from '@/shared/ui';
import styles from './BootShell.module.css';

/**
 * 세션 · 첫 화면 코드를 기다리는 동안의 로고 바 (QA 2-3, design-a visual 4-3절 · design-b flow-copy 2-3절).
 * index.html의 정적 뼈대와 같은 모양 · 같은 위치라 React가 그려도 화면이 바뀌지 않는다.
 * 지연 없이 바로 그린다 — 기다렸다 그리면 [정적 바 → 빈 화면 → 바] 순서로 깜빡인다.
 * 눌리지 않는 가짜 조작 요소(☰ · 메뉴 · 검색 · 글쓰기 · 아바타)는 그리지 않는다.
 */
export function BootShell() {
  // 토큰이 있는지만 본다(값은 쓰지 않는다). 있으면 AppLayout 헤더의 로고 자리에 둔다
  const app = tokenStore.get() != null;
  return (
    <div className={styles.shell}>
      <div className={cx(styles.bar, app && styles.app)} role="status">
        <Logo compact={app} />
        <VisuallyHidden>불러오는 중이에요.</VisuallyHidden>
      </div>
    </div>
  );
}
