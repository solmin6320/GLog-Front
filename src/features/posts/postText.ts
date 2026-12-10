/**
 * 게시판 표시 규칙 (BD-01 · BD-03 · BD-04). 화면 라벨은 프론트가 enum → 문구로 바꾼다.
 */
import type { PostSectionKey, PostType } from '@/gql/graphql';
import { isBlankText } from '@/shared/lib/validators';

export const POST_TYPE_LABEL: Record<PostType, string> = {
  TROUBLESHOOTING: '트러블슈팅',
  DEVLOG: '개발일지',
};

export const SECTION_LABEL: Record<PostSectionKey, string> = {
  PROBLEM: '문제',
  CAUSE: '원인',
  SOLUTION: '해결',
  DID: '한 일',
  LEARNED: '배운 점',
};

/** BD-04 입력칸 안내 문구 */
export const SECTION_PLACEHOLDER: Record<PostSectionKey, string> = {
  PROBLEM: '어떤 문제가 있었는지 적어 주세요',
  CAUSE: '원인을 적어 주세요',
  SOLUTION: '어떻게 해결했는지 적어 주세요',
  DID: '한 일을 적어 주세요',
  LEARNED: '배운 점을 적어 주세요',
};

/** 기록글 인정에 필요한 항목 (작성 항목 순서). 서버 isRecord 규칙과 같다(R-08) */
export const REQUIRED_SECTIONS: Record<PostType, PostSectionKey[]> = {
  TROUBLESHOOTING: ['PROBLEM', 'CAUSE', 'SOLUTION'],
  DEVLOG: ['DID', 'LEARNED'],
};

/** BD-04 ③ 항목마다 5000자 (EX-BD04-03 · 서버 PostSections 상한) */
export const SECTION_MAX = 5000;

/** E-25 · BD-01 ⑩ 툴팁 */
export const NOT_RECORD_TIP = '필수 항목이 비어 인증에 들어가지 않는 글이에요.';

/**
 * 빈 칸 글자(공백 · 줄바꿈 · 제로폭 문자 · 소프트 하이픈)만 있는 칸은 빈 칸이다 (ACC-BD04-04 · 화면설계서 5-2-8).
 * 서버도 그런 항목을 비워 저장하고 기록글로 인정하지 않는다(흐름문구 21-3 ①).
 */
export const isFilled = (v: string | null | undefined) => !isBlankText(v);

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 검색어와 맞는 조각을 표시한다(대소문자 무시). [{ text, hit }] */
export function splitByQuery(text: string, q: string | null | undefined): { text: string; hit: boolean }[] {
  const needle = (q ?? '').trim();
  if (!needle) return [{ text, hit: false }];
  const re = new RegExp(`(${escapeRegExp(needle)})`, 'gi');
  return text
    .split(re)
    .filter((part) => part.length > 0)
    .map((part) => ({ text: part, hit: part.toLowerCase() === needle.toLowerCase() }));
}
