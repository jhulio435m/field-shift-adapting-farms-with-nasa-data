import { useEffect, useState } from 'react';
import { fetchProjection } from '../../api';
import { tr } from '../../i18n';
import type { Language, PriorityType, ProjectionResponse, RotationStrategy, ScoreFactor } from '../../types';

export const PRIORITY_LABELS: Record<PriorityType, [string, string]> = {
  water: ['Ahorrar agua', 'Save water'],
  soil_health: ['Cuidar el suelo', 'Soil health'],
  pest_disruption: ['Cortar plagas', 'Break pests'],
  forage_income: ['Forraje e ingreso', 'Forage & income'],
};

export const FACTOR_LABELS: Record<ScoreFactor['key'], [string, string]> = {
  water_saving: ['ahorro de agua', 'water saving'],
  dry_cover: ['suelo cubierto en meses secos', 'cover in dry months'],
  n_fix: ['fija nitrógeno', 'nitrogen fixing'],
  pest_break: ['corta ciclos de plagas', 'breaks pest cycles'],
  erosion: ['protege de la erosión', 'erosion protection'],
  income: ['forraje / ingreso', 'forage / income'],
  familiar: ['ya conocida (equipo, compradores)', 'already known (gear, buyers)'],
};

export const SCENARIOS: Array<{ rain: number; temp: number; es: string; en: string }> = [
  { rain: 0, temp: 0, es: 'Clima normal', en: 'Normal climate' },
  { rain: -25, temp: 1.5, es: 'Sequía −25 % · +1,5 °C', en: 'Drought −25% · +1.5 °C' },
  { rain: 20, temp: 0.5, es: 'Lluvioso +20 %', en: 'Rainy +20%' },
];

export const CALENDAR_STATUS: Record<string, { cls: string; es: string; en: string }> = {
  covered: { cls: 'bg-accent-soft text-accent', es: 'Suelo cubierto', en: 'Covered' },
  bare_risk: { cls: 'bg-danger-soft text-danger', es: 'Suelo desnudo', en: 'Bare soil' },
  frost_risk: { cls: 'bg-info-soft text-info', es: 'Helada', en: 'Frost' },
  water_stress: { cls: 'bg-warn-soft text-warn', es: 'Falta agua', en: 'Water stress' },
};

export function waterLabel(language: Language, level: RotationStrategy['water_demand_level']) {
  return {
    low: { text: tr(language, 'Demanda baja', 'Low demand'), cls: 'bg-accent-soft text-accent' },
    medium: { text: tr(language, 'Demanda media', 'Medium demand'), cls: 'bg-info-soft text-info' },
    high: { text: tr(language, 'Demanda alta', 'High demand'), cls: 'bg-warn-soft text-warn' },
  }[level];
}

interface Args {
  language: Language;
  strategies: RotationStrategy[];
  baselineStrategies?: RotationStrategy[];
  rainDeltaPct: number;
  tempDeltaC: number;
  defaultPriority?: PriorityType;
  parcelId?: string | null;
}

/**
 * State and ranking of the rotation comparison: farmer priority (instant, scores for every priority come
 * from the backend), climate mode (present scenario or the 2041–2060 NASA projection), the current rotation
 * plus the two best alternatives, and what each one is compared against.
 */
export function useRotationComparison({ language, strategies, baselineStrategies, rainDeltaPct, tempDeltaC, defaultPriority, parcelId }: Args) {
  const [priority, setPriority] = useState<PriorityType>(defaultPriority ?? 'water');
  useEffect(() => {
    if (defaultPriority) setPriority(defaultPriority);
  }, [defaultPriority]);
  // Same index for every option, recomputed by the backend for each priority (older saved results: fit_score).
  const scoreOf = (s: RotationStrategy) => s.score_by_priority?.[priority] ?? s.fit_score;
  const factorsOf = (s: RotationStrategy): ScoreFactor[] => s.factors_by_priority?.[priority] ?? [];

  const [mode, setMode] = useState<'present' | 'future'>('present');
  const [projection, setProjection] = useState<ProjectionResponse | null>(null);
  const [projectionError, setProjectionError] = useState<string | null>(null);
  useEffect(() => {
    setMode('present');
    setProjection(null);
  }, [parcelId]);
  useEffect(() => {
    if (mode !== 'future' || !parcelId) return;
    let cancelled = false;
    let timer: number | undefined;
    const load = async () => {
      try {
        const res = await fetchProjection(parcelId, language);
        if (cancelled) return;
        setProjection(res);
        setProjectionError(null);
        if (res.status === 'pending') timer = window.setTimeout(load, 8000);
      } catch (err) {
        if (!cancelled) setProjectionError(err instanceof Error ? err.message : String(err));
      }
    };
    void load();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [mode, parcelId, language]);

  const futureReady = Boolean(mode === 'future' && projection?.status === 'ready' && projection.future_comparison && projection.present_comparison);
  const shown: RotationStrategy[] = futureReady ? projection!.future_comparison!.strategies : strategies;
  const presentForFuture = futureReady ? projection!.present_comparison!.strategies : null;
  const hasPriorityScores = shown.some((s) => s.score_by_priority && Object.keys(s.score_by_priority).length > 0);

  const ranked = [...shown].sort((a, b) => scoreOf(b) - scoreOf(a) || Number(b.is_current) - Number(a.is_current));
  const currentStrategy = shown.find((s) => s.is_current) ?? null;
  const alternatives = ranked.filter((s) => !s.is_current).slice(0, 2);
  const topRecommended = alternatives[0] ?? null;
  const currentIsBest = Boolean(currentStrategy && topRecommended && scoreOf(currentStrategy) >= scoreOf(topRecommended));
  const scenarioActive = rainDeltaPct !== 0 || tempDeltaC !== 0;
  const columns = [currentStrategy, ...alternatives].filter((s): s is RotationStrategy => s !== null);
  const covered = (s: RotationStrategy) => s.monthly_calendar.filter((c) => c.status === 'covered').length;
  const baselineOf = (s: RotationStrategy) => (presentForFuture ?? baselineStrategies)?.find((b) => b.id === s.id) ?? null;
  const compareToBase = Boolean(presentForFuture) || (mode === 'present' && scenarioActive);
  const presentTopForFuture = presentForFuture
    ? [...presentForFuture].filter((s) => !s.is_current).sort((a, b) => scoreOf(b) - scoreOf(a))[0] ?? null
    : null;

  return {
    priority, setPriority, scoreOf, factorsOf, hasPriorityScores,
    mode, setMode, projection, projectionError, futureReady, presentForFuture, presentTopForFuture,
    ranked, currentStrategy, alternatives, topRecommended, currentIsBest, columns, covered,
    scenarioActive, baselineOf, compareToBase,
  };
}
