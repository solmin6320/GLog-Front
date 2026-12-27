/**
 * 입력 글자 정리 — 서버 `InputRules` · `PostInputRules`와 같은 규칙 (화면설계서 5-2-8 입력 검증 공통 규칙 · 흐름문구 21-3).
 * `validators`(칸 검사)와 `paths`(주소 읽기)가 함께 쓰므로 따로 둔다. 화면은 `validators`에서 다시 내보낸 것을 쓴다.
 */

/* ---------- 빈 칸 글자 (21-3 ①) ---------- */

/**
 * 빈 칸 글자 = 서버 `InputRules.isBlankChar`와 같은 집합.
 * - Java `Character.isWhitespace`: \t \n \v \f \r · U+001C~U+001F · NBSP류를 뺀 Zs · Zl · Zp
 * - Java `Character.isSpaceChar`: Zs(NBSP U+00A0 · U+2007 · U+202F 포함) · Zl(U+2028) · Zp(U+2029)
 * - 보이지 않는 글자: 제로폭 문자 U+200B~U+200D · U+2060 · U+FEFF, 소프트 하이픈 U+00AD
 * - 한글 채움 문자: U+3164 · U+115F · U+1160 · U+FFA0 (2026-12-10 추가, 화면설계서 5-2-8)
 * JS `trim()`은 제로폭 문자 · 소프트 하이픈 · 한글 채움 문자를 지우지 않아서 따로 둔다. 모두 BMP 글자라 UTF-16 한 칸씩 봐도 된다.
 */
const BLANK_CHAR_RE =
  /^[\t\n\v\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\u200B-\u200D\u2060\uFEFF\u00AD\u3164\u115F\u1160\uFFA0]$/;
/**
 * 서버 `InputRules.isInvisibleChar`와 같은 집합 — 태그에서는 글 안 어디서든 지운다.
 * 제로폭 문자 · 소프트 하이픈 · 한글 채움 문자(2026-12-10, 서버 #108과 함께). NFKC 뒤 U+3164 · U+FFA0은 U+1160이 되어 여기서 지워진다.
 */
const INVISIBLE_RE = /[\u200B-\u200D\u2060\uFEFF\u00AD\u3164\u115F\u1160\uFFA0]/g;

/** U+001C~U+001F(정보 구분 문자)는 정규식 대신 코드값으로 본다 — 제어 문자를 정규식에 쓰지 않는다(no-control-regex) */
const isBlankChar = (ch: string) => {
  const code = ch.charCodeAt(0);
  return (code >= 0x1c && code <= 0x1f) || BLANK_CHAR_RE.test(ch);
};

/** 앞뒤의 빈 칸 글자를 지운다(서버 `trimBlank`). null · undefined는 빈 문자열. 보낼 값도 이 결과를 쓴다. */
export function trimBlank(v: string | null | undefined): string {
  const s = v ?? '';
  let start = 0;
  let end = s.length;
  while (start < end && isBlankChar(s.charAt(start))) start += 1;
  while (end > start && isBlankChar(s.charAt(end - 1))) end -= 1;
  return start === 0 && end === s.length ? s : s.slice(start, end);
}

/** 빈 칸 글자만 있거나 비었는가(서버 `isBlank`). 공백 · 줄바꿈 · 제로폭 문자 · 소프트 하이픈 · 한글 채움 문자만 있는 칸은 빈 칸이다. */
export function isBlankText(v: string | null | undefined): boolean {
  return trimBlank(v) === '';
}

/* ---------- 태그 (21-3 ②) ---------- */

/**
 * 태그 하나 정규화 — 서버 `PostInputRules.normalizeTag`와 같은 순서(21-3 ② · 5-2-8 태그):
 * NFKC(전각 → 반각) → 제로폭 문자 · 소프트 하이픈 · 한글 채움 문자를 글 안 어디서든 지움 → 앞뒤 빈 칸 지움 → 소문자.
 * 화면 규칙으로 앞에 붙은 '#'을 떼고 안쪽 공백을 하나로 줄인다. 칩 · `?tag=`에 이 값이 보인다(서버에 저장될 모양).
 */
export function normalizeTag(raw: string | null | undefined): string {
  const visible = (raw ?? '').normalize('NFKC').replace(INVISIBLE_RE, '');
  return trimBlank(trimBlank(visible).replace(/^#+/, '')).replace(/\s+/g, ' ').toLowerCase();
}

/** 글자 수(코드포인트) — 서버가 세는 방식. 이모지 하나가 1자다 */
export function codePointLength(v: string): number {
  return Array.from(v).length;
}

/** 앞에서 max자(코드포인트)까지. `slice`는 이모지를 반쪽으로 잘라, 서버가 그 글자를 INVALID_INPUT으로 거절한다 */
export function takeCodePoints(v: string, max: number): string {
  return codePointLength(v) > max ? Array.from(v).slice(0, max).join('') : v;
}
