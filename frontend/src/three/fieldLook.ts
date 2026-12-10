import * as THREE from 'three';
import type { CropVisualType } from '../lib/parcelGeometry';
import { clamp, CROP_CANOPY } from './geometry';

/**
 * Single source of truth for the field's soil/canopy colours, shared by the far-LOD shader
 * (FieldGround) and the near-LOD plants (CropInstances) so the near disk blends into the surface.
 */
export interface FieldLookInput {
  cropVisual: CropVisualType;
  isDry: boolean;
  isFrost: boolean;
  isSeeding: boolean;
  growthFactor: number;
  flooded: boolean;
}

export interface FieldLook {
  /** Linear-space colours (THREE.Color). */
  soil: THREE.Color;
  canopy: THREE.Color;
  /** Fraction of the inter-row width covered by canopy (0 = bare soil, 1 = closed canopy). */
  coverage: number;
  /** Hilled rows (potato, freshly seeded) get ridge shading. */
  ridge: boolean;
}

const DRY_SOIL = new THREE.Color('#a67c4a');
export const DRY_CANOPY = new THREE.Color('#c9a23a');

/** Base look (no drought). */
export function baseFieldLook(p: FieldLookInput): FieldLook {
  const soilHex = p.flooded ? '#3b6e5c' : p.isFrost ? '#7a776c' : '#6e5034';
  // Frost: frosted, cooler green (still vegetation, not grey).
  const canopyHex = p.isFrost ? '#5f8262' : p.isDry ? '#8f9a2c' : CROP_CANOPY[p.cropVisual];
  const g = clamp(p.growthFactor, 0, 1);
  const coverage = p.isSeeding ? 0.08 : clamp(0.12 + 0.88 * g, 0, 1);
  return {
    soil: new THREE.Color(soilHex),
    canopy: new THREE.Color(canopyHex),
    coverage,
    ridge: p.cropVisual === 'potato' || p.isSeeding,
  };
}

/** Applies the drought slider (0..1) to a base look, writing into `out` (no allocation). */
export function applyDrought(base: FieldLook, drought: number, flooded: boolean, out: FieldLook): FieldLook {
  const d = clamp(drought, 0, 1);
  out.soil.copy(base.soil);
  if (!flooded) out.soil.lerp(DRY_SOIL, d * 0.8);
  out.canopy.copy(base.canopy).lerp(DRY_CANOPY, d * 0.85);
  out.coverage = base.coverage * (1 - 0.45 * d);
  out.ridge = base.ridge;
  return out;
}

export function emptyLook(): FieldLook {
  return { soil: new THREE.Color(), canopy: new THREE.Color(), coverage: 0, ridge: false };
}
