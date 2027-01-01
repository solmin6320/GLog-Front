import { githubEmptyFx, githubFx, orgFx, projectFx, repoFx } from '@/test/fixtures/github';
import type { GitHub } from './github';
import { onArrival } from './githubUpdate';

const g = (fx: ReturnType<typeof githubFx>) => fx as unknown as GitHub;
const [a, b] = [repoFx('x/a'), repoFx('x/b')];
const plan = projectFx('로드맵');
const base = { repositories: [a, b], organizations: [orgFx('acme')], projects: [plan] };
const shown = g(githubFx(base));
const empty = g(githubEmptyFx('NOT_LOADED'));
const old = g(githubFx({ ...base, status: 'IDENTITY_MISMATCH' }));

// 흐름문구 38-18 ①의 표
describe('onArrival', () => {
  it.each<[string, Parameters<typeof githubFx>[0]]>([
    ['새 레포가 맨 위에', { repositories: [repoFx('x/new'), a, b] }],
    ['차례만', { repositories: [b, a] }],
    ['설명', { repositories: [{ ...a, description: '새 설명' }, b] }],
    ['고정한 레포', { pinnedRepositories: [a] }],
    ['조직', { organizations: [] }],
    ['프로젝트 이름', { projects: [{ ...plan, title: '새 이름' }] }],
    ['프로젝트를 못 불러옴', { projects: [], projectsStatus: 'ERROR' }],
  ])('%s 바뀜 → 보이는 중이면 안내, 안 보이면 바로', (_, o) => {
    const next = g(githubFx({ ...base, ...o }));
    expect(onArrival(shown, next, true)).toBe('notice');
    expect(onArrival(shown, next, false)).toBe('swap');
  });

  it('별 · 포크 · 날짜 · 기준 시각만 바뀌면 보이는 중이어도 바로', () => {
    const repositories = [{ ...a, stargazerCount: 9, forkCount: 2, pushedAt: '2026-10-01T09:00:00' }, b];
    const projects = [{ ...plan, updatedAt: '2026-10-01T09:00:00' }];
    expect(onArrival(shown, g(githubFx({ ...base, repositories, projects, fetchedAt: '2026-10-01T10:02:00' })), true)).toBe('swap');
  });

  it('못 불러옴 · 뼈대 · 옛 목록에서 새 목록으로는 바로', () => {
    for (const from of [null, empty, old]) expect(onArrival(from, shown, true)).toBe('swap');
  });

  it('아이디가 바뀌었으면 바로', () => {
    for (const next of [old, g(githubEmptyFx('IDENTITY_MISMATCH'))]) expect(onArrival(shown, next, true)).toBe('swap');
  });

  it('목록에서 못 불러옴으로, 또는 답이 없으면 그대로', () => {
    for (const next of [empty, null, shown]) expect(onArrival(shown, next, false)).toBe('keep');
    expect(onArrival(old, empty, false)).toBe('keep');
    expect(onArrival(empty, g(githubEmptyFx('NOT_LOADED')), false)).toBe('swap');
  });
});
