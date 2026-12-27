import type { RenderJob, RenderResult } from './render';

/**
 * 변환 · 색칠을 작업자에게 하나씩 맡긴다. 남이 쓴 글에는 변환이 아주 느려지는 글이 있을 수 있다
 * (예: `*a_`를 되풀이한 20KB가 PC에서 6.6초, 길이의 제곱으로 는다). 시간이 넘으면 작업자를 끝낸다 — 화면은 멈추지 않는다.
 * - 시간은 그 일을 작업자에게 준 때부터 센다. 작업자 파일을 받는 시간 · 앞 일을 기다린 시간은 넣지 않는다.
 * - 시간을 넘긴 일만 RenderTimeout이다. 기다리던 일은 새 작업자가 이어서 한다.
 * - 작업자를 못 받거나 작업자가 죽으면 새로 만들어 다시 한다. 한 일에 두 번까지만.
 */
export const RENDER_LIMIT_MS = 5000;
/** 작업자 파일을 받는 데 주는 시간. 넘으면 못 받은 것으로 본다 */
export const LOAD_LIMIT_MS = 20_000;
const MAX_TRIES = 2;

/** 그 글이 너무 오래 걸린다 — 다시 해도 같다. 그 밖의 실패는 다시 하면 될 수 있다 */
export class RenderTimeout extends Error {}

type Item = { id: number; job: RenderJob; tries: number; resolve: (r: RenderResult) => void; reject: (e: Error) => void };
type Reply = { ready: true } | { id: number; result: RenderResult | null };

let seq = 0;
/** 맨 앞이 지금 하는 일(작업자가 준비됐을 때) */
const queue: Item[] = [];
let worker: Worker | null = null;
let ready = false;
let working = false;
let timer: ReturnType<typeof setTimeout> | undefined;

function drop() {
  clearTimeout(timer);
  worker?.terminate();
  worker = null;
  ready = false;
  working = false;
}

/** 작업자를 못 받았거나 죽었다. 일하던 중이면 그 일만, 아직 못 받았으면 기다리던 일 모두가 한 번 해 본 것이다 */
function broken() {
  const tried = working ? queue.slice(0, 1) : [...queue];
  drop();
  for (const item of tried) {
    item.tries += 1;
    if (item.tries < MAX_TRIES) continue;
    queue.splice(queue.indexOf(item), 1);
    item.reject(new Error('worker'));
  }
  next();
}

function start() {
  try {
    const w = new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' });
    worker = w;
    w.onmessage = ({ data }: MessageEvent<Reply>) => {
      if (w !== worker) return;
      if ('ready' in data) {
        clearTimeout(timer);
        ready = true;
      } else {
        const item = queue[0];
        if (!working || item?.id !== data.id) return;
        clearTimeout(timer);
        working = false;
        queue.shift();
        if (data.result) item.resolve(data.result);
        else item.reject(new Error('render'));
      }
      next();
    };
    w.onerror = () => {
      if (w === worker) broken();
    };
    timer = setTimeout(broken, LOAD_LIMIT_MS);
  } catch {
    broken();
  }
}

function next() {
  const item = queue[0];
  if (!item || working) return;
  if (!worker) return start();
  if (!ready) return;
  working = true;
  timer = setTimeout(() => {
    queue.shift();
    drop();
    item.reject(new RenderTimeout());
    next();
  }, RENDER_LIMIT_MS);
  worker.postMessage({ id: item.id, job: item.job });
}

export async function render(job: RenderJob): Promise<RenderResult> {
  // 작업자가 없는 곳(테스트의 jsdom)에서는 같은 코드를 바로 부른다
  if (typeof Worker === 'undefined') return (await import('./render')).runRender(job);
  return new Promise((resolve, reject) => {
    seq += 1;
    queue.push({ id: seq, job, tries: 0, resolve, reject });
    next();
  });
}
