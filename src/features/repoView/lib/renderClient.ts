import type { RenderJob, RenderResult } from './render';

/**
 * 변환 · 색칠을 작업자에게 맡긴다. 남이 쓴 글에는 변환이 아주 느려지는 글이 있을 수 있다
 * (예: `*a_`를 되풀이한 20KB가 PC에서 6.6초, 길이의 제곱으로 는다). 시간이 넘으면 작업자를 끝내고 실패로 알린다 —
 * 부르는 쪽은 글자 그대로 보인다. 화면은 그동안 멈추지 않는다.
 */
export const RENDER_LIMIT_MS = 5000;

type Waiting = { resolve: (r: RenderResult) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> };
let worker: Worker | null = null;
let seq = 0;
const waiting = new Map<number, Waiting>();

function stopAll(reason: string) {
  worker?.terminate();
  worker = null;
  for (const w of waiting.values()) {
    clearTimeout(w.timer);
    w.reject(new Error(reason));
  }
  waiting.clear();
}

function start(): Worker {
  const w = new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = ({ data }: MessageEvent<{ id: number; result: RenderResult | null }>) => {
    const item = waiting.get(data.id);
    if (!item) return;
    waiting.delete(data.id);
    clearTimeout(item.timer);
    if (data.result) item.resolve(data.result);
    else item.reject(new Error('render'));
  };
  // 작업자 파일을 못 받았을 때(배포로 이름이 바뀐 때 등)
  w.onerror = () => stopAll('worker');
  return w;
}

export async function render(job: RenderJob): Promise<RenderResult> {
  // 작업자가 없는 곳(테스트의 jsdom)에서는 같은 코드를 바로 부른다
  if (typeof Worker === 'undefined') return (await import('./render')).runRender(job);
  return new Promise((resolve, reject) => {
    seq += 1;
    const id = seq;
    waiting.set(id, { resolve, reject, timer: setTimeout(() => stopAll('timeout'), RENDER_LIMIT_MS) });
    try {
      worker ??= start();
      worker.postMessage({ id, job });
    } catch {
      stopAll('worker');
    }
  });
}
