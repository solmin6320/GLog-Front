import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject, type TextareaHTMLAttributes } from 'react';
import { flushSync } from 'react-dom';
import { mentionBefore, mentionOptions, mentionText, type MentionOption } from '@/domain/chatMentions';
import type { ChatPerson } from '@/domain/chatMessages';
import { isComposingEvent } from '@/shared/lib/useHotkey';
import { MentionOptions } from './components/MentionOptions';
import { useTouch } from './useMedia';

type FieldProps = Pick<TextareaHTMLAttributes<HTMLTextAreaElement>, 'aria-autocomplete' | 'aria-controls' | 'aria-activedescendant' | 'onKeyDown' | 'onBlur'>;

/**
 * 팀원 고르기 (흐름문구 49-16) — 입력칸에서 @를 치면 열린다. 초점은 입력칸에 남고 aria-activedescendant가 고른 줄을 가리킨다.
 * 커서만 옮겨 이미 쓴 @에 닿았을 때는 열지 않는다. 팀원은 처음 칠 때 받고, 받지 못하면 목록 없이 그냥 칠 수 있다.
 */
export function useMentionPicker({
  fieldRef,
  text,
  me,
  disabled,
  loadMembers,
  write,
}: {
  fieldRef: RefObject<HTMLTextAreaElement | null>;
  text: string;
  me: string;
  /** 안내 상자가 있다 — 서버를 부르지 않는다 */
  disabled: boolean;
  loadMembers: () => Promise<readonly ChatPerson[]>;
  write: (text: string) => void;
}) {
  const touch = useTouch();
  const id = useId();
  const [members, setMembers] = useState<readonly ChatPerson[] | null>(null);
  const [caret, setCaret] = useState(0);
  /** 치고 있는 @의 자리. Esc로 닫았거나 고른 뒤에는 null */
  const [typing, setTyping] = useState<number | null>(null);
  const dismissed = useRef<number | null>(null);
  /** 팀원을 청한 @의 자리. 받지 못했으면 다음 @에서 다시 청한다 */
  const asked = useRef<number | null>(null);
  const composing = useRef(false);
  const [at, setAt] = useState(0);

  const hit = typing === null || disabled ? null : mentionBefore(text, caret);
  const options = hit && hit.from === typing && members ? mentionOptions(members, hit.query, me) : [];
  const open = options.length > 0;
  const active = Math.min(at, options.length - 1);

  const place = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (place.current === null) return;
    fieldRef.current?.setSelectionRange(place.current, place.current);
    place.current = null;
  });

  /** 글이 바뀔 때마다 */
  const onText = (el: HTMLTextAreaElement) => {
    const now = mentionBefore(el.value, el.selectionStart);
    if (now?.from !== dismissed.current) dismissed.current = null;
    if (now?.from !== asked.current) asked.current = null;
    setCaret(el.selectionStart);
    setTyping(now && dismissed.current === null ? now.from : null);
    setAt(0);
    if (!now || members || disabled || asked.current !== null) return;
    asked.current = now.from;
    void loadMembers().then(setMembers, () => undefined);
  };
  const onComposing = (on: boolean) => {
    composing.current = on;
  };
  const onCaret = () => {
    if (fieldRef.current) setCaret(fieldRef.current.selectionStart);
  };

  const choose = (option: MentionOption) => {
    const el = fieldRef.current;
    if (!el || typing === null) return;
    const caretAt = Math.max(typing, el.selectionStart);
    const before = el.value.length;
    // 한글 조합 중에 눌렀으면 조합을 먼저 끝낸다 — 끝나지 않은 채 글을 바꾸면 치던 글자가 한 번 더 들어간다
    if (composing.current) flushSync(() => el.blur());
    // 조합이 끝나기를 기다리던 '돌려놓는 글'이 앞에 끼어들었으면 그만큼 뒤다
    const shift = Math.max(0, el.value.length - before);
    const insert = mentionText(option);
    place.current = typing + shift + insert.length;
    write(el.value.slice(0, typing + shift) + insert + el.value.slice(caretAt + shift));
    setCaret(place.current);
    setTyping(null);
    el.focus({ preventScroll: true });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!open || isComposingEvent(e.nativeEvent) || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (step) setAt((active + step + options.length) % options.length);
    else if (e.key === 'Enter' || e.key === 'Tab') choose(options[active]!);
    else if (e.key === 'Escape') {
      dismissed.current = typing;
      setTyping(null);
    } else return;
    e.preventDefault();
  };

  const fieldProps: FieldProps = {
    'aria-autocomplete': 'list',
    'aria-controls': open ? `${id}-list` : undefined,
    'aria-activedescendant': open ? `${id}-${active}` : undefined,
    onKeyDown,
    onBlur: () => setTyping(null),
  };
  const list = open ? <MentionOptions id={id} options={options} active={active} touch={touch} onActive={setAt} onChoose={choose} /> : null;
  return { fieldProps, list, onText, onCaret, onComposing };
}
