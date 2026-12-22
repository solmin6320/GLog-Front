import { paths } from '@/shared/lib/paths';
import { LIMITS, normalizeTag } from '@/shared/lib/validators';
import type { FoundMember } from './useMemberSearch';

type OptionBase = {
  /** 목록 안에서 하나뿐인 이름 — 선택(고른 줄)을 이 값으로 기억한다 */
  key: string;
  to: string;
  /** 읽기 이름. 보이는 글자가 그대로 앞에 온다(WCAG 2.5.3) */
  name: string;
};
/** 입력한 글자로 만든 이동 줄. 서버 호출이 없다 */
export type BoardOption = OptionBase & { kind: 'board' | 'tag'; label: string; sub: string };
export type MemberOption = OptionBase & { kind: 'member'; member: FoundMember };
export type SearchOption = BoardOption | MemberOption;

const board = (q: string, type: 'troubleshooting' | 'devlog', sub: string): BoardOption => ({
  kind: 'board',
  key: type,
  to: paths.posts({ type, q }),
  name: `${q} ${sub}`,
  label: q,
  sub,
});

/** 게시판 2줄 + 태그 1줄. 태그 줄은 태그 규칙(20자)을 넘는 검색어면 뺀다 */
export function boardOptions(q: string): BoardOption[] {
  const options = [board(q, 'troubleshooting', '트러블슈팅에서 검색'), board(q, 'devlog', '개발일지에서 검색')];
  const tag = normalizeTag(q);
  if (tag && tag.length <= LIMITS.tagLength) {
    const sub = '태그 글 모아보기';
    options.push({ kind: 'tag', key: 'tag', to: paths.posts({ tag }), name: `#${tag} ${sub}`, label: tag, sub });
  }
  return options;
}

/** 회원 줄 → 프로필 (흐름문구 29-2 ③) */
export const memberOption = (member: FoundMember): MemberOption => ({
  kind: 'member',
  key: `member:${member.id}`,
  to: paths.profile(member.id),
  name: `${member.nickname} @${member.githubLogin} 프로필 보기`,
  member,
});
