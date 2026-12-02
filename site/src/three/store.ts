// Tiny pub/sub so DOM (hero HUD, Replay scrubber) and the 3D scene share one clock.
import type { Results } from '../types';

export type ReplayState = { run: 'rule' | 'adaptive'; t: number };
export type ReplayData = Results['replay'];

export function createStore(init: ReplayState) {
  let s = init;
  const subs = new Set<(s: ReplayState) => void>();
  return {
    get: () => s,
    set(p: Partial<ReplayState>) {
      s = { ...s, ...p };
      subs.forEach((f) => f(s));
    },
    sub(f: (s: ReplayState) => void) {
      subs.add(f);
      return () => { subs.delete(f); };
    },
  };
}
export type Store = ReturnType<typeof createStore>;

export const heroStore = createStore({ run: 'adaptive', t: 0 });
export const replayStore = createStore({ run: 'rule', t: 0 });

export function statesAt(data: ReplayData, s: ReplayState): Record<string, string> {
  let snap: Record<string, string> = {};
  for (const row of data.runs[s.run].timeline) {
    if (row.t > s.t) break;
    if (row.nodes) snap = row.nodes;
  }
  return snap;
}
