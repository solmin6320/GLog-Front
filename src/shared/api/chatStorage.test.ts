import { HttpResponse } from 'msw';
import { installChatStorage, pickedFile } from '@/test/chatStorage';
import { CHAT_STORAGE } from '@/test/fixtures/chat';
import { isFileReady, putChatFile } from './chatStorage';
import { tokenStore } from './tokenStore';

const file = pickedFile('a.pdf');
const target = (uploadUrl = `${CHAT_STORAGE}/chat/1?X-Amz-Signature=s`) => ({
  uploadUrl,
  requiredHeaders: [
    { name: 'content-length', value: '3' },
    { name: 'content-type', value: 'application/octet-stream' },
    { name: 'if-none-match', value: '*' },
  ],
});
const put = (t = target(), signal = new AbortController().signal) => putChatFile(t, file, { signal, onProgress: () => undefined });

type FakeXhr = { upload: { onprogress?: (e: ProgressEvent) => void }; status: number; onload?: () => void; onabort?: () => void };
/** 가짜 백엔드(msw)가 내지 못하는 이벤트를 낸다 */
const stubXhr = (onSend: (xhr: FakeXhr) => void) =>
  vi.stubGlobal(
    'XMLHttpRequest',
    class implements FakeXhr {
      upload = {};
      status = 200;
      open() {}
      setRequestHeader() {}
      send() {
        onSend(this);
      }
    },
  );

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('putChatFile', () => {
  it('받은 헤더만 실어 PUT한다. 로그인 토큰과 쿠키는 없다', async () => {
    tokenStore.set('test.member');
    const storage = installChatStorage();
    const header = vi.spyOn(XMLHttpRequest.prototype, 'setRequestHeader');
    await put();
    expect(storage.puts).toHaveLength(1);
    expect(storage.puts[0]!.headers).toMatchObject({ 'content-type': 'application/octet-stream', 'if-none-match': '*' });
    expect(storage.puts[0]!.headers).not.toHaveProperty('authorization');
    expect(header.mock.calls).toEqual([
      ['content-type', 'application/octet-stream'],
      ['if-none-match', '*'],
    ]);
    tokenStore.clear();
  });

  it('이미 올라간 것(412)은 올린 것이다', async () => {
    installChatStorage().put = () => new HttpResponse(null, { status: 412 });
    await expect(put()).resolves.toBeUndefined();
  });

  it('거절과 끊김은 올리지 못한 것이고, 오프라인이면 연결 오류다. 다시 보내지 않는다', async () => {
    const storage = installChatStorage();
    storage.put = () => new HttpResponse(null, { status: 403 });
    await expect(put()).rejects.toMatchObject({ code: 'CHAT_ATTACHMENT_UPLOAD_FAILED' });
    storage.put = () => HttpResponse.error();
    await expect(put()).rejects.toMatchObject({ code: 'CHAT_ATTACHMENT_UPLOAD_FAILED' });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await expect(put()).rejects.toMatchObject({ code: 'NETWORK' });
    expect(storage.puts).toHaveLength(3);
  });

  it('우리 저장소가 아니면 보내지 않는다', async () => {
    const send = vi.spyOn(XMLHttpRequest.prototype, 'send');
    for (const url of ['https://evil.example/chat/1', `${CHAT_STORAGE}.evil.example/1`, 'nope']) await expect(put(target(url))).rejects.toMatchObject({ code: 'CHAT_ATTACHMENT_UPLOAD_FAILED' });
    expect(send).not.toHaveBeenCalled();
  });

  it('멈추면 요청을 끊고 AbortError다. 이미 멈췄으면 보내지 않는다', async () => {
    const storage = installChatStorage();
    storage.hold();
    const abort = vi.spyOn(XMLHttpRequest.prototype, 'abort');
    const stop = new AbortController();
    const work = put(target(), stop.signal);
    await vi.waitFor(() => expect(storage.puts).toHaveLength(1));
    stop.abort();
    await expect(work).rejects.toMatchObject({ name: 'AbortError' });
    expect(abort).toHaveBeenCalledTimes(1);
    await expect(put(target(), stop.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(storage.puts).toHaveLength(1);
    storage.release();
  });

  it('올린 만큼을 백분율로 알린다', async () => {
    const seen: number[] = [];
    stubXhr((xhr) => {
      for (const loaded of [0, 1, 3]) xhr.upload.onprogress?.(new ProgressEvent('progress', { lengthComputable: true, loaded, total: 3 }));
      xhr.upload.onprogress?.(new ProgressEvent('progress', { lengthComputable: false, loaded: 9, total: 0 }));
      xhr.onload?.();
    });
    await putChatFile(target(), file, { signal: new AbortController().signal, onProgress: (n) => seen.push(n) });
    expect(seen).toEqual([0, 33, 100]);
  });

  it('브라우저가 스스로 끊은 것은 취소가 아니라 실패다', async () => {
    stubXhr((xhr) => xhr.onabort?.());
    await expect(put()).rejects.toMatchObject({ code: 'CHAT_ATTACHMENT_UPLOAD_FAILED' });
  });
});

describe('isFileReady', () => {
  const url = `${CHAT_STORAGE}/chat/1?X-Amz-Signature=s`;
  it('상태만 보고 본문은 끊는다. 토큰과 쿠키는 싣지 않는다', async () => {
    const storage = installChatStorage();
    const spy = vi.spyOn(globalThis, 'fetch');
    expect(await isFileReady(url)).toBe(true);
    const init = spy.mock.calls[0]![1]!;
    expect(init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'manual' });
    expect(init.headers).toBeUndefined();
    expect(init.signal?.aborted).toBe(true);
    storage.get = () => new HttpResponse('<Error>Request has expired</Error>', { status: 403 });
    expect(await isFileReady(url)).toBe(false);
    storage.get = () => HttpResponse.error();
    expect(await isFileReady(url)).toBe(false);
  });

  it('우리 저장소가 아니면 묻지도 않는다', async () => {
    const spy = vi.spyOn(globalThis, 'fetch');
    expect(await isFileReady('https://evil.example/a')).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });
});
