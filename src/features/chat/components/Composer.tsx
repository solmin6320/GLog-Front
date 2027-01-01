import { useId, useLayoutEffect, useRef, type FormEvent, type RefObject } from 'react';
import type { Picked } from '@/domain/chatFiles';
import { checkMessage, normalizeMessage } from '@/domain/chatText';
import { CHAT_FILE_MSG } from '@/domain/messages';
import { LEAVE_COPY } from '@/domain/writeHold';
import { useWriteGuard, WriteGuardBox } from '@/features/writing';
import { Button, IconButton, useToastAbove } from '@/shared/ui';
import { cx } from '@/shared/ui/cx';
import type { DeskChannel } from '../desk';
import type { FieldApi, TeamChatApi } from '../hooks';
import { filesOfInput, filesOfPaste } from '../pickFiles';
import { useMentionPicker } from '../useMentionPicker';
import { FilesTray } from './FilesTray';
import { MessageField, MessageNote } from './MessageField';
import s from './chat.module.css';

/**
 * 입력칸과 그 위의 안내 상자 · 팀원 고르기 · 붙인 사진과 파일 (흐름문구 49-8 · 49-11 · 49-16 · 49-20 · 49-21). 대화와 답글이 같다. 쓰던 글은 칸마다 desk에 있고 여기는 보이기만 한다.
 * 대화에서는 채널 id로 key를 주지 않는다 — 안내 상자가 있는 동안 뒤로 가기로 채널이 바뀌면 쓰던 칸이 사라진 것으로 본다.
 */
export function Composer({
  id,
  label,
  placeholder,
  rank = 0,
  behind,
  me,
  composer,
  field,
  loadMembers,
  fieldRef,
}: {
  /** 채널이나 원래 메시지의 id */
  id: string;
  label: string;
  placeholder: string;
  /** 토스트 자리의 순위 — 답글 칸이 대화보다 먼저다 (시각규격 37절 14-8) */
  rank?: number;
  /** 이 칸에 덮여 보이지 않는 대화에 쓰던 글 — 안내 상자가 함께 맡는다 */
  behind?: { texts: readonly string[]; saving: boolean };
  me: string;
  composer: DeskChannel;
  field: FieldApi;
  loadMembers: TeamChatApi['loadMembers'];
  fieldRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const { text } = composer.draft;
  const content = normalizeMessage(text);
  const written = [...(behind?.texts ?? []).map(normalizeMessage), content].filter(Boolean).join('\n\n');
  const guard = useWriteGuard({ text: written, written: written !== '', saving: composer.pending.length > 0 || behind?.saving === true });
  const dockRef = useToastAbove(rank);
  const noteId = useId();

  const picker = useMentionPicker({ fieldRef, text, me, disabled: guard.reason !== null, loadMembers, write: field.write });

  // 보내지 못한 글이 앞에 끼어들면 커서는 쓰던 자리를 지킨다
  const caret = useRef({ start: 0, end: 0 });
  const seen = useRef({ id, restored: composer.restored });
  const keepCaret = () => {
    const el = fieldRef.current;
    if (el) caret.current = { start: el.selectionStart, end: el.selectionEnd };
  };
  useLayoutEffect(() => {
    const before = seen.current;
    seen.current = { id, restored: composer.restored };
    const el = fieldRef.current;
    if (!el || before.id !== id || before.restored === composer.restored) return;
    if (document.activeElement === el) el.setSelectionRange(caret.current.start + composer.inserted, caret.current.end + composer.inserted);
  }, [id, composer.restored, composer.inserted, fieldRef]);

  const submit = () => {
    if (guard.intercept()) return;
    const result = field.send();
    // 키보드로 [보내기]를 눌렀으면 그 버튼은 꺼진다
    if (result === 'tooLong' || document.activeElement?.id === guard.saveId) fieldRef.current?.focus();
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit();
  };

  const pickRef = useRef<HTMLInputElement>(null);
  const attachRef = useRef<HTMLButtonElement>(null);
  const attach = (picked: Picked | null) => {
    // 고르기 창을 열어 둔 사이 로그인이 풀렸을 수 있다
    if (picked && !guard.intercept()) field.attach(picked);
  };

  const { files } = composer;
  // 글이 없어도 다 올라간 것이 하나 있으면 켜진다. 나머지가 올리는 중이거나 실패면 누를 때 까닭을 말한다(49-21)
  const check = checkMessage(text, files.filter((f) => f.state === 'done').length);
  return (
    <div ref={dockRef} className={s.dock}>
      {picker.list}
      <WriteGuardBox guard={guard} at="composer" leaveCopy={LEAVE_COPY.message} />
      <div className={cx(s.composer, files.length > 0 && s.withFiles, guard.reason !== null && s.underBox)}>
        <FilesTray files={files} field={field} attachRef={attachRef} />
        <form className={s.form} onSubmit={onSubmit}>
          <IconButton
            ref={attachRef}
            label={CHAT_FILE_MSG.attach}
            icon="clip"
            className={s.attach}
            aria-disabled={guard.blocked || undefined}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (!guard.intercept()) pickRef.current?.click();
            }}
          />
          <input ref={pickRef} type="file" multiple hidden onChange={(e) => attach(filesOfInput(e.currentTarget))} />
          <MessageField
            id={guard.fieldId}
            fieldRef={fieldRef}
            noteId={noteId}
            value={text}
            placeholder={placeholder}
            aria-label={label}
            {...picker.fieldProps}
            onChange={(e) => {
              field.write(e.target.value);
              keepCaret();
              picker.onText(e.target);
            }}
            onSelect={() => {
              keepCaret();
              picker.onCaret();
            }}
            onCompositionStart={() => {
              picker.onComposing(true);
              field.setComposing(true);
            }}
            onCompositionEnd={() => {
              picker.onComposing(false);
              field.setComposing(false);
            }}
            onPaste={(e) => {
              const picked = filesOfPaste(e.clipboardData);
              if (!picked) return;
              e.preventDefault();
              attach(picked);
            }}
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
