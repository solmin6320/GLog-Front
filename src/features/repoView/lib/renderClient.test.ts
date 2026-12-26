import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** 작업자 흉내 — 답을 테스트가 정한다 */
class FakeWorker {
  static made: FakeWorker[] = [];
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  sent: { id: number }[] = [];
  terminate = vi.fn();
  constructor() {
    FakeWorker.made.push(this);
  }
  postMessage(m: { id: number }) {
    this.sent.push(m);
  }
}
const job = { kind: 'code', text: 'a', language: 'java' } as const;

beforeEach(() => {
  vi.resetModules();
  FakeWorker.made = [];
  vi.stubGlobal('Worker', FakeWorker);
  vi.useFakeTimers();
});
afterEach(() => vi.unstubAllGlobals());

describe('작업자', () => {
  it('답을 맞는 요청에 돌려주고 작업자를 다시 쓴다', async () => {
    const { render } = await import('./renderClient');
    const a = render(job);
    const b = render(job);
    const [w] = FakeWorker.made;
    w!.onmessage!({ data: { id: w!.sent[1]!.id, result: { html: 'b', codes: [] } } });
    w!.onmessage!({ data: { id: w!.sent[0]!.id, result: { html: 'a', codes: [] } } });
    await expect(a).resolves.toMatchObject({ html: 'a' });
    await expect(b).resolves.toMatchObject({ html: 'b' });
    expect(FakeWorker.made).toHaveLength(1);
  });

  it('5초가 넘으면 작업자를 끝내고 실패로 알린다. 다음 일은 새 작업자가 한다', async () => {
    const { render, RENDER_LIMIT_MS } = await import('./renderClient');
    const slow = expect(render(job)).rejects.toThrow('timeout');
    await vi.advanceTimersByTimeAsync(RENDER_LIMIT_MS);
    await slow;
    expect(FakeWorker.made[0]!.terminate).toHaveBeenCalled();
    void render(job).catch(() => undefined);
    expect(FakeWorker.made).toHaveLength(2);
  });

  it('변환이 던지거나 작업자를 못 받아도 실패로 알린다', async () => {
    const { render } = await import('./renderClient');
    const thrown = expect(render(job)).rejects.toThrow('render');
    const w = FakeWorker.made[0]!;
    w.onmessage!({ data: { id: w.sent[0]!.id, result: null } });
    await thrown;
    const lost = expect(render(job)).rejects.toThrow('worker');
    w.onerror!();
    await lost;
  });
});
