import { useSyncExternalStore } from 'react';

export type ImagerySource = 'esri' | 'eox' | 'flat';
export type StepStatus = 'idle' | 'loading' | 'ok' | 'fallback';
export interface TileStep {
  done: number;
  total: number;
  status: StepStatus;
}
export interface TerrainLoadState {
  key: string | null;
  elev: TileStep;
  img: TileStep;
  ready: boolean;
  imagerySource: ImagerySource;
}

const blank = (): TileStep => ({ done: 0, total: 0, status: 'idle' });
let state: TerrainLoadState = { key: null, elev: blank(), img: blank(), ready: false, imagerySource: 'flat' };
const listeners = new Set<() => void>();

function set(next: TerrainLoadState) {
  state = next;
  listeners.forEach((l) => l());
}

/** Start tracking a terrain request. No-op if the same key is already tracked. */
export function beginTerrain(key: string) {
  if (state.key === key) return;
  set({ key, elev: { ...blank(), status: 'loading' }, img: { ...blank(), status: 'loading' }, ready: false, imagerySource: 'flat' });
}

export function reportTiles(key: string, kind: 'elev' | 'img', done: number, total: number) {
  if (state.key !== key) return;
  set({ ...state, [kind]: { done, total, status: 'loading' } });
}

export function finishTerrain(key: string, elevOk: boolean, imgOk: boolean, imagerySource: ImagerySource = 'flat') {
  if (state.key !== key) return;
  set({
    key,
    ready: true,
    imagerySource,
    elev: { ...state.elev, done: state.elev.total, status: elevOk ? 'ok' : 'fallback' },
    img: { ...state.img, done: state.img.total, status: imgOk ? 'ok' : 'fallback' },
  });
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export function useTerrainLoading(): TerrainLoadState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}
