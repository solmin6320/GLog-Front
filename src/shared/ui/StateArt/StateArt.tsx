import type { CSSProperties, ReactNode } from 'react';
import { cx } from '../cx';
import s from './StateArt.module.css';

/**
 * 오류 · 상태 화면 그림 7개 (design-a visual 13절, 사용자 결정 2026-12-12: B 선 그림).
 * 움직임은 그림마다 한 번(19절, 사용자 요청 2026-12-14) — 색 · 선 없는 <g>로 묶어 움직이고, 끝 모양은 멈춘 그림과 같다.
 * - emptyPot 빈 화분: 없는 주소 · 없는 글(notFound) — 싹이 있어야 할 자리가 비었다
 * - missing 뽑힌 새싹: 삭제된 글(deleted) — 있었는데 빠져나갔다
 * - fence 울타리: 권한 없음(forbidden) — 들어갈 수 없는 곳
 * - fenceLock 잠긴 울타리: 이용 정지 — 울타리 + 자물쇠, 계정이 잠겼다
 * - wilted 시든 잔디: 서버 오류 · 로그인 실패 · 로그인 정보 만료(server) — 잠시 잘 자라지 못한다
 * - cut 끊긴 줄기: 인터넷 끊김 · 로그인 중 연결 끊김(network) — 두 포기를 잇는 기는줄기가 끊겼다
 * - seed 씨앗: 로그인 취소 — 아직 심지 않았다
 */
export type StateArtName = 'emptyPot' | 'missing' | 'fence' | 'fenceLock' | 'wilted' | 'cut' | 'seed';

/** 좌표를 소수 둘째 자리로 (1.1 × 6 같은 곱에서 긴 소수가 나오지 않게) */
const n = (v: number) => Math.round(v * 100) / 100;

/** 바닥선 — 모든 그림의 바닥이 y 108로 같다 */
const ground = <path d="M14 108 H146" className={cx(s.ln, s.w2, s.sLine)} />;

/** 화분(테 60 × 10 + 사다리꼴 몸통, 가운데 x 80, 바닥 y 106) — 빈 화분 · 시든 잔디가 같이 쓴다 */
const pot = (
  <>
    <path d="M54 68 H106 L100 106 H60 Z" className={cx(s.ln, s.sInk3, s.fSurface)} />
    <rect x="50" y="60" width="60" height="10" rx="3" className={cx(s.ln, s.sInk3, s.fMute)} />
  </>
);

/** 풀 한 포기 — 바닥 (x, y)에서 세 갈래 */
function Tuft({ x, y, k }: { x: number; y: number; k: number }) {
  const d =
    `M${x} ${y} q${n(-6 * k)} ${n(-10 * k)} ${n(-10 * k)} ${n(-14 * k)} ` +
    `M${x} ${y} q${n(-1 * k)} ${n(-12 * k)} ${n(2 * k)} ${n(-20 * k)} ` +
    `M${x} ${y} q${n(5 * k)} ${n(-9 * k)} ${n(11 * k)} ${n(-12 * k)}`;
  return <path d={d} className={cx(s.ln, s.sH3)} />;
}

/** 울타리 뒤 풀 4포기 — [뿌리 x, 크기] */
const FENCE_TUFTS = [
  [28, 1.1],
  [66, 1.2],
  [104, 1],
  [136, 1.1],
] as const;

/** 울타리 — 뾰족 말뚝 5개(위 38 ~ 아래 108) · 가로대 2줄(y 62 · 90) · 뒤 풀 4포기.
    풀은 자물쇠가 없을 때만 차례로 흔들린다 — 잠긴 울타리는 자물쇠만 움직여 권한 없음과 구분한다 (19절 2항) */
function fence(lock: boolean) {
  return (
    <>
      {ground}
      {FENCE_TUFTS.map(([x, k], i) =>
        lock ? (
          <Tuft key={x} x={x} y={108} k={k} />
        ) : (
          <g key={x} className={s.tuft} style={{ '--i': i, '--ox': `${x}px` } as CSSProperties}>
            <Tuft x={x} y={108} k={k} />
          </g>
        ),
      )}
      {[24, 52, 80, 108, 136].map((x) => (
        <path key={x} d={`M${x - 7} 108 V48 L${x} 38 L${x + 7} 48 V108`} className={cx(s.ln, s.sInk3, s.fSurface)} />
      ))}
      <path d="M17 62 H143 M17 90 H143" className={cx(s.ln, s.sInk3)} />
      {lock ? (
        <g className={s.lock}>
          <path d="M74 80 v-7 a6 6 0 0 1 12 0 v7" className={cx(s.ln, s.sInk2)} />
          <rect x="69" y="78" width="22" height="18" rx="3" className={s.fInk2} />
          <path d="M80 84 v5" className={cx(s.ln, s.sSurface)} />
        </g>
      ) : null}
    </>
  );
}

const BODY: Record<StateArtName, ReactNode> = {
  emptyPot: (
    <>
      {ground}
      {pot}
      <g className={s.peek}>
        <path
          d="M80 58 V40 M80 46 q-9 -2 -12 -10 q9 0 12 8 M80 42 q8 -4 13 -12"
          className={cx(s.ln, s.w2, s.dash34, s.sInk4)}
        />
      </g>
    </>
  ),
  missing: (
    <>
      {ground}
      {/* 흙 둔덕 + 구멍 + 흙 튄 선 3 */}
      <path d="M36 108 q26 -18 52 0" className={cx(s.ln, s.sInk3, s.fMute)} />
      <ellipse cx="62" cy="102" rx="10" ry="3.5" className={s.fInk4} />
      <g className={s.splash}>
        <path d="M46 92 l-4 -5 M78 92 l4 -5 M62 88 v-6" className={cx(s.ln, s.w2, s.sInk4)} />
      </g>
      {/* 뽑혀 누운 새싹(뿌리 3가닥 + 잎 2) */}
      <g className={s.pulled}>
        <path d="M98 104 L136 92" className={cx(s.ln, s.sH3)} />
        <path d="M124 96 q2 -16 16 -22 q0 16 -16 22 Z" className={cx(s.ln, s.sH3, s.fH1)} />
        <path d="M112 100 q-8 -12 -3 -24 q11 8 3 24 Z" className={cx(s.ln, s.sH3, s.fH1)} />
        <path d="M98 104 l-8 -4 M98 104 l-7 5 M98 104 l-10 1" className={cx(s.ln, s.w2, s.sInk4)} />
      </g>
    </>
  ),
  fence: fence(false),
  fenceLock: fence(true),
  wilted: (
    <>
      {ground}
      {pot}
      {/* 고개 숙인 줄기 · 처진 잎 2 · 바닥에 떨어진 잎 */}
      <g className={s.droop}>
        <path d="M80 60 V40 q0 -10 10 -10 q8 0 9 10" className={cx(s.ln, s.sInk4)} />
        <path d="M99 40 q4 10 -2 18 q-6 -8 2 -18 Z" className={cx(s.ln, s.sInk4, s.fH0)} />
        <path d="M80 50 q-10 -2 -14 6 q8 4 14 -6 Z" className={cx(s.ln, s.sInk4, s.fH0)} />
      </g>
      <g className={s.fall}>
        <path d="M118 108 q4 -8 12 -8 q-2 8 -12 8 Z" className={cx(s.ln, s.w2, s.sInk4, s.fH0)} />
      </g>
    </>
  ),
  cut: (
    <>
      {ground}
      <Tuft x={30} y={108} k={1.4} />
      <Tuft x={130} y={108} k={1.4} />
      {/* 가운데로 뻗은 기는줄기 2개가 x 71 ~ 89 사이에서 끊김 · 끊김 표시 짧은 선 3 */}
      <g className={cx(s.reach, s.reachL)}>
        <path d="M30 104 q16 -8 30 -2 q6 3 11 1" className={cx(s.ln, s.sH3)} />
      </g>
      <g className={cx(s.reach, s.reachR)}>
        <path d="M130 104 q-16 -8 -30 -2 q-6 3 -11 1" className={cx(s.ln, s.sH3)} />
      </g>
      <g className={s.snap}>
        <path d="M77 92 l3 -6 M84 96 l6 -3 M80 99 l-1 6" className={cx(s.ln, s.w18, s.sInk4)} />
      </g>
    </>
  ),
  seed: (
    <>
      {ground}
      <g className={s.rock}>
        <ellipse cx="80" cy="102" rx="8" ry="5" transform="rotate(-20 80 102)" className={cx(s.ln, s.sH3, s.fH1)} />
      </g>
      {/* 앞으로 자랄 자리 — 점선 줄기 · 점선 떡잎 */}
      <g className={s.future}>
        <path d="M80 92 V60" className={cx(s.ln, s.w2, s.dash25, s.sH2)} />
        <path d="M80 62 q-10 -2 -13 -11 q10 0 13 9 M80 60 q9 -4 13 -13" className={cx(s.ln, s.w2, s.dash34, s.sH2)} />
      </g>
    </>
  ),
};

/**
 * 장식 그림이다 — aria-hidden · focusable="false", title · desc · role 없음. 뜻은 화면 제목이 전한다 (13절 9항).
 * data-art에 그림 이름을 둔다(테스트 · 검수용). 크기는 CSS(.art), 둘레 간격은 쓰는 쪽 className으로 준다.
 */
export function StateArt({ name, className }: { name: StateArtName; className?: string }) {
  return (
    <svg
      className={cx(s.art, className)}
      viewBox="0 0 160 120"
      width="160"
      height="120"
      aria-hidden="true"
      focusable="false"
      data-art={name}
      xmlns="http://www.w3.org/2000/svg"
    >
      {BODY[name]}
    </svg>
  );
}
