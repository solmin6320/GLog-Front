import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** 작업자 흉내 — 준비 · 답 · 고장을 테스트가 정한다 */
class FakeWorker {
  static made: FakeWorker[] = [];
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  sent: { id: number; job: { text: string } }[] = [];
  terminate = vi.fn();
  constructor() {
    FakeWorker.made.push(this);
  }
  postMessage(m: FakeWorker['sent'][number]) {
    this.sent.push(m);
  }
  ready() {
    this.onmessage!({ data: { ready: true } });
  }
  /** 지금 맡은 일에 답한다. html은 그 일의 글자 */
  finish(ok = true) {
    const { id, job } = this.sent.at(-1)!;
    this.onmessage!({ data: { id, result: ok ? { html: job.text, codes: [] } : null } });
  }
}
const job = (text: string) => ({ kind: 'code', text, language: 'java' }) as const;
const texts = (w: FakeWorker) => w.sent.map((m) => m.job.text);
const load = () => import('./renderClient');

beforeEach(() => {
  vi.resetModules();
  FakeWorker.made = [];
  vi.stubGlobal('Worker', FakeWorker);
  vi.useFakeTimers();
});
afterEach(() => vi.unstubAllGlobals());

describe('작업자', () => {
  it('준비된 뒤 하나씩 맡기고 작업자를 다시 쓴다', async () => {
    const { render } = await load();
    const a = render(job('a'));
    const b = render(job('b'));
    const w = FakeWorker.made[0]!;
    expect(texts(w)).toEqual([]);
    w.ready();
    expect(texts(w)).toEqual(['a']);
    w.finish();
    expect(texts(w)).toEqual(['a', 'b']);
    w.finish();
    await expect(a).resolves.toMatchObject({ html: 'a' });
    await expect(b).resolves.toMatchObject({ html: 'b' });
    expect(FakeWorker.made).toHaveLength(1);
  });

  it('시간은 일을 맡긴 때부터 센다 — 파일을 받는 시간 · 앞 일을 기다린 시간은 넣지 않는다', async () => {
    const { render, RENDER_LIMIT_MS } = await load();
    const a = render(job('a'));
    const b = render(job('b'));
    const w = FakeWorker.made[0]!;
    await vi.advanceTimersByTimeAsync(RENDER_LIMIT_MS + 3000);
    w.ready();
    await vi.advanceTimersByTimeAsync(RENDER_LIMIT_MS - 1);
    w.finish();
    await vi.advanceTimersByTimeAsync(RENDER_LIMIT_MS - 1);
    w.finish();
    await expect(a).resolves.toMatchObject({ html: 'a' });
    await expect(b).resolves.toMatchObject({ html: 'b' });
  });

  it('시간을 넘긴 일만 RenderTimeout이고, 기다리던 일은 새 작업자가 한다', async () => {
    const { render, RENDER_LIMIT_MS, RenderTimeout } = await load();
    const slow = expect(render(job('slow'))).rejects.toBeInstanceOf(RenderTimeout);
    const b = render(job('b'));
    FakeWorker.made[0]!.ready();
    await vi.advanceTimersByTimeAsync(RENDER_LIMIT_MS);
    await slow;
    expect(FakeWorker.made[0]!.terminate).toHaveBeenCalled();
    const w = FakeWorker.made[1]!;
    w.ready();
    expect(texts(w)).toEqual(['b']);
    w.finish();
    await expect(b).resolves.toMatchObject({ html: 'b' });
  });

  it('작업자를 못 받으면 한 번 더 받아 본다', async () => {
    const { render } = await load();
    const a = render(job('a'));
    FakeWorker.made[0]!.onerror!();
    FakeWorker.made[1]!.ready();
    FakeWorker.made[1]!.finish();
    await expect(a).resolves.toMatchObject({ html: 'a' });
  });

  it('두 번 못 받으면 그만두되 시간 초과로 알리지 않는다. 다음에 부르면 다시 받아 본다', async () => {
    const { render, RenderTimeout, LOAD_LIMIT_MS } = await load();
    const error = render(job('a')).catch((e: unknown) => e);
    FakeWorker.made[0]!.onerror!();
    await vi.advanceTimersByTimeAsync(LOAD_LIMIT_MS); // 답이 없는 것도 못 받은 것이다
    expect(await error).toBeInstanceOf(Error);
    expect(await error).not.toBeInstanceOf(RenderTimeout);
    expect(FakeWorker.made).toHaveLength(2);
    void render(job('b')).catch(() => undefined);
    expect(FakeWorker.made).toHaveLength(3);
  });

  it('일하다 죽으면 그 일만 센다. 변환이 던진 것은 다시 하지 않고 다음 일로 간다', async () => {
    const { render } = await load();
    const a = render(job('a')).catch((e: Error) => e.message);
    const b = render(job('b')).catch((e: Error) => e.message);
    FakeWorker.made[0]!.ready();
    FakeWorker.made[0]!.onerror!();
    FakeWorker.made[1]!.ready();
    FakeWorker.made[1]!.onerror!();
    await expect(a).resolves.toBe('worker');
    FakeWorker.made[2]!.ready();
    expect(texts(FakeWorker.made[2]!)).toEqual(['b']);
    FakeWorker.made[2]!.finish(false);
    await expect(b).resolves.toBe('render');
    expect(FakeWorker.made).toHaveLength(3);
  });
});
