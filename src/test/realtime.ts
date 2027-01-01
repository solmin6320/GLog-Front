/**
 * 가짜 실시간 서버 — 브라우저의 WebSocket 자리만 바꾸고 shared/api/realtime.ts와 STOMP 라이브러리는 진짜를 쓴다.
 * 백엔드(config/ChatWebSocketConfig)처럼 군다: CONNECT에 토큰이 있어야 하고, 20초마다 하트비트를 보내고,
 * 같은 주소를 두 번 구독하면 ERROR를 보내고 닫는다. 타이머를 쓰므로 가짜 시계와 함께 쓴다.
 *
 *   beforeEach(() => realtime.install());
 *   realtime.emit('/topic/channels/11', { type: 'MESSAGE_CREATED', … });
 *   realtime.drop();                     // 끊긴다(1006)
 *   realtime.answer = 'dead';            // 다음 연결부터 붙지 않는다
 */
import { act } from '@testing-library/react';
import { vi } from 'vitest';
import { personaByToken } from './personas';

/** accept = 받는다, dead = 열리지 못하고 닫힌다, silent = 아무 답이 없다, refuse = CONNECT를 ERROR로 거부한다 */
export type ConnectAnswer = 'accept' | 'dead' | 'silent' | 'refuse';

const HEARTBEAT_MS = 20_000;
const NUL = String.fromCharCode(0);

type Frame = { command: string; headers: Record<string, string> };

function parseFrame(raw: string): Frame {
  const [command = '', ...lines] = raw.split('\n\n')[0]!.split('\n');
  return { command, headers: Object.fromEntries(lines.map((l) => [l.slice(0, l.indexOf(':')), l.slice(l.indexOf(':') + 1)])) };
}

let sockets: FakeSocket[] = [];

class FakeSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  readyState = 0;
  protocol = 'v12.stomp';
  binaryType = 'blob';
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: ((e: { code: number; reason: string; wasClean: boolean }) => void) | null = null;
  onerror: (() => void) | null = null;
  readonly url: string;
  /** 구독 id → 주소 */
  readonly topics = new Map<string, string>();
  /** CONNECT에 실린 토큰의 회원 */
  memberId: string | null = null;
  private heartbeat: ReturnType<typeof setInterval> | undefined;

  constructor(url: string) {
    this.url = url;
    sockets.push(this);
    realtime.log.push('OPEN');
    setTimeout(() => {
      if (this.readyState !== 0) return;
      if (realtime.answer === 'dead') return this.shut(1006);
      this.readyState = 1;
      this.onopen?.();
    }, 0);
  }

  send(raw: string) {
    if (this.readyState !== 1) return;
    const { command, headers } = parseFrame(raw);
    if (command === 'CONNECT' || command === 'STOMP') {
      realtime.tokens.push(headers.Authorization ?? null);
      realtime.log.push('CONNECT');
      if (realtime.answer === 'silent') return;
      if (realtime.answer === 'refuse' || !headers.Authorization) return this.refuse();
      this.memberId = personaByToken(headers.Authorization)?.id ?? null;
      this.frame('CONNECTED\nversion:1.2\nheart-beat:10000,0\n\n');
      this.heartbeat = setInterval(() => {
        if (realtime.heartbeats) this.push('\n');
      }, HEARTBEAT_MS);
    }
    if (command === 'SUBSCRIBE') {
      const destination = headers.destination!;
      realtime.log.push(`SUBSCRIBE ${destination}`);
      if ([...this.topics.values()].includes(destination) || realtime.forbidden(destination)) return this.refuse();
      this.topics.set(headers.id!, destination);
    }
    if (command === 'UNSUBSCRIBE') {
      realtime.log.push(`UNSUBSCRIBE ${this.topics.get(headers.id!)}`);
      this.topics.delete(headers.id!);
    }
  }

  close() {
    this.shut(1000);
  }

  /** 서버가 거부할 때 — ERROR 프레임을 보내고 닫는다. 닫힘 코드로는 까닭을 알 수 없다 */
  private refuse() {
    this.frame('ERROR\nmessage:denied\n\n');
    this.shut(1002);
  }
  frame(text: string) {
    this.push(text + NUL);
  }
  private push(data: string) {
    if (this.readyState === 1) this.onmessage?.({ data });
  }
  shut(code: number) {
    if (this.readyState === 3) return;
    this.readyState = 3;
    clearInterval(this.heartbeat);
    this.topics.clear();
    realtime.log.push('CLOSE');
    this.onclose?.({ code, reason: '', wasClean: code === 1000 });
  }
}

const live = () => sockets.filter((s) => s.readyState === 1);

export const realtime = {
  answer: 'accept' as ConnectAnswer,
  /** false면 서버가 조용해진다 — 연결은 끊기지 않는다 */
  heartbeats: true,
  /** 구독을 거부할 주소 */
  forbidden: (_destination: string): boolean => false,
  /** 일어난 차례: OPEN · CONNECT · SUBSCRIBE 주소 · UNSUBSCRIBE 주소 · CLOSE */
  log: [] as string[],
  /** CONNECT에 실려 온 Authorization */
  tokens: [] as (string | null)[],

  /** beforeEach마다 — 가짜 WebSocket을 놓고 처음 상태로 */
  install() {
    sockets = [];
    Object.assign(realtime, { answer: 'accept', heartbeats: true, forbidden: () => false, log: [], tokens: [] });
    vi.stubGlobal('WebSocket', FakeSocket);
  },
  /** 연결을 시도한 수 */
  attempts: () => sockets.length,
  urls: () => sockets.map((s) => s.url),
  /** 지금 열려 있는 연결 수 */
  live: () => live().length,
  /** 지금 듣고 있는 주소 — 같은 주소가 두 번이면 두 번 나온다 */
  topics: () => live().flatMap((s) => [...s.topics.values()]),
  /** 소식 하나. 그 주소를 듣는 연결에만 간다. 받은 연결 수를 돌려준다 */
  emit(destination: string, body: unknown, to?: string): number {
    let heard = 0;
    act(() => {
      for (const s of live().filter((x) => to === undefined || x.memberId === to))
        for (const [id, topic] of s.topics) {
          if (topic !== destination) continue;
          heard += 1;
          s.frame(`MESSAGE\nsubscription:${id}\nmessage-id:${heard}\ndestination:${destination}\ncontent-type:application/json\n\n${JSON.stringify(body)}`);
        }
    });
    return heard;
  },
  /** 그 회원에게만 가는 알림 소식 (convertAndSendToUser) */
  emitTo: (memberId: string, body: unknown): number => realtime.emit('/user/queue/notifications', body, memberId),
  /** 열린 연결을 모두 끊는다 */
  drop(code = 1006) {
    act(() => {
      for (const s of live()) s.shut(code);
    });
  },
};
