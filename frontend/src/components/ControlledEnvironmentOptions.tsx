import { ChevronDown, CloudRain, Droplet, Home } from 'lucide-react';
import { useState } from 'react';
import { tr } from '../i18n';
import type { Language, Parcel, ParcelDiagnosis } from '../types';

interface Props {
  language: Language;
  diagnosis: ParcelDiagnosis;
  parcel: Parcel | null;
}

interface Option {
  key: string;
  icon: typeof Home;
  title: [string, string];
  why: [string, string];
  solves: [string, string];
  limits: [string, string];
  check: [string, string];
  source: string;
}

/**
 * When open-field conditions are tight, complementary production systems (not a replacement for the rotation,
 * which is what builds soil health). Triggered only by this parcel's NASA evidence; qualitative, no invented
 * costs or savings.
 */
export function ControlledEnvironmentOptions({ language, diagnosis, parcel }: Props) {
  const [open, setOpen] = useState(false);
  const monthly = diagnosis.monthly ?? [];
  const irrigated = parcel?.irrigation === 'irrigated';
  const favorable = monthly.filter((m) => !m.frost_risk && !m.heat_stress && (irrigated || !m.dry_stress)).length;
  const frost = monthly.filter((m) => m.frost_risk).length;
  const dry = monthly.filter((m) => m.dry_stress).length;
  const balance = diagnosis.annual_water_balance_mm;
  const slope = diagnosis.terrain.slope_pct;
  const steep = diagnosis.terrain.erosion_risk === 'high';

  const options: Option[] = [];
  // Only when cold is the limit: a closed structure would make heat stress worse.
  if (frost >= 2) {
    options.push({
      key: 'protected',
      icon: Home,
      title: ['Cultivo protegido (fitotoldo o invernadero)', 'Protected cultivation (high tunnel or greenhouse)'],
      why: [
        `${frost} meses con helada típica (mínima ≤ 2 °C) y ${favorable}/12 meses favorables en campo abierto.`,
        `${frost} typical frost months (min ≤ 2 °C) and ${favorable}/12 favorable months in the open field.`,
      ],
      solves: [
        'Protege de heladas y granizo, alarga la temporada y permite hortalizas en meses fríos; el suelo se sigue cuidando dentro con rotación y abono orgánico.',
        'Protects from frost and hail, extends the season and allows vegetables in cold months; soil inside is still managed with rotation and organic matter.',
      ],
      limits: [
        'Requiere inversión en estructura y plástico, ventilación para no sobrecalentar de día y mantenimiento; superficie pequeña frente a la parcela.',
        'Needs investment in structure and film, ventilation to avoid daytime overheating, and maintenance; small area compared with the field.',
      ],
      check: ['Viento y nieve en la zona, costo local de materiales, comprador para hortalizas.', 'Local wind and snow, material costs, a buyer for vegetables.'],
      source: 'FAO (2013). Good Agricultural Practices for greenhouse vegetable crops. Plant Production and Protection Paper 217.',
    });
  }
  if ((!irrigated && balance < -500) || steep || favorable <= 2) {
    options.push({
      key: 'hydroponics',
      icon: Droplet,
      title: ['Hidroponía (sin suelo)', 'Hydroponics (soilless)'],
      why: [
        `${steep ? `Pendiente ${slope?.toFixed(1) ?? '—'} % con riesgo alto de erosión. ` : ''}Balance hídrico climático ${Math.round(balance)} mm/año${irrigated ? '' : ' sin riego'}.`,
        `${steep ? `Slope ${slope?.toFixed(1) ?? '—'}% with high erosion risk. ` : ''}Climatic water balance ${Math.round(balance)} mm/yr${irrigated ? '' : ' without irrigation'}.`,
      ],
      solves: [
        'Produce sin depender del suelo de la parcela; los sistemas que recirculan la solución usan el agua de forma mucho más eficiente que el riego en campo.',
        'Produces without relying on the field’s soil; systems that recirculate the solution use water far more efficiently than field irrigation.',
      ],
      limits: [
        'Sirve para hortalizas de hoja, hierbas y algunas frutas, no para papa, trigo o arroz; necesita agua constante de buena calidad, nutrientes, a menudo electricidad, capacitación y mercado cercano. No mejora el suelo: no sustituye la rotación.',
        'Suits leafy greens, herbs and some fruits, not potato, wheat or rice; needs constant good-quality water, nutrients, often electricity, training and a nearby market. It does not improve the soil: it does not replace the rotation.',
      ],
      check: ['Fuente de agua fiable, acceso a nutrientes, energía y quién compra.', 'Reliable water source, access to nutrients, power and who buys.'],
      source: 'FAO (2003). La huerta hidropónica popular (Marulanda, C. & Izquierdo, J.).',
    });
  }
  if (!irrigated && dry >= 5) {
    options.push({
      key: 'harvest',
      icon: CloudRain,
      title: ['Cosecha de agua de lluvia', 'Rainwater harvesting'],
      why: [
        `${dry} meses secos al año en una parcela de secano: la lluvia se concentra en pocos meses.`,
        `${dry} dry months a year on a rainfed field: rain is concentrated in a few months.`,
      ],
      solves: [
        'Guarda agua de los meses lluviosos (reservorios, qochas, zanjas de infiltración) para un riego de auxilio en siembra o floración.',
        'Stores water from rainy months (ponds, qochas, infiltration trenches) for supplementary irrigation at sowing or flowering.',
      ],
      limits: [
        'El volumen depende del área de captación y del suelo; requiere obra y mantenimiento, y permisos de agua según el país.',
        'Volume depends on catchment area and soil; needs earthworks and maintenance, and water permits depending on the country.',
      ],
      check: ['Área de captación disponible, infiltración del suelo, normas locales de agua.', 'Available catchment area, soil infiltration, local water rules.'],
      source: 'Critchley, W. & Siegert, K. (1991). Water harvesting: a manual for the design and construction of water harvesting schemes for plant production. FAO.',
    });
  }

  return (
    <div className="rounded-xl border border-border bg-surface-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left cursor-pointer"
      >
        <span>
          <span className="block text-sm font-bold text-fg">{tr(language, '¿Y si el campo abierto no alcanza?', 'What if the open field is not enough?')}</span>
          <span className="block text-xs text-muted">
            {options.length > 0
              ? tr(language, `${options.length} alternativa(s) complementaria(s) según los datos de esta parcela`, `${options.length} complementary option(s) based on this field’s data`)
              : tr(language, 'Con estos datos, el campo abierto con una buena rotación parece suficiente.', 'With these data, the open field with a good rotation looks sufficient.')}
          </span>
        </span>
        <ChevronDown className={`mt-0.5 h-4 w-4 shrink-0 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="space-y-3 border-t border-border p-4">
          <p className="text-xs text-fg-2">
            {tr(
              language,
              'Son complementos para producir en meses o zonas difíciles, no reemplazan la rotación: la rotación es la que recupera el suelo. Sin puntaje: el índice mide criterios de suelo que aquí no aplican.',
              'These complement production in hard months or areas; they do not replace the rotation, which is what restores the soil. Not scored: the index measures soil criteria that do not apply here.',
            )}
          </p>
          {options.map((o) => {
            const Icon = o.icon;
            return (
              <div key={o.key} className="space-y-1.5 rounded-lg border border-border bg-surface p-3 text-xs">
                <p className="flex items-center gap-2 text-sm font-bold text-fg"><Icon className="h-4 w-4 text-accent" />{tr(language, ...o.title)}</p>
                <p className="text-fg-2"><strong className="text-fg">{tr(language, 'Por qué aparece: ', 'Why it shows up: ')}</strong>{tr(language, ...o.why)}</p>
                <p className="text-fg-2"><strong className="text-fg">{tr(language, 'Qué resuelve: ', 'What it solves: ')}</strong>{tr(language, ...o.solves)}</p>
                <p className="text-fg-2"><strong className="text-warn">{tr(language, 'Qué no resuelve: ', 'What it does not solve: ')}</strong>{tr(language, ...o.limits)}</p>
                <p className="text-fg-2"><strong className="text-fg">{tr(language, 'Revisar en tu zona: ', 'Check locally: ')}</strong>{tr(language, ...o.check)}</p>
                <p className="text-[11px] text-muted">{tr(language, 'Referencia: ', 'Reference: ')}{o.source}</p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
