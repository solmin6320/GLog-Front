/**
 * 이 탭이 쓰는 신분 — **서버가 '지금 화면의 회원'이라고 확인해 준 토큰**만 요청에 싣는다 (흐름문구 43-14 · 43-15).
 *
 * 토큰은 localStorage에 있어 다른 탭이 언제든 바꾼다. 요청마다 저장소를 그대로 읽으면, 다른 탭에서 다른 회원이 로그인한 순간
 * 이 탭에서 쓰던 글이 **그 회원의 이름으로** 등록된다. 그래서 세션이 회원을 확인할 때 그 토큰을 고정(pin)하고,
 * 저장소의 토큰이 고정한 것과 다르면 요청을 붙잡아 세션에 확인을 맡긴다.
 * - 같은 회원(다시 로그인함) → 새 토큰을 고정하고 붙잡은 요청을 그 토큰으로 보낸다
 * - 다른 회원 · 로그아웃 · 만료 · 정지 → 요청을 보내지 않고 거절한다. 화면을 어떻게 할지는 세션이 정한다
 * 보낼 때는 저장소가 아니라 **확인한 토큰**을 돌려주므로, 확인과 전송 사이에 저장소가 또 바뀌어도 남의 토큰이 실리지 않는다.
 *
 * 글 · 댓글 · 공지를 쓰는 요청은 쓴 사람(writer)도 함께 싣는다(writeAs). 이 탭의 회원이 그사이 바뀌었으면 — 확인창을 열어 둔 채
 * 홈으로 옮겨졌어도 — 새 회원의 이름으로 나가지 않고 거절된다.
 */
import { categoryOf, type AppError, type ErrorCategory, type ErrorCode } from './errors';
import { tokenStore } from './tokenStore';

/** 저장소의 토큰(없으면 null)이 이 탭의 회원 것인지 확인한다. 맞으면 그 토큰, 아니면 reject */
export type IdentityVerifier = (stored: string | null) => Promise<string>;

/** 요청을 보내지 않고 거절할 때. Apollo가 감싸지 않게 Error이면서 AppError 모양이다 */
export class IdentityError extends Error implements AppError {
  readonly code: ErrorCode;
  readonly category: ErrorCategory;
  constructor(code: ErrorCode) {
    super(`request not sent: ${code}`);
    this.name = 'IdentityError';
    this.code = code;
    this.category = categoryOf(code);
  }
}

/** 쓰는 요청의 Apollo context — 이 회원의 토큰으로만 보낸다 */
export type WriterContext = { writer: string };
export const writeAs = (memberId: string): WriterContext => ({ writer: memberId });

let pinned: string | null = null;
/** 고정한 토큰의 회원 */
let member: string | null = null;
let verifier: IdentityVerifier | null = null;

export const sessionIdentity = {
  /** 회원을 확인한 토큰을 고정한다. null = 확인한 회원이 없다(로그인 전 · 로그아웃) */
  pin(token: string | null, memberId: string | null = null): void {
    pinned = token;
    member = token === null ? null : memberId;
  },
  pinned: (): string | null => pinned,
  /** 세션이 확인을 맡는다. 돌려준 함수로 그만둔다(고정도 푼다) */
  verifyWith(fn: IdentityVerifier): () => void {
    verifier = fn;
    return () => {
      if (verifier !== fn) return;
      verifier = null;
      pinned = null;
      member = null;
    };
  },
  /** 다른 탭이 저장소의 토큰을 바꿔, 보내기 전에 누구인지 물어야 하는 상태인가 */
  isStale: (): boolean => pinned !== null && verifier !== null && tokenStore.get() !== pinned,
  /** 이번 요청에 실을 토큰. 확인이 필요 없으면 바로, 필요하면 기다렸다가 돌려준다. writer를 주면 그 회원의 것이 아닐 때 거절한다 */
  tokenForRequest(writer?: string): string | null | Promise<string> {
    const mine = () => writer === undefined || member === writer;
    if (!mine()) return Promise.reject(new IdentityError('UNAUTHENTICATED'));
    const stored = tokenStore.get();
    if (!pinned || !verifier || stored === pinned) return stored;
    return verifier(stored).then((token) => {
      // 확인하는 사이 이 탭의 회원이 바뀌었으면 그 토큰은 새 회원의 것이다
      if (!mine()) throw new IdentityError('UNAUTHENTICATED');
      return token;
    });
  },
};
