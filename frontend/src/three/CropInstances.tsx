import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { CropVisualType } from '../lib/parcelGeometry';
import { CROP_SPACING, type PlantSet, type PointXZ } from './geometry';
import { applyDrought, baseFieldLook, emptyLook } from './fieldLook';
import { useParcelPlants, writeMatrix } from './nearLod';
import { useSceneWorld } from './sceneContext';

interface CropInstancesProps {
  polyXZ: PointXZ[];
  cropVisual: CropVisualType;
  /** Row orientation (radians, see rowAngle). */
  rowAngle: number;
  /** Height (m) of the draped field surface above the terrain mesh. */
  lift: number;
  /** Max plants in the near LOD. */
  cap: number;
  growthFactor: number;
  isSeeding: boolean;
  isFrost: boolean;
  isDry: boolean;
  droughtLevel?: number;
  castShadow?: boolean;
}

/**
 * Crop plants over the whole parcel. Real agronomic spacing on small parcels; on large ones a fixed,
 * observable number of representative plants (spacing and size × k, see useParcelPlants).
 */
export function CropInstances({
  polyXZ,
  cropVisual,
  rowAngle,
  lift,
  cap,
  growthFactor,
  isSeeding,
  isFrost,
  isDry,
  droughtLevel = 0,
  castShadow = true,
}: CropInstancesProps) {
  const { heightAt } = useSceneWorld();
  const droughtTarget = useRef(droughtLevel);
  droughtTarget.current = droughtLevel;
  const droughtNow = useRef(droughtLevel);
  const appliedDrought = useRef(-1);
  const stemMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const crownMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const stemMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const crownMeshRef = useRef<THREE.InstancedMesh | null>(null);
  const groundY = useRef<Float32Array>(new Float32Array(0));
  const plantK = useRef(1);

  const spacing = CROP_SPACING[cropVisual];

  const { stemColor, crownColor } = useMemo(() => {
    if (isSeeding) {
      return {
        stemColor: cropVisual === 'potato' ? '#b45309' : '#d97706',
        crownColor: isFrost ? '#93c5fd' : isDry ? '#ca8a04' : '#65a30d',
      };
    }
    const baseFoliage = isFrost ? '#35603f' : isDry ? '#a3a826' : cropVisual === 'legume' ? '#15803d' : '#1b4332';
    const tip = isFrost
      ? '#9fc4b0'
      : isDry
        ? '#eab308'
        : cropVisual === 'quinoa'
          ? '#b91c1c'
          : cropVisual === 'maize'
            ? '#4d7c0f'
            : '#4ade80';
    return { stemColor: baseFoliage, crownColor: tip };
  }, [isSeeding, isFrost, isDry, cropVisual]);

  // Colours: plant colour (drought-ramped), nudged toward the field canopy colour.
  const baseLook = useMemo(
    () => baseFieldLook({ cropVisual, isDry, isFrost, isSeeding, growthFactor, flooded: false }),
    [cropVisual, isDry, isFrost, isSeeding, growthFactor],
  );
  const pal = useMemo(
    () => ({
      look: emptyLook(),
      stem: new THREE.Color(),
      crown: new THREE.Color(),
      edge: new THREE.Color(),
      dryStem: new THREE.Color('#8a6a2c'),
      dryCrown: new THREE.Color('#c9a23a'),
      tmp: new THREE.Color(),
    }),
    [],
  );

  const applyMatrices = useCallback(
    (set: PlantSet) => {
      const stemMesh = stemMeshRef.current;
      const crownMesh = crownMeshRef.current;
      if (!stemMesh || !crownMesh) return;
      const dry = droughtNow.current;
      appliedDrought.current = dry;
      const cap = stemMesh.instanceMatrix.count;
      if (!stemMesh.instanceColor) stemMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      if (!crownMesh.instanceColor) crownMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
      const sCol = stemMesh.instanceColor.array as Float32Array;
      const cCol = crownMesh.instanceColor.array as Float32Array;
      pal.stem.set(stemColor).lerp(pal.dryStem, dry * 0.7);
      pal.crown.set(crownColor).lerp(pal.dryCrown, dry * 0.85);
      applyDrought(baseLook, dry, false, pal.look);
      pal.edge.copy(pal.look.canopy);
      const blendEdge = !isSeeding;
      const K = plantK.current;
      const tmp = pal.tmp;
      const sArr = stemMesh.instanceMatrix.array as Float32Array;
      const cArr = crownMesh.instanceMatrix.array as Float32Array;
      const g = Math.max(0.05, Math.min(1, growthFactor));
      const H = Math.max(0.03, spacing.maxHeight * g * (1 - 0.45 * dry));
      const tall = cropVisual === 'maize' || cropVisual === 'quinoa';
      const bush = cropVisual === 'potato' || cropVisual === 'legume' || cropVisual === 'vegetable';
      const n = set.count;
      const gyArr = groundY.current;

      for (let i = 0; i < n; i++) {
        const x = set.x[i];
        const z = set.z[i];
        const gy = gyArr[i];
        const rot = set.rot[i];
        const k = set.scale[i] * K;
        const jit = set.jitter[i];
        // Per-plant colour: slight vigour variation, nudged toward the field canopy tint.
        const vig = 0.9 + 0.2 * ((jit * 13.7) % 1);
        const e = blendEdge ? 0.25 : 0;
        tmp.copy(pal.stem).lerp(pal.edge, e).multiplyScalar(vig);
        sCol[i * 3] = tmp.r; sCol[i * 3 + 1] = tmp.g; sCol[i * 3 + 2] = tmp.b;
        tmp.copy(pal.crown).lerp(pal.edge, e).multiplyScalar(vig);
        cCol[i * 3] = tmp.r; cCol[i * 3 + 1] = tmp.g; cCol[i * 3 + 2] = tmp.b;
        if (((jit * 7.31) % 1) < dry * 0.4) {
          writeMatrix(sArr, i, x, gy, z, 0, 0, 0, 0);
          writeMatrix(cArr, i, x, gy, z, 0, 0, 0, 0);
          continue;
        }
        if (isSeeding) {
          // Seed mound + emerging sprout.
          writeMatrix(sArr, i, x, gy + 0.01 * k, z, rot, 0.045 * k, 0.02 * k, 0.035 * k);
          writeMatrix(cArr, i, x, gy + 0.035 * k, z, rot, 0.018 * k, 0.035 * k, 0.018 * k);
          continue;
        }
        const h = H * k;
        if (tall) {
          const r = (cropVisual === 'maize' ? 0.012 : 0.009) * k;
          writeMatrix(sArr, i, x, gy + h * 0.5, z, rot, r, h, r);
          const w = (cropVisual === 'maize' ? 0.32 : 0.15) * (0.4 + 0.6 * g) * k;
          writeMatrix(cArr, i, x, gy + h * 0.62, z, rot, w, (h * 0.6) / 1.35, w);
        } else if (bush) {
          writeMatrix(sArr, i, x, gy + h * 0.3, z, rot, 0.01 * k, h * 0.6, 0.01 * k);
          const w = spacing.row * 0.42 * (0.45 + 0.55 * g) * (1 - 0.3 * dry) * k;
          const sy = Math.min(w * 0.8, h * 0.55);
          writeMatrix(cArr, i, x, gy + h - sy * 0.9, z, rot, w, sy, w);
        } else {
          // Rice / grain / pasture tuft
          writeMatrix(sArr, i, x, gy + h * 0.5, z, rot, 0.004 * k, h, 0.004 * k);
          const w = (cropVisual === 'cover' ? 0.06 : 0.05) * k;
          writeMatrix(cArr, i, x, gy + h * 0.5, z, rot, w, (h * 0.95) / 1.35, w);
        }
      }
      stemMesh.count = n;
      crownMesh.count = n;
      stemMesh.instanceMatrix.needsUpdate = true;
      crownMesh.instanceMatrix.needsUpdate = true;
      stemMesh.instanceColor.needsUpdate = true;
      crownMesh.instanceColor.needsUpdate = true;
    },
    [cropVisual, growthFactor, isSeeding, spacing, stemColor, crownColor, baseLook, pal],
  );

  const plants = useParcelPlants(polyXZ, spacing, rowAngle, cap);
  const set = plants.set;
  plantK.current = plants.k;

  // Ground heights (terrain may load later) + matrices; also re-applied on growth/stage changes.
  useEffect(() => {
    if (groundY.current.length < set.x.length) groundY.current = new Float32Array(set.x.length);
    for (let i = 0; i < set.count; i++) groundY.current[i] = heightAt(set.x[i], set.z[i]) + lift;
    applyMatrices(set);
  }, [heightAt, lift, set, applyMatrices]);

  useFrame((_, delta) => {
    const k = 1 - Math.exp(-delta * 2.5);
    const prev = droughtNow.current;
    droughtNow.current = prev + (droughtTarget.current - prev) * k;
    if (Math.abs(droughtNow.current - droughtTarget.current) < 0.002) droughtNow.current = droughtTarget.current;
    const d = droughtNow.current;
    if (Math.abs(d - appliedDrought.current) > 0.01 || (d === droughtTarget.current && d !== appliedDrought.current)) applyMatrices(set);
  });

  const capacity = set.x.length;
  const coneCrown = cropVisual === 'maize' || cropVisual === 'quinoa' || cropVisual === 'rice' || cropVisual === 'grain' || cropVisual === 'cover';

  return (
    <group>
      <instancedMesh
        key={`s${capacity}`}
        ref={stemMeshRef}
        args={[undefined, undefined, capacity]}
        castShadow={castShadow}
        receiveShadow
        frustumCulled={false}
        count={0}
      >
        <cylinderGeometry args={[0.75, 1, 1, 5, 1, true]} />
        <meshStandardMaterial ref={stemMatRef} color="#ffffff" roughness={0.82} side={THREE.DoubleSide} />
      </instancedMesh>

      <instancedMesh
        key={`c${capacity}${coneCrown ? 'c' : 'b'}`}
        ref={crownMeshRef}
        args={[undefined, undefined, capacity]}
        castShadow={castShadow}
        receiveShadow
        frustumCulled={false}
        count={0}
      >
        {coneCrown ? <coneGeometry args={[1, 1.35, 6]} /> : <icosahedronGeometry args={[0.95, 0]} />}
        <meshStandardMaterial ref={crownMatRef} color="#ffffff" roughness={0.72} flatShading />
      </instancedMesh>
    </group>
  );
}
