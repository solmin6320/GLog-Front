import { useCallback, useEffect, useRef } from 'react';

/**
 * 그 자리에서 고치는 칸을 닫으면 커서를 그 칸을 연 [수정]으로 돌려놓는다 — 칸과 함께 body로 떨어지지 않게.
 *
 *   const { fieldRef, buttonRef, closing } = useEditFocus(editing);
 *   칸   → <form ref={fieldRef}>
 *   버튼 → <button ref={buttonRef}>            // 칸이 열린 동안 없어도 된다
 *   닫기 → closing(); setEditing(false);
 *
 * 저장하는 동안 다른 칸으로 옮겨 갔으면 그 커서를 뺏지 않는다.
 * 보류 상자의 커서 규칙(흐름문구 43-14 ④)은 칸이 남아 있을 때의 것이라 겹치지 않는다 — 칸이 닫히면 상자도 저장 버튼도 함께 없다.
 */
export function useEditFocus(open: boolean) {
  const fieldRef = useRef<HTMLFormElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const goBack = useRef(false);

  const closing = useCallback(() => {
    const at = document.activeElement;
    goBack.current = !at || at === document.body || fieldRef.current?.contains(at) === true;
  }, []);

  useEffect(() => {
    if (open || !goBack.current) return;
    goBack.current = false;
    buttonRef.current?.focus();
  }, [open]);

  return { fieldRef, buttonRef, closing };
}
