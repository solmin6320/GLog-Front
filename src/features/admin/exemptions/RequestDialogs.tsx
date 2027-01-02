import { useId, useRef, useState, type FormEvent } from 'react';
import { useApolloClient, useMutation, useQuery } from '@apollo/client/react';
import { MSG } from '@/domain/messages';
import { useWriteField } from '@/session';
import { useAction } from '@/shared/api';
import { formatWeekRange } from '@/shared/lib/format';
import { isBlankText, trimBlank, validateRequiredText } from '@/shared/lib/validators';
import { Button, InfoBox, Modal, TextArea } from '@/shared/ui';
import { AdminExemptionsApprovalPreviewQuery, AdminExemptionsApprove, AdminExemptionsReject } from './api';
import { ApprovalImpact } from './ImpactSummary';
import { COPY, REJECT_REASON_MAX, exemptionsRefetch, requestLine, type RequestRow } from './model';
import s from './Exemptions.module.css';

const validateRejectReason = validateRequiredText('거절 사유', REJECT_REASON_MAX);

/** 처리 중 사라진 요청이면 목록을 다시 받고 닫는다 */
function useGoneHandler(onClose: () => void) {
  const client = useApolloClient();
  return () => {
    client.refetchQueries({ include: exemptionsRefetch() }).catch(() => undefined);
    onClose();
  };
}

/**
 * ⑦ [승인] — 판정이 끝난 주의 요청(소급, ACC-ADM-09 · E-45). 미리보기 쿼리 → 영향 미리보기형 확인 →
 * approvePersonalExemption(expectedBasis). 판정 전 주의 요청은 이 다이얼로그 없이 바로 승인한다.
 */
export function ApproveDialog({ request, onClose }: { request: RequestRow; onClose: () => void }) {
  const gone = useGoneHandler(onClose);
  const preview = useQuery(AdminExemptionsApprovalPreviewQuery, { variables: { requestId: request.id }, fetchPolicy: 'network-only' });
  const loaded = !preview.loading && !preview.error;
  const p = loaded ? (preview.data?.personalExemptionApprovalPreview ?? null) : undefined;
  const [stale, setStale] = useState(false);

  const [approve] = useMutation(AdminExemptionsApprove);
  const action = useAction(
    (expectedBasis: string | null) =>
      approve({ variables: { requestId: request.id, expectedBasis }, refetchQueries: exemptionsRefetch(), awaitRefetchQueries: true }),
    {
      success: COPY.approved,
      errorOverrides: { NOT_FOUND: COPY.gone },
      onError: (e) => {
        if (e.code === 'PREVIEW_STALE') {
          setStale(true);
          preview.refetch().catch(() => undefined);
          return true;
        }
        if (e.code === 'NOT_FOUND') gone();
        return false;
      },
    },
  );

  const submit = async () => {
    if (p === undefined || action.pending) return;
    setStale(false);
    if (await action.run(p?.basis ?? null)) onClose();
  };

  return (
    <Modal
      open
      size="sm"
      title="면제를 승인할까요?"
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            취소
          </Button>
          <Button onClick={() => void submit()} disabled={p === undefined} loading={action.pending}>
            승인하기
          </Button>
        </>
      }
    >
      <p className={s.lead}>
        {requestLine(request)} · {formatWeekRange(request.weekStart)}
      </p>
      <p className={s.affected}>{COPY.approveRetroLead}</p>
      {preview.error && !preview.loading ? (
        <InfoBox
          tone="red"
          icon="alert"
          action={
            <Button variant="outline" size="sm" icon="refresh" onClick={() => preview.refetch().catch(() => undefined)}>
              다시 시도
            </Button>
          }
        >
          {COPY.previewFailed}
        </InfoBox>
      ) : p === null ? null : (
        <ApprovalImpact p={p} />
      )}
      {stale ? (
        <div className={s.notes}>
          <InfoBox tone="warn" icon="alert" role="alert">
            {MSG.previewStale}
          </InfoBox>
        </div>
      ) : null}
    </Modal>
  );
}

/**
 * ⑦ [거절] — 사유 필수 (ACC-ADM-08 · E-48). 사유는 요청한 팀장의 TM-08 ⑤에 "거절됨 · 사유: …"로 그대로 보인다.
 */
export function RejectDialog({ request, onClose }: { request: RequestRow; onClose: () => void }) {
  const gone = useGoneHandler(onClose);
  const formId = useId();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  useWriteField('short', !isBlankText(reason));

  const [reject] = useMutation(AdminExemptionsReject);
  const action = useAction(
    (text: string) =>
      reject({ variables: { requestId: request.id, reason: text }, refetchQueries: exemptionsRefetch(), awaitRefetchQueries: true }),
    {
      success: COPY.rejected,
      errorOverrides: { NOT_FOUND: COPY.gone },
      onError: (e) => {
        if (e.code === 'NOT_FOUND') gone();
        return false;
      },
    },
  );

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (action.pending) return;
    const invalid = validateRejectReason(reason);
    if (invalid) {
      setError(invalid);
      reasonRef.current?.focus();
      return;
    }
    if (await action.run(trimBlank(reason))) onClose();
  };

  return (
    <Modal
      open
      size="sm"
      title="면제 요청을 거절할까요?"
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            취소
          </Button>
          <Button type="submit" form={formId} variant="danger" loading={action.pending}>
            거절
          </Button>
        </>
      }
    >
      <p className={s.lead}>
        {requestLine(request)} · {formatWeekRange(request.weekStart)}
      </p>
      {/* 첫 커서는 Modal이 사유 칸에 둔다. autoFocus를 쓰면 Modal이 연 버튼을 기억하기 전에 커서가 옮겨 가 닫을 때 돌아가지 못한다 */}
      <form id={formId} className={s.form} onSubmit={(e) => void submit(e)} noValidate>
        <TextArea
          ref={reasonRef}
          label="거절 사유"
          required
          rows={3}
          maxLength={REJECT_REASON_MAX}
          counter
          hint="요청한 팀장에게 이 사유가 그대로 보여요."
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
