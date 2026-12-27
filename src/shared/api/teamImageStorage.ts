/**
 * 팀 이미지를 저장소(S3)에 올린다 (TM-06, 흐름문구 47-1 · 47-5). S3로 보내는 곳은 이 파일 하나다.
 * - 서버가 준 주소라도 우리 저장소의 출처가 아니면 보내지 않는다.
 * - 로그인 토큰 · 쿠키 · 보던 주소를 넣지 않는다: 헤더는 받은 requiredHeaders뿐, credentials 'omit', referrerPolicy 'no-referrer'.
 *   우리 서버로 가는 길(Apollo · 브리지 · rest.ts · tokenStore)을 import하지 않는다.
 * - 412는 이 주소에 이미 올라간 것이다(If-None-Match) — 올린 것으로 보고 이어 간다.
 * - 다시 보내지 않는다. 실패는 TEAM_IMAGE_UPLOAD_FAILED, 기기가 오프라인이면 NETWORK.
 * 첫 화면 묶음에 들어가지 않게 index.ts(배럴)로 내보내지 않는다.
 */
import { appError } from './errors';

/** vercel.json의 CSP connect-src와 같은 값이다 — 저장소가 바뀌면 함께 고친다 */
const STORAGE_ORIGIN = 'https://jandilog-chat-a5be93.s3.ap-northeast-2.amazonaws.com';

export type TeamImageTarget = { uploadUrl: string; requiredHeaders: readonly { name: string; value: string }[] };

function isStorageUrl(url: string): boolean {
  try {
    return new URL(url).origin === STORAGE_ORIGIN;
  } catch {
    return false;
  }
}

export async function putTeamImage({ uploadUrl, requiredHeaders }: TeamImageTarget, image: Blob): Promise<void> {
  if (!isStorageUrl(uploadUrl)) throw appError('TEAM_IMAGE_UPLOAD_FAILED');
  let res: Response;
  try {
    res = await fetch(uploadUrl, {
      method: 'PUT',
      headers: requiredHeaders.map(({ name, value }): [string, string] => [name, value]),
      body: image,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'manual',
    });
  } catch {
    throw appError(navigator.onLine === false ? 'NETWORK' : 'TEAM_IMAGE_UPLOAD_FAILED');
  }
  if (!res.ok && res.status !== 412) throw appError('TEAM_IMAGE_UPLOAD_FAILED');
}
