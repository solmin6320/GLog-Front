import { useState } from 'react';

/** 한 번 켜지면 꺼지지 않는다 */
export function useLatch(on: boolean): boolean {
  const [was, setWas] = useState(on);
  if (on && !was) setWas(true);
  return was || on;
}
