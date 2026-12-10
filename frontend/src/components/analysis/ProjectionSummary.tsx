import { tr } from '../../i18n';
import type { Language, ProjectionResponse, RotationStrategy } from '../../types';

/** “Today → 2041–2060”: what the NASA projection changes in the parcel's climate and in the recommendation. */
export function ProjectionSummary({
  language,
  projection,
  error,
  presentTop,
  futureTop,
  scoreOf,
}: {
  language: Language;
  projection: ProjectionResponse | null;
  error: string | null;
  presentTop: RotationStrategy | null;
  futureTop: RotationStrategy | null;
  scoreOf: (s: RotationStrategy) => number;
}) {
  if (error) {
    return <p className="rounded-lg border border-warn/40 bg-warn-soft p-3 text-xs text-warn">{tr(language, 'No se pudo obtener la proyección NASA: ', 'Could not load the NASA projection: ')}{error}</p>;
  }
  if (!projection || projection.status !== 'ready' || !projection.present || !projection.future || !projection.deltas) {
    return (
      <div role="status" className="flex items-center gap-2.5 rounded-lg border border-border bg-surface-2 p-3 text-xs text-fg-2">
        <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-primary motion-reduce:animate-none" />
        {projection?.message ?? tr(language, 'Consultando NASA NEX-GDDP-CMIP6…', 'Querying NASA NEX-GDDP-CMIP6…')}
      </div>
    );
  }
  const { present: now, future: fut, deltas } = projection;
  const avg = (f: (m: (typeof deltas.months)[number]) => number) => deltas.months.reduce((a, m) => a + f(m), 0) / deltas.months.length;
  const dT = fut.annual_temp_mean_c - now.annual_temp_mean_c;
  const rainPct = now.annual_precip_mm > 0 ? ((fut.annual_precip_mm - now.annual_precip_mm) / now.annual_precip_mm) * 100 : 0;
  const tRange = [avg((m) => m.d_tmean_min), avg((m) => m.d_tmean_max)];
  const pRange = [avg((m) => m.precip_ratio_min), avg((m) => m.precip_ratio_max)].map((r) => (r - 1) * 100);
  const sign = (v: number, d = 1) => `${v > 0 ? '+' : ''}${v.toFixed(d)}`;
  const rows: Array<[string, string, string, string]> = [
    [tr(language, 'Temperatura media', 'Mean temperature'), `${now.annual_temp_mean_c.toFixed(1)} °C`, `${fut.annual_temp_mean_c.toFixed(1)} °C`, `${sign(dT)} °C · ${tr(language, 'modelos', 'models')} ${sign(tRange[0])} a ${sign(tRange[1])}`],
    [tr(language, 'Lluvia anual', 'Annual rain'), `${Math.round(now.annual_precip_mm)} mm`, `${Math.round(fut.annual_precip_mm)} mm`, `${sign(rainPct, 0)} % · ${tr(language, 'modelos', 'models')} ${sign(pRange[0], 0)} a ${sign(pRange[1], 0)} %`],
    [tr(language, 'Demanda de agua ET₀', 'Water demand ET₀'), `${Math.round(now.annual_et0_mm)} mm`, `${Math.round(fut.annual_et0_mm)} mm`, `${sign(fut.annual_et0_mm - now.annual_et0_mm, 0)} mm`],
    [tr(language, 'Meses con helada típica', 'Typical frost months'), `${now.frost_risk_months.length}`, `${fut.frost_risk_months.length}`, fut.frost_risk_months.join(', ') || '—'],
    [tr(language, 'Meses con calor', 'Heat-stress months'), `${now.heat_stress_months.length}`, `${fut.heat_stress_months.length}`, fut.heat_stress_months.join(', ') || '—'],
    [tr(language, 'Meses secos', 'Dry months'), `${now.dry_months.length}`, `${fut.dry_months.length}`, ''],
  ];
  const same = presentTop && futureTop && presentTop.id === futureTop.id;
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface-2">
      <div className="border-b border-border bg-surface px-4 py-2.5">
        <p className="text-sm font-bold text-fg">{tr(language, `Hoy → ${deltas.period}`, `Today → ${deltas.period}`)}</p>
        <p className="font-mono text-[11px] text-muted">
          {deltas.source} · {deltas.scenario} · {deltas.models.join(', ')} · {tr(language, 'base', 'baseline')} {deltas.baseline_period}
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[300px] text-left text-xs">
          <thead className="text-muted">
            <tr>
              <th className="px-4 py-1.5 font-semibold" />
              <th className="px-2 py-1.5 font-semibold">{tr(language, 'Hoy', 'Today')}</th>
              <th className="px-2 py-1.5 font-semibold">{deltas.period}</th>
              <th className="px-2 py-1.5 font-semibold">{tr(language, 'Cambio', 'Change')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border font-mono tabular-nums text-fg-2">
            {rows.map(([label, a, b, c]) => (
              <tr key={label}>
                <td className="px-4 py-1.5 font-sans text-fg">{label}</td>
                <td className="px-2 py-1.5">{a}</td>
                <td className="px-2 py-1.5 font-semibold text-fg">{b}</td>
                <td className="px-2 py-1.5 font-sans text-[11px]">{c}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {presentTop && futureTop && (
        <p className={`border-t border-border px-4 py-2.5 text-xs ${same ? 'text-fg' : 'text-accent'}`}>
          {same
            ? tr(language, `La mejor alternativa se mantiene hacia ${deltas.period}: ${futureTop.name} (${Math.round(scoreOf(presentTop))} → ${Math.round(scoreOf(futureTop))}).`, `The best alternative holds towards ${deltas.period}: ${futureTop.name} (${Math.round(scoreOf(presentTop))} → ${Math.round(scoreOf(futureTop))}).`)
            : tr(language, `Con el clima de ${deltas.period} la mejor alternativa cambia: de ${presentTop.name} a ${futureTop.name}.`, `With the ${deltas.period} climate the best alternative changes: from ${presentTop.name} to ${futureTop.name}.`)}
        </p>
      )}
      <p className="border-t border-border px-4 py-2 text-[11px] text-muted">
        {tr(
          language,
          'Tendencia posible según 3 modelos climáticos y un escenario de emisiones intermedio, aplicada al clima NASA POWER de tu parcela. No es un pronóstico de un año concreto; la lluvia de meses secos es muy incierta.',
          'A possible trend from 3 climate models and an intermediate emissions scenario, applied to your parcel’s NASA POWER climate. Not a forecast for any given year; dry-month rain is highly uncertain.',
        )}
      </p>
    </div>
  );
}
