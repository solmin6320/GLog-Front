/**
 * 세션 (설계서 4장 · 요구사항 4장). ToastProvider · ApolloProvider 안쪽, 라우터 바깥에 둔다.
 * - 시작: 토큰이 없으면 바로 ANONYMOUS(시계만 받는다), 있으면 LOADING → SessionQuery → me.status
 *   연결 · 서버 오류로 실패하면 ERROR(failure network | server) — 가드가 오류 화면 + [다시 시도]를 그리고, [다시 시도]는 refresh다.
 *   토큰은 남긴다(QA 결함 1, 화면정의서 5절 E-51 · E-52). 만료(UNAUTHENTICATED) · 토큰 없음만 ANONYMOUS(로그인 화면)다
 * - 'expired' 사건: 토큰 폐기 → ANONYMOUS → 토스트 E-03(한 번만) → 캐시 비우기. 이동은 가드가 한다
 * - 'status-changed' 사건(ACCOUNT_SUSPENDED): SessionQuery 재조회 → 가드가 /pending(이용 정지 안내)으로. 재조회가 실패해도
 *   SUSPENDED로 바꾼다 — 코드가 이미 정지를 알렸다(흐름문구 40-6). 토큰은 남긴다(me를 묻는 데 쓴다)
 * - SUSPENDED가 되면 캐시를 비운다 — 정지가 풀린 뒤 옛 회원 값이 보이지 않게 한다(40-6)
 * - 저절로 하는 가벼운 조회(autoCheck.ts · 43-4)를 앱 전체에 하나 돌린다. 답을 화면에 쓰지 않는다. 예외: 만료 · 정지 ·
 *   다른 탭에서 로그아웃(토큰 없음, 토스트 없음) · 다른 탭에서 다른 회원으로 로그인(캐시를 비우고 홈으로, 43-15) · 오늘 날짜(clock)
 * - 쓰던 글이 있으면(writeHold.ts · 43-14) 위의 만료 · 정지 · 로그아웃 · 다른 회원을 알아도 상태를 바꾸지 않고 **보류**한다: 토스트 한 번 +
 *   화면의 안내 상자, 조회는 그친다. 상태 바꾸기 · 캐시 비우기는 회원이 떠날 때(leave) 한다. 돌아올 때마다 me를 한 번 물어 풀렸으면 잇는다
 * - 회원을 확인한 토큰만 요청에 싣는다(sessionIdentity) — 다른 탭이 토큰을 바꾸면 보내기 전에 누구인지 먼저 묻는다
 * 이동 · 라우터를 직접 부르지 않는다.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { skipToken, useApolloClient, useQuery } from '@apollo/client/react';
import { MSG } from '@/domain/messages';
import { WRITE_HOLD_COPY, WRITE_RESUMED, type HoldReason } from '@/domain/writeHold';
import type { SessionQueryQuery } from '@/gql/graphql';
import { appError, normalizeError, type AppError } from '@/shared/api/errors';
import { realtimeHub } from '@/shared/api/realtimeHub';
import { sessionEvents } from '@/shared/api/sessionEvents';
import { IdentityError, sessionIdentity } from '@/shared/api/sessionIdentity';
import { tokenStore } from '@/shared/api/tokenStore';
import { kstDateOf } from '@/shared/lib/kst';
import { useToast } from '@/shared/ui';
import type { SessionTokenContext } from '@/shared/api/links';
import { SessionExchangeLoginCode, SessionLogout, SessionPingQuery, SessionQuery } from './api';
import { AutoCheckContext, useAutoCheckScheduler } from './autoCheck';
import { SessionContext } from './context';
import { beginLogin, isDevLogin, takeLoginVerifier } from './loginStart';
import type { Clock, Session, SessionFailure, SessionStatus, Viewer } from './types';
import { createWriteFields, WriteHoldContext, type WriteHoldApi } from './writeHold';

type MeData = NonNullable<SessionQueryQuery['me']>;
type ClockData = SessionQueryQuery['clock'];
type State = { status: SessionStatus; me: MeData | null; clock: Clock | null; failure: SessionFailure | null };
type Loaded = {
  generation: number;
  /** 물은 토큰 — 받은 me는 이 토큰의 회원이다 */
  token: string | null;
  next: SessionStatus;
  data: SessionQueryQuery | null;
  me: MeData | null;
  clock: Clock | null;
  failure: AppError | null;
};

/** 가벼운 조회로 알게 된 것. unknown = 연결 · 서버 오류라 아무것도 모른다 */
type Checked = { who: 'same' | HoldReason } | { who: 'unknown'; error: AppError };

/** 쓰는 중 보류. quiet = 짧은 입력칸만 있어 안내 없이 조회만 그친 것 */
type Hold = { reason: HoldReason; quiet: boolean };

/**
 * 로그인이 풀림 · 정지 · 다른 계정을 알게 된 길.
 * auto = 저절로 한 조회(말하지 않아도 되는 것을 또 말하지 않는다), signedOut = 만료가 아니라 다른 탭에서 로그아웃(토큰 없음)
 */
type How = { auto: boolean; signedOut?: boolean };

const tokenContext = (sessionToken: string | null): SessionTokenContext => ({ sessionToken });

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
  /** 지금 화면의 회원. 받은 id가 다르면 다른 탭에서 계정이 바뀐 것이다 */
  const viewerId = useRef<string | null>(null);
  /** 계정이 바뀐 횟수 — 가드가 보고 홈으로 보낸다 (43-15) */
  const [accountSwitches, setAccountSwitches] = useState(0);

  /* 쓰는 중 보류 — 사건 처리는 ref로 지금 값을 보고, 화면은 state로 그린다 */
  const [fields] = useState(createWriteFields);
  const [hold, setHoldState] = useState<Hold | null>(null);
  const holdNow = useRef<Hold | null>(null);
  /** [나가기]를 눌렀거나 쓰던 칸이 사라졌다 — 끝날 때까지 다시 붙잡지 않는다 */
  const leaving = useRef(false);
  const setHold = useCallback(
    (next: Hold | null) => {
      holdNow.current = next;
      if (next) fields.hold(next.quiet ? 'short' : 'text');
      else {
        fields.release();
        leaving.current = false;
      }
      setHoldState(next);
    },
    [fields],
  );
  /** 화면을 바꾸면 쓰던 글이 사라지나 */
  const isWriting = useCallback(() => !leaving.current && (holdNow.current?.quiet === false || fields.filled('text')), [fields]);
  /** 아래에서 정하는 found. load · apply가 먼저 있어야 해서 ref로 부른다 */
  const foundRef = useRef<(reason: HoldReason, how: How) => void>(() => undefined);

  /** SessionQuery를 네트워크로 부르고 결과만 계산한다 (상태는 건드리지 않는다) */
  const load = useCallback(async (): Promise<Loaded> => {
    const generationAtStart = ++generation.current;
    const token = tokenStore.get();
    let result;
    try {
      // 캐시에는 apply가 쓴다 — 누구 것인지 보기 전에 쓰면 Me(하나뿐) 자리에 다른 회원이 섞인다
      result = await client.query({ query: SessionQuery, fetchPolicy: 'no-cache', errorPolicy: 'all', context: tokenContext(token) });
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
    return { generation: generationAtStart, token, next, data: data ?? null, me, clock, failure };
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
    // 토큰이 있는데 me가 없으면 쓸모없는 토큰이다 (만료 오류 없이 null로 온 경우). 그사이 다른 탭이 새로 로그인한 토큰은 지우지 않는다
    if (r.next === 'ANONYMOUS' && tokenStore.get() === r.token) tokenStore.clear();
    if (viewerId.current) {
      // 화면을 보던 중에 다시 물은 답이다. 다른 회원이면 그대로 갈아 끼우지 않는다 — 앞 회원의 화면에 새 회원의 토큰이 실린다
      if (r.me && r.me.id !== viewerId.current) {
        foundRef.current('other', { auto: false });
        return 'LOADING';
      }
      if (r.next !== 'ACTIVE' && isWriting()) {
        foundRef.current(r.next === 'SUSPENDED' ? 'suspended' : 'expired', { auto: false });
        return r.next;
      }
    }
    if (r.next !== 'ACTIVE') setHold(null);
    viewerId.current = r.me?.id ?? null;
    sessionIdentity.pin(r.me ? r.token : null, viewerId.current);
    if (r.data) client.writeQuery({ query: SessionQuery, data: r.data });
    setState((s) => ({ status: r.next, me: r.me, clock: r.clock ?? s.clock, failure: null }));
    return r.next;
  }, [client, isWriting, setHold]);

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
        viewerId.current = null;
        sessionIdentity.pin(null);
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

  /** 로그인하지 않은 상태로. 토큰을 지우는 일은 부른 쪽이 한다 — 다른 탭이 새로 로그인한 토큰은 지우면 안 된다 */
  const becomeAnonymous = useCallback(() => {
    generation.current++;
    viewerId.current = null;
    sessionIdentity.pin(null);
    setHold(null);
    setState((s) => ({ status: 'ANONYMOUS', me: null, clock: s.clock, failure: null }));
  }, [setHold]);

  /** 링크 안에서 동기로 비우면 지금 오는 응답까지 취소된다 — 다음 틱에(가드가 화면을 걷어 낸 뒤에) 비운다 */
  const clearStoreLater = useCallback(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(() => {
          client.clearStore().then(
            () => resolve(),
            () => resolve(),
          );
        }, 0);
      }),
    [client],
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
    becomeAnonymous();
    await client.clearStore().catch(() => undefined);
  }, [client, becomeAnonymous]);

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

  /* ---------- 로그인이 풀림 · 정지 · 다른 계정 — 알게 된 길과 상관없이 found로 모인다 ---------- */

  /** 화면의 여러 요청이 한꺼번에 ACCOUNT_SUSPENDED로 와도 me는 한 번만 묻는다 */
  const checkingSuspension = useRef(false);
  /** 이용 정지 — me(사유 · 시각)를 다시 받아 /pending으로. [나가기]로 왔는데 그사이 풀렸으면 쓰던 화면에서 잇는다 */
  const moveToSuspended = useCallback(() => {
    if (checkingSuspension.current) return;
    checkingSuspension.current = true;
    const check = refresh();
    const generationOfCheck = generation.current;
    check
      .then((next) => {
        if (next === 'ACTIVE' && leaving.current) toast.success(MSG.suspensionLifted);
      })
      .catch(() => {
        // 그사이 로그아웃 · 만료 · 새 로그인 · 더 새로운 조회가 있었으면 그 결과를 따른다
        if (generation.current !== generationOfCheck) return;
        // 묻는 사이 글을 쓰기 시작했다
        if (isWriting()) return foundRef.current('suspended', { auto: false });
        setHold(null);
        setState((s) => ({
          ...s,
          status: 'SUSPENDED',
          me: s.me && { ...s.me, status: 'SUSPENDED', suspendedAt: null, suspendReason: null },
          failure: null,
        }));
      })
      .finally(() => {
        checkingSuspension.current = false;
        if (leaving.current) setHold(null);
      });
  }, [refresh, isWriting, setHold, toast]);

  /** 저장소의 토큰이 다른 회원의 것 — 옛 화면을 걷어 내고(LOADING) 캐시를 비운 뒤 새로 받는다. 홈으로는 가드가 보낸다 */
  const moveToOtherAccount = useCallback(async () => {
    const before = viewerId.current;
    becomeAnonymous();
    setState((s) => ({ ...s, status: 'LOADING' }));
    setAccountSwitches((n) => n + 1);
    const generationOfSwitch = generation.current;
    await clearStoreLater();
    if (generation.current !== generationOfSwitch) return;
    try {
      if ((await refresh()) === 'ACTIVE' && viewerId.current !== before) toast.info(MSG.accountSwitched);
    } catch (err) {
      const failure = failureOf(err);
      setState((s) => (s.status === 'LOADING' ? { ...s, status: 'ERROR', failure } : s));
    }
  }, [becomeAnonymous, clearStoreLater, refresh, toast]);

  /** 로그인 화면으로. 캐시는 가드가 화면을 걷어 낸 뒤에 비운다 */
  const moveToLogin = useCallback(
    (tell: boolean) => {
      becomeAnonymous();
      if (tell) toast.error(MSG.expired);
      void clearStoreLater();
    },
    [becomeAnonymous, clearStoreLater, toast],
  );

  /**
   * 알게 됐다. 쓰던 글이 있으면 화면을 두고 알리기만 한다(43-14 ②). 아니면 바로 옮긴다.
   * 짧은 입력칸은 저절로 한 조회가 안 만료 · 다른 계정으로는 옮기지 않고, 회원이 버튼을 누르거나 떠나면 옮긴다(43-14 ①).
   */
  const found = useCallback(
    (reason: HoldReason, { auto, signedOut = false }: How) => {
      const now = holdNow.current;
      if (isWriting()) {
        const loud = now && !now.quiet ? now : null;
        // 이미 정지 · 다른 계정을 알리는 중에 로그인까지 풀린 것은 새로 말하지 않는다 — 나갈 때 로그인 화면으로 간다(43-14 ④)
        const next = loud && reason === 'expired' ? loud.reason : reason;
        if (loud?.reason !== next) setHold({ reason: next, quiet: false });
        if (loud?.reason !== next || !auto) toast.info(WRITE_HOLD_COPY[next].toast);
        return;
      }
      if (reason === 'suspended') return moveToSuspended();
      if (auto && !leaving.current && (now || fields.filled('short'))) return setHold({ reason, quiet: true });
      if (reason === 'other') void moveToOtherAccount();
      // 다른 탭에서 로그아웃한 것은 말하지 않는다. 짧은 입력칸에 쓴 것이 사라지면 까닭을 말한다(43-14 ①)
      else moveToLogin(!signedOut || now !== null || fields.filled('short'));
    },
    [fields, isWriting, moveToLogin, moveToOtherAccount, moveToSuspended, setHold, toast],
  );

  /** 미뤄 둔 이동 — [나가기]를 눌렀거나 쓰던 칸이 모두 사라졌다 */
  const leave = useCallback(() => {
    const now = holdNow.current;
    if (!now || leaving.current) return;
    leaving.current = true;
    // 토큰이 없으면(만료 · 로그아웃) 무엇을 알리던 중이든 갈 곳은 로그인 화면이다. 상자를 본 회원에게 만료 토스트를 또 띄우지 않는다
    if (!tokenStore.get()) moveToLogin(now.quiet);
    else if (now.reason === 'suspended') moveToSuspended();
    else void moveToOtherAccount();
  }, [moveToLogin, moveToOtherAccount, moveToSuspended]);

  /** 같은 회원이 정상으로 돌아왔다 — 저절로 등록하지 않는다. 조회는 다시 돈다 */
  const resume = useCallback(() => {
    const now = holdNow.current;
    if (!now || leaving.current) return;
    setHold(null);
    if (!now.quiet) toast.success(now.reason === 'suspended' ? MSG.suspensionLifted : WRITE_RESUMED);
  }, [setHold, toast]);

  useLayoutEffect(() => {
    foundRef.current = found;
    fields.listen({
      onGone: leave,
      onTextInQuiet: () => {
        if (holdNow.current) found(holdNow.current.reason, { auto: true });
      },
    });
  }, [fields, found, leave]);

  /** 만료 — 토큰이 거절됐다. 이미 비웠으면(동시에 온 401 여러 개 · 로그아웃 뒤 늦은 응답) 아무것도 안 한다 → 토스트 1번 */
  const onExpired = useCallback(() => {
    if (!tokenStore.get()) return;
    tokenStore.clear();
    found('expired', { auto: false });
  }, [found]);
  const onSuspended = useCallback(() => found('suspended', { auto: false }), [found]);

  /** 그 토큰의 회원이 누구인지 묻는다. 던지지 않는다. 캐시에는 같은 회원일 때만 쓴다(오늘 날짜가 함께 새로워진다) */
  const check = useCallback(
    async (token: string): Promise<Checked> => {
      let data;
      try {
        ({ data } = await client.query({
          query: SessionPingQuery,
          fetchPolicy: 'no-cache',
          context: { ...tokenContext(token), queryDeduplication: false },
        }));
      } catch (err) {
        const error = normalizeError(err);
        return error.code === 'UNAUTHENTICATED' ? { who: 'expired' } : { who: 'unknown', error };
      }
      if (!data?.me) return { who: 'expired' };
      if (data.me.id !== viewerId.current) return { who: 'other' };
      if (data.me.status === 'SUSPENDED') return { who: 'suspended' };
      if (data.me.status !== 'ACTIVE') return { who: 'unknown', error: appError('INTERNAL') };
      sessionIdentity.pin(token, data.me.id);
      client.writeQuery({ query: SessionPingQuery, data });
      return { who: 'same' };
    },
    [client],
  );

  /** 물은 토큰(token)의 답을 화면에 옮긴다. token은 아직 저장소에 있다 */
  const settle = useCallback(
    (who: Checked['who'], how: How) => {
      if (who === 'unknown') return;
      if (who === 'same') return resume();
      if (who === 'expired') tokenStore.clear();
      found(who, how);
    },
    [found, resume],
  );

  /** 저절로 묻는다 — 지금 회원이 맞고 이용 중이면 true. 아니면 화면을 옮기거나 보류하고 false. 묻지 못했으면 reject */
  const confirm = useCallback(async (): Promise<boolean> => {
    const generationAtStart = generation.current;
    let token = tokenStore.get();
    while (token) {
      const checked = await check(token);
      // 묻는 사이 로그인 · 로그아웃 · 만료가 있었으면 그 결과를 따른다
      if (generation.current !== generationAtStart) throw appError('INTERNAL');
      const stored = tokenStore.get();
      if (stored === token) {
        if (checked.who === 'unknown') throw checked.error;
        settle(checked.who, { auto: true });
        return checked.who === 'same';
      }
      // 묻는 사이 다른 탭이 토큰을 바꿨다 — 옛 토큰의 답으로 새 로그인을 지우지 않게 다시 묻는다
      token = stored;
    }
    found('expired', { auto: true, signedOut: true });
    return false;
  }, [check, found, settle]);

  /** 저절로 하는 가벼운 조회. 쓰는 중에 돌아왔을 때도 같은 것을 묻는다. 실패는 말하지 않는다 */
  const ping = useCallback(
    () =>
      confirm().then(
        () => undefined,
        () => undefined,
      ),
    [confirm],
  );

  // 저장소의 토큰이 확인한 것과 다르면 요청을 보내기 전에 여기서 확인한다. 한꺼번에 여러 요청이 와도 한 번만 묻는다
  useEffect(() => {
    let running: { token: string; result: Promise<string> } | null = null;
    const verify = async (stored: string | null): Promise<string> => {
      if (!stored) {
        found('expired', { auto: false, signedOut: true });
        throw new IdentityError('UNAUTHENTICATED');
      }
      const generationAtStart = generation.current;
      const checked = await check(stored);
      const moved = generation.current !== generationAtStart;
      if (checked.who === 'same') {
        if (!moved && tokenStore.get() === stored) resume();
        return stored;
      }
      if (checked.who === 'unknown') throw new IdentityError(checked.error.code);
      if (!moved) {
        const now = tokenStore.get();
        if (now !== stored) return verify(now);
        settle(checked.who, { auto: false });
      }
      throw new IdentityError(checked.who === 'suspended' ? 'ACCOUNT_SUSPENDED' : 'UNAUTHENTICATED');
    };
    return sessionIdentity.verifyWith((stored) => {
      if (!stored) return verify(null);
      if (running?.token === stored) return running.result;
      const result = verify(stored);
      const mine = { token: stored, result };
      running = mine;
      const done = () => {
        if (running === mine) running = null;
      };
      result.then(done, done);
      return result;
    });
  }, [check, found, resume, settle]);

  useEffect(() => {
    const offExpired = sessionEvents.on('expired', onExpired);
    const offChanged = sessionEvents.on('status-changed', onSuspended);
    return () => {
      offExpired();
      offChanged();
    };
  }, [onExpired, onSuspended]);

  const holding = hold !== null;
  const live = state.status === 'ACTIVE' && !holding;
  const autoCheck = useAutoCheckScheduler(live, ping);

  // 실시간 연결은 앱 전체에 하나다(흐름문구 49-17). 저절로 하는 조회와 같은 동안만 잇는다 — 로그인 · 정지 화면과 보류하는 동안에는 없다
  const memberId = state.me?.id ?? null;
  useEffect(() => {
    if (!live || memberId === null) return;
    realtimeHub.enable(memberId, confirm);
    return () => realtimeHub.disable();
  }, [live, memberId, confirm]);

  // 보류하는 동안 돌아오면(탭이 다시 보임 · 나란히 둔 창으로 옮겨 옴) 바로 한 번 묻는다. 5초 규칙은 쓰지 않는다(43-14 ④)
  // 상자가 보이는 순간부터 듣는다(useEffect면 그 사이 돌아온 것을 놓친다)
  useLayoutEffect(() => {
    if (!holding) return;
    let asking = false;
    const onReturn = () => {
      if (asking || document.visibilityState !== 'visible' || !tokenStore.get()) return;
      asking = true;
      void ping().finally(() => {
        asking = false;
      });
    };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    return () => {
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
    };
  }, [holding, ping]);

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
    () => ({ status: state.status, viewer, clock, failure: state.failure, accountSwitches, refresh, completeLogin, signOut, beginLogin }),
    [state.status, viewer, clock, state.failure, accountSwitches, refresh, completeLogin, signOut],
  );

  const reason = hold && !hold.quiet && state.status === 'ACTIVE' ? hold.reason : null;
  const writeHold = useMemo<WriteHoldApi>(
    () => ({
      reason,
      isHolding: () => holdNow.current?.quiet === false,
      reasonNow: () => (holdNow.current?.quiet === false ? holdNow.current.reason : null),
      leave,
      fields,
    }),
    [reason, leave, fields],
  );

  return (
    <SessionContext.Provider value={session}>
      <AutoCheckContext.Provider value={autoCheck}>
        <WriteHoldContext.Provider value={writeHold}>{children}</WriteHoldContext.Provider>
      </AutoCheckContext.Provider>
    </SessionContext.Provider>
  );
}
