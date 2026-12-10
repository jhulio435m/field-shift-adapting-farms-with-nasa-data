import { AlertCircle, AlertTriangle, ArrowRight, Award, ChevronDown, CloudRain, Droplets, MapPin, Snowflake, Sprout, Thermometer } from 'lucide-react';
import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { ClimateExtremesPanel } from '../components/ClimateExtremesPanel';
import { ControlledEnvironmentOptions } from '../components/ControlledEnvironmentOptions';
import { DataGlossary } from '../components/DataGlossary';
import { ProjectionSummary } from '../components/analysis/ProjectionSummary';
import { WeeklyForecast } from '../components/analysis/WeeklyForecast';
import {
  CALENDAR_STATUS, FACTOR_LABELS, PRIORITY_LABELS, SCENARIOS, useRotationComparison, waterLabel,
} from '../components/analysis/useRotationComparison';
import { tr } from '../i18n';
import type { Language, MonthlyClimate, Parcel, ParcelDiagnosis, PriorityType, RotationStrategy, ViewMode } from '../types';
import type { useWorkspace } from './useWorkspace';

const MonthlyAnalytics = lazy(() => import('../components/DiagnosisPanel').then((m) => ({ default: m.MonthlyAnalytics })));
const FieldSensorsPanel = lazy(() => import('../components/FieldSensorsPanel').then((m) => ({ default: m.FieldSensorsPanel })));

const seg = (active: boolean) =>
  `rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${active ? 'bg-primary text-primary-fg' : 'text-fg-2 hover:bg-surface-3 hover:text-fg'}`;

/** Tiny outline of the parcel polygon (no map tiles): keeps each field recognizable in the selector. */
function ParcelShape({ parcel, active }: { parcel: Parcel; active: boolean }) {
  const poly = parcel.polygon && parcel.polygon.length >= 3 ? parcel.polygon : null;
  const stroke = active ? 'stroke-primary-fg' : 'stroke-accent';
  if (!poly) {
    return <svg viewBox="0 0 24 24" className="h-8 w-8 shrink-0" aria-hidden><circle cx="12" cy="12" r="7" className={`${stroke} fill-none`} strokeWidth={2} /></svg>;
  }
  const cos = Math.cos((parcel.lat * Math.PI) / 180);
  const xs = poly.map(([, lon]) => lon * cos);
  const ys = poly.map(([lat]) => -lat);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const span = Math.max(maxX - minX, maxY - minY) || 1;
  const pts = xs.map((x, i) => `${(3 + ((x - minX) / span) * 18).toFixed(1)},${(3 + ((ys[i] - minY) / span) * 18).toFixed(1)}`).join(' ');
  return (
    <svg viewBox="0 0 24 24" className="h-8 w-8 shrink-0" aria-hidden>
      <polygon points={pts} className={`${stroke} ${active ? 'fill-primary-fg/15' : 'fill-accent/15'}`} strokeWidth={1.6} strokeLinejoin="round" />
    </svg>
  );
}

function ParcelStrip({ language, parcels, focusedId, onSelect }: { language: Language; parcels: Parcel[]; focusedId: string | null; onSelect: (id: string) => void }) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1" role="listbox" aria-label={tr(language, 'Parcela a analizar', 'Field to analyze')}>
      {parcels.map((p) => {
        const active = p.id === focusedId;
        return (
          <button
            key={p.id}
            type="button"
            role="option"
            aria-selected={active}
            onClick={() => onSelect(p.id)}
            className={`flex min-w-[210px] shrink-0 items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${active ? 'border-primary bg-primary text-primary-fg' : 'border-border bg-surface-2 text-fg hover:border-border-strong'}`}
          >
            <ParcelShape parcel={p} active={active} />
            <span className="min-w-0">
              <span className="block truncate text-xs font-bold">{p.name}</span>
              <span className={`block font-mono text-[10px] ${active ? 'text-primary-fg/80' : 'text-muted'}`}>
                {p.area_ha ? `${p.area_ha} ha · ` : ''}{p.lat.toFixed(2)}, {p.lon.toFixed(2)}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function OptionCard({
  language, strategy, role, isTop, currentIsBest, score, base, baseLabel, factors, coveredMonths, coverDiff,
}: {
  language: Language;
  strategy: RotationStrategy;
  role: 'current' | 'alt1' | 'alt2';
  isTop: boolean;
  currentIsBest: boolean;
  score: number;
  base: number | null;
  baseLabel: string;
  factors: Array<{ key: keyof typeof FACTOR_LABELS; points: number }>;
  coveredMonths: number;
  coverDiff: number;
}) {
  const w = waterLabel(language, strategy.water_demand_level);
  const highlight = isTop || (role === 'current' && currentIsBest);
  return (
    <article className={`flex flex-col gap-3 rounded-xl border p-4 ${highlight ? 'border-primary/50 bg-surface-2 ring-1 ring-primary/20' : 'border-border bg-surface'}`}>
      <div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className={`text-[11px] font-semibold uppercase tracking-wide ${role === 'current' ? 'text-warn' : isTop ? 'text-accent' : 'text-muted'}`}>
            {role === 'current' ? tr(language, 'Tu rotación actual', 'Your current rotation') : role === 'alt1' ? tr(language, 'Alternativa 1', 'Alternative 1') : tr(language, 'Alternativa 2', 'Alternative 2')}
          </span>
          {highlight && (
            <span className="inline-flex items-center gap-1 rounded bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-fg">
              <Award className="h-3 w-3" />{tr(language, 'mayor adecuación', 'highest fit')}
            </span>
          )}
        </div>
        <h3 className="mt-0.5 text-sm font-bold leading-snug text-fg">{strategy.name}</h3>
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          {strategy.sequence.map((step, i) => (
            <span key={`${step}-${i}`} className="inline-flex items-center gap-1">
              <span className="rounded border border-border bg-surface-3 px-1.5 py-0.5 text-[11px] text-fg-2">{step}</span>
              {i < strategy.sequence.length - 1 && <ArrowRight className="h-3 w-3 text-subtle" />}
            </span>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-2">
        <span className={`rounded-full px-2.5 py-0.5 font-mono text-base font-bold tabular-nums ${highlight ? 'bg-primary text-primary-fg' : 'bg-surface-3 text-fg'}`}>{Math.round(score)}/100</span>
        <span className="text-[11px] text-muted">{tr(language, 'índice orientativo', 'orientative index')}</span>
        {base !== null && <span className="font-mono text-[11px] text-muted tabular-nums">({baseLabel} {Math.round(base)})</span>}
      </div>
      {factors.length > 0 && (
        <ul className="space-y-0.5 text-[11px] text-fg-2">
          {factors.map((f) => <li key={f.key}><span className="font-mono text-accent">+{f.points.toFixed(0)}</span> · {tr(language, ...FACTOR_LABELS[f.key])}</li>)}
        </ul>
      )}

      <dl className="mt-auto space-y-1.5 border-t border-border pt-2.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <dt className="text-muted">{tr(language, 'Agua', 'Water')}</dt>
          <dd><span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${w.cls}`}><Droplets className="h-3 w-3" />{w.text}</span></dd>
        </div>
        <div className="flex items-center justify-between gap-2">
          <dt className="text-muted">{tr(language, 'Suelo protegido', 'Soil protected')}</dt>
          <dd className="font-mono text-fg tabular-nums">
            {coveredMonths}/12 {tr(language, 'meses', 'mo')}
            {coverDiff !== 0 && <span className={`ml-1.5 rounded-full px-1.5 py-0.5 font-sans text-[11px] ${coverDiff > 0 ? 'bg-accent-soft text-accent' : 'bg-warn-soft text-warn'}`}>{coverDiff > 0 ? '+' : ''}{coverDiff}</span>}
          </dd>
        </div>
      </dl>
      <p className="flex items-start gap-1.5 text-[11px] leading-snug text-fg-2">
        <AlertCircle className="mt-0.5 h-3 w-3 shrink-0 text-warn" />
        <span>{strategy.local_review_needed[0] || strategy.information_gaps[0]}</span>
      </p>
    </article>
  );
}

const CLIMATE_CELL = (language: Language, m: MonthlyClimate) =>
  m.frost_risk ? { cls: 'bg-info-soft text-info', label: tr(language, 'Helada', 'Frost'), Icon: Snowflake }
    : m.heat_stress ? { cls: 'bg-warn-soft text-warn', label: tr(language, 'Calor', 'Heat'), Icon: Thermometer }
      : m.dry_stress ? { cls: 'bg-warn-soft text-warn', label: tr(language, 'Seco', 'Dry'), Icon: AlertTriangle }
        : { cls: 'bg-accent-soft text-accent', label: tr(language, 'Bueno', 'Good'), Icon: Sprout };

/** One row per option, months in the same columns, plus the NASA climate row: comparisons at a glance. */
function CalendarMatrix({ language, columns, monthly, roleOf }: { language: Language; columns: RotationStrategy[]; monthly: MonthlyClimate[]; roleOf: (s: RotationStrategy) => string }) {
  const labels = monthly.length === 12 ? monthly.map((m) => m.month_label) : columns[0]?.monthly_calendar.map((c) => c.month_label) ?? [];
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-fg">{tr(language, 'Calendario: clima NASA y estado del suelo con cada opción', 'Calendar: NASA climate and soil status with each option')}</h3>
        <div className="flex flex-wrap gap-2.5 text-[11px] text-fg-2">
          {Object.values(CALENDAR_STATUS).map((s) => <span key={s.es} className="inline-flex items-center gap-1"><span className={`h-2.5 w-2.5 rounded-xs ${s.cls}`} />{tr(language, s.es, s.en)}</span>)}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-separate border-spacing-1 text-center text-[10px]">
          <thead>
            <tr>
              <th className="w-40" />
              {labels.map((l) => <th key={l} className="font-mono font-semibold text-muted">{l}</th>)}
            </tr>
          </thead>
          <tbody>
            {monthly.length === 12 && (
              <tr>
                <th scope="row" className="pr-2 text-left text-xs font-semibold text-fg">{tr(language, 'Clima NASA', 'NASA climate')}</th>
                {monthly.map((m) => {
                  const c = CLIMATE_CELL(language, m);
                  return (
                    <td key={m.month} title={`${m.month_label}: ${c.label} · ${m.precip_mm_month} mm · ${Math.round(m.temp_min_c)}°/${Math.round(m.temp_max_c)}°C`} className={`rounded py-1.5 ${c.cls}`}>
                      <c.Icon className="mx-auto h-3.5 w-3.5" aria-label={c.label} />
                    </td>
                  );
                })}
              </tr>
            )}
            {columns.map((s) => (
              <tr key={s.id}>
                <th scope="row" className="pr-2 text-left text-xs font-semibold text-fg-2">
                  <span className="block text-[10px] uppercase tracking-wide text-muted">{roleOf(s)}</span>
                  <span className="line-clamp-1 font-normal">{s.name}</span>
                </th>
                {s.monthly_calendar.map((c) => (
                  <td key={c.month} title={`${c.month_label}: ${c.crop_or_cover} · ${tr(language, CALENDAR_STATUS[c.status]?.es ?? c.status, CALENDAR_STATUS[c.status]?.en ?? c.status)}`} className={`rounded px-0.5 py-1.5 ${CALENDAR_STATUS[c.status]?.cls ?? 'bg-surface-2 text-fg'}`}>
                    <span className="line-clamp-2 leading-tight">{c.crop_or_cover}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface-2 px-3 py-2">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">{label}</div>
      <div className="font-mono text-base font-semibold text-fg tabular-nums">{value}</div>
      {sub && <div className="text-[11px] text-fg-2">{sub}</div>}
    </div>
  );
}

/** The NASA evidence next to the decision: climate of the parcel (today or 2041–2060), terrain and sources. */
function ClimateColumn({ language, diagnosis, parcel, future, period }: { language: Language; diagnosis: ParcelDiagnosis; parcel: Parcel | null; future: boolean; period?: string }) {
  const m = diagnosis.monthly ?? [];
  const irrigated = parcel?.irrigation === 'irrigated';
  const fav = m.filter((x) => !x.frost_risk && !x.heat_stress && (irrigated || !x.dry_stress)).length;
  const list = (xs: string[]) => (xs.length ? xs.join(', ') : '—');
  const hc = diagnosis.historical_correlation;
  const ext = diagnosis.climate_extremes;
  return (
    <aside className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold text-fg">{future ? tr(language, `Clima ${period ?? '2041–2060'}`, `Climate ${period ?? '2041–2060'}`) : tr(language, 'Clima NASA de la parcela', 'Field NASA climate')}</h3>
        <span className="text-[10px] uppercase tracking-wider text-muted">{future ? 'NEX-GDDP-CMIP6' : 'NASA POWER'}</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Stat label={tr(language, 'Lluvia anual', 'Annual rain')} value={`${Math.round(diagnosis.annual_precip_mm)} mm`} />
        <Stat label={tr(language, 'Demanda ET₀', 'ET₀ demand')} value={`${Math.round(diagnosis.annual_et_mm)} mm`} />
        <Stat label={tr(language, 'Balance', 'Balance')} value={`${diagnosis.annual_water_balance_mm > 0 ? '+' : ''}${Math.round(diagnosis.annual_water_balance_mm)} mm`} sub={tr(language, 'lluvia − ET₀', 'rain − ET₀')} />
        <Stat label={tr(language, 'T media', 'Mean T')} value={`${diagnosis.annual_temp_mean_c.toFixed(1)} °C`} />
      </div>
      <div className="rounded-lg border border-border bg-surface-2 p-3 text-xs">
        <p className="font-semibold text-fg">
          {fav}/12 {tr(language, 'meses favorables', 'favorable months')}
          {irrigated && <span className="ml-1 font-normal text-fg-2">({tr(language, 'con riego', 'with irrigation')})</span>}
        </p>
        <dl className="mt-1.5 space-y-1 text-fg-2">
          <div><dt className="inline text-muted">{tr(language, 'Secos: ', 'Dry: ')}</dt><dd className="inline">{list(diagnosis.dry_months)}</dd></div>
          <div><dt className="inline text-muted">{tr(language, 'Helada: ', 'Frost: ')}</dt><dd className="inline">{list(diagnosis.frost_risk_months)}</dd></div>
          <div><dt className="inline text-muted">{tr(language, 'Calor: ', 'Heat: ')}</dt><dd className="inline">{list(diagnosis.heat_stress_months)}</dd></div>
        </dl>
      </div>
      {!future && (
        <div className="grid grid-cols-2 gap-2">
          <Stat label={tr(language, 'Humedad sup.', 'Topsoil wet.')} value={`${Math.round(diagnosis.avg_soil_moisture_top * 100)}%`} sub={tr(language, 'índice 0–100', '0–100 index')} />
          <Stat label={tr(language, 'Pendiente', 'Slope')} value={diagnosis.terrain.slope_pct !== null ? `${diagnosis.terrain.slope_pct.toFixed(1)}%` : '—'} sub={diagnosis.terrain.elevation_m !== null ? `${Math.round(diagnosis.terrain.elevation_m)} m` : undefined} />
          {ext?.live && ext.frost_days_per_year !== null && <Stat label={tr(language, 'Días helada', 'Frost days')} value={`${ext.frost_days_per_year}/${tr(language, 'año', 'yr')}`} sub="2005–2024" />}
          {hc?.latest_ndvi_date && <Stat label="NDVI Sentinel-2" value={hc.latest_ndvi?.toFixed(2) ?? '—'} sub={hc.latest_ndvi_date} />}
        </div>
      )}
      <p className="text-[10px] leading-relaxed text-subtle">{diagnosis.data_source} · {diagnosis.terrain.terrain_source}</p>
    </aside>
  );
}

function Section({ title, subtitle, children, defaultOpen = false }: { title: string; subtitle?: string; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details open={defaultOpen} className="group rounded-xl border border-border bg-surface">
      <summary className="flex cursor-pointer list-none items-start justify-between gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden">
        <span>
          <span className="block text-sm font-bold text-fg">{title}</span>
          {subtitle && <span className="block text-xs text-muted">{subtitle}</span>}
        </span>
        <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-border p-4">{children}</div>
    </details>
  );
}

function OptionDetails({ language, viewMode, columns, roleOf }: { language: Language; viewMode: ViewMode; columns: RotationStrategy[]; roleOf: (s: RotationStrategy) => string }) {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      {columns.map((s) => (
        <div key={s.id} className="space-y-2 text-xs">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">{roleOf(s)}</p>
          <p className="font-bold text-fg">{s.name}</p>
          <p className="leading-relaxed text-fg-2">{viewMode === 'agronomist' ? s.why_suggested_agronomist : s.why_suggested_farmer}</p>
          {[
            [tr(language, 'Evidencia NASA', 'NASA evidence'), s.evidence],
            [tr(language, 'Beneficios', 'Benefits'), s.benefits],
            [tr(language, 'Validar en campo', 'Verify in the field'), s.information_gaps.concat(s.local_review_needed)],
          ].map(([h, items]) => (
            <div key={h as string}>
              <p className="font-semibold text-fg">{h as string}</p>
              <ul className="mt-0.5 list-disc space-y-0.5 pl-4 text-muted">{(items as string[]).map((x, i) => <li key={i}>{x}</li>)}</ul>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * Full-width rotation analysis: parcel selector instead of the map, sticky priority/climate controls,
 * current rotation + 2 alternatives side by side, aligned calendar and the NASA evidence next to them.
 */
export function AnalysisWorkspace({ workspace: w }: { workspace: ReturnType<typeof useWorkspace> }) {
  const { language, profile, focusedParcel, focusedParcelId, handleFocusParcel, lastData, baselineData, analysisLoading, analysisError, rainDeltaPct, tempDeltaC, handleChangeScenario, viewMode, setViewMode, setWorkspaceView, setDrawTrigger } = w;
  const parcels = profile?.parcels ?? [];

  // Opening the analysis with no active parcel: analyze the first one.
  useEffect(() => {
    if (!focusedParcelId && parcels.length > 0) handleFocusParcel(parcels[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusedParcelId, parcels.length]);

  const c = useRotationComparison({
    language,
    strategies: lastData?.strategies ?? [],
    baselineStrategies: baselineData?.strategies ?? [],
    rainDeltaPct,
    tempDeltaC,
    defaultPriority: focusedParcel?.priority,
    parcelId: focusedParcel?.id ?? null,
  });
  const roleOf = (s: RotationStrategy) =>
    s.is_current ? tr(language, 'Actual', 'Current') : s.id === c.topRecommended?.id ? tr(language, 'Alternativa 1', 'Alternative 1') : tr(language, 'Alternativa 2', 'Alternative 2');
  const diagnosis = c.futureReady ? c.projection!.future_comparison!.diagnosis : lastData?.diagnosis ?? null;

  if (!profile) return null;
  if (parcels.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="max-w-md space-y-3 rounded-xl border border-border bg-surface p-6 text-center">
          <p className="text-base font-bold text-fg">{tr(language, 'Aún no tienes parcelas para comparar', 'No fields to compare yet')}</p>
          <p className="text-sm text-muted">{tr(language, 'Dibuja tu parcela en el mapa o carga una demo.', 'Draw your field on the map or load a demo.')}</p>
          <button type="button" onClick={() => { setWorkspaceView('field'); setDrawTrigger((n) => n + 1); }} className="rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-primary-fg hover:bg-primary-hover">{tr(language, 'Crear parcela', 'Create field')}</button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full w-full overflow-y-auto bg-bg">
      {/* Sticky header: parcel + the two controls that drive the comparison */}
      <header className="sticky top-0 z-30 space-y-2.5 border-b border-border bg-surface/95 px-4 py-3 backdrop-blur lg:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-base font-bold text-fg sm:text-lg">{tr(language, 'Comparar rotaciones', 'Compare rotations')}</h1>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border border-border bg-surface-2 p-0.5" role="group" aria-label={tr(language, 'Nivel de detalle', 'Detail level')}>
              <button type="button" aria-pressed={viewMode === 'farmer'} onClick={() => setViewMode('farmer')} className={seg(viewMode === 'farmer')}>{tr(language, 'Agricultor', 'Farmer')}</button>
              <button type="button" aria-pressed={viewMode === 'agronomist'} onClick={() => setViewMode('agronomist')} className={seg(viewMode === 'agronomist')}>{tr(language, 'Técnico', 'Technical')}</button>
            </div>
            <DataGlossary language={language} />
          </div>
        </div>
        <ParcelStrip language={language} parcels={parcels} focusedId={focusedParcelId} onSelect={handleFocusParcel} />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-muted">{tr(language, 'Prioridad', 'Priority')}</span>
            <div className="flex flex-wrap gap-1 rounded-lg border border-border bg-surface-2 p-1" role="group" aria-label={tr(language, 'Prioridad del agricultor', 'Farmer priority')}>
              {(Object.keys(PRIORITY_LABELS) as PriorityType[]).map((p) => (
                <button key={p} type="button" aria-pressed={c.priority === p} disabled={!c.hasPriorityScores && p !== c.priority} onClick={() => c.setPriority(p)} className={`${seg(c.priority === p)} disabled:opacity-40`}>
                  {tr(language, ...PRIORITY_LABELS[p])}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-muted">{tr(language, 'Clima', 'Climate')}</span>
            <div className="flex flex-wrap gap-1 rounded-lg border border-border bg-surface-2 p-1" role="group" aria-label={tr(language, 'Escenario climático', 'Climate scenario')}>
              {SCENARIOS.map((sc) => {
                const active = c.mode === 'present' && rainDeltaPct === sc.rain && tempDeltaC === sc.temp;
                return <button key={sc.es} type="button" aria-pressed={active} onClick={() => { c.setMode('present'); handleChangeScenario(sc.rain, sc.temp); }} className={seg(active)}>{tr(language, sc.es, sc.en)}</button>;
              })}
              <button type="button" aria-pressed={c.mode === 'future'} onClick={() => c.setMode('future')} className={seg(c.mode === 'future')} title={tr(language, 'Proyección NASA NEX-GDDP-CMIP6, SSP2-4.5', 'NASA NEX-GDDP-CMIP6 projection, SSP2-4.5')}>2041–2060 (NASA)</button>
            </div>
          </div>
          {analysisLoading && <span role="status" className="inline-flex items-center gap-1.5 text-xs text-muted"><span className="h-2 w-2 animate-pulse rounded-full bg-primary motion-reduce:animate-none" />{tr(language, 'Actualizando…', 'Updating…')}</span>}
        </div>
        {focusedParcel?.priority && c.priority !== focusedParcel.priority && (
          <p className="text-[11px] text-muted">
            {tr(language, `Vista exploratoria: la parcela tiene guardada la prioridad «${PRIORITY_LABELS[focusedParcel.priority][0]}».`, `Exploratory view: the field's saved priority is “${PRIORITY_LABELS[focusedParcel.priority][1]}”.`)}
          </p>
        )}
      </header>

      <main className="mx-auto max-w-[1500px] space-y-5 p-4 lg:p-6">
        {analysisError && !lastData && (
          <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-danger/30 bg-danger-soft p-4 text-sm text-danger">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <p><strong>{tr(language, 'No se pudo consultar NASA POWER en vivo. ', 'Live NASA POWER analysis unavailable. ')}</strong>{analysisError}</p>
          </div>
        )}
        {!lastData && !analysisError && (
          <div role="status" className="flex items-center gap-3 rounded-xl border border-border bg-surface p-6 text-sm text-fg-2">
            <CloudRain className="h-6 w-6 text-accent" />
            {tr(language, 'Consultando climatología NASA y satélites para esta parcela…', 'Loading NASA climatology and satellites for this field…')}
          </div>
        )}

        {lastData && diagnosis && (
          <>
            {c.mode === 'future' && (
              <ProjectionSummary language={language} projection={c.projection} error={c.projectionError} presentTop={c.presentTopForFuture} futureTop={c.futureReady ? c.topRecommended : null} scoreOf={c.scoreOf} />
            )}

            <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
              <div className="min-w-0 space-y-5">
                {(c.mode === 'present' || c.futureReady) && (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                    {c.columns.map((s) => {
                      const base = c.compareToBase ? c.baselineOf(s) : null;
                      return (
                        <OptionCard
                          key={s.id}
                          language={language}
                          strategy={s}
                          role={s.is_current ? 'current' : s.id === c.topRecommended?.id ? 'alt1' : 'alt2'}
                          isTop={!s.is_current && s.id === c.topRecommended?.id && !c.currentIsBest}
                          currentIsBest={c.currentIsBest}
                          score={c.scoreOf(s)}
                          base={base ? c.scoreOf(base) : null}
                          baseLabel={c.presentForFuture ? tr(language, 'hoy', 'today') : tr(language, 'normal', 'normal')}
                          factors={[...c.factorsOf(s)].sort((a, b) => b.points - a.points).slice(0, 2)}
                          coveredMonths={c.covered(s)}
                          coverDiff={c.currentStrategy && !s.is_current ? c.covered(s) - c.covered(c.currentStrategy) : 0}
                        />
                      );
                    })}
                  </div>
                )}
                <p className="text-[11px] leading-relaxed text-muted">
                  {tr(
                    language,
                    'Índice orientativo 0–100: mismas reglas para todas las opciones, combinando la presión del clima NASA (meses secos, calor, lluvia intensa, pendiente) con la prioridad elegida. No es una probabilidad de éxito ni predice rendimiento o ahorro.',
                    'Orientative 0–100 index: the same rules for every option, combining NASA climate pressure (dry months, heat, heavy rain, slope) with the chosen priority. Not a probability of success; it does not predict yield or savings.',
                  )}
                </p>
                {(c.mode === 'present' || c.futureReady) && (
                  <CalendarMatrix language={language} columns={c.columns} monthly={diagnosis.monthly ?? []} roleOf={roleOf} />
                )}
              </div>
              <ClimateColumn language={language} diagnosis={diagnosis} parcel={focusedParcel} future={c.futureReady} period={c.projection?.deltas?.period} />
            </div>

            <div className="space-y-3">
              <Section title={tr(language, 'Por qué, evidencia y qué validar en campo', 'Why, evidence and what to verify')} subtitle={tr(language, 'Explicación de cada opción', 'Explanation of each option')}>
                <OptionDetails language={language} viewMode={viewMode} columns={c.columns} roleOf={roleOf} />
              </Section>
              <Section title={tr(language, 'Pronóstico 7 días, extremos y probabilidades', '7-day forecast, extremes and probabilities')} subtitle={tr(language, 'ECMWF · NASA POWER diario 2005–2024', 'ECMWF · NASA POWER daily 2005–2024')}>
                <div className="space-y-5">
                  <WeeklyForecast language={language} diagnosis={lastData.diagnosis} />
                  <ClimateExtremesPanel language={language} extremes={lastData.diagnosis.climate_extremes} monthLabels={(lastData.diagnosis.monthly ?? []).map((m) => m.month_label)} />
                </div>
              </Section>
              <ControlledEnvironmentOptions language={language} diagnosis={lastData.diagnosis} parcel={focusedParcel} />
              <Section title={tr(language, 'Sensores de campo (demo)', 'Field sensors (demo)')} subtitle={tr(language, 'Simulación: cómo afinarían los datos NASA', 'Simulation: how they would refine NASA data')}>
                <Suspense fallback={null}><FieldSensorsPanel language={language} parcel={focusedParcel} diagnosis={lastData.diagnosis} /></Suspense>
              </Section>
              <Section title={tr(language, 'Datos técnicos y gráficos', 'Technical data & charts')} subtitle={tr(language, 'Serie mensual NASA POWER', 'NASA POWER monthly series')}>
                <Suspense fallback={null}><MonthlyAnalytics monthly={lastData.diagnosis.monthly ?? []} language={language} viewMode={viewMode} diagnosis={lastData.diagnosis} /></Suspense>
              </Section>
            </div>

            <p className="flex items-start gap-2 border-t border-border pt-3 text-xs text-muted">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {(c.futureReady ? c.projection?.future_comparison?.human_judgment_reminder : lastData.human_judgment_reminder) ||
                tr(language, 'Esta guía usa datos NASA como apoyo; no reemplaza la experiencia del productor ni la validación agronómica local.', 'This guide uses NASA data as support; it does not replace farmer judgment or local agronomic validation.')}
            </p>
          </>
        )}
      </main>
    </div>
  );
}
