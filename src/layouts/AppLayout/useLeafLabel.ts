import { skipToken, useQuery } from '@apollo/client/react';
import { NoticeDetailQuery } from '@/features/notices/api';
import { ProfileQuery } from '@/features/profile/api';
import { useViewer } from '@/session';
import { isBigintId } from '@/shared/lib/ids';
import { parseInsideProfile } from '@/shared/lib/paths';
import { useProfileCrumb } from '@/shared/lib/profileCrumb';
import { leafLabel } from './drawerNav';
import { profileUserIdOf, usePostScope } from './usePostScope';

/**
 * 경로 표시 마지막 칸 · 드로어 "지금 위치"에 쓸 화면 이름.
 * - 글쓰기 · 글 수정: 고정 이름(leafLabel)
 * - 공지 상세: 공지 제목. 상세 화면이 받아 둔 캐시에서만 읽는다(따로 요청하지 않는다)
 * - 글 상세: 글 제목. 공지와 같이 캐시에서만 읽는다 (QA 2026-12-08 C3)
 * - 남의 프로필: 닉네임. 프로필 화면이 받아 둔 캐시에서만 읽는다. 없는 회원 · 잘못된 주소 · 오류면 '' (흐름문구 18절 M8-3)
 * - 레포 · 조직 · 프로젝트 보기: 레포 이름 · 조직 아이디 · 프로젝트 제목. 볼 수 있는 것으로 확인되기 전이거나 없는 것이면 '' (흐름문구 41-2)
 * 소메뉴 아래 화면인데 이름을 아직 모르면 ''(빈 문자열) — 소메뉴를 "지금 위치"로 잘못 보이지 않게 한다.
 * 소메뉴 자체 화면이면 null.
 */
export function useLeafLabel(pathname: string): string | null {
  const noticeMatch = /^\/notices\/([^/]+)\/?$/.exec(pathname);
  const noticeId = noticeMatch?.[1] ?? null;
  const notice = useQuery(
    NoticeDetailQuery,
    noticeId && isBigintId(noticeId) ? { variables: { id: noticeId }, fetchPolicy: 'cache-only' } : skipToken,
  );
  const post = usePostScope(pathname);
  const viewer = useViewer();
  const profileId = profileUserIdOf(pathname);
  const otherId = profileId !== null && profileId !== viewer.memberId ? profileId : null;
  const profile = useQuery(
    ProfileQuery,
    otherId && isBigintId(otherId) ? { variables: { id: otherId }, fetchPolicy: 'cache-only' } : skipToken,
  );
  const inside = useProfileCrumb().leaf;
  if (parseInsideProfile(pathname)) return inside ?? '';
  if (otherId !== null) {
    const member = profile.data?.member;
    return member && member.id === otherId ? member.nickname : '';
  }
  if (noticeMatch) return notice.data?.notice?.title ?? '';
  if (/^\/posts\/[^/]+\/?$/.test(pathname) && !/^\/posts\/new\/?$/.test(pathname)) return post?.title ?? '';
  return leafLabel(pathname);
}
