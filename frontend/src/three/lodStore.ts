import { useSyncExternalStore } from 'react';
import * as THREE from 'three';

/** Scene → UI stats for the twin (written throttled from the render loop, never per frame). */
export interface LodStats {
  /** Plants currently drawn. */
  visible: number;
  /** Estimated plants in the whole parcel (area / real spacing). */
  total: number;
  /** Metres per screen pixel at the orbit target. */
  metersPerPx: number;
  /** Visual plant enlargement (1 = true scale; > 1 = representative plants, larger and sparser). */
  plantScale: number;
}

let state: LodStats = { visible: 0, total: 0, metersPerPx: 0, plantScale: 1 };
const listeners = new Set<() => void>();

export function setLodStats(patch: Partial<LodStats>) {
  const next = { ...state, ...patch };
  const same =
    next.visible === state.visible &&
    next.total === state.total &&
    next.plantScale === state.plantScale &&
    Math.abs(next.metersPerPx - state.metersPerPx) <= state.metersPerPx * 0.02;
  if (same) return;
  state = next;
  listeners.forEach((l) => l());
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export function useLodStats(): LodStats {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

/**
 * Row grid the plants are actually drawn on (visual spacing, m), read every frame by the FieldGround
 * shader so its rows line up under the plants. `set` is false until a plant layer publishes it.
 */
export const fieldRows = { row: 0.75, plant: 0.3, set: false };

/**
 * Average albedo (linear) of the GLB crop model currently drawn, so the field canopy tint matches the
 * models. `set` is false for the procedural plants.
 */
export const nearAlbedo = { color: new THREE.Color(), set: false };
