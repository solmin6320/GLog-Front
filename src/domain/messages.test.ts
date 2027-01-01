import { describe, expect, it } from 'vitest';
import { CHAT_CHANNEL_NAME_ERRORS, CHAT_MSG, channelNameError, chatSendFailure, chatUploadFailure, josa, messageFor, MSG, RATE_LIMIT_COPY, rateLimitMessage, TEAM_REPO_LIMIT_COPY, teamImageLater, teamImageRetry, type TeamImageFailure, type WriteKind } from './messages';

const ALL_CODES = [
  'UNAUTHENTICATED', 'ACCOUNT_SUSPENDED', 'FORBIDDEN', 'NOT_FOUND', 'POST_DELETED',
  'LOGIN_CODE_INVALID', 'LOGIN_STORAGE_BLOCKED', 'VALIDATION_FAILED', 'INVITE_CODE_NOT_FOUND', 'ALREADY_TEAM_MEMBER', 'TEAM_JOIN_BLOCKED',
  'INVITEE_NOT_FOUND', 'TEAM_GONE', 'LAST_MEMBER', 'TEAM_HAS_ACTIVE_WARNINGS', 'EXEMPTION_DUPLICATE',
  'JUDGMENT_NOT_CORRECTABLE', 'SYSTEM_NOTICE_UNDELETABLE', 'PREVIEW_STALE', 'RECALC_BUSY', 'INTERNAL', 'NETWORK',
  'RATE_LIMITED', 'TEAM_REPO_LIMIT_EXCEEDED',
  'CHAT_CHANNEL_NAME_REQUIRED', 'CHAT_CHANNEL_NAME_DUPLICATE', 'CHAT_CHANNEL_LIMIT_EXCEEDED',
  'CHAT_ATTACHMENT_INVALID', 'CHAT_ATTACHMENT_EXECUTABLE', 'CHAT_ATTACHMENT_DAILY_LIMIT_EXCEEDED', 'CHAT_ATTACHMENT_PENDING_LIMIT_EXCEEDED',
  'CHAT_ATTACHMENT_UNAVAILABLE', 'CHAT_ATTACHMENT_UPLOAD_FAILED',
];

/** 문구 규칙 (요구사항 5-4): 한 문장 40자 · 기술 용어 금지 · 해요체 */
function expectFriendly(text: string) {
  const sentences = text.split(/(?<=[.?!])\s+/);
  for (const s of sentences) expect(s.length, s).toBeLessThanOrEqual(40);
  expect(text).not.toMatch(/토큰|서버|API|401|GraphQL|token|server/i);
  expect(text).not.toMatch(/(습니다|합니다|됩니다)/);
}

describe('josa', () => {
  it.each([
    ['닉네임', '을/를', '닉네임을'],
    ['제목', '을/를', '제목을'],
    ['팀 이름', '을/를', '팀 이름을'],
    ['내용', '을/를', '내용을'],
    ['소개', '을/를', '소개를'],
    ['초대코드', '을/를', '초대코드를'],
    ['GitHub 아이디', '을/를', 'GitHub 아이디를'],
    ['팀', '이/가', '팀이'],
    ['회원', '은/는', '회원은'],
    ['사과', '과/와', '사과와'],
    ['서울', '으로/로', '서울로'], // ㄹ 받침 → 로
    ['집', '으로/로', '집으로'],
    ['학교', '으로/로', '학교로'],
    ['닉네임(별명)', '을/를', '닉네임(별명)을'],
  ] as const)('%s + %s → %s', (word, pair, expected) => {
    expect(josa(word, pair)).toBe(expected);
  });

  it.each([
    ['1', '이/가', '1이'], // 일
    ['2', '이/가', '2가'], // 이
    ['3', '을/를', '3을'], // 삼
    ['5', '은/는', '5는'], // 오
    ['10', '을/를', '10을'], // 십
    ['7', '으로/로', '7로'], // 칠 (ㄹ)
    ['6', '으로/로', '6으로'], // 육
    ['20자', '이/가', '20자가'],
  ] as const)('숫자는 한국어로 읽는다: %s + %s → %s', (word, pair, expected) => {
    expect(josa(word, pair)).toBe(expected);
  });

  it('한글 · 숫자가 아니면 뒤쪽 형태', () => {
    expect(josa('Redis', '을/를')).toBe('Redis를');
    expect(josa('', '이/가')).toBe('가');
  });
});

describe('MSG', () => {
  it('표준 문구 (요구사항 5-4)', () => {
    expect(MSG.forbidden).toBe('이 페이지에 들어올 권한이 없어요.');
    expect(MSG.notFound).toBe('찾는 내용이 없어요. 삭제됐을 수 있어요.');
    expect(MSG.server).toBe('잠시 문제가 생겼어요. 조금 뒤에 다시 시도해 주세요.');
    expect(MSG.network).toBe('인터넷 연결을 확인해 주세요.');
    expect(MSG.expired).toBe('로그인이 만료됐어요. 다시 로그인해 주세요.');
    expect(MSG.required('닉네임')).toBe('닉네임을 입력해 주세요.');
    expect(MSG.required('소개')).toBe('소개를 입력해 주세요.');
    expect(MSG.searchTooShort).toBe('2자 이상 입력해 주세요.');
  });

  it('모든 문구가 문구 규칙을 지킨다', () => {
    for (const v of Object.values(MSG)) expectFriendly(typeof v === 'function' ? v('제목') : v);
  });
});

describe('messageFor', () => {
  it('33개 코드 모두 문구가 있고 규칙을 지킨다', () => {
    expect(ALL_CODES).toHaveLength(33);
    for (const code of ALL_CODES) {
      const text = messageFor({ code });
      expect(text, code).toBeTruthy();
      expectFriendly(text);
    }
  });

  it('A3 7-2 문구', () => {
    expect(messageFor({ code: 'LOGIN_CODE_INVALID' })).toBe('로그인 정보가 만료됐어요. 처음부터 다시 해 주세요.');
    expect(messageFor({ code: 'INVITE_CODE_NOT_FOUND' })).toBe('그런 초대코드가 없어요. 다시 확인해 주세요.');
    expect(messageFor({ code: 'TEAM_JOIN_BLOCKED' })).toBe('이 팀에는 참가할 수 없어요. 팀장에게 문의해 주세요.');
    expect(messageFor({ code: 'LAST_MEMBER' })).toBe('다른 팀원이 없어 나갈 수 없어요. 팀 삭제만 할 수 있어요.');
    expect(messageFor({ code: 'EXEMPTION_DUPLICATE' })).toBe('이미 요청한 주간이에요.');
    expect(messageFor({ code: 'PREVIEW_STALE' })).toBe(MSG.previewStale);
    expect(messageFor({ code: 'NETWORK' })).toBe(MSG.network);
    expect(messageFor({ code: 'RECALC_BUSY' })).toBe(MSG.server);
    expect(messageFor({ code: 'POST_DELETED' })).toBe('삭제된 글이에요.');
  });

  it('화면별 덮어쓰기 · field별 문구 · 모르는 코드', () => {
    expect(messageFor({ code: 'ALREADY_TEAM_MEMBER' }, { ALREADY_TEAM_MEMBER: '이미 팀에 있는 회원이에요.' })).toBe('이미 팀에 있는 회원이에요.');
    expect(messageFor({ code: 'VALIDATION_FAILED', field: 'file.size' })).toBe('5MB 이하 이미지만 올릴 수 있어요.');
    expect(messageFor({ code: 'VALIDATION_FAILED', field: 'title' })).toBe('입력한 내용을 다시 확인해 주세요.');
    expect(messageFor({ code: 'WHAT_IS_THIS' })).toBe(MSG.server);
  });
});

describe('쓰기 빈도 제한 문구 (흐름문구 35-2 · 35-3 · 29-12 ③, 35-8 R5)', () => {
  const DAILY: [WriteKind, string, string][] = [
    ['createPost', '글을 너무 자주 등록했어요. 잠시 뒤에 다시 등록해 주세요.', '오늘은 글을 더 등록할 수 없어요. 내일 다시 등록해 주세요.'],
    ['createComment', '댓글을 너무 자주 등록했어요. 잠시 뒤에 다시 등록해 주세요.', '오늘은 댓글을 더 등록할 수 없어요. 내일 다시 등록해 주세요.'],
    ['sendChatMessage', '메시지를 너무 자주 보냈어요. 잠시 뒤에 다시 보내 주세요.', '오늘은 메시지를 더 보낼 수 없어요. 내일 다시 보내 주세요.'],
    ['createTeamImageUpload', '팀 이미지를 너무 자주 올렸어요. 잠시 뒤에 다시 올려 주세요.', '오늘은 팀 이미지를 더 올릴 수 없어요. 내일 다시 올려 주세요.'],
    ['inviteToTeam', '초대를 너무 자주 보냈어요. 잠시 뒤에 다시 보내 주세요.', '오늘은 초대를 더 보낼 수 없어요. 내일 다시 보내 주세요.'],
  ];
  const MINUTE_ONLY: [WriteKind, string][] = [
    ['updatePost', '글을 너무 자주 수정했어요. 잠시 뒤에 다시 수정해 주세요.'],
    ['deletePost', '글을 너무 자주 삭제했어요. 잠시 뒤에 다시 삭제해 주세요.'],
    ['updateComment', '댓글을 너무 자주 수정했어요. 잠시 뒤에 다시 수정해 주세요.'],
    ['deleteComment', '댓글을 너무 자주 삭제했어요. 잠시 뒤에 다시 삭제해 주세요.'],
    ['createTeam', '팀을 너무 자주 만들었어요. 잠시 뒤에 다시 만들어 주세요.'],
    ['editChatMessage', '메시지를 너무 자주 수정했어요. 잠시 뒤에 다시 수정해 주세요.'],
    ['deleteChatMessage', '메시지를 너무 자주 삭제했어요. 잠시 뒤에 다시 삭제해 주세요.'],
    ['createChatAttachmentUpload', '사진과 파일을 너무 자주 올렸어요. 잠시 뒤에 다시 올려 주세요.'],
  ];

  it.each(DAILY)('하루 상한이 있는 %s: r 1 · 30 · 60 · 없음 · 숫자 아님 → 1분 문구, 61 · 3600 · 86399 · 86400 → 하루 문구', (kind, minute, day) => {
    for (const r of [1, 30, 60, undefined, '37', null, Number.NaN]) expect(rateLimitMessage(kind, r), String(r)).toBe(minute);
    for (const r of [61, 3600, 86399, 86400]) expect(rateLimitMessage(kind, r), String(r)).toBe(day);
  });

  it.each(MINUTE_ONLY)('하루 상한이 없는 %s: r 61 · 86399도 1분 문구 (내일이라는 틀린 약속을 하지 않는다)', (kind, minute) => {
    for (const r of [1, 60, undefined, 61, 86399]) expect(rateLimitMessage(kind, r), String(r)).toBe(minute);
  });

  it('표에 없는 쓰기(종류 모름) → "너무 자주 시도했어요. 잠시 뒤에 다시 시도해 주세요." · 공용 문구도 같다', () => {
    expect(rateLimitMessage(undefined, 3600)).toBe('너무 자주 시도했어요. 잠시 뒤에 다시 시도해 주세요.');
    expect(messageFor({ code: 'RATE_LIMITED' })).toBe('너무 자주 시도했어요. 잠시 뒤에 다시 시도해 주세요.');
  });

  it('모든 문구가 규칙을 지키고 숫자(남은 때)를 보이지 않는다', () => {
    expect(Object.keys(RATE_LIMIT_COPY)).toHaveLength(13);
    for (const { minute, day } of Object.values(RATE_LIMIT_COPY)) {
      for (const text of [minute, day].filter((x): x is string => !!x)) {
        expectFriendly(text);
        expect(text).not.toMatch(/\d/);
      }
    }
  });

  it.each([
    ['TEAM_IMAGE_UNREADABLE', '이미지를 열지 못했어요. 다른 이미지를 골라 주세요.'],
    ['TEAM_IMAGE_INVALID', '올릴 수 없는 이미지예요. 다른 이미지를 골라 주세요.'],
    ['TEAM_IMAGE_UPLOAD_FAILED', '이미지를 올리지 못했어요. [저장]을 다시 눌러 주세요.'],
    ['TEAM_IMAGE_UPLOAD_EXPIRED', '이미지를 올리지 못했어요. [저장]을 다시 눌러 주세요.'],
    ['TEAM_IMAGE_UNAVAILABLE', '지금은 이미지를 올릴 수 없어요. 조금 뒤에 다시 시도해 주세요.'],
  ])('팀 이미지 (47-5): %s', (code, text) => {
    expect(messageFor({ code })).toBe(text);
    expectFriendly(text);
  });

  const failed = (code: string, o: Partial<TeamImageFailure> = {}): TeamImageFailure => ({ action: 'set', code, unconfirmed: false, ...o });
  it.each([
    // [실패, 팀 관리의 칸이 열려 있을 때, 팀을 만든 뒤 · 화면을 떠난 뒤]
    [failed('TEAM_IMAGE_UPLOAD_FAILED'), '이미지를 올리지 못했어요. [저장]을 다시 눌러 주세요.', '이미지는 올리지 못했어요. 팀 관리에서 다시 올려 주세요.'],
    [failed('TEAM_IMAGE_UPLOAD_EXPIRED'), '이미지를 올리지 못했어요. [저장]을 다시 눌러 주세요.', '이미지는 올리지 못했어요. 팀 관리에서 다시 올려 주세요.'],
    [failed('TEAM_IMAGE_INVALID'), '올릴 수 없는 이미지예요. 다른 이미지를 골라 주세요.', '이미지는 올리지 못했어요. 팀 관리에서 다른 이미지를 올려 주세요.'],
    [failed('TEAM_IMAGE_UNAVAILABLE'), '지금은 이미지를 올릴 수 없어요. 조금 뒤에 다시 시도해 주세요.', '이미지는 올리지 못했어요. 조금 뒤에 팀 관리에서 다시 올려 주세요.'],
    [failed('RATE_LIMITED'), '팀 이미지를 너무 자주 올렸어요. 잠시 뒤에 다시 올려 주세요.', '이미지는 올리지 못했어요. 잠시 뒤에 팀 관리에서 다시 올려 주세요.'],
    [failed('RATE_LIMITED', { retryAfterSeconds: 60 }), '팀 이미지를 너무 자주 올렸어요. 잠시 뒤에 다시 올려 주세요.', '이미지는 올리지 못했어요. 잠시 뒤에 팀 관리에서 다시 올려 주세요.'],
    [failed('RATE_LIMITED', { retryAfterSeconds: 61 }), '오늘은 팀 이미지를 더 올릴 수 없어요. 내일 다시 올려 주세요.', '이미지는 올리지 못했어요. 내일 팀 관리에서 다시 올려 주세요.'],
    [failed('FORBIDDEN'), MSG.forbidden, '이미지는 올리지 못했어요. 팀 관리에서 다시 올려 주세요.'],
    [failed('NETWORK'), MSG.network, '이미지는 올리지 못했어요. 팀 관리에서 다시 올려 주세요.'],
    [failed('INTERNAL', { unconfirmed: true }), '이미지가 바뀌었는지 확인하지 못했어요. [저장]을 다시 눌러 주세요.', '이미지가 올라갔는지는 확인하지 못했어요. 팀 관리에서 확인해 주세요.'],
    [failed('INTERNAL', { action: 'remove' }), '이미지를 지우지 못했어요. [저장]을 다시 눌러 주세요.', '이미지를 지우지 못했어요. 팀 관리에서 확인해 주세요.'],
    [failed('FORBIDDEN', { action: 'remove' }), MSG.forbidden, '이미지를 지우지 못했어요. 팀 관리에서 확인해 주세요.'],
    [failed('NETWORK', { action: 'remove' }), MSG.network, '이미지를 지우지 못했어요. 팀 관리에서 확인해 주세요.'],
  ])('팀 이미지를 저장하지 못함: %o', (f, retry, later) => {
    expect(teamImageRetry(f)).toBe(retry);
    expect(teamImageLater(f)).toBe(later);
    for (const text of [retry, later]) expectFriendly(text);
  });

  it('팀 레포 연결 20개 (35-4): 서버 문구와 같은 글자 · 해제 안내 · {n}/20', () => {
    expect(messageFor({ code: 'TEAM_REPO_LIMIT_EXCEEDED' })).toBe('레포는 팀당 20개까지 연결할 수 있어요.');
    expect(TEAM_REPO_LIMIT_COPY.reached(20)).toBe('레포는 팀당 20개까지 연결할 수 있어요.');
    expect(TEAM_REPO_LIMIT_COPY.unlinkHint).toBe('연결을 해제하면 새 레포를 연결할 수 있어요.');
    expect(TEAM_REPO_LIMIT_COPY.count(7, 20)).toBe('7/20');
    expect(TEAM_REPO_LIMIT_COPY.countLabel(7, 20)).toBe('연결한 레포 7개, 최대 20개');
  });
});

describe('팀 채팅 문구 (흐름문구 49-8 · 49-12 · 49-13)', () => {
  const failure = { code: 'INTERNAL', kind: 'rejected' as const, alone: true, away: false, channel: '일반' };

  it('모든 문구가 문구 규칙을 지킨다', () => {
    for (const v of [...Object.values(CHAT_MSG), ...Object.values(CHAT_CHANNEL_NAME_ERRORS)]) expectFriendly(typeof v === 'function' ? v('일반') : v);
  });

  it('답을 못 받음은 글이 혼자인지에 따라 다르다', () => {
    const lost = { ...failure, code: 'NO_ANSWER', kind: 'unconfirmed' as const };
    expect(chatSendFailure(lost)).toEqual({ tone: 'error', text: '보냈는지 확인하지 못했어요. 고치지 않고 다시 보내면 두 번 올라가지 않아요.' });
    expect(chatSendFailure({ ...lost, alone: false })?.text).toBe('보냈는지 확인하지 못했어요. 목록에 있는지 먼저 확인해 주세요.');
  });

  it('거절은 코드마다 다르고, 화면이 말하는 것은 토스트가 없다', () => {
    expect(chatSendFailure(failure)?.text).toBe('메시지를 보내지 못했어요. 조금 뒤에 다시 보내 주세요.');
    expect(chatSendFailure({ ...failure, code: 'RATE_LIMITED', retryAfterSeconds: 3600 })).toEqual({ tone: 'info', text: '오늘은 메시지를 더 보낼 수 없어요. 내일 다시 보내 주세요.' });
    expect(chatSendFailure({ ...failure, code: 'VALIDATION_FAILED' })?.text).toBe('입력한 내용을 다시 확인해 주세요.');
    for (const code of ['UNAUTHENTICATED', 'ACCOUNT_SUSPENDED', 'NOT_FOUND', 'FORBIDDEN']) expect(chatSendFailure({ ...failure, code })).toBeNull();
  });

  it('떠난 뒤에는 까닭과 상관없이 같은 글자다. 채널이 삭제됐을 때만 다르고, 로그인이 풀렸으면 없다', () => {
    const away = { ...failure, away: true };
    for (const code of ['INTERNAL', 'RATE_LIMITED', 'VALIDATION_FAILED']) expect(chatSendFailure({ ...away, code })?.text).toBe("'일반'에 메시지를 보내지 못했어요. 쓴 글은 그 채널 입력칸에 있어요.");
    expect(chatSendFailure({ ...away, code: 'NOT_FOUND' })?.text).toBe("'일반' 채널이 삭제돼 메시지를 보내지 못했어요.");
    expect(chatSendFailure({ ...away, code: 'UNAUTHENTICATED' })).toBeNull();
  });

  it('답글은 떠난 뒤의 글자가 답글 입력칸을 가리키고, NOT_FOUND는 원래 메시지가 삭제된 것이다 (49-15)', () => {
    const away = { ...failure, away: true, reply: true };
    expect(chatSendFailure({ ...away, code: 'INTERNAL' })?.text).toBe("'일반'에 답글을 보내지 못했어요. 쓴 글은 그 답글 입력칸에 있어요.");
    expect(chatSendFailure({ ...away, code: 'NOT_FOUND' })?.text).toBe('메시지가 삭제돼 답글을 보내지 못했어요.');
  });

  it('CF34: 사진이나 파일만 보내다 떠났으면 둘째 문장이 쓴 글을 말하지 않는다 (49-8)', () => {
    const away = { ...failure, away: true, filesOnly: true };
    const lost = { ...away, code: 'NO_ANSWER', kind: 'unconfirmed' as const };
    expect(chatSendFailure(away)?.text).toBe("'일반'에 메시지를 보내지 못했어요. 보내지 못한 것은 그 채널 입력칸에 있어요.");
    expect(chatSendFailure(lost)?.text).toBe("'일반'에 메시지를 보냈는지 확인하지 못했어요. 보내지 못한 것은 그 채널 입력칸에 있어요.");
    expect(chatSendFailure({ ...away, reply: true })?.text).toBe("'일반'에 답글을 보내지 못했어요. 보내지 못한 것은 그 답글 입력칸에 있어요.");
    expect(chatSendFailure({ ...lost, reply: true })?.text).toBe("'일반'에 답글을 보냈는지 확인하지 못했어요. 보내지 못한 것은 그 답글 입력칸에 있어요.");
  });

  it('채널 이름 오류는 칸 아래, 나머지는 토스트', () => {
    expect(channelNameError('CHAT_CHANNEL_NAME_DUPLICATE')).toBe('이미 있는 채널 이름이에요.');
    expect(channelNameError('VALIDATION_FAILED')).toBe('채널 이름을 다시 확인해 주세요.');
    expect(channelNameError('CHAT_CHANNEL_LIMIT_EXCEEDED')).toBeNull();
  });
});

describe('사진과 파일의 오류 (49-21)', () => {
  it.each([
    ['CHAT_ATTACHMENT_EXECUTABLE', 'error', '실행 파일은 올릴 수 없어요.'],
    ['VALIDATION_FAILED', 'error', '올릴 수 없는 파일이에요.'],
    ['RATE_LIMITED', 'info', '사진과 파일을 너무 자주 올렸어요. 잠시 뒤에 다시 올려 주세요.'],
    ['CHAT_ATTACHMENT_DAILY_LIMIT_EXCEEDED', 'info', '오늘 올릴 수 있는 양을 넘었어요. 내일 다시 올려 주세요.'],
    ['CHAT_ATTACHMENT_PENDING_LIMIT_EXCEEDED', 'info', '올리고 보내지 않은 것이 너무 많아요. 내일 다시 올려 주세요.'],
    ['CHAT_ATTACHMENT_UNAVAILABLE', 'error', '지금은 사진과 파일을 올릴 수 없어요. 조금 뒤에 다시 시도해 주세요.'],
  ])('올릴 때 %s', (code, tone, text) => expect(chatUploadFailure({ code })).toEqual({ tone, text }));

  it.each(['NETWORK', 'INTERNAL', 'UNAUTHENTICATED', 'ACCOUNT_SUSPENDED', 'NOT_FOUND', 'FORBIDDEN'])('올릴 때 %s는 토스트가 없다', (code) => expect(chatUploadFailure({ code })).toBeNull());

  it.each([
    ['CHAT_ATTACHMENT_EXECUTABLE', '실행 파일이 있어 보내지 못했어요. 빼고 다시 보내 주세요.'],
    ['CHAT_ATTACHMENT_UNAVAILABLE', '지금은 사진과 파일을 보낼 수 없어요. 조금 뒤에 다시 보내 주세요.'],
    ['CHAT_ATTACHMENT_INVALID', '사진이나 파일을 확인하지 못했어요. 다시 올려 주세요.'],
  ])('보낼 때 %s', (code, text) => expect(chatSendFailure({ code, kind: 'rejected', alone: true, away: false, channel: '일반' })).toEqual({ tone: 'error', text }));
});
