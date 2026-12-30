/**
 * 글 · 댓글 · 공지 · 채팅 메시지를 쓰는 칸 하나 (흐름문구 43-14 · 49-11). 쓰던 글을 잃지 않게 세션에 알리고, 안내 상자(WriteGuardBox)와 저장 버튼을 잇는다.
 *
 *   const context = useWriterContext();                   // 뮤테이션에 싣는다 — 쓴 사람의 토큰으로만 보낸다
 *   const guard = useWriteGuard({ text: 복사할 글자, written: 쓴 것이 있음, saving: save.pending });
 *   저장을 누름 → if (guard.intercept()) return;          // 확인창을 기다린 뒤에도 한 번 더
 *   저장 버튼   → <Button id={guard.saveId} aria-disabled={guard.blocked}>
 *   글 칸       → 비면 저장 버튼이 꺼지는 칸이면 id={guard.fieldId}
 *   상자        → <WriteGuardBox guard={guard} … />
 *
 * 칸이 닫히면(댓글 수정의 [취소] · Esc) 이 훅을 부르는 컴포넌트도 사라져야 한다 — 그래야 세션이 떠난 것을 안다.
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { WRITE_HOLD_COPY } from '@/domain/writeHold';
import { useViewer, useWriteField, useWriteHold, type HoldReason } from '@/session';
import { writeAs, type WriterContext } from '@/shared/api/sessionIdentity';
import { useToast } from '@/shared/ui';

export type WriteGuard = {
  /** 이 칸에 상자를 보일 까닭. 없으면 null */
  reason: HoldReason | null;
  /** [글 복사]가 복사할 글자 */
  text: string;
  /** 저장 버튼을 흐리게(aria-disabled) — 다시 로그인해도 이 화면에서 저장할 수 없다(시각규격 29절 1항) */
  blocked: boolean;
  /** 서버를 부르면 안 되면 true. 상자가 있으면 커서를 상자로 옮긴다 */
  intercept(): boolean;
  /** 지금 보류 중인가 — 떠나기 확인창의 [나가기]가 가려던 화면 대신 leave로 가야 하나 */
  isHolding(): boolean;
  leave(): void;
  /** 상자 · 저장 버튼의 id — 커서를 옮길 때 찾는다 */
  boxId: string;
  saveId: string;
  /** 글 칸의 id — 저장 버튼이 꺼져 있으면(글자를 다 지운 댓글) 커서가 이 칸으로 간다 */
  fieldId: string;
  focusBox(): void;
  focusSave(): void;
};

/** 지금 쓰는 회원. 이 탭의 회원이 그사이 바뀌면 이 context를 실은 요청은 보내지 않는다 */
export function useWriterContext(): WriterContext {
  return writeAs(useViewer().id);
}

export function useWriteGuard({ text, written, saving }: { text: string; written: boolean; saving: boolean }): WriteGuard {
  const hold = useWriteHold();
  // 보내는 중인 글도 잃으면 안 된다 — 고친 것 없이 [수정]을 눌렀어도 답이 올 때까지는 화면을 두고 본다
  const active = written || saving;
  useWriteField('text', active);

  // 상자가 뜬 뒤에는 글자를 다 지워도 그대로다 (43-14 ② 4)
  const [kept, setKept] = useState(false);
  const keep = hold.reason !== null && (kept || active);
  if (keep !== kept) setKept(keep);

  const uid = useId();
  const boxId = `${uid}-guard`;
  const saveId = `${uid}-save`;
  const fieldId = `${uid}-field`;
  const focusSave = useCallback(() => {
    // 꺼진 버튼은 초점을 받지 못해 커서가 body로 떨어진다
    const save = document.getElementById(saveId);
    (save?.matches(':disabled') ? document.getElementById(fieldId) : save)?.focus();
  }, [saveId, fieldId]);
  const focusBox = useCallback(() => {
    const box = document.getElementById(boxId);
    box?.focus({ preventScroll: true });
    // focus가 하는 스크롤은 scroll-margin을 지키지 않는 브라우저가 있다
    box?.scrollIntoView({ block: 'nearest' });
  }, [boxId]);
  const activeNow = useRef(active);
  const mounted = useRef(false);
  useEffect(() => {
    activeNow.current = active;
  });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const intercept = () => {
    // 확인창을 열어 둔 사이 이 화면이 사라졌다(다른 회원으로 바뀜 등) — 보내지 않는다
    if (!mounted.current) return true;
    if (!hold.isHolding() || !(activeNow.current || document.getElementById(boxId))) return false;
    focusBox();
    // 확인창이 닫히며 초점을 [등록]으로 돌려놓은 뒤에 한 번 더
    window.setTimeout(focusBox, 0);
    return true;
  };

  return {
    reason: keep ? hold.reason : null,
    text,
    blocked: keep && (hold.reason === 'other' || hold.reason === 'suspended'),
    intercept,
    isHolding: hold.isHolding,
    leave: hold.leave,
    boxId,
    saveId,
    fieldId,
    focusBox,
    focusSave,
  };
}

/**
 * 쓰는 칸이 아닌 자리(실시간 연결 · 채널 바꾸기 · 메시지 [수정] [삭제] · 메뉴)가 안내 상자가 있는 동안을 안다 (흐름문구 49-11).
 *   const hold = useHoldGate();
 *   hold.held            → 연결을 끊고, 저절로 읽지 않는다
 *   if (hold.stop()) return;   // 상자가 있으면 까닭을 토스트로 다시 알리고 true. 서버를 부르기 전에 본다(확인창을 기다린 뒤에도)
 * 상자는 화면의 어느 쓰는 칸 것이든 같다. 쓰는 칸의 저장 버튼은 이것이 아니라 guard.intercept다 — 초점이 상자로 간다.
 */
export function useHoldGate(): { held: boolean; stop(): boolean } {
  const { reason, reasonNow } = useWriteHold();
  const toast = useToast();
  const stop = useCallback(() => {
    const now = reasonNow();
    if (now) toast.info(WRITE_HOLD_COPY[now].toast);
    return now !== null;
  }, [reasonNow, toast]);
  return { held: reason !== null, stop };
}
