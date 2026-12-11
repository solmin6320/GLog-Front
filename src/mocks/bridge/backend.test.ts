/**
 * 브리지 백엔드 호출 — 운영 앞단(Caddy)의 본문 상한 413은 본문이 비어 JSON이 아니다(백엔드 답 K3).
 * 상태 코드만 보고 입력 검증 오류로 바꾼다(흐름문구 21-4 · 화면설계서 5-2-8 요청 크기).
 */
import { http, HttpResponse } from 'msw';
import { messageFor } from '@/domain/messages';
import { normalizeError } from '@/shared/api';
import { server } from '@/test/server';
import { callBackend } from './backend';

const URL_PATTERN = '*/__backend/graphql';

describe('callBackend', () => {
  it('413(빈 본문) → VALIDATION_FAILED 오류 — 화면은 "입력한 내용을 다시 확인해 주세요."', async () => {
    server.use(http.post(URL_PATTERN, () => new HttpResponse(null, { status: 413 })));
    const r = await callBackend('{ me { id } }', {}, null);
    expect(r.data).toBeNull();
    expect(r.errors?.[0]?.extensions).toEqual({ code: 'VALIDATION_FAILED', classification: 'BAD_REQUEST' });
    const e = normalizeError(r.errors?.[0]); // 화면 쪽은 이 오류 배열의 첫 extensions로 코드를 정한다
    expect(e.code).toBe('VALIDATION_FAILED');
    expect(messageFor(e)).toBe('입력한 내용을 다시 확인해 주세요.');
  });

  it('413(HTML 본문)도 같다', async () => {
    server.use(http.post(URL_PATTERN, () => new HttpResponse('<html>413 Request Entity Too Large</html>', { status: 413, headers: { 'content-type': 'text/html' } })));
    const r = await callBackend('{ me { id } }', {}, null);
    expect(r.errors?.[0]?.extensions?.code).toBe('VALIDATION_FAILED');
  });

  it('400 INVALID_INPUT(앱 본문 상한 · JSON errors)은 본문을 그대로 돌려준다', async () => {
    const errors = [{ message: 'bad', extensions: { code: 'INVALID_INPUT', classification: 'BAD_REQUEST' } }];
    server.use(http.post(URL_PATTERN, () => HttpResponse.json({ data: null, errors }, { status: 400 })));
    const r = await callBackend('{ me { id } }', {}, null);
    expect(r.errors).toEqual(errors);
  });
});
