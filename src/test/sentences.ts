/**
 * 문장 단위 줄바꿈(시각규격 16-6)으로 문장마다 span(.sent)이 된 글자 — 문장 span만 담은 요소를 글자 전체로 찾는다.
 * 문장 사이 띄어쓰기는 글자로 남아 있어 원래 문장과 같다
 *   screen.getByText(sentences('판정을 확인하는 중이에요. 확인이 끝나면 …'))
 */
export const sentences = (text: string) => (_: string, el: Element | null) =>
  !!el && el.textContent === text && el.children.length > 0 && Array.from(el.children).every((c) => c.classList.contains('sent'));
