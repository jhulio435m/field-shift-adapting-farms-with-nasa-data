/**
 * Procedural 3D field geometry & crop placement helpers for YACHA.
 *
 * Pattern attribution (Apache-2.0):
 * Polygon-normalized ground extrusion and instanced crop grid patterns adapted
 * from agri-sim (https://github.com/...) procedural FarmScene architecture,
 * tailored to SRTM slope, NASA POWER soil-wetness layers, and annual rotation phenology.
 */

import * as THREE from 'three';
import type { CropVisualType } from '../lib/parcelGeometry';

export interface PointXZ {
  x: number;
  z: number;
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function pointInPolyXZ(px: number, pz: number, poly: PointXZ[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const zi = poly[i].z;
    const xj = poly[j].x;
    const zj = poly[j].z;
    const intersect = zi > pz !== zj > pz && px < ((xj - xi) * (pz - zi)) / (zj - zi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/* ------------------------------------------------------------------ */
/* True-scale parcel model: 1 scene unit = 1 metre.                     */
/* ------------------------------------------------------------------ */

const M_PER_DEG_LAT = 111132;
const M_PER_DEG_LON = 111320;

/** Real agronomic spacing (metres) and mature canopy height per crop family. */
export interface CropSpacing {
  /** Distance between rows (m). */
  row: number;
  /** Distance between plants within a row (m). */
  plant: number;
  /** Height at full growth (m). */
  maxHeight: number;
}

export const CROP_SPACING: Record<CropVisualType, CropSpacing> = {
  potato: { row: 0.75, plant: 0.3, maxHeight: 0.6 },
  maize: { row: 0.75, plant: 0.25, maxHeight: 2.2 },
  rice: { row: 0.2, plant: 0.15, maxHeight: 0.9 },
  grain: { row: 0.2, plant: 0.15, maxHeight: 1.0 },
  cover: { row: 0.2, plant: 0.15, maxHeight: 0.35 },
  quinoa: { row: 0.75, plant: 0.2, maxHeight: 1.6 },
  legume: { row: 0.75, plant: 0.3, maxHeight: 0.5 },
  vegetable: { row: 0.6, plant: 0.4, maxHeight: 0.45 },
};

/** Healthy canopy colour per crop family — shared by the far-LOD shader and the near-LOD plants. */
export const CROP_CANOPY: Record<CropVisualType, string> = {
  potato: '#3f7a2c',
  maize: '#5a8a26',
  rice: '#6a9a3a',
  grain: '#8aa23e',
  quinoa: '#8a5a2e',
  cover: '#5a923a',
  legume: '#3a8236',
  vegetable: '#4a9238',
};

/** Half-size (m) of the terrain square rendered around a parcel of full extent `extentM`. */
export function terrainRadiusForExtent(extentM: number): number {
  return clamp(extentM * 2.5, 800, 25000);
}

export interface ProjectedParcel {
  /** Polygon in local metres around the centroid (+X east, -Z north). */
  poly: PointXZ[];
  lat: number;
  lon: number;
  /** Largest |x| or |z| from the centroid (m). */
  halfSpanM: number;
  /** Largest bbox side (m). */
  extentM: number;
  areaM2: number;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function centroidOf(geoVerts: [number, number][]) {
  let cLat = 0;
  let cLon = 0;
  for (const [lt, ln] of geoVerts) {
    cLat += lt;
    cLon += ln;
  }
  return { lat: cLat / geoVerts.length, lon: cLon / geoVerts.length };
}

/** Equirectangular projection of [lat, lon] vertices to metres around the vertex-mean centroid. */
export function projectParcel(
  geoVerts: [number, number][],
  fallback?: { lat: number; lon: number },
): ProjectedParcel {
  let lat: number;
  let lon: number;
  let poly: PointXZ[];
  if (geoVerts.length < 3) {
    lat = fallback?.lat ?? 0;
    lon = fallback?.lon ?? 0;
    // 1 ha placeholder square.
    poly = [
      { x: -50, z: -50 },
      { x: 50, z: -50 },
      { x: 50, z: 50 },
      { x: -50, z: 50 },
    ];
  } else {
    ({ lat, lon } = centroidOf(geoVerts));
    const cosLat = Math.max(0.25, Math.cos((lat * Math.PI) / 180));
    poly = geoVerts.map(([lt, ln]) => ({
      x: (ln - lon) * M_PER_DEG_LON * cosLat,
      z: -(lt - lat) * M_PER_DEG_LAT,
    }));
  }
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, half = 1, area2 = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    half = Math.max(half, Math.abs(p.x), Math.abs(p.z));
    area2 += p.x * q.z - q.x * p.z;
  }
  return {
    poly,
    lat,
    lon,
    halfSpanM: half,
    extentM: Math.max(1, maxX - minX, maxZ - minZ),
    areaM2: Math.abs(area2) / 2,
    minX, maxX, minZ, maxZ,
  };
}

/** Least-squares ground gradient (dh/dx, dh/dz) over the polygon. */
export function fitGradient(
  poly: PointXZ[],
  heightAt: (x: number, z: number) => number,
): { gx: number; gz: number } {
  if (poly.length < 3) return { gx: 0, gz: 0 };
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of poly) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
  }
  const xs: number[] = [], zs: number[] = [], hs: number[] = [];
  for (let i = 0; i <= 12; i++) {
    for (let j = 0; j <= 12; j++) {
      const x = minX + ((maxX - minX) * i) / 12;
      const z = minZ + ((maxZ - minZ) * j) / 12;
      if (!pointInPolyXZ(x, z, poly)) continue;
      xs.push(x); zs.push(z); hs.push(heightAt(x, z));
    }
  }
  const n = xs.length;
  if (n < 3) return { gx: 0, gz: 0 };
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const mz = zs.reduce((a, b) => a + b, 0) / n;
  const mh = hs.reduce((a, b) => a + b, 0) / n;
  let sxx = 0, szz = 0, sxz = 0, sxh = 0, szh = 0;
  for (let k = 0; k < n; k++) {
    const dx = xs[k] - mx, dz = zs[k] - mz, dh = hs[k] - mh;
    sxx += dx * dx; szz += dz * dz; sxz += dx * dz; sxh += dx * dh; szh += dz * dh;
  }
  const det = sxx * szz - sxz * sxz;
  if (Math.abs(det) < 1e-9) return { gx: 0, gz: 0 };
  return { gx: (sxh * szz - szh * sxz) / det, gz: (szh * sxx - sxh * sxz) / det };
}

/**
 * Row orientation for the parcel. Rows run N–S on gentle ground; on slopes >= 5 % they follow the
 * contour (perpendicular to the fitted downhill gradient), as in real contour farming.
 * Returns angle θ: row direction = (sinθ, cosθ) in XZ; across-row axis = (cosθ, −sinθ).
 */
export function rowAngle(slopePct: number, grad: { gx: number; gz: number }): number {
  if (slopePct < 5 || Math.hypot(grad.gx, grad.gz) < 1e-4) return 0;
  return Math.atan2(-grad.gz, grad.gx);
}

/** Plant set in struct-of-arrays form (fast to rebuild every few hundred ms). */
export interface PlantSet {
  count: number;
  x: Float32Array;
  z: Float32Array;
  rot: Float32Array;
  /** Size multiplier 0.85..1.15. */
  scale: Float32Array;
  /** Deterministic 0..1 per plant (stable across regenerations). */
  jitter: Float32Array;
}

export function allocPlantSet(cap: number): PlantSet {
  return {
    count: 0,
    x: new Float32Array(cap),
    z: new Float32Array(cap),
    rot: new Float32Array(cap),
    scale: new Float32Array(cap),
    jitter: new Float32Array(cap),
  };
}

const hash2 = (i: number, j: number) => {
  const h = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return h - Math.floor(h);
};

/** Shoelace area (m²) of a polygon in scene metres. */
export function polygonAreaXZ(poly: PointXZ[]): number {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += poly[j].x * poly[i].z - poly[i].x * poly[j].z;
  return Math.abs(a) / 2;
}

/**
 * Visual (not to scale) spacing: real row/plant spacing multiplied by k ≥ 1 so that about `budget`
 * plants cover the whole parcel. Small parcels keep k = 1 (true scale); plants are scaled by k too.
 */
export function visualSpacing(spacing: { row: number; plant: number }, areaM2: number, budget: number) {
  const k = Math.max(1, Math.sqrt(areaM2 / (Math.max(1, budget) * spacing.row * spacing.plant)));
  return { row: spacing.row * k, plant: spacing.plant * k, k };
}

/**
 * Fills `out` with plants on a row grid (row/plant spacing, oriented by `angle`) over the WHOLE polygon.
 * The grid is anchored to the parcel origin; stops at the set capacity.
 */
export function fillParcelPlants(
  out: PlantSet,
  poly: PointXZ[],
  spacing: { row: number; plant: number },
  angle: number,
): number {
  const cap = out.x.length;
  out.count = 0;
  if (poly.length < 3) return 0;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  // Polygon bounds in row space (u across rows, v along rows).
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (const p of poly) {
    const u = p.x * c - p.z * s;
    const v = p.x * s + p.z * c;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u);
    v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  const { row, plant } = spacing;
  const i0 = Math.floor(u0 / row), i1 = Math.ceil(u1 / row);
  const j0 = Math.floor(v0 / plant), j1 = Math.ceil(v1 / plant);
  let n = 0;
  for (let i = i0; i <= i1 && n < cap; i++) {
    const u = i * row;
    for (let j = j0; j <= j1 && n < cap; j++) {
      const jit = hash2(i, j);
      const v = j * plant + (jit - 0.5) * plant * 0.25;
      const uu = u + (hash2(j, i) - 0.5) * row * 0.08;
      const x = uu * c + v * s;
      const z = -uu * s + v * c;
      if (!pointInPolyXZ(x, z, poly)) continue;
      out.x[n] = x;
      out.z[n] = z;
      out.rot[n] = jit * Math.PI * 2;
      out.scale[n] = 0.85 + jit * 0.3;
      out.jitter[n] = jit;
      n++;
    }
  }
  out.count = n;
  return n;
}

/**
 * Field-management lines (tramlines / contour furrows) at a spacing that scales with the parcel,
 * aligned with the crop rows. Bounded to ~30 lines regardless of parcel size.
 */
export function buildFurrowLines(
  polyXZ: PointXZ[],
  angle: number,
  extentM: number,
  sampleStepM: number,
): Array<Array<[number, number]>> {
  if (polyXZ.length < 3) return [];
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const p of polyXZ) {
    const u = p.x * c - p.z * s;
    const v = p.x * s + p.z * c;
    minU = Math.min(minU, u); maxU = Math.max(maxU, u);
    minV = Math.min(minV, v); maxV = Math.max(maxV, v);
  }
  const spacing = Math.max(6, extentM / 24);
  const step = Math.max(0.5, Math.min(sampleStepM, (maxV - minV) / 24));
  const lines: Array<Array<[number, number]>> = [];
  for (let u = Math.ceil(minU / spacing) * spacing; u <= maxU; u += spacing) {
    let seg: Array<[number, number]> = [];
    for (let v = minV; v <= maxV + step * 0.5; v += step) {
      const x = u * c + v * s;
      const z = -u * s + v * c;
      if (pointInPolyXZ(x, z, polyXZ)) seg.push([x, z]);
      else {
        if (seg.length >= 2) lines.push(seg);
        seg = [];
      }
    }
    if (seg.length >= 2) lines.push(seg);
  }
  return lines;
}

export interface PolygonMetrics {
  lat: number;
  lon: number;
  /** Largest |x| or |z| of the polygon from its centroid, in real metres. */
  spanM: number;
  /** Full bbox extent (m). */
  extentM: number;
  /** Real metres per scene unit — always 1 (true-scale twin). */
  metersPerUnit: number;
}

/** Real-world extent of the parcel (centroid = vertex mean, same as projectParcel). */
export function polygonMetrics(
  geoVerts: [number, number][],
  _radiusUnits?: number,
  fallback?: { lat: number; lon: number },
): PolygonMetrics {
  const p = projectParcel(geoVerts, fallback);
  return { lat: p.lat, lon: p.lon, spanM: p.halfSpanM, extentM: p.extentM, metersPerUnit: 1 };
}

/** Subdivides polygon edges so a line draped on terrain follows relief. */
export function densifyPolygonXZ(poly: PointXZ[], maxStep = 0.1): PointXZ[] {
  const out: PointXZ[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / maxStep));
    for (let k = 0; k < n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  return out;
}

/** Triangulates the polygon and subdivides until edges are <= maxEdge. Returns flat xz positions (3 vertices per tri, wound so the face points up). */
export function buildDrapedTriangles(poly: PointXZ[], maxEdge = 0.14): Float32Array {
  if (poly.length < 3) return new Float32Array(0);
  const contour = poly.map((p) => new THREE.Vector2(p.x, p.z));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  const out: number[] = [];
  const push = (a: number[], b: number[], c: number[], depth: number) => {
    const ab = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const bc = Math.hypot(b[0] - c[0], b[1] - c[1]);
    const ca = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (depth >= 10 || Math.max(ab, bc, ca) <= maxEdge) {
      out.push(a[0], a[1], b[0], b[1], c[0], c[1]);
      return;
    }
    const m1 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const m2 = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2];
    const m3 = [(c[0] + a[0]) / 2, (c[1] + a[1]) / 2];
    push(a, m1, m3, depth + 1);
    push(m1, b, m2, depth + 1);
    push(m3, m2, c, depth + 1);
    push(m1, m2, m3, depth + 1);
  };
  for (const [i, j, k] of tris) {
    const a = [contour[i].x, contour[i].y];
    const b = [contour[j].x, contour[j].y];
    const c = [contour[k].x, contour[k].y];
    // Emit triangles clockwise in (x, z) so their front face points +Y (up) once lifted to 3D.
    const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (cross > 0) push(a, c, b, 0);
    else push(a, b, c, 0);
  }
  return new Float32Array(out);
}
