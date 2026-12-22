import { useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { TABS, tabScreenIndex } from './bottomTabs';
import { isFar, isHorizontal, isSelectingText, isSwipeBlocked, isZoomed, neighborTab, resist, shouldGo, SWIPE, type Sample } from './tabSwipe';

/**
 * rest 쉼 · drag 손가락을 따라감 · back 제자리로 돌아감 · leave 화면 밖으로 나감(새 화면이 올 때까지) · enter 새 화면이 나타남.
 * target: 드러난 자리에 보일 옆 탭(끝 탭이면 null). ready: 지금 떼면 옮겨지는 거리
 */
type View = { phase: 'rest' | 'drag' | 'back' | 'leave' | 'enter'; target: number | null; ready: boolean };
const REST: View = { phase: 'rest', target: null, ready: false };
const ENTER: View = { phase: 'enter', target: null, ready: false };

type Gesture = {
  id: number;
  x0: number;
  y0: number;
  /** 바로 앞 세로 자리 */
  y: number;
  dx: number;
  /** wait 아직 모름 · swipe 가로 · scroll 세로인데 브라우저가 스크롤하지 않는 각도 */
  mode: 'wait' | 'swipe' | 'scroll';
  reduce: boolean;
  samples: Sample[];
};

const watchZoom = (onChange: () => void) => {
  const viewport = window.visualViewport;
  viewport?.addEventListener('resize', onChange);
  return () => viewport?.removeEventListener('resize', onChange);
};

const viewportWidth = () => document.documentElement.clientWidth || window.innerWidth;

/**
 * 767 이하에서 하단 탭 화면을 손가락으로 옆으로 밀어 이웃 탭으로 간다 (흐름문구 36절 · 시각규격 24절).
 * 가는 곳 · 기록(push) · 스크롤은 탭을 누를 때와 같다. 판의 자리는 매 움직임마다 바뀌므로 state가 아니라 style로 바로 그린다.
 */
export function useTabSwipe() {
  const navigate = useNavigate();
  const { pathname, key } = useLocation();
  const index = tabScreenIndex(pathname);

  const stageRef = useRef<HTMLDivElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const x = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const muteClickUntil = useRef(0);

  const [view, setView] = useState<View>(REST);

  // 화면이 바뀌면(밀기 · 누르기 · 뒤로 가기) 판은 바로 제자리다. 밀어서 나갔을 때만 새 화면이 나타나는 움직임이 있다
  const [viewKey, setViewKey] = useState(key);
  if (viewKey !== key) {
    setViewKey(key);
    setView(view.phase === 'leave' ? ENTER : REST);
  }

  const paint = () => {
    const stage = stageRef.current;
    if (!stage) return;
    stage.style.transform = x.current ? `translateX(${x.current}px)` : '';
    // 헤더는 스크롤하면 화면 밖으로 나간다 — 드러난 자리는 지금 판이 보이는 곳부터
    if (gutterRef.current) gutterRef.current.style.top = `${Math.max(0, stage.getBoundingClientRect().top)}px`;
    const label = labelRef.current;
    if (!label) return;
    const gap = Math.abs(x.current);
    label.style.transform = `translateX(${x.current < 0 ? viewportWidth() - gap / 2 : gap / 2}px)`;
    label.style.opacity = String(Math.min(1, gap / SWIPE.labelFull));
  };

  useLayoutEffect(
    () => () => {
      clearTimeout(timer.current);
      gesture.current = null;
      x.current = 0;
    },
    [key],
  );
  useLayoutEffect(paint, [view]);

  const show = (next: View) =>
    setView((v) => (v.phase === next.phase && v.target === next.target && v.ready === next.ready ? v : next));

  const release = (g: Gesture, go: boolean) => {
    gesture.current = null;
    if (g.mode !== 'swipe') return;
    // 가로로 정해진 동작은 누르기가 아니다 (36-5)
    muteClickUntil.current = performance.now() + 300;
    const target = neighborTab(index, g.dx, TABS.length);
    const to = go && target !== null ? TABS[target]?.to : undefined;
    if (g.reduce) {
      if (to) void navigate(to);
      return;
    }
    if (to) {
      x.current = Math.sign(g.dx) * viewportWidth();
      show({ phase: 'leave', target, ready: true });
      timer.current = setTimeout(() => void navigate(to), SWIPE.settleMs);
    } else {
      x.current = 0;
      show({ phase: 'back', target, ready: false });
      timer.current = setTimeout(() => setView(REST), SWIPE.settleMs);
    }
  };

  const onDown = useEffectEvent((e: PointerEvent) => {
    muteClickUntil.current = 0;
    // 두 손가락 → 밀던 것도 그만둔다
    if (gesture.current) return release(gesture.current, false);
    const stage = stageRef.current;
    if (e.pointerType !== 'touch' || !e.isPrimary || index < 0 || view.phase === 'back' || view.phase === 'leave') return;
    if (!stage || !(e.target instanceof Element) || !stage.contains(e.target)) return;
    if (!window.matchMedia('(max-width: 767px)').matches || isSwipeBlocked(e.target, e.clientX, stage)) return;
    gesture.current = {
      id: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      y: e.clientY,
      dx: 0,
      mode: 'wait',
      reduce: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      samples: [{ t: e.timeStamp, x: e.clientX }],
    };
  });

  const onMove = useEffectEvent((e: PointerEvent) => {
    const g = gesture.current;
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x0;
    // 처음 정한 방향이 이번 동작 내내 간다
    if (g.mode === 'wait') {
      const dy = e.clientY - g.y0;
      if (Math.hypot(dx, dy) < SWIPE.slop) return;
      if (isSelectingText()) {
        gesture.current = null;
        return;
      }
      if (isHorizontal(dx, dy)) g.mode = 'swipe';
      // touch-action: pan-y는 45° 안쪽을 가로로 보고 막는다. 우리에게 세로인 30 ~ 45°는 여기서 스크롤한다.
      // 브라우저가 직접 스크롤하면 pointercancel이 와서 끝난다
      else if (Math.abs(dx) >= Math.abs(dy)) g.mode = 'scroll';
      else {
        gesture.current = null;
        return;
      }
    }
    if (g.mode === 'scroll') {
      window.scrollBy(0, g.y - e.clientY);
      g.y = e.clientY;
      return;
    }
    g.dx = dx;
    g.samples = [...g.samples.filter((s) => e.timeStamp - s.t <= SWIPE.flickWindow), { t: e.timeStamp, x: e.clientX }];
    if (g.reduce) return;
    const target = neighborTab(index, dx, TABS.length);
    x.current = target === null ? resist(dx) : dx;
    show({ phase: 'drag', target, ready: target !== null && isFar(dx, viewportWidth()) });
    paint();
  });

  const onUp = useEffectEvent((e: PointerEvent) => {
    const g = gesture.current;
    if (!g || e.pointerId !== g.id) return;
    if (g.mode === 'swipe') g.dx = e.clientX - g.x0;
    release(g, shouldGo(g.dx, viewportWidth(), [...g.samples, { t: e.timeStamp, x: e.clientX }]));
  });

  const onCancel = useEffectEvent((e: PointerEvent) => {
    if (gesture.current?.id === e.pointerId) release(gesture.current, false);
  });

  const onClick = useEffectEvent((e: MouseEvent) => {
    if (performance.now() >= muteClickUntil.current) return;
    e.preventDefault();
    e.stopPropagation();
  });

  // layout effect: 화면이 보이는 순간부터 받는다 (useEffect는 그린 뒤에 늦게 돌 수 있다)
  useLayoutEffect(() => {
    const stop = new AbortController();
    const { signal } = stop;
    window.addEventListener('pointerdown', (e) => onDown(e), { signal });
    window.addEventListener('pointermove', (e) => onMove(e), { signal });
    window.addEventListener('pointerup', (e) => onUp(e), { signal });
    window.addEventListener('pointercancel', (e) => onCancel(e), { signal });
    window.addEventListener('click', (e) => onClick(e), { signal, capture: true });
    return () => stop.abort();
  }, []);

  // 넘치지 않는 스크롤 상자(날짜별 표 · 경로 표시 줄) 안에서는 판의 touch-action이 듣지 않아 브라우저가 손가락을 가져간다.
  // 가로로 정해진 동안 막는다 — 막으려면 passive가 아니어야 하므로 밀 수 있는 화면의 판에만 단다
  // 확대하면 끈다 — touch-action: pan-y가 확대한 화면을 한 손가락으로 옆으로 보는 것까지 막는다
  const zoomed = useSyncExternalStore(watchZoom, isZoomed);
  const enabled = index >= 0 && !zoomed;
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!enabled || !stage) return;
    const hold = (e: TouchEvent) => {
      if (gesture.current?.mode === 'swipe' && e.cancelable) e.preventDefault();
    };
    stage.addEventListener('touchmove', hold, { passive: false });
    return () => stage.removeEventListener('touchmove', hold);
  }, [enabled]);

  return {
    stageRef,
    gutterRef,
    labelRef,
    view,
    /** 지금 밀 수 있는가 — 브라우저의 가로 끌기를 막을 때 */
    enabled,
    /** 옮기기로 정해진 탭. 새 화면이 오기 전에 하단 탭 막대가 먼저 옮는다 */
    leavingTo: view.phase === 'leave' ? view.target : null,
    onEntered: () => setView(REST),
  };
}
