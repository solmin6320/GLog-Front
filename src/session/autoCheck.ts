/**
 * 저절로 하는 조회의 차례 (흐름문구 43-4) — 앱 전체에 하나만 돈다.
 * - 마지막 답을 받은 때부터 2분 10초마다. 어느 쪽(가벼운 조회 · 화면의 잔디 조회)이 받은 답이든 거기서부터 이어서 센다
 * - 탭이 숨었거나 오프라인이면 멈춘다. 돌아오면 바로 한 번 — 묻는 중이거나 마지막 답이 5초 안이면 건너뛴다
 * - 잔디를 보이는 화면이 있으면 그 화면의 조회가 가벼운 조회를 대신한다(useAutoCheckReplacement)
 * - 실패는 조용히 한 번으로 센다. 간격을 줄이거나 연달아 묻지 않는다(43-15)
 */
import { createContext, useContext, useEffect, useRef, useState } from 'react';

/** 서버 기준(2분)보다 10초 길다 — 정확히 2분이면 서버가 옛 값을 줘 늘 한 박자 늦는다(43-4 P-A3) */
export const AUTO_CHECK_INTERVAL_MS = 130_000;
/** 돌아왔을 때 마지막 답이 이보다 가까우면 묻지 않는다. 서버도 회원마다 5초에 한 번만 본다 */
export const AUTO_CHECK_MIN_GAP_MS = 5_000;

export type AutoCheckApi = {
  /** 이 화면의 조회(run)가 가벼운 조회를 대신한다. run은 답을 받으면 끝나는 약속이다. 돌려준 함수로 그만둔다 */
  replace(run: () => Promise<unknown>): () => void;
  /** 다른 길(화면을 엶 · 기간을 바꿈 · [새로고침] · 다시 조회)로 답을 받았다 — 간격을 지금부터 다시 센다 */
  answered(): void;
};

const isVisible = () => document.visibilityState === 'visible';
const isOnline = () => navigator.onLine !== false;

function createScheduler() {
  let enabled = false;
  let ping: () => Promise<unknown> = () => Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inflight = false;
  let lastAnswerAt = 0;
  const replacements: (() => Promise<unknown>)[] = [];

  const canAsk = () => enabled && isVisible() && isOnline();
  const schedule = () => {
    clearTimeout(timer);
    if (inflight || !canAsk()) return;
    timer = setTimeout(() => void ask(), Math.max(0, lastAnswerAt + AUTO_CHECK_INTERVAL_MS - Date.now()));
  };
  const answered = () => {
    lastAnswerAt = Date.now();
    schedule();
  };
  const ask = async () => {
    clearTimeout(timer);
    if (inflight || !canAsk()) return;
    inflight = true;
    try {
      await (replacements[replacements.length - 1] ?? ping)();
    } catch {
      // 저절로 한 조회의 실패는 말하지 않는다 (43-3 2번)
    } finally {
      inflight = false;
      answered();
    }
  };
  /** 탭 · 연결이 돌아왔거나 사라졌다 */
  const wake = () => {
    if (!canAsk()) clearTimeout(timer);
    else if (Date.now() - lastAnswerAt < AUTO_CHECK_MIN_GAP_MS) schedule();
    else void ask();
  };

  return {
    setPing(fn: () => Promise<unknown>) {
      ping = fn;
    },
    /** 켤 때는 방금 답을 받은 것으로 본다 — 로그인 확인 · 다시 이어 쓰기 모두 답을 받고 켜진다 */
    setEnabled(on: boolean) {
      enabled = on;
      if (on) answered();
      else clearTimeout(timer);
    },
    wake,
    api: {
      replace(run) {
        replacements.push(run);
        return () => {
          const i = replacements.indexOf(run);
          if (i >= 0) replacements.splice(i, 1);
        };
      },
      answered,
    } satisfies AutoCheckApi,
  };
}

/** 세션이 한 번만 부른다. enabled = 로그인했고 물을 까닭이 있다, ping = 가벼운 조회 */
export function useAutoCheckScheduler(enabled: boolean, ping: () => Promise<unknown>): AutoCheckApi {
  const [scheduler] = useState(createScheduler);
  useEffect(() => scheduler.setPing(ping), [scheduler, ping]);
  useEffect(() => {
    scheduler.setEnabled(enabled);
    return () => scheduler.setEnabled(false);
  }, [scheduler, enabled]);
  useEffect(() => {
    document.addEventListener('visibilitychange', scheduler.wake);
    window.addEventListener('online', scheduler.wake);
    window.addEventListener('offline', scheduler.wake);
    return () => {
      document.removeEventListener('visibilitychange', scheduler.wake);
      window.removeEventListener('online', scheduler.wake);
      window.removeEventListener('offline', scheduler.wake);
    };
  }, [scheduler]);
  return scheduler.api;
}

export const AutoCheckContext = createContext<AutoCheckApi | null>(null);

/** 지금 도는 저절로 하는 조회. 화면은 보통 useAutoCheckReplacement만 쓴다 */
export function useAutoCheck(): AutoCheckApi {
  const api = useContext(AutoCheckContext);
  if (!api) throw new Error('useAutoCheck must be used inside <SessionProvider>');
  return api;
}

/** enabled인 동안 이 화면의 run이 가벼운 조회를 대신한다. 잔디 화면은 이것 대신 useGrassLive를 쓴다 */
export function useAutoCheckReplacement(enabled: boolean, run: () => Promise<unknown>): void {
  const api = useAutoCheck();
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => (enabled ? api.replace(() => latest.current()) : undefined), [api, enabled]);
}
