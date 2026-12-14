import { createCache } from '@/shared/api';
import { dropPostLists, PostTagsQuery, removePostFromLists } from './api';

// 인기 태그 캐시는 type마다 따로 남고, 글이 생기거나 지워지면 두 종류 모두 비운다

const seed = () => {
  const cache = createCache();
  for (const type of ['TROUBLESHOOTING', 'DEVLOG'] as const) {
    cache.writeQuery({
      query: PostTagsQuery,
      variables: { type },
      data: { popularTags: [{ tag: type === 'DEVLOG' ? 'react' : 'spring', count: 3 }] },
    });
  }
  return cache;
};
const read = (cache: ReturnType<typeof createCache>, type: 'TROUBLESHOOTING' | 'DEVLOG') =>
  cache.readQuery({ query: PostTagsQuery, variables: { type } })?.popularTags.map((t) => t.tag) ?? null;

describe('인기 태그 캐시 (PostTagsQuery)', () => {
  it('type마다 따로 저장된다', () => {
    const cache = seed();
    expect(read(cache, 'TROUBLESHOOTING')).toEqual(['spring']);
    expect(read(cache, 'DEVLOG')).toEqual(['react']);
  });

  it('dropPostLists(글 작성 · 수정)는 두 종류 모두 비운다', () => {
    const cache = seed();
    dropPostLists(cache);
    expect(read(cache, 'TROUBLESHOOTING')).toBeNull();
    expect(read(cache, 'DEVLOG')).toBeNull();
  });

  it('removePostFromLists(글 삭제)도 두 종류 모두 비운다', () => {
    const cache = seed();
    removePostFromLists(cache, 'p1');
    expect(read(cache, 'TROUBLESHOOTING')).toBeNull();
    expect(read(cache, 'DEVLOG')).toBeNull();
  });
});
