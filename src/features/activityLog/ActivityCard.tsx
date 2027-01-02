import {
  Fragment,
  type CSSProperties,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { skipToken, useQuery } from '@apollo/client/react';
import {
  ACTIVITY_COPY,
  ACTIVITY_KINDS,
  type ActivityKind,
  type ActivityPeriod,
  type ActivityView,
  type SlotView,
  columnCount,
  countText,
  detailSlotText,
  monthTicksShort,
  periodRangeText,
  slotCounts,
  slotIndexAt,
  slotKindText,
  slotSentence,
  slotTitle,
  summarySentence,
  tickLabels,
  toActivityView,
  totalParts,
  totalText,
} from '@/domain/activityLog';
import { BANNER_TEXT, GRASS_TODAY_NOTE_SENTENCES } from '@/domain/banner';
import type { ActivityLogQueryQuery } from '@/gql/graphql';
import { useClock } from '@/session';
import { asOfLabel } from '@/shared/lib/format';
import { paths } from '@/shared/lib/paths';
import { Button, Card, Foot, InfoBox, LinkButton, Modal, Skeleton, useSlideMark, VisuallyHidden } from '@/shared/ui';
// 전환 버튼은 Segmented 모양 그대로, 역할만 토글 버튼 묶음(28-2) — 칸 · 눌림 클래스를 그대로 쓴다 (16-5 V7)
import seg from '@/shared/ui/Segmented/Segmented.module.css';
import { SlotStepper } from '../SlotStepper';
import { useSlotPicker } from '../useSlotPicker';
import { ActivityLogQuery, MemberActivityLogQuery } from './api';
import s from './activityLog.module.css';

/** 내 것 · 남의 것이 같이 쓰는 값. grassRefreshing은 내 것에만 있고 카드가 그리지 않는다 */
type Log = Omit<ActivityLogQueryQuery['myActivityLog'], 'grassRefreshing'>;

/** 버튼 차례는 짧은 기간부터. 처음 눌려 있는 것은 [올해] (사용자 결정 2026-12-22) */
const PERIODS: readonly ActivityPeriod[] = ['THIS_WEEK', 'THIS_YEAR'];
const FIRST_PERIOD: ActivityPeriod = 'THIS_YEAR';

/** 문장 단위 줄바꿈 (시각규격 16-6) — 홈 Sentences와 같은 규칙 */
function Sentences({ items, joiner = ' ' }: { items: readonly string[]; joiner?: string }) {
  return items.map((t, i) => (
    <Fragment key={t}>
      {i > 0 ? joiner : null}
      <span className={s.sent}>{t}</span>
    </Fragment>
  ));
}

function useReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduce, setReduce] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const on = () => setReduce(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return reduce;
}

/** 카드가 화면에 30% 이상 들어왔는가 — 한 번 true가 되면 그대로 (16-5 움직임 ①) */
function useSeenOnce(ref: React.RefObject<HTMLElement | null>): boolean {
  const [seen, setSeen] = useState(() => typeof window !== 'undefined' && !('IntersectionObserver' in window));
  useEffect(() => {
    if (seen || !ref.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting && e.intersectionRatio >= 0.3)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold: [0, 0.3] },
    );
    io.observe(ref.current);
    return () => io.disconnect();
  }, [ref, seen]);
  return seen;
}

/**
 * 달 눈금을 숫자만 쓸지 — 그래프 자리 폭 · 간격과 '12월' 글자 폭을 재서 정한다(16-12 ②).
 * 견본(.probe)은 글자가 CSS content라 화면 읽기 · 복사에 나오지 않는다. 글꼴이 늦게 와 글자 폭이 바뀌어도 다시 잰다
 */
function useMonthTicksShort(ref: React.RefObject<HTMLElement | null>): boolean {
  const [short, setShort] = useState(false);
  useLayoutEffect(() => {
    const plotEl = ref.current;
    const labelEl = plotEl?.firstElementChild;
    if (!plotEl || !labelEl) return;
    const measure = () => {
      const plot = plotEl.getBoundingClientRect().width;
      const label = labelEl.getBoundingClientRect().width;
      // 가려진 동안(폭 0)에는 앞 값을 둔다 — 다시 보일 때 눈금이 깜박이지 않게
      if (plot <= 0 || label <= 0) return;
      setShort(monthTicksShort(plot, parseFloat(getComputedStyle(plotEl).columnGap) || 0, label));
    };
    measure();
    if (!('ResizeObserver' in window)) return;
    const ro = new ResizeObserver(measure);
    ro.observe(plotEl);
    ro.observe(labelEl);
    return () => ro.disconnect();
  }, [ref]);
  return short;
}

/**
 * 활동 내역 카드 (CM-01 ⑥ · PR-01, 흐름문구 28절 · 28-15 · 33절 W2~W8 · 시각규격 16-5 · 16-12). 홈 · 내 프로필 · 남의 프로필이 같이 쓴다.
 * - [일주일] / [올해] 토글(처음은 올해, 기억하지 않음). 기간마다 따로 받아 캐시에 둔다 — 한 번 받은 기간은 바로 그린다.
 * - 따로 부르고 실패해도 카드만 바뀐다(28-4). 남의 프로필은 memberActivityLog(캐시만).
 * - standalone(팀 없는 홈, 28-2 C): ②가 없으므로 기준 시각 · 반영 안내 · 잔디 상태 문장을 카드에 둔다. [새로고침]은 없다(P1).
 */
export function ActivityCard({
  memberId,
  standalone = false,
  ruleNoticeId = null,
  onAsOf,
  className,
}: {
  memberId?: string;
  standalone?: boolean;
  ruleNoticeId?: string | null;
  /** standalone 카드에 보이는 기준 시각 글자가 바뀔 때 — 화면이 useGrassLive에 넘긴다(흐름문구 43-7) */
  onAsOf?: (asOf: string | null) => void;
  className?: string;
}) {
  const [period, setPeriod] = useState<ActivityPeriod>(FIRST_PERIOD);
  const mine = useQuery(ActivityLogQuery, memberId ? skipToken : { variables: { period } });
  const theirs = useQuery(MemberActivityLogQuery, memberId ? { variables: { memberId, period } } : skipToken);
  const q = memberId ? theirs : mine;
  const raw = memberId ? theirs.data?.memberActivityLog : mine.data?.myActivityLog;
  // 기간을 바꾸는 중에 앞 기간 값을 그리지 않는다
  const log = raw && raw.period === period ? raw : undefined;

  const probeRef = useRef<HTMLDivElement>(null);
  const shortTicks = useMonthTicksShort(probeRef);

  const titleId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const seen = useSeenOnce(wrapRef);
  const reduce = useReducedMotion();
  const toggleRef = useRef<HTMLDivElement>(null);
  useSlideMark(toggleRef, '[aria-pressed="true"]', '::before');
  const [detailOpen, setDetailOpen] = useState(false);
  // 고른 날 · 고른 달 — 문지르기 · 이전/다음 버튼 · 키보드가 같이 쓴다. null = 오늘 · 이번 달(바뀌면 새 오늘을 따라간다).
  // 둘은 서로 넘기지 않는다(28-15 ②)
  const [picked, setPicked] = useState<Record<ActivityPeriod, string | null>>({ THIS_WEEK: null, THIS_YEAR: null });
  const pick = (key: string | null) => setPicked((p) => ({ ...p, [period]: key }));

  const copy = ACTIVITY_COPY.period[period];
  const view = log ? toActivityView(log) : null;
  const summary = log && view ? summarySentence(log, view) : null;

  // 다시 받은 값에 고른 칸이 없으면(주 · 해가 바뀜) 오늘 · 이번 달
  const pickedKey = picked[period];
  const pickedIndex = view && pickedKey !== null ? view.slots.findIndex((d) => d.key === pickedKey) : -1;
  if (view && pickedKey !== null && pickedIndex < 0) pick(null);

  // 요약은 회원이 기간을 바꿨을 때만 읽는다(43-7). 뒤에서 값만 바뀌면 읽히지 않는 자리(보통 글)로 옮긴다.
  // turned = 기간을 바꾸고 아직 읽지 않음 · spoken = aria-live 자리에 넣은 문장
  const [turned, setTurned] = useState(false);
  const [spoken, setSpoken] = useState<string | null>(null);
  if (summary !== null && turned) {
    setTurned(false);
    setSpoken(summary);
  } else if (summary !== null && spoken !== null && spoken !== summary) {
    setSpoken(null);
  }
  const choosePeriod = (p: ActivityPeriod) => {
    // 이미 눌린 버튼을 다시 누르면 아무 일도 없다(28-2)
    if (p === period) return;
    setPeriod(p);
    setTurned(true);
    setSpoken(null);
    // [올해]로 가면 이번 달에서 시작한다. 고른 날은 [일주일]로 돌아와도 그대로다(28-15 ②)
    if (p === 'THIS_YEAR') setPicked((prev) => ({ ...prev, THIS_YEAR: null }));
  };

  let body: ReactNode;
  if (log && view) {
    body = (
      <>
        <Chart
          key={log.period}
          view={view}
          shortTicks={shortTicks}
          motion={reduce ? 'off' : seen ? 'play' : 'wait'}
          selected={pickedIndex >= 0 ? pickedIndex : view.nowIndex}
          onSelect={(i) => {
            const d = view.slots[i];
            if (d) pick(d.isNow ? null : d.key);
          }}
        />
        {view.empty ? (
          <p className={s.empty} aria-hidden="true">
            {copy.empty}
          </p>
        ) : null}
        {view.unknownDays > 0 ? <p className={s.note}>{ACTIVITY_COPY.partialUnknown(view.unknownDays)}</p> : null}
        <div className={s.foot}>
          <div className={s.footLeft}>{standalone ? <StandaloneNote log={log} ruleNoticeId={ruleNoticeId} /> : null}</div>
          <Button variant="outline" size="xs" className={s.more} aria-haspopup="dialog" onClick={() => setDetailOpen(true)}>
            {ACTIVITY_COPY.more}
            <VisuallyHidden>{ACTIVITY_COPY.moreSuffix(period)}</VisuallyHidden>
          </Button>
        </div>
        <Modal open={detailOpen} onClose={() => setDetailOpen(false)} title={copy.title}>
          <Detail log={log} view={view} />
        </Modal>
      </>
    );
  } else if (q.error) {
    body = (
      <InfoBox
        tone="mute"
        icon="alert"
        role="alert"
        action={
          <Button variant="outline" size="sm" icon="refresh" onClick={() => void q.refetch().catch(() => undefined)}>
            {ACTIVITY_COPY.retry}
          </Button>
        }
      >
        {ACTIVITY_COPY.failed}
      </InfoBox>
    );
  } else {
    body = <LoadingBody standalone={standalone} />;
  }

  return (
    <div ref={wrapRef} className={className}>
      <Card as="section" className={s.card} aria-labelledby={titleId}>
        <div className={s.head}>
          <div className={s.titleGroup}>
            <h2 className={s.title} id={titleId}>
              {copy.title}
            </h2>
            {log ? <span className={s.range}>{periodRangeText(log)}</span> : null}
            {standalone && log ? <AsOf updatedAt={log.grassUpdatedAt} onChange={onAsOf} /> : null}
            {!log && !q.error ? <HeadHold period={period} standalone={standalone} /> : null}
          </div>
          <div ref={toggleRef} role="group" aria-label={ACTIVITY_COPY.periodGroup} className={s.toggle} data-no-tab-swipe="">
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={p === period}
                className={p === period ? `${seg.item} ${seg.on}` : seg.item}
                onClick={() => choosePeriod(p)}
              >
                {ACTIVITY_COPY.period[p].label}
              </button>
            ))}
          </div>
        </div>
        {/* 둘 중 한 곳에만 있다 — 두 번 읽히지 않게 */}
        {summary !== null && spoken === null ? <p className="visually-hidden">{summary}</p> : null}
        <p className="visually-hidden" aria-live="polite">
          {spoken}
        </p>
        <div className={`${s.act} ${s.year} ${s.probe}`} aria-hidden="true">
          <div ref={probeRef}>
            <span />
          </div>
        </div>
        {body}
      </Card>
    </div>
  );
}

/** 받는 동안 기간 · 기준 시각의 자리만 — 받은 뒤 전환 버튼 줄이 밀리지 않게 (16-5 V8 '정상과 같은 높이') */
function HeadHold({ period, standalone }: { period: ActivityPeriod; standalone: boolean }) {
  return (
    <>
      <span aria-hidden="true" className={period === 'THIS_WEEK' ? s.holdWeek : s.holdYear} />
      {standalone ? <span aria-hidden="true" className={s.holdAsOf} /> : null}
    </>
  );
}

/**
 * 그래프 뼈대 — 정상과 같은 높이(16-5 V8). 제목 · 전환 버튼은 그대로 보인다.
 * 바닥 줄은 실제 글자를 보이지 않게 두어 높이를 잡는다 — 반영 안내가 몇 줄로 꺾이는지는 폭마다 다르다
 */
function LoadingBody({ standalone }: { standalone: boolean }) {
  return (
    <div className={s.skeleton} role="status" aria-busy="true">
      <VisuallyHidden>{ACTIVITY_COPY.loading}</VisuallyHidden>
      <Skeleton height="100%" radius={8} />
      <div className={`${s.foot} ${s.footHold}`} aria-hidden="true">
        <div className={s.footLeft}>{standalone ? <GrassNote /> : null}</div>
        <Button variant="outline" size="xs" className={s.more} disabled>
          {ACTIVITY_COPY.more}
        </Button>
      </div>
    </div>
  );
}

/**
 * 화면 전체가 뼈대일 때 이 카드의 자리 (시각규격 8절 C-8) — 카드가 스스로 받는 동안과 같은 모양 · 같은 높이라 이어서 그려도 밀리지 않는다.
 * 읽기에서 숨긴 자리(aria-hidden) 안에서만 쓴다. 전환 버튼은 모양만 있고 누를 수 없다.
 */
export function ActivityCardSkeleton({ className }: { className?: string }) {
  return (
    <div className={className} aria-hidden="true">
      <Card className={s.card}>
        <div className={s.head}>
          <div className={s.titleGroup}>
            <span className={s.title}>{ACTIVITY_COPY.period[FIRST_PERIOD].title}</span>
            <HeadHold period={FIRST_PERIOD} standalone={false} />
          </div>
          <div className={s.toggle}>
            {PERIODS.map((p) => (
              <span key={p} className={p === FIRST_PERIOD ? `${seg.item} ${seg.on}` : seg.item}>
                {ACTIVITY_COPY.period[p].label}
              </span>
            ))}
          </div>
        </div>
        <LoadingBody standalone={false} />
      </Card>
    </div>
  );
}

/** C 홈의 기준 시각 — ②와 같은 꼴 '오늘 오전 0시 21분 기준' (28-2) */
function AsOf({ updatedAt, onChange }: { updatedAt: string | null; onChange?: (asOf: string | null) => void }) {
  const clock = useClock();
  const text = asOfLabel(updatedAt, clock.now);
  useEffect(() => onChange?.(text), [onChange, text]);
  return text ? <span className={s.asOf}>{text}</span> : null;
}

/**
 * C 홈 바닥 왼쪽 줄 (28-4 · 28-5 'C 전용 아래 줄'). 한 줄만 — 배너 우선순위와 같은 차례 E-39 → E-32 → E-08 → 반영 안내
 */
function StandaloneNote({ log, ruleNoticeId }: { log: Log; ruleNoticeId: string | null }) {
  if (log.contributionsHidden) {
    return (
      <div className={s.hiddenNote}>
        <Foot>{BANNER_TEXT.privateContribution}</Foot>
        <LinkButton to={ruleNoticeId ? paths.notice(ruleNoticeId) : paths.notices()} variant="outline" size="xs">
          설정 방법
        </LinkButton>
      </div>
    );
  }
  if (log.grassStatus === 'FAILED') return <Foot>GitHub 잔디를 불러오지 못했어요.</Foot>;
  if (log.grassStatus === 'IDENTITY_MISMATCH') return <Foot>{BANNER_TEXT.grassIdentity}</Foot>;
  return <GrassNote />;
}

/** 반영 안내 두 문장 — 정상 바닥 줄과 뼈대가 같이 쓴다 */
function GrassNote() {
  return (
    <Foot>
      <Sentences items={GRASS_TODAY_NOTE_SENTENCES} />
    </Foot>
  );
}

type Motion = 'wait' | 'play' | 'done' | 'off';
const STAGGER: Record<ActivityPeriod, number> = { THIS_WEEK: 50, THIS_YEAR: 26 };

/** 막대 묶음 한 벌. 기간이 바뀌면 key로 새로 그려 다시 오른다. 같은 기간 값만 바뀌면 그대로(새 높이로 바로) — 16-5 움직임 */
function useMotion(motion: Motion, view: ActivityView): Motion {
  const [done, setDone] = useState(false);
  const playing = motion === 'play' && !done;
  const lastIndex = view.slots.length - 1;
  const period = view.period;
  useEffect(() => {
    if (!playing) return;
    // 마지막 막대 시작 + 540 · 가장 큰 날 숫자 +465+160 (주 0.93s · 올해 0.91s, 사용자 결정 2026-12-25)
    const id = setTimeout(() => setDone(true), lastIndex * STAGGER[period] + 665);
    return () => clearTimeout(id);
  }, [playing, lastIndex, period]);
  if (motion === 'off') return 'off';
  if (done) return 'done';
  return motion;
}

function Chart({
  view,
  shortTicks,
  motion: wanted,
  selected,
  onSelect,
}: {
  view: ActivityView;
  shortTicks: boolean;
  motion: Motion;
  selected: number;
  onSelect: (index: number) => void;
}) {
  const motion = useMotion(wanted, view);
  const copy = ACTIVITY_COPY.period[view.period];
  const n = view.slots.length;
  const columns = columnCount(view);
  const ticks = tickLabels(view, shortTicks);
  const hintId = useId();
  const actRef = useRef<HTMLDivElement>(null);
  const { tip, hitsRef, rowRef, step, spoken, closeHover, hitsProps, hitRef, hitProps } = useSlotPicker({
    count: n,
    lastIndex: view.nowIndex,
    selected,
    onSelect,
    indexAt: (x, width, gap) => slotIndexAt(x, width, gap, columns, view.nowIndex),
    sentence: (i) => slotSentence(view.slots[i]!),
  });

  // 다시 받은 값에서 해 · 주가 바뀌면 열려 있던 칸이 없을 수 있다
  const tipSlot = tip ? view.slots[tip.index] : undefined;
  const vars = { '--n': columns, '--stag': `${STAGGER[view.period]}ms` } as CSSProperties;
  return (
    <>
      <div
        ref={actRef}
        data-no-tab-swipe=""
        className={`${s.act} ${view.period === 'THIS_WEEK' ? s.week : s.year} ${view.period === 'THIS_YEAR' && shortTicks ? s.short : ''}`}
        data-motion={motion}
        style={vars}
        onPointerLeave={closeHover}
      >
        <div role="group" aria-label={copy.chartGroup} aria-describedby={hintId} className={s.grid}>
          <div aria-hidden="true">
            {ACTIVITY_KINDS.map((k) => (
              <Row key={k.key} kind={k.key} view={view} />
            ))}
            <div className={`${s.row} ${s.axisRow}`}>
              <div className={s.label} />
              <div className={s.axis}>
                {view.slots.map((d, i) => (
                  <span key={d.key} className={`${s.tick} ${d.isFuture ? s.tickFuture : ''} ${d.isNow ? s.tickToday : ''}`}>
                    <span>{ticks[i]}</span>
                  </span>
                ))}
              </div>
            </div>
          </div>
          <div ref={hitsRef} className={s.hits} {...hitsProps}>
            {view.slots.map((d, i) => (
              <button
                key={d.key}
                ref={hitRef(i)}
                type="button"
                className={`${s.hit} ${tip?.index === i ? s.hitOn : ''} ${i === selected ? s.hitPicked : ''}`}
                {...hitProps(i)}
              />
            ))}
          </div>
        </div>
        <VisuallyHidden>
          <span id={hintId}>{copy.chartHint}</span>
        </VisuallyHidden>
        {tip && tipSlot ? <Tooltip slot={tipSlot} index={tip.index} actRef={actRef} /> : null}
      </div>
      <PickedSlot rowRef={rowRef} view={view} selected={selected} spoken={spoken} onStep={step} />
    </>
  );
}

/**
 * '고른 날' · '고른 달' 줄 — ‹ 이름 · 세 종류 › (사용자 결정 2026-12-22). 767 이하와 손가락이 주 입력인 기기에서만 보인다(CSS).
 */
function PickedSlot({
  rowRef,
  view,
  selected,
  spoken,
  onStep,
}: {
  rowRef: React.RefObject<HTMLDivElement | null>;
  view: ActivityView;
  selected: number;
  spoken: string | null;
  onStep: (to: number) => void;
}) {
  const slot = view.slots[selected]!;
  const copy = ACTIVITY_COPY.period[view.period];
  return (
    <SlotStepper
      rowRef={rowRef}
      className={s.dayRow}
      textClassName={s.dayText}
      label={copy.pickGroup}
      prev={copy.prev}
      next={copy.next}
      index={selected}
      lastIndex={view.nowIndex}
      spoken={spoken}
      onStep={onStep}
    >
      <b>{slotTitle(slot)}</b>{' '}
      <span>
        {slotCounts(slot).map((t, i) => (
          <Fragment key={t}>
            {i > 0 ? <span className={s.dot}> · </span> : null}
            {t}
          </Fragment>
        ))}
      </span>
    </SlotStepper>
  );
}

const SWATCH: Record<ActivityKind, string> = { contribution: s.swG!, record: s.swR!, comment: s.swC! };

function Row({ kind, view }: { kind: ActivityKind; view: ActivityView }) {
  const k = ACTIVITY_KINDS.find((x) => x.key === kind)!;
  const max = view.maxima[kind];
  const peak = view.peaks[kind];
  return (
    <div className={s.row}>
      <div className={s.label}>
        <i className={`${s.sw} ${SWATCH[kind]}`} />
        <span className={s.name}>{k.name}</span>
        <b className={s.total}>{totalText(kind, view.totals[kind])}</b>
      </div>
      <div className={s.plot}>
        {view.slots.map((d, i) => {
          const cls = `${s.col} ${d.isFuture ? s.colFuture : ''}`;
          if (d.isFuture) return <span key={d.key} className={cls} />;
          if (kind === 'contribution' && d.contributionUnknown) {
            return (
              <span key={d.key} className={cls}>
                <span className={s.unknown}>—</span>
              </span>
            );
          }
          if (kind === 'contribution' && d.beforeJoin) {
            return (
              <span key={d.key} className={cls}>
                <i className={s.beforeJoin} />
              </span>
            );
          }
          const v = d.values[kind] ?? 0;
          if (v <= 0 || max <= 0) {
            return (
              <span key={d.key} className={cls}>
                <i className={s.zero} />
              </span>
            );
          }
          const style = { '--h': (v / max).toFixed(3), '--i': i } as CSSProperties;
          return (
            <span key={d.key} className={cls}>
              <i className={`${s.bar} ${SWATCH[kind]}`} style={style} />
              {peak?.index === i ? (
                <em className={s.peak} style={style}>
                  {countText(peak.value)}
                </em>
              ) : null}
            </span>
          );
        })}
      </div>
    </div>
  );
}

/**
 * 말풍선 — 열 가운데 위, 차트 위 끝에서 8 겹쳐 뜬다. 카드 안쪽 끝 8에서 멈추고 꼬리는 열 가운데 그대로(16-5).
 * 버튼 이름과 같은 글자라 화면 읽기에서는 숨긴다
 */
function Tooltip({ slot, index, actRef }: { slot: SlotView; index: number; actRef: React.RefObject<HTMLDivElement | null> }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);
  // 열려 있는 동안 값이 바뀌면 폭도 바뀌므로 다시 잰다
  const sentence = slotSentence(slot);
  useLayoutEffect(() => {
    const el = ref.current;
    const card = actRef.current?.closest('[data-card]');
    if (!el || !card) return;
    // 지금 붙은 밀기 값을 빼서 열 가운데 기준 자리를 구한 뒤 카드 안쪽 끝 8 안으로 민다
    const applied = parseFloat(el.style.getPropertyValue('--shift')) || 0;
    const box = el.getBoundingClientRect();
    const edge = card.getBoundingClientRect();
    const left = box.left - applied;
    const right = box.right - applied;
    let d = 0;
    if (left < edge.left + 8) d = edge.left + 8 - left;
    else if (right > edge.right - 8) d = edge.right - 8 - right;
    setShift(d);
  }, [index, sentence, actRef]);
  return (
    <div ref={ref} className={s.tip} aria-hidden="true" style={{ '--ti': index, '--shift': `${shift}px` } as CSSProperties}>
      <b>{slotTitle(slot)}</b>
      {slot.isFuture ? (
        <span>{ACTIVITY_COPY.future}</span>
      ) : (
        ACTIVITY_KINDS.map((k) => (
          <Fragment key={k.key}>
            <span>
              <i className={`${s.sw} ${SWATCH[k.key]}`} />
              {slotKindText(k.key, slot)}
            </span>
            {k.key === 'contribution' && slot.unknownDays > 0 ? (
              <span className={s.tipPart}>{ACTIVITY_COPY.partialMonth(slot.unknownDays).join(' ')}</span>
            ) : null}
          </Fragment>
        ))
      )}
    </div>
  );
}

/** [자세히] 대화상자 본문 (16-5 · 16-12 ④ · 33절 W3 · 28-15 ⑤). 오늘 · 이번 달까지만, 오름차순 */
function Detail({ log, view }: { log: Log; view: ActivityView }) {
  const copy = ACTIVITY_COPY.period[view.period];
  const rows = view.slots.filter((d) => !d.isFuture);
  return (
    <>
      <p className={s.dsum}>
        {periodRangeText(log)}
        <br />
        <Sentences items={totalParts(view)} joiner=" · " />
      </p>
      <div className={s.dtabWrap}>
        <table className={s.dtab}>
          <caption className="visually-hidden">{copy.title}</caption>
          <thead>
            <tr>
              {[copy.tableHead, ...ACTIVITY_KINDS.map((k) => k.name)].map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => (
              <tr key={d.key}>
                <th scope="row">
                  {detailSlotText(d)}
                  {d.isNow ? <span className={s.todayBadge}>{copy.now}</span> : null}
                </th>
                {ACTIVITY_KINDS.map((k) => {
                  if (k.key === 'contribution' && d.contributionUnknown) {
                    return (
                      <td key={k.key} className={s.unknownCell}>
                        {ACTIVITY_COPY.unknown}
                      </td>
                    );
                  }
                  if (k.key === 'contribution' && d.beforeJoin) {
                    const [what, when] = ACTIVITY_COPY.beforeJoinParts;
                    return (
                      <td key={k.key} className={s.unknownCell}>
                        {what} <span className={s.keep}>{when}</span>
                      </td>
                    );
                  }
                  const v = d.values[k.key] ?? 0;
                  return (
                    <td key={k.key} className={v === 0 ? s.zeroCell : undefined}>
                      {totalText(k.key, v)}
                      {k.key === 'contribution' && d.unknownDays > 0 ? <PartialNote days={d.unknownDays} /> : null}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className={s.dnote}>
        <Sentences items={ACTIVITY_COPY.detailNote} />
      </p>
    </>
  );
}

/** 표 숫자 아래 '못 불러온 날 3일 뺌' — 자리가 모자라면 두 조각 사이에서 꺾인다 (16-12 ⑥ · ⑨ V-Y1) */
function PartialNote({ days }: { days: number }) {
  const [what, how] = ACTIVITY_COPY.partialMonth(days);
  return (
    <small className={s.part}>
      <span>{what}</span> <span>{how}</span>
    </small>
  );
}
