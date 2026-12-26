import { type RenderJob, runRender } from './render';

self.onmessage = ({ data }: MessageEvent<{ id: number; job: RenderJob }>) => {
  try {
    self.postMessage({ id: data.id, result: runRender(data.job) });
  } catch {
    self.postMessage({ id: data.id, result: null });
  }
};
