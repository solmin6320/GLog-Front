/**
 * 오류 정규화 (설계서 3-4 · 요구사항 6-4 · A3 7장).
 * 어떤 오류든 AppError { code, category, field? }로 바꾼다. 화면 문구는 `@/domain/messages`의 messageFor로만 얻는다.
 * 서버 `message`는 화면에 쓰지 않는다.
 */
import type { GraphQLFormattedError } from 'graphql';
import { CombinedGraphQLErrors, CombinedProtocolErrors, ServerError, ServerParseError } from '@apollo/client';

export type ErrorCode =
  | 'UNAUTHENTICATED'
  | 'ACCOUNT_SUSPENDED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'POST_DELETED'
  | 'LOGIN_CODE_INVALID'
  | 'LOGIN_STORAGE_BLOCKED'
  | 'VALIDATION_FAILED'
  | 'INVITE_CODE_NOT_FOUND'
  | 'ALREADY_TEAM_MEMBER'
  | 'TEAM_JOIN_BLOCKED'
  | 'INVITEE_NOT_FOUND'
  | 'INVITATION_DUPLICATE'
  | 'TEAM_GONE'
  | 'LAST_MEMBER'
  | 'TEAM_HAS_ACTIVE_WARNINGS'
  | 'EXEMPTION_DUPLICATE'
  | 'JUDGMENT_NOT_CORRECTABLE'
  | 'SYSTEM_NOTICE_UNDELETABLE'
  | 'PREVIEW_STALE'
  | 'CONFLICT'
  | 'TEAM_MEMBER_NOT_FOUND'
  | 'RECALC_BUSY'
  | 'GRASS_REFRESH_TOO_SOON'
  | 'GRASS_FETCH_FAILED'
  | 'GRASS_IDENTITY_MISMATCH'
  | 'RATE_LIMITED'
  | 'TEAM_REPO_LIMIT_EXCEEDED'
  | 'TEAM_IMAGE_INVALID'
  | 'TEAM_IMAGE_UPLOAD_EXPIRED'
  | 'TEAM_IMAGE_UNAVAILABLE'
  | 'TEAM_IMAGE_UNREADABLE'
  | 'TEAM_IMAGE_UPLOAD_FAILED'
  | 'CHAT_CHANNEL_NAME_REQUIRED'
  | 'CHAT_CHANNEL_NAME_DUPLICATE'
  | 'CHAT_CHANNEL_LIMIT_EXCEEDED'
  | 'CHAT_ATTACHMENT_INVALID'
  | 'CHAT_ATTACHMENT_EXECUTABLE'
  | 'CHAT_ATTACHMENT_DAILY_LIMIT_EXCEEDED'
  | 'CHAT_ATTACHMENT_PENDING_LIMIT_EXCEEDED'
  | 'CHAT_ATTACHMENT_UNAVAILABLE'
  | 'CHAT_ATTACHMENT_UPLOAD_FAILED'
  | 'NO_ANSWER'
  | 'INTERNAL'
  | 'NOT_AVAILABLE'
  | 'NETWORK';

export type ErrorCategory = 'auth' | 'status' | 'forbidden' | 'notFound' | 'validation' | 'conflict' | 'server' | 'network';

/**
 * - field: 입력 오류가 걸린 칸 (VALIDATION_FAILED)
 * - retryAfterSeconds: GRASS_REFRESH_TOO_SOON(흐름문구 27-4) · RATE_LIMITED(35-3)의 extensions 그대로. 숫자가 아니면 싣지 않는다
 * - reason: GRASS_REFRESH_TOO_SOON만. 문자열이 아니면 싣지 않는다
 */
export type AppError = { code: ErrorCode; category: ErrorCategory; field?: string; retryAfterSeconds?: number; reason?: string };

/**
 * 코드 → 범주 (요구사항 6-4 표). 여기 없는 서버 코드는 extensions.classification으로 일반 오류가 된다
 * (예: 없앤 가입 승인제의 계정 코드 → FORBIDDEN, 사용자 결정 2026-12-12).
 */
const CATEGORY: Record<ErrorCode, ErrorCategory> = {
  UNAUTHENTICATED: 'auth',
  ACCOUNT_SUSPENDED: 'status',
  FORBIDDEN: 'forbidden',
  TEAM_JOIN_BLOCKED: 'forbidden',
  NOT_FOUND: 'notFound',
  POST_DELETED: 'notFound',
  INVITEE_NOT_FOUND: 'notFound',
  TEAM_GONE: 'notFound',
  VALIDATION_FAILED: 'validation',
  LOGIN_CODE_INVALID: 'validation',
  /** 서버 코드가 아니다 — 브라우저 저장소가 막혀 로그인을 시작할 수 없음(session/loginStart.ts) */
  LOGIN_STORAGE_BLOCKED: 'validation',
  INVITE_CODE_NOT_FOUND: 'validation',
  ALREADY_TEAM_MEMBER: 'validation',
  INVITATION_DUPLICATE: 'validation',
  LAST_MEMBER: 'validation',
  /** 409 · classification BAD_REQUEST — 팀장의 deleteTeam만 (기능명세서 2장 팀 삭제, 2026-12-09) */
  TEAM_HAS_ACTIVE_WARNINGS: 'validation',
  EXEMPTION_DUPLICATE: 'validation',
  JUDGMENT_NOT_CORRECTABLE: 'validation',
  SYSTEM_NOTICE_UNDELETABLE: 'validation',
  PREVIEW_STALE: 'conflict',
  /** 409 · classification BAD_REQUEST — 그새 회원의 상태 · 역할이 바뀜(AD-01 회원 관리, 흐름문구 40-4). 입력 오류가 아니다 */
  CONFLICT: 'conflict',
  /** 404 — 그새 나갔거나 이용이 정지된 팀원. 팀이 없는 것(NOT_FOUND)과 문구가 달라 따로 둔다(흐름문구 40-8) */
  TEAM_MEMBER_NOT_FOUND: 'notFound',
  RECALC_BUSY: 'server',
  /** 429 — 잔디 [새로고침] 간격 · 판정 보호 · 서버 전체 상한. 회원 탓이 아닌 규칙 안내(흐름문구 27-3) */
  GRASS_REFRESH_TOO_SOON: 'conflict',
  /** 502 — GitHub 조회 실패 */
  GRASS_FETCH_FAILED: 'server',
  /** 409 — GitHub 아이디 변경(E-08) */
  GRASS_IDENTITY_MISMATCH: 'conflict',
  /**
   * 429 · classification BAD_REQUEST — 쓰기 빈도 제한(1분 · 하루, 기능명세서 10장 '요청 방어') · 운영 앞단(Caddy) IP 제한.
   * 입력 오류가 아니다: 칸 검사 다시 돌리기(21-4) · 이름 칸 안내로 가지 않는다. 규칙에 걸린 것이라 안내 토스트(흐름문구 35-3)
   */
  RATE_LIMITED: 'conflict',
  /** classification BAD_REQUEST — 팀당 레포 연결 20개(흐름문구 35-4). 입력 오류가 아니다 */
  TEAM_REPO_LIMIT_EXCEEDED: 'conflict',
  /** 400 — 주소 받기 · 확정에서 거절된 그림(team-image.graphqls). 칸이 있는 입력 오류가 아니다 */
  TEAM_IMAGE_INVALID: 'validation',
  /** 400 — 만료 · 이미 쓴 업로드. 새로 올려야 한다(흐름문구 47-5) */
  TEAM_IMAGE_UPLOAD_EXPIRED: 'conflict',
  /** 503 — 저장소가 꺼져 있거나 응답하지 않음 */
  TEAM_IMAGE_UNAVAILABLE: 'server',
  /** 서버 코드가 아니다 — 고른 파일을 브라우저가 그림으로 열지 못함(features/teams/squareImage.ts) */
  TEAM_IMAGE_UNREADABLE: 'validation',
  /** 서버 코드가 아니다 — 저장소(S3)에 올리지 못함(teamImageStorage.ts) */
  TEAM_IMAGE_UPLOAD_FAILED: 'server',
  /** 채널 이름이 빔 · 겹침 · 팀당 50개 초과(흐름문구 49-12) */
  CHAT_CHANNEL_NAME_REQUIRED: 'validation',
  CHAT_CHANNEL_NAME_DUPLICATE: 'validation',
  CHAT_CHANNEL_LIMIT_EXCEEDED: 'conflict',
  /** 채팅의 사진과 파일(흐름문구 49-21). 앞의 넷은 classification BAD_REQUEST지만 칸이 있는 입력 오류가 아니다 */
  CHAT_ATTACHMENT_INVALID: 'validation',
  CHAT_ATTACHMENT_EXECUTABLE: 'validation',
  CHAT_ATTACHMENT_DAILY_LIMIT_EXCEEDED: 'conflict',
  CHAT_ATTACHMENT_PENDING_LIMIT_EXCEEDED: 'conflict',
  /** 503 — 저장소가 꺼져 있거나 응답하지 않음 */
  CHAT_ATTACHMENT_UNAVAILABLE: 'server',
  /** 서버 코드가 아니다 — 저장소(S3)에 올리지 못함(chatStorage.ts) */
  CHAT_ATTACHMENT_UPLOAD_FAILED: 'server',
  /** 서버 코드가 아니다 — 메시지 보내기의 답이 GraphQL 답이 아님(앞단의 502 등). 이미 저장됐을 수 있다(흐름문구 49-8) */
  NO_ANSWER: 'server',
  INTERNAL: 'server',
  NOT_AVAILABLE: 'server',
  NETWORK: 'network',
};

/** Spring for GraphQL 기본 분류 → 도메인 코드 (extensions.code가 없거나 모를 때) */
const CLASSIFICATION: Record<string, ErrorCode> = {
  UNAUTHORIZED: 'UNAUTHENTICATED',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  BAD_REQUEST: 'VALIDATION_FAILED',
  INTERNAL_ERROR: 'INTERNAL',
};

export function isErrorCode(v: unknown): v is ErrorCode {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(CATEGORY, v);
}

export function categoryOf(code: ErrorCode): ErrorCategory {
  return CATEGORY[code];
}

/** 코드로 AppError 만들기 (rest.ts · 세션 계층용) */
export function appError(code: ErrorCode, field?: string): AppError {
  return field ? { code, category: CATEGORY[code], field } : { code, category: CATEGORY[code] };
}

export function isAppError(v: unknown): v is AppError {
  if (typeof v !== 'object' || v === null) return false;
  const o = v as Record<string, unknown>;
  return isErrorCode(o.code) && typeof o.category === 'string' && (o.field === undefined || typeof o.field === 'string');
}

type Extensions = Record<string, unknown> | undefined;

/**
 * 거부의 남은 초 · 사유 — 꼴이 맞을 때만 싣는다(흐름문구 27-4 · 35-3: 없거나 숫자가 아니면 '잠시 뒤에').
 * 사유(reason)는 잔디 [새로고침]만 쓴다
 */
function withRetryInfo(e: AppError, ext: Record<string, unknown>): AppError {
  const r = ext.retryAfterSeconds;
  const out: AppError = { ...e };
  if (typeof r === 'number' && Number.isFinite(r)) out.retryAfterSeconds = r;
  if (e.code === 'GRASS_REFRESH_TOO_SOON' && typeof ext.reason === 'string') out.reason = ext.reason;
  return out;
}

/** 남은 초를 싣는 코드 */
const WITH_RETRY_INFO: ReadonlySet<ErrorCode> = new Set(['GRASS_REFRESH_TOO_SOON', 'RATE_LIMITED']);

/** extensions { code, classification, field, retryAfterSeconds, reason } → AppError. 모르면 null. code가 classification보다 먼저다 */
function fromExtensions(ext: Extensions): AppError | null {
  if (!ext) return null;
  const field = typeof ext.field === 'string' ? ext.field : undefined;
  if (isErrorCode(ext.code) && WITH_RETRY_INFO.has(ext.code)) return withRetryInfo(appError(ext.code), ext);
  if (isErrorCode(ext.code)) return appError(ext.code, field);
  const byClass = typeof ext.classification === 'string' ? CLASSIFICATION[ext.classification] : undefined;
  if (byClass) return appError(byClass, field);
  // classification 없이 code 자리에 Spring 분류가 오는 경우
  const codeAsClass = typeof ext.code === 'string' ? CLASSIFICATION[ext.code] : undefined;
  return codeAsClass ? appError(codeAsClass, field) : null;
}

function fromGraphQLErrors(errors: ReadonlyArray<GraphQLFormattedError>): AppError {
  const first = errors[0];
  return fromExtensions(first?.extensions as Extensions) ?? appError('INTERNAL');
}

/** HTTP 오류 응답 본문(JSON)에 실린 코드 — GraphQL 오류 배열 또는 REST `{ code }` */
function fromBody(bodyText: string): AppError | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    return null;
  }
  if (typeof parsed !== 'object' || parsed === null) return null;
  const o = parsed as Record<string, unknown>;
  if (Array.isArray(o.errors) && o.errors.length > 0) {
    const first = o.errors[0] as GraphQLFormattedError | undefined;
    const fromGql = fromExtensions(first?.extensions as Extensions);
    if (fromGql) return fromGql;
  }
  return fromExtensions(o);
}

function fromHttpStatus(status: number, bodyText: string): AppError {
  if (status === 401) return appError('UNAUTHENTICATED');
  // 운영 앞단(Caddy) 본문 상한 256KB. 본문이 비어 있어 상태 코드만 본다 → 입력 검증 표준형 (5-2-8 요청 크기 · 흐름문구 21-4)
  if (status === 413) return appError('VALIDATION_FAILED');
  const body = status < 500 ? fromBody(bodyText) : null;
  // 운영 앞단(Caddy) IP 빈도 제한 — 본문에 코드가 없으면 남은 초 없는 빈도 제한으로 본다(흐름문구 35-3 · 35-7)
  if (status === 429) return body ?? appError('RATE_LIMITED');
  return body ?? appError('INTERNAL');
}

/** 브라우저 · Node가 fetch 실패에 쓰는 TypeError 문구 (Chrome · Firefox · Safari · undici · RN) */
const FETCH_FAILURE = /failed to fetch|fetch failed|networkerror|network error|load failed|network request failed/i;

function isNetworkFailure(err: unknown): boolean {
  // 코드 버그로 난 TypeError까지 '연결 확인'으로 보이지 않게 문구로 거른다
  if (err instanceof TypeError && FETCH_FAILURE.test(err.message)) return true;
  if (typeof err === 'object' && err !== null) {
    const name = (err as { name?: unknown }).name;
    if (name === 'AbortError' || name === 'TimeoutError' || name === 'NetworkError') return true;
  }
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export function normalizeError(err: unknown): AppError {
  if (isAppError(err)) return err;
  if (CombinedGraphQLErrors.is(err)) return fromGraphQLErrors(err.errors);
  if (ServerError.is(err) || ServerParseError.is(err)) return fromHttpStatus(err.statusCode, err.bodyText);
  if (CombinedProtocolErrors.is(err)) return appError('INTERNAL');
  if (isNetworkFailure(err)) return appError('NETWORK');
  // graphql 오류 배열을 그대로 던진 경우 (테스트 · 수동 throw)
  if (typeof err === 'object' && err !== null && 'extensions' in err) {
    const fromExt = fromExtensions((err as { extensions?: Extensions }).extensions);
    if (fromExt) return fromExt;
  }
  return appError('INTERNAL');
}
