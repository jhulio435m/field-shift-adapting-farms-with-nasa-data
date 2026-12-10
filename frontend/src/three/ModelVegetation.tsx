import { useMemo, useEffect, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import type { PointXZ } from './geometry';
import { nearAlbedo } from './lodStore';
import { useParcelPlants, writeMatrix } from './nearLod';
import { useSceneWorld } from './sceneContext';
import { modelUrl, vegetationSpacing, type GrowthStage, type VegetationId } from './vegetationCatalog';

interface ModelVegetationProps {
  id: VegetationId;
  stage: GrowthStage;
  polyXZ: PointXZ[];
  rowAngle: number;
  /** Height (m) of the draped field surface above the terrain mesh. */
  lift: number;
  growth?: number;
  /** Triangle budget for all instances (scales the instance cap with model complexity). */
  triBudget?: number;
  castShadow?: boolean;
}

/**
 * GLB crop models over the whole parcel: real spacing/height on small parcels, otherwise a fixed
 * observable number of representative plants (spacing and size × k, see useParcelPlants).
 */
export function ModelVegetation({
  id,
  stage,
  polyXZ,
  rowAngle,
  lift,
  growth = 1,
  triBudget = 1_500_000,
  castShadow = true,
}: ModelVegetationProps) {
  const { heightAt } = useSceneWorld();
  useEffect(() => {
    ([1, 2, 3, 4] as const).forEach((s) => useGLTF.preload(modelUrl(id, s)));
  }, [id]);
  const { scene } = useGLTF(modelUrl(id, stage));
  const spec = vegetationSpacing[id];
  const height = spec.height * Math.max(0.15, growth);

  // Model geometry normalised to max dimension 1, base at y = 0.
  const meshes = useMemo(() => {
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(scene);
    const size = box.getSize(new THREE.Vector3());
    const scale = 1 / Math.max(size.x, size.y, size.z, 0.001);
    const normalize = new THREE.Matrix4()
      .makeScale(scale, scale, scale)
      .multiply(new THREE.Matrix4().makeTranslation(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2));
    const result: { geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[] }[] = [];
    scene.traverse((node) => {
      if (node instanceof THREE.Mesh)
        result.push({ geometry: node.geometry.clone().applyMatrix4(normalize.clone().multiply(node.matrixWorld)), material: node.material });
    });
    return result;
  }, [scene]);
  useEffect(() => () => meshes.forEach((m) => m.geometry.dispose()), [meshes]);

  // Publish the model's average albedo so the field canopy tint matches the models.
  useEffect(() => {
    nearAlbedo.color.copy(averageAlbedo(meshes));
    nearAlbedo.set = true;
    return () => {
      nearAlbedo.set = false;
    };
  }, [meshes]);

  const cap = useMemo(() => {
    const tris = meshes.reduce((a, m) => a + (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, 0);
    return Math.max(300, Math.min(40000, Math.floor(triBudget / Math.max(1, tris))));
  }, [meshes, triBudget]);

  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);

  const write = (xs: Float32Array, zs: Float32Array, rot: Float32Array, k: Float32Array, n: number) => {
    for (const mesh of refs.current) {
      if (!mesh) continue;
      const arr = mesh.instanceMatrix.array as Float32Array;
      for (let i = 0; i < n; i++) {
        const s = height * k[i];
        writeMatrix(arr, i, xs[i], heightAt(xs[i], zs[i]) + lift, zs[i], rot[i], s, s, s);
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    }
  };

  // Crop stand: whole parcel (re-written when height, terrain or the model changes).
  const plants = useParcelPlants(polyXZ, spec, rowAngle, cap);
  useEffect(() => {
    const s = plants.set;
    const k = new Float32Array(s.count);
    for (let i = 0; i < s.count; i++) k[i] = s.scale[i] * plants.k;
    write(s.x, s.z, s.rot, k, s.count);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plants, height, heightAt, lift, meshes]);

  return (
    <group>
      {meshes.map((m, i) => (
        <instancedMesh
          key={`${i}-${cap}`}
          ref={(el) => {
            refs.current[i] = el;
          }}
          args={[m.geometry, m.material, cap]}
          count={0}
          castShadow={castShadow}
          receiveShadow
          frustumCulled={false}
        />
      ))}
    </group>
  );
}

/** Triangle-weighted average albedo (linear) of a model: material colour × mean texel of its map. */
function averageAlbedo(meshes: { geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[] }[]): THREE.Color {
  const acc = new THREE.Color(0, 0, 0);
  const tmp = new THREE.Color();
  let wSum = 0;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 8;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  for (const m of meshes) {
    const mat = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
    const w = (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
    tmp.copy(mat.color ?? tmp.setRGB(1, 1, 1));
    const img = mat.map?.image as CanvasImageSource | undefined;
    if (img && ctx) {
      try {
        ctx.clearRect(0, 0, 8, 8);
        ctx.drawImage(img, 0, 0, 8, 8);
        const d = ctx.getImageData(0, 0, 8, 8).data;
        let r = 0, g = 0, b = 0, n = 0;
        for (let i = 0; i < d.length; i += 4) {
          if (d[i + 3] < 128) continue;
          r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
        }
        if (n > 0) tmp.multiply(new THREE.Color().setRGB(r / n / 255, g / n / 255, b / n / 255, THREE.SRGBColorSpace));
      } catch {
        // Unreadable texture: material colour only.
      }
    }
    acc.r += tmp.r * w; acc.g += tmp.g * w; acc.b += tmp.b * w;
    wSum += w;
  }
  return wSum > 0 ? acc.multiplyScalar(1 / wSum) : acc.setRGB(0.2, 0.35, 0.15);
}
