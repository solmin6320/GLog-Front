import { skipToken, useFragment, useQuery } from '@apollo/client/react';
import { TeamScopeQuery } from '@/guards/api';
import { useViewer } from '@/session';
import { graphql } from '@/gql';
import { isBigintId, isObjectId } from '@/shared/lib/ids';
import { parseInsideProfile, type PostTypeParam, postTypeFromEnum } from '@/shared/lib/paths';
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
 * /teams/:id 와 그 하위 화면 한 칸(manage · exemption · chat). 채팅만 채널 한 칸이 더 붙는다(/teams/:id/chat/:channelId, 흐름문구 49-3).
 * id는 주소 그대로다 — 팀 id가 아닌 고정 경로(new · join …)일 수 있다. 그 밖의 주소면 null
 */
export function teamPathOf(pathname: string): { id: string; sub: string | null } | null {
  const m = /^\/teams\/([^/]+)(?:\/(?:(chat)\/[^/]+|([^/]+)))?\/?$/.exec(pathname);
  return m ? { id: m[1]!, sub: m[2] ?? m[3] ?? null } : null;
}

/** /teams/:id/** 의 팀 id (팀 목록 쪽 고정 경로는 아님) */
export function teamIdOf(pathname: string): string | null {
  const id = teamPathOf(pathname)?.id;
  return isBigintId(id) ? id : null;
}

/**
 * /teams/:id/** 의 팀 이름 · 내 역할. TeamScope 가드가 받아 둔 캐시에서만 읽는다. 아직 없으면 null.
 * viewerRole이 null이면 팀원이 아니다(관리자이거나 공개 팀을 보는 회원) — 경로 표시 · 드로어에 '내 팀'을 넣지 않는다 (흐름문구 16절 C3-2 · 45-4)
 */
export function useTeamScope(pathname: string) {
  const id = teamIdOf(pathname);
  const scope = useQuery(TeamScopeQuery, id ? { variables: { id }, fetchPolicy: 'cache-only' } : skipToken);
  return id ? (scope.data?.team ?? null) : null;
}

/** /profile/:userId 의 userId (/profile/me · /profile/edit는 아님). 형식이 틀린 주소도 그대로 돌려준다 */
export function profileUserIdOf(pathname: string): string | null {
  const m = /^\/profile\/([^/]+)\/?$/.exec(pathname);
  return m && m[1] !== 'me' && m[1] !== 'edit' ? m[1]! : null;
}

/**
 * drawerActive + 글 상세 · 수정의 소메뉴. 글 종류는 주소에 없어 캐시에 글이 있을 때만 채운다
 * (경로 표시 "홈 › 게시판 › 트러블슈팅 › …" · 드로어 "지금 위치"가 같이 쓴다).
 */
export function useDrawerActive(pathname: string, search: string): DrawerActive | null {
  const active = drawerActive(pathname, search);
  const post = usePostScope(pathname);
  const team = useTeamScope(pathname);
  const viewer = useViewer();
  // 내 id로 들어온 프로필은 /profile/me와 같다 (흐름문구 18절 M8-3)
  if (active?.group === 'profile' && (profileUserIdOf(pathname) ?? parseInsideProfile(pathname)?.userId) === viewer.memberId) return { group: 'profile', item: 'profileMe' };
  if (active?.group === 'posts' && active.item === null && post) return { group: 'posts', item: post.type };
  // 팀 현황판 · 하위 화면은 내가 속한 팀일 때만 '내 팀' 아래다(팀원이 아닌 사람 · 아직 모름 → 대메뉴만)
  if (active?.group === 'teams' && teamIdOf(pathname) && !team?.viewerRole) return { group: 'teams', item: null };
  return active;
}
