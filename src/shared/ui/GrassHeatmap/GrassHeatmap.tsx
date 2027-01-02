import { useEffect, useState, type MouseEvent } from 'react';
import { formatMonthDay } from '@/shared/lib/format';
import { addDays, WEEKDAYS, weekdayIndex, weekdayLabel } from '@/shared/lib/kst';
import { useOverflowX } from '../useOverflowX';
import { VisuallyHidden } from '../VisuallyHidden';
import styles from './GrassHeatmap.module.css';

const clampLevel = (n: number) => Math.max(0, Math.min(4, Math.round(n)));
const LEVELS = [0, 1, 2, 3, 4] as const;

type Day = { date: string; count: number; level: number };
/** 서버가 값을 주지 않은 날 — "잔디 못 불러옴" 칸으로 그린다 */
type Cell = Day & { missing?: boolean; beforeJoin?: boolean };

/** 늘 1년(365일)을 그린다. 서버가 2주치만 줘도 칸 크기가 1년 달력과 같게 마지막 날 기준으로 앞을 빈 날로 채운다 */
const YEAR_DAYS = 365;
function fillYear(days: Day[]): Cell[] {
  const last = days[days.length - 1];
  if (!last || days.length >= YEAR_DAYS) return days;
  const byDate = new Map(days.map((d) => [d.date, d]));
  return Array.from({ length: YEAR_DAYS }, (_, i) => {
    const date = addDays(last.date, i - YEAR_DAYS + 1);
    return byDate.get(date) ?? { date, count: 0, level: 0, missing: true };
  });
}

/** GitHub 가입 전 날을 나눈다. 가입 전이라도 기여가 있으면(옛 커밋을 올린 경우) 그 수를 그대로 그린다. 가입일을 모르면(null) 나누지 않는다 */
function markBeforeJoin(days: Cell[], joinedOn: string | null): Cell[] {
  if (!joinedOn) return days;
  return days.map((d) => (d.date < joinedOn && d.count === 0 ? { ...d, missing: false, beforeJoin: true } : d));
}

/** 왼쪽 고정 요일 칸(26) + 간격(6). 스크롤 영역 왼쪽에서 이만큼 안쪽보다 왼쪽에 걸친 월 라벨은 숨긴다 (QA 2026-12-08 D1) */
const STICKY_LEFT = 32;

/**
 * 열(주)마다 그 주에 처음 나오는 달을 라벨로. 같은 달이 이어지면 비운다.
 * 라벨은 열 두 개(25px) 폭을 쓰므로 마지막 열에는 달지 않는다 — 가장 넓은 라벨(23px)이 히트맵 밖으로 넘쳐
 * 가로 스크롤이 생기지 않게 (QA 2026-12-08 D1, design-a visual 10-2절)
 */
function monthLabels(days: Cell[], lead: number, columns: number): (string | null)[] {
  const labels: (string | null)[] = Array.from({ length: columns }, () => null);
  let last = -1;
  days.forEach((d, i) => {
    const col = Math.floor((lead + i) / 7);
    const month = Number(d.date.slice(5, 7));
    if (month !== last) {
      // 첫 열이 달 중간에서 시작하면 다음 달 라벨과 겹치지 않게 건너뛴다
      if (!(col === 0 && Number(d.date.slice(8, 10)) > 20) && col <= columns - 2) labels[col] = `${month}월`;
      last = month;
    }
  });
  return labels;
}

/**
 * 1년 잔디 히트맵 (GitHub 프로필 달력과 같은 모양). 열 = 주(월~일 행), 칸은 11px 고정.
 * 위에 월 라벨, 왼쪽에 월~일 7개 요일 라벨, 아래에 적음 → 많음 범례. 좁은 화면에서는 칸이 너무 작아지지 않게 가로 스크롤.
 * 요일 라벨은 주간 잔디 · 툴팁과 같은 WEEKDAYS를 쓴다 (사용자 결정 2026-12-12, design-a visual 10-8절 §2).
 */
export function GrassHeatmap({ days: given, joinedOn = null }: { days: Day[]; joinedOn?: string | null }) {
  const [ref, overflow] = useOverflowX<HTMLDivElement>();
  const days = markBeforeJoin(fillYear(given), joinedOn);
  const first = days[0];
  const lead = first ? weekdayIndex(first.date) : 0;
  const columns = Math.max(1, Math.ceil((lead + days.length) / 7));
  const months = monthLabels(days, lead, columns);
  const hasMissing = days.some((d) => d.missing);
  const hasBeforeJoin = days.some((d) => d.beforeJoin);

  // 처음엔 오늘(오른쪽 끝)이 보이게. 넘칠 때는 왼쪽 고정 요일 칸 밑에 걸친 월 라벨을 숨긴다 — 반쯤 잘린 라벨이
  // 보이지 않게 (칸은 숨기지 않는다). 스크롤을 맞춘 직후와 스크롤할 때(rAF 1회) 다시 잰다 (QA 2026-12-08 D1)
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let atEnd = true;
    const toEnd = () => {
      el.scrollLeft = el.scrollWidth;
    };
    toEnd();
    const hideCovered = () => {
      const overflowing = el.scrollWidth > el.clientWidth;
      const edge = el.getBoundingClientRect().left + STICKY_LEFT;
      el.querySelectorAll<HTMLElement>('[data-month]').forEach((label) => {
        label.style.visibility = overflowing && label.getBoundingClientRect().left < edge ? 'hidden' : '';
      });
    };
    hideCovered();
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        hideCovered();
      });
    };
    const onScrolled = () => {
      atEnd = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
      onScroll();
    };
    // 폭이 바뀌면(태블릿을 돌림 · 창을 줄임) 오늘을 보고 있었을 때만 다시 오늘로
    const onResize = () => {
      if (atEnd) toEnd();
      hideCovered();
    };
    el.addEventListener('scroll', onScrolled, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onResize);
    if (observer) observer.observe(el);
    else window.addEventListener('resize', onResize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', onResize);
      el.removeEventListener('scroll', onScrolled);
      cancelAnimationFrame(frame);
    };
  }, [ref, days.length]);

  // 칸에 커서를 올리면 날짜와 기여 수를 띄운다. 스크롤 영역에 잘리지 않게 화면 기준(fixed)으로 그린다
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const showTip = (e: MouseEvent<HTMLElement>) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-tip]');
    if (!el) return setTip(null);
    const r = el.getBoundingClientRect();
    // 가장 긴 글('12월 31일 목요일 · GitHub 가입 전')의 반보다 조금 넓다 — 375 · 320에서 화면 밖으로 나가지 않게
    const half = 104;
    const x = Math.min(Math.max(r.left + r.width / 2, half), window.innerWidth - half);
    setTip({ x, y: r.top, text: el.dataset.tip ?? '' });
  };

  const cols = { gridTemplateColumns: `repeat(${columns}, var(--cell))` };

  return (
    <div className={styles.wrap}>
      {/* 히트맵 폭만큼만 차지하고 가운데 — 범례가 히트맵 오른쪽 끝에 맞춰진다 */}
      <div className={styles.inner}>
        <div ref={ref} className={styles.scroll} role="region" aria-label="잔디 기록" tabIndex={overflow ? 0 : undefined}>
          <div className={styles.frame}>
            <span className={styles.corner} aria-hidden="true" />
            <div className={styles.months} style={cols} aria-hidden="true">
              {months.map((m, i) => (
                <span key={i} className={styles.month} data-month={m ? '' : undefined}>
                  {m}
                </span>
              ))}
            </div>
            <div className={styles.rows} aria-hidden="true">
              {WEEKDAYS.map((l) => (
                <span key={l}>{l}</span>
              ))}
            </div>
            <ul className={styles.grid} style={cols} onMouseOver={showTip} onMouseLeave={() => setTip(null)}>
              {Array.from({ length: lead }, (_, i) => (
                <li key={`pad-${i}`} className={styles.pad} aria-hidden="true" />
              ))}
              {days.map((d) => {
                const level = clampLevel(d.level);
                const date = `${formatMonthDay(d.date)} ${weekdayLabel(d.date)}요일`;
                // 값을 모르는 날은 "기여 없음"(--h0 채움)과 다르게 그린다: 채움 없음 + 안쪽 실선 (QA 1-5 · 9절 ③, design-a 6-1절)
                // 하루의 양은 "기여 N회", 모르는 날은 "잔디 못 불러옴" — 툴팁과 화면 읽기가 같은 말을 쓴다 (QA 3-3)
                // GitHub 가입 전은 칸 없이 점만 — 기여 없음도 못 불러옴도 아니다 (사용자 결정 2026-12-27)
                const blank = d.beforeJoin ? styles.beforeJoin : d.missing ? styles.missing : null;
                const amount = d.beforeJoin ? 'GitHub 가입 전' : d.missing ? '잔디 못 불러옴' : d.count > 0 ? `기여 ${d.count}회` : '기여 없음';
                return (
                  <li
                    key={d.date}
                    className={blank ? `${styles.cell} ${blank}` : styles.cell}
                    style={blank ? undefined : { background: `var(--h${level})` }}
                    data-level={blank ? undefined : level}
                    data-tip={`${date} · ${amount}`}
                  >
                    <VisuallyHidden>{`${date}, ${amount}`}</VisuallyHidden>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
        <div className={styles.legend} aria-hidden="true">
          <span className={styles.legendItem}>
            <span className={styles.less}>적음</span>
            {LEVELS.map((l) => (
              <span key={l} className={styles.swatch} style={{ background: `var(--h${l})` }} />
            ))}
            <span className={styles.more}>많음</span>
          </span>
          {/* 아래 둘은 그 달력에 그런 칸이 있을 때만. 못 불러옴은 주간 범례와 같은 견본 · 같은 말 (design-a visual 6-1절) */}
          {hasBeforeJoin ? (
            <span className={styles.legendItem}>
              <span className={`${styles.swatch} ${styles.beforeJoin}`} />
              <span>GitHub 가입 전</span>
            </span>
          ) : null}
          {hasMissing ? (
            <span className={styles.legendItem}>
              <span className={styles.missingSwatch} />
              <span>잔디 못 불러옴</span>
            </span>
          ) : null}
        </div>
      </div>
      {tip ? (
        <div className={styles.tip} style={{ left: tip.x, top: tip.y }} role="presentation">
          {tip.text}
        </div>
      ) : null}
    </div>
  );
}
