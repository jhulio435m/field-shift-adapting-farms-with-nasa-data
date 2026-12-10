import { formatLocale } from '../localization';
import NumberFlow from '@number-flow/react';
import type { ReactNode } from 'react';
import { tr } from '../i18n';
import type { Language, RotationCompareResponse } from '../types';

interface Tile {
  key: string;
  label: string;
  value: number;
  suffix: string;
}

function formatDate(iso: string | null | undefined, language: Language) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString(formatLocale(language), { dateStyle: 'medium' });
}

export function KpiStrip({
  data,
  language,
  isContingency,
  snapshotDate,
}: {
  data: RotationCompareResponse | null;
  language: Language;
  isContingency: boolean;
  snapshotDate: string | null;
}): ReactNode {
  if (!data) return null;
  const d = data.diagnosis;
  const tiles: Tile[] = [];

  const years = d.historical_correlation?.years_analyzed;
  if (typeof years === 'number' && years > 0) {
    tiles.push({ key: 'years', label: tr(language, 'Años NASA', 'NASA years'), value: years, suffix: '' });
  }
  if (typeof d.annual_precip_mm === 'number' && Number.isFinite(d.annual_precip_mm)) {
    tiles.push({ key: 'rain', label: tr(language, 'Lluvia anual', 'Annual rain'), value: Math.round(d.annual_precip_mm), suffix: ' mm' });
  }
  if (typeof d.avg_soil_moisture_root === 'number' && Number.isFinite(d.avg_soil_moisture_root)) {
    tiles.push({ key: 'root', label: tr(language, 'Humedad raíz', 'Root moisture'), value: Math.round(d.avg_soil_moisture_root * 100), suffix: '%' });
  }
  const best = [...data.strategies].filter((s) => !s.is_current).sort((a, b) => b.fit_score - a.fit_score)[0];
  if (best) {
    tiles.push({ key: 'fit', label: tr(language, 'Aptitud rotación', 'Rotation fit'), value: Math.round(best.fit_score), suffix: '/100' });
  }
  if (tiles.length === 0) return null;

  const date = isContingency ? formatDate(snapshotDate, language) : tr(language, 'en vivo', 'live');
  const source = isContingency
    ? tr(language, 'Captura verificada NASA POWER', 'Verified NASA POWER snapshot')
    : 'NASA POWER';

  return (
    <div
      id="tour-kpis"
      data-tour="kpis"
      className="kpi-strip pointer-events-none absolute left-1/2 top-3 z-[1001] flex -translate-x-1/2 flex-col items-center gap-1"
    >
      <div className="pointer-events-auto grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border shadow-2xl backdrop-blur sm:flex">
        {tiles.map((t) => (
          <div key={t.key} className="bg-surface/70 px-4 py-2 backdrop-blur">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-muted">{t.label}</div>
            <div className="text-lg font-bold leading-tight text-fg tabular-nums">
              <NumberFlow value={t.value} suffix={t.suffix} />
            </div>
          </div>
        ))}
      </div>
      <div className="rounded-full border border-border bg-surface/70 px-2 py-0.5 text-[10px] text-muted backdrop-blur">
        {source}
        {date ? ` · ${date}` : ''}
      </div>
    </div>
  );
}
