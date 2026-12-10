import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import * as THREE from 'three';
import type { CropVisualType } from '../lib/parcelGeometry';
import { buildDrapedTriangles, buildFurrowLines, clamp, CROP_SPACING, densifyPolygonXZ, type PointXZ } from './geometry';
import { applyDrought, baseFieldLook, DRY_CANOPY, emptyLook } from './fieldLook';
import { fieldRows, nearAlbedo } from './lodStore';
import { useSceneWorld } from './sceneContext';

interface FieldGroundProps {
  polyXZ: PointXZ[];
  isFrost: boolean;
  isDry: boolean;
  isSeeding?: boolean;
  growthFactor: number;
  cropVisual: CropVisualType;
  precipMm: number;
  isIrrigated: boolean;
  droughtLevel?: number;
  /** Row orientation (radians, see rowAngle). */
  rowAngle?: number;
  /** Parcel bbox extent (m). */
  extentM?: number;
  /** Terrain grid cell size (m): drape resolution. */
  cellM?: number;
  /** Height (m) of the draped surface above the terrain mesh. */
  lift?: number;
}

/**
 * Far-LOD field shader: a translucent crop tint over the real satellite imagery underneath, with
 * procedural rows at the real agronomic spacing computed from the world position (metres).
 * Rows/plants are antialiased with fwidth() and fade to their exact area-average once they get
 * sub-pixel, so there is never moiré or a grey mip average.
 */
const FIELD_VERT_HEAD = /* glsl */ `
#include <common>
varying vec3 vFieldPos;
`;
const FIELD_VERT_POS = /* glsl */ `
#include <begin_vertex>
vFieldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
`;
const FIELD_FRAG_HEAD = /* glsl */ `
#include <common>
varying vec3 vFieldPos;
uniform vec3 uSoil;
uniform vec3 uCanopy;
uniform float uCoverage;
uniform vec2 uRowDir;
uniform vec2 uSpacing;
uniform float uRidge;
`;
const FIELD_FRAG_COLOR = /* glsl */ `
{
  // Row space: u across rows (in row spacings, rows at integers — same grid as the near-LOD plants),
  // v along rows (in plant spacings).
  float ru = (vFieldPos.x * uRowDir.x - vFieldPos.z * uRowDir.y) / uSpacing.x;
  float rv = (vFieldPos.x * uRowDir.y + vFieldPos.z * uRowDir.x) / uSpacing.y;
  float fu = fwidth(ru);
  float fv = fwidth(rv);
  // 1 while a row/plant spans >= ~4 px, 0 once it would alias (> ~0.5 cycles per pixel).
  float rowVis = 1.0 - smoothstep(0.18, 0.5, fu);
  float plantVis = 1.0 - smoothstep(0.18, 0.5, fv);
  float du = abs(fract(ru + 0.5) - 0.5);
  float dv = abs(fract(rv + 0.5) - 0.5);
  float cov = clamp(uCoverage, 0.0, 1.0);
  // Canopy band around each row; bulges once per plant (mean width stays = coverage).
  float bulge = mix(1.0, 0.8 + 0.4 * (1.0 - 2.0 * dv), plantVis);
  float hw = min(0.5 * cov * bulge, 0.5);
  float aa = max(fu, 1e-4) * 0.75;
  float band = cov <= 0.001 ? 0.0 : 1.0 - smoothstep(hw - aa, hw + aa, du);
  float pattern = mix(cov, band, rowVis);
  // Hilled ridges: lit crest on the row, darker furrow between rows.
  float shade = 1.0 + uRidge * rowVis * 0.16 * cos(6.2831853 * ru);
  vec3 fieldCol = mix(uSoil, uCanopy, pattern) * shade;
  // Far: light tint over the photo (bare ≈ 0.14, closed canopy ≈ 0.5). Near: real rows dominate.
  float soilA = mix(0.14, 0.72, rowVis);
  float canopyA = mix(0.5, 0.88, rowVis);
  diffuseColor.rgb = fieldCol;
  diffuseColor.a = mix(soilA, canopyA, pattern);
}
#include <color_fragment>
`;

export function FieldGround({
  polyXZ,
  isFrost,
  isDry,
  isSeeding = false,
  growthFactor,
  cropVisual,
  precipMm,
  isIrrigated,
  droughtLevel = 0,
  rowAngle = 0,
  extentM = 100,
  cellM = 4,
  lift = 0.05,
}: FieldGroundProps) {
  const dryNow = useRef(droughtLevel);
  const dryTarget = useRef(droughtLevel);
  dryTarget.current = droughtLevel;
  const { heightAt } = useSceneWorld();
  const spacing = CROP_SPACING[cropVisual];
  const flooded = cropVisual === 'rice' && (precipMm >= 45 || isIrrigated);

  // Parcel surface draped on the real terrain at true scale (rows come from world position in the shader).
  const surfaceGeo = useMemo(() => {
    const maxEdge = Math.max(0.5, cellM, extentM / 120);
    const xz = buildDrapedTriangles(polyXZ, maxEdge);
    const nv = xz.length / 2;
    const pos = new Float32Array(nv * 3);
    const nrm = new Float32Array(nv * 3);
    const eps = Math.max(0.5, cellM);
    const n = new THREE.Vector3();
    const col = new Float32Array(nv * 3);
    // Macro in-field variability (soil/vigour patches) so the far LOD doesn't read as a flat tint.
    const w = clamp(extentM / 8, 18, 400);
    for (let i = 0; i < nv; i++) {
      const x = xz[i * 2];
      const z = xz[i * 2 + 1];
      pos[i * 3] = x;
      pos[i * 3 + 1] = heightAt(x, z) + lift;
      pos[i * 3 + 2] = z;
      const dx = (heightAt(x + eps, z) - heightAt(x - eps, z)) / (2 * eps);
      const dz = (heightAt(x, z + eps) - heightAt(x, z - eps)) / (2 * eps);
      n.set(-dx, 1, -dz).normalize();
      nrm[i * 3] = n.x;
      nrm[i * 3 + 1] = n.y;
      nrm[i * 3 + 2] = n.z;
      const v =
        Math.sin(x / w + Math.sin(z / (w * 1.7))) * Math.cos(z / (w * 1.3) + x / (w * 2.3)) * 0.6 +
        Math.sin((x + z) / (w * 0.45)) * Math.sin((x - z) / (w * 0.6)) * 0.4;
      const k = 0.94 + 0.1 * v;
      col[i * 3] = k;
      col[i * 3 + 1] = k + 0.03 * v;
      col[i * 3 + 2] = k;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }, [polyXZ, heightAt, cellM, extentM, lift]);
  useEffect(() => () => surfaceGeo.dispose(), [surfaceGeo]);

  const uniforms = useMemo(
    () => ({
      uSoil: { value: new THREE.Color() },
      uCanopy: { value: new THREE.Color() },
      uCoverage: { value: 0 },
      uRowDir: { value: new THREE.Vector2(1, 0) },
      uSpacing: { value: new THREE.Vector2(0.75, 0.3) },
      uRidge: { value: 0 },
    }),
    [],
  );

  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
      metalness: 0.02,
    });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', FIELD_VERT_HEAD)
        .replace('#include <begin_vertex>', FIELD_VERT_POS);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', FIELD_FRAG_HEAD)
        .replace('#include <color_fragment>', FIELD_FRAG_COLOR);
    };
    m.customProgramCacheKey = () => 'field-ground-rows-v1';
    return m;
  }, [uniforms]);
  useEffect(() => () => material.dispose(), [material]);

  useEffect(() => {
    material.roughness = flooded ? 0.35 : 0.92;
  }, [material, flooded]);

  useEffect(() => {
    uniforms.uRowDir.value.set(Math.cos(rowAngle), Math.sin(rowAngle));
  }, [uniforms, rowAngle]);

  const base = useMemo(
    () => baseFieldLook({ cropVisual, isDry, isFrost, isSeeding, growthFactor, flooded }),
    [cropVisual, isDry, isFrost, isSeeding, growthFactor, flooded],
  );
  const cur = useMemo(emptyLook, []);

  useFrame((_, delta) => {
    dryNow.current += (dryTarget.current - dryNow.current) * (1 - Math.exp(-delta * 2.5));
    if (Math.abs(dryNow.current - dryTarget.current) < 0.002) dryNow.current = dryTarget.current;
    applyDrought(base, dryNow.current, flooded, cur);
    if (nearAlbedo.set) {
      // GLB species: canopy = the model's own average colour (keeps a hint of the state tint), then drought.
      cur.canopy.copy(nearAlbedo.color).lerp(base.canopy, 0.25).lerp(DRY_CANOPY, clamp(dryNow.current, 0, 1) * 0.85);
    }
    uniforms.uSoil.value.copy(cur.soil);
    uniforms.uCanopy.value.copy(cur.canopy);
    uniforms.uCoverage.value = cur.coverage;
    uniforms.uRidge.value = cur.ridge ? 1 : 0;
    // Rows on the same (visual) grid as the plants drawn on top.
    if (fieldRows.set) uniforms.uSpacing.value.set(fieldRows.row, fieldRows.plant);
    else uniforms.uSpacing.value.set(spacing.row, spacing.plant);
  });

  const lineStep = Math.max(cellM, extentM / 60, 0.5);
  const furrowLines = useMemo(
    () =>
      buildFurrowLines(polyXZ, rowAngle, extentM, lineStep).map((pts) =>
        pts.map(([x, z]): [number, number, number] => [x, heightAt(x, z) + lift * 1.5 + 0.02, z]),
      ),
    [polyXZ, rowAngle, extentM, lineStep, heightAt, lift],
  );

  const borderPoints = useMemo(() => {
    if (polyXZ.length < 3) return [];
    let perim = 0;
    for (let i = 0; i < polyXZ.length; i++) {
      const a = polyXZ[i];
      const b = polyXZ[(i + 1) % polyXZ.length];
      perim += Math.hypot(b.x - a.x, b.z - a.z);
    }
    const dense = densifyPolygonXZ(polyXZ, Math.max(0.5, cellM * 0.5, perim / 1500));
    const pts: Array<[number, number, number]> = dense.map((p) => [p.x, heightAt(p.x, p.z) + lift * 2 + 0.05, p.z]);
    pts.push(pts[0]);
    return pts;
  }, [polyXZ, heightAt, cellM, lift]);

  const furrowColor = flooded ? '#7dd3fc' : isFrost ? '#79816a' : '#3b2814';

  return (
    <group>
      {/* Far-LOD crop surface: translucent crop tint + procedural real-spacing rows over the satellite photo */}
      <mesh geometry={surfaceGeo} material={material} receiveShadow />

      {/* Tramlines / contour furrows (spacing scales with the parcel) */}
      {furrowLines.map((pts, idx) => (
        <Line key={idx} points={pts} color={furrowColor} lineWidth={1.2} transparent opacity={0.4} />
      ))}

      {/* Parcel boundary: glowing lime outline draped on terrain (width in pixels) */}
      {borderPoints.length >= 4 && (
        <>
          <Line points={borderPoints} color="#a3e635" lineWidth={7} transparent opacity={0.22} toneMapped={false} depthWrite={false} />
          <Line points={borderPoints} color="#bef264" lineWidth={2.6} toneMapped={false} />
        </>
      )}
    </group>
  );
}
