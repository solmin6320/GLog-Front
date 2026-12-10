/** 브리지: 백엔드 GraphQL을 부르는 얇은 클라이언트 */

/** 같은 출처의 /__backend → 백엔드 (vite.config.ts 프록시). 브라우저 CORS를 거치지 않는다 */
const BACKEND_URL = '/__backend/graphql';

export type GqlError = { message: string; path?: unknown; extensions?: { code?: string; classification?: string } };
export type GqlResult<T> = { data: T | null; errors?: GqlError[] };

/** 백엔드에 닿지 못함(연결 끊김 · 서버 꺼짐). fetch 실패와 같은 TypeError 계열이라 화면은 네트워크 오류로 본다 */
export class BackendUnreachable extends TypeError {}

export async function callBackend<T>(query: string, variables: Record<string, unknown>, authorization: string | null): Promise<GqlResult<T>> {
  let res: Response;
  try {
    res = await fetch(new URL(BACKEND_URL, location.origin).href, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(authorization ? { authorization } : {}) },
      body: JSON.stringify({ query, variables }),
    });
  } catch (e) {
    throw new BackendUnreachable(e instanceof Error ? e.message : 'backend unreachable');
  }
  // 운영 앞단(Caddy)의 본문 상한 413은 본문이 비어 JSON이 아니다 — 상태 코드만 보고 입력 검증 오류로 바꾼다(화면설계서 5-2-8 요청 크기)
  if (res.status === 413) return { data: null, errors: [PAYLOAD_TOO_LARGE] };
  return (await res.json()) as GqlResult<T>;
}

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
