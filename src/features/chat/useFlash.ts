import { useEffect, useState } from 'react';
import type { GoTo } from './thread';

/** 강조하는 시간과 사라지는 시간 (시각규격 37절 14-7) */
const SHOW_MS = 2_000;
const FADE_MS = 600;

/** 눌러 간 메시지의 강조. on = 보이는 중, out = 사라지는 중 */
export type Flash = { id: string; phase: 'on' | 'out' };

export function useFlash(go: GoTo | null): Flash | null {
  const [passed, setPassed] = useState<{ go: GoTo; phase: 'out' | 'done' } | null>(null);
  useEffect(() => {
    if (!go) return;
    const out = setTimeout(() => setPassed({ go, phase: 'out' }), SHOW_MS);
    const done = setTimeout(() => setPassed({ go, phase: 'done' }), SHOW_MS + FADE_MS);
    return () => {
      clearTimeout(out);
      clearTimeout(done);
    };
  }, [go]);
  const phase = passed?.go === go ? passed?.phase : 'on';
  return go && phase !== 'done' ? { id: go.id, phase: phase ?? 'on' } : null;
}
