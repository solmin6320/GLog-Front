/**
 * 내 잔디 화면 하나의 저절로 하는 조회 (흐름문구 43-4 ~ 43-7). React를 모르는 순수한 차례 관리다 — 화면은 useGrassLive만 쓴다.
 *
 * - 화면의 잔디 조회 여럿을 **묶음 하나**로 센다: 하나라도 grassRefreshing이면 모두 함께 다시 묻고, 횟수도 함께 센다(43-5)
 * - 다시 조회는 답을 받고 2초 뒤, 그 뒤 3초마다, 최대 5번. 앞 답이 오기 전에 다음을 묻지 않는다. 다 쓰면 말없이 그친다
 * - 탭이 숨거나 연결이 끊기면 멈췄다가, 돌아오면 앱 전체 조회(2분 10초)의 규칙을 따른다. 거기서 묻지 않으면(5초 안) 남은 횟수로 잇는다
 * - [새로고침] 중에는 그친다. 성공하면 거기서 끝, 실패하면 남은 횟수로 잇는다(43-6)
 */
import type { ApolloClient } from '@apollo/client';
import { asksGrassRefreshing, grassAnswers } from '@/shared/api/grassAnswers';

export const GRASS_RECHECK_FIRST_MS = 2_000;
export const GRASS_RECHECK_NEXT_MS = 3_000;
export const GRASS_RECHECK_MAX = 5;

/** [새로고침]이 도는 중인가 — useGrassRefresh가 알리고 지금 화면의 차례가 듣는다 */
type ManualListener = { begin(): void; end(ok: boolean): void };
const manualListeners = new Set<ManualListener>();
export const grassManualRefresh = {
  begin: () => manualListeners.forEach((l) => l.begin()),
  end: (ok: boolean) => manualListeners.forEach((l) => l.end(ok)),
};

/**
 * 지금 화면에 열린 조회 가운데 `grassRefreshing`을 고른 것만 서버에서 새로 받는다(판정 이력 · 공지 · 팀 현황판은 빠진다, 43-3).
 * 조회의 refetch가 아니라 client.query로 받아 캐시에만 쓴다 — 화면의 loading · error가 바뀌지 않아 뼈대로 돌아가거나
 * 오류 화면이 뜨지 않고, 스크롤 · 초점 · 고른 날이 그대로다. 실패는 삼키고(지금 값을 둔다) 모두 답을 받았는지만 돌려준다.
 */
export async function fetchLiveGrass(client: ApolloClient): Promise<boolean> {
  const queries = [...client.getObservableQueries('active')].filter((oq) => asksGrassRefreshing(oq.query));
  const answered = await Promise.all(
    queries.map((oq) =>
      client.query({ query: oq.query, variables: oq.variables, fetchPolicy: 'network-only' }).then(
        () => true,
        () => false,
      ),
    ),
  );
  return answered.every(Boolean);
}

export type GrassLive = {
  /** 2분 10초가 됐거나 화면으로 돌아왔다 — 앱 전체 조회가 부른다 */
  run(): Promise<void>;
  /** 들어온 뒤 첫 다시 조회로 받은 값인가 — 이때 바뀐 기준 시각만 화면 읽기로 한 번 알린다(43-7) */
  takeEntryUpdate(): boolean;
  stop(): void;
};

export function createGrassLive({ fetchAll, answered }: { fetchAll: () => Promise<boolean>; answered: () => void }): GrassLive {
  /** 남은 다시 조회 횟수 */
  let left = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let manual = false;
  let stopped = false;
  /** 스스로 묻는 중이면 그동안 받은 답을 모은다. null이면 묻는 중이 아니다 */
  let collecting: boolean[] | null = null;
  /** 들어온 뒤 첫 다시 조회: 기다림 → 시작함 → 그 답이 옴 → 끝 */
  let entry: 'waiting' | 'started' | 'answered' | 'done' = 'waiting';

  const canAsk = () => !stopped && !manual && document.visibilityState === 'visible' && navigator.onLine !== false;
  const schedule = (ms: number) => {
    clearTimeout(timer);
    timer = undefined;
    if (left <= 0 || !canAsk()) return;
    timer = setTimeout(() => void recheck(), ms);
  };
  /**
   * 모두 새로 받는다. true · false = 묶음의 답, null = 모름 — 하나라도 실패했고 나머지는 false다.
   * 실패한 조회는 아직 옛 값일 수 있어 다 받은 것(false)으로 보지 않는다(43-5 '다음 번에 함께 다시 묻는다')
   */
  const ask = async (): Promise<boolean | null> => {
    const got: boolean[] = [];
    collecting = got;
    const all = await fetchAll();
    collecting = null;
    if (got.some(Boolean)) return true;
    return all && got.length > 0 ? false : null;
  };
  const recheck = async () => {
    timer = undefined;
    if (collecting || !canAsk()) return;
    left -= 1;
    const refreshing = await ask();
    answered();
    if (refreshing === false) left = 0;
    schedule(GRASS_RECHECK_NEXT_MS);
  };

  const offAnswers = grassAnswers.on(({ refreshing }) => {
    if (collecting) {
      collecting.push(refreshing);
      if (entry === 'started') entry = 'answered';
      return;
    }
    // [새로고침]이 받은 답 — 방금 새로 받았으므로 true여도 다시 시작하지 않는다
    if (manual) return;
    // 화면을 엶 · 기간을 바꿈
    answered();
    if (!refreshing || left > 0) return;
    if (entry === 'waiting') entry = 'started';
    left = GRASS_RECHECK_MAX;
    schedule(GRASS_RECHECK_FIRST_MS);
  });

  /** 탭 · 연결이 바뀌었다. 돌아왔을 때 앱 전체 조회가 먼저 묻는지 보고(같은 사건을 듣는다) 묻지 않으면 잇는다 */
  const onWake = () => {
    entry = 'done';
    clearTimeout(timer);
    timer = undefined;
    if (!canAsk()) return;
    setTimeout(() => {
      if (!collecting && !timer) schedule(GRASS_RECHECK_NEXT_MS);
    }, 0);
  };
  document.addEventListener('visibilitychange', onWake);
  window.addEventListener('online', onWake);
  window.addEventListener('offline', onWake);

  const manualListener: ManualListener = {
    begin() {
      manual = true;
      entry = 'done';
      clearTimeout(timer);
      timer = undefined;
    },
    end(ok) {
      manual = false;
      answered();
      if (ok) left = 0;
      schedule(GRASS_RECHECK_NEXT_MS);
    },
  };
  manualListeners.add(manualListener);

  return {
    async run() {
      if (manual || collecting) return;
      entry = 'done';
      clearTimeout(timer);
      timer = undefined;
      left = (await ask()) ? GRASS_RECHECK_MAX : 0;
      schedule(GRASS_RECHECK_FIRST_MS);
    },
    takeEntryUpdate() {
      if (entry !== 'answered') return false;
      entry = 'done';
      return true;
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      offAnswers();
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('online', onWake);
      window.removeEventListener('offline', onWake);
      manualListeners.delete(manualListener);
    },
  };
}
