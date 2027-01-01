/**
 * 이 탭의 실시간 연결 하나를 사이트 전체가 함께 쓴다 (흐름문구 49-17).
 * - 세션이 켜고 끈다(enable · disable): 로그인했고 정지되지 않았고 물어도 되는 동안만. 켜져 있는 동안 늘 내 알림(/user/queue/notifications)을 듣는다
 * - 채팅은 자리(join)를 얻어 자기 주소를 더 듣는다. 자리는 혼자 쓰는 연결(realtime.ts)처럼 다룬다. 채팅을 떠나면 내 알림만 남는다
 * - STOMP 라이브러리(realtime.ts)는 여기서 나눠 받는다 — 첫 화면이 한가해지고 탭이 보일 때, 채팅을 열었으면 바로.
 *   그래서 이 파일은 어디서 가져다 써도 라이브러리가 딸려 오지 않는다
 * - 거절당했거나 다른 탭이 토큰을 바꿨으면 연결하기 전에 세션이 누구인지 묻는다(who). 저절로 하는 일이라 세션도 저절로 한 조회로 다룬다(43-14)
 */
import { REALTIME } from '@/domain/chatRules';
import { parseNotificationPush, type NotificationPush } from './notificationEvents';
import { sessionIdentity } from './sessionIdentity';
import type { Realtime, RealtimeLink, RealtimeOptions, RealtimeSession } from './realtime';

export const NOTIFICATION_QUEUE = '/user/queue/notifications';

/** 채팅이 연결에서 받는 것. mayRetry = 거절당한 뒤 아직 들어도 되는지 묻는다(teamChannels). false면 그 자리는 끝난다 */
export type RealtimeGuest = Pick<RealtimeOptions, 'onOpen' | 'onClose' | 'onEvent' | 'onLink'> & {
  mayRetry(): Promise<boolean>;
  /** 종으로 온 새 알림. 채팅의 주소로 온 소식이 아니다 */
  onNotification?(n: NotificationPush['notification'] & object): void;
};

/** 알림을 듣는 곳. onOpen = 연결됐다(처음 · 다시) — 끊긴 동안의 소식은 오지 않으므로 새로 읽는다 */
export type NotificationListener = { onPush(push: NotificationPush): void; onOpen(): void };

export type RealtimeHub = {
  /** 이 회원으로 연결한다. who = 이 회원이 맞고 쓸 수 있는지 묻는다. false면 그친다(세션이 화면을 정한다). 묻지 못했으면 reject */
  enable(writer: string, who: () => Promise<boolean>): void;
  disable(): void;
  isEnabled(): boolean;
  /**
   * 저절로 하는 읽기(종의 수 · 알림 목록)를 보내기 전에 묻는다. 다른 탭이 토큰을 바꿨으면 세션이 먼저 저절로 한 조회로 확인한다.
   * 그냥 보내면 회원이 한 일로 확인해, 짧은 입력칸에 쓰던 것을 두고 화면을 옮긴다(43-14 ①)
   */
  mayRead(): Promise<boolean>;
  join(guest: RealtimeGuest): Realtime;
  listen(l: NotificationListener): () => void;
};

type Seat = { guest: RealtimeGuest; topics: readonly string[] };

const isVisible = () => document.visibilityState === 'visible';

/** 첫 화면이 한가해질 때. 그 신호가 없는 브라우저(Safari)는 정한 시간 뒤 */
function whenIdle(fn: () => void): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(fn, { timeout: REALTIME.idleTimeoutMs });
    return () => window.cancelIdleCallback(id);
  }
  const id = setTimeout(fn, REALTIME.idleFallbackMs);
  return () => clearTimeout(id);
}

export function createRealtimeHub(): RealtimeHub {
  let owner: { writer: string; who: () => Promise<boolean> } | null = null;
  let line: Realtime | null = null;
  let session: RealtimeSession | null = null;
  let link: RealtimeLink = 'ok';
  let seat: Seat | null = null;
  let opening: Promise<void> | null = null;
  let cancelStart: () => void = () => undefined;
  const listeners = new Set<NotificationListener>();

  const showLink = (next: RealtimeLink) => {
    link = next;
    seat?.guest.onLink(next);
  };

  const follow = () => session?.follow([NOTIFICATION_QUEUE, ...(seat?.topics ?? [])]);

  /** 채팅에 연결을 건넨다. 자리를 떠났거나 다시 연결된 뒤에는 옛것으로 아무것도 못 한다 */
  const openFor = (mine: Seat) => {
    const opened = session;
    mine.topics = [];
    mine.guest.onOpen({
      follow(destinations) {
        if (seat !== mine || session !== opened) return;
        mine.topics = destinations;
        follow();
      },
    });
  };

  const optionsFor = (mine: NonNullable<typeof owner>): RealtimeOptions => ({
    writer: mine.writer,
    onOpen(opened) {
      session = opened;
      // 라이브러리를 받지 못해 알린 끊김은 연결(realtime.ts)이 모른다
      if (link !== 'ok') showLink('ok');
      if (seat) seat.topics = [];
      follow();
      for (const l of [...listeners]) l.onOpen();
      if (seat) openFor(seat);
    },
    onClose() {
      session = null;
      seat?.guest.onClose();
    },
    onEvent(destination, body) {
      if (destination !== NOTIFICATION_QUEUE) return seat?.guest.onEvent(destination, body);
      const push = parseNotificationPush(body);
      if (!push) return;
      for (const l of [...listeners]) l.onPush(push);
      if (push.notification) seat?.guest.onNotification?.(push.notification);
    },
    onLink: showLink,
    async mayRetry(refused) {
      if (!(await mine.who())) return false;
      // 채팅을 더 들을 수 없어도(팀을 떠남) 내 알림은 계속 듣는다 — 자리는 채팅이 스스로 비운다
      const asked = seat;
      if (refused && asked && !(await asked.guest.mayRetry()) && seat === asked) leave(asked);
      return true;
    },
  });

  /** 라이브러리를 받아 연결한다. 이미 있으면 아무것도 안 한다 */
  const connect = (): Promise<void> => {
    cancelStart();
    const mine = owner;
    if (!mine || line) return Promise.resolve();
    opening ??= import('./realtime')
      .then(({ createRealtime }) => {
        if (owner !== mine || line) return;
        line = createRealtime(optionsFor(mine));
        line.start();
      })
      .catch(() => {
        // 라이브러리를 받지 못했다(오프라인 · 그새 새로 배포됨)
        if (owner !== mine) return;
        showLink('lost');
        const timer = setTimeout(() => void connect(), REALTIME.retryMaxMs);
        cancelStart = () => clearTimeout(timer);
      })
      .finally(() => {
        opening = null;
        // 받는 사이 회원이 바뀌었다
        if (owner && owner !== mine) startLater();
      });
    return opening;
  };

  /** 급하지 않은 시작 — 채팅이 열려 있으면 바로, 아니면 탭이 보이고 첫 화면이 한가해질 때 */
  const startLater = () => {
    cancelStart();
    if (seat) return void connect();
    let cancelIdle: () => void = () => undefined;
    const look = () => {
      if (!isVisible()) return;
      document.removeEventListener('visibilitychange', look);
      cancelIdle = whenIdle(() => void connect());
    };
    document.addEventListener('visibilitychange', look);
    cancelStart = () => {
      document.removeEventListener('visibilitychange', look);
      cancelIdle();
    };
    look();
  };

  const leave = (mine: Seat) => {
    if (seat !== mine) return;
    seat = null;
    if (!session) return;
    follow();
    mine.guest.onClose();
  };

  return {
    enable(writer, who) {
      owner = { writer, who };
      startLater();
    },
    disable() {
      cancelStart();
      owner = null;
      const old = line;
      line = null;
      // 듣던 것을 모두 풀고 끊는다. 이어져 있었으면 onClose가 온다
      old?.stop();
      session = null;
      if (link !== 'ok') showLink('ok');
    },
    isEnabled: () => owner !== null,
    async mayRead() {
      if (!sessionIdentity.isStale()) return true;
      const mine = owner;
      // 묻지 못했으면 읽지도 않는다
      return mine !== null && (await mine.who().catch(() => false)) && owner === mine;
    },
    join(guest) {
      const mine: Seat = { guest, topics: [] };
      return {
        start() {
          if (seat === mine) return;
          if (seat) leave(seat);
          seat = mine;
          if (session) return openFor(mine);
          if (link !== 'ok') guest.onLink(link);
          // 다시 연결할 차례를 기다리는 중이면 기다리지 않는다
          if (line) void line.reconnect();
          else void connect();
        },
        stop: () => leave(mine),
        isOpen: () => seat === mine && session !== null,
        async reconnect() {
          if (seat !== mine) return false;
          await connect();
          return (await line?.reconnect()) ?? false;
        },
      };
    },
    listen(l) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
}

/** 이 탭의 연결. 켜고 끄는 일은 세션(SessionProvider)만 한다 */
export const realtimeHub = createRealtimeHub();
