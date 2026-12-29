/**
 * 저절로 하는 조회를 연결한 화면(홈 · 내 프로필 · 주간 활동)의 테스트 도구 (흐름문구 43-11). 시계는 모두 가짜다(renderRoute fakeTimers).
 * 차례 자체(2초 · 3초마다 5번 · 겹침)는 features/grass/grassLive.test.tsx가 본다. 여기 도구를 쓰는 테스트는 실제 화면 · 브리지 ·
 * 가짜 백엔드로 어떤 조회가 나가고 화면이 흔들리지 않는지를 본다.
 */
import { act, screen } from '@testing-library/react';
import { vi } from 'vitest';
import { backend } from './backend';
import { currentWeek } from './fixtures/activity';
import { yearLog } from './fixtures/activityLog';
import { renderRoute, type RenderRouteOptions } from './render';

export const S = 1000;
export const OLD = '오늘 오전 6시 기준';
export const NEW = '오늘 오전 10시 2분 기준';
export const NEW_AT = '2026-10-01T10:02:00';
export const SPOKEN = `잔디를 새로 불러왔어요. ${NEW}이에요.`;

let visibility: DocumentVisibilityState = 'visible';
export const setVisible = (v: boolean) =>
  act(() => {
    visibility = v ? 'visible' : 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
  });

const realTimeout = globalThis.setTimeout;
/** 가짜 백엔드(msw)의 답은 진짜 이벤트 루프를 몇 번 돌아야 온다 — 가짜 시계는 1ms씩만 민다 */
export async function settle(done: () => void) {
  for (let i = 0; ; i += 1) {
    await act(async () => {
      await new Promise((r) => realTimeout(r, 5));
      await vi.advanceTimersByTimeAsync(1);
    });
    try {
      return done();
    } catch (e) {
      if (i >= 400) throw e;
    }
  }
}
/** 답이 다 오고 화면에 그려질 때까지 — 일어나지 않아야 하는 일을 보기 전에 쓴다 */
export async function quiet() {
  for (let i = 0; i < 12; i += 1) await settle(() => undefined);
}
export const pass = async (ms: number) => {
  await act(() => vi.advanceTimersByTimeAsync(ms));
  await quiet();
};

export const open = (path: string, o: RenderRouteOptions = {}) => renderRoute(path, { ...o, fakeTimers: true });
export const count = (field: string) => backend.calls(field).length;
/** 백엔드로 나간 HTTP 요청 수(필드 수가 아니다 — 한 요청에 여러 필드를 묶는다). 부른 때부터 센다 */
export function watchRequests() {
  const spy = vi.spyOn(globalThis, 'fetch');
  const before = spy.mock.calls.length;
  return () => spy.mock.calls.length - before;
}
export const pings = () => count('me');
export const spoken = () => Array.from(document.querySelectorAll('[aria-live="polite"]')).map((e) => e.textContent).filter((t) => t?.startsWith('잔디를 새로'));
/** 떠 있는 토스트의 글자 (안내 상자도 data-tone을 쓰므로 토스트 자리 안에서만 찾는다) */
export const toasts = () => Array.from(document.querySelectorAll('body > [role="status"] > [data-tone]')).map((t) => t.textContent);
export const region = (name: string | RegExp) => screen.getByRole('region', { name });
/** 뼈대가 한 번이라도 나타났는지 */
export function watchSkeleton() {
  let seen = false;
  const look = () => {
    if (document.querySelector('main [aria-busy="true"]')) seen = true;
  };
  const mo = new MutationObserver(look);
  mo.observe(document.body, { childList: true, subtree: true, attributes: true });
  return () => {
    look();
    mo.disconnect();
    return seen;
  };
}

/** 이번 주 한 벌 — 새 값은 목요일(오늘) 기여 5회 · 인증일 3일 */
export const oldWeek = (o = {}) => currentWeek(o);
export const newWeek = (o = {}) =>
  currentWeek({
    days: currentWeek().days.map((d) => (d.date === '2026-10-01' ? { ...d, hasGrass: true, grassCount: 5 } : d)),
    verifiedDays: 3,
    passExpected: true,
    grassFetchedAt: NEW_AT,
    ...o,
  });
/** 부를 때마다 차례대로 준다. 다 쓰면 마지막 값 */
export const inTurn = (...answers: unknown[]) => {
  let n = 0;
  return () => {
    const a = answers[Math.min(n, answers.length - 1)];
    n += 1;
    if (a instanceof Error) throw a;
    return a;
  };
};
export const NEW_YEAR = yearLog({ contributions: [12, 8, 20, 31, 0, 26, 40, 208, 176, 5], grassFetchedAt: NEW_AT });

/** beforeEach마다 — 탭이 보이는 상태에서 시작한다 */
export function startVisible() {
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
}
