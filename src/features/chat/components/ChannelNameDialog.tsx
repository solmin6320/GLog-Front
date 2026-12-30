import { useId, useRef, useState, type FormEvent } from 'react';
import { CHAT_CHANNEL_NAME_ERRORS, CHAT_MSG, channelNameError, messageFor, MSG } from '@/domain/messages';
import { checkChannelName } from '@/domain/chatText';
import { useWriteField } from '@/session';
import { useAction } from '@/shared/api';
import { trimBlank } from '@/shared/lib/validators';
import { Button, Modal, TextField, useToast } from '@/shared/ui';
import type { ChatChannel } from '../api';
import type { TeamChatApi } from '../hooks';

/** channel이 있으면 이름 바꾸기, 없으면 만들기 */
export function ChannelNameDialog({
  channel,
  actions,
  onClose,
  onCreated,
  onForbidden,
}: {
  channel: { id: string; name: string } | null;
  actions: TeamChatApi;
  onClose: () => void;
  onCreated: (c: ChatChannel) => void;
  /** 그새 팀장이 아니게 됐다 */
  onForbidden: () => void;
}) {
  // 여는 사이 다른 사람이 이름을 바꿔도 연 때의 이름과 견준다
  const [initial] = useState(channel?.name ?? '');
  const [name, setName] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const formId = useId();
  const toast = useToast();
  const text = trimBlank(name);
  useWriteField('short', text !== '' && text !== initial);

  const showError = (message: string) => {
    setError(message);
    inputRef.current?.focus();
  };
  const save = useAction(
    async (next: string) => {
      if (!channel) {
        const made = await actions.createChannel(next);
        onClose();
        toast.success(CHAT_MSG.channelCreated);
        onCreated(made);
        return;
      }
      const result = await actions.renameChannel(channel.id, next);
      onClose();
      if (result === 'saved') toast.success(MSG.saved);
      else toast.info(CHAT_MSG.channelGone);
    },
    {
      onError: (e) => {
        const under = channelNameError(e.code);
        if (under) {
          showError(under);
          return true;
        }
        if (e.code === 'CHAT_CHANNEL_LIMIT_EXCEEDED') {
          onClose();
          toast.info(messageFor(e));
          return true;
        }
        if (e.code === 'FORBIDDEN') {
          onClose();
          onForbidden();
          return true;
        }
        return false;
      },
    },
  );

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (save.pending) return;
    const check = checkChannelName(name);
    if (check !== 'ok') return showError(CHAT_CHANNEL_NAME_ERRORS[check]);
    if (channel && text === initial) return onClose();
    void save.run(text);
  };

  return (
    <Modal
      open
      size="sm"
      title={channel ? '채널 이름 바꾸기' : '채널 만들기'}
      onClose={onClose}
      locked={save.pending}
      footer={
        <>
          <Button variant="outline" disabled={save.pending} onClick={onClose}>
            취소
          </Button>
          <Button type="submit" form={formId} loading={save.pending}>
            {channel ? '저장' : '만들기'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate>
        <TextField
          ref={inputRef}
          label="채널 이름"
          hint="20자까지 쓸 수 있어요. 팀원 모두에게 보여요."
          value={name}
          error={error}
          autoComplete="off"
          readOnly={save.pending}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
        />
      </form>
    </Modal>
  );
}
