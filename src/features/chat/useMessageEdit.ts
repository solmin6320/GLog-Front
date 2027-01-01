import { useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '@/domain/chatMessages';
import { normalizeMessage } from '@/domain/chatText';
import { CHAT_MSG, MSG } from '@/domain/messages';
import { useAction } from '@/shared/api';
import { useToast } from '@/shared/ui';
import type { TeamChatView } from './hooks';

/** 고치는 자리. 1280에서는 원래 메시지가 대화와 답글 칸에 함께 보인다 */
export type EditPlace = 'room' | 'thread';
/** 고치는 중인 메시지. 화면에 하나뿐이다 */
export type MessageEdit = { message: ChatMessage; at: EditPlace; text: string; saving: boolean };

export type MessageEditor = {
  edit: MessageEdit | null;
  /** 고쳐서 처음과 다르고 비어 있지 않은 글. 없으면 '' — 채널이나 팀이 없어지면 이것을 복사하게 한다 */
  written: string;
  open(message: ChatMessage, at: EditPlace): void;
  write(text: string): void;
  close(): void;
  save(): Promise<void>;
};

/** 메시지 수정 (흐름문구 49-9). onMoved = 그 메시지가 삭제돼 고치던 글을 입력칸으로 옮겼다. 답글이면 답글의 입력칸이다 */
export function useMessageEdit(view: TeamChatView, channelId: string | null, threadId: string | null, onMoved: (message: ChatMessage) => void): MessageEditor {
  const { actions, channel, stage, thread } = view;
  const toast = useToast();
  const [edit, setEdit] = useState<MessageEdit | null>(null);
  // 다른 채널로 가면 고친 글은 사라진다. 묻지 않는다
  if (edit && (edit.message.channelId !== channelId || (edit.at === 'thread' && (edit.message.parentId ?? edit.message.id) !== threadId))) setEdit(null);

  const request = useAction((message: ChatMessage, text: string) => actions.edit(message, text), {
    rateLimit: 'editChatMessage',
    // 아직 팀원이면 까닭을 알 수 없는 거절이다. 팀을 떠났으면 화면이 말한다
    errorOverrides: { FORBIDDEN: MSG.server },
    onError: (e) => e.code === 'FORBIDDEN' && !actions.isStillMember(),
  });

  const text = edit ? normalizeMessage(edit.text) : '';
  const written = edit && text !== edit.message.content ? text : '';

  // 고치는 중에 다른 탭에서 삭제했다. 저장하는 중이면 그 답이 말한다
  const { putBack } = actions;
  const missing = (id: string, list: readonly ChatMessage[]) => !list.some((m) => m.id === id && !m.deleted);
  // 원래 메시지까지 없어졌으면 입력칸도 없다. 화면이 글을 복사하게 한다
  const gone =
    edit !== null &&
    !edit.saving &&
    stage === 'ready' &&
    (edit.at === 'thread' ? thread?.stage === 'ready' && missing(edit.message.id, thread.root ? [thread.root, ...thread.messages] : []) : channel?.stage === 'ready' && missing(edit.message.id, channel.messages));
  const [lost, setLost] = useState<{ message: ChatMessage; text: string } | null>(null);
  if (gone) {
    setEdit(null);
    setLost({ message: edit.message, text: written });
  }
  const told = useRef<typeof lost>(null);
  useEffect(() => {
    if (!lost || told.current === lost) return;
    told.current = lost;
    if (lost.text) putBack(lost.message, lost.text);
    toast.info(CHAT_MSG.messageGone);
    onMoved(lost.message);
  }, [lost, putBack, toast, onMoved]);

  return {
    edit,
    written,
    open: (message, at) => setEdit({ message, at, text: message.content, saving: false }),
    write: (next) => setEdit((e) => e && { ...e, text: next }),
    close: () => setEdit(null),
    async save() {
      if (!edit || edit.saving) return;
      const { message } = edit;
      /** 저장하는 사이 다른 메시지를 열었으면 그 칸은 건드리지 않는다 */
      const change = (fn: (e: MessageEdit) => MessageEdit | null) => setEdit((e) => (e?.message.id === message.id ? fn(e) : e));
      change((e) => ({ ...e, saving: true }));
      const result = await request.run(message, edit.text);
      if (!result) return change((e) => ({ ...e, saving: false }));
      change(() => null);
      if (result === 'saved') toast.success(CHAT_MSG.messageEdited);
      if (result === 'gone') {
        toast.info(CHAT_MSG.messageGone);
        onMoved(message);
      }
    },
  };
}
