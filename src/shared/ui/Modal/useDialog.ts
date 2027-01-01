import { type KeyboardEvent, type RefObject, useEffect, useRef } from 'react';
import { lockScroll } from '../scrollLock';
import { focusables } from './focusable';

/** 창이 하나라도 열려 있는 동안 body에 둔다 — 토스트가 창 아래 자리로 간다(Toast.module.css). 뒤 화면 스크롤 잠금은 전체 메뉴와 함께 센다(scrollLock.ts) */
const OPEN_CLASS = 'modal-open';
/** 열린 대화상자 스택 — Esc는 맨 위 것만 닫는다 */
const stack: symbol[] = [];

/**
 * 창의 초점 · Esc · 스크롤 잠금. 공용 창(Modal)과 화면을 덮는 사진 창(채팅)이 함께 쓴다.
 * 열리면 firstFocus에 초점, 맨 위 창일 때만 Esc → onClose, 닫히면 연 요소로 초점 복귀(onClosed를 주면 그것이 맡는다).
 * 돌려준 함수를 창의 onKeyDown에서 부르면 Tab이 창 안에서만 돈다.
 */
export function useDialog(o: {
  dialogRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  firstFocus: () => HTMLElement | null | undefined;
  onClosed?: () => void;
}): (e: KeyboardEvent) => void {
  const latest = useRef(o);
  useEffect(() => {
    latest.current = o;
  });

  // 첫 포커스 + 닫힐 때 포커스 복귀
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    latest.current.firstFocus()?.focus();
    return () => {
      const { onClosed } = latest.current;
      if (onClosed) onClosed();
      else if (opener && opener !== document.body && opener.isConnected) opener.focus();
    };
  }, []);

  // Esc(맨 위 대화상자만) + 스크롤 잠금
  useEffect(() => {
    const token = Symbol('dialog');
    stack.push(token);
    const unlock = lockScroll();
    document.body.classList.add(OPEN_CLASS);
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || stack[stack.length - 1] !== token) return;
      e.preventDefault();
      latest.current.onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      const i = stack.indexOf(token);
      if (i >= 0) stack.splice(i, 1);
      unlock();
      if (stack.length === 0) document.body.classList.remove(OPEN_CLASS);
    };
  }, []);

  return (e) => {
    if (e.key !== 'Tab') return;
    const dialog = o.dialogRef.current;
    const items = focusables(dialog);
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) {
      e.preventDefault();
      return;
    }
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === dialog)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };
}
