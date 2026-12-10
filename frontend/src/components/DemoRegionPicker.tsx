import * as Dialog from '@radix-ui/react-dialog';
import { Globe2, Loader2, X } from 'lucide-react';
import { tr } from '../i18n';
import type { DemoRegion, Language } from '../types';

interface RegionCard {
  id: DemoRegion;
  continent: [string, string];
  place: [string, string];
  crop: [string, string];
  focus: [string, string];
}

/** Mirrors backend onboarding.DEMO_REGIONS (one farming landscape per continent). */
const REGIONS: RegionCard[] = [
  {
    id: 'andes',
    continent: ['Sudamérica', 'South America'],
    place: ['Valle del Mantaro y Piura, Perú', 'Mantaro Valley & Piura, Peru'],
    crop: ['Papa de altura (secano) + arroz con riego', 'Highland potato (rainfed) + irrigated rice'],
    focus: ['Heladas, meses secos y suelo en laderas', 'Frost, dry months and hillside soils'],
  },
  {
    id: 'great_plains',
    continent: ['Norteamérica', 'North America'],
    place: ['Kansas, EE.UU. (Grandes Llanuras)', 'Kansas, USA (Great Plains)'],
    crop: ['Trigo de invierno (secano)', 'Winter wheat (rainfed)'],
    focus: ['Sequías y olas de calor', 'Droughts and heat waves'],
  },
  {
    id: 'mediterranean',
    continent: ['Europa', 'Europe'],
    place: ['Campiña de Sevilla, España', 'Seville countryside, Spain'],
    crop: ['Trigo (secano mediterráneo)', 'Wheat (Mediterranean rainfed)'],
    focus: ['Verano seco y suelo arcilloso', 'Dry summer and clay soils'],
  },
  {
    id: 'east_africa',
    continent: ['África', 'Africa'],
    place: ['Kitale, Kenia (cinturón maicero)', 'Kitale, Kenya (maize belt)'],
    crop: ['Maíz de pequeños productores', 'Smallholder maize'],
    focus: ['Lluvias bimodales y plagas', 'Two rainy seasons and pests'],
  },
  {
    id: 'south_asia',
    continent: ['Asia', 'Asia'],
    place: ['Punjab, India', 'Punjab, India'],
    crop: ['Arroz con riego (monzón)', 'Irrigated monsoon rice'],
    focus: ['Demanda de agua y calor extremo', 'Water demand and extreme heat'],
  },
  {
    id: 'australia',
    continent: ['Oceanía', 'Oceania'],
    place: ['Darling Downs, Australia', 'Darling Downs, Australia'],
    crop: ['Trigo con ganado (secano)', 'Wheat with livestock (rainfed)'],
    focus: ['Variabilidad de lluvia y forraje', 'Rainfall variability and forage'],
  },
];

interface DemoRegionPickerProps {
  language: Language;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPick: (region: DemoRegion) => void;
  loading: boolean;
}

/** “Where in the world?” — pick a demo farm on any continent (NASA data is global). */
export function DemoRegionPicker({ language, open, onOpenChange, onPick, loading }: DemoRegionPickerProps) {
  const pick = (pair: [string, string]) => tr(language, pair[0], pair[1]);
  return (
    <Dialog.Root open={open} onOpenChange={(v) => !loading && onOpenChange(v)}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[2000] bg-bg/70" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[2001] max-h-[88vh] w-[min(760px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-border bg-surface p-5 text-fg shadow-xl">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2">
              <Globe2 className="h-5 w-5 text-accent" />
              <Dialog.Title className="text-base font-bold">{tr(language, 'Elige dónde ver la demo', 'Choose where to see the demo')}</Dialog.Title>
            </div>
            <Dialog.Close disabled={loading} className="rounded p-1 text-muted hover:text-fg cursor-pointer disabled:opacity-50" aria-label={tr(language, 'Cerrar', 'Close')}>
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="mt-1 text-xs text-muted">
            {tr(
              language,
              'Los datos de NASA cubren todo el planeta. Cada demo crea una parcela de ejemplo sobre un campo real cultivado; sus cultivos y prácticas son ilustrativos.',
              'NASA data covers the whole planet. Each demo creates a sample field over a real cultivated field; its crops and practices are illustrative.',
            )}
          </Dialog.Description>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {REGIONS.map((r) => (
              <button
                key={r.id}
                type="button"
                disabled={loading}
                onClick={() => onPick(r.id)}
                className="group flex flex-col gap-1 rounded-lg border border-border bg-surface-2 p-3.5 text-left transition-colors hover:border-primary/50 hover:bg-surface-3 disabled:opacity-60 cursor-pointer"
              >
                <span className="text-[11px] font-semibold uppercase tracking-wide text-accent">{pick(r.continent)}</span>
                <span className="text-sm font-bold text-fg">{pick(r.place)}</span>
                <span className="text-xs text-fg-2">{pick(r.crop)}</span>
                <span className="text-[11px] text-muted">{pick(r.focus)}</span>
              </button>
            ))}
          </div>
          {loading && (
            <p role="status" className="mt-3 inline-flex items-center gap-2 text-xs text-muted">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {tr(language, 'Preparando la parcela de ejemplo…', 'Preparing the sample field…')}
            </p>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
