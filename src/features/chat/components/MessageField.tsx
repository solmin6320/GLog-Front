import { useLayoutEffect, useRef, type CompositionEvent, type KeyboardEvent, type RefObject, type TextareaHTMLAttributes } from 'react';
import { checkMessage, messageCounter } from '@/domain/chatText';
import { CHAT_MSG } from '@/domain/messages';
import { isComposingEvent } from '@/shared/lib/useHotkey';
import { cx } from '@/shared/ui/cx';
import { useTouch } from '../useMedia';
import s from './chat.module.css';

/** 글에 맞춰 칸의 높이를 다시 잰다. 그동안 바깥 상자의 높이를 붙잡아 둔다 — 풀어 두면 칸이 잠깐 낮아져 목록의 스크롤이 밀린다 */
function fit(el: HTMLTextAreaElement) {
  const shell = el.parentElement!;
  shell.style.height = `${shell.offsetHeight}px`;
  el.style.height = 'auto';
  // 테두리 위아래 1씩
  el.style.height = `${el.scrollHeight + 2}px`;
  shell.style.height = '';
}

/**
 * 메시지를 쓰는 칸 — 입력칸과 메시지 수정 칸이 같다 (흐름문구 49-8 · 49-9 · 시각규격 37절 9항).
 * 한 줄로 시작해 늘어난다. Enter 규칙: 마우스 기기는 Enter로 보내고 Shift + Enter로 줄을 바꾼다. 손가락 기기는 Enter가 줄바꿈이고
 * Ctrl · ⌘ + Enter로 보낸다. 한글 조합 중의 Enter는 보내기가 아니다. 글자 수와 4000자 안내는 MessageNote가 칸 아래에 보인다.
 */
export function MessageField({
  fieldRef,
  value,
  onSubmit,
  noteId,
  ...rest
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onSubmit' | 'rows'> & {
  fieldRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onSubmit: () => void;
  noteId: string;
  onCompositionStart?: (e: CompositionEvent<HTMLTextAreaElement>) => void;
}) {
  const touch = useTouch();

  useLayoutEffect(() => {
    if (fieldRef.current) fit(fieldRef.current);
  }, [fieldRef, value]);
  // 폭이 바뀌면 줄 수가 달라진다
  const width = useRef(0);
  useLayoutEffect(() => {
    const el = fieldRef.current;
    if (!el) return;
    width.current = el.offsetWidth;
    const ro = new ResizeObserver(() => {
      if (el.offsetWidth === width.current) return;
      width.current = el.offsetWidth;
      fit(el);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fieldRef]);

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    rest.onKeyDown?.(e);
    if (e.defaultPrevented || e.key !== 'Enter' || isComposingEvent(e.nativeEvent)) return;
    const strong = e.ctrlKey || e.metaKey;
    if (!strong && (touch || e.shiftKey || e.altKey)) return;
    e.preventDefault();
    onSubmit();
  };

  const tooLong = checkMessage(value) === 'tooLong';
  return (
    <span className={s.fieldShell}>
      <textarea
        {...rest}
        ref={fieldRef}
        rows={1}
        className={cx(s.input, rest.className)}
        value={value}
        aria-invalid={tooLong || undefined}
        aria-describedby={messageCounter(value) ? noteId : undefined}
        enterKeyHint={touch ? 'enter' : undefined}
        autoComplete="off"
        onKeyDown={onKeyDown}
      />
    </span>
  );
}

/** 3800자부터 글자 수, 4000자를 넘으면 안내까지. 그 전에는 그리지 않는다 */
export function MessageNote({ id, value }: { id: string; value: string }) {
  const counter = messageCounter(value);
  if (!counter) return null;
  const tooLong = checkMessage(value) === 'tooLong';
  return (
    <p id={id} className={cx(s.note, tooLong && s.noteBad)}>
      <span>{tooLong ? CHAT_MSG.messageTooLong : null}</span>
      <span className="num">{counter}</span>
    </p>
  );
}
