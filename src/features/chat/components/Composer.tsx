import { useId, useLayoutEffect, useRef, type FormEvent, type RefObject } from 'react';
import { checkMessage, normalizeMessage } from '@/domain/chatText';
import { LEAVE_COPY } from '@/domain/writeHold';
import { useWriteGuard, WriteGuardBox } from '@/features/writing';
import { Button, useToastAbove } from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import type { DeskChannel } from '../desk';
import type { TeamChatApi } from '../hooks';
import { MessageField, MessageNote } from './MessageField';
import s from './chat.module.css';

/**
 * 입력칸과 그 위의 안내 상자 (흐름문구 49-8 · 49-11). 쓰던 글은 채널마다 desk에 있고 여기는 보이기만 한다.
 * 채널 id로 key를 주지 않는다 — 안내 상자가 있는 동안 뒤로 가기로 채널이 바뀌면 쓰던 칸이 사라진 것으로 본다.
 */
export function Composer({
  channelId,
  channelName,
  composer,
  actions,
  fieldRef,
}: {
  channelId: string;
  channelName: string;
  composer: DeskChannel;
  actions: TeamChatApi;
  fieldRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const { text } = composer.draft;
  const content = normalizeMessage(text);
  const guard = useWriteGuard({ text: content, written: content !== '', saving: composer.pending.length > 0 });
  const dockRef = useToastAbove();
  const noteId = useId();

  // 보내지 못한 글이 앞에 끼어들면 커서는 쓰던 자리를 지킨다
  const caret = useRef({ start: 0, end: 0 });
  const seen = useRef({ channelId, restored: composer.restored });
  const keepCaret = () => {
    const el = fieldRef.current;
    if (el) caret.current = { start: el.selectionStart, end: el.selectionEnd };
  };
  useLayoutEffect(() => {
    const before = seen.current;
    seen.current = { channelId, restored: composer.restored };
    const el = fieldRef.current;
    if (!el || before.channelId !== channelId || before.restored === composer.restored) return;
    if (document.activeElement === el) el.setSelectionRange(caret.current.start + composer.inserted, caret.current.end + composer.inserted);
  }, [channelId, composer.restored, composer.inserted, fieldRef]);

  const submit = () => {
    if (guard.intercept()) return;
    const result = actions.send();
    // 키보드로 [보내기]를 눌렀으면 그 버튼은 꺼진다
    if (result === 'tooLong' || document.activeElement?.id === guard.saveId) fieldRef.current?.focus();
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit();
  };

  const check = checkMessage(text);
  return (
    <div ref={dockRef} className={s.dock}>
      <WriteGuardBox guard={guard} at="composer" leaveCopy={LEAVE_COPY.message} />
      <div className={cx(s.composer, guard.reason !== null && s.underBox)}>
        <form className={s.form} onSubmit={onSubmit}>
          <MessageField
            id={guard.fieldId}
            fieldRef={fieldRef}
            noteId={noteId}
            value={text}
            placeholder="메시지를 입력하세요"
            aria-label={`${channelName}에 보낼 메시지`}
            onChange={(e) => {
              actions.write(e.target.value);
              keepCaret();
            }}
            onSelect={keepCaret}
            onCompositionStart={() => actions.setComposing(true)}
            onCompositionEnd={() => actions.setComposing(false)}
            onSubmit={submit}
          />
          <Button
            id={guard.saveId}
            type="submit"
            className={s.send}
            disabled={check === 'empty'}
            aria-disabled={guard.blocked || check === 'tooLong'}
            // 누를 때 초점을 가져가지 않는다 — 이어서 쓸 수 있고, 손가락 기기에서 키보드가 닫히지 않는다
            onMouseDown={(e) => e.preventDefault()}
          >
            보내기
          </Button>
        </form>
        <MessageNote id={noteId} value={text} />
      </div>
    </div>
  );
}
