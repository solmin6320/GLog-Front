import { describe, expect, it } from 'vitest';
import { codePointLength, isBlankText, trimBlank } from './inputText';

/** 서버 `InputRules.isBlankChar`와 같은 집합 (Java isWhitespace ∪ isSpaceChar ∪ 제로폭 · 소프트 하이픈 ∪ 한글 채움 문자) */
const BLANK = [
  '\t', '\n', '\u000B', '\f', '\r', '\u001C', '\u001D', '\u001E', '\u001F',
  ' ', ' ', ' ', ' ', ' ', ' ', ' ', ' ', ' ', ' ', ' ', ' ',
  ' ', ' ', ' ', ' ', ' ', ' ', '　',
  '​', '‌', '‍', '⁠', '﻿', '­',
  // 한글 채움 문자 (2026-12-10 추가)
  '\u3164', '\u115F', '\u1160', '\uFFA0',
];

/** 서버가 빈 칸으로 보지 않는 글자 — JS \s에도 없거나(U+0085 · U+180E) 보이는 글자 */
const NOT_BLANK = ['\u0085', '᠎', '‎', '͏', 'a', '가', '-', '_', '😀'];

describe('빈 칸 글자 (화면설계서 5-2-8 · 흐름문구 21-3 ①)', () => {
  it.each(BLANK.map((c) => [c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0'), c]))(
    'U+%s 하나만 있으면 빈 칸',
    (_, c) => {
      expect(isBlankText(c)).toBe(true);
      expect(trimBlank(`${c}a${c}`)).toBe('a');
    },
  );

  it.each(NOT_BLANK.map((c) => [c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0'), c]))(
    'U+%s는 빈 칸 글자가 아니다(서버와 같다)',
    (_, c) => {
      expect(isBlankText(c)).toBe(false);
      expect(trimBlank(c)).toBe(c);
    },
  );

  it('앞뒤만 지우고 안쪽은 그대로 둔다 · null · undefined는 빈 문자열', () => {
    expect(trimBlank(' ​a​ b­\n')).toBe('a​ b');
    expect(trimBlank(BLANK.join(''))).toBe('');
    expect(trimBlank(null)).toBe('');
    expect(trimBlank(undefined)).toBe('');
    expect(isBlankText(null)).toBe(true);
    expect(isBlankText('')).toBe(true);
  });

  it('흐름문구 21-8 T2(공용 판단) · 줄바꿈 · 보이지 않는 글자만 = 빈 칸, 보이는 글자가 있으면 채움', () => {
    expect(isBlankText('​')).toBe(true);
    expect(isBlankText('­\n')).toBe(true);
    expect(isBlankText('가​')).toBe(false);
  });

  it('한글 채움 문자(U+3164 · U+115F · U+1160 · U+FFA0)만 = 빈 칸, 앞뒤는 지우고 가운데는 남긴다', () => {
    const FILLERS = ['\u3164', '\u115F', '\u1160', '\uFFA0'];
    expect(isBlankText(FILLERS.join(''))).toBe(true);
    expect(isBlankText('\u3164 \u200B\n')).toBe(true);
    for (const f of FILLERS) {
      expect(isBlankText(f.repeat(3))).toBe(true);
      expect(trimBlank(`${f}${f}가${f}나${f}`)).toBe(`가${f}나`);
      expect(isBlankText(`${f}가`)).toBe(false);
    }
  });

  it('붙여 넣은 긴 글도 바로 끝난다(앞뒤만 한 번씩 훑는다)', () => {
    const long = `${' '.repeat(100_000)}a${' ​'.repeat(100_000)}b`;
    const t0 = performance.now();
    expect(trimBlank(long)).toBe(long.slice(100_000));
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

describe('codePointLength', () => {
  it('서버처럼 코드포인트로 센다 — 이모지 하나가 1자', () => {
    expect(codePointLength('react')).toBe(5);
    expect(codePointLength('😀😀')).toBe(2);
    expect('😀😀'.length).toBe(4);
    expect(codePointLength('')).toBe(0);
  });
});
