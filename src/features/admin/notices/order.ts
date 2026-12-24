import { parseServerDateTime } from '@/shared/lib/kst';
/** EX-AD01-02 시스템 고정 공지(잔디 인정 규칙 · 레포 보기와 저작권) — [삭제] 대신 이유를 보인다. 둘 다 맞는 말이어야 해서 공지 내용은 말하지 않는다 */
export const SYSTEM_NOTICE_HINT = '고정 공지는 삭제할 수 없어요.';

/**
 * 고정 공지 먼저, 그다음 최신순 (②-4 ⑥ · 서버 notices와 같은 표시 순서).
 * 고정을 바꾸면 서버 순서를 다시 받기 전에도 바로 맨 위로 옮겨 보이게 한다.
 */
export function sortNotices<T extends { id: string; isPinned: boolean; createdAt: string }>(nodes: readonly T[]): T[] {
  return [...nodes].sort(
    (a, b) =>
      Number(b.isPinned) - Number(a.isPinned) ||
      parseServerDateTime(b.createdAt) - parseServerDateTime(a.createdAt) ||
      Number(b.id) - Number(a.id),
  );
}
