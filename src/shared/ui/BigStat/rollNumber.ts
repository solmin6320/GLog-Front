/**
 * 숫자 굴러가기 (시각규격 38절 3항). 앞에 보이던 값에서 새 값까지 지나는 수를 세로로 늘어놓고 굴린다.
 * 진짜 글자(.val)는 처음부터 끝 값이고 굴러가는 동안 가리기만 한다 — 화면 읽기는 끝 값 하나만 읽는다.
 */
import styles from './BigStat.module.css';

/** 홈 그래프 막대가 자라는 길이와 같다 (시각규격 16-5). 몇 칸을 지나든 같다 */
const DURATION = 540;
const EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
/** 한 번에 지나는 최대 칸 */
const MAX_STEPS = 9;

/** 화면에 마지막으로 보인 숫자. 굴러가던 중에 멈췄으면 그 자리(소수)와 그때의 칸 폭 */
export type SeenNumber = { value: number; width?: number };

/** 마지막으로 보인 숫자를 적어 두는 자리. 처음이거나 '—'였으면 null */
export type NumberMemory = { get: () => SeenNumber | null; set: (seen: SeenNumber | null) => void };
export function createNumberMemory(): NumberMemory {
  let seen: SeenNumber | null = null;
  return {
    get: () => seen,
    set: (next) => {
      seen = next;
    },
  };
}

type Roll = {
  /** 지금 보이는 자리를 돌려주고 그 자리에서 멈춘다. 이미 끝났으면 null */
  stop: () => SeenNumber | null;
};

const canRoll = (num: HTMLElement) =>
  typeof num.animate === 'function' && !document.hidden && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** 그 숫자를 지금 글꼴로 그렸을 때의 폭 */
function widthOf(num: HTMLElement, n: number): number {
  const probe = document.createElement('span');
  probe.textContent = String(n);
  num.append(probe);
  const { width } = probe.getBoundingClientRect();
  probe.remove();
  return width;
}

/** num: 숫자만 감싼 칸(.num). 구르지 않는 때(같은 값 · 움직임 줄이기 · 가려진 탭)는 null */
export function rollNumber(num: HTMLElement, seen: SeenNumber, to: number): Roll | null {
  if (seen.value === to || !canRoll(num)) return null;
  const step = Math.sign(to - seen.value);
  const from = Math.abs(to - seen.value) > MAX_STEPS ? to - MAX_STEPS * step : seen.value;
  const first = Math.min(Math.floor(from), to);
  const last = Math.max(Math.ceil(from), to);
  const startWidth = seen.width ?? widthOf(num, seen.value);
  const endWidth = widthOf(num, to);

  const reel = document.createElement('span');
  reel.className = styles.reel!;
  reel.setAttribute('aria-hidden', 'true');
  const strip = document.createElement('span');
  strip.className = styles.strip!;
  for (let n = first; n <= last; n++) {
    const row = document.createElement('span');
    row.textContent = String(n);
    strip.append(row);
  }
  reel.append(strip);
  num.append(reel);
  num.dataset.rolling = '';

  const timing = { duration: DURATION, easing: EASING };
  const at = (n: number) => ({ transform: `translateY(${first - n}em)` });
  const roll = strip.animate([at(from), at(to)], timing);
  // 9 → 10처럼 자릿수가 바뀌면 칸의 폭도 함께 바뀐다 — 단위가 튀지 않는다
  const widen = Math.abs(startWidth - endWidth) > 0.5 ? num.animate([{ width: `${startWidth}px` }, { width: `${endWidth}px` }], timing) : null;

  const clear = () => {
    reel.remove();
    delete num.dataset.rolling;
  };
  roll.onfinish = clear;

  return {
    stop: () => {
      const progress = roll.effect?.getComputedTiming().progress; // 끝났으면 null
      if (progress == null) return null;
      const stopped = { value: from + (to - from) * progress, width: num.getBoundingClientRect().width };
      roll.onfinish = null;
      roll.cancel();
      widen?.cancel();
      clear();
      return stopped;
    },
  };
}
