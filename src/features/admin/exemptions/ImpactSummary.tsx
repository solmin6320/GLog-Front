import { useState } from 'react';
import type { PenaltyChange } from '@/gql/graphql';
import { Sentences } from '@/features/Sentences';
import { formatWeekRange } from '@/shared/lib/format';
import type { DateString } from '@/shared/lib/kst';
import { Button, InfoBox, Skeleton } from '@/shared/ui';
import { PENALTY_CHANGE_LABEL, WARNING_COMPARE_ON_HOLD, warningCountChange } from '../warnings/model';
import { COPY, judgmentChangeText, judgmentCounts, keptText, splitImpacts, type ApprovalPreview, type PeriodPreview } from './model';
import s from './Exemptions.module.css';

type PeriodImpactRow = PeriodPreview['changes'][number];

const penaltyClass = (c: PenaltyChange) => (c === 'ENTER' ? s.enter : c === 'RELEASE' ? s.release : undefined);

function FrozenNote() {
  return (
    <div className={s.notes}>
      <InfoBox tone="warn" icon="lock">
        <Sentences items={COPY.frozen} />
      </InfoBox>
    </div>
  );
}

/** 바뀌는 판정. 옮기기는 주가 둘일 수 있어 주를 함께 적는다 */
function Judgments({ row, withWeek }: { row: PeriodImpactRow; withWeek: boolean }) {
  return row.judgments.map((j) => (
    <span key={j.weekStart} className={s.judgment}>
      {judgmentChangeText(j, withWeek)}
    </span>
  ));
}

function ImpactRow({ row, withWeek }: { row: PeriodImpactRow; withWeek: boolean }) {
  const onHold = row.warningCountBefore === null || row.warningCountAfter === null;
  return (
    <div className={s.previewRow}>
      <dt>
        <span className={s.name}>{row.member.nickname}</span>
        <Judgments row={row} withWeek={withWeek} />
      </dt>
      <dd>
        {onHold ? (
          <span className={s.onHold}>{WARNING_COMPARE_ON_HOLD}</span>
        ) : (
          `경고 ${warningCountChange(row.warningCountBefore, row.warningCountAfter)}`
        )}
        {row.penaltyChange !== 'NONE' ? (
          <span className={`${s.penalty} ${penaltyClass(row.penaltyChange)}`}>벌칙 대상 {PENALTY_CHANGE_LABEL[row.penaltyChange]}</span>
        ) : null}
      </dd>
    </div>
  );
}

/** 경고가 그대로인 회원 — 접어 두고, 펴면 이름과 판정만 보인다 */
function UnchangedMembers({ rows, withWeek }: { rows: PeriodImpactRow[]; withWeek: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={s.rest}>
      <Button variant="outline" size="xs" icon={open ? undefined : 'chevD'} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? COPY.hideRest : COPY.showRest(rows.length)}
      </Button>
      {open ? (
        <dl className={s.previewTable}>
          {rows.map((row) => (
            <div key={row.member.id} className={s.previewRow}>
              <dt className={s.name}>{row.member.nickname}</dt>
              <dd>
                <Judgments row={row} withWeek={withWeek} />
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

/**
 * 영향 미리보기형 (공통 요소) — 면제 기간 등록(to) · 옮기기(from + to) · 삭제(from)가 한 모양을 쓴다.
 * 판정이 바뀌는 회원 수를 먼저, 그 가운데 경고 수나 벌칙 대상까지 바뀌는 회원을 한 줄씩 보인다. 계산만 하고 아무것도 바꾸지 않는다.
 */
export function PeriodImpact({ p, from, to }: { p: PeriodPreview | undefined; from?: DateString; to?: DateString }) {
  if (!p) {
    return (
      <section aria-label="재계산 미리보기" aria-busy>
        <Skeleton height={16} />
      </section>
    );
  }
  const moving = from !== undefined && to !== undefined;
  const { movedCount, enterCount, rows, rest } = splitImpacts(p.changes);
  const counts = [from, to].flatMap((week) => {
    const text = week !== undefined ? judgmentCounts(p.changes, week) : null;
    return week !== undefined && text ? [{ week, text }] : [];
  });
  const kept = keptText(p);
  const lead = from === undefined ? COPY.createLead : !moving ? COPY.deleteLead : counts.some((c) => c.week === from) ? COPY.moveLead : COPY.moveNewOnlyLead;

  return (
    <section aria-label="재계산 미리보기" className={s.impact}>
      {p.changes.length > 0 ? (
        <p className={s.lead}>
          <Sentences items={lead} />
        </p>
      ) : null}
      <p className={s.affected}>{COPY.affected(p.changes.length)}</p>
      {from !== undefined
        ? counts.map((c) => (
            <p key={c.week} className={s.count}>
              {moving ? `${formatWeekRange(c.week)} · ${c.text}` : c.text}
            </p>
          ))
        : null}
      {kept ? <p className={s.count}>{kept}</p> : null}
      {enterCount > 0 ? (
        <div className={s.enterNote}>
          <InfoBox tone="red" icon="alert">
            {COPY.entersPenalty(enterCount)}
          </InfoBox>
        </div>
      ) : null}
      {p.changes.length > 0 ? <p className={s.listCaption}>{COPY.moved(movedCount)}</p> : null}
      {rows.length > 0 ? (
        <dl className={s.previewTable}>
          {rows.map((row) => (
            <ImpactRow key={row.member.id} row={row} withWeek={moving} />
          ))}
        </dl>
      ) : null}
      {rest.length > 0 ? <UnchangedMembers rows={rest} withWeek={moving} /> : null}
      {p.changes.some((c) => c.frozenByFulfillment) ? <FrozenNote /> : null}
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
        <FrozenNote />
      ) : null}
    </section>
  );
}
