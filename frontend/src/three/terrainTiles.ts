/**
 * Real-terrain loader for the digital twin.
 * Elevation: AWS Terrain Tiles (terrarium, built from NASA SRTM and other sources).
 * Imagery: Esri World Imagery, fallback EOX Sentinel-2 cloudless.
 */

import { decode as decodePng } from 'fast-png';
import { beginTerrain, finishTerrain, reportTiles, type ImagerySource } from './loadingStore';
import { polygonMetrics, terrainRadiusForExtent } from './geometry';

export interface TerrainData {
  /** Grid size (vertices per side). heights is grid*grid, row 0 = north edge, col 0 = west edge. */
  grid: number;
  /** Heights in real metres above sea level. */
  heights: Float32Array;
  /** Elevation at the parcel centroid (metres). */
  centerElev: number;
  /** Half-size of the square in real metres. */
  radiusM: number;
  imageryCanvas: HTMLCanvasElement | null;
  elevationOk: boolean;
  imagerySource: ImagerySource;
}

const ELEV_URL = (z: number, x: number, y: number) =>
  `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
const ESRI_URL = (z: number, x: number, y: number) =>
  `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
const EOX_URL = (z: number, x: number, y: number) =>
  `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/${z}/${y}/${x}.jpg`;

const EARTH_C = 40075016.686;
const TILE = 256;

const cache = new Map<string, Promise<TerrainData>>();

function lonLatToWorldPx(lat: number, lon: number, z: number) {
  const n = TILE * 2 ** z;
  const sin = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return {
    x: ((lon + 180) / 360) * n,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * n,
  };
}

const MAX_CONCURRENT = 12;
let active = 0;
const waiting: Array<() => void> = [];
function acquire(): Promise<void> {
  if (active < MAX_CONCURRENT) {
    active++;
    return Promise.resolve();
  }
  return new Promise((res) => waiting.push(() => { active++; res(); }));
}
function release() {
  active--;
  waiting.shift()?.();
}

async function loadImage(url: string): Promise<HTMLImageElement | null> {
  await acquire();
  try {
    return await loadImageNow(url);
  } finally {
    release();
  }
}

function loadImageNow(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const t = window.setTimeout(() => resolve(null), 12000);
    img.onload = () => {
      window.clearTimeout(t);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(t);
      resolve(null);
    };
    img.src = url;
  });
}

/**
 * Elevation tiles decoded straight from the PNG bytes (fast-png), never through a canvas: browsers with
 * canvas anti-fingerprinting (Brave “farbling”, some privacy modes) add ±1 noise to getImageData, and in
 * terrarium encoding (h = R·256 + G + B/256 − 32768) a ±1 in R is a ±256 m spike — the “cones” in the twin.
 * Missing tiles stay NaN (not −32768 m pits).
 */
async function stitchElevation(
  z: number,
  minPx: number,
  minPy: number,
  maxPx: number,
  maxPy: number,
  onTile?: (done: number, total: number) => void,
): Promise<{ dec: Float32Array; w: number; h: number; ox: number; oy: number; failed: number; total: number } | null> {
  const n = 2 ** z;
  const x0 = Math.floor(minPx / TILE);
  const x1 = Math.floor(maxPx / TILE);
  const y0 = Math.max(0, Math.floor(minPy / TILE));
  const y1 = Math.min(n - 1, Math.floor(maxPy / TILE));
  const cols = x1 - x0 + 1;
  const rows = y1 - y0 + 1;
  if (rows <= 0 || cols <= 0 || cols * rows > 100) return null;
  const w = cols * TILE;
  const h = rows * TILE;
  const dec = new Float32Array(w * h).fill(Number.NaN);
  const total = cols * rows;
  let done = 0;
  const jobs: Promise<boolean>[] = [];
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const url = ELEV_URL(z, ((tx % n) + n) % n, ty);
      jobs.push(
        (async () => {
          await acquire();
          try {
            const ctrl = new AbortController();
            const timer = window.setTimeout(() => ctrl.abort(), 12000);
            const res = await fetch(url, { signal: ctrl.signal }).finally(() => window.clearTimeout(timer));
            if (!res.ok) return false;
            const png = decodePng(new Uint8Array(await res.arrayBuffer()));
            if (png.width !== TILE || png.height !== TILE || png.depth !== 8) return false;
            const ch = png.channels;
            const data = png.data;
            const offX = (tx - x0) * TILE;
            const offY = (ty - y0) * TILE;
            for (let j = 0; j < TILE; j++) {
              for (let i = 0; i < TILE; i++) {
                const k = (j * TILE + i) * ch;
                dec[(offY + j) * w + offX + i] = data[k] * 256 + data[k + 1] + data[k + 2] / 256 - 32768;
              }
            }
            return true;
          } catch {
            return false;
          } finally {
            release();
            onTile?.(++done, total);
          }
        })(),
      );
    }
  }
  const res = await Promise.all(jobs);
  return { dec, w, h, ox: x0 * TILE, oy: y0 * TILE, failed: res.filter((r) => !r).length, total };
}

/** Fetch all tiles covering a world-pixel box into one canvas. Returns canvas + its top-left world px. */
async function stitch(
  urlFn: (z: number, x: number, y: number) => string,
  z: number,
  minPx: number,
  minPy: number,
  maxPx: number,
  maxPy: number,
  onTile?: (done: number, total: number) => void,
): Promise<{ canvas: HTMLCanvasElement; ox: number; oy: number; failed: number; total: number } | null> {
  const n = 2 ** z;
  const x0 = Math.floor(minPx / TILE);
  const x1 = Math.floor(maxPx / TILE);
  const y0 = Math.max(0, Math.floor(minPy / TILE));
  const y1 = Math.min(n - 1, Math.floor(maxPy / TILE));
  const cols = x1 - x0 + 1;
  const rows = y1 - y0 + 1;
  if (rows <= 0 || cols <= 0 || cols * rows > 100) return null;
  const canvas = document.createElement('canvas');
  canvas.width = cols * TILE;
  canvas.height = rows * TILE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const jobs: Promise<boolean>[] = [];
  const totalTiles = cols * rows;
  let doneTiles = 0;
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const wrapX = ((tx % n) + n) % n;
      jobs.push(
        loadImage(urlFn(z, wrapX, ty)).then((img) => {
          onTile?.(++doneTiles, totalTiles);
          if (!img) return false;
          ctx.drawImage(img, (tx - x0) * TILE, (ty - y0) * TILE, TILE, TILE);
          return true;
        }),
      );
    }
  }
  const res = await Promise.all(jobs);
  return { canvas, ox: x0 * TILE, oy: y0 * TILE, failed: res.filter((r) => !r).length, total: res.length };
}

function pickZoom(lat: number, radiusM: number, maxTilesPerSide: number, maxZ: number, minZ: number) {
  const cosLat = Math.max(0.1, Math.cos((lat * Math.PI) / 180));
  for (let z = maxZ; z >= minZ; z--) {
    const tileM = (EARTH_C * cosLat) / 2 ** z;
    if ((2 * radiusM) / tileM + 1 <= maxTilesPerSide) return z;
  }
  return minZ;
}

async function build(lat: number, lon: number, radiusM: number, lite: boolean, key: string): Promise<TerrainData> {
  const grid = lite ? 129 : 257;
  const flat = (): TerrainData => ({
    grid,
    heights: new Float32Array(grid * grid),
    centerElev: 0,
    radiusM,
    imageryCanvas: null,
    elevationOk: false,
    imagerySource: 'flat',
  });
  if (typeof document === 'undefined') return flat();
  const cosLat = Math.max(0.1, Math.cos((lat * Math.PI) / 180));

  // Zooms are picked from the terrain radius so the tile count stays bounded for any parcel size:
  // elevation <= 5x5 tiles, imagery <= 6x6 (lite 4x4). Large parcels fall back to lower zooms.
  const zE = pickZoom(lat, radiusM, 5, lite ? 12 : 13, 6);
  const zI = pickZoom(lat, radiusM, lite ? 4 : 6, lite ? 16 : 17, 7);

  // --- Elevation ---
  const ppmE = (TILE * 2 ** zE) / (EARTH_C * cosLat);
  const cE = lonLatToWorldPx(lat, lon, zE);
  const halfE = radiusM * ppmE;

  const out = flat();

  const elevP = stitchElevation(zE, cE.x - halfE - 2, cE.y - halfE - 2, cE.x + halfE + 2, cE.y + halfE + 2, (d, t) =>
    reportTiles(key, 'elev', d, t));
  const fetchImagery = (urlFn: typeof ESRI_URL, z: number) => {
    const c = lonLatToWorldPx(lat, lon, z);
    const half = radiusM * ((TILE * 2 ** z) / (EARTH_C * cosLat));
    return stitch(urlFn, z, c.x - half, c.y - half, c.x + half, c.y + half, (d, t) => reportTiles(key, 'img', d, t));
  };
  const imgP = (async () => {
    const esri = await fetchImagery(ESRI_URL, zI);
    if (esri && esri.failed < esri.total * 0.34) return { s: esri, src: 'esri' as const, z: zI };
    const zX = Math.min(zI, 13);
    const eox = await fetchImagery(EOX_URL, zX).catch(() => null);
    if (eox && eox.failed < eox.total) return { s: eox, src: 'eox' as const, z: zX };
    return esri && esri.failed < esri.total ? { s: esri, src: 'esri' as const, z: zI } : null;
  })();

  const [elev, img] = await Promise.all([elevP.catch(() => null), imgP.catch(() => null)]);

  if (elev && elev.failed < elev.total) {
    try {
      const { dec, w, h } = elev;
      // Bilinear sample that ignores missing (NaN) texels; NaN only if all four are missing.
      const sample = (wx: number, wy: number) => {
        const fx = Math.min(w - 1.001, Math.max(0, wx - elev.ox - 0.5));
        const fy = Math.min(h - 1.001, Math.max(0, wy - elev.oy - 0.5));
        const ix = Math.floor(fx);
        const iy = Math.floor(fy);
        const tx = fx - ix;
        const ty = fy - iy;
        const v = [dec[iy * w + ix], dec[iy * w + ix + 1], dec[(iy + 1) * w + ix], dec[(iy + 1) * w + ix + 1]];
        const k = [(1 - tx) * (1 - ty), tx * (1 - ty), (1 - tx) * ty, tx * ty];
        let sum = 0;
        let wsum = 0;
        for (let q = 0; q < 4; q++) {
          if (Number.isFinite(v[q])) {
            sum += v[q] * k[q];
            wsum += k[q];
          }
        }
        return wsum > 0 ? sum / wsum : Number.NaN;
      };
      for (let j = 0; j < grid; j++) {
        for (let i = 0; i < grid; i++) {
          const wx = cE.x + ((i / (grid - 1)) * 2 - 1) * halfE;
          const wy = cE.y + ((j / (grid - 1)) * 2 - 1) * halfE;
          out.heights[j * grid + i] = sample(wx, wy);
        }
      }
      out.centerElev = sample(cE.x, cE.y);
      if (!Number.isFinite(out.centerElev)) throw new Error('no elevation at parcel');
      // Areas of missing tiles: flat at the parcel elevation instead of holes.
      for (let q = 0; q < out.heights.length; q++) if (!Number.isFinite(out.heights[q])) out.heights[q] = out.centerElev;
      out.elevationOk = true;
    } catch {
      out.heights.fill(0);
    }
  }

  if (img) {
    try {
      const z = img.z;
      const ppm = (TILE * 2 ** z) / (EARTH_C * cosLat);
      const c = lonLatToWorldPx(lat, lon, z);
      const half = radiusM * ppm;
      const size = lite ? 1024 : 2048;
      const dst = document.createElement('canvas');
      dst.width = size;
      dst.height = size;
      const ctx = dst.getContext('2d');
      if (ctx) {
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img.s.canvas, c.x - half - img.s.ox, c.y - half - img.s.oy, half * 2, half * 2, 0, 0, size, size);
        // Probe for tainted canvas (CORS) so the texture upload cannot throw later.
        ctx.getImageData(0, 0, 1, 1);
        out.imageryCanvas = dst;
        out.imagerySource = img.src;
      }
    } catch {
      out.imageryCanvas = null;
      out.imagerySource = 'flat';
    }
  }
  return out;
}

const flatData = (radiusM: number): TerrainData => ({
  grid: 2,
  heights: new Float32Array(4),
  centerElev: 0,
  radiusM,
  imageryCanvas: null,
  elevationOk: false,
  imagerySource: 'flat',
});

const terrainKey = (lat: number, lon: number, radiusM: number, lite: boolean) =>
  `${lat.toFixed(4)},${lon.toFixed(4)},${Math.round(radiusM)},${lite ? 1 : 0}`;

/** Terrain request parameters for a parcel; shared by the early prefetch and the 3D scene so the cache hits. */
export function terrainParams(polygon: [number, number][], lat: number, lon: number) {
  const m = polygonMetrics(polygon, undefined, { lat, lon });
  const lite = typeof window !== 'undefined' && (window.innerWidth < 640 || window.devicePixelRatio < 1.25);
  const radiusM = Math.round(terrainRadiusForExtent(m.extentM));
  return { lat: m.lat, lon: m.lon, radiusM, lite, key: terrainKey(m.lat, m.lon, radiusM, lite) };
}

const GIVE_UP_MS = 25000;

export function loadTerrain(lat: number, lon: number, radiusM: number, lite: boolean): Promise<TerrainData> {
  const key = terrainKey(lat, lon, radiusM, lite);
  beginTerrain(key);
  let p = cache.get(key);
  if (!p) {
    p = build(lat, lon, radiusM, lite, key).catch((): TerrainData => flatData(radiusM));
    cache.set(key, p);
    if (cache.size > 6) cache.delete(cache.keys().next().value as string);
  }
  // Never let the viewer wait forever: after GIVE_UP_MS continue with flat terrain.
  const guarded = Promise.race([
    p,
    new Promise<TerrainData>((res) => window.setTimeout(() => res(flatData(radiusM)), GIVE_UP_MS)),
  ]);
  return guarded.then((d) => {
    finishTerrain(key, d.elevationOk, d.imageryCanvas !== null, d.imagerySource);
    return d;
  });
}

/** Start fetching terrain before the 3D scene mounts. */
export function prefetchTerrain(polygon: [number, number][], lat: number, lon: number) {
  const t = terrainParams(polygon, lat, lon);
  void loadTerrain(t.lat, t.lon, t.radiusM, t.lite);
  return t.key;
}

/** Height sampler in scene units (matches the Terrain mesh triangulation) (origin = parcel centroid, +X east, -Z north). */
export function createHeightSampler(
  data: TerrainData | null,
  metersPerUnit: number,
  exaggeration: number,
): (x: number, z: number) => number {
  if (!data || !data.elevationOk) return () => 0;
  const { grid, heights, centerElev, radiusM } = data;
  const R = radiusM / metersPerUnit;
  const k = exaggeration / metersPerUnit;
  return (x, z) => {
    const u = ((x / R + 1) / 2) * (grid - 1);
    const v = ((z / R + 1) / 2) * (grid - 1);
    const fu = Math.min(grid - 1.0001, Math.max(0, u));
    const fv = Math.min(grid - 1.0001, Math.max(0, v));
    const i = Math.floor(fu);
    const j = Math.floor(fv);
    const tx = fu - i;
    const ty = fv - j;
    // Same triangle split as THREE.PlaneGeometry (diagonal from (i, j+1) to (i+1, j)), so draped
    // overlays sit exactly on the rendered terrain surface instead of a bilinear approximation.
    const h00 = heights[j * grid + i];
    const h10 = heights[j * grid + i + 1];
    const h01 = heights[(j + 1) * grid + i];
    const h11 = heights[(j + 1) * grid + i + 1];
    const h =
      tx + ty <= 1
        ? h00 + (h10 - h00) * tx + (h01 - h00) * ty
        : h11 + (h01 - h11) * (1 - tx) + (h10 - h11) * (1 - ty);
    return (h - centerElev) * k;
  };
}
