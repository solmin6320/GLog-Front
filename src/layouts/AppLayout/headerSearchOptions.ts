import { paths, type PostTypeParam } from '@/shared/lib/paths';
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
/** 빈 칸 추천 칩 (흐름문구 39절) */
export type SuggestOption = OptionBase & { kind: 'suggest'; tag: string };
export type SearchOption = BoardOption | MemberOption | SuggestOption;

export const TYPE_NAME: Record<PostTypeParam, string> = { troubleshooting: '트러블슈팅', devlog: '개발일지' };

const board = (q: string, type: PostTypeParam): BoardOption => {
  const sub = `${TYPE_NAME[type]}에서 검색`;
  return { kind: 'board', key: type, to: paths.posts({ type, q }), name: `${q} ${sub}`, label: q, sub };
};

/** 게시판 2줄 + 태그 1줄. 태그 줄은 태그 규칙(20자)을 넘는 검색어면 뺀다 */
export function boardOptions(q: string): BoardOption[] {
  const options = [board(q, 'troubleshooting'), board(q, 'devlog')];
  const tag = normalizeTag(q);
  if (tag && tag.length <= LIMITS.tagLength) {
    const sub = '태그 글 모아보기';
    options.push({ kind: 'tag', key: 'tag', to: paths.posts({ tag }), name: `#${tag} ${sub}`, label: tag, sub });
  }
  return options;
}

/** 추천 태그 → 그 종류의 태그 글 모아보기. 같은 태그가 두 묶음에 있을 수 있어 이름에 종류를 넣는다 (흐름문구 39-6) */
export const suggestOption = (type: PostTypeParam, tag: string): SuggestOption => ({
  kind: 'suggest',
  key: `suggest:${type}:${tag}`,
  to: paths.posts({ type, tag }),
  name: `#${tag} ${TYPE_NAME[type]} 태그 글 모아보기`,
  tag,
});

/** 회원 줄 → 프로필 (흐름문구 29-2 ③) */
export const memberOption = (member: FoundMember): MemberOption => ({
  kind: 'member',
  key: `member:${member.id}`,
  to: paths.profile(member.id),
  name: `${member.nickname} @${member.githubLogin} 프로필 보기`,
  member,
});
