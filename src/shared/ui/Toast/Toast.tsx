import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cx } from '../cx';
import { Icon } from '../Icon';
import styles from './Toast.module.css';
import { type ToastApi, ToastContext } from './toastContext';
import { useKeyboardTop } from './useKeyboardTop';

type Tone = 'success' | 'error' | 'info';
type Item = { id: number; tone: Tone; message: string; closing?: boolean };

const DURATION = 3000;
const MAX = 3;
const ICON = { success: 'check', error: 'alert', info: 'info' } as const;

/** 알림 하나. closing이 되면 닫히는 움직임이 끝난 뒤 onClosed를 부른다. 움직임이 없으면(움직임 줄이기 · jsdom) 그리기 전에 바로 부른다. */
function ToastItem({ item, onClosed }: { item: Item; onClosed: (id: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const { id, tone, message, closing } = item;
  useLayoutEffect(() => {
    if (!closing) return;
    const running = ref.current?.getAnimations?.() ?? [];
    if (running.length === 0) onClosed(id);
    else void Promise.allSettled(running.map((a) => a.finished)).then(() => onClosed(id));
  }, [closing, id, onClosed]);
  return (
    <div ref={ref} className={cx(styles.toast, styles[tone])} data-tone={tone} data-closing={closing ? '' : undefined}>
      <Icon name={ICON[tone]} size={16} />
      <span>{message}</span>
    </div>
  );
}

/** 토스트 공급자. 알림 영역(aria-live)은 늘 그려 두고 내용만 바꾼다 — 그래야 스크린리더가 읽는다. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Item[]>([]);
  const keyboardTop = useKeyboardTop(items.length > 0);
  const nextId = useRef(0);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  /** 닫기 시작. 목록에서 먼저 빼면 useKeyboardTop이 꺼져 닫히는 도중에 아래로 튄다 — 빼는 것은 remove */
  const close = useCallback((id: number) => {
    timers.current.delete(id);
    setItems((xs) => xs.map((x) => (x.id === id ? { ...x, closing: true } : x)));
  }, []);
  const remove = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);

  const push = useCallback(
    (tone: Tone, message: string) => {
      nextId.current += 1;
      const id = nextId.current;
      // 같은 문구가 이미 떠 있으면 새로 띄우며 바꾼다(쌓이지 않게). 닫히던 것은 바로 뺀다
      setItems((xs) =>
        [...xs.filter((x) => !x.closing && !(x.tone === tone && x.message === message)), { id, tone, message }].slice(-MAX),
      );
      timers.current.set(
        id,
        setTimeout(() => close(id), DURATION),
      );
    },
    [close],
  );

  useEffect(() => {
    const map = timers.current;
    return () => {
      map.forEach((t) => clearTimeout(t));
      map.clear();
    };
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      success: (m) => push('success', m),
      error: (m) => push('error', m),
      info: (m) => push('info', m),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {createPortal(
        <div
          className={styles.region}
          role="status"
          aria-live="polite"
          data-top={keyboardTop === null ? undefined : ''}
          style={keyboardTop === null ? undefined : { top: keyboardTop, bottom: 'auto' }}
        >
          {items.map((t) => (
            <ToastItem key={t.id} item={t} onClosed={remove} />
          ))}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}
