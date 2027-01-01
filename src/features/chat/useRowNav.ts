import { useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type RefObject } from 'react';
import { isFocusLost } from './useHandOver';

export const rowsIn = (el: HTMLElement | null) => Array.from(el?.querySelectorAll<HTMLElement>('[data-row]') ?? []);

/**
 * 메시지 줄의 키보드 이동과 초점 (흐름문구 49-14) — 대화와 답글이 같다. Tab으로 한 번 들어오면 가장 새 줄이고 ↑↓ · Home · End로 옮긴다. Esc는 입력칸.
 * 초점이 있던 줄이나 버튼이 사라지면 가까운 줄로 옮긴다.
 */
export function useRowNav({
  keys,
  boxRef,
  listRef,
  focusField,
}: {
  /** 그리는 차례의 줄 열쇠(data-row) */
  keys: readonly string[];
  boxRef: RefObject<HTMLElement | null>;
  listRef: RefObject<HTMLElement | null>;
  focusField: () => void;
}) {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const tabKey = activeKey !== null && keys.includes(activeKey) ? activeKey : keys[keys.length - 1];

  const onFocus = (e: FocusEvent<HTMLElement>) => {
    const row = e.target.closest<HTMLElement>('[data-row]');
    if (row) setActiveKey(row.dataset.row ?? null);
  };
  const onBlur = (e: FocusEvent<HTMLElement>) => {
    if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setActiveKey(null);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || target.closest('textarea')) return;
    const rows = rowsIn(listRef.current);
    const at = rows.indexOf(target.closest<HTMLElement>('[data-row]')!);
    if (at < 0) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      return focusField();
    }
    const to = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: rows.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = rows[Math.max(0, Math.min(rows.length - 1, to))]!;
    next.focus({ preventScroll: true });
    next.scrollIntoView({ block: 'nearest' });
    // 첫 줄에서는 그 위의 [더 보기]까지, 마지막 줄에서는 그 아래까지 보인다
    const box = boxRef.current!;
    if (next === rows[0]) box.scrollTop = 0;
    else if (next === rows[rows.length - 1]) box.scrollTop = box.scrollHeight;
  };

  // 초점이 있던 줄이 삭제됐다 → 다음 줄, 없으면 앞 줄, 없으면 입력칸
  const keysBefore = useRef(keys);
  const goneKey = useRef<string | null>(null);
  /** 초점이 있던 [더 보기]가 사라졌다 — 그때의 맨 아래 줄 뒤(after)나 목록의 첫 줄로 */
  const buttonGone = useRef<{ after: string | null } | null>(null);
  useLayoutEffect(() => {
    const before = keysBefore.current;
    keysBefore.current = keys;
    const gone = goneKey.current;
    const button = buttonGone.current;
    goneKey.current = null;
    buttonGone.current = null;
    if (!isFocusLost()) return;
    const rows = rowsIn(listRef.current);
    if (button) {
      const at = button.after === null ? 0 : rows.findIndex((el) => el.dataset.row === button.after) + 1;
      return (rows[at] ?? rows[rows.length - 1])?.focus({ preventScroll: true });
    }
    if (gone === null) return;
    const at = before.indexOf(gone);
    const next = before.slice(at + 1).find((k) => keys.includes(k)) ?? before.slice(0, at).reverse().find((k) => keys.includes(k));
    const row = rows.find((el) => el.dataset.row === next);
    if (row) row.focus({ preventScroll: true });
    else focusField();
  });

  return {
    tabKey,
    handlers: { onFocus, onBlur, onKeyDown },
    rowGone: (key: string) => {
      goneKey.current = key;
    },
    /** 맨 위의 버튼이 사라졌다 */
    topButtonGone: () => {
      buttonGone.current = { after: null };
    },
    /** 맨 아래의 버튼이 사라졌다. 그 위의 마지막 줄이 last였다 */
    bottomButtonGone: () => {
      buttonGone.current = { after: keysBefore.current[keysBefore.current.length - 1] ?? null };
    },
  };
}
