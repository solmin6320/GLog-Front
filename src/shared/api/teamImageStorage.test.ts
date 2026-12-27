import { afterEach, describe, expect, it, vi } from 'vitest';
import { HttpResponse } from 'msw';
import { installStorage, STORAGE } from '@/test/teamImage';
import { putTeamImage } from './teamImageStorage';
import { tokenStore } from './tokenStore';

const image = new Blob(['x'], { type: 'image/png' });
const target = (uploadUrl = `${STORAGE}/team/1/a.png?X-Amz-Signature=s`) => ({
  uploadUrl,
  requiredHeaders: [
    { name: 'content-type', value: 'image/png' },
    { name: 'if-none-match', value: '*' },
  ],
});

describe('putTeamImage', () => {
  afterEach(() => vi.restoreAllMocks());

  it('받은 주소로 받은 헤더만 실어 PUT한다. 로그인 토큰 · 쿠키 · 보던 주소는 없다', async () => {
    tokenStore.set('test.member');
    const storage = installStorage();
    const spy = vi.spyOn(globalThis, 'fetch');
    await putTeamImage(target(), image);
    expect(storage.puts).toHaveLength(1);
    expect(storage.puts[0]).toMatchObject({ url: `PUT ${target().uploadUrl}`, credentials: 'omit' });
    expect(spy.mock.calls[0]?.[1]).toEqual({
      method: 'PUT',
      headers: [
        ['content-type', 'image/png'],
        ['if-none-match', '*'],
      ],
      body: image,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'manual',
    });
    expect(storage.puts[0]?.headers).not.toHaveProperty('authorization');
    expect(storage.puts[0]?.headers).not.toHaveProperty('cookie');
  });

  it.each([
    'https://evil.example/a.png',
    'http://jandilog-chat-a5be93.s3.ap-northeast-2.amazonaws.com/a.png',
    'https://jandilog-chat-a5be93.s3.ap-northeast-2.amazonaws.com.evil.example/a.png',
    'https://jandilog-chat-a5be93.s3.ap-northeast-2.amazonaws.com@evil.example/a.png',
    'https://other.s3.ap-northeast-2.amazonaws.com/a.png',
    '/a.png',
    '',
  ])('우리 저장소가 아닌 주소(%s)로는 보내지 않는다', async (url) => {
    const spy = vi.spyOn(globalThis, 'fetch');
    await expect(putTeamImage(target(url), image)).rejects.toMatchObject({ code: 'TEAM_IMAGE_UPLOAD_FAILED' });
    expect(spy).not.toHaveBeenCalled();
  });

  it('412는 이미 올라간 것이라 이어 간다', async () => {
    const storage = installStorage();
    storage.answer = () => new HttpResponse(null, { status: 412 });
    await expect(putTeamImage(target(), image)).resolves.toBeUndefined();
  });

  it.each([307, 400, 403, 500, 503])('%i → TEAM_IMAGE_UPLOAD_FAILED, 다시 보내지 않는다', async (status) => {
    const storage = installStorage();
    storage.answer = () => new HttpResponse(null, { status, headers: status === 307 ? { location: 'https://evil.example/' } : {} });
    await expect(putTeamImage(target(), image)).rejects.toMatchObject({ code: 'TEAM_IMAGE_UPLOAD_FAILED' });
    expect(storage.puts).toHaveLength(1);
  });

  it('연결 실패 → TEAM_IMAGE_UPLOAD_FAILED, 기기가 오프라인이면 NETWORK', async () => {
    const storage = installStorage();
    storage.answer = () => HttpResponse.error();
    await expect(putTeamImage(target(), image)).rejects.toMatchObject({ code: 'TEAM_IMAGE_UPLOAD_FAILED' });
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await expect(putTeamImage(target(), image)).rejects.toMatchObject({ code: 'NETWORK' });
  });
});
