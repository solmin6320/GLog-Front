import { type CSSProperties, type ReactNode, type RefObject, useId, useLayoutEffect, useRef, useState } from 'react';
import {
  USAGE_COPY,
  USAGE_LEVEL_LABEL,
  USAGE_TICKS,
  chartTitle,
  currentText,
  dayPeakTexts,
  dayText,
  hourRangeText,
  noneText,
  peakText,
  slotCounts,
  slotSentence,
  toUsageView,
  usageIndexAt,
  usageLabels,
  usageLines,
  usageNotes,
  usageNumber,
  usageRatio,
  type UsageDay,
  type UsageLevel,
  type UsageNotice,
  type UsageSlot,
  type UsageView,
} from '@/domain/githubUsage';
import { Sentences } from '@/features/Sentences';
import { SlotStepper } from '@/features/SlotStepper';
import { useSlotPicker } from '@/features/useSlotPicker';
import { BigStat, Button, Card, Foot, InfoBox, Pill, SectionHeader, VisuallyHidden, type IconName, type PillTone } from '@/shared/ui';
import s from './GitHubUsage.module.css';

const TITLE_ID = 'admin-github-usage-title';

/**
 * AD-01 GitHub 호출 기록 (흐름문구 51절 · 시각규격 41절, 사용자 결정 2027-01-02 '날마다 한 줄'). 판정 결과 아래 · 전체 팀 위.
 * 화면을 열 때 한 번 받고 타이머를 두지 않는다 — 그래서 '지금'이라고 쓰지 않고 '오후 3시 ~ 4시'를 함께 적는다.
 */
export function GitHubUsageSection({
  view,
  failed,
  loading,
  onRetry,
  titleRef,
}: {
  view: UsageView | null;
  failed: boolean;
  loading: boolean;
  onRetry: () => void;
  /** 위쪽 알림의 [기록 보기]가 커서를 옮길 제목 */
  titleRef: RefObject<HTMLHeadingElement | null>;
}) {
  let body: ReactNode;
  if (view) {
    body = <UsageCard view={view} />;
  } else if (failed) {
    body = <FailedBox loading={loading} onRetry={onRetry} titleRef={titleRef} />;
  } else {
    body = <UsageSkeleton />;
  }
  return (
    <section className={s.section} aria-labelledby={TITLE_ID}>
      <SectionHeader id={TITLE_ID} title={USAGE_COPY.title} right={USAGE_COPY.period} titleRef={titleRef} />
      {body}
    </section>
  );
}

/** 다시 받아 상자가 사라질 때 [다시 시도]에 커서가 있었으면 구역 제목으로 옮긴다. 다른 곳의 커서는 빼앗지 않는다 (51-6) */
function FailedBox({ loading, onRetry, titleRef }: { loading: boolean; onRetry: () => void; titleRef: RefObject<HTMLHeadingElement | null> }) {
  const retryRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const retry = retryRef.current;
    const title = titleRef.current;
    return () => {
      if (retry && retry === document.activeElement) title?.focus();
    };
  }, [titleRef]);
  return (
    <InfoBox
      tone="red"
      icon="alert"
      action={
        <Button ref={retryRef} variant="outline" size="sm" icon="refresh" loading={loading} onClick={onRetry}>
          {USAGE_COPY.retry}
        </Button>
      }
    >
      {USAGE_COPY.failed}
    </InfoBox>
  );
}

/** 위쪽 알림 — 빠듯하거나 다 썼을 때만, 처리 대기 요약 바로 아래 */
export function GitHubUsageNotice({ notice, onGo }: { notice: UsageNotice; onGo: () => void }) {
  return (
    <div className={s.notice}>
      <InfoBox
        tone="warn"
        icon="alert"
        action={
          <Button variant="outline" size="sm" onClick={onGo}>
            {USAGE_COPY.goToRecord}
          </Button>
        }
      >
        <b>{notice.lead}</b>
        {notice.rest ? ` ${notice.rest}` : null}
      </InfoBox>
    </div>
  );
}

const LEVEL_PILL: Record<UsageLevel, { tone: PillTone; icon: IconName }> = {
  ok: { tone: 'ok', icon: 'check' },
  warn: { tone: 'warn', icon: 'alert' },
  full: { tone: 'bad', icon: 'alert' },
};
function LevelPill({ level }: { level: UsageLevel }) {
  return (
    <Pill tone={LEVEL_PILL[level].tone} icon={LEVEL_PILL[level].icon}>
      {USAGE_LEVEL_LABEL[level]}
    </Pill>
  );
}

const ratioStyle = (slot: UsageSlot, view: UsageView) => ({ '--v': usageRatio(slot.value, view) }) as CSSProperties;
const levelClass = (level: UsageLevel | null) => (level === 'full' ? s.full : level === 'warn' ? s.low : '');

/** 가로 막대. 글자가 같은 값을 말하므로 읽기에서는 뺀다 */
function Meter({ slot, view }: { slot: UsageSlot; view: UsageView }) {
  return (
    <span className={s.meter} style={ratioStyle(slot, view)} aria-hidden="true">
      {slot.value > 0 ? <i className={levelClass(slot.level)} /> : null}
    </span>
  );
}

function UsageCard({ view }: { view: UsageView }) {
  const labels = usageLabels(view);
  // 고른 날 · 고른 시간. null이면 7일에서 가장 많이 쓴 날, hour가 null이면 그날 가장 많이 쓴 시간
  const [pick, setPick] = useState<{ date: string; hour: number | null } | null>(null);
  const day = view.days.find((d) => d.date === pick?.date) ?? view.days.find((d) => d.date === view.peak?.date) ?? view.days[0]!;
  const hour = (pick?.date === day.date ? pick.hour : null) ?? day.peak?.hour;
  const picked = day.slots.findIndex((x) => x.hour === hour);
  const peakIndex = day.slots.findIndex((x) => x === day.peak);

  return (
    <Card>
      <div className={s.stats}>
        <Stat label={labels.current} unit={labels.unit} slot={view.current} view={view} text={currentText(view)} />
        <Stat label={labels.peak} unit={labels.unit} slot={view.peak} view={view} text={peakText(view)} />
      </div>
      <p className={`${s.about} ${s.bone}`}>
        <Sentences items={labels.about} />
      </p>
      <div className={s.body}>
        <div className={s.col}>
          <h3 className={`${s.subtitle} ${s.bone}`}>{labels.days}</h3>
          <DayList view={view} picked={day.date} onPick={(date) => setPick({ date, hour: null })} />
        </div>
        <div className={s.col}>
          <HourChart
            key={day.date}
            view={view}
            day={day}
            selected={picked >= 0 ? picked : Math.max(0, peakIndex)}
            onSelect={(i) => setPick({ date: day.date, hour: day.slots[i]!.hour })}
          />
        </div>
      </div>
      <div className={s.notes}>
        {usageNotes(view).map((t) => (
          <Foot key={t}>{t}</Foot>
        ))}
      </div>
    </Card>
  );
}

function Stat({ label, unit, slot, view, text }: { label: string; unit: string; slot: UsageSlot | null; view: UsageView; text: string }) {
  return (
    <div className={s.stat}>
      <div className={s.number}>
        <BigStat
          size="md"
          label={label}
          value={usageNumber(slot?.value)}
          unit={
            <>
              {unit}
              {slot?.level ? (
                <span className={s.numberPill}>
                  <LevelPill level={slot.level} />
                </span>
              ) : null}
            </>
          }
        />
      </div>
      {slot?.level ? (
        <div className={s.statMeter}>
          <Meter slot={slot} view={view} />
        </div>
      ) : null}
      <p className={`${s.when} ${s.bone}`}>{text}</p>
    </div>
  );
}

/** 날마다 한 줄 — 그날 가장 많이 쓴 시간과 그 수. 누르면 그날의 24시간이 막대로 나온다 */
function DayList({ view, picked, onPick }: { view: UsageView; picked: string; onPick: (date: string) => void }) {
  const isLow = (d: UsageDay) => d.peak?.level === 'warn' || d.peak?.level === 'full';
  return (
    <ul className={view.days.some(isLow) ? `${s.days} ${s.withPills}` : s.days}>
      {view.days.map((d) => (
        <li key={d.date} className={s.bone}>
          <button type="button" className={s.day} aria-pressed={d.date === picked} onClick={() => onPick(d.date)}>
            <span className={s.date}>
              <b>{dayText(d)}</b>
              {d.isToday ? ` · ${USAGE_COPY.today}` : null}
            </span>{' '}
            {d.peak ? (
              <>
                <Meter slot={d.peak} view={view} />
                {isLow(d) ? (
                  <span className={s.dayPill}>
                    <LevelPill level={d.peak.level!} />
                  </span>
                ) : null}{' '}
                <span className={s.dayHour}>{dayPeakTexts(d.peak).hour}</span> <span className={s.dayCount}>{dayPeakTexts(d.peak).count}</span>
              </>
            ) : (
              <span className={s.dayNone}>{USAGE_COPY.none}</span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** 고른 날의 24시간 막대 + 고른 시간 줄. 조작은 활동 내역 그래프와 같다(useSlotPicker · SlotStepper). 기록이 있는 시간만 고를 수 있다 */
function HourChart({ view, day, selected, onSelect }: { view: UsageView; day: UsageDay; selected: number; onSelect: (index: number) => void }) {
  const titleId = useId();
  const hintId = useId();
  const { slots, peak } = day;
  const { hitsRef, rowRef, step, spoken, hitsProps, hitRef, hitProps } = useSlotPicker({
    count: slots.length,
    lastIndex: slots.length - 1,
    selected,
    onSelect,
    indexAt: (x, width) => usageIndexAt(x, width, slots),
    sentence: (i) => slotSentence(slots[i]!),
    tips: false,
  });
  const slot = slots[selected];
  return (
    <>
      <h3 className={`${s.subtitle} ${s.bone}`} id={titleId}>
        {chartTitle(day)}
      </h3>
      <div
        ref={hitsRef}
        role="group"
        aria-labelledby={titleId}
        aria-describedby={slot ? hintId : undefined}
        className={`${s.plot} ${s.bone}`}
        data-no-tab-swipe=""
        {...(slot ? hitsProps : null)}
      >
        {usageLines(view).map((l) => (
          <span key={l.ratio} className={l.ratio === 1 ? `${s.line} ${s.lineTop}` : s.line} style={{ '--v': l.ratio } as CSSProperties} aria-hidden="true">
            <span>{usageNumber(l.value)}</span>
          </span>
        ))}
        {day.cells.map((c) => {
          if (c.kind === 'future') return <span key={c.hour} className={s.future} style={{ gridColumn: `span ${c.length}` }} />;
          if (c.kind === 'none') {
            // 기록 없는 시간은 아래 안내가 말한다
            return (
              <span key={c.hour} className={s.none} style={{ gridColumn: `span ${c.length}` }} aria-hidden="true">
                {noneText(c.length)}
              </span>
            );
          }
          const x = slots[c.index]!;
          return (
            <button
              key={c.hour}
              ref={hitRef(c.index)}
              type="button"
              className={c.index === selected ? `${s.hour} ${s.hourPicked}` : s.hour}
              style={ratioStyle(x, view)}
              {...hitProps(c.index)}
            >
              {x.value > 0 ? <i className={`${s.bar} ${levelClass(x.level)}`} /> : <i className={s.zero} />}
              {x === peak && x.value > 0 ? <b className={s.peak}>{usageNumber(x.value)}</b> : null}
            </button>
          );
        })}
      </div>
      <div className={s.axis} aria-hidden="true">
        {USAGE_TICKS.map((t) => (
          <span key={t}>{t}</span>
        ))}
      </div>
      {slot ? (
        <>
          <VisuallyHidden>
            <span id={hintId}>{USAGE_COPY.chartHint}</span>
          </VisuallyHidden>
          <SlotStepper
            rowRef={rowRef}
            className={`${s.pick} ${s.bone}`}
            textClassName={s.pickText}
            label={USAGE_COPY.pickGroup}
            prev={USAGE_COPY.prev}
            next={USAGE_COPY.next}
            index={selected}
            lastIndex={slots.length - 1}
            spoken={spoken}
            onStep={step}
          >
            <PickedText slot={slot} />
          </SlotStepper>
        </>
      ) : null}
    </>
  );
}

function PickedText({ slot }: { slot: UsageSlot }) {
  const { budget, calls } = slotCounts(slot);
  return (
    <>
      <b>{hourRangeText(slot.hour)}</b>{' '}
      {budget ? (
        <>
          <span>{budget}</span>
          <span className={s.dot}> · </span>
        </>
      ) : null}
      <span>{calls}</span>
    </>
  );
}

/** 뼈대가 자리를 잡는 데 쓰는 예시 — 보이지도 읽히지도 않는다 */
const sampleView = () =>
  toUsageView(
    {
      hourlyBudget: 3000,
      hours: Array.from({ length: 168 }, (_, i) => ({
        hour: new Date(Date.UTC(2027, 0, 2, 23 - i)).toISOString().slice(0, 19),
        budgetCalls: 1000,
        graphqlCalls: 1000,
        restCalls: 100,
      })),
    },
    '2027-01-02T23:00:00',
  );

/** 실제 카드를 숨겨 자리를 잡는다 — 폭마다 줄 수가 달라도 받은 뒤와 높이가 같다. 불러오는 중이라는 말은 판정 결과의 뼈대가 한다 (51-6) */
function UsageSkeleton() {
  const [view] = useState(sampleView);
  return (
    <div className={s.skeleton} aria-hidden="true" inert>
      <UsageCard view={view} />
    </div>
  );
}
