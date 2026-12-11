import { FullState, PageContainer, type FullStateKind } from '@/shared/ui';

/**
 * 가드가 본문을 대체할 때 (403 · 404 · 오류). URL은 그대로 두고 본문만 바꾼다 (요구사항 4-2).
 * 탭 제목은 FullState가 상태 이름으로 바꾼다 — 이전 화면 제목이 남지 않는다 (design-a visual 3-3절 · design-b flow-copy 1-6절).
 */
export function GuardState({ kind, onRetry }: { kind: FullStateKind; onRetry?: () => void }) {
  return (
    <PageContainer>
      <FullState kind={kind} onRetry={onRetry} />
    </PageContainer>
  );
}
