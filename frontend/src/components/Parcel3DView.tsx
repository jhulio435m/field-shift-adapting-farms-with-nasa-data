import { formatLocale } from '../localization';
import { useTerrainLoading } from '../three/loadingStore';
import { useLodStats } from '../three/lodStore';
import { getCropLifecycle, lifecycleAtDay } from '../lib/cropLifecycle';
import type { VegetationId } from '../three/vegetationCatalog';
import { Component, lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AlertTriangle, Pause, Play } from 'lucide-react';
import { tr } from '../i18n';
import { classifyCropVisual, computePolygonAreaHa, getEffectivePolygon, type CropVisualType } from '../lib/parcelGeometry';
import type { Language, MonthlyClimate, Parcel, ParcelDiagnosis, RotationStrategy } from '../types';
import { TwinLoader } from '../workspace/TwinLoader';
import { prefetchTerrain, terrainParams } from '../three/terrainTiles';

const ParcelScene = lazy(() => import('../three/ParcelScene'));

interface Parcel3DViewProps {
  language: Language;
  parcel: Parcel | null;
  lat: number;
  lon: number;
  diagnosis: ParcelDiagnosis | null;
  analysisLoading?: boolean;
  analysisFailed?: boolean;
  strategies: RotationStrategy[];
  /** Scenario rain change (%) set in the analysis tools; negative values dry the scene. */
  rainDeltaPct: number;
}

const localeOf = (language: Language) => (formatLocale(language));


function formatCount(n: number, language: Language): string {
  return new Intl.NumberFormat(localeOf(language), n >= 1e6 ? { notation: 'compact', maximumFractionDigits: 1 } : { maximumFractionDigits: 0 }).format(n);
}

/** Live readout: dynamic scale bar + drawn plants vs estimated parcel total (and plant enlargement when not to scale). */
function TwinScaleBadge({ language }: { language: Language }) {
  const { visible, total, metersPerPx, plantScale } = useLodStats();
  const bar = useMemo(() => {
    if (!(metersPerPx > 0)) return null;
    const target = metersPerPx * 72;
    const pow = 10 ** Math.floor(Math.log10(target));
    const nice = [5, 2, 1].map((k) => k * pow).find((v) => v <= target) ?? pow;
    const label = nice >= 1000 ? `${new Intl.NumberFormat(localeOf(language)).format(nice / 1000)} km` : nice >= 1 ? `${nice} m` : `${Math.round(nice * 100)} cm`;
    return { px: Math.max(8, nice / metersPerPx), label };
  }, [metersPerPx, language]);
  if (!bar) return null;
  return (
    <span className="flex items-center gap-2 rounded-md border border-border bg-surface/80 px-2 py-1 text-[11px] text-fg-2 backdrop-blur tabular-nums">
      <span className="flex flex-col items-start gap-0.5" aria-label={tr(language, 'Escala', 'Scale')}>
        <span className="font-mono text-[10px] leading-none text-fg">{bar.label}</span>
        <span className="block h-1 border-x border-b border-fg" style={{ width: `${bar.px}px` }} />
      </span>
      {total > 0 && (
        <span title={tr(language, 'Estimación: área ÷ distanciamiento real entre surcos y plantas', 'Estimate: area ÷ real row and plant spacing')}>
          {visible > 0 && plantScale > 1.05
            ? tr(
                language,
                `${formatCount(visible, language)} plantas representativas (×${plantScale} tamaño, no a escala) · ~${formatCount(total, language)} reales (estimado)`,
                `${formatCount(visible, language)} representative plants (×${plantScale} size, not to scale) · ~${formatCount(total, language)} real (estimate)`,
              )
            : visible > 0
              ? tr(
                  language,
                  `≈ ${formatCount(visible, language)} plantas a escala real de ~${formatCount(total, language)} (estimado)`,
                  `≈ ${formatCount(visible, language)} true-scale plants of ~${formatCount(total, language)} (estimate)`,
                )
              : tr(language, `~${formatCount(total, language)} plantas (estimado)`, `~${formatCount(total, language)} plants (estimate)`)}
        </span>
      )}
    </span>
  );
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function resolveInitialMonthIdx(parcel: Parcel | null | undefined): number {
  if (parcel?.planting_date) {
    const parts = parcel.planting_date.split('-');
    if (parts.length === 3) {
      const m = Number(parts[1]);
      if (Number.isInteger(m) && m >= 1 && m <= 12) {
        return m - 1;
      }
    }
  }
  return clamp((parcel?.planting_month ?? 10) - 1, 0, 11);
}

function checkWebGLSupport(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') ||
          canvas.getContext('webgl') ||
          canvas.getContext('experimental-webgl')),
    );
  } catch {
    return false;
  }
}

interface SceneErrorBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

interface SceneErrorBoundaryState {
  hasError: boolean;
}

class SceneErrorBoundary extends Component<SceneErrorBoundaryProps, SceneErrorBoundaryState> {
  state: SceneErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): SceneErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

function getPhenologyState(
  calendar: RotationStrategy['monthly_calendar'],
  monthIdx: number,
  language: Language,
  plantingMonthIdx = 0,
): {
  isBare: boolean;
  stageLabel: string;
  growthFactor: number;
  isSeeding: boolean;
  cropVisual: CropVisualType;
  cropText: string;
} {
  const current = calendar[monthIdx];
  const cropText = current?.crop_or_cover || tr(language, 'Suelo', 'Soil');
  const barePattern = /descanso|barbecho|desnudo|expuesto|sin cultivo|fallow|bare/i;
  if (!current || current.status === 'bare_risk' || barePattern.test(cropText)) {
    return {
      isBare: true,
      stageLabel: tr(language, 'Suelo descubierto / descanso', 'Bare / fallow ground'),
      growthFactor: 0,
      isSeeding: false,
      cropVisual: 'cover',
      cropText,
    };
  }

  const normLabel = cropText.trim().toLowerCase();
  const sameCrop = (idx: number) => {
    const entry = calendar[(idx + 12) % 12];
    return entry?.status !== 'bare_risk' && entry?.crop_or_cover?.trim().toLowerCase() === normLabel;
  };
  // Find the start of this uninterrupted crop window, including December → January.
  let elapsed = 0;
  while (elapsed < 11 && sameCrop(monthIdx - elapsed - 1)) elapsed++;
  const yearRound = elapsed === 11;
  if (yearRound) elapsed = (monthIdx - plantingMonthIdx + 12) % 12;
  let windowLength = elapsed + 1;
  if (!yearRound) {
    let ahead = 1;
    while (windowLength < 12 && sameCrop(monthIdx + ahead)) { windowLength++; ahead++; }
  }
  const progress = yearRound ? Math.min(1, elapsed / 3) : windowLength === 1 ? 0 : elapsed / (windowLength - 1);
  const stageIndex = Math.min(3, Math.floor(progress * 4));
  const growthFactor = [0.25, 0.5, 0.8, 1][stageIndex];
  const isSeeding = stageIndex === 0;
  const stageLabel = [
    tr(language, '1 · Emergencia', '1 · Emergence'),
    tr(language, '2 · Desarrollo vegetativo', '2 · Vegetative growth'),
    tr(language, '3 · Floración / llenado', '3 · Flowering / filling'),
    tr(language, '4 · Madurez', '4 · Maturity'),
  ][stageIndex];

  return {
    isBare: false,
    stageLabel,
    growthFactor,
    isSeeding,
    cropVisual: classifyCropVisual(cropText),
    cropText,
  };
}
export function Parcel3DView({
  language,
  parcel,
  lat,
  lon,
  diagnosis,
  analysisLoading = false,
  analysisFailed = false,
  strategies,
  rainDeltaPct,
}: Parcel3DViewProps) {
  const { imagerySource } = useTerrainLoading();
  const [timeline, setMonthIdx] = useState<number>(0);
  const lifecycle = lifecycleAtDay(parcel?.current_crop, timeline);
  const cycle = getCropLifecycle(parcel?.current_crop);
  const maxTimelineDays = cycle ? cycle.period_days_max + 30 : 365;
  const dateBase = parcel?.planting_date ? Date.parse(parcel.planting_date + 'T00:00:00Z') : Date.UTC(new Date().getFullYear(), resolveInitialMonthIdx(parcel), 1);
  const selectedDay = new Date(dateBase + Math.floor(timeline) * 86400000);
  const monthIdx = selectedDay.getUTCMonth();
  // Start at ~11:00 local solar time so the demo opens in good daylight.
  const [hour, setHour] = useState(() => (((11 - (lon ?? 0) / 15) % 24) + 24) % 24);
  const localSolarMinutes = ((Math.round((hour + lon / 15) * 60) % 1440) + 1440) % 1440;
  const localSolarTime = `${String(Math.floor(localSolarMinutes / 60)).padStart(2, '0')}:${String(localSolarMinutes % 60).padStart(2, '0')}`;
  const [dayPlaying, setDayPlaying] = useState(false);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);

  const webglSupported = useMemo(() => checkWebGLSupport(), []);

  // The scene follows the farmer's current rotation (or the best-fit option when there is none).
  const activeStrategy = useMemo(() => {
    const nonCurr = strategies.filter((s) => !s.is_current).sort((a, b) => b.fit_score - a.fit_score);
    return strategies.find((s) => s.is_current) ?? nonCurr[0] ?? strategies[0] ?? null;
  }, [strategies]);

  useEffect(() => {
    setMonthIdx(0);
  }, [parcel?.id, parcel?.planting_date, parcel?.planting_month]);

  useEffect(() => {
    if (!isPlaying) return;
    if (timeline >= maxTimelineDays) { setIsPlaying(false); return; }
    const id = window.setInterval(() => setMonthIdx((prev) => Math.min(maxTimelineDays, prev + 0.25)), 40);
    return () => window.clearInterval(id);
  }, [isPlaying, timeline >= maxTimelineDays]);

  useEffect(() => {
    if (!dayPlaying) return;
    const timer = window.setInterval(() => setHour(h => (h + 0.04) % 24), 50);
    return () => window.clearInterval(timer);
  }, [dayPlaying]);
  // UTC is explicit and works for parcels in every country.
  const instant = Date.UTC(selectedDay.getUTCFullYear(), selectedDay.getUTCMonth(), selectedDay.getUTCDate()) + hour * 3600000;

  const effectivePolygon = useMemo(
    () => getEffectivePolygon(parcel, lat, lon),
    [parcel, lat, lon],
  );
  // Start fetching terrain right away (before the scene chunk or the climate analysis are ready).
  const terrainKey = useMemo(() => terrainParams(effectivePolygon, lat, lon).key, [effectivePolygon, lat, lon]);
  useEffect(() => {
    prefetchTerrain(effectivePolygon, lat, lon);
  }, [effectivePolygon, lat, lon]);
  const areaHa =
    parcel?.area_ha && parcel.area_ha > 0 ? parcel.area_ha : computePolygonAreaHa(effectivePolygon);
  const slopePct = diagnosis?.terrain.slope_pct ?? 4.0;

  const monthly = diagnosis?.monthly ?? [];
  const currentMonth: MonthlyClimate | null = monthly[monthIdx] ?? monthly[0] ?? null;
  const calendar = activeStrategy?.monthly_calendar ?? [];
  const phenology = useMemo(
    () => getPhenologyState(calendar, monthIdx, language, resolveInitialMonthIdx(parcel)),
    [calendar, monthIdx, language, parcel?.planting_date, parcel?.planting_month],
  );

  // Visual age starts at the parcel's sowing date, independently of climate risk.
  // Climate risk must not turn a newly planted field into bare ground.
  const smoothGrowth = lifecycle.growth;
  const ageStage = lifecycle.stage;

  const automaticSpecies: Record<CropVisualType, VegetationId> = {maize:'Corn',potato:'Beet',grain:'Wheat',rice:'Rice',quinoa:'Flower',legume:'BushBerries',cover:'Grass',vegetable:'Lettuce'};
  const cropModels: Record<string, VegetationId> = {maize_continuous:'Corn',potato_continuous:'Beet',wheat_continuous:'Wheat',rice_continuous:'Rice',mixed_vegetables:'Lettuce',quinoa_andina:'Flower',legume_rotation:'BushBerries',root_crops:'Carrot',tomato_solanaceae:'Tomato',cucurbits:'Pumpkin',forage_grass:'Grass',agroforestry_fruit:'Apple'};
  const resolvedSpecies = parcel ? cropModels[parcel.current_crop] : automaticSpecies[phenology.cropVisual];
  if (!parcel && !diagnosis) return <div className="p-4 text-sm text-fg-2">{tr(language, 'Selecciona o crea una parcela para abrir el gemelo digital.', 'Select or create a field to open the digital twin.')}</div>;
  const climatePending = !diagnosis;
  const climateState = diagnosis ? 'ok' : analysisFailed && !analysisLoading ? 'unavailable' : 'loading';

  const droughtLevel = Math.min(1, Math.max(0, -rainDeltaPct / 25));

  const fallbackView = (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-surface-2 p-6 text-center">
      <AlertTriangle className="h-6 w-6 text-warn" />
      <p className="text-xs font-bold text-fg sm:text-sm">
        {tr(
          language,
          'Vista 3D WebGL no disponible en este dispositivo; mostrando lectura agronómica.',
          'WebGL 3D view unavailable on this device; showing agronomic readout.',
        )}
      </p>
      <p className="max-w-md text-xs text-muted">
        {currentMonth?.month_label}: {phenology.cropText} ({phenology.stageLabel}) ·{' '}
        {Math.round((currentMonth?.soil_moisture_top ?? 0) * 100)}% /{' '}
        {Math.round((currentMonth?.soil_moisture_root ?? 0) * 100)}% {tr(language, 'humedad (NASA POWER)', 'wetness (NASA POWER)')} ·{' '}
        {currentMonth?.precip_mm_month ?? 0} mm
      </p>
    </div>
  );

  return (
    <section
      aria-label={tr(language, 'Gemelo digital 3D de la parcela', '3D field digital twin')}
      className="relative h-full w-full overflow-hidden bg-bg text-fg-2"
    >
      <div
        className="absolute inset-0"
        aria-label={tr(language, 'Escena 3D interactiva del cultivo y suelo', 'Interactive 3D crop and soil scene')}
      >
        {webglSupported ? (
          <SceneErrorBoundary fallback={fallbackView}>
            <Suspense fallback={null}>
              <ParcelScene
                instant={instant}
                lat={lat}
                lon={lon}
                vegetationId={resolvedSpecies}
                growthStage={ageStage}
                effectivePolygon={effectivePolygon}
                areaHa={areaHa}
                slopePct={slopePct}
                monthIdx={monthIdx}
                precipMm={currentMonth?.precip_mm_month ?? 45}
                solarKwh={currentMonth?.solar_kwh_m2_day ?? 5.0}
                isFrost={Boolean(currentMonth?.frost_risk)}
                isDry={Boolean(currentMonth?.dry_stress)}
                isSeeding={ageStage === 1}
                growthFactor={smoothGrowth}
                cropVisual={phenology.cropVisual}
                isIrrigated={parcel?.irrigation === 'irrigated'}
                droughtLevel={droughtLevel}
              />
            </Suspense>
          </SceneErrorBoundary>
        ) : (
          fallbackView
        )}

        <TwinLoader language={language} parcelName={parcel?.name ?? tr(language, 'Parcela', 'Field')} terrainKey={terrainKey} climate={climateState} />

        {/* Provenance (required attribution) + plant count / scale, under the "Parcelas" button */}
        <div className="pointer-events-none absolute left-4 top-16 z-10 flex max-w-[calc(100%-32px)] flex-col items-start gap-1">
          <TwinScaleBadge language={language} />
          <span className="rounded bg-surface/70 px-1.5 py-0.5 text-[10px] leading-tight text-fg-2 backdrop-blur">
            {imagerySource === 'esri' ? '© Esri, Maxar' : imagerySource === 'eox' ? 'Sentinel‑2 cloudless © EOX' : tr(language, 'Sin imagen satelital', 'No satellite imagery')} · AWS Terrain Tiles / NASA SRTM
          </span>
        </div>
      </div>

      {/* Day/season timeline */}
      <div className="absolute bottom-4 left-4 right-4 z-20 space-y-2.5 rounded-xl border border-border bg-surface/90 p-3 text-fg-2 backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-3 text-xs text-fg-2">
          <button type="button" aria-pressed={dayPlaying} onClick={()=>setDayPlaying(v=>!v)} className="rounded bg-surface-3 px-2 py-1">{dayPlaying ? tr(language,'Pausar día','Pause day') : tr(language,'Reproducir día','Play day')}</button>
          <label htmlFor="day-hour">{tr(language,'Hora','Time')} {String(Math.floor(hour)).padStart(2,'0')}:{String(Math.floor((hour%1)*60)).padStart(2,'0')} · UTC · ~{localSolarTime} {tr(language, 'local', 'local')}</label>
          <input id="day-hour" type="range" min="0" max="23.99" step="0.01" value={hour} onChange={e=>{setDayPlaying(false);setHour(Number(e.target.value));}} className="min-w-24 flex-1 accent-green-400"/>
          <span>{selectedDay.toISOString().slice(0,10)}</span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => { if (timeline >= maxTimelineDays) setMonthIdx(0); setIsPlaying((p) => !p); }}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-bold text-primary-fg hover:bg-primary-hover cursor-pointer"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              <span>
                {isPlaying
                  ? tr(language, 'Pausar', 'Pause')
                  : tr(language, 'Reproducir campaña', 'Play season')}
              </span>
            </button>
            <span className="text-xs font-semibold text-fg">{tr(language, 'Edad simulada', 'Simulated age')}: {Math.floor(timeline)} {tr(language, 'días', 'days')} · {tr(language, 'Etapa', 'Stage')} {ageStage} · {Math.round(smoothGrowth * 100)}%</span>
          </div>

          {climatePending && <div aria-hidden className="h-4 w-48 animate-pulse rounded bg-surface-3 motion-reduce:animate-none" />}
          {currentMonth && (
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-fg tabular-nums">
              <span>{currentMonth.precip_mm_month} mm {tr(language, 'lluvia', 'rain')}</span>
              <span>· ET₀ {currentMonth.evapotranspiration_mm_month} mm</span>
              <span>
                · {Math.round(currentMonth.temp_min_c)}°/{Math.round(currentMonth.temp_max_c)}°C
              </span>
            </div>
          )}
        </div>

        <p className="text-[11px] text-fg-2">{cycle ? <>{tr(language,'Referencia FAO','FAO reference')}: {cycle.period_days_min}–{cycle.period_days_max} {tr(language,'días desde siembra/trasplante hasta última cosecha; validar variedad y región.','days from sowing/transplanting to last harvest; validate cultivar and region.')} {lifecycle.status === 'harvest_window' ? tr(language,'Ventana estimada de cosecha.','Estimated harvest window.') : lifecycle.status === 'beyond_reference' ? tr(language,'Fuera del ciclo de referencia. Cosecha y estado real sin confirmar.','Beyond reference cycle. Harvest and actual condition unconfirmed.') : ''}</> : tr(language,'Duración por definir: selecciona especie/variedad para estimar el ciclo. No se simula crecimiento sin perfil.','Duration undefined: a species/cultivar profile is required. Growth is not simulated without a profile.')}</p>
        <input type="range" min="0" max={maxTimelineDays} step="0.1" value={timeline} aria-label={tr(language, 'Línea de tiempo continua', 'Continuous timeline')} onChange={e=>{setIsPlaying(false);setMonthIdx(Number(e.target.value));}} className="w-full accent-green-400" />
        <div className="flex items-center justify-between gap-2 text-[10px] text-muted">
          {[0, ...(cycle ? [cycle.period_days_min, cycle.period_days_max] : []), maxTimelineDays].filter((d,i,arr)=>arr.indexOf(d)===i).map(day => <button key={day} type="button" onClick={()=>{setIsPlaying(false);setMonthIdx(day);}} className="rounded px-1 py-1 hover:text-fg">
            {day === 0 ? tr(language,'Siembra','Planting') : `${day} ${tr(language,'días','days')}`} · {new Date(dateBase+day*86400000).toLocaleDateString(language==='es'?'es-ES':'en-US',{day:'numeric',month:'short',timeZone:'UTC'})}
          </button>)}
        </div>
      </div>
    </section>
  );
}
