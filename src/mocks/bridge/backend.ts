/** 브리지: 백엔드 GraphQL을 부르는 얇은 클라이언트 */
import { env } from '@/shared/config/env';

/**
 * 백엔드 GraphQL 주소 — 빌드 종류(import.meta.env.PROD)로 나눈다.
 * - 운영 빌드(PROD): 브라우저가 `${VITE_BRIDGE_ORIGIN}/graphql`을 바로 부른다(CORS).
 *   운영 앞단 Caddy가 접속 IP({remote_host})마다 빈도를 제한한다. Vercel 리라이트(프록시)를 거치면
 *   모든 사용자가 Vercel IP 하나로 보여 한도 하나를 나눠 쓰므로 직접 호출로 바꿨다(사용자 결정 2026-12-12).
 *   운영 CORS: 허용 출처 https://glog-front.vercel.app 하나 · 허용 헤더 Authorization · Content-Type뿐
 *   → 아래 fetch는 content-type과 authorization 말고 다른 헤더를 붙이지 않는다(붙이면 preflight가 실패한다).
 * - 개발 서버 · 테스트(DEV): 같은 출처 /__backend 프록시(vite.config.ts)를 그대로 쓴다.
 *   로컬 백엔드 CORS는 WEB_BASE_URL 하나만 허용해서, 개발 서버 포트와 상관없이 프록시가 Origin을 맞춘다.
 *   테스트의 msw 핸들러도 아무 출처의 /__backend/graphql을 받는다(src/test/backend.ts).
 * 별도 환경 변수 대신 빌드 종류로 나눈 까닭: Vercel 빌드만 PROD이고, 개발 서버(serve)와 vitest(MODE=test)는 DEV라
 * 설정을 더 두지 않아도 갈린다.
 */
const backendUrl = (): string => (import.meta.env.PROD ? `${env.bridgeOrigin}/graphql` : new URL('/__backend/graphql', location.origin).href);

/**
 * extensions: 잔디 [새로고침] 거부(GRASS_REFRESH_TOO_SOON)는 retryAfterSeconds · reason,
 * 쓰기 빈도 제한(RATE_LIMITED)은 retryAfterSeconds를 더 싣는다 — 브리지는 그대로 넘긴다.
 * field는 서버가 주지 않는다 — 브리지가 코드 하나를 칸 오류(VALIDATION_FAILED)로 바꿀 때 채운다(회원 정지 사유)
 */
export type GqlError = {
  message: string;
  path?: unknown;
  extensions?: { code?: string; classification?: string; field?: string; retryAfterSeconds?: number; reason?: string };
};
export type GqlResult<T> = { data: T | null; errors?: GqlError[] };

/** 백엔드에 닿지 못함(연결 끊김 · 서버 꺼짐). fetch 실패와 같은 TypeError 계열이라 화면은 네트워크 오류로 본다 */
export class BackendUnreachable extends TypeError {}

export async function callBackend<T>(query: string, variables: Record<string, unknown>, authorization: string | null): Promise<GqlResult<T>> {
  let res: Response;
  try {
    res = await fetch(backendUrl(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(authorization ? { authorization } : {}) },
      body: JSON.stringify({ query, variables }),
    });
  } catch (e) {
    throw new BackendUnreachable(e instanceof Error ? e.message : 'backend unreachable');
  }
  // 운영 앞단(Caddy)의 본문 상한 413은 본문이 비어 JSON이 아니다 — 상태 코드만 보고 입력 검증 오류로 바꾼다(화면설계서 5-2-8 요청 크기)
  if (res.status === 413) return { data: null, errors: [PAYLOAD_TOO_LARGE] };
  // 운영 앞단(Caddy) IP 빈도 제한 429 — 백엔드 #124부터 본문이 GraphQL 오류 JSON(code RATE_LIMITED · retryAfterSeconds)이고,
  // 그 전에는 JSON이 아닐 수 있다. 오류 배열이 있으면 그대로, 없으면 남은 초 없는 RATE_LIMITED로 바꾼다(흐름문구 35-1 (3) · 35-7)
  if (res.status === 429) {
    const errors = await gqlErrorsOf(res);
    return { data: null, errors: errors ?? [TOO_MANY_REQUESTS] };
  }
  return (await res.json()) as GqlResult<T>;
}

/** 본문이 GraphQL 오류 JSON이면 그 오류 배열, 아니면 null */
async function gqlErrorsOf(res: Response): Promise<GqlError[] | null> {
  try {
    const body = (await res.json()) as { errors?: unknown };
    return Array.isArray(body.errors) && body.errors.length > 0 ? (body.errors as GqlError[]) : null;
  } catch {
    return null;
  }
}

/** 429(본문에 코드 없음) → 쓰기 버튼은 그 쓰기의 1분 문구, 조회는 서버 오류 화면(흐름문구 35-3) */
const TOO_MANY_REQUESTS: GqlError = { message: 'too many requests', extensions: { code: 'RATE_LIMITED', classification: 'BAD_REQUEST' } };

/** 413 → 화면은 입력 검증 표준형("입력한 내용을 다시 확인해 주세요.") — 앱 본문 상한(400 INVALID_INPUT)과 같은 길 */
const PAYLOAD_TOO_LARGE: GqlError = { message: 'payload too large', extensions: { code: 'VALIDATION_FAILED', classification: 'BAD_REQUEST' } };

/** 오류가 있으면 던진다. 핸들러가 잡아 { data: null, errors }로 돌려준다 */
export class BridgeError extends Error {
  readonly errors: GqlError[];
  constructor(errors: GqlError[]) {
    super(errors[0]?.message ?? 'bridge error');
    this.errors = errors;
  }
}

export async function ask<T>(query: string, variables: Record<string, unknown>, authorization: string | null): Promise<T> {
  const r = await callBackend<T>(query, variables, authorization);
  if (r.errors?.length || !r.data) throw new BridgeError(r.errors ?? [{ message: 'empty response', extensions: { code: 'INTERNAL' } }]);
  return r.data;
}
