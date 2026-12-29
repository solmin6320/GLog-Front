/**
 * 쓰는 중 보류 (흐름문구 43-14) — 회원이 쓰던 글이 있으면, 로그인이 풀리거나 정지된 것을 알아도 화면을 바꾸지 않는다.
 * 세션은 라우터 바깥에 있어 무엇을 쓰는지 모른다. 그래서 쓰는 칸이 '쓴 것이 있음'을 여기에 알리고, 세션은 화면을 바꾸기 전에 본다.
 *
 * - 'text'  = 글 · 댓글 · 공지 · 채팅 메시지. 화면에 남고 안내 상자를 보인다
 * - 'short' = 짧은 입력칸. 저절로 한 조회가 안 만료로는 옮기지 않는다(말없이 조회만 그친다). 정지면 바로 옮긴다
 * - 보류하는 동안에는 글자를 다 지운 칸도 쓰는 칸으로 남는다(43-14 ② 4). 칸이 화면에서 사라져야 끝난다
 * - 마지막 칸이 사라지면(다른 화면으로 감 · 댓글 수정을 닫음) onGone — 세션이 미뤄 둔 이동을 한다
 */
import { createContext, useContext, useLayoutEffect, useState } from 'react';
import type { HoldReason } from '@/domain/writeHold';

export type { HoldReason };
export type WriteFieldKind = 'text' | 'short';

type Field = { kind: WriteFieldKind; filled: boolean; held: boolean };

export function createWriteFields() {
  const fields = new Map<symbol, Field>();
  let holding: WriteFieldKind | null = null;
  let onGone: () => void = () => undefined;
  let onTextInQuiet: () => void = () => undefined;
  const some = (test: (f: Field) => boolean) => [...fields.values()].some(test);

  return {
    /** 말없이 그친 동안('short') 글 칸에 쓰기 시작하면 onTextInQuiet — 이때부터는 안내해야 한다 */
    listen(l: { onGone: () => void; onTextInQuiet: () => void }) {
      onGone = l.onGone;
      onTextInQuiet = l.onTextInQuiet;
    },
    put(id: symbol, kind: WriteFieldKind, filled: boolean) {
      const held = (fields.get(id)?.held ?? false) || (holding === kind && filled);
      fields.set(id, { kind, filled, held });
      if (holding === 'short' && kind === 'text' && filled) onTextInQuiet();
    },
    remove(id: symbol) {
      if (!fields.delete(id) || !holding) return;
      // 같은 커밋에서 다시 붙는 칸(StrictMode)을 떠난 것으로 보지 않게 커밋이 끝난 뒤에 본다
      queueMicrotask(() => {
        if (holding && !some((f) => f.held)) onGone();
      });
    },
    filled: (kind: WriteFieldKind) => some((f) => f.kind === kind && f.filled),
    /** 지금 쓴 것이 있는 그 종류의 칸을 붙잡는다 */
    hold(kind: WriteFieldKind) {
      holding = kind;
      for (const f of fields.values()) f.held = f.kind === kind && (f.held || f.filled);
    },
    release() {
      holding = null;
      for (const f of fields.values()) f.held = false;
    },
  };
}

export type WriteFields = ReturnType<typeof createWriteFields>;

export type WriteHoldApi = {
  /** 안내 상자를 보일 까닭. 보류하지 않거나 말없이 그친 것이면 null */
  reason: HoldReason | null;
  /** 지금 안내 상자를 보이는 보류 중인가 — 확인창을 기다린 뒤처럼 렌더보다 새 값이 필요할 때 */
  isHolding(): boolean;
  /** 지금의 reason. isHolding과 같은 때에 쓴다 */
  reasonNow(): HoldReason | null;
  /** [나가기] — 미뤄 둔 이동(로그인 화면 · 홈 · 정지 안내)을 한다. 보류 중이 아니면 아무것도 안 한다 */
  leave(): void;
  fields: WriteFields;
};

export const WriteHoldContext = createContext<WriteHoldApi | null>(null);

export function useWriteHold(): WriteHoldApi {
  const api = useContext(WriteHoldContext);
  if (!api) throw new Error('useWriteHold must be used inside <SessionProvider>');
  return api;
}

/**
 * 이 칸에 쓴 것이 있는지 세션에 알린다. 짧은 입력칸은 이것만 부른다: useWriteField('short', !isBlankText(reason)).
 * 글 · 댓글 · 공지는 이것 대신 useWriteGuard(features/writing)를 쓴다.
 */
export function useWriteField(kind: WriteFieldKind, filled: boolean): void {
  const { fields } = useWriteHold();
  const [id] = useState(() => Symbol(kind));
  // 페인트 전에 알린다 — 글자가 보이는데 세션은 모르는 틈이 없게
  useLayoutEffect(() => fields.put(id, kind, filled), [fields, id, kind, filled]);
  useLayoutEffect(() => () => fields.remove(id), [fields, id]);
}
