/** GitHub 구역이 보는 중에 새 값을 받았을 때 (흐름문구 38-18 ①) — 누르려던 줄이 움직이지 않게 한다 */
import type { GitHub } from './github';

/** 그릴 목록이 있나. 못 불러온 때와, 이전 목록 없이 아이디만 바뀐 때(fetchedAt null)는 목록도 기준 시각도 없다 */
export const hasLists = (g: GitHub): boolean => g.status === 'OK' || (g.status === 'IDENTITY_MISMATCH' && g.fetchedAt != null);

/** 줄의 이름 · 설명 · 차례. 같으면 바꿔도 줄이 움직이지 않는다 — 별 · 포크 · 날짜 · 기준 시각은 넣지 않는다 */
const rowsOf = (g: GitHub): string =>
  JSON.stringify([
    g.pinnedRepositories.map((r) => [r.nameWithOwner, r.description]),
    g.repositories.map((r) => [r.nameWithOwner, r.description]),
    g.organizationsStatus,
    g.organizations.map((o) => o.login),
    g.projectsStatus,
    g.projects.map((p) => [p.url, p.title, p.shortDescription]),
  ]);

/**
 * swap = 바로 바꾼다, notice = 그대로 두고 새 내용 안내를 띄운다, keep = 그대로 둔다.
 * visible = 구역이 지금 화면에 보인다. 구역이 화면에서 나가면 notice가 swap이 된다
 */
export function onArrival(shown: GitHub | null, next: GitHub | null, visible: boolean): 'swap' | 'notice' | 'keep' {
  if (!next || next === shown) return 'keep';
  // 못 불러옴 · 뼈대에서는 누르려던 줄이 없다
  if (!shown || !hasLists(shown)) return 'swap';
  if (next.status === 'NOT_LOADED') return 'keep';
  // 아이디가 바뀌었으면 옛 아이디의 링크를 바로 끊고, 링크 없는 옛 목록에서는 누르려던 줄이 없다
  if (shown.status === 'IDENTITY_MISMATCH' || next.status === 'IDENTITY_MISMATCH') return 'swap';
  return visible && rowsOf(shown) !== rowsOf(next) ? 'notice' : 'swap';
}
