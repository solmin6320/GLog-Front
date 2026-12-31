/**
 * 실시간 연결 (흐름문구 49-2 · 49-10). STOMP 라이브러리와 WebSocket을 다루는 곳은 여기 하나다. 받기만 하고, 쓰기는 모두 GraphQL이다.
 * realtimeHub.ts만 나눠 받아(import()) 쓴다 — 첫 화면에 라이브러리가 딸려 오지 않게 한다. 배럴(index.ts)로 내보내지 않는다.
 *
 * - CONNECT에는 **회원을 확인한 토큰만** 싣는다(sessionIdentity). 연결할 때마다 새로 확인한다
 * - 끊기면 바로, 그다음 1 · 2 · 4 … 30초 간격으로 다시 연결한다. 라이브러리의 다시 연결은 쓰지 않는다 — 거절당한 연결은 먼저 물어야 한다
 * - 거절(ERROR 프레임 · 1008) 뒤와 다른 탭이 토큰을 바꾼 뒤에는 mayRetry로 묻고 나서 연결한다. 서버는 거부할 때 ERROR 프레임을 보내고 닫아 닫힘 코드가 1008이 아닐 수 있다
 * - 숨은 탭 · 오프라인에서는 다시 연결하지 않는다. 돌아오면 바로 연결한다
 * - 구독은 연결마다 새로 한다. onOpen이 준 session에 원하는 주소를 모두 주면 필요 없는 것을 먼저 풀고 없는 것만 구독한다
 *   (같은 주소를 두 번 구독하면 서버가 연결 전체를 닫는다)
 */
import { Client, type StompSubscription } from '@stomp/stompjs';
import { CHAT, REALTIME, reconnectDelay } from '@/domain/chatRules';
import { env } from '@/shared/config/env';
import { normalizeError } from './errors';
import { bearer } from './links';
import { IdentityError, sessionIdentity } from './sessionIdentity';

/** ok = 이어졌거나 끊긴 지 3초 안, lost = 3초가 넘게 끊김, offline = 기기가 오프라인 */
export type RealtimeLink = 'ok' | 'lost' | 'offline';

export type RealtimeSession = {
  /** 지금부터 이 주소들만 듣는다. 앞에 둔 주소부터 구독한다. 이미 끊긴 연결이면 아무것도 안 한다 */
  follow(destinations: readonly string[]): void;
};

export type RealtimeOptions = {
  /** 이 회원의 토큰으로만 연결한다 */
  writer: string;
  /** 연결됐다(처음 · 다시). 끊긴 동안의 소식은 오지 않으므로 구독한 뒤 새로 읽어야 한다 */
  onOpen(session: RealtimeSession): void;
  /** 이어져 있던 연결이 끊겼다 */
  onClose(): void;
  onEvent(destination: string, body: unknown): void;
  onLink(link: RealtimeLink): void;
  /** 다시 연결해도 되나. refused = 거절당했다, false면 다른 탭이 토큰을 바꿨다. false를 주면 그친다. 묻지 못했으면 reject — 다음 차례에 다시 묻는다 */
  mayRetry(refused: boolean): Promise<boolean>;
};

export type Realtime = {
  start(): void;
  /** 구독을 모두 풀고 끊는다. 다시 start할 수 있다 */
  stop(): void;
  isOpen(): boolean;
  /** 간격을 기다리지 않고 바로 연결한다. 연결됐는지 돌려준다 */
  reconnect(): Promise<boolean>;
};

/** 운영은 백엔드에 바로, 개발 서버 · 테스트는 GraphQL처럼 같은 출처의 프록시로 (mocks/bridge/backend.ts와 같은 갈림) */
const realtimeUrl = (): string => (import.meta.env.PROD ? `${env.bridgeOrigin}/ws` : new URL('/__backend/ws', location.origin).href).replace(/^http/, 'ws');

const POLICY_VIOLATION = 1008;
const isVisible = () => document.visibilityState === 'visible';
const isOnline = () => navigator.onLine !== false;

/** 연결 한 번. client가 없으면 아직 토큰을 확인하거나 물어보는 중이다 */
type Attempt = { client: Client | null; open: boolean; subscriptions: Map<string, StompSubscription>; heardAt: number; timer: ReturnType<typeof setTimeout> | undefined };

export function createRealtime(o: RealtimeOptions): Realtime {
  let running = false;
  let current: Attempt | null = null;
  let attempts = 0;
  /** 앞 연결이 거절당했다 */
  let refused = false;
  let downSince: number | null = null;
  let link: RealtimeLink = 'ok';
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  let waiting: ((opened: boolean) => void)[] = [];

  const answerWaiting = (opened: boolean) => {
    const all = waiting;
    waiting = [];
    for (const fn of all) fn(opened);
  };

  const showLink = () => {
    let next: RealtimeLink = 'ok';
    if (running && !current?.open) {
      if (!isOnline()) next = 'offline';
      else if (downSince !== null && Date.now() - downSince >= CHAT.lostNoticeMs) next = 'lost';
    }
    if (next === link) return;
    link = next;
    o.onLink(next);
  };

  const markDown = () => {
    // 숨은 탭에서는 다시 연결하지 않으므로 끊긴 시간을 세지 않는다. 돌아온 때부터 센다
    if (downSince === null && isVisible()) {
      downSince = Date.now();
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(showLink, CHAT.lostNoticeMs);
    }
    showLink();
  };
  const markUp = () => {
    downSince = null;
    clearTimeout(noticeTimer);
    showLink();
  };

  /** 이 연결을 끝낸다. 닫힘을 기다리지 않는다 — 조용히 끊긴 연결은 close에 답하지 않는다 */
  const drop = (mine: Attempt) => {
    if (current === mine) current = null;
    clearTimeout(mine.timer);
    void mine.client?.deactivate({ force: true });
    if (mine.open) {
      mine.open = false;
      o.onClose();
    }
  };

  const schedule = () => {
    clearTimeout(retryTimer);
    if (!running || current || !isVisible() || !isOnline()) return;
    retryTimer = setTimeout(() => void connect(), reconnectDelay(attempts));
    attempts += 1;
  };

  const fail = (mine: Attempt) => {
    if (current !== mine) return;
    drop(mine);
    markDown();
    answerWaiting(false);
    schedule();
  };

  const halt = () => {
    running = false;
    clearTimeout(retryTimer);
    if (current) drop(current);
    markUp();
    answerWaiting(false);
  };

  const sessionOf = (mine: Attempt): RealtimeSession => ({
    follow(destinations) {
      const { client, subscriptions } = mine;
      if (current !== mine || !mine.open || !client) return;
      const wanted = new Set(destinations);
      for (const [destination, subscription] of subscriptions) {
        if (wanted.has(destination)) continue;
        subscriptions.delete(destination);
        subscription.unsubscribe();
      }
      for (const destination of wanted) {
        if (subscriptions.has(destination)) continue;
        subscriptions.set(
          destination,
          client.subscribe(destination, (frame) => {
            mine.heardAt = Date.now();
            if (current !== mine || !subscriptions.has(destination)) return;
            let body: unknown;
            try {
              body = JSON.parse(frame.body);
            } catch {
              return;
            }
            o.onEvent(destination, body);
          }),
        );
      }
    },
  });

  const open = (mine: Attempt, token: string) => {
    const opened = () => {
      if (current !== mine) return;
      clearTimeout(mine.timer);
      mine.open = true;
      mine.heardAt = Date.now();
      mine.timer = setTimeout(() => {
        attempts = 0;
      }, REALTIME.stableMs);
      markUp();
      o.onOpen(sessionOf(mine));
      answerWaiting(true);
    };
    mine.client = new Client({
      brokerURL: realtimeUrl(),
      connectHeaders: { Authorization: bearer(token) },
      reconnectDelay: 0,
      heartbeatIncoming: REALTIME.heartbeatIncomingMs,
      heartbeatOutgoing: REALTIME.heartbeatOutgoingMs,
      heartbeatToleranceMultiplier: REALTIME.heartbeatMisses,
      discardWebsocketOnCommFailure: true,
      onConnect: opened,
      onHeartbeatReceived: () => {
        mine.heardAt = Date.now();
      },
      onStompError: () => {
        if (current !== mine) return;
        refused = true;
        fail(mine);
      },
      onWebSocketClose: (e: { code?: number }) => {
        if (current !== mine) return;
        if (e.code === POLICY_VIOLATION) refused = true;
        fail(mine);
      },
    });
    mine.client.activate();
  };

  const connect = async (): Promise<void> => {
    clearTimeout(retryTimer);
    if (!running || current) return;
    const mine: Attempt = { client: null, open: false, subscriptions: new Map(), heardAt: 0, timer: undefined };
    current = mine;
    try {
      if (refused || sessionIdentity.isStale()) {
        const again = await o.mayRetry(refused);
        if (current !== mine) return;
        if (!again) return halt();
        refused = false;
      }
      const token = await sessionIdentity.tokenForRequest(o.writer);
      if (current !== mine) return;
      if (!token) throw new IdentityError('UNAUTHENTICATED');
      mine.timer = setTimeout(() => fail(mine), REALTIME.connectTimeoutMs);
      open(mine, token);
    } catch (err) {
      if (current !== mine) return;
      const { category } = normalizeError(err);
      // 로그인이 풀림 · 정지 · 다른 회원 — 화면을 어떻게 할지는 세션이 정한다
      if (category === 'auth' || category === 'status') halt();
      else fail(mine);
    }
  };

  const connectNow = () => {
    attempts = 0;
    void connect();
  };

  const onVisibility = () => {
    if (!isVisible()) {
      clearTimeout(retryTimer);
      if (link !== 'lost') {
        clearTimeout(noticeTimer);
        downSince = null;
      }
      return;
    }
    // 절전에서 깨어났다 — 라이브러리의 다음 검사를 기다리지 않는다
    const limit = REALTIME.heartbeatIncomingMs * REALTIME.heartbeatMisses;
    if (current?.open && Date.now() - current.heardAt > limit) drop(current);
    if (current?.open) return;
    markDown();
    connectNow();
  };
  const onOffline = () => {
    clearTimeout(retryTimer);
    if (current) drop(current);
    markDown();
    answerWaiting(false);
  };
  const onOnline = () => {
    showLink();
    if (isVisible()) connectNow();
  };

  const listen = (method: 'addEventListener' | 'removeEventListener') => {
    document[method]('visibilitychange', onVisibility);
    window[method]('offline', onOffline);
    window[method]('online', onOnline);
  };

  return {
    start() {
      if (running) return;
      running = true;
      refused = false;
      listen('removeEventListener');
      listen('addEventListener');
      markDown();
      connectNow();
    },
    stop() {
      listen('removeEventListener');
      if (current?.open) sessionOf(current).follow([]);
      halt();
    },
    isOpen: () => current?.open === true,
    reconnect() {
      if (current?.open) return Promise.resolve(true);
      if (!running) return Promise.resolve(false);
      const result = new Promise<boolean>((resolve) => waiting.push(resolve));
      connectNow();
      return result;
    },
  };
}
