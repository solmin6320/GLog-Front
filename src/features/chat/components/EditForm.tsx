import { useEffect, useId, useRef, type FormEvent, type KeyboardEvent, type RefObject } from 'react';
import { checkMessage, normalizeMessage } from '@/domain/chatText';
import { CHAT_FILE_MSG } from '@/domain/messages';
import { LEAVE_COPY } from '@/domain/writeHold';
import { useWriteGuard, WriteGuardBox } from '@/features/writing';
import { Button } from '@/shared/ui';
import type { MessageEditor } from '../useMessageEdit';
import { useHandOver } from '../useHandOver';
import { MessageField, MessageNote } from './MessageField';
import s from './chat.module.css';

/** 메시지 수정 칸 — 닫히면 통째로 사라진다(쓰던 칸이 없어진 것을 세션이 안다). 초점은 onClosed가 [수정]으로 돌려놓는다 */
export function EditForm({ editor, onClosed }: { editor: MessageEditor; onClosed: () => void }) {
  const { message, text, saving } = editor.edit!;
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const formRef: RefObject<HTMLFormElement | null> = useHandOver<HTMLFormElement>(onClosed);
  const noteId = useId();
  const guard = useWriteGuard({ text: normalizeMessage(text), written: editor.written !== '', saving });

  // 다른 칸이 닫히며 옮기는 초점보다 늦게
  useEffect(() => {
    const el = fieldRef.current;
    el?.focus();
    el?.setSelectionRange(el.value.length, el.value.length);
  }, []);

  const check = checkMessage(text, message.attachments.length);
  const submit = () => {
    if (guard.intercept() || check === 'empty' || saving) return;
    if (check === 'tooLong') return fieldRef.current?.focus();
    if (normalizeMessage(text) === message.content) return editor.close();
    void editor.save();
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || e.nativeEvent.isComposing) return;
    // 메시지 목록의 Esc(입력칸으로)까지 가지 않게
    e.preventDefault();
    e.stopPropagation();
    if (!saving) editor.close();
  };

  return (
    <form ref={formRef} className={s.edit} onSubmit={onSubmit} onKeyDown={onKeyDown}>
      <MessageField
        id={guard.fieldId}
        fieldRef={fieldRef}
        noteId={noteId}
        value={text}
        aria-label="메시지 수정"
        readOnly={saving}
        onChange={(e) => editor.write(e.target.value)}
        onSubmit={submit}
      />
      <MessageNote id={noteId} value={text} />
      {message.attachments.length ? <p className={s.note}>{CHAT_FILE_MSG.editKeeps}</p> : null}
      <WriteGuardBox guard={guard} at="edit" leaveCopy={LEAVE_COPY.message} />
      <div className={s.editBtns}>
        <Button variant="outline" size="sm" disabled={saving} onClick={editor.close}>
          취소
        </Button>
        <Button id={guard.saveId} type="submit" size="sm" disabled={check === 'empty'} aria-disabled={guard.blocked || check === 'tooLong'} loading={saving}>
          저장
        </Button>
      </div>
    </form>
  );
}
