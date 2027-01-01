/**
 * 화면 읽기에 알리는 문장 하나 (흐름문구 49-14). 메시지 목록에는 aria-live를 걸지 않고 이 자리만 읽는다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { isMine, type ChatMessage, type PendingMessage } from '@/domain/chatMessages';
import { CHAT } from '@/domain/chatRules';
import { spokenFiles } from '@/domain/chatFiles';
import { CHAT_FILE_MSG, CHAT_MSG, MSG } from '@/domain/messages';
import type { TeamChatView } from './hooks';
import { nameOf } from './names';
import type { MoreState } from './thread';
import type { AttachedFile } from './uploads';

/** 이 시간 안에 이만큼 오면 하나씩 읽지 않고 수만 읽는다 */
const BURST_MS = 3_000;
const BURST = 3;

/** id = 같은 문장이 이어져도 다시 읽히게 하는 열쇠 */
export type Spoken = { id: number; text: string };

type Say = (text: string) => void;
const NO_MESSAGES: readonly ChatMessage[] = [];

/** 목록 하나 — 대화와 답글이 같다. id가 null이면 쉰다. quiet = 다른 칸에 덮여 있어 새 메시지를 읽지 않는다 */
function useListAnnouncer(
  say: Say,
  me: string,
  { id, messages, opening, cut, older, pending, olderText, quiet }: { id: string | null; messages: readonly ChatMessage[]; opening: boolean; /** 아래가 끊어져 있다 — 이어 읽은 것은 새로 온 메시지가 아니다 */ cut: boolean; older: MoreState; pending: readonly PendingMessage[]; olderText: (n: number) => string; quiet: boolean },
) {
  /* 새 메시지 */
  const newest = useRef<{ channel: string; id: string; cut: boolean } | null>(null);
  const burst = useRef<{ count: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  useEffect(() => () => clearTimeout(burst.current?.timer), []);
  useEffect(() => {
    if (!id) {
      newest.current = null;
      return;
    }
    const last = messages[messages.length - 1]?.id ?? '';
    const before = newest.current;
    newest.current = { channel: id, id: last, cut };
    if (!before || before.cut || before.channel !== id || opening || quiet || document.visibilityState !== 'visible') return;
    const arrived = messages.filter((m) => m.id > before.id && !m.deleted && !isMine(m, me));
    if (!arrived.length) return;
    const now = burst.current;
    if (!now) {
      const timer = setTimeout(() => {
        const count = burst.current?.count ?? 0;
        burst.current = null;
        if (count >= BURST) say(`새 메시지 ${count}개`);
      }, BURST_MS);
      burst.current = { count: arrived.length, timer };
    } else now.count += arrived.length;
    // 셋째부터는 3초가 지난 뒤에 수를 한 번 읽는다
    if (burst.current!.count < BURST) say(arrived.map((m) => `${nameOf(m)}: ${[Array.from(m.content).slice(0, CHAT.spokenMax).join(''), spokenFiles(m.attachments)].filter(Boolean).join(' ')}`).join(' '));
  }, [id, messages, opening, cut, quiet, me, say]);

  /* 내가 보냄 — 흐린 줄이 메시지로 바뀌었을 때 */
  const waiting = useRef<{ channel: string | null; ids: readonly string[] }>({ channel: null, ids: [] });
  useEffect(() => {
    const before = waiting.current;
    waiting.current = { channel: id, ids: pending.map((p) => p.clientId) };
    if (!id || before.channel !== id) return;
    const gone = before.ids.filter((c) => !waiting.current.ids.includes(c));
    if (gone.some((c) => messages.some((m) => m.clientId === c && isMine(m, me)))) say('보냈어요.');
  }, [id, pending, messages, me, say]);

  /* 옛 메시지 */
  const first = useRef<{ channel: string; id: string; loading: boolean } | null>(null);
  useEffect(() => {
    const before = first.current;
    const now = messages[0]?.id;
    first.current = id && now ? { channel: id, id: now, loading: older === 'loading' } : null;
    if (!before?.loading || before.channel !== id || older === 'loading' || older === 'failed') return;
    const count = messages.findIndex((m) => m.id === before.id);
    if (count > 0) say(olderText(count));
  }, [id, messages, older, olderText, say]);
}

/** 올리기가 끝남 · 실패 (49-22). 다른 입력칸에 있던 것은 떠난 사이의 일이라 읽지 않는다 */
function useUploadAnnouncer(say: Say, files: readonly AttachedFile[]) {
  const before = useRef<ReadonlyMap<string, AttachedFile['state']>>(new Map());
  useEffect(() => {
    const old = before.current;
    before.current = new Map(files.map((f) => [f.key, f.state]));
    const ended = files.filter((f) => old.has(f.key) && old.get(f.key) !== f.state && (f.state === 'done' || f.state === 'failed'));
    if (ended.length) say(ended.map((f) => (f.state === 'done' ? CHAT_FILE_MSG.saidDone : CHAT_FILE_MSG.saidFailed)(f.name)).join(' '));
  }, [files, say]);
}

const olderMessages = (n: number) => `이전 메시지 ${n}개를 불러왔어요.`;
const olderReplies = (n: number) => `이전 답글 ${n}개를 불러왔어요.`;

/** covered = 답글이 대화를 덮고 있다 */
export function useAnnouncer(view: TeamChatView, me: string, held: boolean, covered: boolean): Spoken {
  const [spoken, setSpoken] = useState<Spoken>({ id: 0, text: '' });
  const say = useCallback((text: string) => setSpoken((s) => ({ id: s.id + 1, text })), []);
  const { channel, thread, link } = view;
  useListAnnouncer(say, me, {
    id: channel?.stage === 'ready' ? channel.id : null,
    messages: channel?.messages ?? NO_MESSAGES,
    opening: channel?.opening ?? true,
    cut: channel?.newer !== 'end',
    older: channel?.older ?? 'end',
    pending: view.composer.pending,
    olderText: olderMessages,
    quiet: covered,
  });
  useListAnnouncer(say, me, {
    id: thread?.stage === 'ready' ? thread.id : null,
    messages: thread?.messages ?? NO_MESSAGES,
    opening: false,
    cut: thread?.newer !== 'end',
    older: thread?.older ?? 'end',
    pending: view.replyComposer.pending,
    olderText: olderReplies,
    quiet: false,
  });

  useUploadAnnouncer(say, view.composer.files);
  useUploadAnnouncer(say, view.replyComposer.files);

  /* 연결 */
  const linkBefore = useRef(link);
  useEffect(() => {
    const before = linkBefore.current;
    linkBefore.current = link;
    // 안내 상자가 떠서 끊은 것은 다시 연결된 것이 아니다
    if (before === link || held || document.visibilityState !== 'visible') return;
    say(link === 'lost' ? CHAT_MSG.lost : link === 'offline' ? MSG.network : CHAT_MSG.reconnected);
  }, [link, held, say]);

  return spoken;
}
