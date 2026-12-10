import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useSceneWorld } from './sceneContext';

/* ------------------------------------------------------------------ */
/* Tiny shared atmosphere store (WeatherFX/CelestialSky/Birds/Clouds). */
/* ------------------------------------------------------------------ */
export interface AtmosphereState {
  precipMm: number;
  solarKwh: number;
  isFrost: boolean;
  /** 0 night .. 1 full day (written by CelestialSky). */
  daylight: number;
}
let atmosphere: AtmosphereState = { precipMm: 0, solarKwh: 5, isFrost: false, daylight: 1 };
const listeners = new Set<() => void>();
export function setAtmosphere(patch: Partial<AtmosphereState>) {
  const next = { ...atmosphere, ...patch };
  if ((Object.keys(next) as (keyof AtmosphereState)[]).every((k) => next[k] === atmosphere[k])) return;
  atmosphere = next;
  listeners.forEach((l) => l());
}
export function useAtmosphere(): AtmosphereState {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => atmosphere,
  );
}
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
/** 0 = no rain, 1 = downpour. precipMm is monthly mean from NASA POWER. */
export const rainIntensity = (precipMm: number) => clamp01((precipMm - 45) / 180);
/** 0 = clear sky .. 1 = fully overcast. */
export const overcastAmount = (precipMm: number) => Math.pow(clamp01(precipMm / 230), 0.85);

export function usePrefersReducedMotion() {
  return useMemo(
    () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
    [],
  );
}

/* ------------------------------------------------------------------ */
/* Rain streaks + ground splashes                                      */
/* ------------------------------------------------------------------ */
const MAX_DROPS = 9000;
const MAX_SPLASH = 260;

const dropVert = /* glsl */ `
  attribute vec4 aSeed;
  uniform float uTime, uSize, uHeight, uBaseY, uFall, uStreak, uRadius;
  uniform vec2 uCenter;
  uniform vec2 uWind;
  varying vec2 vUv;
  varying float vFade;
  void main(){
    float half_ = uSize * 0.5;
    // wrap in world space so the volume follows the camera without popping
    vec2 xz = mod(aSeed.xz * uSize - uCenter, uSize) + uCenter - half_;
    float speed = uFall * (0.85 + 0.3 * aSeed.w);
    float ph = fract(aSeed.y - uTime * speed / uHeight);
    float y = uBaseY + ph * uHeight;
    // lean with wind (further drift the higher the drop is)
    xz += uWind * (ph * uHeight) * 0.18;
    vec3 wp = vec3(xz.x, y, xz.y);
    vec3 dir = normalize(vec3(uWind.x * 0.18, -1.0, uWind.y * 0.18));
    vec3 toCam = cameraPosition - wp;
    float dist = length(toCam);
    vec3 side = normalize(cross(dir, toCam));
    float len = max(0.05, dist * 0.028) * uStreak * (0.7 + 0.6 * aSeed.w);
    float wid = max(0.004, dist * 0.0011);
    vec3 pos = wp - dir * (position.y + 0.5) * len + side * position.x * wid;
    vUv = uv;
    // fade near/far in the volume and at its vertical ends
    float horiz = length(wp.xz - cameraPosition.xz);
    vFade = (1.0 - smoothstep(uRadius * 0.55, uRadius, horiz))
          * smoothstep(0.0, 0.08, ph) * (1.0 - smoothstep(0.92, 1.0, ph))
          * smoothstep(0.3, 1.2, dist);
    gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.0);
  }
`;
const dropFrag = /* glsl */ `
  uniform vec3 uColor; uniform float uOpacity;
  varying vec2 vUv; varying float vFade;
  void main(){
    float across = 1.0 - abs(vUv.x - 0.5) * 2.0;
    float along = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y) * 0.0);
    float a = across * across * along * (0.25 + 0.75 * vUv.y) * vFade * uOpacity;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor, a);
  }
`;
const splashVert = /* glsl */ `
  attribute vec4 aSplash; // xyz = ground position, w = life 0..1
  uniform float uMin;
  varying float vLife; varying vec2 vUv;
  void main(){
    vLife = aSplash.w;
    vUv = uv;
    float dist = distance(cameraPosition, aSplash.xyz);
    float r = max(uMin, dist * 0.0045) * (0.25 + vLife);
    vec3 pos = aSplash.xyz + vec3(position.x * r, 0.01, position.y * r);
    float vis = step(aSplash.w, 0.999) * (1.0 - smoothstep(30.0, 60.0, dist));
    gl_Position = projectionMatrix * viewMatrix * vec4(pos, 1.0);
    if (vis < 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;
const splashFrag = /* glsl */ `
  uniform vec3 uColor; uniform float uOpacity;
  varying float vLife; varying vec2 vUv;
  void main(){
    float d = length(vUv - 0.5) * 2.0;
    float ring = smoothstep(0.62, 0.8, d) * (1.0 - smoothstep(0.8, 1.0, d));
    float a = ring * (1.0 - vLife) * (1.0 - vLife) * uOpacity;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor, a);
  }
`;

export function Rain({ precipMm }: { precipMm: number }) {
  const world = useSceneWorld();
  const reduced = usePrefersReducedMotion();
  const camera = useThree((s) => s.camera);
  const { daylight } = useAtmosphere();
  const intensity = rainIntensity(precipMm) * (reduced ? 0.45 : 1);
  const active = precipMm >= 45;

  const tmp = useMemo(() => ({ fwd: new THREE.Vector3(), tgt: new THREE.Vector3(), R: 30 }), []);

  const dropGeo = useMemo(() => {
    const g = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(1, 1);
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    g.setAttribute('uv', base.getAttribute('uv'));
    const seeds = new Float32Array(MAX_DROPS * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    g.instanceCount = MAX_DROPS;
    return g;
  }, []);

  const splashState = useMemo(() => {
    const g = new THREE.InstancedBufferGeometry();
    const base = new THREE.PlaneGeometry(2, 2); // xy plane, shader lays it flat on xz
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    g.setAttribute('uv', base.getAttribute('uv'));
    const data = new Float32Array(MAX_SPLASH * 4);
    const attr = new THREE.InstancedBufferAttribute(data, 4);
    attr.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aSplash', attr);
    g.instanceCount = MAX_SPLASH;
    const phase = new Float32Array(MAX_SPLASH);
    const cycle = new Int32Array(MAX_SPLASH).fill(-1);
    const period = new Float32Array(MAX_SPLASH);
    for (let i = 0; i < MAX_SPLASH; i++) {
      phase[i] = Math.random();
      period[i] = 0.45 + Math.random() * 0.4;
    }
    return { g, data, attr, phase, cycle, period };
  }, []);

  const dropMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: dropVert,
        fragmentShader: dropFrag,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uSize: { value: 30 },
          uHeight: { value: 12 },
          uBaseY: { value: 0 },
          uFall: { value: 1 },
          uStreak: { value: 1 },
          uRadius: { value: 15 },
          uCenter: { value: new THREE.Vector2() },
          uWind: { value: new THREE.Vector2(0.4, 0.15) },
          uColor: { value: new THREE.Color('#c9d6e2') },
          uOpacity: { value: 0.4 },
        },
      }),
    [],
  );
  const splashMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: splashVert,
        fragmentShader: splashFrag,
        transparent: true,
        depthWrite: false,
        uniforms: { uMin: { value: 0.02 }, uColor: { value: new THREE.Color('#dfe8f0') }, uOpacity: { value: 0.5 } },
      }),
    [],
  );
  useEffect(
    () => () => {
      dropGeo.dispose();
      splashState.g.dispose();
      dropMat.dispose();
      splashMat.dispose();
    },
    [dropGeo, splashState, dropMat, splashMat],
  );

  useFrame((state) => {
    if (!active) return;
    // Rain volume (metres) scales with the camera distance to the orbit target, snapped to powers of
    // two so drops don't jump while zooming. 1 unit = 1 m.
    const controls = state.controls as unknown as { target?: THREE.Vector3 } | null;
    if (controls?.target) tmp.tgt.copy(controls.target); else tmp.tgt.set(0, 0, 0);
    const camDist = camera.position.distanceTo(tmp.tgt);
    const wantR = THREE.MathUtils.clamp(camDist * 0.7, 12, Math.min(600, world.terrainRadius * 0.5));
    tmp.R = 2 ** Math.round(Math.log2(wantR));
    const R = tmp.R;
    const size = R * 2;
    const height = R * 0.75;
    const u = dropMat.uniforms;
    const t = reduced ? 0 : state.clock.elapsedTime;
    camera.getWorldDirection(tmp.fwd);
    const cx = camera.position.x + tmp.fwd.x * R * 0.35;
    const cz = camera.position.z + tmp.fwd.z * R * 0.35;
    const gy = world.heightAt(cx, cz);
    u.uTime.value = t;
    u.uSize.value = size;
    u.uHeight.value = height;
    u.uRadius.value = R;
    u.uBaseY.value = gy - 0.05;
    u.uCenter.value.set(cx, cz);
    u.uFall.value = height * (0.85 + intensity * 0.5);
    u.uStreak.value = 0.8 + intensity * 0.8;
    // gentle, slowly veering wind (stronger in heavy rain)
    const w = (0.35 + intensity * 0.6) * (1 + 0.25 * Math.sin(t * 0.21));
    const ang = 0.6 + 0.35 * Math.sin(t * 0.07);
    u.uWind.value.set(Math.cos(ang) * w, Math.sin(ang) * w);
    const lum = 0.35 + 0.65 * daylight;
    u.uColor.value.setRGB(0.78 * lum, 0.83 * lum, 0.89 * lum);
    u.uOpacity.value = 0.22 + intensity * 0.3;
    dropGeo.instanceCount = Math.round(MAX_DROPS * (0.06 + 0.94 * intensity));

    splashMat.uniforms.uMin.value = 0.03;
    splashMat.uniforms.uColor.value.setRGB(0.85 * lum, 0.9 * lum, 0.95 * lum);
    // splashes: reposition each ring when its cycle restarts (needs heightAt on CPU)
    const { data, attr, phase, cycle, period } = splashState;
    const n = Math.round(MAX_SPLASH * (0.1 + 0.9 * intensity));
    splashState.g.instanceCount = n;
    const rs = R * 0.8;
    for (let i = 0; i < n; i++) {
      const p = phase[i] + t / period[i];
      const c = Math.floor(p);
      if (c !== cycle[i]) {
        cycle[i] = c;
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * rs;
        const x = cx + Math.cos(a) * r;
        const z = cz + Math.sin(a) * r;
        data[i * 4] = x;
        data[i * 4 + 1] = world.heightAt(x, z);
        data[i * 4 + 2] = z;
      }
      data[i * 4 + 3] = p - c;
    }
    attr.needsUpdate = true;
  });

  if (!active) return null;
  return (
    <>
      <mesh geometry={dropGeo} material={dropMat} frustumCulled={false} renderOrder={10} />
      <mesh geometry={splashState.g} material={splashMat} frustumCulled={false} renderOrder={9} />
    </>
  );
}
