import { useLayoutEffect, useState } from 'react';

/**
 * 지금 화면에 화면 제목 h1(PageTitle)이 떠 있는지. 예외 상태(FullState)가 그 아래 본문 자리에 그려지면
 * h1이 둘이 되므로, 이 값을 보고 상태 제목을 h2로 내린다 (QA 12-09 M8-2).
 * PageTitle은 FullState의 부모가 아니라 형제라 context로는 알 수 없어 작은 저장소로 센다.
 */
let count = 0;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

const present = () => count > 0;

/** 화면 제목 h1을 그리는 컴포넌트가 부른다. 페인트 전에 세어 FullState의 제목 단계가 한 프레임도 어긋나지 않게 한다. */
export function useMarkPageHeading(): void {
  useLayoutEffect(() => {
    count += 1;
    emit();
    return () => {
      count -= 1;
      emit();
    };
  }, []);
}

/**
 * 화면 제목 h1이 이미 있으면 true.
 * 구독과 값 확인을 layout 단계에서 한다 — 화면이 바뀌는 커밋에서는 그리는 순간 이전 화면의 PageTitle이 아직 세어져 있다.
 * useSyncExternalStore는 이를 passive effect에서야 알아채 h2 → h1이 페인트 뒤에 바뀌고 제목 요소가 갈아 끼워진다.
 * layout 단계면 이전 PageTitle의 정리(-1)가 끝난 뒤라 같은 커밋 안, 페인트 전에 값이 맞춰진다.
 */
export function usePageHeadingPresent(): boolean {
  const [value, setValue] = useState(present);
  useLayoutEffect(() => {
    const update = () => setValue(present());
    update();
    return subscribe(update);
  }, []);
  return value;
}
