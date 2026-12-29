/**
 * 화면 읽기에 알리는 문장 하나 (흐름문구 49-14). 메시지 목록에는 aria-live를 걸지 않고 이 자리만 읽는다.
 */
import { useEffect, useRef, useState } from 'react';
import { isMine } from '@/domain/chatMessages';
import { CHAT } from '@/domain/chatRules';
import { CHAT_MSG, MSG } from '@/domain/messages';
import type { TeamChatView } from './hooks';
import { nameOf } from './names';

/** 이 시간 안에 이만큼 오면 하나씩 읽지 않고 수만 읽는다 */
const BURST_MS = 3_000;
const BURST = 3;

/** id = 같은 문장이 이어져도 다시 읽히게 하는 열쇠 */
export type Spoken = { id: number; text: string };

export function useAnnouncer(view: TeamChatView, me: string, held: boolean): Spoken {
  const [spoken, setSpoken] = useState<Spoken>({ id: 0, text: '' });
  const say = (text: string) => setSpoken((s) => ({ id: s.id + 1, text }));
  const { channel, link, composer } = view;

  /* 새 메시지 */
  const newest = useRef<{ channel: string; id: string } | null>(null);
  const burst = useRef<{ count: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  useEffect(() => () => clearTimeout(burst.current?.timer), []);
  const id = channel?.stage === 'ready' ? channel.id : null;
  const messages = channel?.messages;
  const opening = channel?.opening ?? true;
  useEffect(() => {
    if (!id || !messages) {
      newest.current = null;
      return;
    }
    const last = messages[messages.length - 1]?.id ?? '';
    const before = newest.current;
    newest.current = { channel: id, id: last };
    if (!before || before.channel !== id || opening || document.visibilityState !== 'visible') return;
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
    if (burst.current!.count < BURST) say(arrived.map((m) => `${nameOf(m)}: ${Array.from(m.content).slice(0, CHAT.spokenMax).join('')}`).join(' '));
  }, [id, messages, opening, me]);

  /* 내가 보냄 — 흐린 줄이 메시지로 바뀌었을 때 */
  const waiting = useRef<{ channel: string | null; ids: readonly string[] }>({ channel: null, ids: [] });
  const { pending } = composer;
  useEffect(() => {
    const before = waiting.current;
    waiting.current = { channel: id, ids: pending.map((p) => p.clientId) };
    if (!id || before.channel !== id || !messages) return;
    const gone = before.ids.filter((c) => !waiting.current.ids.includes(c));
    if (gone.some((c) => messages.some((m) => m.clientId === c && isMine(m, me)))) say('보냈어요.');
  }, [id, pending, messages, me]);

  /* 옛 메시지 */
  const first = useRef<{ channel: string; id: string; loading: boolean } | null>(null);
  const older = channel?.older;
  useEffect(() => {
    const before = first.current;
    const now = messages?.[0]?.id;
    first.current = id && now ? { channel: id, id: now, loading: older === 'loading' } : null;
    if (!before?.loading || before.channel !== id || !messages || older === 'loading' || older === 'failed') return;
    const count = messages.findIndex((m) => m.id === before.id);
    if (count > 0) say(`이전 메시지 ${count}개를 불러왔어요.`);
  }, [id, messages, older]);

  /* 연결 */
  const linkBefore = useRef(link);
  useEffect(() => {
    const before = linkBefore.current;
    linkBefore.current = link;
    // 안내 상자가 떠서 끊은 것은 다시 연결된 것이 아니다
    if (before === link || held || document.visibilityState !== 'visible') return;
    say(link === 'lost' ? CHAT_MSG.lost : link === 'offline' ? MSG.network : CHAT_MSG.reconnected);
  }, [link, held]);

  return spoken;
}
