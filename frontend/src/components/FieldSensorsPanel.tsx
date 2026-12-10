import * as Dialog from '@radix-ui/react-dialog';
import { BatteryMedium, CloudRain, Droplets, Plus, Radio, Thermometer, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { tr } from '../i18n';
import { simulatedDevices, simulatedReadings, type SensorKind, type SimDevice, type SimSeries } from '../lib/iotMock';
import type { Language, Parcel, ParcelDiagnosis } from '../types';

interface FieldSensorsPanelProps {
  language: Language;
  parcel: Parcel | null;
  diagnosis: ParcelDiagnosis | null;
}

const KIND_META: Record<SensorKind, { icon: typeof Droplets; es: string; en: string }> = {
  soil: { icon: Droplets, es: 'Sonda de humedad del suelo (10 cm)', en: 'Soil moisture probe (10 cm)' },
  rain: { icon: CloudRain, es: 'Pluviómetro', en: 'Rain gauge' },
  air: { icon: Thermometer, es: 'Estación de temperatura y humedad', en: 'Temperature & humidity station' },
};

interface RefLine {
  value: number;
  label: string;
}

/** Single-series 24 h line (2 px) with dashed NASA reference lines and a hover crosshair + tooltip. */
function Sparkline({ series, unit, refs, language }: { series: SimSeries; unit: string; refs: RefLine[]; language: Language }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 300;
  const H = 84;
  const PAD = { l: 4, r: 52, t: 8, b: 16 };
  const all = [...series.values, ...refs.map((r) => r.value)];
  let lo = Math.min(...all);
  let hi = Math.max(...all);
  if (hi - lo < 1) { hi += 0.5; lo -= 0.5; }
  const span = hi - lo;
  lo -= span * 0.1;
  hi += span * 0.1;
  const x = (i: number) => PAD.l + (i / (series.values.length - 1)) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - (v - lo) / (hi - lo)) * (H - PAD.t - PAD.b);
  const points = series.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const last = series.values.length - 1;
  const hi_ = hover ?? last;
  const hoursAgo = -series.hours[hi_];

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full touch-none"
        role="img"
        aria-label={`${series.values[last]} ${unit}`}
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - rect.left) / rect.width) * W;
          const i = Math.round(((px - PAD.l) / (W - PAD.l - PAD.r)) * last);
          setHover(Math.max(0, Math.min(last, i)));
        }}
        onPointerLeave={() => setHover(null)}
      >
        <line x1={PAD.l} x2={W - PAD.r} y1={H - PAD.b} y2={H - PAD.b} className="stroke-border" strokeWidth={1} />
        {refs.map((r) => (
          <g key={r.label}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(r.value)} y2={y(r.value)} className="stroke-muted" strokeWidth={1} strokeDasharray="3 3" />
            <text x={W - PAD.r + 4} y={y(r.value) + 3} className="fill-muted" fontSize={9}>{r.label}</text>
          </g>
        ))}
        <polyline points={points} fill="none" className="stroke-accent" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={H - PAD.b} className="stroke-fg-2" strokeWidth={1} />}
        <circle cx={x(hi_)} cy={y(series.values[hi_])} r={3.5} className="fill-accent stroke-surface" strokeWidth={2} />
        <text x={PAD.l} y={H - 3} className="fill-muted" fontSize={9}>{tr(language, '−24 h', '−24 h')}</text>
        <text x={W - PAD.r} y={H - 3} textAnchor="end" className="fill-muted" fontSize={9}>{tr(language, 'ahora', 'now')}</text>
      </svg>
      <div className="pointer-events-none mt-0.5 font-mono text-[11px] text-fg tabular-nums">
        {series.values[hi_]} {unit}
        <span className="ml-1.5 text-muted">· {hoursAgo === 0 ? tr(language, 'ahora', 'now') : tr(language, `hace ${hoursAgo} h`, `${hoursAgo} h ago`)}</span>
      </div>
    </div>
  );
}

/**
 * DEMO: how field sensors (IoT) would refine NASA's regional data for one parcel.
 * Every number here is simulated, labeled as such, and never used by the diagnosis or the rotation index.
 */
export function FieldSensorsPanel({ language, parcel, diagnosis }: FieldSensorsPanelProps) {
  const now = new Date();
  const month = diagnosis?.monthly?.[now.getMonth()] ?? null;
  const [extra, setExtra] = useState<SimDevice[]>([]);
  const [pairOpen, setPairOpen] = useState(false);
  const [protocol, setProtocol] = useState<SimDevice['protocol']>('LoRaWAN');
  const [devEui, setDevEui] = useState('');

  const devices = useMemo(() => (parcel ? [...simulatedDevices(parcel), ...extra] : []), [parcel, extra]);
  const readings = useMemo(
    () => (parcel && month ? simulatedReadings(parcel, month, now.getHours()) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [parcel, month],
  );

  if (!parcel || !month || !readings) {
    return (
      <p className="rounded-lg border border-border bg-surface-2 p-3 text-xs text-muted">
        {tr(language, 'Selecciona una parcela con diagnóstico para ver la demostración de sensores.', 'Select a field with a diagnosis to see the sensor demo.')}
      </p>
    );
  }

  const last = (s: SimSeries) => s.values[s.values.length - 1];
  const soilNow = last(readings.soilTop);
  const tempMin = Math.min(...readings.airTemp.values);
  const tempMax = Math.max(...readings.airTemp.values);
  const rain24 = last(readings.rainCum);
  const rows: Array<{ label: string; nasa: string; sensor: string; delta: string }> = [
    {
      label: tr(language, 'Humedad del suelo superficial', 'Topsoil wetness'),
      nasa: `${readings.nasa.soilTopPct}%`,
      sensor: `${soilNow.toFixed(0)}%`,
      delta: `${soilNow - readings.nasa.soilTopPct > 0 ? '+' : ''}${(soilNow - readings.nasa.soilTopPct).toFixed(0)} pts`,
    },
    {
      label: tr(language, 'Temperatura mín / máx', 'Temperature min / max'),
      nasa: `${readings.nasa.tMin.toFixed(1)} / ${readings.nasa.tMax.toFixed(1)} °C`,
      sensor: `${tempMin.toFixed(1)} / ${tempMax.toFixed(1)} °C`,
      delta: `${(tempMin - readings.nasa.tMin).toFixed(1)} / ${(tempMax - readings.nasa.tMax).toFixed(1)} °C`,
    },
    {
      label: tr(language, 'Lluvia del día', 'Rain per day'),
      nasa: `${readings.nasa.rainDayMm.toFixed(1)} mm`,
      sensor: `${rain24.toFixed(1)} mm`,
      delta: `${(rain24 - readings.nasa.rainDayMm).toFixed(1)} mm`,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Devices */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-fg">{tr(language, 'Dispositivos', 'Devices')}</h3>
          <button type="button" onClick={() => setPairOpen(true)} className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-2 px-2.5 py-1.5 text-xs font-semibold text-fg hover:border-border-strong cursor-pointer">
            <Plus className="h-3.5 w-3.5" />
            {tr(language, 'Conectar dispositivo', 'Connect device')}
          </button>
        </div>
        <ul className="space-y-1.5">
          {devices.map((d) => {
            const meta = KIND_META[d.kind];
            const Icon = meta.icon;
            return (
              <li key={d.id} className="flex items-center gap-2.5 rounded-lg border border-border bg-surface-2 px-3 py-2 text-xs">
                <Icon className="h-4 w-4 shrink-0 text-accent" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-fg">{tr(language, meta.es, meta.en)}</span>
                  <span className="font-mono text-[11px] text-muted">{d.id} · {d.protocol}</span>
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-fg-2 tabular-nums" title={tr(language, 'Batería (simulada)', 'Battery (simulated)')}>
                  <BatteryMedium className="h-3.5 w-3.5" />{d.batteryPct}%
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-fg-2 tabular-nums">
                  <Radio className="h-3.5 w-3.5 text-accent" />
                  {tr(language, `hace ${d.lastSeenMin} min`, `${d.lastSeenMin} min ago`)}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      {/* 24 h readings vs NASA regional reference */}
      <div className="@container">
        <div className="grid grid-cols-1 gap-3 @xl:grid-cols-3">
          <div className="rounded-lg border border-border bg-surface-2 p-3">
            <p className="mb-1 text-xs font-semibold text-fg">{tr(language, 'Humedad del suelo 10 cm (% saturación)', 'Soil wetness 10 cm (% saturation)')}</p>
            <Sparkline series={readings.soilTop} unit="%" language={language} refs={[{ value: readings.nasa.soilTopPct, label: 'NASA' }]} />
          </div>
          <div className="rounded-lg border border-border bg-surface-2 p-3">
            <p className="mb-1 text-xs font-semibold text-fg">{tr(language, 'Temperatura del aire (°C)', 'Air temperature (°C)')}</p>
            <Sparkline series={readings.airTemp} unit="°C" language={language} refs={[{ value: readings.nasa.tMax, label: tr(language, 'NASA máx', 'NASA max') }, { value: readings.nasa.tMin, label: tr(language, 'NASA mín', 'NASA min') }]} />
          </div>
          <div className="rounded-lg border border-border bg-surface-2 p-3">
            <p className="mb-1 text-xs font-semibold text-fg">{tr(language, 'Lluvia acumulada 24 h (mm)', 'Rain, 24 h total (mm)')}</p>
            <Sparkline series={readings.rainCum} unit="mm" language={language} refs={[{ value: readings.nasa.rainDayMm, label: tr(language, 'NASA/día', 'NASA/day') }]} />
          </div>
        </div>
        <p className="mt-1.5 text-[11px] text-muted">
          {tr(language, 'Línea: sensor simulado. Discontinua: valor típico NASA POWER para este mes en la celda de ~50 km.', 'Line: simulated sensor. Dashed: typical NASA POWER value for this month in the ~50 km cell.')}
        </p>
      </div>

      {/* What real sensors would add */}
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full min-w-[420px] text-left text-xs">
          <thead className="bg-surface-2 text-fg">
            <tr>
              <th className="px-3 py-2 font-semibold">{tr(language, 'Variable', 'Variable')}</th>
              <th className="px-3 py-2 font-semibold">{tr(language, 'NASA (regional, mes)', 'NASA (regional, month)')}</th>
              <th className="px-3 py-2 font-semibold">{tr(language, 'Sensor (simulado, 24 h)', 'Sensor (simulated, 24 h)')}</th>
              <th className="px-3 py-2 font-semibold">{tr(language, 'Diferencia', 'Difference')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border bg-surface font-mono tabular-nums text-fg-2">
            {rows.map((r) => (
              <tr key={r.label}>
                <td className="px-3 py-2 font-sans text-fg">{r.label}</td>
                <td className="px-3 py-2">{r.nasa}</td>
                <td className="px-3 py-2">{r.sensor}</td>
                <td className="px-3 py-2">{r.delta}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-fg-2">
        <li>{tr(language, 'Con sensores reales, una diferencia que se repite semana a semana permite calibrar los datos NASA a tu parcela (por ejemplo, tu suelo retiene más agua que el promedio de la zona).', 'With real sensors, a difference that repeats week after week lets us calibrate NASA data to your field (e.g. your soil holds more water than the area average).')}</li>
        <li>{tr(language, 'La lluvia de tormenta y las heladas en hondonadas son muy locales: un pluviómetro y un termómetro en la parcela las detectan; la celda NASA no.', 'Storm rain and frost in hollows are very local: a gauge and thermometer on the field catch them; the NASA cell cannot.')}</li>
        <li>{tr(language, 'La integración real (LoRaWAN / MQTT) no está construida: esta pantalla es una demostración.', 'The real integration (LoRaWAN / MQTT) is not built: this screen is a demonstration.')}</li>
      </ul>

      {/* Simulated pairing */}
      <Dialog.Root open={pairOpen} onOpenChange={setPairOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[2000] bg-bg/70" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-[2001] w-[min(420px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 space-y-3 rounded-xl border border-border bg-surface p-5 text-fg shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <Dialog.Title className="text-base font-bold">{tr(language, 'Conectar dispositivo', 'Connect device')}</Dialog.Title>
              <Dialog.Close className="rounded p-1 text-muted hover:text-fg cursor-pointer" aria-label={tr(language, 'Cerrar', 'Close')}><X className="h-4 w-4" /></Dialog.Close>
            </div>
            <Dialog.Description className="text-xs text-warn">
              {tr(language, 'Simulación: no se conecta ningún equipo real.', 'Simulation: no real device is connected.')}
            </Dialog.Description>
            <label className="block text-xs text-fg-2">
              {tr(language, 'Protocolo', 'Protocol')}
              <select value={protocol} onChange={(e) => setProtocol(e.target.value as SimDevice['protocol'])} className="mt-1 w-full rounded-md border border-border bg-surface-2 p-2 text-sm text-fg">
                <option>LoRaWAN</option>
                <option>MQTT</option>
                <option>NB-IoT</option>
              </select>
            </label>
            <label className="block text-xs text-fg-2">
              {tr(language, 'Identificador del equipo (DevEUI)', 'Device identifier (DevEUI)')}
              <input value={devEui} onChange={(e) => setDevEui(e.target.value.toUpperCase().slice(0, 16))} placeholder="70B3D57ED0000000" className="mt-1 w-full rounded-md border border-border bg-surface-2 p-2 font-mono text-sm text-fg placeholder:text-subtle" />
            </label>
            <div className="flex justify-end gap-2">
              <Dialog.Close className="rounded-md px-3 py-2 text-sm text-fg-2 cursor-pointer">{tr(language, 'Cancelar', 'Cancel')}</Dialog.Close>
              <button
                type="button"
                disabled={devEui.length < 4}
                onClick={() => {
                  setExtra((prev) => [...prev, { id: devEui, kind: 'soil', protocol, batteryPct: 100, lastSeenMin: 0 }]);
                  setDevEui('');
                  setPairOpen(false);
                }}
                className="rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-fg hover:bg-primary-hover disabled:opacity-50 cursor-pointer"
              >
                {tr(language, 'Simular vinculación', 'Simulate pairing')}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
