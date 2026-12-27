/**
 * 방문 기록 한 칸(location.key)마다 기억하는 것 — 뒤로 가기가 보던 그대로 돌아오게 한다 (흐름문구 41-8 · 41-11).
 * href: 마지막으로 누른 링크(커서를 돌려놓을 곳) · expanded: 첫 화면 목록을 펼쳤는지 · landed: `#제목`으로 한 번 옮겼는지.
 * 이 탭의 메모리에만 있다.
 */
type Mark = { href?: string; expanded?: boolean; landed?: boolean };
const marks = new Map<string, Mark>();

export const markOf = (key: string): Mark => marks.get(key) ?? {};
export const setMark = (key: string, patch: Mark): void => void marks.set(key, { ...marks.get(key), ...patch });
/** 테스트 전용 */
export const resetMarksForTest = (): void => marks.clear();

/** 글 안의 제목 id 앞에 붙인다 — 화면의 다른 id와 겹치지 않는다. 여기 두는 까닭: 커서를 돌려놓는 화면이 글 정리 코드(DOMPurify)까지 받지 않게 */
export const HEADING_ID = 'md-';
