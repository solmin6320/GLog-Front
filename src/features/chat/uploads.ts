/**
 * 사진과 파일을 차례로 하나씩 올린다 (흐름문구 49-21). 회원 하나에 줄 하나다 — 어느 채널에 붙였든 붙인 차례대로 올라간다.
 * 저절로 다시 올리지 않는다. 화면도 입력칸도 모른다: 바뀐 것은 changed로, 거절은 refused로 알린다(desk.ts).
 */
import type { PendingAttachment } from '@/domain/chatMessages';
import { appError, normalizeError, type AppError } from '@/shared/api/errors';
import type { PutOptions } from '@/shared/api/chatStorage';
import type { ChatApi, UploadTarget } from './api';

/** 붙인 것 하나에 보이는 것. name은 서버가 고친 이름을 받으면 그 이름이 된다 */
export type AttachedFile = PendingAttachment & { state: 'waiting' | 'uploading' | 'done' | 'failed'; /** 올리는 중일 때 0 ~ 100 */ percent: number };

export type Upload = {
  readonly channelId: string;
  readonly file: File;
  view: AttachedFile;
  /** 다 올라갔으면 있다. 보낼 때 이것을 준다 */
  attachmentId: string | null;
  /** 마지막으로 이것을 실어 보낸 메시지의 clientId */
  sentWith: string | null;
};

export type PutFile = (target: UploadTarget, file: Blob, o: PutOptions) => Promise<void>;

export type UploadHost = {
  createUpload: ChatApi['createUpload'];
  put: PutFile;
  changed(u: Upload): void;
  /** 서버가 이 파일을 받지 않았다. drop = 다시 해도 같은 답이라 붙인 것에서 뺀다 */
  refused(u: Upload, e: AppError, drop: boolean): void;
};

/** 그 파일 탓이다 — 다시 올려도 같은 답이다 */
const BAD_FILE: ReadonlySet<string> = new Set(['CHAT_ATTACHMENT_EXECUTABLE', 'VALIDATION_FAILED']);
/** 회원이나 저장소의 일이라 뒤의 것도 같은 답이다 */
const STOPS_ALL: ReadonlySet<string> = new Set([
  'RATE_LIMITED',
  'CHAT_ATTACHMENT_DAILY_LIMIT_EXCEEDED',
  'CHAT_ATTACHMENT_PENDING_LIMIT_EXCEEDED',
  'CHAT_ATTACHMENT_UNAVAILABLE',
  'UNAUTHENTICATED',
  'ACCOUNT_SUSPENDED',
]);
/** 그 채널에 쓸 수 없다 — 그 채널에 붙인 뒤의 것도 같은 답이다 */
const STOPS_CHANNEL: ReadonlySet<string> = new Set(['FORBIDDEN', 'NOT_FOUND']);

const untilStopped = <T>(work: Promise<T>, signal: AbortSignal): Promise<T> =>
  new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    work.then(resolve, reject);
  });

export type UploadQueue = ReturnType<typeof createUploadQueue>;

export function createUploadQueue(host: UploadHost) {
  let waiting: Upload[] = [];
  let running: { u: Upload; stop: AbortController } | null = null;

  const show = (u: Upload, patch: Partial<AttachedFile>) => {
    u.view = { ...u.view, ...patch };
    host.changed(u);
  };
  const fail = (u: Upload) => {
    u.attachmentId = null;
    show(u, { state: 'failed', percent: 0 });
  };
  const failWaiting = (which: (u: Upload) => boolean) => {
    const failed = waiting.filter(which);
    waiting = waiting.filter((u) => !which(u));
    failed.forEach(fail);
  };

  const refuse = (u: Upload, e: AppError) => {
    const drop = BAD_FILE.has(e.code);
    if (!drop) fail(u);
    if (STOPS_ALL.has(e.code)) failWaiting(() => true);
    if (STOPS_CHANNEL.has(e.code)) failWaiting((x) => x.channelId === u.channelId);
    host.refused(u, e, drop);
  };

  const upload = async (u: Upload, signal: AbortSignal) => {
    let target: UploadTarget;
    try {
      target = await untilStopped(host.createUpload(u.channelId, u.file), signal);
    } catch (err) {
      if (!signal.aborted) refuse(u, normalizeError(err));
      return;
    }
    show(u, { name: target.name, kind: target.kind });
    try {
      await host.put(target, u.file, {
        signal,
        onProgress: (percent) => {
          if (!signal.aborted && percent !== u.view.percent) show(u, { percent });
        },
      });
    } catch {
      // 저장소에 올리지 못한 것은 말하지 않는다. 그것만 '올리지 못했어요.'
      if (!signal.aborted) fail(u);
      return;
    }
    if (signal.aborted) return;
    u.attachmentId = target.attachmentId;
    show(u, { state: 'done', percent: 100 });
  };

  const next = async (): Promise<void> => {
    if (running) return;
    const u = waiting.shift();
    if (!u) return;
    const mine = { u, stop: new AbortController() };
    running = mine;
    show(u, { state: 'uploading', percent: 0 });
    await upload(u, mine.stop.signal);
    if (running !== mine) return;
    running = null;
    void next();
  };

  const stopRunning = () => {
    const now = running;
    running = null;
    now?.stop.abort(appError('NETWORK'));
    return now?.u;
  };

  return {
    /** 줄 끝에 세운다. [다시 시도]도 이것이다 — 주소 받기부터 새로 한다 */
    add(u: Upload) {
      u.attachmentId = null;
      waiting.push(u);
      show(u, { state: 'waiting', percent: 0 });
      void next();
    },
    /** 줄에서 뺀다. 올리는 중이면 요청을 끊고 다음 것을 올린다 */
    cancel(u: Upload) {
      waiting = waiting.filter((x) => x !== u);
      if (running?.u !== u) return;
      stopRunning();
      void next();
    },
    /** 모두 멈춘다 — 멈춘 것은 '올리지 못했어요.'가 된다 */
    stopAll() {
      const u = stopRunning();
      if (u) fail(u);
      failWaiting(() => true);
    },
    /** 알리지 않고 끝낸다 */
    close() {
      waiting = [];
      stopRunning();
    },
  };
}
