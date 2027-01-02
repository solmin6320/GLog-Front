import type { PenaltyChange } from '@/gql/graphql';
import { InfoBox, Skeleton } from '@/shared/ui';
import { PENALTY_CHANGE_LABEL, warningCountChange } from '../warnings/model';
import { COPY, type ApprovalPreview, type PeriodPreview } from './model';
import s from './Exemptions.module.css';

type Change = PeriodPreview['changes'][number];
/** 보류 중인 주가 있으면 경고 수를 비교할 수 없다 */
const isUnknown = (c: Change) => c.warningCountBefore === null || c.warningCountAfter === null;
/** 서버는 판정이 바뀌는 회원을 모두 준다. 경고 수나 벌칙 대상까지 바뀌는 회원인지 */
const isMoved = (c: Change) => !isUnknown(c) && (c.warningCountBefore !== c.warningCountAfter || c.penaltyChange !== 'NONE');

const penaltyClass = (c: PenaltyChange) => (c === 'ENTER' ? s.enter : c === 'RELEASE' ? s.release : undefined);

/**
 * 영향 미리보기형 (공통 요소) — 면제 기간 등록 · 수정 · 삭제. 판정이 바뀌는 회원 수와,
 * 그중 경고 수나 벌칙 대상이 바뀌는 회원만 한 줄씩 보여 준다. 비교할 수 없는 회원은 줄만 남기고 세지 않는다. 계산만 하고 아무것도 바꾸지 않는다.
 */
export function PeriodImpact({ p }: { p: PeriodPreview | undefined }) {
  if (!p) {
    return (
      <section aria-label="재계산 미리보기" aria-busy className={s.previewTable}>
        <Skeleton height={16} />
      </section>
    );
  }
  const frozen = p.changes.some((c) => c.frozenByFulfillment);
  const moved = p.changes.filter(isMoved);
  const rows = p.changes.filter((c) => isMoved(c) || isUnknown(c));
  return (
    <section aria-label="재계산 미리보기">
      <p className={s.lead}>{COPY.retroLead}</p>
      <p className={s.affected}>{COPY.affected(p.affectedMemberCount)}</p>
      {moved.length === 0 ? <p className={rows.length === 0 ? s.muted : s.listCaption}>{COPY.noChange}</p> : <p className={s.listCaption}>{COPY.changedCaption(moved.length)}</p>}
      {rows.length === 0 ? null : (
        <dl className={s.previewTable}>
          {rows.map((c) => (
            <div key={c.member.id} className={s.previewRow}>
              <dt>{c.member.nickname}</dt>
              <dd>
                {isUnknown(c)
                  ? warningCountChange(c.warningCountBefore, c.warningCountAfter)
                  : `경고 ${warningCountChange(c.warningCountBefore, c.warningCountAfter)}`}
                {c.penaltyChange !== 'NONE' ? (
                  <span className={penaltyClass(c.penaltyChange)}> · 벌칙 대상 {PENALTY_CHANGE_LABEL[c.penaltyChange]}</span>
                ) : null}
              </dd>
            </div>
          ))}
        </dl>
      )}
      {frozen ? (
        <div className={s.notes}>
          <InfoBox tone="warn" icon="lock">
            {COPY.frozen}
          </InfoBox>
        </div>
      ) : null}
    </section>
  );
}

/** 영향 미리보기형 — 개인 면제 소급 승인 한 명 (E-45) */
export function ApprovalImpact({ p }: { p: ApprovalPreview | undefined }) {
  return (
    <section aria-label="재계산 미리보기" aria-busy={p ? undefined : true}>
      <dl className={s.previewTable}>
        <div className={s.previewRow}>
          <dt>경고</dt>
          <dd>{p ? warningCountChange(p.warningCountBefore, p.warningCountAfter) : <Skeleton width={64} height={16} />}</dd>
        </div>
        <div className={s.previewRow}>
          <dt>벌칙 대상</dt>
          <dd className={p ? penaltyClass(p.penaltyChange) : undefined}>
            {p ? PENALTY_CHANGE_LABEL[p.penaltyChange] : <Skeleton width={48} height={16} />}
          </dd>
        </div>
        <div className={s.previewRow}>
          <dt>다시 계산되는 주</dt>
          <dd>{p ? `${p.affectedWeekCount}개 주` : <Skeleton width={48} height={16} />}</dd>
        </div>
      </dl>
      {p?.frozenByFulfillment ? (
        <div className={s.notes}>
          <InfoBox tone="warn" icon="lock">
            {COPY.frozen}
          </InfoBox>
        </div>
      ) : null}
    </section>
  );
}
