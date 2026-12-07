import { useFragment } from '@apollo/client/react';
import { graphql } from '@/gql';
import { isObjectId } from '@/shared/lib/ids';
import { type PostTypeParam, postTypeFromEnum } from '@/shared/lib/paths';
import { type DrawerActive, drawerActive } from './drawerNav';

/** 글 상세 · 수정 화면이 받아 둔 글(Post 캐시 항목)에서 종류 · 제목만 읽는다 */
const PostScopeFragment = graphql(`
  fragment PostScope on Post {
    id
    type
    title
  }
`);

/**
 * /posts/:id · /posts/:id/edit 의 글 종류와 제목. 상세(PostDetailQuery) · 수정(PostEditorPostQuery)이 받아 둔
 * 캐시에서만 읽는다(따로 요청하지 않는다). 아직 없으면 null (QA 2026-12-08 C3, design-b flow-copy 16절).
 */
export function usePostScope(pathname: string): { type: PostTypeParam; title: string } | null {
  const m = /^\/posts\/([^/]+)(?:\/edit)?\/?$/.exec(pathname);
  const id = m && isObjectId(m[1]) ? m[1] : null;
  const post = useFragment({ fragment: PostScopeFragment, from: id ? { __typename: 'Post', id } : null });
  if (!id || !post.complete) return null;
  return { type: postTypeFromEnum(post.data.type), title: post.data.title };
}

/**
 * drawerActive + 글 상세 · 수정의 소메뉴. 글 종류는 주소에 없어 캐시에 글이 있을 때만 채운다
 * (경로 표시 "홈 › 게시판 › 트러블슈팅 › …" · 드로어 "지금 위치"가 같이 쓴다).
 */
export function useDrawerActive(pathname: string, search: string): DrawerActive | null {
  const active = drawerActive(pathname, search);
  const post = usePostScope(pathname);
  if (active?.group === 'posts' && active.item === null && post) return { group: 'posts', item: post.type };
  return active;
}
