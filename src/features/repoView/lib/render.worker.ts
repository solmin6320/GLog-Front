import { type RenderJob, runRender } from './render';

self.onmessage = ({ data }: MessageEvent<{ id: number; job: RenderJob }>) => {
  try {
    self.postMessage({ id: data.id, result: runRender(data.job) });
  } catch {
    self.postMessage({ id: data.id, result: null });
  }
};
// 여기까지 왔으면 파일을 다 받아 일을 시작할 수 있다 — renderClient.ts가 이때부터 일을 보낸다
self.postMessage({ ready: true });
