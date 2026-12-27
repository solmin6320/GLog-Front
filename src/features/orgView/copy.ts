/** PR-04 조직 · PR-05 프로젝트 문구 — 흐름.md 3 · 4절 그대로. 오류 · 다시 시도 · [GitHub에서 보기]는 레포 보기(REPO_COPY)와 같은 글자 */
export const ORG_COPY = {
  /** 늘 있다 — 숨긴 것이 있을 때만 나오면 그 자체가 '비공개가 있다'는 신호가 된다 */
  publicOnly: 'GitHub에 공개된 내용만 보여요.',
  repositories: '공개 레포',
  noRepositories: '공개 레포가 없어요.',
  projects: '공개 프로젝트',
  /** '공개 프로젝트가 없어요.'는 닫힌 것만 있는 조직에서 거짓이 된다 */
  noProjects: '열려 있는 공개 프로젝트가 없어요.',
  open: '열린 것',
  project: '프로젝트',
  closed: '닫힘',
  items: '항목',
  title: '제목',
  status: '상태',
  assignees: '담당자',
  kind: { ISSUE: '이슈', PR: 'PR', DRAFT: '초안' },
  noStatus: '상태 없음',
  noAssignees: '담당자 없음',
  /** 받은 수를 적지 않는다 — 보이는 줄이 더 적으면 숨긴 것이 드러난다 */
  itemsCut: '항목이 많아 앞부분만 보여요. 나머지는 GitHub에서 볼 수 있어요.',
  /** 항목이 처음부터 없는 때와 모두 숨긴 때를 가르지 않는다 */
  noItems: '여기에서 볼 수 있는 항목이 없어요.',
} as const;
