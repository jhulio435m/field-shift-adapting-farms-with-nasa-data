import { CloudRain, Droplets, Flame, Snowflake } from 'lucide-react';
import type { ReactNode } from 'react';
import { tr } from '../i18n';
import type { ClimateExtremesSummary, Language } from '../types';

interface ClimateExtremesPanelProps {
  language: Language;
  extremes: ClimateExtremesSummary | null | undefined;
  /** Localised month labels (Jan…Dec) from the diagnosis. */
  monthLabels: string[];
}

const signed = (v: number) => `${v > 0 ? '+' : ''}${v}`;

const RISK_ROWS: Array<{ key: 'p_frost' | 'p_dry' | 'p_heavy_rain' | 'p_heat_wave'; es: string; en: string }> = [
  { key: 'p_frost', es: 'Helada', en: 'Frost' },
  { key: 'p_dry', es: 'Mes seco', en: 'Dry month' },
  { key: 'p_heavy_rain', es: 'Lluvia ≥20 mm', en: 'Rain ≥20 mm' },
  { key: 'p_heat_wave', es: 'Ola de calor', en: 'Heat wave' },
];

function ChangeTag({ pct, language }: { pct: number | null; language: Language }) {
  if (pct === null) {
    return (
      <span className="text-[11px] text-subtle" title={tr(language, 'Muy pocos eventos para medir un cambio fiable', 'Too few events to measure a reliable change')}>
        {tr(language, 'cambio: sin dato fiable', 'change: no reliable data')}
      </span>
    );
  }
  const cls = pct > 10 ? 'text-warn' : pct < -10 ? 'text-info' : 'text-muted';
  return (
    <span className={`text-[11px] font-semibold ${cls}`}>
      {signed(pct)}% {tr(language, '2015–24 vs 2005–14', '2015–24 vs 2005–14')}
    </span>
  );
}

function StatCard({ icon, title, value, sub, children }: { icon: ReactNode; title: string; value: string; sub: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-surface-2 p-3 space-y-1">
      <div className="flex items-center gap-1.5 text-xs font-bold text-fg">
        {icon}
        {title}
      </div>
      <div className="font-mono text-base font-semibold tabular-nums text-fg">{value}</div>
      <div className="text-[11px] leading-snug text-muted">{sub}</div>
      {children}
    </div>
  );
}

/**
 * Extremes (heavy rain, heat waves, frost) and current anomalies from NASA POWER daily data.
 * Every value shows its source and period; missing values read "no disponible", never 0.
 */
export function ClimateExtremesPanel({ language, extremes, monthLabels }: ClimateExtremesPanelProps) {
  const na = tr(language, 'no disponible', 'not available');
  if (!extremes || !extremes.live) {
    return (
      <div className="rounded-lg border border-border bg-surface-2 p-3 text-xs text-muted">
        {tr(
          language,
          'Extremos y anomalías: datos diarios de NASA POWER no disponibles para este análisis.',
          'Extremes and anomalies: NASA POWER daily data not available for this analysis.',
        )}
      </div>
    );
  }
  const e = extremes;
  const perYear = (v: number | null) => (v === null ? na : `${v} ${tr(language, 'días/año', 'days/yr')}`);
  const rainAnom = e.rain_90d_anomaly_pct;
  const wetAnom = e.soil_wetness_30d_anomaly;
  const maxMonthly = Math.max(0.5, ...e.monthly.map((m) => m.heavy_rain_days + m.heat_wave_days + m.frost_days));

  return (
    <div className="@container space-y-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold text-fg">{tr(language, 'Extremos y anomalías actuales', 'Extremes and current anomalies')}</h3>
        <span className="font-mono text-[11px] text-muted">
          {e.source} · {tr(language, 'base', 'base')} {e.base_period} · {tr(language, 'datos hasta', 'data to')} {e.data_end ?? na}
        </span>
      </div>

      {/* Current anomalies: is this season wetter or drier than normal? */}
      <div className="grid grid-cols-1 gap-2 @md:grid-cols-2">
        <StatCard
          icon={<CloudRain className="h-4 w-4 text-info" />}
          title={tr(language, 'Lluvia últimos 90 días', 'Rain, last 90 days')}
          value={e.rain_90d_mm === null ? na : `${e.rain_90d_mm} mm`}
          sub={
            rainAnom === null || e.rain_90d_normal_mm === null
              ? tr(language, 'Sin normal comparable', 'No comparable normal')
              : tr(
                  language,
                  `Normal ${e.rain_90d_normal_mm} mm → ${signed(rainAnom)}% (${rainAnom >= 0 ? 'más húmedo' : 'más seco'} que lo habitual)`,
                  `Normal ${e.rain_90d_normal_mm} mm → ${signed(rainAnom)}% (${rainAnom >= 0 ? 'wetter' : 'drier'} than usual)`,
                )
          }
        />
        <StatCard
          icon={<Droplets className="h-4 w-4 text-info" />}
          title={tr(language, 'Humedad superficial últimos 30 días', 'Surface wetness, last 30 days')}
          value={e.soil_wetness_30d === null ? na : `${Math.round(e.soil_wetness_30d * 100)}%`}
          sub={
            wetAnom === null || e.soil_wetness_30d_normal === null
              ? tr(language, 'Sin normal comparable', 'No comparable normal')
              : tr(
                  language,
                  `Normal ${Math.round(e.soil_wetness_30d_normal * 100)}% → ${signed(Math.round(wetAnom * 100))} puntos (índice 0–100, GWETTOP)`,
                  `Normal ${Math.round(e.soil_wetness_30d_normal * 100)}% → ${signed(Math.round(wetAnom * 100))} points (0–100 index, GWETTOP)`,
                )
          }
        />
      </div>

      {/* Long-term extremes */}
      <div className="grid grid-cols-1 gap-2 @md:grid-cols-2 @2xl:grid-cols-3">
        <StatCard
          icon={<CloudRain className="h-4 w-4 text-warn" />}
          title={tr(language, `Lluvia intensa (≥${e.heavy_rain_threshold_mm} mm/día)`, `Heavy rain (≥${e.heavy_rain_threshold_mm} mm/day)`)}
          value={perYear(e.heavy_rain_days_per_year)}
          sub={tr(language, 'Arrastra suelo desnudo: riesgo de erosión.', 'Washes bare soil away: erosion risk.')}
        >
          <ChangeTag pct={e.heavy_rain_change_pct} language={language} />
        </StatCard>
        <StatCard
          icon={<Flame className="h-4 w-4 text-danger" />}
          title={tr(language, 'Días en ola de calor', 'Heat-wave days')}
          value={perYear(e.heat_wave_days_per_year)}
          sub={tr(language, '≥3 días seguidos sobre el 10 % más caluroso del mes.', '≥3 days in a row above the hottest 10 % for the month.')}
        >
          <ChangeTag pct={e.heat_wave_change_pct} language={language} />
        </StatCard>
        <StatCard
          icon={<Snowflake className="h-4 w-4 text-info" />}
          title={tr(language, 'Heladas (mín. < 0 °C)', 'Frost days (min < 0 °C)')}
          value={perYear(e.frost_days_per_year)}
          sub={tr(language, 'Promedio de la celda NASA (~50 km): en hondonadas puede helar más.', 'NASA grid-cell average (~50 km): hollows may freeze more often.')}
        >
          <ChangeTag pct={e.frost_change_pct} language={language} />
        </StatCard>
      </div>

      {/* When in the year do extremes concentrate? */}
      <div>
        <div className="mb-1.5 flex flex-wrap items-center gap-3 text-[11px] text-muted">
          <span>{tr(language, 'Días por mes (promedio)', 'Days per month (average)')}:</span>
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-xs bg-warn" />{tr(language, 'lluvia intensa', 'heavy rain')}</span>
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-xs bg-danger" />{tr(language, 'ola de calor', 'heat wave')}</span>
          <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-xs bg-info" />{tr(language, 'helada', 'frost')}</span>
        </div>
        <div className="grid grid-cols-12 items-end gap-1" role="img" aria-label={tr(language, 'Extremos por mes', 'Extremes per month')}>
          {e.monthly.map((m, i) => {
            const seg = (v: number) => `${(v / maxMonthly) * 56}px`;
            const label = monthLabels[i] ?? String(m.month);
            return (
              <div
                key={m.month}
                className="flex flex-col items-center gap-1"
                title={`${label}: ${m.heavy_rain_days} · ${m.heat_wave_days} · ${m.frost_days}`}
              >
                <div className="flex h-14 w-full flex-col justify-end overflow-hidden rounded-xs bg-surface-3">
                  <div className="w-full bg-warn" style={{ height: seg(m.heavy_rain_days) }} />
                  <div className="w-full bg-danger" style={{ height: seg(m.heat_wave_days) }} />
                  <div className="w-full bg-info" style={{ height: seg(m.frost_days) }} />
                </div>
                <span className="font-mono text-[10px] text-muted">{label}</span>
              </div>
            );
          })}
        </div>
      </div>
      {e.monthly_risk && e.monthly_risk.length === 12 && (
        <div className="space-y-1.5">
          <h4 className="text-xs font-bold text-fg">
            {tr(language, `Probabilidad por mes (años con el evento, de ${e.monthly_risk[0].years})`, `Chance per month (years with the event, of ${e.monthly_risk[0].years})`)}
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[300px] border-separate border-spacing-0.5 text-center text-[10px] tabular-nums">
              <thead>
                <tr>
                  <th className="sr-only">{tr(language, 'Evento', 'Event')}</th>
                  {monthLabels.map((m) => <th key={m} className="font-mono font-normal text-muted">{m.slice(0, 3)}</th>)}
                </tr>
              </thead>
              <tbody>
                {RISK_ROWS.map((row) => (
                  <tr key={row.key}>
                    <th scope="row" className="whitespace-nowrap pr-1 text-left font-semibold text-fg-2">{tr(language, row.es, row.en)}</th>
                    {e.monthly_risk!.map((r) => {
                      const v = r[row.key];
                      return (
                        <td
                          key={r.month}
                          title={v === null ? tr(language, 'sin datos suficientes', 'not enough data') : `${Math.round(v * r.years)}/${r.years}`}
                          className="rounded-xs py-1 font-mono text-fg"
                          style={{ backgroundColor: v === null ? 'transparent' : `color-mix(in srgb, var(--color-warn) ${Math.round(8 + v * 62)}%, var(--color-surface-2))` }}
                        >
                          {v === null ? '—' : `${Math.round(v * 100)}`}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] text-muted">
            {tr(
              language,
              '% de los años 2005–2024 en que ese mes tuvo el evento al menos una vez (NASA POWER diario). Es frecuencia histórica, no pronóstico: «70» = 14 de 20 años.',
              '% of years 2005–2024 in which that month had the event at least once (NASA POWER daily). Historical frequency, not a forecast: “70” = 14 of 20 years.',
            )}
          </p>
        </div>
      )}

      <p className="text-[11px] leading-relaxed text-subtle">
        {tr(
          language,
          'Los sliders de escenario no cambian estos valores: son observaciones históricas. Los extremos sí pesan en el puntaje de las rotaciones (lluvia intensa → erosión; olas de calor → demanda de agua).',
          'Scenario sliders do not change these values: they are historical observations. Extremes do feed the rotation scores (heavy rain → erosion; heat waves → water demand).',
        )}
      </p>
    </div>
  );
}
