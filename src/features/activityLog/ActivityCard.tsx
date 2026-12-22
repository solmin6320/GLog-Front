import {
  Fragment,
  type CSSProperties,
  type KeyboardEvent,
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
  type DayView,
  dayKindText,
  daySentence,
  dayTipTitle,
  daysInMonth,
  detailDateText,
  monthTicksStaggered,
  periodRangeText,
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
import { Button, Card, Foot, InfoBox, LinkButton, Modal, Skeleton, VisuallyHidden } from '@/shared/ui';
// 전환 버튼은 Segmented 모양 그대로, 역할만 토글 버튼 묶음(28-2) — 칸 · 눌림 클래스를 그대로 쓴다 (16-5 V7)
import seg from '@/shared/ui/Segmented/Segmented.module.css';
import { ActivityLogQuery, MemberActivityLogQuery } from './api';
import s from './activityLog.module.css';

type Log = ActivityLogQueryQuery['myActivityLog'];

const PERIODS: readonly ActivityPeriod[] = ['THIS_WEEK', 'THIS_MONTH'];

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
 * 그래프 자리 폭과 두 자리 숫자 폭을 잰다 — 견본(.probe)은 글자가 CSS content라 화면 읽기 · 복사에 나오지 않는다.
 * 뼈대일 때도 같은 자리에 있어 받기 전 · 주 · 달이 같은 값을 쓴다. 글꼴이 늦게 와 숫자 폭이 바뀌어도 다시 잰다
 */
function useTickSize(ref: React.RefObject<HTMLElement | null>): { plot: number; label: number } {
  const [size, setSize] = useState({ plot: 0, label: 0 });
  useLayoutEffect(() => {
    const plotEl = ref.current;
    const labelEl = plotEl?.firstElementChild;
    if (!plotEl || !labelEl) return;
    const measure = () => {
      const plot = plotEl.getBoundingClientRect().width;
      const label = labelEl.getBoundingClientRect().width;
      // 가려진 동안(폭 0)에는 앞 값을 둔다 — 다시 보일 때 눈금 줄 수가 깜박이지 않게
      if (plot <= 0 || label <= 0) return;
      setSize((p) => (p.plot === plot && p.label === label ? p : { plot, label }));
    };
    measure();
    if (!('ResizeObserver' in window)) return;
    const ro = new ResizeObserver(measure);
    ro.observe(plotEl);
    ro.observe(labelEl);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

/**
 * 활동 내역 카드 (CM-01 ⑥ · PR-01, 흐름문구 28절 · 33절 W2~W8 · 시각규격 16-5). 홈 · 내 프로필 · 남의 프로필이 같이 쓴다.
 * - [일주일] / [한 달] 토글(기본 일주일, 기억하지 않음). 기간마다 따로 받아 캐시에 둔다 — 한 번 받은 기간은 바로 그린다.
 * - 따로 부르고 실패해도 카드만 바뀐다(28-4). 남의 프로필은 memberActivityLog(캐시만).
 * - standalone(팀 없는 홈, 28-2 C): ②가 없으므로 기준 시각 · 반영 안내 · 잔디 상태 문장을 카드에 둔다. [새로고침]은 없다(P1).
 */
export function ActivityCard({
  memberId,
  standalone = false,
  ruleNoticeId = null,
  className,
}: {
  memberId?: string;
  standalone?: boolean;
  ruleNoticeId?: string | null;
  className?: string;
}) {
  const [period, setPeriod] = useState<ActivityPeriod>('THIS_WEEK');
  const mine = useQuery(ActivityLogQuery, memberId ? skipToken : { variables: { period } });
  const theirs = useQuery(MemberActivityLogQuery, memberId ? { variables: { memberId, period } } : skipToken);
  const q = memberId ? theirs : mine;
  const raw = memberId ? theirs.data?.memberActivityLog : mine.data?.myActivityLog;
  // 기간을 바꾸는 중에 앞 기간 값을 그리지 않는다
  const log = raw && raw.period === period ? raw : undefined;

  // 달 눈금이 두 줄이 되는 폭에서는 주 · 뼈대도 같은 높이를 둔다 — [일주일] ↔ [한 달]에 카드 높이가 바뀌지 않게.
  // 이번 달의 날 수는 서버 today로 정하고, 첫 값을 받기 전에는 가장 긴 31일로 본다
  const probeRef = useRef<HTMLDivElement>(null);
  const tickSize = useTickSize(probeRef);
  const today = (raw ?? mine.previousData?.myActivityLog ?? theirs.previousData?.memberActivityLog)?.today;
  const staggered = monthTicksStaggered(tickSize.plot, tickSize.label, today ? daysInMonth(today) : 31);

  const titleId = useId();
  const wrapRef = useRef<HTMLDivElement>(null);
  const seen = useSeenOnce(wrapRef);
  const reduce = useReducedMotion();
  const [detailOpen, setDetailOpen] = useState(false);

  const title = ACTIVITY_COPY.title[period];
  const view = log ? toActivityView(log) : null;
  const summary = log && view ? summarySentence(log, view) : null;

  // 요약은 aria-live — 처음 그릴 때는 읽지 않고 바뀔 때만(28-2). 그래서 첫 값이 온 뒤에 자리를 만들고, 다른 기간을 받는 동안에는 앞 문장을 둔다
  const [liveText, setLiveText] = useState<string | null>(null);
  if (summary !== null && summary !== liveText) setLiveText(summary);

  let body: ReactNode;
  if (log && view) {
    body = (
      <>
        <Chart key={log.period} view={view} staggered={staggered} motion={reduce ? 'off' : seen ? 'play' : 'wait'} />
        {view.empty ? (
          <p className={s.empty} aria-hidden="true">
            {ACTIVITY_COPY.empty[period]}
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
        <Modal open={detailOpen} onClose={() => setDetailOpen(false)} title={title}>
          <Detail log={log} view={view} title={title} />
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
    // 뼈대 — 정상과 같은 높이(16-5 V8). 제목 · 전환 버튼은 그대로 보인다
    body = (
      <div
        className={`${s.skeleton} ${standalone ? s.skeletonStandalone : ''} ${staggered ? s.staggered : ''}`}
        role="status"
        aria-busy="true"
      >
        <VisuallyHidden>{ACTIVITY_COPY.loading}</VisuallyHidden>
        <Skeleton height="100%" radius={8} />
      </div>
    );
  }

  return (
    <div ref={wrapRef} className={className}>
      <Card as="section" className={s.card} aria-labelledby={titleId}>
        <div className={s.head}>
          <div className={s.titleGroup}>
            <h2 className={s.title} id={titleId}>
              {title}
            </h2>
            {log ? <span className={s.range}>{periodRangeText(log.period, log.from)}</span> : null}
            {standalone && log ? <AsOf updatedAt={log.grassUpdatedAt} /> : null}
            {/* 받는 동안 기간 · 기준 시각의 자리만 — 받은 뒤 전환 버튼 줄이 밀리지 않게 (16-5 V8 '정상과 같은 높이') */}
            {!log && !q.error ? (
              <>
                <span aria-hidden="true" className={period === 'THIS_WEEK' ? s.holdWeek : s.holdMonth} />
                {standalone ? <span aria-hidden="true" className={s.holdAsOf} /> : null}
              </>
            ) : null}
          </div>
          <div role="group" aria-label={ACTIVITY_COPY.periodGroup} className={s.toggle}>
            {PERIODS.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={p === period}
                className={p === period ? `${seg.item} ${seg.on}` : seg.item}
                // 이미 눌린 버튼을 다시 누르면 아무 일도 없다(28-2)
                onClick={() => setPeriod(p)}
              >
                {ACTIVITY_COPY.periodLabel[p]}
              </button>
            ))}
          </div>
        </div>
        {liveText !== null ? (
          <p className="visually-hidden" aria-live="polite">
            {liveText}
          </p>
        ) : null}
        <div className={`${s.act} ${s.probe}`} aria-hidden="true">
          <div ref={probeRef}>
            <span />
          </div>
        </div>
        {body}
      </Card>
    </div>
  );
}

/** C 홈의 기준 시각 — ②와 같은 꼴 '오늘 오전 0시 21분 기준' (28-2) */
function AsOf({ updatedAt }: { updatedAt: string | null }) {
  const clock = useClock();
  const text = asOfLabel(updatedAt, clock.now);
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
  return (
    <Foot>
      <Sentences items={GRASS_TODAY_NOTE_SENTENCES} />
    </Foot>
  );
}

type Motion = 'wait' | 'play' | 'done' | 'off';
const STAGGER: Record<ActivityPeriod, number> = { THIS_WEEK: 40, THIS_MONTH: 10 };

/** 막대 묶음 한 벌. 기간이 바뀌면 key로 새로 그려 다시 오른다. 같은 기간 값만 바뀌면 그대로(새 높이로 바로) — 16-5 움직임 */
function useMotion(motion: Motion, view: ActivityView): Motion {
  const [done, setDone] = useState(false);
  const playing = motion === 'play' && !done;
  const lastIndex = view.days.length - 1;
  const period = view.period;
  useEffect(() => {
    if (!playing) return;
    // 마지막 막대 시작 + 420 · 가장 큰 날 숫자 +360+160 (주 0.76s · 달 0.82s 안)
    const id = setTimeout(() => setDone(true), lastIndex * STAGGER[period] + 560);
    return () => clearTimeout(id);
  }, [playing, lastIndex, period]);
  if (motion === 'off') return 'off';
  if (done) return 'done';
  return motion;
}

type Tip = { index: number; source: 'hover' | 'pin' | 'focus' } | null;

function Chart({ view, staggered, motion: wanted }: { view: ActivityView; staggered: boolean; motion: Motion }) {
  const motion = useMotion(wanted, view);
  const n = view.days.length;
  const ticks = tickLabels(view);
  const hintId = useId();
  const actRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const [focusIndex, setFocusIndex] = useState(view.todayIndex);
  const [tip, setTip] = useState<Tip>(null);

  // 누름으로 연 툴팁은 카드 밖을 누르면 닫힌다(저절로 닫히지 않는다, 16-5)
  useEffect(() => {
    if (tip?.source !== 'pin') return;
    const onDown = (e: PointerEvent) => {
      const card = actRef.current?.closest('[data-card]');
      if (card && e.target instanceof Node && !card.contains(e.target)) setTip(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [tip?.source]);

  const move = (to: number) => {
    const i = Math.max(0, Math.min(n - 1, to));
    setFocusIndex(i);
    btnRefs.current[i]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    if (e.key === 'ArrowRight') move(i + 1);
    else if (e.key === 'ArrowLeft') move(i - 1);
    else if (e.key === 'Home') move(0);
    else if (e.key === 'End') move(n - 1);
    else if (e.key === 'Escape') {
      // 툴팁만 닫고 포커스는 둔다. 열린 대화상자는 없으니 Esc를 여기서 끝낸다
      if (tip) {
        setTip(null);
        e.stopPropagation();
      }
      return;
    } else return;
    e.preventDefault();
  };

  const vars = { '--n': n, '--stag': `${STAGGER[view.period]}ms` } as CSSProperties;
  return (
    <div
      ref={actRef}
      className={`${s.act} ${view.period === 'THIS_WEEK' ? s.week : s.month} ${staggered ? s.staggered : ''}`}
      data-motion={motion}
      style={vars}
      onPointerLeave={(e) => {
        if (e.pointerType === 'mouse' && tip?.source === 'hover') setTip(null);
      }}
    >
      <div role="group" aria-label={ACTIVITY_COPY.chartGroup} aria-describedby={hintId} className={s.grid}>
        <div aria-hidden="true">
          {ACTIVITY_KINDS.map((k) => (
            <Row key={k.key} kind={k.key} view={view} />
          ))}
          <div className={`${s.row} ${s.axisRow}`}>
            <div className={s.label} />
            <div className={s.axis}>
              {view.days.map((d, i) => (
                <span key={d.date} className={`${s.tick} ${d.isFuture ? s.tickFuture : ''} ${d.isToday ? s.tickToday : ''}`}>
                  <span>{ticks[i]}</span>
                </span>
              ))}
            </div>
          </div>
        </div>
        <div className={s.hits}>
          {view.days.map((d, i) => (
            <button
              key={d.date}
              ref={(el) => {
                btnRefs.current[i] = el;
              }}
              type="button"
              className={tip?.index === i ? `${s.hit} ${s.hitOn}` : s.hit}
              tabIndex={i === focusIndex ? 0 : -1}
              aria-label={daySentence(d)}
              onKeyDown={(e) => onKeyDown(e, i)}
              onFocus={() => {
                setFocusIndex(i);
                setTip((t) => (t?.source === 'pin' && t.index === i ? t : { index: i, source: 'focus' }));
              }}
              onBlur={(e) => {
                const next = e.relatedTarget;
                if (next instanceof HTMLElement && btnRefs.current.includes(next as HTMLButtonElement)) return;
                setTip((t) => (t?.source === 'focus' ? null : t));
              }}
              onPointerEnter={(e) => {
                if (e.pointerType !== 'mouse') return;
                setTip((t) => (t?.source === 'pin' ? t : { index: i, source: 'hover' }));
              }}
              onClick={() => setTip((t) => (t?.source === 'pin' && t.index === i ? null : { index: i, source: 'pin' }))}
            />
          ))}
        </div>
      </div>
      <VisuallyHidden>
        <span id={hintId}>{ACTIVITY_COPY.chartHint}</span>
      </VisuallyHidden>
      {tip ? <Tooltip day={view.days[tip.index]!} index={tip.index} actRef={actRef} /> : null}
    </div>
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
        {view.days.map((d, i) => {
          const cls = `${s.col} ${d.isFuture ? s.colFuture : ''}`;
          if (d.isFuture) return <span key={d.date} className={cls} />;
          if (kind === 'contribution' && d.contributionUnknown) {
            return (
              <span key={d.date} className={cls}>
                <span className={s.unknown}>—</span>
              </span>
            );
          }
          const v = d.values[kind] ?? 0;
          if (v <= 0 || max <= 0) {
            return (
              <span key={d.date} className={cls}>
                <i className={s.zero} />
              </span>
            );
          }
          const style = { '--h': (v / max).toFixed(3), '--i': i } as CSSProperties;
          return (
            <span key={d.date} className={cls}>
              <i className={`${s.bar} ${SWATCH[kind]}`} style={style} />
              {peak?.index === i ? (
                <em className={s.peak} style={style}>
                  {peak.value}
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
function Tooltip({ day, index, actRef }: { day: DayView; index: number; actRef: React.RefObject<HTMLDivElement | null> }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);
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
  }, [index, actRef]);
  return (
    <div ref={ref} className={s.tip} aria-hidden="true" style={{ '--ti': index, '--shift': `${shift}px` } as CSSProperties}>
      <b>{dayTipTitle(day)}</b>
      {day.isFuture ? (
        <span>{ACTIVITY_COPY.future}</span>
      ) : (
        ACTIVITY_KINDS.map((k) => (
          <span key={k.key}>
            <i className={`${s.sw} ${SWATCH[k.key]}`} />
            {dayKindText(k.key, day)}
          </span>
        ))
      )}
    </div>
  );
}

/** [자세히] 대화상자 본문 (16-5 · 33절 W3). 오늘까지만, 날짜 오름차순 */
function Detail({ log, view, title }: { log: Log; view: ActivityView; title: string }) {
  const rows = view.days.filter((d) => !d.isFuture);
  return (
    <>
      <p className={s.dsum}>
        {periodRangeText(log.period, log.from)}
        <br />
        <Sentences items={totalParts(view)} joiner=" · " />
      </p>
      <div className={s.dtabWrap}>
        <table className={s.dtab}>
          <caption className="visually-hidden">{title}</caption>
          <thead>
            <tr>
              {ACTIVITY_COPY.tableHead.map((h) => (
                <th key={h} scope="col">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => (
              <tr key={d.date}>
                <th scope="row">
                  {detailDateText(d.date)}
                  {d.isToday ? <span className={s.todayBadge}>{ACTIVITY_COPY.today}</span> : null}
                </th>
                {ACTIVITY_KINDS.map((k) => {
                  if (k.key === 'contribution' && d.contributionUnknown) {
                    return (
                      <td key={k.key} className={s.unknownCell}>
                        {ACTIVITY_COPY.unknown}
                      </td>
                    );
                  }
                  const v = d.values[k.key] ?? 0;
                  return (
                    <td key={k.key} className={v === 0 ? s.zeroCell : undefined}>
                      {`${v}${k.unit}`}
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
