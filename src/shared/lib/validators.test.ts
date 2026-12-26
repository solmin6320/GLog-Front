import {
  LIMITS,
  normalizeGithubLogin,
  normalizeInviteCode,
  normalizeTag,
  validateGithubLogin,
  validateInviteCode,
  validateNewTag,
  validateOptionalText,
  validateProfileImage,
  validateReason,
  validateRequiredText,
  validateSearch,
  validateTags,
  validateTeamName,
  validateTitle,
  VALIDATION_MSG,
} from './validators';

describe('validateSearch (E-61 · E-63)', () => {
  it('빈 값 · 공백만은 null (호출하는 쪽이 무동작 처리)', () => {
    expect(validateSearch('')).toBeNull();
    expect(validateSearch('   ')).toBeNull();
    expect(validateSearch(null)).toBeNull();
    expect(validateSearch(undefined)).toBeNull();
  });

  it('trim 후 1자 → "2자 이상 입력해 주세요."', () => {
    expect(validateSearch('R')).toBe('2자 이상 입력해 주세요.');
    expect(validateSearch('  R  ')).toBe('2자 이상 입력해 주세요.');
    expect(validateSearch('레')).toBe('2자 이상 입력해 주세요.');
    expect(validateSearch('🌱')).toBe('2자 이상 입력해 주세요.'); // 서버는 이모지 하나를 1자로 센다
    expect(validateSearch('🌱🌱')).toBeNull();
  });

  it('5-2-8 · 보이지 않는 글자를 앞뒤에서 지운 뒤 2자 · 50자로 본다(서버 검색어 판정과 같다)', () => {
    expect(validateSearch('\u200B\u00AD')).toBeNull(); // 빈 칸 = 호출하는 쪽 무동작
    expect(validateSearch('R\u200B')).toBe('2자 이상 입력해 주세요.');
    expect(validateSearch('\u00A0레\uFEFF')).toBe('2자 이상 입력해 주세요.');
    expect(validateSearch(`\u200B${'a'.repeat(50)}\u2060`)).toBeNull();
  });

  it('2 ~ 50자 통과, 51자 이상은 "검색어는 50자까지 쓸 수 있어요."', () => {
    expect(validateSearch('Re')).toBeNull();
    expect(validateSearch('  Redis  ')).toBeNull();
    expect(validateSearch('a'.repeat(50))).toBeNull();
    expect(validateSearch(` ${'a'.repeat(50)} `)).toBeNull();
    expect(validateSearch('a'.repeat(51))).toBe('검색어는 50자까지 쓸 수 있어요.');
  });
});

describe('필수 텍스트 · 사유', () => {
  it('받침에 따라 을/를 · 은/는', () => {
    expect(validateRequiredText('제목')('')).toBe('제목을 입력해 주세요.');
    expect(validateRequiredText('사유')('  ')).toBe('사유를 입력해 주세요.');
    expect(validateRequiredText('댓글', 500)('a'.repeat(501))).toBe('댓글은 500자까지 쓸 수 있어요.');
    expect(validateRequiredText('정정 사유', 10)('a'.repeat(11))).toBe('정정 사유는 10자까지 쓸 수 있어요.');
    expect(validateRequiredText('GitHub 아이디')(null)).toBe('GitHub 아이디를 입력해 주세요.');
  });

  it('통과하면 null, 앞뒤 공백은 길이에서 뺀다', () => {
    expect(validateRequiredText('댓글', 5)('  abcde  ')).toBeNull();
    expect(validateRequiredText('댓글')('a'.repeat(10_000))).toBeNull();
  });

  it('validateReason(label, max)', () => {
    const v = validateReason('거절 사유', LIMITS.exemptionReason);
    expect(v('')).toBe('거절 사유를 입력해 주세요.');
    expect(v('가'.repeat(200))).toBeNull();
    expect(v('가'.repeat(201))).toBe('거절 사유는 200자까지 쓸 수 있어요.');
  });

  it('흐름문구 21-8 T14 · 사유 · 공지 · 그 밖의 칸도 같은 빈 칸 규칙(지금 빈 칸 안내와 같은 글자)', () => {
    expect(validateReason('정정 사유', 500)('\u200B')).toBe('정정 사유를 입력해 주세요.');
    expect(validateReason('거절 사유', 200)('\u00AD\n')).toBe('거절 사유를 입력해 주세요.');
    expect(validateRequiredText('공지 제목', 100)('\u2060')).toBe('공지 제목을 입력해 주세요.');
    expect(validateRequiredText('댓글', 500)('\uFEFF\u200B')).toBe('댓글을 입력해 주세요.');
    expect(validateOptionalText('팀 설명', 100)(`\u200B${'가'.repeat(100)}\u200B`)).toBeNull();
    expect(validateInviteCode('\u200B')).toBe('초대코드를 입력해 주세요.');
    expect(validateGithubLogin('\u200B')).toBe('GitHub 아이디를 입력해 주세요.');
  });

  it('한글 채움 문자(U+3164 · U+115F · U+1160 · U+FFA0)만 있는 칸도 빈 칸 — 모든 칸에 같다', () => {
    expect(validateTitle('\u3164')).toBe('제목을 입력해 주세요.');
    expect(validateTitle('\u115F\u1160')).toBe('제목을 입력해 주세요.');
    expect(validateTitle(' \uFFA0\u200B ')).toBe('제목을 입력해 주세요.');
    expect(validateTeamName('\u3164\u3164')).toBe('팀 이름을 입력해 주세요.');
    expect(validateRequiredText('댓글', 500)('\uFFA0\n')).toBe('댓글을 입력해 주세요.');
    expect(validateReason('정정 사유', 500)('\u1160')).toBe('정정 사유를 입력해 주세요.');
    expect(validateSearch('\u3164\u3164')).toBeNull(); // 빈 칸 = 호출하는 쪽 무동작
    expect(validateSearch('R\u3164')).toBe('2자 이상 입력해 주세요.');
    // 앞뒤는 길이에서 빼고, 가운데는 글자로 남는다
    expect(validateTitle(`\u3164${'가'.repeat(60)}\uFFA0`)).toBeNull();
    expect(validateTitle(`${'가'.repeat(30)}\u3164${'가'.repeat(30)}`)).toBe('제목은 60자까지 쓸 수 있어요.');
  });

  it('validateOptionalText: 비어도 통과', () => {
    const v = validateOptionalText('팀 설명', LIMITS.teamDescription);
    expect(v('')).toBeNull();
    expect(v(undefined)).toBeNull();
    expect(v('가'.repeat(100))).toBeNull();
    expect(v('가'.repeat(101))).toBe('팀 설명은 100자까지 쓸 수 있어요.');
  });
});

describe('validateTitle (BD-04 ③ · 1~60자)', () => {
  it('필수', () => {
    expect(validateTitle('')).toBe('제목을 입력해 주세요.');
    expect(validateTitle('   ')).toBe('제목을 입력해 주세요.');
  });

  it('흐름문구 21-8 T1 · 보이지 않는 글자(제로폭 · 소프트 하이픈)만 있으면 빈 칸', () => {
    expect(validateTitle('\u200B')).toBe('제목을 입력해 주세요.');
    expect(validateTitle('\u00AD')).toBe('제목을 입력해 주세요.');
    expect(validateTitle('\u2060\uFEFF')).toBe('제목을 입력해 주세요.');
    expect(validateTitle(' \u200C\u00A0 ')).toBe('제목을 입력해 주세요.');
    expect(validateTeamName('\u200D')).toBe('팀 이름을 입력해 주세요.');
    expect(validateTitle('a\u200B')).toBeNull();
  });

  it('보이지 않는 글자 · 공백은 길이에서도 뺀다(서버도 정리한 값으로 센다)', () => {
    expect(validateTitle(`\u200B${'가'.repeat(60)}\u00AD `)).toBeNull();
  });

  it('60자까지', () => {
    expect(validateTitle('가')).toBeNull();
    expect(validateTitle('가'.repeat(60))).toBeNull();
    expect(validateTitle('가'.repeat(61))).toBe('제목은 60자까지 쓸 수 있어요.');
  });
});

describe('validateTeamName (TM-02 ① · 1~20자)', () => {
  it('필수 · 20자', () => {
    expect(validateTeamName('')).toBe('팀 이름을 입력해 주세요.');
    expect(validateTeamName('A')).toBeNull();
    expect(validateTeamName('사이드 프로젝트 A팀')).toBeNull();
    expect(validateTeamName('가'.repeat(20))).toBeNull();
    expect(validateTeamName('가'.repeat(21))).toBe('팀 이름은 20자까지 쓸 수 있어요.');
  });
});

describe('태그 (E-30 · 5개 · 개당 20자)', () => {
  it('normalizeTag: 앞뒤 공백 · 앞의 # 제거, 안쪽 공백 하나로, 소문자', () => {
    expect(normalizeTag('  Redis ')).toBe('redis');
    expect(normalizeTag('#Redis')).toBe('redis');
    expect(normalizeTag('## Redis')).toBe('redis');
    expect(normalizeTag('Spring   Boot')).toBe('spring boot');
    expect(normalizeTag('C#')).toBe('c#');
    expect(normalizeTag('#')).toBe('');
    expect(normalizeTag(null)).toBe('');
  });

  it('흐름문구 21-8 T7 · normalizeTag: 서버와 같은 순서 — NFKC → 보이지 않는 글자 지움 → 앞뒤 빈 칸 → 소문자', () => {
    expect(normalizeTag('ＲＥＡＣＴ')).toBe('react');
    expect(normalizeTag('re\u200Bact')).toBe('react');
    expect(normalizeTag('\u200B')).toBe('');
    expect(normalizeTag('#Ｃ＃')).toBe('c#');
    // 안쪽 어디서든 지운다: 제로폭 · 단어 잇기 · BOM · 소프트 하이픈
    expect(normalizeTag('\u00ADspr\u200Cing\u2060\uFEFF')).toBe('spring');
    // 전각 공백 · NBSP도 NFKC로 공백이 되어 앞뒤에서 지워진다
    expect(normalizeTag('\u3000\u00A0Redis\u00A0')).toBe('redis');
    // NFKC로 늘어나는 글자: ㎏ → kg
    expect(normalizeTag('㎏')).toBe('kg');
  });

  it('normalizeTag: 한글 채움 문자(U+3164 · U+115F · U+1160 · U+FFA0)도 보이지 않는 글자 — 앞뒤 · 안쪽 어디서든 지운다', () => {
    for (const f of ['\u3164', '\u115F', '\u1160', '\uFFA0']) {
      expect(normalizeTag(f)).toBe('');
      expect(normalizeTag(`${f}React${f}`)).toBe('react');
      expect(normalizeTag(`re${f}act`)).toBe('react');
      expect(normalizeTag(`스${f}프링`)).not.toContain('\u1160'); // NFKC 뒤 U+1160도 남지 않는다
      expect(normalizeTag(`#${f}스프링`)).toBe('스프링');
    }
    // 채움 문자만 = 빈 입력 = 무동작(안내 없음), 채움 문자를 뺀 값으로 중복을 본다
    expect(validateNewTag('\u3164\uFFA0', [])).toBeNull();
    expect(validateNewTag('re\u3164act', ['react'])).toBe('이미 단 태그예요.');
  });

  it('흐름문구 21-8 T8 · validateNewTag: 정리한 값으로 길이 · 중복을 본다', () => {
    // 보이지 않는 글자만 = 빈 입력 = 무동작(안내 없음)
    expect(normalizeTag('\u200B\u00AD')).toBe('');
    expect(validateNewTag('\u200B', [])).toBeNull();
    // 전각 · 대문자도 같은 태그
    expect(validateNewTag('ＲＥＡＣＴ', ['react'])).toBe('이미 단 태그예요.');
    // NFKC로 21자가 되는 입력(㎏ 11개 = 입력 11자 → 정리 22자)
    expect(validateNewTag('㎏'.repeat(11), [])).toBe('태그는 20자까지 쓸 수 있어요.');
    expect(validateNewTag('㎏'.repeat(10), [])).toBeNull();
  });

  it('validateTags: 통과', () => {
    expect(validateTags([])).toBeNull();
    expect(validateTags(['Redis', 'Spring', 'C#', '트러블슈팅', 'a'.repeat(20)])).toBeNull();
  });

  it('validateTags: 6개', () => {
    expect(validateTags(['a', 'b', 'c', 'd', 'e', 'f'])).toBe('태그는 5개까지 달 수 있어요.');
  });

  it('validateTags: 21자 · 빈 태그 · # 시작 · 중복(대소문자 무시)', () => {
    expect(validateTags(['a'.repeat(21)])).toBe('태그는 20자까지 쓸 수 있어요.');
    expect(validateTags(['Redis', '  '])).toBe(VALIDATION_MSG.tagEmpty);
    expect(validateTags(['#Redis'])).toBe(VALIDATION_MSG.tagHash);
    expect(validateTags(['Redis', 'redis'])).toBe(VALIDATION_MSG.tagDuplicate);
  });

  it('validateNewTag: 하나 추가할 때', () => {
    expect(validateNewTag('', ['Redis'])).toBeNull();
    expect(validateNewTag('#Spring', ['Redis'])).toBeNull();
    expect(validateNewTag('#REDIS', ['Redis'])).toBe(VALIDATION_MSG.tagDuplicate);
    expect(validateNewTag('x', ['a', 'b', 'c', 'd', 'e'])).toBe('태그는 5개까지 달 수 있어요.');
    expect(validateNewTag('a'.repeat(21), [])).toBe('태그는 20자까지 쓸 수 있어요.');
  });
});

describe('초대코드 (TM-03 ①)', () => {
  it('normalizeInviteCode: trim + 대문자', () => {
    expect(normalizeInviteCode('  jd7k-q2ma ')).toBe('JD7K-Q2MA');
  });

  it('필수 · 영문 숫자 - · 4~20자 (제안)', () => {
    expect(validateInviteCode('')).toBe('초대코드를 입력해 주세요.');
    expect(validateInviteCode('JD7K-Q2MA')).toBeNull();
    expect(validateInviteCode('jd7k-q2ma')).toBeNull();
    expect(validateInviteCode('ABC')).toBe(VALIDATION_MSG.inviteCode);
    expect(validateInviteCode('JD7K Q2MA')).toBe(VALIDATION_MSG.inviteCode);
    expect(validateInviteCode('초대코드')).toBe(VALIDATION_MSG.inviteCode);
    expect(validateInviteCode('A'.repeat(21))).toBe(VALIDATION_MSG.inviteCode);
  });
});

describe('GitHub 아이디 (TM-06 ②)', () => {
  it('normalizeGithubLogin: 앞의 @ 제거', () => {
    expect(normalizeGithubLogin(' @handong-gwan ')).toBe('handong-gwan');
  });

  it.each(['handong-gwan', '@chulsoo-kim', 'a', 'A1', 'a'.repeat(39)])('통과: %s', (v) => {
    expect(validateGithubLogin(v)).toBeNull();
  });

  it('빈 값', () => {
    expect(validateGithubLogin('')).toBe('GitHub 아이디를 입력해 주세요.');
    expect(validateGithubLogin('@')).toBe('GitHub 아이디를 입력해 주세요.');
  });

  it.each(['-abc', 'abc-', 'a--b', 'a_b', 'a.b', '한동관', 'a b', 'a'.repeat(40)])('형식 아님: %s', (v) => {
    expect(validateGithubLogin(v)).toBe('GitHub 아이디 형식이 아니에요.');
  });
});

describe('validateProfileImage (E-56)', () => {
  const MB = 1024 * 1024;

  it('jpg · png · webp 5MB 이하 통과', () => {
    expect(validateProfileImage({ name: 'a.jpg', type: 'image/jpeg', size: 5 * MB })).toBeNull();
    expect(validateProfileImage({ name: 'a.png', type: 'image/png', size: 1 })).toBeNull();
    expect(validateProfileImage({ name: 'a.webp', type: 'image/webp', size: MB })).toBeNull();
    expect(validateProfileImage({ name: 'a.JPEG', type: '', size: MB })).toBeNull();
  });

  it('형식 · 용량 (ACC-PR02-02)', () => {
    expect(validateProfileImage({ name: 'a.gif', type: 'image/gif', size: MB })).toBe(
      'jpg, png, webp만 올릴 수 있어요.',
    );
    expect(validateProfileImage({ name: 'a.jpg', type: 'image/jpeg', size: 6 * MB })).toBe(
      '5MB 이하 이미지만 올릴 수 있어요.',
    );
  });
});
