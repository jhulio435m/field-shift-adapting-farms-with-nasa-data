import { CelestialSky } from './CelestialSky';
import { type ComponentRef, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { AdaptiveDpr, OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import type { CropVisualType } from '../lib/parcelGeometry';
import { ModelBoundary } from './ModelBoundary';
import { ModelVegetation } from './ModelVegetation';
import type { VegetationId, GrowthStage } from './vegetationCatalog';
import { CropInstances } from './CropInstances';
import { FieldGround } from './FieldGround';
import { clamp, CROP_SPACING, fitGradient, projectParcel, rowAngle, terrainRadiusForExtent } from './geometry';
import { setLodStats } from './lodStore';
import { cameraFarFor, SceneWorldContext, useSceneWorld, type SceneWorld } from './sceneContext';
import { vegetationSpacing } from './vegetationCatalog';
import { Terrain } from './Terrain';
import { createHeightSampler, loadTerrain, type TerrainData } from './terrainTiles';
import { WeatherFX } from './WeatherFX';

export interface ParcelSceneProps {
  instant: number;
  lat: number;
  lon: number;
  vegetationId?: VegetationId;
  growthStage?: GrowthStage;
  effectivePolygon: [number, number][];
  areaHa: number;
  slopePct: number;
  monthIdx: number;
  precipMm: number;
  solarKwh: number;
  isFrost: boolean;
  isDry: boolean;
  isSeeding: boolean;
  growthFactor: number;
  cropVisual: CropVisualType;
  isIrrigated: boolean;
  droughtLevel?: number;
}

/** Camera framing directions (normalised later). */
const DEFAULT_DIR = new THREE.Vector3(6.2, 4.6, 6.2).normalize();
const INTRO_DIR = new THREE.Vector3(26, 24, 26).normalize();
const INTRO_SECONDS = 2.6;
/** True-scale twin: relief is not exaggerated (1 unit = 1 m on every axis). */
const TERRAIN_EXAGGERATION = 1.0;
/** Closest orbit distance (m): low enough to walk between crop rows. */
const MIN_DISTANCE_M = 2.5;
/** Near-LOD plant caps (instanced crops) and GLB triangle budgets. */
const PLANT_CAP = { desktop: 40000, lite: 12000 };
const MODEL_TRI_BUDGET = { desktop: 1_500_000, lite: 400_000 };

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const isLightweightDevice = () =>
  typeof window !== 'undefined' && (window.innerWidth < 640 || window.devicePixelRatio < 1.25);

/** Camera distances (m) derived from the parcel's real extent. */
export function cameraFraming(extentM: number, terrainRadius: number) {
  const defaultDist = clamp(extentM * 1.6, 30, terrainRadius * 0.9);
  const maxDist = Math.max(defaultDist * 1.4, terrainRadius * 0.75);
  const introDist = Math.min(Math.max(defaultDist * 2.2, extentM * 4), cameraFarFor(terrainRadius) * 0.3);
  return { defaultDist, maxDist, introDist };
}

function CameraController({
  ready,
  extentM,
  bounds,
  lift,
}: {
  ready: boolean;
  extentM: number;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  lift: number;
}) {
  const controlsRef = useRef<ComponentRef<typeof OrbitControls> | null>(null);
  const { camera, size } = useThree();
  const { heightAt, terrainRadius } = useSceneWorld();
  const { defaultDist, maxDist, introDist } = useMemo(() => cameraFraming(extentM, terrainRadius), [extentM, terrainRadius]);
  const defaultPos = useMemo(() => DEFAULT_DIR.clone().multiplyScalar(defaultDist), [defaultDist]);
  const introPos = useMemo(() => INTRO_DIR.clone().multiplyScalar(introDist), [introDist]);
  const introRef = useRef({ t: prefersReducedMotion() ? INTRO_SECONDS : 0 });
  const idleRef = useRef(!prefersReducedMotion());
  const statsT = useRef(0);
  const [autoRotate, setAutoRotate] = useState(false);

  // Far plane and starting pose follow the parcel's real size.
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    cam.far = cameraFarFor(terrainRadius);
    cam.updateProjectionMatrix();
    introRef.current.t = prefersReducedMotion() ? INTRO_SECONDS : 0;
    camera.position.copy(prefersReducedMotion() ? defaultPos : introPos);
    camera.lookAt(0, 0, 0);
    const controls = controlsRef.current;
    if (controls) {
      controls.target.set(0, 0, 0);
      controls.update();
    }
  }, [camera, terrainRadius, defaultPos, introPos]);

  useFrame((_, delta) => {
    const intro = introRef.current;
    if (!ready || intro.t >= INTRO_SECONDS) return;
    intro.t = Math.min(INTRO_SECONDS, intro.t + delta);
    const p = intro.t / INTRO_SECONDS;
    const e = 1 - Math.pow(1 - p, 3);
    camera.position.lerpVectors(introPos, defaultPos, e);
    camera.lookAt(0, heightAt(0, 0), 0);
    if (p >= 1 && idleRef.current) setAutoRotate(true);
  });

  // After controls update: keep the target on the parcel, the camera above the relief, and the
  // near plane proportional to the zoom so depth precision holds from 2 m to 30 km.
  useFrame((state) => {
    const controls = controlsRef.current;
    const cam = camera as THREE.PerspectiveCamera;
    if (controls) {
      const t = controls.target;
      const m = Math.max(5, extentM * 0.1);
      const cx = clamp(t.x, bounds.minX - m, bounds.maxX + m);
      const cz = clamp(t.z, bounds.minZ - m, bounds.maxZ + m);
      const cy = heightAt(cx, cz) + lift;
      if (cx !== t.x || cz !== t.z || Math.abs(cy - t.y) > 0.01) {
        const dx = cx - t.x, dy = cy - t.y, dz = cz - t.z;
        t.set(cx, cy, cz);
        camera.position.x += dx; camera.position.y += dy; camera.position.z += dz;
      }
    }
    const ground = heightAt(camera.position.x, camera.position.z);
    const minY = ground + lift + 1;
    if (camera.position.y < minY) camera.position.y = minY;
    const dist = controls ? camera.position.distanceTo(controls.target) : camera.position.length();
    const near = clamp(Math.min(dist * 0.003, (camera.position.y - ground) * 0.5), 0.05, 30);
    if (Math.abs(near - cam.near) > cam.near * 0.1) {
      cam.near = near;
      cam.updateProjectionMatrix();
    }
    // Scale-bar stats for the UI, throttled.
    const now = state.clock.elapsedTime;
    if (now - statsT.current > 0.25) {
      statsT.current = now;
      const mpp = (2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)) / Math.max(1, size.height);
      setLodStats({ metersPerPx: mpp });
    }
  }, 1);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enablePan
      screenSpacePanning={false}
      autoRotate={autoRotate}
      autoRotateSpeed={0.35}
      onStart={() => {
        idleRef.current = false;
        introRef.current.t = INTRO_SECONDS;
        setAutoRotate(false);
      }}
      enableDamping
      dampingFactor={0.08}
      zoomSpeed={1.2}
      minPolarAngle={0.22}
      maxPolarAngle={Math.PI / 2 - 0.08}
      minDistance={MIN_DISTANCE_M}
      maxDistance={maxDist}
    />
  );
}

function SceneContents({
  instant, lat, lon,
  vegetationId, growthStage = 3,
  effectivePolygon,
  areaHa,
  slopePct,
  monthIdx,
  precipMm,
  solarKwh,
  isFrost,
  isDry,
  isSeeding,
  growthFactor,
  cropVisual,
  isIrrigated,
  droughtLevel = 0,
}: ParcelSceneProps) {
  const lite = useMemo(isLightweightDevice, []);
  // True scale: polygon in local metres around its centroid, 1 scene unit = 1 m.
  const parcel = useMemo(() => projectParcel(effectivePolygon, { lat, lon }), [effectivePolygon, lat, lon]);
  const metersPerUnit = 1;
  const polyXZ = parcel.poly;
  const radiusM = Math.round(terrainRadiusForExtent(parcel.extentM));
  const terrainRadius = radiusM;
  // Terrain grid cell (m) and the matching drape lift for the field surface / plants.
  const cellM = (2 * radiusM) / (lite ? 128 : 256);
  const lift = 0.03 + cellM * 0.012;

  const [terrain, setTerrain] = useState<TerrainData | null>(null);
  useEffect(() => {
    let live = true;
    setTerrain(null);
    loadTerrain(parcel.lat, parcel.lon, radiusM, lite).then((d) => {
      if (live) setTerrain(d);
    });
    return () => {
      live = false;
    };
  }, [parcel.lat, parcel.lon, radiusM, lite]);

  const heightAt = useMemo(
    () => createHeightSampler(terrain, metersPerUnit, TERRAIN_EXAGGERATION),
    [terrain],
  );
  const world = useMemo<SceneWorld>(
    () => ({ metersPerUnit, terrainRadius, heightAt, lat: parcel.lat, lon: parcel.lon, monthIdx }),
    [terrainRadius, heightAt, parcel.lat, parcel.lon, monthIdx],
  );
  // Rows follow the contour on slopes >= 5 %, N–S otherwise.
  const angle = useMemo(() => rowAngle(slopePct, fitGradient(polyXZ, heightAt)), [slopePct, polyXZ, heightAt]);
  const showModels = Boolean(vegetationId);

  // Estimated plant population of the whole parcel (area / real spacing), for the UI.
  useEffect(() => {
    const sp = showModels && vegetationId ? vegetationSpacing[vegetationId] : CROP_SPACING[cropVisual];
    const areaM2 = areaHa > 0 ? areaHa * 10000 : parcel.areaM2;
    setLodStats({ total: Math.round(areaM2 / (sp.row * sp.plant)) });
  }, [showModels, vegetationId, cropVisual, areaHa, parcel.areaM2]);

  const proceduralCrops = (
    <CropInstances
      polyXZ={polyXZ}
      cropVisual={cropVisual}
      rowAngle={angle}
      lift={lift}
      cap={lite ? PLANT_CAP.lite : PLANT_CAP.desktop}
      growthFactor={growthFactor}
      isSeeding={isSeeding}
      isFrost={isFrost}
      isDry={isDry}
      droughtLevel={droughtLevel}
      castShadow={!lite}
    />
  );

  return (
    <SceneWorldContext.Provider value={world}>
      <CameraController ready={terrain !== null} extentM={parcel.extentM} bounds={parcel} lift={lift} />

      <CelestialSky instant={instant} lat={lat} lon={lon} solarKwh={solarKwh} monthIdx={monthIdx}/>
      <WeatherFX precipMm={precipMm} solarKwh={solarKwh} isFrost={isFrost} />

      <Terrain data={terrain} metersPerUnit={metersPerUnit} exaggeration={TERRAIN_EXAGGERATION} lite={lite} />
      {/* Parcel at true scale: far-LOD crop surface + near-LOD plants around the orbit target */}
      <group>
        <FieldGround
          polyXZ={polyXZ}
          isFrost={isFrost}
          isDry={isDry}
          isSeeding={isSeeding}
          growthFactor={growthFactor}
          cropVisual={cropVisual}
          precipMm={precipMm}
          isIrrigated={isIrrigated}
          droughtLevel={droughtLevel}
          rowAngle={angle}
          extentM={parcel.extentM}
          cellM={cellM}
          lift={lift}
        />

        {showModels && vegetationId ? (
          // Procedural plants while the GLB loads, and permanently if it fails (never a black scene).
          <ModelBoundary key={`${vegetationId}-${growthStage}`} fallback={proceduralCrops}>
            <Suspense fallback={proceduralCrops}>
              <ModelVegetation
                id={vegetationId}
                stage={growthStage}
                growth={growthFactor}
                polyXZ={polyXZ}
                rowAngle={angle}
                lift={lift}
                triBudget={lite ? MODEL_TRI_BUDGET.lite : MODEL_TRI_BUDGET.desktop}
                castShadow={!lite}
              />
            </Suspense>
          </ModelBoundary>
        ) : (
          proceduralCrops
        )}
      </group>

      {lite ? (
        <EffectComposer multisampling={0}>
          <Vignette eskil={false} offset={0.25} darkness={0.3} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        </EffectComposer>
      ) : (
        <EffectComposer multisampling={0}>
          <Bloom intensity={0.25} luminanceThreshold={0.92} luminanceSmoothing={0.2} mipmapBlur />
          <Vignette eskil={false} offset={0.25} darkness={0.35} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
          <SMAA />
        </EffectComposer>
      )}
    </SceneWorldContext.Provider>
  );
}

export default function ParcelScene(props: ParcelSceneProps) {
  return (
    <Canvas
      shadows
      dpr={[1, 1.75]}
      camera={{ position: [160, 120, 160], fov: 40, near: 0.1, far: 5000 }}
      className="h-full w-full"
    >
      <AdaptiveDpr pixelated />
      <SceneContents {...props} />
    </Canvas>
  );
}
