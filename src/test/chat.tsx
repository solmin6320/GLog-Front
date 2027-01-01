/**
 * 채팅 데이터(features/chat)의 테스트 도구. 실제 세션 · 브리지 · STOMP를 타고 네트워크(가짜 백엔드 · 가짜 웹소켓)만 가짜다.
 * 시계는 모두 가짜다 — 기다릴 때는 grassLive의 settle · quiet · pass를 쓴다.
 */
import { StrictMode, useEffect, useState } from 'react';
import { act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { useTeamChat, type TeamChatView } from '@/features/chat';
import { useSession, useWriteField } from '@/session';
import { quiet, settle } from './grassLive';
import type { PersonaKey } from './personas';
import { renderWithProviders } from './render';
import { server } from './server';

type Where = { team?: string; channel?: string | null; thread?: string | null; message?: string | null; shown?: boolean };

export type ChatProbe = {
  /** 지금 화면이 받은 값 */
  view(): TeamChatView;
  /** 화면이 하는 일. act로 감싼다 */
  act(fn: (v: TeamChatView) => unknown): Promise<void>;
  /** 서버의 답까지 기다리는 일(수정 · 삭제 · 채널). 그 답을 돌려주거나 던진다 */
  run<T>(fn: (v: TeamChatView) => Promise<T>): Promise<T>;
  go(to: Where): Promise<void>;
  unmount(): void;
};

/** 채팅 화면 자리에 훅만 붙인다. StrictMode라 effect가 두 번 돈다 */
export function openChat(o: Where & { as?: PersonaKey } = {}): ChatProbe {
  let current: TeamChatView | null = null;
  let move: (to: Where) => void = () => undefined;
  function Screen({ team, channel, thread, message }: { team: string; channel: string | null; thread: string | null; message: string | null }) {
    const view = useTeamChat(team, channel, { thread, message });
    current = view;
    // 화면은 새로 읽은 목록에 자리를 잡은 뒤 맨 아래인지 알린다(MessageList). 여기서는 늘 맨 아래에 자리 잡은 것으로 한다
    const opened = view.channel?.stage === 'ready' && !view.channel.opening ? view.channel.id : null;
    const { setAtBottom, setThreadAtBottom } = view.actions;
    // 주소의 메시지로 열었으면 그 메시지가 가운데라 맨 아래가 아니다
    const inMiddle = view.channel?.go != null;
    useEffect(() => {
      if (opened) setAtBottom(!inMiddle);
    }, [opened, inMiddle, setAtBottom]);
    const replies = view.thread?.stage === 'ready' ? view.thread.id : null;
    useEffect(() => {
      if (replies) setThreadAtBottom(true);
    }, [replies, setThreadAtBottom]);
    // 채팅 입력칸은 '쓰는 화면'이다(49-11) — 화면의 useWriteGuard가 할 일
    useWriteField('text', view.composer.draft.text !== '' || view.composer.pending.length > 0 || view.replyComposer.draft.text !== '' || view.replyComposer.pending.length > 0);
    return null;
  }
  function Place() {
    const { viewer } = useSession();
    const [at, setAt] = useState({ team: o.team ?? '1', channel: o.channel === undefined ? '11' : o.channel, thread: o.thread ?? null, message: o.message ?? null, shown: true });
    move = (to) => setAt((now) => ({ ...now, ...to }));
    return viewer && at.shown ? <Screen team={at.team} channel={at.channel} thread={at.thread} message={at.message} /> : null;
  }
  const { unmount } = renderWithProviders(
    <StrictMode>
      <Place />
    </StrictMode>,
    { as: o.as ?? 'member', fakeTimers: true },
  );
  const view = () => {
    if (!current) throw new Error('chat is not on screen yet');
    return current;
  };
  return {
    view,
    async act(fn) {
      await act(async () => {
        await fn(view());
      });
    },
    async run<T>(fn: (v: TeamChatView) => Promise<T>) {
      let done: { ok: true; value: T } | { ok: false; error: unknown } | null = null;
      act(() => {
        fn(view()).then(
          (value) => (done = { ok: true, value }),
          (error: unknown) => (done = { ok: false, error }),
        );
      });
      await settle(() => {
        if (!done) throw new Error('no answer yet');
      });
      const result = done as unknown as { ok: true; value: T } | { ok: false; error: unknown };
      if (!result.ok) throw result.error;
      return result.value;
    },
    async go(to) {
      act(() => move(to));
      await quiet();
    },
    unmount,
  };
}

/** 열어서 대화까지 그려진 채팅 */
export async function openReady(o: Parameters<typeof openChat>[0] = {}): Promise<ChatProbe> {
  const chat = openChat(o);
  await settle(() => {
    const v = chat.view();
    if (v.stage !== 'ready' || (o.channel !== null && v.channel?.stage !== 'ready')) throw new Error(`not ready: ${v.stage} ${v.channel?.stage}`);
  });
  await quiet();
  return chat;
}

const textsOf = (items: TeamChatView['timeline']): string[] =>
  items.flatMap((i) => (i.kind === 'message' ? [i.message.content] : i.kind === 'pending' ? [`(${i.pending.content})`] : i.kind === 'unread' ? ['---'] : []));
export const texts = (v: TeamChatView): string[] => textsOf(v.timeline);
/** 답글 칸의 줄. 원래 메시지는 없다 */
export const replyTexts = (v: TeamChatView): string[] => textsOf(v.replies);

/** times번째까지 이 필드를 부르는 요청에 백엔드 대신 이 답을 준다. 'network' = 연결 끊김 */
export function breakRequests(field: string, answer: 'network' | number, times = Infinity): () => number {
  let hit = 0;
  server.use(
    http.post('*/__backend/graphql', async ({ request }) => {
      const { query } = (await request.clone().json()) as { query: string };
      if (!query.includes(field) || hit >= times) return undefined;
      hit += 1;
      return answer === 'network' ? HttpResponse.error() : new HttpResponse('<html>bad gateway</html>', { status: answer });
    }),
  );
  return () => hit;
}
