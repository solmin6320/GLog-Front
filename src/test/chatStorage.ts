/**
 * 채팅의 저장소(S3)를 흉내 낸다. 실제 S3는 부르지 않는다.
 *   const storage = installChatStorage(world);   // PUT을 받으면 world.stored에 넣어 그 첨부를 보낼 수 있게 한다
 *   storage.put = () => new HttpResponse(null, { status: 500 });  // 다음 PUT부터 이 답
 *   storage.get = …                                                 // 보는 주소(내려받기 전의 확인)의 답
 *   storage.hold();  storage.release();                            // PUT의 답을 붙잡아 '올리는 중'을 본다
 * jsdom에 없는 URL.createObjectURL도 채운다. previews = 아직 지우지 않은 미리보기 주소. 전역은 vi.unstubAllGlobals()로 되돌린다
 */
import { http, HttpResponse } from 'msw';
import { vi } from 'vitest';
import { CHAT_STORAGE, type ChatWorld } from './fixtures/chat';
import { server } from './server';

export const pickedFile = (name: string, { type = 'application/pdf', size = 3 }: { type?: string; size?: number } = {}): File => {
  const file = new File(['abc'], name, { type });
  Object.defineProperty(file, 'size', { value: size });
  return file;
};
export const photo = (name: string, size?: number) => pickedFile(name, { type: 'image/png', size });

export function installChatStorage(world?: ChatWorld) {
  let gate: Promise<void> | null = null;
  let open: () => void = () => undefined;
  const storage = {
    puts: [] as { id: string; headers: Record<string, string>; credentials: string }[],
    gets: [] as string[],
    /** 끊긴 요청의 id */
    aborted: [] as string[],
    previews: new Set<string>(),
    put: (): Response => new HttpResponse(null, { status: 200 }),
    get: (): Response => new HttpResponse('file', { status: 200 }),
    hold() {
      gate = new Promise((resolve) => (open = resolve));
    },
    release() {
      gate = null;
      open();
    },
  };
  server.use(
    http.put(`${CHAT_STORAGE}/*`, async ({ request }) => {
      const id = new URL(request.url).pathname.split('/').pop()!;
      storage.puts.push({ id, headers: Object.fromEntries(request.headers), credentials: request.credentials });
      request.signal.addEventListener('abort', () => storage.aborted.push(id));
      await gate;
      const answer = storage.put();
      if (answer.ok || answer.status === 412) world?.stored.add(id);
      return answer;
    }),
    http.get(`${CHAT_STORAGE}/*`, ({ request }) => {
      storage.gets.push(request.url);
      return storage.get();
    }),
  );
  let serial = 0;
  const create = () => {
    serial += 1;
    storage.previews.add(`blob:preview/${serial}`);
    return `blob:preview/${serial}`;
  };
  vi.stubGlobal('URL', Object.assign(class extends URL {}, { createObjectURL: create, revokeObjectURL: (url: string) => void storage.previews.delete(url) }));
  return storage;
}
