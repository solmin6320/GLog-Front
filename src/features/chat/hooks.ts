/**
 * 채팅 화면이 쓰는 훅. 화면은 이것만 부르고 teamChat · desk · 실시간 연결을 직접 다루지 않는다.
 * 채팅 라우트를 나눠 받는 조각(lazy)에서만 가져다 쓴다 — 실시간 연결 라이브러리가 딸려 온다. 안 읽은 수만 필요하면 unread.ts를 쓴다.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from 'react';
import { useApolloClient } from '@apollo/client/react';
import { buildTimeline, type TimelineItem } from '@/domain/chatMessages';
import { chatSendFailure, MSG } from '@/domain/messages';
import { useViewer, useWriteHold } from '@/session';
import { useToast } from '@/shared/ui';
import { memberChat, type DeskChannel, type SendResult } from './desk';
import { readLastChannel, rememberChannel } from './lastChannel';
import { createTeamChat, type TeamChat, type TeamChatState } from './teamChat';

export type TeamChatApi = Pick<
  TeamChat,
  'retry' | 'reconnect' | 'retryChannel' | 'setAtBottom' | 'loadOlder' | 'edit' | 'putBack' | 'isStillMember' | 'remove' | 'createChannel' | 'renameChannel' | 'setMuted' | 'deleteChannel'
> & {
  /** 입력칸의 글을 보낸다. 오프라인이면 토스트로 말하고 글은 그대로 둔다 */
  send(): SendResult;
  write(text: string): void;
  /** 입력칸의 compositionstart · compositionend — 조합 중에는 돌려놓는 글을 끼워 넣지 않는다 */
  setComposing(on: boolean): void;
};

export type TeamChatView = TeamChatState & {
  /** 대화에 그릴 차례 — 날짜 줄 · 안 읽은 줄 · 메시지 · 보내는 중인 줄 */
  timeline: readonly TimelineItem[];
  /** 이 채널의 입력칸 */
  composer: DeskChannel;
  /** 주소에 채널이 없을 때 열 채널. 마지막에 본 것, 없으면 맨 위. 채널이 없거나 아직 모르면 null */
  defaultChannelId: string | null;
  /** 열지 않은 채널의 안 읽은 수의 합 — 휴대폰 [뒤로] */
  unreadElsewhere: number;
  actions: TeamChatApi;
};

const NO_CHANNEL = '';

/** 팀 하나의 채팅. channelId = 주소의 채널, 목록만 보는 화면이면 null. RequireActiveMember 아래에서 쓴다 */
export function useTeamChat(teamId: string, channelId: string | null): TeamChatView {
  const client = useApolloClient();
  const { id: memberId } = useViewer();
  const { reason } = useWriteHold();
  const toast = useToast();
  const member = useMemo(() => memberChat(client, memberId), [client, memberId]);
  const chat = useMemo(() => createTeamChat(member, teamId), [member, teamId]);
  const { desk } = member;

  const state = useSyncExternalStore(chat.subscribe, chat.getState);
  const composer = useSyncExternalStore(desk.subscribe, () => desk.channel(channelId ?? NO_CHANNEL));

  // 화면을 떠난 뒤의 실패도 말해야 해서 풀지 않는다. 다음에 연 채팅이 갈아 끼운다
  useEffect(() => {
    desk.reportTo((f) => {
      const notice = chatSendFailure({ ...f.error, kind: f.kind, alone: f.alone, away: f.away, channel: f.channel.name });
      if (notice) toast[notice.tone](notice.text);
      chat.checkAfterSend(f.error);
    });
  }, [desk, chat, toast]);

  // 안내 상자가 있는 동안(49-11)은 끊고 묻지 않는다. start보다 먼저 정한다
  useEffect(() => {
    if (reason) chat.pause();
    else chat.resume();
  }, [chat, reason]);
  useLayoutEffect(() => chat.open(channelId), [chat, channelId]);
  useEffect(() => {
    chat.start();
    return () => chat.stop();
  }, [chat]);

  const opened = state.channel?.stage === 'ready' ? state.channel.id : null;
  useEffect(() => {
    if (opened) rememberChannel(memberId, teamId, opened);
  }, [memberId, teamId, opened]);

  // 저장소의 값은 채널을 열 때마다 바뀐다 — 기억해 두지 않고 읽는다
  const last = readLastChannel(memberId, teamId);
  const defaultChannelId = (state.channels.find((c) => c.id === last) ?? state.channels[0])?.id ?? null;

  const send = useCallback((): SendResult => {
    const result = chat.send();
    if (result === 'offline') toast.error(MSG.network);
    return result;
  }, [chat, toast]);
  const actions = useMemo<TeamChatApi>(
    () => ({
      ...chat,
      send,
      write: (text) => {
        if (channelId) desk.write(channelId, text);
      },
      setComposing: desk.setComposing,
    }),
    [chat, desk, send, channelId],
  );

  const messages = state.channel?.messages;
  const unreadLine = state.channel?.unreadLine ?? null;
  const timeline = useMemo(() => buildTimeline({ messages: messages ?? [], pending: composer.pending, unreadLine, me: memberId }), [messages, composer.pending, unreadLine, memberId]);
  const unreadElsewhere = useMemo(() => state.channels.reduce((n, c) => (c.id === channelId ? n : n + c.unread), 0), [state.channels, channelId]);

  return { ...state, timeline, composer, defaultChannelId, unreadElsewhere, actions };
}
