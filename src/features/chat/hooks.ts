/**
 * 채팅 화면이 쓰는 훅. 화면은 이것만 부르고 teamChat · desk · 실시간 연결을 직접 다루지 않는다.
 * 채팅 라우트를 나눠 받는 조각(lazy)에서만 가져다 쓴다 — 실시간 연결 라이브러리가 딸려 온다. 안 읽은 수만 필요하면 unread.ts를 쓴다.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useSyncExternalStore } from 'react';
import { useApolloClient } from '@apollo/client/react';
import { buildTimeline, type PendingMessage, type TimelineItem } from '@/domain/chatMessages';
import type { Picked } from '@/domain/chatFiles';
import { CHAT_FILE_MSG, CHAT_MSG, chatSendFailure, chatUploadFailure, messageFor, MSG, type ChatNotice } from '@/domain/messages';
import { useViewer, useWriteHold } from '@/session';
import { useToast } from '@/shared/ui';
import { memberChat, type DeskChannel, type SendResult } from './desk';
import { readLastChannel, rememberChannel } from './lastChannel';
import { createTeamChat, type ChatPlace, type TeamChat, type TeamChatState } from './teamChat';

export type TeamChatApi = Pick<
  TeamChat,
  | 'retry'
  | 'reconnect'
  | 'retryChannel'
  | 'setAtBottom'
  | 'loadOlder'
  | 'loadNewer'
  | 'toLatest'
  | 'setCovered'
  | 'loadMembers'
  | 'retryThread'
  | 'setThreadAtBottom'
  | 'loadOlderReplies'
  | 'loadNewerReplies'
  | 'edit'
  | 'putBack'
  | 'isStillMember'
  | 'renewFiles'
  | 'remove'
  | 'createChannel'
  | 'renameChannel'
  | 'setMuted'
  | 'deleteChannel'
> &
  FieldApi & {
    /** 답글의 입력칸 */
    reply: FieldApi;
  };

/** 입력칸 하나가 하는 일 */
export type FieldApi = {
  /** 입력칸의 글과 붙인 것을 보낸다. 오프라인이거나 붙인 것이 아직 준비되지 않았으면 토스트로 말하고 그대로 둔다 */
  send(): SendResult;
  /** 고른 사진과 파일을 붙인다. 바로 올라가기 시작한다. 붙이지 못한 것은 토스트로 말한다 */
  attach(picked: Picked): void;
  /** [취소] · [빼기] */
  removeFile(key: string): void;
  /** [다시 시도] */
  retryFile(key: string): void;
  write(text: string): void;
  /** 입력칸의 compositionstart · compositionend — 조합 중에는 돌려놓는 글을 끼워 넣지 않는다 */
  setComposing(on: boolean): void;
};

export type TeamChatView = TeamChatState & {
  /** 대화에 그릴 차례 — 날짜 줄 · 안 읽은 줄 · 메시지 · 보내는 중인 줄 */
  timeline: readonly TimelineItem[];
  /** 이 채널의 입력칸 */
  composer: DeskChannel;
  /** 답글 칸에 그릴 차례. 원래 메시지는 없다 */
  replies: readonly TimelineItem[];
  /** 이 스레드의 입력칸 */
  replyComposer: DeskChannel;
  /** 주소에 채널이 없을 때 열 채널. 마지막에 본 것, 없으면 맨 위. 채널이 없거나 아직 모르면 null */
  defaultChannelId: string | null;
  /** 열지 않은 채널의 안 읽은 수의 합 — 휴대폰 [뒤로] */
  unreadElsewhere: number;
  actions: TeamChatApi;
};

/** [보내기]를 눌렀는데 보내지 않은 까닭(49-21). 빈 글과 긴 글은 입력칸이 말한다 */
const NOT_SENT: Partial<Record<SendResult, ChatNotice>> = {
  offline: { tone: 'error', text: MSG.network },
  uploading: { tone: 'info', text: CHAT_FILE_MSG.stillUploading },
  uploadFailed: { tone: 'info', text: CHAT_FILE_MSG.hasFailed },
  tooManyFiles: { tone: 'info', text: CHAT_FILE_MSG.tooMany },
};

const NO_CHANNEL = '';
const NOTHING_PENDING: readonly PendingMessage[] = [];

/** 팀 하나의 채팅. channelId = 주소의 채널, 목록만 보는 화면이면 null. at = 주소의 스레드와 메시지. RequireActiveMember 아래에서 쓴다 */
export function useTeamChat(teamId: string, channelId: string | null, { thread: threadId = null, message = null }: ChatPlace = {}): TeamChatView {
  const client = useApolloClient();
  const { id: memberId } = useViewer();
  const { reason } = useWriteHold();
  const toast = useToast();
  const member = useMemo(() => memberChat(client, memberId), [client, memberId]);
  const chat = useMemo(() => createTeamChat(member, teamId), [member, teamId]);
  const { desk } = member;

  const state = useSyncExternalStore(chat.subscribe, chat.getState);
  const composer = useSyncExternalStore(desk.subscribe, () => desk.channel(channelId ?? NO_CHANNEL));

  const replyComposer = useSyncExternalStore(desk.subscribe, () => desk.channel(threadId ?? NO_CHANNEL));

  // 화면을 떠난 뒤의 실패도 말해야 해서 풀지 않는다. 다음에 연 채팅이 갈아 끼운다
  useEffect(() => {
    desk.reportTo((f) => {
      const notice = chatSendFailure({ ...f.error, kind: f.kind, alone: f.alone, away: f.away, filesOnly: f.filesOnly, reply: f.place.parentId !== null, channel: f.place.name });
      if (notice) toast[notice.tone](notice.text);
      chat.checkAfterSend(f.error, f.place.parentId);
    });
    desk.refusalsTo(({ place, error }) => {
      const notice = chatUploadFailure(error);
      if (notice) toast[notice.tone](notice.text);
      chat.checkAfterSend(error, place.parentId);
    });
    chat.tellTo((t) => {
      if (t.kind === 'messageGone') toast.info(CHAT_MSG.messageGone);
      else toast.error(messageFor(t.error));
    });
  }, [desk, chat, toast]);

  // 안내 상자가 있는 동안(49-11)은 끊고 묻지 않는다. start보다 먼저 정한다
  useEffect(() => {
    if (reason) chat.pause();
    else chat.resume();
  }, [chat, reason]);
  useLayoutEffect(() => chat.open(channelId, { thread: threadId, message }), [chat, channelId, threadId, message]);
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

  const say = useCallback((notice: ChatNotice | null | undefined) => void (notice && toast[notice.tone](notice.text)), [toast]);
  const told = useCallback(
    (result: SendResult): SendResult => {
      say(NOT_SENT[result]);
      return result;
    },
    [say],
  );
  const actions = useMemo<TeamChatApi>(
    () => ({
      ...chat,
      send: () => told(chat.send()),
      attach: (picked) => say(chat.attach(picked)),
      write: (text) => {
        if (channelId) desk.write({ channelId, parentId: null }, text);
      },
      setComposing: (on) => desk.setComposing(channelId ?? NO_CHANNEL, on),
      reply: {
        send: () => told(chat.sendReply()),
        attach: (picked) => say(chat.attach(picked, true)),
        removeFile: (key) => chat.removeFile(key, true),
        retryFile: (key) => chat.retryFile(key, true),
        write: (text) => {
          if (channelId && threadId) desk.write({ channelId, parentId: threadId }, text);
        },
        setComposing: (on) => desk.setComposing(threadId ?? NO_CHANNEL, on),
      },
    }),
    [chat, desk, say, told, channelId, threadId],
  );

  const messages = state.channel?.messages;
  const unreadLine = state.channel?.unreadLine ?? null;
  // 아래가 끊어져 있으면 보내는 중인 줄을 그 끝에 붙이지 않는다
  const pending = (state.channel?.newer ?? 'end') === 'end' ? composer.pending : NOTHING_PENDING;
  const timeline = useMemo(() => buildTimeline({ messages: messages ?? [], pending, unreadLine, me: memberId }), [messages, pending, unreadLine, memberId]);
  const { thread } = state;
  const answers = thread?.messages;
  const sending = thread?.stage === 'ready' && thread.newer === 'end' ? replyComposer.pending : NOTHING_PENDING;
  const replies = useMemo(() => {
    const items = buildTimeline({ messages: answers ?? [], pending: sending, unreadLine: null, me: memberId });
    // 첫 답글 위에는 날짜 줄이 없다(시각규격 37절 14-2)
    return items[0]?.kind === 'date' ? items.slice(1) : items;
  }, [answers, sending, memberId]);
  const unreadElsewhere = useMemo(() => state.channels.reduce((n, c) => (c.id === channelId ? n : n + c.unread), 0), [state.channels, channelId]);

  return { ...state, timeline, composer, replies, replyComposer, defaultChannelId, unreadElsewhere, actions };
}
