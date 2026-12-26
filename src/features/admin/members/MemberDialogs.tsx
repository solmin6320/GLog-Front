import { useId, useRef, useState, type FormEvent } from 'react';
import { useMutation } from '@apollo/client/react';
import { MEMBER_ADMIN_ERRORS } from '@/domain/messages';
import { useWriteField } from '@/session';
import { useAction, type AppError } from '@/shared/api';
import { isBlankText, trimBlank, validateRequiredText, VALIDATION_MSG } from '@/shared/lib/validators';
import { Button, Modal, TextArea } from '@/shared/ui';
import { AdminMembersPromote, AdminMembersSuspend, AdminMembersUnsuspend } from './api';
import { COPY, SUSPEND_REASON_MAX, type MemberRow } from './model';
import s from './Members.module.css';

/**
 * 회원 관리의 창 셋 (흐름문구 40-4, 시각규격 27절 3항). 보내는 동안은 닫지 못한다(22-6).
 * - onDone: 됐다 → 창을 닫는다. 줄은 서버 답으로 캐시가 바꾼다
 * - onGone: 그새 상태가 바뀌었거나(CONFLICT) 없는 회원(NOT_FOUND) → 창을 닫고 목록을 다시 받는다
 * - 그 밖의 오류(연결 끊김 · 서버 · 빈도 제한)는 토스트만 띄우고 창과 쓴 사유를 그대로 둔다
 */
export type MemberDialogProps = { row: MemberRow; onClose: () => void; onDone: () => void; onGone: () => void };

const isGone = (e: AppError) => e.code === 'CONFLICT' || e.code === 'NOT_FOUND';

const validateSuspendReason = validateRequiredText(COPY.reasonLabel, SUSPEND_REASON_MAX);

function Facts({ items }: { items: readonly string[] }) {
  return (
    <ul className={s.facts}>
      {items.map((t) => (
        <li key={t}>{t}</li>
      ))}
    </ul>
  );
}

/** [정지] — 사유가 필요한 입력창 (면제 요청 [거절]과 같은 꼴) */
export function SuspendDialog({ row, onClose, onDone, onGone }: MemberDialogProps) {
  const formId = useId();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  useWriteField('short', !isBlankText(reason));

  const showError = (text: string) => {
    setError(text);
    reasonRef.current?.focus();
  };

  const [suspend] = useMutation(AdminMembersSuspend);
  const action = useAction((text: string) => suspend({ variables: { memberId: row.id, reason: text } }), {
    success: COPY.suspend.done,
    errorOverrides: MEMBER_ADMIN_ERRORS.suspend,
    onError: (e) => {
      if (e.code === 'VALIDATION_FAILED') {
        showError(e.field === 'reason' ? VALIDATION_MSG.required(COPY.reasonLabel) : VALIDATION_MSG.tooLong(COPY.reasonLabel, SUSPEND_REASON_MAX));
        return true;
      }
      if (isGone(e)) onGone();
      return false;
    },
  });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (action.pending) return;
    const invalid = validateSuspendReason(reason);
    if (invalid) {
      showError(invalid);
      return;
    }
    if (await action.run(trimBlank(reason))) onDone();
  };

  return (
    <Modal
      open
      size="sm"
      title={COPY.suspend.title(row.member.nickname)}
      locked={action.pending}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" disabled={action.pending} onClick={onClose}>
            취소
          </Button>
          <Button type="submit" form={formId} variant="danger" loading={action.pending}>
            {COPY.suspend.action}
          </Button>
        </>
      }
    >
      <Facts items={COPY.suspend.facts} />
      {/* 첫 커서는 Modal이 사유 칸에 둔다. autoFocus를 쓰면 Modal이 연 버튼을 기억하기 전에 커서가 옮겨 가 닫을 때 돌아가지 못한다 */}
      <form id={formId} className={s.form} onSubmit={(e) => void submit(e)} noValidate>
        <TextArea
          ref={reasonRef}
          label={COPY.reasonLabel}
          required
          rows={3}
          maxLength={SUSPEND_REASON_MAX}
          counter
          hint={COPY.suspend.reasonHint}
          value={reason}
          error={error}
          onChange={(e) => {
            setReason(e.target.value);
            if (error) setError(null);
          }}
        />
      </form>
    </Modal>
  );
}

/** [정지 해제] — 사유 전체를 보여 주는 확인창 */
export function UnsuspendDialog({ row, onClose, onDone, onGone }: MemberDialogProps) {
  const [unsuspend] = useMutation(AdminMembersUnsuspend);
  const action = useAction(() => unsuspend({ variables: { memberId: row.id } }), {
    success: COPY.unsuspend.done,
    errorOverrides: MEMBER_ADMIN_ERRORS.unsuspend,
    onError: (e) => {
      if (isGone(e)) onGone();
      return false;
    },
  });

  return (
    <Modal
      open
      size="sm"
      title={COPY.unsuspend.title(row.member.nickname)}
      locked={action.pending}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" disabled={action.pending} onClick={onClose}>
            취소
          </Button>
          <Button loading={action.pending} onClick={() => void action.run().then((r) => (r ? onDone() : undefined))}>
            {COPY.unsuspend.action}
          </Button>
        </>
      }
    >
      <Facts items={COPY.unsuspend.facts} />
      {row.suspendReason ? (
        <div className={s.box}>
          <p className={s.boxLabel}>{COPY.reasonLabel}</p>
          <p className={s.boxText}>{row.suspendReason}</p>
        </div>
      ) : null}
    </Modal>
  );
}

/** [관리자로 지정] — 이 화면에서 되돌릴 수 없는 확인창 */
export function PromoteDialog({ row, onClose, onDone, onGone }: MemberDialogProps) {
  const [promote] = useMutation(AdminMembersPromote);
  const action = useAction(() => promote({ variables: { memberId: row.id } }), {
    success: COPY.promote.done,
    errorOverrides: MEMBER_ADMIN_ERRORS.promote,
    onError: (e) => {
      if (isGone(e)) onGone();
      return false;
    },
  });

  return (
    <Modal
      open
      size="sm"
      title={COPY.promote.title(row.member.nickname)}
      locked={action.pending}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" disabled={action.pending} onClick={onClose}>
            취소
          </Button>
          <Button variant="danger" loading={action.pending} onClick={() => void action.run().then((r) => (r ? onDone() : undefined))}>
            {COPY.promote.action}
          </Button>
        </>
      }
    >
      <Facts items={COPY.promote.facts} />
    </Modal>
  );
}
