import { useEffect, useMemo } from 'react';
import { allocPlantSet, fillParcelPlants, polygonAreaXZ, visualSpacing, type PlantSet, type PointXZ } from './geometry';
import { fieldRows, setLodStats } from './lodStore';

/** Share of the instance capacity actually planted (grid count over an irregular polygon varies a little). */
const FILL_SHARE = 0.85;
const MAX_ROWS_ACROSS = 180;

export interface ParcelPlants {
  set: PlantSet;
  /** Plant enlargement factor (1 = true scale). */
  k: number;
  /** Visual spacing the plants are laid out on (m). */
  spacing: { row: number; plant: number };
}

/**
 * Plants over the WHOLE parcel with a fixed, observable budget (`cap`): when the real spacing would need
 * more plants than that, spacing and plant size grow by the same factor k (not to scale, by design).
 * Computed once per input change — nothing per frame.
 */
export function useParcelPlants(
  poly: PointXZ[],
  spacing: { row: number; plant: number },
  angle: number,
  cap: number,
): ParcelPlants {
  const res = useMemo(() => {
    const set = allocPlantSet(Math.max(1, cap));
    if (poly.length < 3) return { set, k: 1, spacing: { row: spacing.row, plant: spacing.plant } };
    const area = polygonAreaXZ(poly);
    const vs = visualSpacing(spacing, area, cap * FILL_SHARE);
    // Always readable when the whole parcel is in view: at most ~MAX_ROWS_ACROSS rows across it.
    const kMin = Math.sqrt(area) / (MAX_ROWS_ACROSS * spacing.row);
    if (kMin > vs.k) {
      vs.k = kMin;
      vs.row = spacing.row * kMin;
      vs.plant = spacing.plant * kMin;
    }
    fillParcelPlants(set, poly, vs, angle);
    return { set, k: vs.k, spacing: { row: vs.row, plant: vs.plant } };
  }, [poly, spacing.row, spacing.plant, angle, cap]);

  useEffect(() => {
    fieldRows.row = res.spacing.row;
    fieldRows.plant = res.spacing.plant;
    fieldRows.set = true;
    setLodStats({ visible: res.set.count, plantScale: Math.round(res.k * 10) / 10 });
    return () => {
      fieldRows.set = false;
      setLodStats({ visible: 0, plantScale: 1 });
    };
  }, [res]);

  return res;
}

/** Column-major Y-rotation + scale + translation written straight into an instance matrix array. */
export function writeMatrix(
  arr: Float32Array,
  i: number,
  x: number,
  y: number,
  z: number,
  rotY: number,
  sx: number,
  sy: number,
  sz: number,
) {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  const o = i * 16;
  arr[o] = c * sx; arr[o + 1] = 0; arr[o + 2] = -s * sx; arr[o + 3] = 0;
  arr[o + 4] = 0; arr[o + 5] = sy; arr[o + 6] = 0; arr[o + 7] = 0;
  arr[o + 8] = s * sz; arr[o + 9] = 0; arr[o + 10] = c * sz; arr[o + 11] = 0;
  arr[o + 12] = x; arr[o + 13] = y; arr[o + 14] = z; arr[o + 15] = 1;
}
