import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  CloudRain,
  Database,
  Droplets,
  Mountain,
  Sprout,
  Table2,
  Thermometer,
} from 'lucide-react';
import { tr } from '../i18n';
import type {
  Language,
  MonthlyClimate,
  ParcelDiagnosis,
  ViewMode,
} from '../types';

type ChartTab = 'water' | 'soil' | 'temp';




export function MonthlyAnalytics({
  monthly,
  language,
  viewMode,
  diagnosis,
}: {
  monthly: MonthlyClimate[];
  language: Language;
  viewMode: ViewMode;
  diagnosis: ParcelDiagnosis;
}) {
  const [chartTab, setChartTab] = useState<ChartTab>('water');
  const [showTable, setShowTable] = useState(false);
  const [showTech, setShowTech] = useState(false);

  const w = 680;
  const h = 195;
  const leftPad = 40;
  const rightPad = 14;
  const topPad = 16;
  const bottomY = h - 28;
  const plotH = bottomY - topPad;
  const colW = (w - leftPad - rightPad) / 12;

  const maxWater = Math.max(
    100,
    ...monthly.map((m) => Math.max(m.precip_mm_month, m.evapotranspiration_mm_month)),
  );

  const minTempScale = Math.min(0, ...monthly.map((m) => m.temp_min_c)) - 2;
  const maxTempScale = Math.max(32, ...monthly.map((m) => m.temp_max_c)) + 2;
  const tempSpan = Math.max(10, maxTempScale - minTempScale);
  const yForTemp = (t: number) => bottomY - ((t - minTempScale) / tempSpan) * plotH;
  const frostY = yForTemp(2.0);
  const dryThresholdY = bottomY - 0.35 * plotH;

  const hc = diagnosis.historical_correlation;
  const techVisible = viewMode === 'agronomist' || showTech;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex flex-wrap items-center rounded-lg border border-border bg-surface-2 p-1"
          role="tablist"
          aria-label={tr(language, 'Gráficos climáticos anuales', 'Annual climate charts')}
        >
          <button
            type="button"
            role="tab"
            aria-selected={chartTab === 'water'}
            onClick={() => setChartTab('water')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              chartTab === 'water'
                ? 'bg-surface-3 text-fg'
                : 'text-muted hover:text-fg'
            }`}
          >
            <CloudRain className="h-4 w-4 text-accent" />
            <span>
              {viewMode === 'farmer'
                ? tr(language, 'Lluvia vs. Agua que pide el suelo', 'Rain vs. Crop water demand')
                : tr(language, 'Lluvia vs. demanda ET₀ (mm/mes)', 'Rain vs. ET₀ demand (mm/mo)')}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={chartTab === 'soil'}
            onClick={() => setChartTab('soil')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              chartTab === 'soil'
                ? 'bg-surface-3 text-fg'
                : 'text-muted hover:text-fg'
            }`}
          >
            <Droplets className="h-4 w-4 text-info" />
            <span>{tr(language, 'Humedad de la tierra (NASA POWER)', 'Soil wetness (NASA POWER)')}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={chartTab === 'temp'}
            onClick={() => setChartTab('temp')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              chartTab === 'temp'
                ? 'bg-surface-3 text-fg'
                : 'text-muted hover:text-fg'
            }`}
          >
            <Thermometer className="h-4 w-4 text-warn" />
            <span>{tr(language, 'Frío, heladas y calor', 'Cold, frost & heat')}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-fg">
          {chartTab === 'water' && (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-xs bg-primary" />
                {tr(language, 'Lluvia que cae', 'Rainfall')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-xs bg-warn" />
                {tr(language, 'Demanda de agua ET₀ (FAO-56, cultivo de referencia)', 'Water demand ET₀ (FAO-56 reference crop)')}
              </span>
            </>
          )}
          {chartTab === 'soil' && (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-xs bg-info" />
                {tr(language, 'Capa superficial (0–5 cm)', 'Topsoil (0–5 cm)')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-xs bg-primary" />
                {tr(language, 'Zona de raíces', 'Root zone')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-3.5 border-t-2 border-dashed border-warn/40" />
                {tr(language, 'Umbral seco (35%)', 'Dry threshold (35%)')}
              </span>
            </>
          )}
          {chartTab === 'temp' && (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-xs bg-warn" />
                {tr(language, 'Rango mín–máx mensual', 'Monthly min–max')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-surface-3" />
                {tr(language, 'Media', 'Mean')}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-3.5 border-t-2 border-dashed border-info/40" />
                {tr(language, 'Riesgo helada (2 °C)', 'Frost risk (2 °C)')}
              </span>
            </>
          )}
        </div>
      </div>

      <div className="rounded-lg border border-border bg-surface-2 p-3">
        <svg viewBox={`0 0 ${w} ${h}`} className="block h-auto w-full">
          <line x1={leftPad} y1={bottomY} x2={w - rightPad} y2={bottomY} className="stroke-border-strong" />
          <line
            x1={leftPad}
            y1={topPad + plotH / 2}
            x2={w - rightPad}
            y2={topPad + plotH / 2}
            className="stroke-border"
            strokeDasharray="3 3"
          />

          {chartTab === 'water' && (
            <>
              <text x={leftPad - 5} y={bottomY + 3} fontSize={10} textAnchor="end" className="fill-muted">
                0
              </text>
              <text
                x={leftPad - 5}
                y={topPad + plotH / 2 + 3}
                fontSize={10}
                textAnchor="end"
                className="fill-muted"
              >
                {Math.round(maxWater / 2)}
              </text>
              <text x={leftPad - 5} y={topPad + 5} fontSize={10} textAnchor="end" className="fill-muted">
                {Math.round(maxWater)}
              </text>
              {monthly.map((m, i) => {
                const x = leftPad + i * colW + 6;
                const pH = Math.max(3, (m.precip_mm_month / maxWater) * plotH);
                const eH = Math.max(3, (m.evapotranspiration_mm_month / maxWater) * plotH);
                return (
                  <g key={m.month}>
                    <rect x={x} y={bottomY - pH} width={16} height={pH} className="fill-info" rx={3}>
                      <title>
                        {m.month_label}: {tr(language, 'Lluvia', 'Rain')} {m.precip_mm_month} mm
                      </title>
                    </rect>
                    <rect x={x + 18} y={bottomY - eH} width={16} height={eH} className="fill-warn" rx={3}>
                      <title>
                        {m.month_label}: {tr(language, 'Demanda ET₀', 'ET₀ demand')}{' '}
                        {m.evapotranspiration_mm_month} mm
                      </title>
                    </rect>
                    <text x={x + 17} y={h - 9} fontSize={11} fontWeight={600} textAnchor="middle" className="fill-fg-2">
                      {m.month_label}
                    </text>
                  </g>
                );
              })}
            </>
          )}

          {chartTab === 'soil' && (
            <>
              <text x={leftPad - 5} y={bottomY + 3} fontSize={10} textAnchor="end" className="fill-muted">
                0%
              </text>
              <text
                x={leftPad - 5}
                y={topPad + plotH / 2 + 3}
                fontSize={10}
                textAnchor="end"
                className="fill-muted"
              >
                50%
              </text>
              <text x={leftPad - 5} y={topPad + 5} fontSize={10} textAnchor="end" className="fill-muted">
                100%
              </text>
              <line
                x1={leftPad}
                y1={dryThresholdY}
                x2={w - rightPad}
                y2={dryThresholdY}
                className="stroke-warn"
                strokeWidth={1.3}
                strokeDasharray="4 3"
              />
              {monthly.map((m, i) => {
                const x = leftPad + i * colW + 6;
                const topPct = Math.round(m.soil_moisture_top * 100);
                const rootPct = Math.round(m.soil_moisture_root * 100);
                const tH = Math.max(3, m.soil_moisture_top * plotH);
                const rH = Math.max(3, m.soil_moisture_root * plotH);
                return (
                  <g key={m.month}>
                    <rect x={x} y={bottomY - tH} width={16} height={tH} className="fill-info" rx={3}>
                      <title>
                        {m.month_label}: {tr(language, 'Superficial', 'Topsoil')} {topPct}%
                      </title>
                    </rect>
                    <rect x={x + 18} y={bottomY - rH} width={16} height={rH} className="fill-primary" rx={3}>
                      <title>
                        {m.month_label}: {tr(language, 'Raíz', 'Root')} {rootPct}%
                      </title>
                    </rect>
                    <text x={x + 17} y={h - 9} fontSize={11} fontWeight={600} textAnchor="middle" className="fill-fg-2">
                      {m.month_label}
                    </text>
                  </g>
                );
              })}
            </>
          )}

          {chartTab === 'temp' && (
            <>
              <text x={leftPad - 5} y={bottomY + 3} fontSize={10} textAnchor="end" className="fill-muted">
                {Math.round(minTempScale)}°
              </text>
              <text
                x={leftPad - 5}
                y={topPad + plotH / 2 + 3}
                fontSize={10}
                textAnchor="end"
                className="fill-muted"
              >
                {Math.round((minTempScale + maxTempScale) / 2)}°
              </text>
              <text x={leftPad - 5} y={topPad + 5} fontSize={10} textAnchor="end" className="fill-muted">
                {Math.round(maxTempScale)}°
              </text>
              {frostY >= topPad && frostY <= bottomY && (
                <line
                  x1={leftPad}
                  y1={frostY}
                  x2={w - rightPad}
                  y2={frostY}
                  stroke="#38bdf8"
                  strokeWidth={1.3}
                  strokeDasharray="4 3"
                />
              )}
              {monthly.map((m, i) => {
                const cx = leftPad + i * colW + colW / 2;
                const yMax = yForTemp(m.temp_max_c);
                const yMin = yForTemp(m.temp_min_c);
                const yMean = yForTemp(m.temp_mean_c);
                const barH = Math.max(5, yMin - yMax);
                return (
                  <g key={m.month}>
                    <rect
                      x={cx - 9}
                      y={yMax}
                      width={18}
                      height={barH}
                      fill={m.frost_risk ? '#93c5fd' : m.heat_stress ? '#fca5a5' : '#fcd34d'}
                      stroke={m.frost_risk ? '#38bdf8' : m.heat_stress ? '#f87171' : '#fbbf24'}
                      strokeWidth={1}
                      rx={4}
                    >
                      <title>
                        {m.month_label}: {m.temp_min_c}° – {m.temp_max_c}°C ({m.temp_mean_c}°C)
                      </title>
                    </rect>
                    <circle cx={cx} cy={yMean} r={3.2} className="fill-bg" />
                    <text x={cx} y={h - 9} fontSize={11} fontWeight={600} textAnchor="middle" className="fill-fg-2">
                      {m.month_label}
                    </text>
                  </g>
                );
              })}
            </>
          )}
        </svg>
      </div>

      {/* Technical KPI Strip (ET, Sentinel-2 NDVI, SRTM Terrain) moved cleanly to Tab 3 */}
      {(() => {
        const vegetationLabels: Record<string, string> = {
          suelo_desnudo_o_sin_cobertura: tr(language, 'Poca cobertura vegetal', 'Low vegetative cover'),
          cobertura_baja_o_estres: tr(language, 'Cobertura media / estrés', 'Moderate cover / stress'),
          vegetacion_vigorosa: tr(language, 'Pasto / cultivo vigoroso', 'Healthy green cover'),
        };
        const erosionLabels: Record<'low' | 'moderate' | 'high' | 'unknown', string> = {
          low: tr(language, 'Pendiente baja', 'Low slope'),
          moderate: tr(language, 'Pendiente moderada', 'Moderate slope'),
          high: tr(language, 'Pendiente alta', 'Steep slope'),
          unknown: tr(language, 'Sin dato', 'N/A'),
        };
        const erosionBadgeClass: Record<'low' | 'moderate' | 'high' | 'unknown', string> = {
          low: 'bg-accent-soft text-accent',
          moderate: 'bg-warn-soft text-warn',
          high: 'bg-danger-soft text-danger',
          unknown: 'bg-surface-2 text-muted',
        };
        const ndviOk = hc !== null && hc.latest_ndvi !== null && hc.latest_ndvi !== undefined;
        const ndviValue = ndviOk && hc?.latest_ndvi != null ? hc.latest_ndvi : 0;
        const ndviPct = Math.max(0, Math.min(100, Math.round(ndviValue * 100)));

        return (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-border bg-surface-2 p-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-fg">
                  <CloudRain className="h-3.5 w-3.5 text-accent" />
                  {tr(language, 'Evapotranspiración de referencia (ET₀, FAO-56)', 'Reference evapotranspiration (ET₀, FAO-56)')}
                </span>
                <span className="font-mono text-xs font-bold text-fg tabular-nums">
                  {diagnosis.annual_et_mm} mm
                </span>
              </div>
              <p className="text-xs text-muted">
                {tr(
                  language,
                  `Lluvia ${diagnosis.annual_precip_mm} mm · Balance ${diagnosis.annual_water_balance_mm > 0 ? '+' : ''}${diagnosis.annual_water_balance_mm} mm (agua que evapora y consume el cultivo).`,
                  `Rain ${diagnosis.annual_precip_mm} mm · Balance ${diagnosis.annual_water_balance_mm > 0 ? '+' : ''}${diagnosis.annual_water_balance_mm} mm.`,
                )}
              </p>
            </div>

            <div className="rounded-lg border border-border bg-surface-2 p-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-fg">
                  <Sprout className="h-3.5 w-3.5 text-accent" />
                  {tr(language, 'Verdor Sentinel-2 (NDVI)', 'Sentinel-2 NDVI')}
                </span>
                <span className="font-mono text-xs font-bold text-fg tabular-nums">
                  {ndviOk ? `${ndviPct}% (${ndviValue.toFixed(2)})` : '—'}
                </span>
              </div>
              <p className="text-xs text-muted">
                {ndviOk && hc
                  ? `${vegetationLabels[hc.vegetation_status] || tr(language, 'Vigor medio', 'Moderate')} · ${hc.latest_ndvi_date ?? ''}`
                  : tr(language, 'Sin toma despejada reciente.', 'Recent cloudy pass.')}
              </p>
            </div>

            <div className="rounded-lg border border-border bg-surface-2 p-3 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-fg">
                  <Mountain className="h-3.5 w-3.5 text-accent" />
                  {tr(language, 'Relieve SRTM', 'SRTM Terrain')}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    erosionBadgeClass[diagnosis.terrain.erosion_risk]
                  }`}
                >
                  {erosionLabels[diagnosis.terrain.erosion_risk]}
                </span>
              </div>
              <p className="font-mono text-xs text-fg tabular-nums">
                {diagnosis.terrain.live_terrain_data
                  ? `${diagnosis.terrain.elevation_m} m · ${diagnosis.terrain.slope_pct}% ${tr(language, 'pendiente', 'slope')}`
                  : tr(language, 'Relieve sin dato puntual', 'Elevation N/A')}
              </p>
            </div>
          </div>
        );
      })()}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          aria-expanded={showTable}
          onClick={() => setShowTable((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold text-fg hover:bg-accent-soft cursor-pointer"
        >
          <Table2 className="h-4 w-4 text-accent" />
          <span>
            {showTable
              ? tr(language, 'Ocultar tabla numérica mensual', 'Hide monthly numbers table')
              : tr(language, 'Ver tabla numérica completa', 'View full monthly table')}
          </span>
          {showTable ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {viewMode === 'farmer' && (
          <button
            type="button"
            aria-expanded={showTech}
            onClick={() => setShowTech((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold text-fg hover:bg-surface-2 hover:text-fg cursor-pointer"
          >
            <Database className="h-4 w-4 text-accent" />
            <span>
              {showTech
                ? tr(language, 'Ocultar tendencia 2005–2024 y ficha NASA', 'Hide 2005–2024 trend & NASA specs')
                : tr(language, 'Ver tendencia 2005–2024 y ficha NASA', 'View 2005–2024 trend & NASA specs')}
            </span>
            {showTech ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        )}
      </div>

      {showTable && (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-border bg-surface-2 text-fg">
                <th className="px-3 py-2 font-semibold">
                  {tr(language, 'Indicador mensual', 'Monthly metric')}
                </th>
                {monthly.map((m) => (
                  <th key={m.month} className="px-1.5 py-2 text-center font-mono font-semibold text-fg">
                    {m.month_label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border bg-surface">
              <tr>
                <td className="px-3 py-1.5 font-medium text-fg">
                  {tr(language, 'Lluvia (mm)', 'Rain (mm)')}
                </td>
                {monthly.map((m) => (
                  <td key={m.month} className="px-1.5 py-1.5 text-center font-mono tabular-nums text-fg">
                    {Math.round(m.precip_mm_month)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-3 py-1.5 font-medium text-fg">
                  {tr(language, 'Demanda ET₀ (mm)', 'ET₀ demand (mm)')}
                </td>
                {monthly.map((m) => (
                  <td key={m.month} className="px-1.5 py-1.5 text-center font-mono tabular-nums text-muted">
                    {Math.round(m.evapotranspiration_mm_month)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-3 py-1.5 font-medium text-fg">
                  {tr(language, 'Balance (mm)', 'Balance (mm)')}
                </td>
                {monthly.map((m) => (
                  <td
                    key={m.month}
                    className={`px-1.5 py-1.5 text-center font-mono font-semibold tabular-nums ${
                      m.water_balance_mm >= 0 ? 'text-accent' : 'text-warn'
                    }`}
                  >
                    {m.water_balance_mm > 0 ? '+' : ''}
                    {Math.round(m.water_balance_mm)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-3 py-1.5 font-medium text-fg">
                  {tr(language, 'Humedad Sup/Raíz (%)', 'Moist. Top/Root (%)')}
                </td>
                {monthly.map((m) => (
                  <td key={m.month} className="px-1.5 py-1.5 text-center font-mono tabular-nums text-fg">
                    {Math.round(m.soil_moisture_top * 100)}/{Math.round(m.soil_moisture_root * 100)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-3 py-1.5 font-medium text-fg">
                  {tr(language, 'Temp Mín/Máx (°C)', 'Min/Max Temp (°C)')}
                </td>
                {monthly.map((m) => (
                  <td key={m.month} className="px-1.5 py-1.5 text-center font-mono tabular-nums text-fg">
                    {Math.round(m.temp_min_c)}/{Math.round(m.temp_max_c)}
                  </td>
                ))}
              </tr>
              <tr>
                <td className="px-3 py-1.5 font-medium text-fg">
                  {tr(language, 'Sol / HR%', 'Solar / RH%')}
                </td>
                {monthly.map((m) => (
                  <td key={m.month} className="px-1.5 py-1.5 text-center font-mono tabular-nums text-muted">
                    {m.solar_kwh_m2_day.toFixed(1)}/{Math.round(m.rh_pct)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {techVisible && (
        <div className="rounded-lg border border-border bg-surface-2 p-3.5 text-xs text-fg space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-fg">
            <span>
              {diagnosis.lat}, {diagnosis.lon} · {diagnosis.data_source}
            </span>
            <span>{diagnosis.terrain.terrain_source}</span>
          </div>
          {hc && hc.live_historical && (
            <div className="flex flex-wrap gap-x-5 gap-y-1.5 font-mono text-xs">
              <span>
                {tr(language, 'Tendencia 2005–2024:', '2005–2024 trend:')}{' '}
                <strong className="text-fg">
                  {hc.temp_trend_c_per_decade > 0 ? '+' : ''}
                  {hc.temp_trend_c_per_decade} °C/dec
                </strong>
                {hc.temp_trend_ci95_c_per_decade && (
                  <span className="text-muted" title={tr(language, 'Intervalo de confianza 95% y valor p (SciPy linregress)', '95% confidence interval and p-value (SciPy linregress)')}>
                    {' '}[{tr(language, 'IC95%', '95% CI')} {hc.temp_trend_ci95_c_per_decade[0].toFixed(2)}…{hc.temp_trend_ci95_c_per_decade[1].toFixed(2)}{hc.temp_trend_p_value != null ? `, p ${hc.temp_trend_p_value < 0.001 ? '<0.001' : `= ${hc.temp_trend_p_value.toFixed(3)}`}` : ''}]
                  </span>
                )}
              </span>
              <span>
                {tr(language, 'Cambio lluvia 5a:', '5y rain change:')}{' '}
                <strong className="text-fg">
                  {hc.precip_change_pct_recent_5y > 0 ? '+' : ''}
                  {hc.precip_change_pct_recent_5y}%
                </strong>
              </span>
              <span>
                {tr(language, 'Años secos:', 'Dry years:')}{' '}
                <strong className="text-fg">
                  {hc.drought_years_last_20}/{hc.years_analyzed || 20}
                </strong>
              </span>
              <span>
                {tr(language, 'Corr. lluvia↔humedad:', 'Rain↔moisture:')}{' '}
                <strong className="text-fg">r = {hc.rain_soil_moisture_corr}</strong>
                {hc.rain_soil_moisture_p_value != null && (
                  <span className="text-muted"> (p {hc.rain_soil_moisture_p_value < 0.001 ? '<0.001' : `= ${hc.rain_soil_moisture_p_value.toFixed(3)}`})</span>
                )}
              </span>
              {hc.latest_ndvi_date && (
                <span>
                  {tr(language, 'Sentinel-2 NDVI:', 'Sentinel-2 NDVI:')}{' '}
                  <strong className="text-fg">
                    {hc.latest_ndvi?.toFixed(2) ?? 'N/D'} ({hc.latest_ndvi_date})
                  </strong>
                </span>
              )}
            </div>
          )}
          <p className="text-xs leading-relaxed text-muted">
            {hc
              ? viewMode === 'agronomist'
                ? hc.correlation_interpretation_agronomist
                : hc.correlation_interpretation_farmer
              : diagnosis.agronomist_summary}
          </p>
        </div>
      )}
    </div>
  );
}
