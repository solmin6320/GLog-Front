/**
 * 팀 이미지 올리기 테스트 도구 (TM-06). 실제 S3는 부르지 않는다.
 * - installImageCodec(): jsdom에 없는 그림 열기(createImageBitmap)와 canvas를 흉내 낸다. 전역은 vi.unstubAllGlobals()로 되돌린다
 * - installStorage(): 저장소 PUT을 받아 적고 정한 답을 준다
 */
import { http, HttpResponse } from 'msw';
import { vi } from 'vitest';
import { server } from './server';

export type ImageCodec = {
  /** 고른 그림의 크기 */
  size: { width: number; height: number };
  /** 만든 그림의 바이트 수. 없으면 1000 */
  bytes: Partial<Record<string, number>>;
  opens: boolean;
  encodes: boolean;
  drawn: unknown[][];
  closed: number;
};

export function installImageCodec(): ImageCodec {
  const codec: ImageCodec = { size: { width: 1600, height: 1200 }, bytes: {}, opens: true, encodes: true, drawn: [], closed: 0 };
  vi.stubGlobal('createImageBitmap', async () => {
    if (!codec.opens) throw new DOMException('The source image could not be decoded.', 'InvalidStateError');
    return { ...codec.size, close: () => void (codec.closed += 1) };
  });
  const context = {
    fillStyle: '',
    fillRect(...a: number[]) {
      codec.drawn.push(['fill', this.fillStyle, ...a]);
    },
    drawImage: (_bitmap: unknown, ...a: number[]) => void codec.drawn.push(['draw', ...a]),
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => context) as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done, type = 'image/png') =>
    done(codec.encodes ? new Blob([new Uint8Array(codec.bytes[type] ?? 1000)], { type }) : null),
  );
  return codec;
}

export const STORAGE = 'https://jandilog-chat-a5be93.s3.ap-northeast-2.amazonaws.com';
export type StoragePut = { url: string; headers: Record<string, string>; credentials: string };

/** answer를 바꾸면 다음 PUT부터 그 답이다 */
export function installStorage() {
  const storage = { puts: [] as StoragePut[], answer: (): Response | Promise<Response> => new HttpResponse(null, { status: 200 }) };
  server.use(
    http.all(`${STORAGE}/*`, ({ request }) => {
      storage.puts.push({ url: `${request.method} ${request.url}`, headers: Object.fromEntries(request.headers), credentials: request.credentials });
      return storage.answer();
    }),
  );
  return storage;
}
