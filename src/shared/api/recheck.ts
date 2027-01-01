/**
 * 서버가 뒤에서 새로 받는 중(refreshing)일 때 다시 묻는 차례 (흐름문구 41-21 ① · 43-5). React를 모른다.
 * 내 잔디(grassLive) · 레포 보기 · 프로필 GitHub 구역 · 조직과 프로젝트의 문이 함께 쓴다 — 화면은 useRecheck로 쓴다.
 * - 답을 받고 2초 뒤, 그 뒤 3초마다, 최대 5번(max로 줄일 수 있다). 앞 답이 오기 전에 다음을 묻지 않는다. 다 쓰면 말없이 그친다
 * - 실패는 한 번으로 세고 잇는다. 빈도 제한이면 ask가 'stop'을 돌려주어 바로 그친다
 * - 탭이 숨거나 연결이 끊기면 멈췄다가, 돌아오면 남은 횟수로 잇는다
 */
export const RECHECK_FIRST_MS = 2_000;
export const RECHECK_NEXT_MS = 3_000;
export const RECHECK_MAX = 5;

/** more = 서버가 아직 받는 중, stop = 그친다(다 받았거나 빈도 제한), failed = 알 수 없다(한 번으로 세고 잇는다) */
export type RecheckAnswer = 'more' | 'stop' | 'failed';

export type Recheck = {
  /** refreshing인 답을 받았다 — 2초 뒤부터 묻는다. 이미 남은 횟수가 있으면 그대로 두고 false */
  start(): boolean;
  /** 차례를 기다리지 않고 지금 묻는다. 횟수는 새로 센다 */
  now(): Promise<void>;
  /** 다른 길로 새로 받는 동안 멈춘다 */
  pause(): void;
  /** 다시 잇는다. done이면 그 길로 다 받았으니 그친다 */
  resume(done: boolean): void;
  stop(): void;
};

export function createRecheck({
  ask,
  max = RECHECK_MAX,
  onAsked,
  onWake,
}: {
  ask: () => Promise<RecheckAnswer>;
  /** 최대 횟수 */
  max?: number;
  /** 차례대로 한 번 물은 뒤(그사이 stop했어도 부른다). left = 남은 횟수(0이면 그쳤다) */
  onAsked?: (left: number) => void;
  /** 탭 · 연결이 바뀌었다 */
  onWake?: () => void;
}): Recheck {
  let left = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let asking = false;
  let paused = false;
  let stopped = false;

  const canAsk = () => !stopped && !paused && document.visibilityState === 'visible' && navigator.onLine !== false;
  const cancel = () => {
    clearTimeout(timer);
    timer = undefined;
  };
  const schedule = (ms: number) => {
    cancel();
    if (left <= 0 || !canAsk()) return;
    timer = setTimeout(() => void turn(), ms);
  };
  const askOnce = async () => {
    asking = true;
    try {
      return await ask();
    } finally {
      asking = false;
    }
  };
  const turn = async () => {
    timer = undefined;
    if (asking || !canAsk()) return;
    left -= 1;
    if ((await askOnce()) === 'stop') left = 0;
    onAsked?.(left);
    schedule(RECHECK_NEXT_MS);
  };

  const wake = () => {
    onWake?.();
    cancel();
    if (!canAsk()) return;
    // 같은 사건을 듣는 앱 전체 조회(autoCheck)가 먼저 묻는지 보고, 묻지 않으면 잇는다
    setTimeout(() => {
      if (!asking && !timer) schedule(RECHECK_NEXT_MS);
    }, 0);
  };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  window.addEventListener('offline', wake);

  return {
    start() {
      if (left > 0) return false;
      left = max;
      schedule(RECHECK_FIRST_MS);
      return true;
    },
    async now() {
      if (paused || asking) return;
      cancel();
      left = (await askOnce()) === 'more' ? max : 0;
      schedule(RECHECK_FIRST_MS);
    },
    pause() {
      paused = true;
      cancel();
    },
    resume(done) {
      paused = false;
      if (done) left = 0;
      schedule(RECHECK_NEXT_MS);
    },
    stop() {
      stopped = true;
      cancel();
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', wake);
      window.removeEventListener('offline', wake);
    },
  };
}
