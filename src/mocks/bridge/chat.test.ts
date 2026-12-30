/** 채팅 브리지 — 보내기의 '답을 못 받음'과 '거절당함'을 가르는 길 (흐름문구 49-8 · 49-13) */
import { http, HttpResponse } from 'msw';
import { backend, backendError } from '@/test/backend';
import { server } from '@/test/server';
import { BackendUnreachable } from './backend';
import { isBridged, runBridged } from './operations';

const AUTH = 'Bearer test.member';
const SEND = { channelId: '11', content: '안녕', clientId: 'k' };
const answer = (make: () => Response) => server.use(http.post('*/__backend/graphql', make));
const codeOf = async (op: string, vars: Record<string, unknown>) => {
  const r = (await runBridged(op, vars, AUTH)) as { errors?: { extensions?: { code?: string } }[] };
  return r.errors?.[0]?.extensions?.code;
};

describe('메시지 보내기', () => {
  it.each([
    ['HTML 502', () => new HttpResponse('<html></html>', { status: 502 })],
    ['GraphQL이 아닌 JSON 500', () => HttpResponse.json({ status: 500, error: 'Internal Server Error' }, { status: 500 })],
  ])('%s는 NO_ANSWER다', async (_n, make) => {
    answer(make);
    expect(await codeOf('ChatSendMessage', SEND)).toBe('NO_ANSWER');
  });

  it('연결 끊김은 네트워크 오류로 던진다', async () => {
    answer(() => HttpResponse.error());
    await expect(runBridged('ChatSendMessage', SEND, AUTH)).rejects.toBeInstanceOf(BackendUnreachable);
  });

  it('서버의 오류 코드와 413은 거절이다', async () => {
    backend.on('sendChatMessage', () => {
      throw backendError('INTERNAL_ERROR');
    });
    expect(await codeOf('ChatSendMessage', SEND)).toBe('INTERNAL_ERROR');
    answer(() => new HttpResponse(null, { status: 413 }));
    expect(await codeOf('ChatSendMessage', SEND)).toBe('VALIDATION_FAILED');
  });
});

it('팀마다 안 읽은 수를 한 요청으로 받는다', async () => {
  backend.on('myTeams', [{ id: '1', name: 'A팀', imageUrl: null, unreadChatCount: 3 }]);
  expect(await runBridged('ChatTeamUnreadQuery', {}, AUTH)).toEqual({ data: { myTeams: [{ __typename: 'Team', id: '1', name: 'A팀', imageUrl: null, unreadChatCount: 3 }] } });
  expect(backend.calls()).toHaveLength(1);
});

it('2 · 3단계 연산은 아직 등록하지 않았다', () => {
  for (const op of ['ChatThreadQuery', 'ChatSetMuted', 'ChatCreateAttachmentUpload']) expect(isBridged(op)).toBe(false);
});
