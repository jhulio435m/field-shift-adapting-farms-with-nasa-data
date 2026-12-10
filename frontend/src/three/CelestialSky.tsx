import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Sky } from '@react-three/drei';
import type { Sky as SkyImpl } from 'three-stdlib';
import * as THREE from 'three';
import { getPosition, getMoonPosition, getMoonIllumination } from 'suncalc';
import { cameraFarFor, useSceneWorld } from './sceneContext';
import { overcastAmount, rainIntensity, setAtmosphere, useAtmosphere } from './Rain';

function direction(azimuth: number, altitude: number) {
  const az = THREE.MathUtils.degToRad(azimuth), alt = THREE.MathUtils.degToRad(altitude);
  // Parcel coordinates: +X east, -Z north, +Y up.
  return new THREE.Vector3(Math.sin(az)*Math.cos(alt),Math.sin(alt),-Math.cos(az)*Math.cos(alt));
}

const C = {
  night: new THREE.Color('#0a1224'),
  dayHaze: new THREE.Color('#bdd1e0'),
  warmHaze: new THREE.Color('#f0b48c'),
  overcast: new THREE.Color('#9aa4aa'),
  sunLow: new THREE.Color('#ff9a52'),
  sunMid: new THREE.Color('#ffd7a3'),
  sunHigh: new THREE.Color('#fff4e2'),
  skyBlue: new THREE.Color('#b4d0f0'),
  ground: new THREE.Color('#5d5a3c'),
};

const domeVert = 'varying vec3 vDir; void main(){vDir=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}';
const domeFrag = 'uniform vec3 uColor; uniform float uAmount; varying vec3 vDir; void main(){float a=uAmount*mix(0.8,0.97,smoothstep(0.0,0.5,vDir.y));gl_FragColor=vec4(uColor*mix(1.0,0.82,smoothstep(0.1,0.9,vDir.y)),a);}';

export function CelestialSky({ instant, lat, lon, solarKwh, monthIdx = 0 }: {instant: number; lat: number; lon: number; solarKwh: number; monthIdx?: number}) {
  const world = useSceneWorld();
  const camera = useThree((s) => s.camera);
  const { precipMm } = useAtmosphere();
  const followRef = useRef<THREE.Group>(null);
  const domeMat = useRef<THREE.ShaderMaterial>(null);

  const sky = useMemo(()=>{
    const date = new Date(instant), sun=getPosition(date,lat,lon), moon=getMoonPosition(date,lat,lon);
    return {sun,moon,sunDir:direction(sun.azimuth,sun.altitude),moonDir:direction(moon.azimuth,moon.altitude),fraction:getMoonIllumination(date).fraction};
  },[instant,lat,lon]);

  const sunAltDeg = THREE.MathUtils.radToDeg(sky.sun.altitude);
  const daylight=THREE.MathUtils.smoothstep(sky.sun.altitude,-0.14,0.21);
  const ov = overcastAmount(precipMm);
  const rain = rainIntensity(precipMm);
  useEffect(() => { setAtmosphere({ daylight }); }, [daylight]);

  // Season: 0 = wet/green season, 1 = dry/hot season (hemisphere aware) -> hazier sky
  const summerPeak = lat < 0 ? 0 : 6;
  const season = 0.5 + 0.5 * Math.cos(((monthIdx - summerPeak) / 12) * Math.PI * 2);
  const turbidity = 2.2 + season * 2.5 + ov * 8;

  // warm tint only when the sun is low (golden hour), cool/neutral haze at midday
  const warm = (1 - THREE.MathUtils.smoothstep(sunAltDeg, 2, 22)) * daylight;
  const horizon = useMemo(() => {
    const dayCol = C.dayHaze.clone().lerp(C.warmHaze, warm * 0.75);
    const col = C.night.clone().lerp(dayCol, daylight);
    return col.lerp(C.overcast.clone().multiplyScalar(0.3 + 0.7 * daylight), ov * 0.9);
  }, [daylight, warm, ov]);

  const sunColor = useMemo(() => {
    const c = C.sunLow.clone().lerp(C.sunMid, THREE.MathUtils.smoothstep(sunAltDeg, 0, 12));
    return c.lerp(C.sunHigh, THREE.MathUtils.smoothstep(sunAltDeg, 12, 45)).lerp(C.overcast, ov * 0.6);
  }, [sunAltDeg, ov]);
  const sunIntensity = THREE.MathUtils.smoothstep(sunAltDeg, -1, 10) * (1.9 + 0.9 * Math.min(1, Math.max(0, solarKwh) / 7)) * (1 - 0.82 * ov);

  const hemiSky = useMemo(() => C.skyBlue.clone().lerp(C.overcast, ov * 0.85).lerp(horizon, warm * 0.35), [ov, horizon, warm]);
  const hemiGround = useMemo(() => C.ground.clone().lerp(horizon, 0.15), [horizon]);

  // Aerial perspective: fog = horizon colour so distant terrain dissolves into the sky.
  // Distances are in metres and follow the camera distance (updated per frame below).
  const R = world.terrainRadius;
  const camFar = cameraFarFor(R);
  const fogRef = useRef<THREE.Fog>(null);

  const moonUniforms = useMemo(() => ({ sunDirection: { value: new THREE.Vector3() }, uDay: { value: 0 } }), []);
  moonUniforms.sunDirection.value.copy(sky.sunDir);
  moonUniforms.uDay.value = daylight;
  const moonDist = camFar * 0.62;
  const skyScale = camFar * 0.8;
  const shadow = useRef({ extent: 0 });
  const tgt = useMemo(() => new THREE.Vector3(), []);
  const overcastColor = useMemo(() => horizon.clone(), [horizon]);

  const sunNow = useRef(sky.sunDir.clone());
  const moonNow = useRef(sky.moonDir.clone());
  const skyRef = useRef<SkyImpl>(null);
  const sunLight = useRef<THREE.DirectionalLight>(null);
  const moonMesh = useRef<THREE.Mesh>(null);
  const sunDisc = useRef<THREE.Mesh>(null);
  const skySunInit = useMemo(() => sky.sunDir.toArray(), []); // stable: updated per frame via ref
  useFrame((state, delta) => {
    const k = 1 - Math.exp(-delta * 4);
    sunNow.current.lerp(sky.sunDir, k).normalize();
    moonNow.current.lerp(sky.moonDir, k).normalize();
    const skyMat = skyRef.current?.material as THREE.ShaderMaterial | undefined;
    skyMat?.uniforms.sunPosition.value.copy(sunNow.current);
    // Shadow frustum follows the orbit target and shrinks/grows with zoom (true-scale metres).
    const controls = state.controls as unknown as { target?: THREE.Vector3 } | null;
    if (controls?.target) tgt.copy(controls.target); else tgt.set(0, 0, 0);
    const camDist = camera.position.distanceTo(tgt);
    const light = sunLight.current;
    if (light) {
      const want = THREE.MathUtils.clamp(camDist * 0.9, 6, R * 0.6);
      const sh = shadow.current;
      if (Math.abs(want - sh.extent) > sh.extent * 0.15) {
        sh.extent = want;
        const cam = light.shadow.camera;
        cam.left = -want; cam.right = want; cam.top = want; cam.bottom = -want;
        cam.near = 0.5; cam.far = want * 6 + 400;
        cam.updateProjectionMatrix();
        light.shadow.normalBias = 0.01 + want * 0.0008;
        light.shadow.bias = -Math.max(0.01, want * 0.002) / cam.far;
      }
      light.position.copy(tgt).addScaledVector(sunNow.current, sh.extent * 3 + 150);
      light.target.position.copy(tgt);
      light.target.updateMatrixWorld();
    }
    const fog = fogRef.current;
    if (fog) {
      const camO = camera.position.length();
      fog.near = (camO * 0.6 + R * 0.55) * (1 - 0.6 * ov);
      fog.far = Math.min((camO + R * 2.4) * (1 - 0.4 * ov) * (1 - 0.3 * rain), camFar * 0.94);
    }
    moonMesh.current?.position.copy(moonNow.current).multiplyScalar(moonDist);
    sunDisc.current?.position.copy(sunNow.current).multiplyScalar(moonDist);
    sunDisc.current?.lookAt(camera.position);
    moonMesh.current?.lookAt(camera.position);
    followRef.current?.position.copy(camera.position);
    const m = domeMat.current;
    if (m) { m.uniforms.uColor.value.copy(overcastColor); m.uniforms.uAmount.value = ov; }
  });

  
  return <>
    <color attach="background" args={[horizon]}/>
    <fog ref={fogRef} attach="fog" args={[horizon, R * 0.6, R * 3]}/>
    <group ref={followRef} scale={skyScale}>
      {sky.sun.altitude > -0.14 && <Sky ref={skyRef} distance={1} sunPosition={skySunInit} turbidity={turbidity} rayleigh={1.2 + 0.8 * (1 - daylight)} mieCoefficient={0.004 + ov * 0.02} mieDirectionalG={0.8}/>}
      {ov > 0.02 && (
        <mesh renderOrder={-1} scale={0.48}>
          <sphereGeometry args={[1, 24, 16]}/>
          <shaderMaterial ref={domeMat} vertexShader={domeVert} fragmentShader={domeFrag} uniforms={{uColor:{value:new THREE.Color()},uAmount:{value:0}}} side={THREE.BackSide} transparent depthWrite={false} fog={false} toneMapped={false}/>
        </mesh>
      )}
    </group>
    <ambientLight intensity={0.25+0.35*daylight}/>
    <hemisphereLight args={[hemiSky,hemiGround,(0.6+0.9*daylight)*(1+0.3*ov)]}/>
    <directionalLight ref={sunLight} color={sunColor} intensity={sunIntensity} castShadow shadow-mapSize={[2048,2048]} shadow-bias={-0.0004}/>
    {sky.sun.altitude > -0.05 && ov < 0.7 && (
      <mesh ref={sunDisc}>
        <planeGeometry args={[moonDist*0.09, moonDist*0.09]}/>
        <shaderMaterial transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} fog={false} uniforms={{uColor:{value:sunColor},uFade:{value:1-ov}}}
          vertexShader={'varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}'}
          fragmentShader={'uniform vec3 uColor; uniform float uFade; varying vec2 vUv; void main(){float d=length(vUv-0.5)*2.0; float core=smoothstep(0.16,0.12,d); float glow=pow(max(0.0,1.0-d),3.0)*0.55; gl_FragColor=vec4(uColor*(core*1.6+glow),(core+glow)*uFade);}'}/>
      </mesh>
    )}
    {sky.moon.altitude > 0 && ov < 0.6 && <>
      <mesh ref={moonMesh}>
        <sphereGeometry args={[moonDist*0.011,32,24]}/>
        <shaderMaterial uniforms={moonUniforms} transparent depthWrite={false} vertexShader={'varying vec3 n; void main(){n=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}'} fragmentShader={'uniform vec3 sunDirection; uniform float uDay; varying vec3 n; void main(){float lit=smoothstep(-0.05,0.08,dot(normalize(n),normalize(sunDirection)));gl_FragColor=vec4(vec3(0.93,0.94,0.9),lit*mix(1.0,0.45,uDay));}'} toneMapped={false} fog={false}/>
      </mesh>
      <directionalLight position={sky.moonDir.clone().multiplyScalar(1000)} color="#aac4ef" intensity={(1-daylight)*sky.fraction*0.16}/>
    </>}
  </>;
}
