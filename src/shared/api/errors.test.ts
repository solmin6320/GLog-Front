import { CombinedGraphQLErrors, ServerError, ServerParseError } from '@apollo/client';
import { describe, expect, it } from 'vitest';
import { messageFor } from '@/domain/messages';
import { appError, isAppError, normalizeError } from './errors';

function gqlErrors(...extensions: Record<string, unknown>[]) {
  return new CombinedGraphQLErrors({ data: null, errors: extensions.map((ext) => ({ message: 'x', extensions: ext })) });
}

function serverError(status: number, bodyText = '') {
  return new ServerError(`status ${status}`, { response: new Response(bodyText, { status }), bodyText });
}

describe('normalizeError', () => {
  it('GraphQL 오류: 첫 오류의 extensions.code를 쓴다 (+ field)', () => {
    expect(normalizeError(gqlErrors({ code: 'VALIDATION_FAILED', classification: 'BAD_REQUEST', field: 'title' }, { code: 'FORBIDDEN' }))).toEqual({
      code: 'VALIDATION_FAILED',
      category: 'validation',
      field: 'title',
    });
    expect(normalizeError(gqlErrors({ code: 'TEAM_JOIN_BLOCKED', classification: 'FORBIDDEN' }))).toEqual({
      code: 'TEAM_JOIN_BLOCKED',
      category: 'forbidden',
    });
    expect(normalizeError(gqlErrors({ code: 'PREVIEW_STALE' })).category).toBe('conflict');
    expect(normalizeError(gqlErrors({ code: 'ACCOUNT_SUSPENDED' })).category).toBe('status');
    expect(normalizeError(gqlErrors({ code: 'POST_DELETED' })).category).toBe('notFound');
    expect(normalizeError(gqlErrors({ code: 'RECALC_BUSY' })).category).toBe('server');
    // 팀 삭제 409 — classification BAD_REQUEST보다 code가 먼저 (VALIDATION_FAILED로 뭉개지 않는다)
    expect(normalizeError(gqlErrors({ code: 'TEAM_HAS_ACTIVE_WARNINGS', classification: 'BAD_REQUEST' }))).toEqual({
      code: 'TEAM_HAS_ACTIVE_WARNINGS',
      category: 'validation',
    });
  });

  // 가입 승인제를 없앴다(사용자 결정 2026-12-12). 백엔드가 스키마에서 지우기 전에 옛 계정 코드를 보내도
  // 세션 상태로 바꾸지 않고 분류(FORBIDDEN)대로 일반 '권한 없음' 오류가 된다 → 'status-changed' 사건도 없다
  it.each(['ACCOUNT_PENDING', 'ACCOUNT_REJECTED'])('없앤 계정 코드 %s → 분류대로 FORBIDDEN', (code) => {
    expect(normalizeError(gqlErrors({ code, classification: 'FORBIDDEN' }))).toEqual({ code: 'FORBIDDEN', category: 'forbidden' });
  });

  it.each([
    ['UNAUTHORIZED', 'UNAUTHENTICATED', 'auth'],
    ['FORBIDDEN', 'FORBIDDEN', 'forbidden'],
    ['NOT_FOUND', 'NOT_FOUND', 'notFound'],
    ['BAD_REQUEST', 'VALIDATION_FAILED', 'validation'],
    ['INTERNAL_ERROR', 'INTERNAL', 'server'],
  ])('code가 없으면 Spring classification %s → %s', (classification, code, category) => {
    expect(normalizeError(gqlErrors({ classification }))).toEqual({ code, category });
  });

  it('모르는 code는 classification으로, 둘 다 모르면 INTERNAL(server)', () => {
    expect(normalizeError(gqlErrors({ code: 'SOMETHING_NEW', classification: 'NOT_FOUND' })).code).toBe('NOT_FOUND');
    expect(normalizeError(gqlErrors({ code: 'SOMETHING_NEW' }))).toEqual({ code: 'INTERNAL', category: 'server' });
    expect(normalizeError(gqlErrors({}))).toEqual({ code: 'INTERNAL', category: 'server' });
  });

  it('HTTP 401 → UNAUTHENTICATED · 5xx → INTERNAL · 4xx는 본문 code', () => {
    expect(normalizeError(serverError(401))).toEqual({ code: 'UNAUTHENTICATED', category: 'auth' });
    expect(normalizeError(serverError(500))).toEqual({ code: 'INTERNAL', category: 'server' });
    expect(normalizeError(serverError(502, '<html>Bad Gateway</html>'))).toEqual({ code: 'INTERNAL', category: 'server' });
    expect(normalizeError(serverError(400, JSON.stringify({ errors: [{ message: 'x', extensions: { code: 'VALIDATION_FAILED' } }] }))).code).toBe(
      'VALIDATION_FAILED',
    );
    expect(normalizeError(serverError(403, JSON.stringify({ code: 'FORBIDDEN' }))).code).toBe('FORBIDDEN');
    expect(normalizeError(serverError(404, 'not json')).code).toBe('INTERNAL');
  });

  it.each(['INVALID_INPUT', 'TITLE_REQUIRED', 'TEAM_NAME_REQUIRED', 'TAG_TOO_LONG', 'TAG_LIMIT_EXCEEDED', 'POST_PROBLEM_TOO_LONG', 'POST_LEARNED_TOO_LONG'])(
    '흐름문구 21-8 T12 · 서버 입력 검사 %s(필드 없음) → VALIDATION_FAILED "입력한 내용을 다시 확인해 주세요."',
    (code) => {
      const err = normalizeError(gqlErrors({ code, classification: 'BAD_REQUEST' }));
      expect(err).toEqual({ code: 'VALIDATION_FAILED', category: 'validation' });
      expect(messageFor(err)).toBe('입력한 내용을 다시 확인해 주세요.');
    },
  );

  it('흐름문구 21-8 T12 · HTTP 413(운영 Caddy 본문 상한) → 본문과 상관없이 VALIDATION_FAILED', () => {
    for (const body of ['', '<html><body>413 Request Entity Too Large</body></html>', 'not json']) {
      const err = normalizeError(serverError(413, body));
      expect(err).toEqual({ code: 'VALIDATION_FAILED', category: 'validation' });
      expect(messageFor(err)).toBe('입력한 내용을 다시 확인해 주세요.');
    }
    const parseErr = new ServerParseError(new SyntaxError('Unexpected end of JSON input'), {
      response: new Response('', { status: 413 }),
      bodyText: '',
    });
    expect(normalizeError(parseErr).code).toBe('VALIDATION_FAILED');
  });

  it('HTTP 400 INVALID_INPUT(앱 본문 상한 1MB) → VALIDATION_FAILED', () => {
    const body = JSON.stringify({ errors: [{ message: 'x', extensions: { code: 'INVALID_INPUT', classification: 'BAD_REQUEST' } }] });
    expect(normalizeError(serverError(400, body))).toEqual({ code: 'VALIDATION_FAILED', category: 'validation' });
  });

  it('200인데 JSON이 아니면(ServerParseError) INTERNAL', () => {
    const err = new ServerParseError(new SyntaxError('bad'), { response: new Response('<html>', { status: 200 }), bodyText: '<html>' });
    expect(normalizeError(err).code).toBe('INTERNAL');
  });

  it('응답 없음(fetch 실패 · 중단) → NETWORK', () => {
    expect(normalizeError(new TypeError('Failed to fetch'))).toEqual({ code: 'NETWORK', category: 'network' });
    expect(normalizeError(new TypeError('NetworkError when attempting to fetch resource.')).code).toBe('NETWORK');
    expect(normalizeError(new TypeError('Load failed')).code).toBe('NETWORK');
    expect(normalizeError(new DOMException('aborted', 'AbortError')).code).toBe('NETWORK');
  });

  it('코드 버그 TypeError는 연결 문제로 보지 않는다', () => {
    expect(normalizeError(new TypeError("Cannot read properties of undefined (reading 'fetchMore')")).code).toBe('INTERNAL');
  });

  it('모르는 값 → INTERNAL · AppError는 그대로', () => {
    expect(normalizeError('boom')).toEqual({ code: 'INTERNAL', category: 'server' });
    expect(normalizeError(undefined).code).toBe('INTERNAL');
    const e = appError('TEAM_GONE');
    expect(normalizeError(e)).toBe(e);
  });

  it('잔디 [새로고침] 거부(GRASS_REFRESH_TOO_SOON)는 retryAfterSeconds · reason을 싣는다 — 꼴이 틀리면 빼고 (흐름문구 27-4)', () => {
    const gql = (extensions: Record<string, unknown>) => new CombinedGraphQLErrors({ errors: [{ message: 'x', extensions }] });
    expect(normalizeError(gql({ code: 'GRASS_REFRESH_TOO_SOON', classification: 'BAD_REQUEST', retryAfterSeconds: 530, reason: 'INTERVAL' }))).toEqual({
      code: 'GRASS_REFRESH_TOO_SOON',
      category: 'conflict',
      retryAfterSeconds: 530,
      reason: 'INTERVAL',
    });
    // 보완 전 서버: reason 없음
    expect(normalizeError(gql({ code: 'GRASS_REFRESH_TOO_SOON', retryAfterSeconds: 24000 }))).toEqual({
      code: 'GRASS_REFRESH_TOO_SOON',
      category: 'conflict',
      retryAfterSeconds: 24000,
    });
    // 숫자가 아닌 남은 초 · 문자열이 아닌 사유는 싣지 않는다 → 화면은 '잠시 뒤에' · 사유 없음
    expect(normalizeError(gql({ code: 'GRASS_REFRESH_TOO_SOON', retryAfterSeconds: 'abc', reason: 3 }))).toEqual({
      code: 'GRASS_REFRESH_TOO_SOON',
      category: 'conflict',
    });
    expect(normalizeError(gql({ code: 'GRASS_FETCH_FAILED', classification: 'INTERNAL_ERROR' }))).toEqual({ code: 'GRASS_FETCH_FAILED', category: 'server' });
    expect(normalizeError(gql({ code: 'GRASS_IDENTITY_MISMATCH', classification: 'BAD_REQUEST' }))).toEqual({
      code: 'GRASS_IDENTITY_MISMATCH',
      category: 'conflict',
    });
  });

  describe('쓰기 빈도 제한 · 팀 레포 상한 (흐름문구 35-8 R1~R4) — classification BAD_REQUEST보다 code가 먼저', () => {
    it('R1 RATE_LIMITED(r = 37) → 코드 RATE_LIMITED · r 37, VALIDATION_FAILED가 아니다', () => {
      const err = normalizeError(gqlErrors({ code: 'RATE_LIMITED', classification: 'BAD_REQUEST', retryAfterSeconds: 37 }));
      expect(err).toEqual({ code: 'RATE_LIMITED', category: 'conflict', retryAfterSeconds: 37 });
      expect(messageFor(err)).not.toBe('입력한 내용을 다시 확인해 주세요.');
    });

    it('R2 r가 문자열 "37" · 없음 → 코드는 RATE_LIMITED, r은 싣지 않는다', () => {
      expect(normalizeError(gqlErrors({ code: 'RATE_LIMITED', classification: 'BAD_REQUEST', retryAfterSeconds: '37' }))).toEqual({
        code: 'RATE_LIMITED',
        category: 'conflict',
      });
      expect(normalizeError(gqlErrors({ code: 'RATE_LIMITED', classification: 'BAD_REQUEST' }))).toEqual({ code: 'RATE_LIMITED', category: 'conflict' });
    });

    it('R3 Apollo 길: HTTP 429 · 빈 본문 · HTML 본문 → RATE_LIMITED(r 없음)', () => {
      for (const body of ['', '<html>429 Too Many Requests</html>', 'not json']) {
        expect(normalizeError(serverError(429, body))).toEqual({ code: 'RATE_LIMITED', category: 'conflict' });
      }
      const parseErr = new ServerParseError(new SyntaxError('Unexpected end of JSON input'), { response: new Response('', { status: 429 }), bodyText: '' });
      expect(normalizeError(parseErr)).toEqual({ code: 'RATE_LIMITED', category: 'conflict' });
    });

    it('R3 Apollo 길: HTTP 429 + GraphQL 오류 본문(백엔드 #124 Caddy 모양) → RATE_LIMITED · r', () => {
      const body = JSON.stringify({
        errors: [{ message: '요청이 너무 잦아요.', extensions: { code: 'RATE_LIMITED', classification: 'BAD_REQUEST', retryAfterSeconds: 12 } }],
      });
      expect(normalizeError(serverError(429, body))).toEqual({ code: 'RATE_LIMITED', category: 'conflict', retryAfterSeconds: 12 });
    });

    it('R4 TEAM_REPO_LIMIT_EXCEEDED(BAD_REQUEST) → 그 코드 그대로, VALIDATION_FAILED가 아니다', () => {
      const err = normalizeError(gqlErrors({ code: 'TEAM_REPO_LIMIT_EXCEEDED', classification: 'BAD_REQUEST' }));
      expect(err).toEqual({ code: 'TEAM_REPO_LIMIT_EXCEEDED', category: 'conflict' });
      expect(messageFor(err)).toBe('레포는 팀당 20개까지 연결할 수 있어요.');
    });

    it('남은 초는 RATE_LIMITED · 잔디만 싣고 reason은 잔디만', () => {
      expect(normalizeError(gqlErrors({ code: 'RATE_LIMITED', retryAfterSeconds: 5, reason: 'INTERVAL' }))).toEqual({
        code: 'RATE_LIMITED',
        category: 'conflict',
        retryAfterSeconds: 5,
      });
      expect(normalizeError(gqlErrors({ code: 'FORBIDDEN', retryAfterSeconds: 5 }))).toEqual({ code: 'FORBIDDEN', category: 'forbidden' });
    });
  });

  it('isAppError', () => {
    expect(isAppError({ code: 'NETWORK', category: 'network' })).toBe(true);
    expect(isAppError({ code: 'NOPE', category: 'network' })).toBe(false);
    expect(isAppError(new Error('x'))).toBe(false);
    expect(isAppError(null)).toBe(false);
  });
});
