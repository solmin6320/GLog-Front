/**
 * 세션 (설계서 4장 · 요구사항 4장). ToastProvider · ApolloProvider 안쪽, 라우터 바깥에 둔다.
 * - 시작: 토큰이 없으면 바로 ANONYMOUS(시계만 받는다), 있으면 LOADING → SessionQuery → me.status
 *   연결 · 서버 오류로 실패하면 ERROR(failure network | server) — 가드가 오류 화면 + [다시 시도]를 그리고, [다시 시도]는 refresh다.
 *   토큰은 남긴다(QA 결함 1, 화면정의서 5절 E-51 · E-52). 만료(UNAUTHENTICATED) · 토큰 없음만 ANONYMOUS(로그인 화면)다
 * - 'expired' 사건: 토큰 폐기 → ANONYMOUS → 토스트 E-03(한 번만) → 캐시 비우기. 이동은 가드가 한다
 * - 'status-changed' 사건(ACCOUNT_SUSPENDED): SessionQuery 재조회 → 가드가 /pending(이용 정지 안내)으로. 재조회가 실패해도
 *   SUSPENDED로 바꾼다 — 코드가 이미 정지를 알렸다(흐름문구 40-6). 토큰은 남긴다(me를 묻는 데 쓴다)
 * - SUSPENDED가 되면 캐시를 비운다 — 정지가 풀린 뒤 옛 회원 값이 보이지 않게 한다(40-6)
 * 이동 · 라우터를 직접 부르지 않는다.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { skipToken, useApolloClient, useQuery } from '@apollo/client/react';
import { MSG } from '@/domain/messages';
import type { SessionQueryQuery } from '@/gql/graphql';
import { appError, normalizeError, type AppError } from '@/shared/api/errors';
import { sessionEvents } from '@/shared/api/sessionEvents';
import { tokenStore } from '@/shared/api/tokenStore';
import { kstDateOf } from '@/shared/lib/kst';
import { useToast } from '@/shared/ui';
import { SessionExchangeLoginCode, SessionLogout, SessionQuery } from './api';
import { SessionContext } from './context';
import { beginLogin, isDevLogin, takeLoginVerifier } from './loginStart';
import type { Clock, Session, SessionFailure, SessionStatus, Viewer } from './types';

type MeData = NonNullable<SessionQueryQuery['me']>;
type ClockData = SessionQueryQuery['clock'];
type State = { status: SessionStatus; me: MeData | null; clock: Clock | null; failure: SessionFailure | null };
type Loaded = { generation: number; next: SessionStatus; me: MeData | null; clock: Clock | null; failure: AppError | null };

/** 같은 일회용 code의 교환은 1번만 (StrictMode 이중 effect · A3 4-1). 끝나면 지운다 — 목은 같은 code를 다시 쓴다 */
const exchanges = new Map<string, Promise<SessionStatus>>();

function toClock(c: ClockData): Clock {
  return { now: c.now, today: kstDateOf(c.now), currentWeekStart: c.currentWeekStart, currentWeekEnd: c.currentWeekEnd };
}

function toViewer(me: MeData): Viewer {
  return {
    id: me.id,
    memberId: me.member.id,
    nickname: me.member.nickname,
    githubLogin: me.member.githubLogin,
    profileImageUrl: me.member.profileImageUrl ?? null,
    role: me.role,
    hasTeam: me.hasTeam,
    pendingInvitationCount: me.pendingInvitationCount,
    suspendedAt: me.suspendedAt ?? null,
    suspendReason: me.suspendReason ?? null,
  };
}

/**
 * me 오류 → 세션 상태. null이면 실패로 다룬다.
 * 모르는 계정 코드는 errors.ts가 분류(classification)로 바꾼 일반 오류(FORBIDDEN 등)라 실패로 떨어진다.
 */
function statusFromError(e: AppError): SessionStatus | null {
  if (e.code === 'UNAUTHENTICATED') return 'ANONYMOUS';
  if (e.code === 'ACCOUNT_SUSPENDED') return 'SUSPENDED';
  return null;
}

/** 실패 → 오류 화면 종류. 연결 끊김만 network, 그 밖(서버 오류 · 모르는 응답)은 server */
const failureOf = (e: unknown): SessionFailure => (normalizeError(e).category === 'network' ? 'network' : 'server');

/**
 * 서버가 준 회원 상태가 아는 값인가. 그 밖의 값(없앤 가입 승인제의 옛 값 등)은 서버 오류로 다룬다 —
 * 세션 상태로 받으면 어느 가드도 받지 않아 `/login` ↔ `/pending`을 오갈 수 있다.
 */
const isKnownMemberStatus = (s: string): s is 'ACTIVE' | 'SUSPENDED' => s === 'ACTIVE' || s === 'SUSPENDED';

export function SessionProvider({ children }: { children: ReactNode }) {
  const client = useApolloClient();
  const toast = useToast();
  const [state, setState] = useState<State>(() => ({
    status: tokenStore.get() ? 'LOADING' : 'ANONYMOUS',
    me: null,
    clock: null,
    failure: null,
  }));
  /** 세대 번호 — 로그인 · 로그아웃 · 만료 뒤에 도착한 이전 조회 결과는 버린다 */
  const generation = useRef(0);

  /** SessionQuery를 네트워크로 부르고 결과만 계산한다 (상태는 건드리지 않는다) */
  const load = useCallback(async (): Promise<Loaded> => {
    const generationAtStart = ++generation.current;
    let result;
    try {
      result = await client.query({ query: SessionQuery, fetchPolicy: 'network-only', errorPolicy: 'all' });
    } catch (err) {
      throw normalizeError(err);
    }
    const { data, error } = result;
    const me = data?.me ?? null;
    const clock = data?.clock ? toClock(data.clock) : null;
    let next: SessionStatus = 'ANONYMOUS';
    let failure: AppError | null = null;
    if (me) {
      if (isKnownMemberStatus(me.status)) next = me.status;
      else failure = appError('INTERNAL');
    } else if (error) {
      const e = normalizeError(error);
      const fromError = statusFromError(e);
      if (fromError) next = fromError;
      else failure = e;
    }
    return { generation: generationAtStart, next, me, clock, failure };
  }, [client]);

  /** 계산한 결과를 상태에 반영한다. 그사이 로그인 · 로그아웃 · 만료가 있었으면 버린다 */
  const apply = useCallback((r: Loaded): SessionStatus => {
    const current = r.generation === generation.current;
    if (r.failure) {
      const { clock } = r;
      if (current && clock) setState((s) => ({ ...s, clock }));
      throw r.failure;
    }
    if (!current) return r.next;
    // 토큰이 있는데 me가 없으면 쓸모없는 토큰이다 (만료 오류 없이 null로 온 경우)
    if (r.next === 'ANONYMOUS') tokenStore.clear();
    setState((s) => ({ status: r.next, me: r.me, clock: r.clock ?? s.clock, failure: null }));
    return r.next;
  }, []);

  const refresh = useCallback(
    () =>
      load()
        .then(apply)
        .catch((err: unknown) => {
          // ERROR 화면에서 다시 시도가 또 실패하면 이번 실패의 분류로 화면 종류만 바꾼다 (상태는 그대로)
          const failure = failureOf(err);
          setState((s) => (s.status === 'ERROR' && s.failure !== failure ? { ...s, failure } : s));
          throw err;
        }),
    [load, apply],
  );

  const completeLogin = useCallback(
    (code: string): Promise<SessionStatus> => {
      const running = exchanges.get(code);
      if (running) return running;
      const p = (async (): Promise<SessionStatus> => {
        const codeVerifier = takeLoginVerifier();
        // 이 탭이 시작하지 않은 로그인(남이 보낸 콜백 링크 등)은 서버에 묻지도 않는다
        if (!codeVerifier && !isDevLogin()) throw appError('LOGIN_CODE_INVALID');
        let payload;
        try {
          const res = await client.mutate({ mutation: SessionExchangeLoginCode, variables: { code, codeVerifier } });
          payload = res.data?.exchangeLoginCode;
        } catch (err) {
          throw normalizeError(err);
        }
        if (!payload) throw appError('INTERNAL');
        generation.current++;
        if (payload.accessToken) tokenStore.set(payload.accessToken);
        else tokenStore.clear();
        await client.clearStore();
        if (payload.accessToken) return refresh();
        // 토큰 없이 끝나는 경우: 정지 계정에 토큰을 안 주는 백엔드(B-01 안 B). 활성인데 토큰이 없으면 서버 오류
        if (!isKnownMemberStatus(payload.status) || payload.status === 'ACTIVE') throw appError('INTERNAL');
        const status: SessionStatus = payload.status;
        setState((s) => ({ status, me: null, clock: s.clock, failure: null }));
        return status;
      })();
      exchanges.set(code, p);
      const forget = () => {
        exchanges.delete(code);
      };
      p.then(forget, forget);
      return p;
    },
    [client, refresh],
  );

  const signOut = useCallback(async (): Promise<void> => {
    if (tokenStore.get()) {
      try {
        await client.mutate({ mutation: SessionLogout });
      } catch {
        // 실패해도 로그아웃은 진행한다 (설계서 4장)
      }
    }
    tokenStore.clear();
    generation.current++;
    setState((s) => ({ status: 'ANONYMOUS', me: null, clock: s.clock, failure: null }));
    await client.clearStore().catch(() => undefined);
  }, [client]);

  // 시작 조회. 토큰이 없어도 부른다(시계는 공개 필드)
  useEffect(() => {
    load()
      .then(apply)
      .catch((err: unknown) => {
        // 연결 · 서버 실패: 로그인 화면으로 보내지 않는다 — 로그아웃된 줄 안다(QA 결함 1). 오류 화면 + [다시 시도], 토큰은 남긴다.
        // 그사이 로그인 · 로그아웃 · 만료로 상태가 정해졌으면(LOADING이 아니면) 그대로 둔다
        const failure = failureOf(err);
        setState((s) => (s.status === 'LOADING' ? { ...s, status: 'ERROR', failure } : s));
      });
  }, [load, apply]);

  useEffect(() => {
    const offExpired = sessionEvents.on('expired', () => {
      // 이미 비웠으면(동시에 온 401 여러 개 · 로그아웃 뒤 늦은 응답) 아무것도 안 한다 → 토스트 1번
      if (!tokenStore.get()) return;
      tokenStore.clear();
      generation.current++;
      setState((s) => ({ status: 'ANONYMOUS', me: null, clock: s.clock, failure: null }));
      toast.error(MSG.expired);
      // 링크 안에서 동기로 비우면 지금 오는 응답까지 취소된다 — 다음 틱에 비운다
      setTimeout(() => {
        client.clearStore().catch(() => undefined);
      }, 0);
    });
    // 화면의 여러 요청이 한꺼번에 ACCOUNT_SUSPENDED로 와도 me는 한 번만 묻는다
    let checking = false;
    const offChanged = sessionEvents.on('status-changed', () => {
      if (checking) return;
      checking = true;
      const check = refresh();
      const generationOfCheck = generation.current;
      check
        .catch(() => {
          // 그사이 로그아웃 · 만료 · 새 로그인 · 더 새로운 조회가 있었으면 그 결과를 따른다
          if (generation.current !== generationOfCheck) return;
          setState((s) => ({
            ...s,
            status: 'SUSPENDED',
            me: s.me && { ...s.me, status: 'SUSPENDED', suspendedAt: null, suspendReason: null },
            failure: null,
          }));
        })
        .finally(() => {
          checking = false;
        });
    });
    return () => {
      offExpired();
      offChanged();
    };
  }, [client, refresh, toast]);

  const suspended = state.status === 'SUSPENDED';
  useEffect(() => {
    // 가드가 회원 화면을 걷어 낸 뒤(커밋 뒤)에 비운다. 정지 회원의 viewer는 캐시가 아니라 state.me에서 온다
    if (suspended) client.clearStore().catch(() => undefined);
  }, [client, suspended]);

  // viewer는 캐시를 지켜본다 — 다른 쿼리가 me { hasTeam pendingInvitationCount }를 다시 받으면 바로 바뀐다.
  // 정지 회원은 다른 쿼리가 없고 캐시를 비우므로 마지막으로 받은 me(state.me)만 본다
  const watching = state.status === 'ACTIVE' && state.me !== null;
  const watched = useQuery(SessionQuery, watching ? { fetchPolicy: 'cache-only', nextFetchPolicy: 'cache-only' } : skipToken);
  const me = watching ? (watched.data?.me ?? state.me) : suspended ? state.me : null;
  const watchedClock = watching ? watched.data?.clock : undefined;

  const viewer = useMemo(() => (me ? toViewer(me) : null), [me]);
  const clock = useMemo(() => (watchedClock ? toClock(watchedClock) : state.clock), [watchedClock, state.clock]);

  const session = useMemo<Session>(
    () => ({ status: state.status, viewer, clock, failure: state.failure, refresh, completeLogin, signOut, beginLogin }),
    [state.status, viewer, clock, state.failure, refresh, completeLogin, signOut],
  );

  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}
