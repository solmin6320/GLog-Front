/**
 * 채팅의 사진과 파일을 저장소(S3)에 올리고, 내려받기 전에 주소가 살아 있는지 본다 (흐름문구 49-21 · 49-22).
 * - 로그인 토큰 · 쿠키를 넣지 않는다. 우리 서버로 가는 길(Apollo · 브리지 · rest.ts · tokenStore)을 import하지 않는다.
 * - 다시 보내지 않는다. 실패는 CHAT_ATTACHMENT_UPLOAD_FAILED, 기기가 오프라인이면 NETWORK.
 * - fetch는 올린 양을 알려 주지 않아 XMLHttpRequest를 쓴다. 넘겨주기(redirect)는 막지 못하지만 CSP connect-src가 다른 출처를 막는다.
 * 채팅 조각에만 들어가게 index.ts(배럴)로 내보내지 않는다.
 */
import { appError } from './errors';
import { isStorageUrl, isStored, type StorageTarget } from './storageOrigin';

/** 답이 이만큼 없으면 내려받지 못한 것으로 본다. 명세에 값이 없어 보내기(CHAT.sendTimeoutMs)와 같게 둔 처음 값이다 */
const READY_TIMEOUT_MS = 15_000;

/** 브라우저가 스스로 넣는 헤더. 직접 실으면 콘솔에 오류만 남는다 */
const SET_BY_BROWSER: ReadonlySet<string> = new Set(['content-length', 'host']);

export type PutOptions = { /** 0 ~ 100 */ onProgress(percent: number): void; signal: AbortSignal };

/** signal로 멈추면 AbortError를 던진다 */
export function putChatFile({ uploadUrl, requiredHeaders }: StorageTarget, file: Blob, { onProgress, signal }: PutOptions): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!isStorageUrl(uploadUrl)) return reject(appError('CHAT_ATTACHMENT_UPLOAD_FAILED'));
    const stopped = () => reject(new DOMException('올리기를 멈췄다', 'AbortError'));
    if (signal.aborted) return stopped();
    const xhr = new XMLHttpRequest();
    const stop = () => {
      stopped();
      xhr.abort();
    };
    const failed = () => reject(appError(navigator.onLine === false ? 'NETWORK' : 'CHAT_ATTACHMENT_UPLOAD_FAILED'));
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress(Math.floor((e.loaded / e.total) * 100));
    };
    xhr.onload = () => (isStored(xhr.status) ? resolve() : failed());
    xhr.onerror = failed;
    // 우리가 멈춘 것이 아니면 브라우저가 끊은 것이다 — Firefox는 내려받기를 열 때 나가 있던 요청을 끊는다
    xhr.onabort = failed;
    xhr.onloadend = () => signal.removeEventListener('abort', stop);
    signal.addEventListener('abort', stop);
    xhr.open('PUT', uploadUrl);
    for (const { name, value } of requiredHeaders) if (!SET_BY_BROWSER.has(name.toLowerCase())) xhr.setRequestHeader(name, value);
    xhr.send(file);
  });
}

/**
 * 이 주소를 열면 내려받아지나. 답의 상태만 보고 본문은 받지 않고 끊는다.
 * 보는 주소는 GET으로 서명돼 있어 HEAD로 물으면 거절된다
 */
export async function isFileReady(url: string): Promise<boolean> {
  if (!isStorageUrl(url)) return false;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), READY_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: stop.signal, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'manual' });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    stop.abort();
  }
}
