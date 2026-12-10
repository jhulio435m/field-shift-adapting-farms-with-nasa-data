import * as Dialog from '@radix-ui/react-dialog';
import { BookOpen, X } from 'lucide-react';
import { tr } from '../i18n';
import type { Language } from '../types';

interface Term {
  es: [string, string];
  en: [string, string];
}

/** Plain-language meaning of every indicator the app shows (term, explanation). */
const TERMS: Term[] = [
  {
    es: ['Evapotranspiración de referencia (ET₀)', 'Cuánta agua pide el clima: la que evaporaría y “transpiraría” un pasto de referencia bien regado. Se calcula con el método estándar FAO-56 Penman-Monteith usando temperatura, humedad, viento y radiación de NASA POWER. La demanda de cada cultivo es Kc × ET₀ (Kc depende del cultivo y su etapa).'],
    en: ['Reference evapotranspiration (ET₀)', 'How much water the climate demands: what a well-watered reference grass would evaporate and “breathe out”. Computed with the standard FAO-56 Penman-Monteith method from NASA POWER temperature, humidity, wind and radiation. Each crop needs Kc × ET₀ (Kc depends on crop and stage).'],
  },
  {
    es: ['Balance hídrico climático', 'Lluvia menos ET₀. Negativo = la lluvia no cubre la demanda de un cultivo de referencia; el cultivo depende de la reserva del suelo o del riego. Es un indicador del clima, no una medición de tu suelo.'],
    en: ['Climatic water balance', 'Rain minus ET₀. Negative = rain does not cover a reference crop’s demand; the crop relies on soil reserves or irrigation. A climate indicator, not a measurement of your soil.'],
  },
  {
    es: ['Humedad del suelo (índice 0–100)', 'NASA POWER GWETTOP (primeros 5 cm) y GWETROOT (~1 m, raíces). 0 = totalmente seco, 100 = saturado. Viene del reanálisis MERRA-2, un modelo que combina observaciones; no es una medición en tu parcela.'],
    en: ['Soil wetness (0–100 index)', 'NASA POWER GWETTOP (top 5 cm) and GWETROOT (~1 m, root zone). 0 = bone dry, 100 = saturated. It comes from the MERRA-2 reanalysis, a model that blends observations — not a measurement in your field.'],
  },
  {
    es: ['Anomalía', 'Diferencia entre lo que pasa ahora y lo “normal” (promedio 2005–2024 para las mismas fechas). +40 % de lluvia = llovió 40 % más que lo habitual.'],
    en: ['Anomaly', 'Difference between now and “normal” (2005–2024 average for the same dates). +40 % rain = 40 % more rain than usual.'],
  },
  {
    es: ['NDVI', 'Índice de verdor medido por satélite (Sentinel-2) de −1 a 1. Más alto = más hoja verde y viva; cerca de 0,1–0,2 = suelo desnudo o cultivo estresado.'],
    en: ['NDVI', 'Satellite greenness index (Sentinel-2) from −1 to 1. Higher = more green, living leaves; around 0.1–0.2 = bare soil or stressed crop.'],
  },
  {
    es: ['Riesgo de helada', 'Mes con temperatura mínima promedio ≤ 2 °C (puede helar). “Días de helada” cuenta los días con mínima < 0 °C.'],
    en: ['Frost risk', 'Month whose average minimum is ≤ 2 °C (frost possible). “Frost days” counts days with a minimum below 0 °C.'],
  },
  {
    es: ['Lluvia intensa y ola de calor', 'Índices estándar de extremos (ETCCDI): días con ≥ 20 mm de lluvia (erosionan suelo desnudo) y días dentro de rachas de ≥ 3 días más calurosos que el 90 % de los días de ese mes.'],
    en: ['Heavy rain and heat wave', 'Standard extreme indices (ETCCDI): days with ≥ 20 mm of rain (they erode bare soil) and days inside runs of ≥ 3 days hotter than 90 % of that month’s days.'],
  },
  {
    es: ['Probabilidad histórica', 'En cuántos de los últimos 20 años (2005–2024, NASA POWER diario) ese mes tuvo el evento: «70 %» de helada en julio = 14 de 20 años. Es frecuencia observada, no un pronóstico del próximo año.'],
    en: ['Historical probability', 'In how many of the last 20 years (2005–2024, NASA POWER daily) that month had the event: “70%” frost in July = 14 of 20 years. Observed frequency, not a forecast for next year.'],
  },
  {
    es: ['Proyección 2041–2060', 'Cambio de temperatura y lluvia entre 1995–2014 y 2041–2060 según 3 modelos climáticos de NASA NEX-GDDP-CMIP6 (escenario intermedio SSP2-4.5), sumado al clima NASA POWER de tu parcela. Muestra una tendencia posible y el rango entre modelos; no predice un año concreto.'],
    en: ['2041–2060 projection', 'Temperature and rain change between 1995–2014 and 2041–2060 from 3 NASA NEX-GDDP-CMIP6 climate models (intermediate SSP2-4.5 scenario), added to your parcel’s NASA POWER climate. Shows a possible trend and the spread between models; it does not predict any given year.'],
  },
  {
    es: ['Pendiente y erosión', 'Inclinación del terreno (modelo de elevación Copernicus DEM). A mayor pendiente, más se lava el suelo cuando llueve fuerte y queda descubierto.'],
    en: ['Slope and erosion', 'Terrain steepness (Copernicus DEM elevation model). The steeper, the more soil washes off in heavy rain when it is left bare.'],
  },
];

/** Provenance classes: every indicator in the app belongs to exactly one. */
const DATA_KINDS: Term[] = [
  {
    es: ['Modelo / reanálisis regional (NASA POWER, ~50 km)', 'Lluvia, temperaturas, humedad del suelo (índice 0–1), viento, radiación. Promedia una celda grande: describe tu zona, no tu chacra exacta.'],
    en: ['Regional model / reanalysis (NASA POWER, ~50 km)', 'Rain, temperatures, soil wetness (0–1 index), wind, radiation. Averages a large cell: describes your area, not your exact field.'],
  },
  {
    es: ['Observación satelital', 'Verdor NDVI de Sentinel-2 (10 m, con fecha), relieve SRTM / Copernicus DEM (~30–90 m) y las capas NASA GIBS del mapa, cada una con su fecha.'],
    en: ['Satellite observation', 'Sentinel-2 NDVI greenness (10 m, dated), SRTM / Copernicus DEM terrain (~30–90 m) and the map’s NASA GIBS layers, each with its date.'],
  },
  {
    es: ['Indicador calculado por YACHA', 'ET₀ (FAO-56), balance hídrico, meses secos / helada / calor, extremos y anomalías, índice orientativo de rotación. Fórmulas documentadas a partir de los datos anteriores; los umbrales requieren revisión agronómica.'],
    en: ['Indicator computed by YACHA', 'ET₀ (FAO-56), water balance, dry / frost / heat months, extremes and anomalies, orientative rotation index. Documented formulas on the data above; thresholds need agronomic review.'],
  },
  {
    es: ['Observación de campo', 'Todavía ninguna conectada. Lo que tú indicas (cultivo, riego, textura del suelo, prioridad) se usa tal cual; faltan análisis de suelo, pluviómetro y registros de cosecha. La pestaña «Sensores (demo)» es una simulación.'],
    en: ['Field observation', 'None connected yet. What you enter (crop, irrigation, soil texture, priority) is used as given; soil tests, rain gauge and harvest records are missing. The “Sensors (demo)” tab is a simulation.'],
  },
];

/**
 * “What do these data mean?” — glossary, satellite vs ground explanation and the limits of the analysis.
 * The tool supports, never replaces, the farmer’s and the local agronomist’s judgment.
 */
export function DataGlossary({ language }: { language: Language }) {
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface-2 px-2.5 py-1.5 text-xs font-semibold text-fg-2 transition-colors hover:border-border-strong hover:text-fg cursor-pointer"
        >
          <BookOpen className="h-3.5 w-3.5" />
          {tr(language, '¿Qué significan estos datos?', 'What do these data mean?')}
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[2000] bg-bg/70" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-[2001] max-h-[85vh] w-[min(640px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-border bg-surface p-5 text-fg shadow-xl">
          <div className="flex items-start justify-between gap-3">
            <Dialog.Title className="text-base font-bold">{tr(language, 'Cómo leer los datos', 'How to read the data')}</Dialog.Title>
            <Dialog.Close className="rounded p-1 text-muted hover:text-fg cursor-pointer" aria-label={tr(language, 'Cerrar', 'Close')}>
              <X className="h-4 w-4" />
            </Dialog.Close>
          </div>
          <Dialog.Description className="mt-1 text-xs text-muted">
            {tr(language, 'Términos usados en el diagnóstico, de dónde vienen y qué tan finos son.', 'Terms used in the diagnosis, where they come from and how fine-grained they are.')}
          </Dialog.Description>

          <dl className="mt-4 space-y-3">
            {TERMS.map((t) => {
              const [term, text] = [tr(language, t.es[0], t.en[0]), tr(language, t.es[1], t.en[1])];
              return (
                <div key={t.es[0]} className="rounded-lg border border-border bg-surface-2 p-3">
                  <dt className="text-sm font-semibold text-fg">{term}</dt>
                  <dd className="mt-1 text-xs leading-relaxed text-fg-2">{text}</dd>
                </div>
              );
            })}
          </dl>

          <section className="mt-5 space-y-2">
            <h3 className="text-sm font-bold text-fg">{tr(language, 'Qué tipo de dato es cada número', 'What kind of data each number is')}</h3>
            <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {DATA_KINDS.map((k) => (
                <div key={k.es[0]} className="rounded-lg border border-border bg-surface-2 p-3">
                  <dt className="text-xs font-semibold text-fg">{tr(language, k.es[0], k.en[0])}</dt>
                  <dd className="mt-1 text-[11px] leading-relaxed text-fg-2">{tr(language, k.es[1], k.en[1])}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="mt-5 space-y-2">
            <h3 className="text-sm font-bold text-fg">{tr(language, 'Satélite vs. estación en el campo', 'Satellite vs ground station')}</h3>
            <p className="text-xs leading-relaxed text-fg-2">
              {tr(
                language,
                'Los satélites y los modelos de NASA ven todo el planeta cada día y con décadas de historia, pero promedian un área grande: NASA POWER usa celdas de ~50 × 60 km, Sentinel-2 ve 10 m, el relieve tiene ~90 m. Una estación o un pluviómetro en tu chacra mide un solo punto, pero con mucha precisión. Lo ideal es combinar ambos: el satélite da el patrón y la tendencia; tu medición local corrige el valor exacto (por ejemplo, heladas en hondonadas o lluvias de tormenta muy localizadas).',
                'NASA satellites and models see the whole planet every day with decades of history, but they average a large area: NASA POWER uses ~50 × 60 km cells, Sentinel-2 sees 10 m, terrain is ~90 m. A station or rain gauge on your farm measures a single point, but very precisely. Combining both is best: the satellite gives the pattern and the trend; your local measurement corrects the exact value (e.g. frost in hollows or very local storm rain).',
              )}
            </p>
          </section>

          <section className="mt-4 space-y-2">
            <h3 className="text-sm font-bold text-fg">{tr(language, 'Límites e incertidumbre', 'Limits and uncertainty')}</h3>
            <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-fg-2">
              <li>{tr(language, 'El clima es un promedio histórico (30 años) y los extremos son de 2005–2024: describen lo habitual, no pronostican un año concreto.', 'Climate is a 30-year average and extremes cover 2005–2024: they describe what is usual, not a forecast for a given year.')}</li>
              <li>{tr(language, 'El puntaje de cada rotación es una regla transparente (mismas fórmulas para todas, incluida tu rotación actual), no una predicción de rendimiento.', 'Each rotation score is a transparent rule (same formula for all, including your current rotation), not a yield prediction.')}</li>
              <li>{tr(language, 'Faltan datos que solo tú o un agrónomo local conocen: análisis de suelo, plagas presentes, semilla disponible, precios y compradores.', 'Some data only you or a local agronomist know: soil test, pests present, seed availability, prices and buyers.')}</li>
              <li>{tr(language, 'La herramienta apoya tu decisión; no la reemplaza.', 'The tool supports your decision; it does not replace it.')}</li>
            </ul>
          </section>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
