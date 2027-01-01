/**
 * 메시지 목록의 자리 지키기 (흐름문구 49-7 · 시각규격 37절 8 · 13항). 브라우저의 overflow-anchor는 Safari에 없어 기대지 않고 직접 맞춘다.
 *
 * - 맨 아래를 보고 있으면(follow) 목록이 길어지거나 칸이 낮아져도(입력칸 · 키보드 · 안내 줄) 맨 아래를 지킨다
 * - 위를 읽고 있으면 보이던 줄들의 자리를 기억했다가, 위아래로 무엇이 바뀌어도 그 줄을 제자리에 둔다
 * - 아래가 끊어진 목록(free)에서는 맨 아래를 따라가지 않는다. 더 받을 때마다 끝으로 끌려가지 않게 (49-19)
 * React 밖에 둔다: 스크롤 · 크기 변화 · 그리기가 저마다 다른 때에 오고 모두 DOM에서 잰 값만 쓴다.
 */

/** 맨 아래로 치는 거리 — 목록 아래 여백(12)과 내 묶음의 아래 여백(8)까지 */
const NEAR = 24;
/** '여기부터 새 메시지' 줄을 목록 위끝에서 이만큼 아래에 */
const LINE_TOP = 60;
/** scrollend가 없는 브라우저에서 미끄러짐이 끝난 것으로 보는 시간 */
const GLIDE_MS = 1_500;

export type ScrollKeeper = ReturnType<typeof createScrollKeeper>;

/** fromTop = 위에서부터 쌓는 목록(답글) — 처음에 맨 아래로 가지 않는다 */
export function createScrollKeeper({ fromTop = false } = {}) {
  let box: HTMLElement | null = null;
  let report: (atBottom: boolean) => void = () => undefined;
  let follow = !fromTop;
  let free = false;
  /** 보이는 줄과 칸 위끝에서 잰 자리. 첫 줄이 삭제되면 다음 줄로 맞춘다 */
  let marks: { row: Element; top: number }[] = [];
  let size = '';
  /** 맨 아래로 미끄러지는 중 */
  let glide: ReturnType<typeof setTimeout> | null = null;
  /** 회원이 스크롤을 만졌다 — 늦게 정해진 안 읽은 줄로 끌고 가지 않는다 */
  let touched = false;

  const gapBelow = (el: HTMLElement) => el.scrollHeight - el.clientHeight - el.scrollTop;
  const sizeOf = (el: HTMLElement) => `${el.scrollHeight}:${el.clientHeight}`;
  const topIn = (el: HTMLElement, row: Element) => row.getBoundingClientRect().top - el.getBoundingClientRect().top;

  const visibleRows = (el: HTMLElement) => {
    const rows = el.querySelectorAll('[data-row]');
    const view = el.getBoundingClientRect();
    // 줄은 위에서 아래로 놓이므로 처음 보이는 줄을 반씩 나눠 찾는다
    let lo = 0;
    let hi = rows.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (rows[mid]!.getBoundingClientRect().bottom > view.top) hi = mid;
      else lo = mid + 1;
    }
    const found: typeof marks = [];
    for (let i = lo; i < rows.length; i += 1) {
      const top = rows[i]!.getBoundingClientRect().top;
      if (top >= view.bottom && found.length) break;
      found.push({ row: rows[i]!, top: top - view.top });
    }
    return found;
  };

  /** 지금 자리를 기억하고 알린다 */
  const settle = () => {
    if (!box) return;
    follow = !free && gapBelow(box) <= NEAR;
    marks = follow ? [] : visibleRows(box);
    size = sizeOf(box);
    report(follow);
  };
  const stopGlide = () => {
    if (glide) clearTimeout(glide);
    glide = null;
  };
  const toEnd = () => {
    if (box) box.scrollTop = box.scrollHeight;
  };
  const startGlide = () => {
    stopGlide();
    glide = setTimeout(() => {
      stopGlide();
      toEnd();
      settle();
    }, GLIDE_MS);
    box?.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
  };

  /** 목록이나 칸의 크기가 바뀌었다 */
  const hold = () => {
    if (!box) return;
    // 미끄러지는 중에 목록이 바뀌면 새 맨 아래로 이어 간다
    if (glide) {
      if (sizeOf(box) !== size) {
        size = sizeOf(box);
        startGlide();
      }
      return;
    }
    if (follow) toEnd();
    else {
      // 위가 잘린 줄은 폭이 바뀌면 높이가 달라져 보던 줄을 민다. 온전히 보이는 첫 줄을 붙잡는다(시각규격 37절 14-2)
      const left = marks.filter((m) => m.row.isConnected);
      const kept = left.find((m) => m.top >= 0) ?? left[0];
      const moved = kept ? topIn(box, kept.row) - kept.top : 0;
      if (moved) box.scrollTop += moved;
    }
    settle();
  };

  const onScroll = () => {
    if (!box) return;
    if (glide) {
      if (gapBelow(box) > 1) return;
      stopGlide();
      return settle();
    }
    // 크기가 바뀌며 브라우저가 옮긴 것이다. 회원이 옮긴 자리로 보지 않는다
    if (sizeOf(box) !== size) return hold();
    settle();
  };
  const onScrollEnd = () => {
    if (!glide) return;
    stopGlide();
    settle();
  };
  const onTouched = () => {
    touched = true;
    stopGlide();
  };

  return {
    /** 스크롤되는 칸과 그 안의 내용. 돌려준 함수로 푼다 */
    attach(scroller: HTMLElement, content: HTMLElement, onReport: (atBottom: boolean) => void) {
      box = scroller;
      report = onReport;
      const ro = new ResizeObserver(hold);
      ro.observe(scroller);
      ro.observe(content);
      const hands = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
      scroller.addEventListener('scroll', onScroll, { passive: true });
      scroller.addEventListener('scrollend', onScrollEnd);
      for (const type of hands) scroller.addEventListener(type, onTouched, { passive: true });
      return () => {
        ro.disconnect();
        stopGlide();
        scroller.removeEventListener('scroll', onScroll);
        scroller.removeEventListener('scrollend', onScrollEnd);
        for (const type of hands) scroller.removeEventListener(type, onTouched);
        box = null;
      };
    },
    hold,
    /** 아래가 끊어져 있나 — 맨 아래에 닿아도 맨 아래로 치지 않는다 */
    setFree(on: boolean) {
      free = on;
      if (on) follow = false;
    },
    /** 이 줄을 칸 가운데로 */
    center(row: Element) {
      if (!box) return;
      stopGlide();
      box.scrollTop += topIn(box, row) - (box.clientHeight - row.getBoundingClientRect().height) / 2;
      settle();
    },
    /** 맨 위로. 회원이 이미 스크롤을 만졌으면 그대로 둔다 */
    toTop() {
      if (!box) return;
      if (!touched) box.scrollTop = 0;
      settle();
    },
    /** 처음 자리: 안 읽은 줄이 있으면 목록 위쪽에 오게, 없거나 그 아래가 짧으면 맨 아래 */
    place(line: Element | null) {
      if (!box) return;
      if (line && !touched) {
        box.scrollTop += topIn(box, line) - LINE_TOP;
        settle();
      } else hold();
    },
    /** 맨 아래로. 움직임 줄이기 설정이거나 이미 가까우면 바로 간다 */
    toBottom() {
      if (!box) return;
      follow = true;
      if (gapBelow(box) > NEAR && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        size = sizeOf(box);
        startGlide();
        return;
      }
      stopGlide();
      toEnd();
      settle();
    },
  };
}
