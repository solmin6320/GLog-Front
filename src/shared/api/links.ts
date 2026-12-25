/**
 * Apollo 링크 (설계서 3-1). 링크는 사건만 내보낸다 — 이동 · 토스트는 SessionProvider 몫.
 */
import type { ApolloLink } from '@apollo/client';
import { SetContextLink } from '@apollo/client/link/context';
import { ErrorLink } from '@apollo/client/link/error';
import { normalizeError } from './errors';
import { sessionEvents } from './sessionEvents';
import { sessionIdentity, type WriterContext } from './sessionIdentity';
import { tokenStore } from './tokenStore';

/** 이 연산들의 UNAUTHENTICATED는 '만료'가 아니다 — 교환은 토큰 없이 부르고, 로그아웃은 실패해도 진행한다 */
const NOT_EXPIRY_OPERATIONS = new Set(['SessionExchangeLoginCode', 'SessionLogout', 'SessionPingQuery']);
/** 세션 조회 자신은 계정 상태의 출처라 'status-changed'를 내지 않는다 (재조회 → 같은 오류 → 재조회 고리 방지) */
const NOT_STATUS_OPERATIONS = new Set(['SessionQuery', 'SessionExchangeLoginCode', 'SessionLogout', 'SessionPingQuery']);
/**
 * 붙잡지 않고 저장소의 토큰으로 보내는 연산. 세션이 회원을 확인하는 조회(SessionQuery · SessionPingQuery)는 물을 토큰을 context로 준다
 * (SessionTokenContext). 화면이 다시 부르는 SessionQuery는 여느 요청처럼 확인을 거친다 — 다른 회원의 me가 캐시에 섞이지 않게
 */
const UNVERIFIED_OPERATIONS = new Set(['SessionExchangeLoginCode', 'SessionLogout']);

/** 세션이 '이 토큰이 누구 것인가'를 물을 때 context에 싣는 값 — 저장소가 그사이 바뀌어도 물은 토큰의 답을 받는다 */
export type SessionTokenContext = { sessionToken: string | null };

export const bearer = (token: string) => `Bearer ${token}`;

export function createAuthLink(): ApolloLink {
  return new SetContextLink(async (prev, operation) => {
    const { sessionToken: given, writer } = prev as Partial<SessionTokenContext & WriterContext>;
    const token =
      given !== undefined
        ? given
        : UNVERIFIED_OPERATIONS.has(operation.operationName ?? '')
          ? tokenStore.get()
          : await sessionIdentity.tokenForRequest(writer);
    if (!token) return {};
    return { headers: { ...(prev.headers as Record<string, string> | undefined), authorization: bearer(token) } };
  });
}

/** 지금 저장된 토큰으로 보낸 요청인가 — 토큰 없이 보낸 요청이나 이전 토큰의 늦은 응답은 만료로 보지 않는다 */
function sentWithCurrentToken(operation: ApolloLink.Operation): boolean {
  const headers = operation.getContext().headers as Record<string, string> | undefined;
  const sent = headers?.authorization ?? headers?.Authorization;
  const current = tokenStore.get();
  return !!sent && !!current && sent === bearer(current);
}

export function createErrorLink(): ApolloLink {
  return new ErrorLink(({ error, operation }) => {
    const e = normalizeError(error);
    if (import.meta.env.DEV && import.meta.env.MODE !== 'test') {
      console.warn(`[graphql] ${operation.operationName ?? '(anonymous)'} → ${e.code}`, error);
    }
    if (e.code === 'UNAUTHENTICATED') {
      if (!NOT_EXPIRY_OPERATIONS.has(operation.operationName ?? '') && sentWithCurrentToken(operation)) {
        sessionEvents.emit('expired');
      }
    } else if (e.code === 'ACCOUNT_SUSPENDED') {
      // 만료와 같다 — 로그아웃 · 다른 계정 로그인 뒤에 온 이전 토큰의 늦은 응답은 지금 계정의 정지가 아니다
      if (!NOT_STATUS_OPERATIONS.has(operation.operationName ?? '') && sentWithCurrentToken(operation)) {
        sessionEvents.emit('status-changed');
      }
    }
  });
}
