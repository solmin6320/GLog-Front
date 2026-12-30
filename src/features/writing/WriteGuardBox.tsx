import { useLayoutEffect, useRef } from 'react';
import { LEAVE_COPY, WRITE_HOLD_BUTTON, WRITE_HOLD_COPY, type HoldReason } from '@/domain/writeHold';
import { Sentences } from '@/features/Sentences';
import { paths } from '@/shared/lib/paths';
import { useCopyText } from '@/shared/lib/useCopyText';
import { Button, ExternalLinkButton, InfoBox, useConfirm } from '@/shared/ui';
import type { WriteGuard } from './useWriteGuard';
import s from './WriteGuardBox.module.css';

type LeaveCopy = { title: string; body?: string };

/**
 * 쓰는 중에 로그인이 풀림 · 다른 계정 · 이용 정지를 알리는 상자 (흐름문구 43-14 · 시각규격 29절). 쓰는 자리가 모두 이것 하나를 쓴다.
 * at은 위아래 간격만 고른다: form = 글 · 공지의 버튼 줄 위, edit = 댓글 수정, comment = 새 댓글(입력 줄 아래),
 * composer = 채팅 입력칸 바로 위(시각규격 37절 9항 — 위 선까지 상자가 가지므로 guard.reason이 있는 동안 입력칸의 위 선을 뺀다).
 * 토스트가 같은 말을 읽으므로 role="status" · "alert"를 주지 않는다. 저장을 누르면 커서가 이 상자로 온다(guard.intercept).
 */
export function WriteGuardBox({ guard, at, leaveCopy }: { guard: WriteGuard; at: 'form' | 'edit' | 'comment' | 'composer'; leaveCopy: LeaveCopy }) {
  if (!guard.reason) return null;
  return <GuardBox guard={guard} reason={guard.reason} at={at} leaveCopy={leaveCopy} />;
}

/** 돌려준 ref의 칸이 사라질 때 그 안에 초점이 있었으면 옮긴다 — body로 떨어지지 않게. DOM에서 빠지기 직전(레이아웃 정리 단계)에 본다 */
function useHandFocusOver(moveFocus: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const leaving = ref.current;
    return () => {
      if (leaving?.contains(document.activeElement)) moveFocus();
    };
  }, [moveFocus]);
  return ref;
}

function GuardBox({ guard, reason, at, leaveCopy }: { guard: WriteGuard; reason: HoldReason; at: string; leaveCopy: LeaveCopy }) {
  const copy = WRITE_HOLD_COPY[reason].box;
  // 상자가 사라짐(다시 로그인함 · 정지가 풀림) → 그 칸의 저장 버튼, 꺼져 있으면 글 칸 (43-14 ④)
  const wrapRef = useHandFocusOver(guard.focusSave);
  return (
    <div ref={wrapRef} className={s[at]}>
      <div id={guard.boxId} className={s.guard} role="group" tabIndex={-1} aria-label={copy.join(' ')}>
        <InfoBox
          tone={reason === 'suspended' ? 'red' : 'warn'}
          icon="alert"
          action={<Actions key={reason} guard={guard} reason={reason} leaveCopy={leaveCopy} />}
        >
          <Sentences items={copy} />
        </InfoBox>
      </div>
    </div>
  );
}

function Actions({ guard, reason, leaveCopy }: { guard: WriteGuard; reason: HoldReason; leaveCopy: LeaveCopy }) {
  const copyText = useCopyText();
  const confirm = useConfirm();
  // 상자가 바뀌어 누르던 버튼이 없어짐(로그인 풀림 → 다른 계정) → 상자
  const ref = useHandFocusOver(guard.focusBox);

  const showSuspension = async () => {
    // [글 복사] 바로 옆이라 잘못 누르면 글이 사라진다 — 댓글도 묻는다. 지울 글이 없으면 묻지 않는다
    if (guard.text) {
      const ok = await confirm({ ...leaveCopy, cancelLabel: LEAVE_COPY.stay, confirmLabel: LEAVE_COPY.leave, tone: 'danger' });
      if (!ok) return;
    }
    guard.leave();
  };

  return (
    <div ref={ref} className={s.actions}>
      {reason === 'expired' ? (
        <ExternalLinkButton href={paths.login()} size="sm">
          {WRITE_HOLD_BUTTON.login}
        </ExternalLinkButton>
      ) : (
        <Button variant="outline" size="sm" disabled={!guard.text} onClick={() => void copyText(guard.text)}>
          {WRITE_HOLD_BUTTON.copy}
        </Button>
      )}
      {reason === 'suspended' ? (
        <Button variant="outline" size="sm" onClick={() => void showSuspension()}>
          {WRITE_HOLD_BUTTON.suspension}
        </Button>
      ) : null}
    </div>
  );
}
