/**
 * DEMO ONLY — simulated field sensors. Nothing here is a measurement.
 *
 * Readings are generated deterministically from the parcel's own NASA POWER climatology for the current
 * month plus a seeded local offset and noise, so a demo is repeatable. They are never sent to the backend,
 * never stored, and never feed the diagnosis or the rotation index.
 */
import type { MonthlyClimate, Parcel } from '../types';

export type SensorKind = 'soil' | 'rain' | 'air';

export interface SimDevice {
  id: string;
  kind: SensorKind;
  protocol: 'LoRaWAN' | 'MQTT' | 'NB-IoT';
  batteryPct: number;
  /** Minutes since the last (simulated) uplink. */
  lastSeenMin: number;
}

export interface SimSeries {
  /** Hour offsets from "now" (−23 … 0). */
  hours: number[];
  values: number[];
}

export interface SimReadings {
  soilTop: SimSeries; // % of saturation at 10 cm (comparable to NASA GWETTOP × 100)
  airTemp: SimSeries; // °C
  rainCum: SimSeries; // mm accumulated over the last 24 h
  /** NASA POWER regional reference for the same month (what the sensors would calibrate). */
  nasa: { soilTopPct: number; tMin: number; tMax: number; rainDayMm: number };
}

/** Small deterministic PRNG (mulberry32) seeded from the parcel. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedOf(parcel: Pick<Parcel, 'id' | 'lat' | 'lon'>): number {
  let h = 2166136261;
  for (const ch of `${parcel.id}:${parcel.lat.toFixed(3)}:${parcel.lon.toFixed(3)}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function simulatedDevices(parcel: Pick<Parcel, 'id' | 'lat' | 'lon'>): SimDevice[] {
  const r = rng(seedOf(parcel));
  const tag = (n: number) => `FS-${(seedOf(parcel) % 9000 + 1000 + n).toString(16).toUpperCase()}`;
  return [
    { id: tag(1), kind: 'soil', protocol: 'LoRaWAN', batteryPct: Math.round(70 + r() * 28), lastSeenMin: Math.round(2 + r() * 12) },
    { id: tag(2), kind: 'rain', protocol: 'LoRaWAN', batteryPct: Math.round(55 + r() * 40), lastSeenMin: Math.round(3 + r() * 20) },
    { id: tag(3), kind: 'air', protocol: 'NB-IoT', batteryPct: Math.round(80 + r() * 19), lastSeenMin: Math.round(1 + r() * 9) },
  ];
}

export function simulatedReadings(parcel: Pick<Parcel, 'id' | 'lat' | 'lon'>, month: MonthlyClimate, nowHour: number): SimReadings {
  const r = rng(seedOf(parcel) ^ 0x9e3779b9);
  const hours = Array.from({ length: 24 }, (_, i) => i - 23);
  const noise = (amp: number) => (r() - 0.5) * 2 * amp;

  // Local offset vs the ~50 km NASA cell: the kind of bias real sensors reveal (±8 points of saturation).
  const soilOffset = noise(8);
  // Simulated showers this day, more likely in rainier months.
  const pRainHour = Math.min(0.25, month.precip_mm_day / 40);
  let cum = 0;
  let soil = Math.max(5, Math.min(98, month.soil_moisture_top * 100 + soilOffset));
  const soilVals: number[] = [];
  const tempVals: number[] = [];
  const rainVals: number[] = [];
  const half = (month.temp_max_c - month.temp_min_c) / 2;
  for (const h of hours) {
    const clock = (((nowHour + h) % 24) + 24) % 24;
    // Daily temperature wave: minimum near 06:00, maximum near 15:00.
    tempVals.push(month.temp_mean_c + half * Math.sin(((clock - 9) / 24) * 2 * Math.PI) + noise(0.6));
    const rain = r() < pRainHour ? 0.2 + r() * Math.max(1, month.precip_mm_day * 1.5) : 0;
    cum += rain;
    rainVals.push(cum);
    soil = Math.max(5, Math.min(98, soil - 0.12 + rain * 1.4 + noise(0.25)));
    soilVals.push(soil);
  }
  const round = (v: number[]) => v.map((x) => Math.round(x * 10) / 10);
  return {
    soilTop: { hours, values: round(soilVals) },
    airTemp: { hours, values: round(tempVals) },
    rainCum: { hours, values: round(rainVals) },
    nasa: {
      soilTopPct: Math.round(month.soil_moisture_top * 100),
      tMin: month.temp_min_c,
      tMax: month.temp_max_c,
      rainDayMm: month.precip_mm_day,
    },
  };
}
