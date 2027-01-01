/**
 * 저장소(S3)의 출처와, 올릴 때 지키는 것 (흐름문구 47-5 · 49-21). 팀 이미지(teamImageStorage.ts)와 채팅의 첨부(chatStorage.ts)가 함께 쓴다.
 * 서버가 준 주소라도 우리 저장소가 아니면 보내지도 열지도 않는다.
 */

/** vercel.json의 CSP connect-src와 같은 값이다 — 저장소가 바뀌면 함께 고친다 */
const STORAGE_ORIGIN = 'https://jandilog-chat-a5be93.s3.ap-northeast-2.amazonaws.com';

/** 올릴 자리 하나. requiredHeaders는 그대로 싣는다 */
export type StorageTarget = { uploadUrl: string; requiredHeaders: readonly { name: string; value: string }[] };

export function isStorageUrl(url: string): boolean {
  try {
    return new URL(url).origin === STORAGE_ORIGIN;
  } catch {
    return false;
  }
}

/** 412는 이 주소에 이미 올라간 것이다(If-None-Match) — 올린 것으로 보고 이어 간다 */
export const isStored = (status: number): boolean => (status >= 200 && status < 300) || status === 412;
