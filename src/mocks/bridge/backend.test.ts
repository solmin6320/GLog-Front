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

  describe('HTTP 429 — 운영 앞단(Caddy) IP 빈도 제한 (흐름문구 35-8 R3 · 35-1 (3), 백엔드 #124)', () => {
    it('429(빈 본문) → RATE_LIMITED 오류, 남은 초 없음 — 서버 오류로 바뀌지 않는다', async () => {
      server.use(http.post(URL_PATTERN, () => new HttpResponse(null, { status: 429 })));
      const r = await callBackend('{ me { id } }', {}, null);
      expect(r.data).toBeNull();
      expect(r.errors?.[0]?.extensions).toEqual({ code: 'RATE_LIMITED', classification: 'BAD_REQUEST' });
      expect(normalizeError(r.errors?.[0])).toEqual({ code: 'RATE_LIMITED', category: 'conflict' });
    });

    it('429(HTML 본문)도 같다', async () => {
      server.use(http.post(URL_PATTERN, () => new HttpResponse('<html>429 Too Many Requests</html>', { status: 429, headers: { 'content-type': 'text/html' } })));
      const r = await callBackend('{ me { id } }', {}, null);
      expect(normalizeError(r.errors?.[0])).toEqual({ code: 'RATE_LIMITED', category: 'conflict' });
    });

    it('429 + GraphQL 오류 JSON(data 없음, #124 모양) → 그 오류를 그대로 · 남은 초를 싣는다', async () => {
      const errors = [{ message: '요청이 너무 잦아요.', extensions: { code: 'RATE_LIMITED', classification: 'BAD_REQUEST', retryAfterSeconds: 7 } }];
      server.use(http.post(URL_PATTERN, () => HttpResponse.json({ errors }, { status: 429 })));
      const r = await callBackend('{ me { id } }', {}, null);
      expect(r.data).toBeNull();
      expect(r.errors).toEqual(errors);
      expect(normalizeError(r.errors?.[0])).toEqual({ code: 'RATE_LIMITED', category: 'conflict', retryAfterSeconds: 7 });
    });

    /** 백엔드 #124 deploy/Caddyfile handle_errors 429 본문 그대로 — retryAfterSeconds는 Retry-After 헤더 값을 글자로 끼운다 */
    const caddy429 = (retryAfter: string) =>
      new HttpResponse(
        `{"errors":[{"message":"요청이 너무 잦아요. 잠시 뒤에 다시 시도해 주세요.","extensions":{"classification":"BAD_REQUEST","code":"RATE_LIMITED","retryAfterSeconds":${retryAfter}}}]}`,
        {
          status: 429,
          headers: {
            'content-type': 'application/json',
            'retry-after': retryAfter,
            'access-control-allow-origin': 'https://glog-front.vercel.app',
            vary: 'Origin',
          },
        },
      );

    it('#124 Caddy 429(Retry-After 헤더 + JSON 본문 + ACAO) → RATE_LIMITED · r = 본문 값, 헤더는 읽지 않는다', async () => {
      let sent: Headers | undefined;
      server.use(
        http.post(URL_PATTERN, ({ request }) => {
          sent = request.headers;
          return caddy429('42');
        }),
      );
      const r = await callBackend('{ me { id } }', {}, 'Bearer t');
      expect(r.data).toBeNull();
      expect(normalizeError(r.errors?.[0])).toEqual({ code: 'RATE_LIMITED', category: 'conflict', retryAfterSeconds: 42 });
      // 운영 CORS 허용 헤더는 Authorization · Content-Type뿐 — 그 밖의 헤더를 붙이면 preflight가 실패한다
      const names = [...(sent?.keys() ?? [])].filter((k) => !['accept', 'accept-encoding', 'accept-language', 'connection', 'content-length', 'host', 'origin', 'referer', 'sec-fetch-mode', 'user-agent'].includes(k));
      expect(names.sort()).toEqual(['authorization', 'content-type']);
    });

    it('#124 Caddy 429에 Retry-After가 비어 본문 JSON이 깨져도 RATE_LIMITED(r 없음) — 서버 오류가 아니다', async () => {
      server.use(http.post(URL_PATTERN, () => caddy429('')));
      const r = await callBackend('{ me { id } }', {}, null);
      expect(normalizeError(r.errors?.[0])).toEqual({ code: 'RATE_LIMITED', category: 'conflict' });
    });

    it('429인데 JSON에 오류 배열이 없으면 RATE_LIMITED로 바꾼다', async () => {
      server.use(http.post(URL_PATTERN, () => HttpResponse.json({ message: 'slow down' }, { status: 429 })));
      const r = await callBackend('{ me { id } }', {}, null);
      expect(r.errors?.[0]?.extensions?.code).toBe('RATE_LIMITED');
    });
  });
});
