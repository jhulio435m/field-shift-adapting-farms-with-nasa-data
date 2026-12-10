import { createContext, useContext } from 'react';

/**
 * Shared contract between terrain (owner of ParcelScene/terrain) and atmosphere (sky, weather, fauna).
 * Origin = parcel centroid at ground level; +Y up; +X east; -Z north.
 */
export interface SceneWorld {
  /** Real metres represented by 1 scene unit. Always 1: the twin is drawn at true scale. */
  metersPerUnit: number;
  /** Half-size of the rendered terrain square, in scene units. Effects should cover this area. */
  terrainRadius: number;
  /** Ground height (scene units, already exaggerated) at scene x/z. Returns 0 until terrain loads. */
  heightAt: (x: number, z: number) => number;
  /** Parcel location, for sun/moon position. */
  lat: number;
  lon: number;
  /** 0 = Jan … 11 = Dec. */
  monthIdx: number;
}

export const DEFAULT_WORLD: SceneWorld = {
  metersPerUnit: 1,
  terrainRadius: 800,
  heightAt: () => 0,
  lat: 0,
  lon: 0,
  monthIdx: 0,
};

/** Camera far plane for a terrain of half-size R (m): sky dome, sun/moon and clouds sit inside it. */
export const cameraFarFor = (terrainRadius: number) => Math.max(5000, terrainRadius * 6);

export const SceneWorldContext = createContext<SceneWorld>(DEFAULT_WORLD);

export const useSceneWorld = () => useContext(SceneWorldContext);
