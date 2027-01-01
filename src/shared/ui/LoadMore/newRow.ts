/** [더 보기]를 누른 때의 목록(ul · tbody)과 그 마지막 줄 */
export type ListEnd = { list: Element; last: Element | null };

/** el 바로 앞의 목록. el이 상자의 첫째면 그 상자의 앞을 본다. 줄 안의 목록(태그)이 아니라 바깥 목록이 먼저 잡힌다 */
export function listEndBefore(el: Element): ListEnd | null {
  let at: Element | null = el;
  while (at && !at.previousElementSibling) at = at.parentElement;
  for (let prev = at?.previousElementSibling; prev; prev = prev.previousElementSibling) {
    const list = prev.matches('ul') ? prev : prev.querySelector('ul, tbody');
    if (list) return { list, last: list.lastElementChild };
  }
  return null;
}

/**
 * 누른 때의 마지막 줄 바로 다음 줄로 초점을 옮긴다. 버튼이 있던 자리라 화면은 움직이지 않는다 —
 * 고정 공지처럼 위로 정렬되는 줄이 함께 와도 그리로 올라가지 않는다.
 * 목록은 그 줄의 링크로(흐름문구 38-6), 표와 링크 없는 줄은 줄 자체로 — 표는 칸을 차례로 읽게 한다.
 * 다음 줄이 없으면(받은 주가 모두 앞 줄에 묶였을 때) 늘어난 마지막 줄이다.
 */
export function focusNextRow({ list, last }: ListEnd): void {
  const row = last?.nextElementSibling ?? list.lastElementChild;
  if (!(row instanceof HTMLElement)) return;
  const link = row.matches('tr') ? null : row.querySelector<HTMLElement>('a[href]');
  if (!link) row.tabIndex = -1;
  (link ?? row).focus({ preventScroll: true });
}
