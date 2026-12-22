/**
 * 하단 탭 화면 옆으로 밀기의 판정 (흐름문구 36-3 · 36-4, 시각규격 24절 2 · 3항).
 * 값은 모두 여기 한 곳에 둔다 — 실제 기기 확인(36-9 S12) 뒤 여기만 고친다.
 */
export const SWIPE = {
  /** 이만큼 움직일 때까지는 아무것도 하지 않는다 (px) */
  slop: 10,
  /** 가로로 보는 각도 (도) */
  angle: 30,
  /** 떼면 옮기는 거리 — 화면 폭의 비율 */
  goRatio: 0.25,
  /** 빠른 튕김: 손 떼기 직전 이 시간(ms)의 속도(px/ms)와 거리(px) */
  flickWindow: 100,
  flickSpeed: 0.5,
  flickDistance: 40,
  /** 브라우저 · 운영 체제의 가장자리 뒤로 가기와 겹치지 않게 비우는 폭 (px) */
  edge: 24,
  /** 끝 탭 저항: 손가락 이동의 비율과 최대 (px) */
  resistRatio: 0.25,
  resistMax: 32,
  /** 옆 탭 이름이 다 보이는 폭 (px) */
  labelFull: 64,
  /** 손을 뗀 뒤 움직이는 시간 (ms). AppLayout.module.css .settling · BottomNav.module.css .bar와 같은 값 */
  settleMs: 200,
} as const;

/** 가로로 밀 때 자기 동작이 있는 부품(종류 탭 · 활동 내역 그래프)에 다는 표시. 여기서 시작한 밀기는 탭을 옮기지 않는다 */
export const NO_TAB_SWIPE = 'data-no-tab-swipe';

export type Sample = { t: number; x: number };

const TAN = Math.tan((SWIPE.angle * Math.PI) / 180);

/** slop을 넘은 순간의 방향이 가로인가 */
export const isHorizontal = (dx: number, dy: number) => Math.abs(dy) <= TAN * Math.abs(dx);

/** 왼쪽으로 밀면 다음 탭, 오른쪽으로 밀면 이전 탭. 끝에서는 돌지 않는다(null) */
export function neighborTab(index: number, dx: number, count: number): number | null {
  const to = index + (dx < 0 ? 1 : -1);
  return to >= 0 && to < count ? to : null;
}

/** 끝 탭에서 판이 움직이는 거리 */
export const resist = (dx: number) => Math.sign(dx) * Math.min(Math.abs(dx) * SWIPE.resistRatio, SWIPE.resistMax);

export const isFar = (dx: number, width: number) => Math.abs(dx) >= width * SWIPE.goRatio;

/** 손을 뗄 때 옮길지. samples의 마지막은 손을 뗀 순간이다 — 멈췄다 떼면 속도는 0이다 */
export function shouldGo(dx: number, width: number, samples: readonly Sample[]): boolean {
  if (isFar(dx, width)) return true;
  const last = samples[samples.length - 1];
  const first = last && samples.find((s) => last.t - s.t <= SWIPE.flickWindow);
  if (!first || last.t <= first.t) return false;
  const speed = (last.x - first.x) / (last.t - first.t);
  return Math.abs(speed) >= SWIPE.flickSpeed && Math.abs(dx) >= SWIPE.flickDistance && Math.sign(speed) === Math.sign(dx);
}

const TEXT_FIELD = 'input, textarea, select, [contenteditable="true"]';

/** 두 손가락으로 확대한 상태 */
export const isZoomed = () => (window.visualViewport?.scale ?? 1) > 1.01;

export const isSelectingText = () => document.getSelection()?.isCollapsed === false;

/** 밀기를 시작하지 않는 때 · 자리 (36-4 첫 표) */
export function isSwipeBlocked(target: Element, clientX: number, stage: Element): boolean {
  if (clientX < SWIPE.edge || clientX > window.innerWidth - SWIPE.edge) return true;
  // 확대한 화면을 옆으로 보는 동작
  if (isZoomed()) return true;
  // 드로어 · 대화상자(둘 다 뒤 화면 스크롤을 잠근다) · 헤더 검색
  if (document.body.classList.contains('scroll-locked') || document.querySelector('[role="search"][data-open]')) return true;
  if (document.activeElement?.matches(TEXT_FIELD) || isSelectingText()) return true;
  if (target.closest(`[${NO_TAB_SWIPE}]`)) return true;
  // 가로로 넘치는 요소 안 — 끝까지 밀려 있어도 넘겨받지 않는다
  for (let el: Element | null = target; el && el !== stage; el = el.parentElement) {
    const { overflowX } = getComputedStyle(el);
    if ((overflowX === 'auto' || overflowX === 'scroll') && el.scrollWidth > el.clientWidth + 1) return true;
  }
  return false;
}
