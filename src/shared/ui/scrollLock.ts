let locks = 0;

/**
 * 뒤 화면 스크롤 잠금(body의 scroll-locked, global.css). 푸는 함수를 돌려준다.
 * 창(Modal)과 전체 메뉴(Drawer)가 함께 센다 — 메뉴가 닫히는 200ms 안에 창이 열려도 먼저 끝난 쪽이 남의 잠금을 풀지 않는다 (시각규격 38절 4항).
 */
export function lockScroll(): () => void {
  let held = true;
  locks += 1;
  document.body.classList.add('scroll-locked');
  return () => {
    if (!held) return;
    held = false;
    locks -= 1;
    if (locks === 0) document.body.classList.remove('scroll-locked');
  };
}
