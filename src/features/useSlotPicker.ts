import { type KeyboardEvent, type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';

/** 말풍선이 열린 칸과 연 방법 */
export type SlotTip = { index: number; source: 'hover' | 'pin' | 'focus' | 'touch' } | null;

/** 누른 채 이만큼 지나면(ms) 움직이지 않아도 말풍선을 연다 — 그 전에 세로로 움직이면 스크롤이라 말풍선이 깜박이지 않는다 */
const HOLD_MS = 150;
/** 가로 · 세로를 정하는 움직임(px) */
const TOUCH_SLOP = 6;
/** 손을 뗀 뒤 브라우저가 이어 보내는 focus · click을 같은 터치로 보는 시간(ms) */
const TOUCH_ECHO_MS = 700;

/** 손가락 · 펜 동작 하나. wait 방향을 아직 모름 · hold 멈춘 채 누름 · scrub 문지르기 · scroll 세로 스크롤(이번 동작은 끝까지 넘긴다) */
type Touch = { id: number; x: number; y: number; mode: 'wait' | 'hold' | 'scrub' | 'scroll'; before: number; timer: number };

/**
 * 막대그래프에서 칸 하나 고르기 — 활동 내역 그래프(시각규격 16-5)와 관리자 GitHub 호출 기록이 같이 쓴다.
 * 탭 한 자리(고른 칸) · 화살표 · Home/End · 누르기 · 손가락과 펜으로 문지르기 · ‹ › 버튼(SlotStepper).
 * - count: 버튼 수(화살표가 닿는 칸). lastIndex: 문지르기와 ‹ ›가 닿는 마지막 칸
 * - indexAt: 그래프 왼쪽 끝에서 잰 px → 칸. gap은 열 간격
 * - tips가 false면 말풍선을 열지 않는다(고른 칸의 글이 늘 보이는 그래프)
 * 쓰는 쪽은 그래프 자리에 hitsRef · hitsProps, 칸 버튼에 hitRef(i) · hitProps(i), 고른 칸 줄에 rowRef를 단다.
 */
export function useSlotPicker({
  count,
  lastIndex,
  selected,
  onSelect,
  indexAt: toIndex,
  sentence,
  tips = true,
}: {
  count: number;
  lastIndex: number;
  selected: number;
  onSelect: (index: number) => void;
  indexAt: (x: number, width: number, gap: number) => number;
  /** 칸 하나의 읽기 문장 */
  sentence: (index: number) => string;
  tips?: boolean;
}) {
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const hitsRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const touch = useRef<Touch | null>(null);
  const touchEndedAt = useRef(-Infinity);
  /** 마우스가 들어왔지만 아직 움직임을 보지 못한 열 */
  const enteredAt = useRef<number | null>(null);
  const [openTip, setTip] = useState<SlotTip>(null);
  const tip = tips ? openTip : null;
  /** 화면 읽기에 읽힐 칸 — 이전 · 다음 버튼으로 바꿀 때만 채운다. 문지르기 · 키보드는 비운다(키보드는 열 이름이 읽힌다) */
  const [said, setSaid] = useState<string | null>(null);
  const select = (i: number) => {
    setSaid(null);
    onSelect(i);
  };

  // 누름으로 연 툴팁은 카드 밖을 누르면 닫힌다(저절로 닫히지 않는다, 16-5)
  useEffect(() => {
    if (tip?.source !== 'pin') return;
    const onDown = (e: PointerEvent) => {
      const card = hitsRef.current?.closest('[data-card]');
      if (card && e.target instanceof Node && !card.contains(e.target)) setTip(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [tip?.source]);

  // 가로로 정해진 동작 동안 세로 스크롤을 막는다 — touch-action: pan-y는 도중에 아래로 꺾으면 스크롤로 넘어가는 브라우저가 있다.
  // React의 touchmove는 passive라 직접 단다
  useEffect(() => {
    const el = hitsRef.current;
    if (!el) return;
    const onTouchMove = (e: TouchEvent) => {
      if (touch.current?.mode === 'scrub' && e.cancelable) e.preventDefault();
    };
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      el.removeEventListener('touchmove', onTouchMove);
      window.clearTimeout(touch.current?.timer);
      touch.current = null;
    };
  }, []);

  const indexAt = (clientX: number) => {
    const el = hitsRef.current;
    if (!el) return selected;
    const box = el.getBoundingClientRect();
    return toIndex(clientX - box.left, box.width, parseFloat(getComputedStyle(el).columnGap) || 0);
  };
  const scrubTo = (clientX: number) => {
    const i = indexAt(clientX);
    select(i);
    setTip((t) => (t?.source === 'touch' && t.index === i ? t : { index: i, source: 'touch' }));
  };
  const onPointerDown = (e: ReactPointerEvent) => {
    if (e.pointerType === 'mouse' || !e.isPrimary) return;
    window.clearTimeout(touch.current?.timer);
    const x = e.clientX;
    const timer = window.setTimeout(() => {
      if (touch.current?.mode !== 'wait') return;
      touch.current.mode = 'hold';
      scrubTo(x);
    }, HOLD_MS);
    touch.current = { id: e.pointerId, x, y: e.clientY, mode: 'wait', before: selected, timer };
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    const t = touch.current;
    if (!t || t.id !== e.pointerId || t.mode === 'scroll') return;
    if (t.mode !== 'scrub') {
      const dx = Math.abs(e.clientX - t.x);
      const dy = Math.abs(e.clientY - t.y);
      if (Math.max(dx, dy) < TOUCH_SLOP) return;
      window.clearTimeout(t.timer);
      if (dy > dx) {
        undoHold(t);
        t.mode = 'scroll';
        return;
      }
      t.mode = 'scrub';
      // 펜은 저절로 붙잡히지 않는다 — 그래프 밖으로 나가도 이어서 받는다
      hitsRef.current?.setPointerCapture?.(e.pointerId);
    }
    scrubTo(e.clientX);
  };
  /** 누르고 있다가 스크롤로 바뀌면 고른 날을 되돌린다 */
  const undoHold = (t: Touch) => {
    if (t.mode !== 'hold') return;
    select(t.before);
    setTip(null);
  };
  const onPointerEnd = (e: ReactPointerEvent) => {
    const t = touch.current;
    if (!t || t.id !== e.pointerId) return;
    window.clearTimeout(t.timer);
    touch.current = null;
    touchEndedAt.current = e.timeStamp;
    if (t.mode === 'scroll') return;
    if (e.type === 'pointercancel' && t.mode !== 'scrub') {
      undoHold(t);
      return;
    }
    // 취소 이벤트의 좌표는 0일 수 있어 마지막으로 고른 날을 그대로 둔다
    const i = e.type === 'pointercancel' ? null : indexAt(e.clientX);
    if (i !== null) select(i);
    // 손을 떼면 말풍선은 닫고 띠 · '고른 날' 줄이 남는다. 그 줄이 없는 화면(터치되는 마우스 PC)에서는 말풍선을 그대로 둔다
    const rowShown = rowRef.current !== null && getComputedStyle(rowRef.current).display !== 'none';
    setTip((prev) => (rowShown ? null : i !== null ? { index: i, source: 'pin' } : prev && { ...prev, source: 'pin' }));
  };
  /** 터치에 이어 브라우저가 보내는 focus · click인가 — 고르기는 위에서 끝났으므로 넘긴다 */
  const isTouchEcho = (timeStamp: number) => touch.current !== null || timeStamp - touchEndedAt.current < TOUCH_ECHO_MS;

  const step = (to: number) => {
    const i = Math.max(0, Math.min(lastIndex, to));
    setTip(null);
    onSelect(i);
    setSaid(sentence(i));
  };

  const move = (to: number) => {
    const i = Math.max(0, Math.min(count - 1, to));
    select(i);
    btnRefs.current[i]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    if (e.key === 'ArrowRight') move(i + 1);
    else if (e.key === 'ArrowLeft') move(i - 1);
    else if (e.key === 'Home') move(0);
    else if (e.key === 'End') move(count - 1);
    else if (e.key === 'Escape') {
      // 툴팁만 닫고 포커스는 둔다. 열린 대화상자는 없으니 Esc를 여기서 끝낸다
      if (tip) {
        setTip(null);
        e.stopPropagation();
      }
      return;
    } else return;
    e.preventDefault();
  };

  return {
    tip,
    hitsRef,
    rowRef,
    step,
    /** 지금 고른 칸의 문장일 때만 — 뒤에서 값이 바뀌면 비운다 */
    spoken: said !== null && said === sentence(selected) ? said : null,
    /** 마우스가 그래프 밖으로 나갔다 */
    closeHover: (e: ReactPointerEvent) => {
      if (e.pointerType === 'mouse' && tip?.source === 'hover') setTip(null);
    },
    hitsProps: {
      onPointerDown,
      onPointerMove,
      onPointerUp: onPointerEnd,
      onPointerCancel: onPointerEnd,
      // 길게 누르면 뜨는 메뉴가 문지르기를 끊지 않게
      onContextMenu: (e: { preventDefault: () => void }) => {
        if (touch.current) e.preventDefault();
      },
    },
    hitRef: (i: number) => (el: HTMLButtonElement | null) => {
      btnRefs.current[i] = el;
    },
    hitProps: (i: number) => ({
      tabIndex: i === selected ? 0 : -1,
      'aria-label': sentence(i),
      onKeyDown: (e: KeyboardEvent<HTMLButtonElement>) => onKeyDown(e, i),
      onFocus: (e: { timeStamp: number }) => {
        if (isTouchEcho(e.timeStamp)) return;
        select(i);
        setTip((t) => (t?.source === 'pin' && t.index === i ? t : { index: i, source: 'focus' }));
      },
      onBlur: (e: { relatedTarget: EventTarget | null }) => {
        const next = e.relatedTarget;
        if (next instanceof HTMLElement && btnRefs.current.includes(next as HTMLButtonElement)) return;
        setTip((t) => (t?.source === 'focus' ? null : t));
      },
      onPointerEnter: (e: ReactPointerEvent) => {
        if (e.pointerType === 'mouse') enteredAt.current = i;
      },
      // 가만히 둔 마우스 밑에서 스크롤되거나 말풍선이 비켜도 브라우저는 '들어옴'을 보낸다(움직임은 보내지 않는다).
      // 그때 말풍선이 키보드 초점을 떠나지 않게, 들어온 뒤 실제로 움직였을 때 한 번만 올림으로 본다
      onPointerMove: (e: ReactPointerEvent) => {
        if (e.pointerType !== 'mouse' || enteredAt.current !== i) return;
        enteredAt.current = null;
        setTip((t) => (t?.source === 'pin' ? t : { index: i, source: 'hover' }));
      },
      onClick: (e: { timeStamp: number }) => {
        if (isTouchEcho(e.timeStamp)) return;
        select(i);
        setTip((t) => (t?.source === 'pin' && t.index === i ? null : { index: i, source: 'pin' }));
      },
    }),
  };
}
