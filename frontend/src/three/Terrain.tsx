import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import type { TerrainData } from './terrainTiles';

interface TerrainProps {
  data: TerrainData | null;
  metersPerUnit: number;
  exaggeration?: number;
  lite?: boolean;
}

function makeFalloffMap(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, '#fff');
  g.addColorStop(0.7, '#fff');
  g.addColorStop(1, '#000');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  return new THREE.CanvasTexture(c);
}

function makeNeutralTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#6b7255';
  ctx.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Single-draw-call terrain mesh: real SRTM-derived relief + satellite imagery, centred on the parcel. */
export function Terrain({ data, metersPerUnit, exaggeration = 1.4, lite = false }: TerrainProps) {
  const gl = useThree((s) => s.gl);
  const radiusM = data?.radiusM ?? 1000;
  const R = radiusM / metersPerUnit;

  const geometry = useMemo(() => {
    const seg = lite ? 128 : 256;
    const geo = new THREE.PlaneGeometry(2 * R, 2 * R, seg, seg);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    if (data && data.elevationOk) {
      const { grid, heights, centerElev } = data;
      const k = exaggeration / metersPerUnit;
      const n = seg + 1;
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const gi = Math.round((i / seg) * (grid - 1));
          const gj = Math.round((j / seg) * (grid - 1));
          pos.setY(j * n + i, (heights[gj * grid + gi] - centerElev) * k);
        }
      }
    }
    geo.computeVertexNormals();
    return geo;
  }, [data, R, metersPerUnit, exaggeration, lite]);

  const { map, alphaMap } = useMemo(() => {
    const m = data?.imageryCanvas ? new THREE.CanvasTexture(data.imageryCanvas) : makeNeutralTexture();
    m.colorSpace = THREE.SRGBColorSpace;
    m.anisotropy = Math.min(lite ? 4 : 8, gl.capabilities.getMaxAnisotropy());
    m.needsUpdate = true;
    return { map: m, alphaMap: makeFalloffMap() };
  }, [data, gl, lite]);

  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(
    () => () => {
      map.dispose();
      alphaMap.dispose();
    },
    [map, alphaMap],
  );

  return (
    <mesh geometry={geometry} receiveShadow position={[0, -0.02, 0]} renderOrder={-1}>
      <meshStandardMaterial
        map={map}
        alphaMap={alphaMap}
        transparent
        roughness={0.95}
        metalness={0}
        color={data?.imageryCanvas ? '#d9d9d9' : '#ffffff'}
      />
    </mesh>
  );
}
