import { VALIDATION_MSG } from '@/shared/lib/validators';
import { isFilled, SECTION_LABEL, SECTION_MAX } from './postText';

// 흐름문구 21 T2 · T15 — 빈 칸 판단은 서버 isBlank와 같고, 항목 길이 안내는 서버 문구와 같다

describe('isFilled (T2)', () => {
  it('보이지 않는 글자(제로폭 · 소프트 하이픈 · NBSP · BOM)와 공백만 있는 칸은 빈 칸', () => {
    for (const v of ['', '   ', '\n\t', '​', '­\n', '⁠﻿', ' ‌  ', '　‍', null, undefined]) {
      expect(isFilled(v)).toBe(false);
    }
  });

  it('보이는 글자가 하나라도 있으면 채운 칸', () => {
    expect(isFilled('가​')).toBe(true);
    expect(isFilled('­a')).toBe(true);
  });
});

describe('항목 길이 안내 (T15 동일성 ①)', () => {
  it('항목마다 5000자, 글자는 서버 POST_*_TOO_LONG(ErrorCode.java)과 같다', () => {
    expect(SECTION_MAX).toBe(5000);
    expect(VALIDATION_MSG.tooLong(SECTION_LABEL.PROBLEM, SECTION_MAX)).toBe('문제는 5000자까지 쓸 수 있어요.');
    expect(VALIDATION_MSG.tooLong(SECTION_LABEL.CAUSE, SECTION_MAX)).toBe('원인은 5000자까지 쓸 수 있어요.');
    expect(VALIDATION_MSG.tooLong(SECTION_LABEL.SOLUTION, SECTION_MAX)).toBe('해결은 5000자까지 쓸 수 있어요.');
    expect(VALIDATION_MSG.tooLong(SECTION_LABEL.DID, SECTION_MAX)).toBe('한 일은 5000자까지 쓸 수 있어요.');
    expect(VALIDATION_MSG.tooLong(SECTION_LABEL.LEARNED, SECTION_MAX)).toBe('배운 점은 5000자까지 쓸 수 있어요.');
  });
});
