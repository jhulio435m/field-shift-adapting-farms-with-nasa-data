import { Component, Suspense, useMemo, useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import { Cloud, Clouds } from '@react-three/drei';
import * as THREE from 'three';
import { useSceneWorld } from './sceneContext';
import { overcastAmount, useAtmosphere, usePrefersReducedMotion } from './Rain';

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function CloudsInner({ precipMm, solarKwh }: { precipMm: number; solarKwh: number }) {
  const { terrainRadius: R } = useSceneWorld();
  const { daylight } = useAtmosphere();
  const reduced = usePrefersReducedMotion();
  const group = useRef<THREE.Group>(null);

  const cover = overcastAmount(precipMm);
  // sunny months (high solar) thin the cover further
  const clearness = THREE.MathUtils.clamp((solarKwh - 3) / 4, 0, 1) * (1 - cover);
  const count = Math.round(3 + cover * 10 - clearness * 1);
  const altitude = R * THREE.MathUtils.lerp(1.5, 0.95, cover); // keep above the orbit camera: lower & denser when rainy

  const clouds = useMemo(() => {
    const r = rng(7919);
    return Array.from({ length: 14 }, (_, i) => {
      const a = r() * Math.PI * 2;
      const d = Math.sqrt(r()) * R * 1.35 + R * 0.15;
      return {
        seed: i + 1,
        x: Math.cos(a) * d,
        z: Math.sin(a) * d,
        dy: (r() - 0.5) * R * 0.12,
        s: 0.7 + r() * 0.8,
      };
    });
  }, [R]);

  useFrame((_, dt) => {
    if (group.current && !reduced) group.current.rotation.y += dt * 0.004; // slow drift
  });

  // colour: white (clear, sunlit) -> slate grey (rain); darkens at night
  const base = useMemo(() => new THREE.Color(), []);
  base.set('#ffffff').lerp(new THREE.Color('#7d8791'), cover * 0.9).multiplyScalar(0.25 + 0.75 * daylight);
  const opacity = THREE.MathUtils.lerp(0.35, 0.85, cover);

  return (
    <Clouds texture="/models/fauna/cloud.png" material={THREE.MeshLambertMaterial} limit={400} frustumCulled={false}>
      <group ref={group}>
        {clouds.slice(0, count).map((c) => (
          <Cloud
            key={c.seed}
            seed={c.seed}
            position={[c.x, altitude + c.dy, c.z]}
            bounds={[R * 0.32 * c.s * (1 + cover * 0.6), R * (0.035 + cover * 0.05), R * 0.2 * c.s]}
            segments={clearness > 0.5 ? 14 : 22}
            volume={R * (0.1 + cover * 0.1) * c.s}
            color={base}
            opacity={opacity * (0.7 + 0.3 * (c.s - 0.7))}
            fade={R * 0.6}
            speed={reduced ? 0 : 0.06}
            growth={R * 0.12}
            concentrate="inside"
          />
        ))}
      </group>
    </Clouds>
  );
}

export function CloudLayer({ precipMm, solarKwh }: { precipMm: number; solarKwh: number }) {
  return (
    <Boundary>
      <Suspense fallback={null}>
        <CloudsInner precipMm={precipMm} solarKwh={solarKwh} />
      </Suspense>
    </Boundary>
  );
}
