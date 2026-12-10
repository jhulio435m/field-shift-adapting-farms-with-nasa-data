import type { ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Link } from 'react-router';
import {
  ArrowRight, Box, CalendarRange, CloudSun, Database, Languages, Map as MapIcon, MessageCircle, Scale,
  ShieldCheck, Sprout, Trophy, Users,
} from 'lucide-react';
import { tr } from '../i18n';
import { LANGUAGES } from '../localization';
import { KUSI_WHATSAPP_URL } from '../lib/kusiLinks';
import type { Language } from '../types';

const CONTACT = ((import.meta.env.VITE_CONTACT_EMAIL as string | undefined) || (import.meta.env.VITE_PRIVACY_CONTACT as string | undefined) || '').trim();

function Reveal({ children, className = '' }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: reduce ? 0 : 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-80px' }}
      transition={{ duration: reduce ? 0 : 0.45, ease: 'easeOut' }}
    >
      {children}
    </motion.div>
  );
}

function Shot({ src, alt, caption }: { src: string; alt: string; caption?: string }) {
  return (
    <figure className="overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl shadow-bg">
      <div className="flex items-center gap-1.5 border-b border-border bg-surface-2 px-3 py-2" aria-hidden="true">
        <span className="h-2.5 w-2.5 rounded-full bg-surface-3" />
        <span className="h-2.5 w-2.5 rounded-full bg-surface-3" />
        <span className="h-2.5 w-2.5 rounded-full bg-surface-3" />
      </div>
      <img src={src} alt={alt} width={1372} height={747} loading="lazy" decoding="async" className="block h-auto w-full" />
      {caption && <figcaption className="border-t border-border px-4 py-2 text-[11px] text-subtle">{caption}</figcaption>}
    </figure>
  );
}

function SectionTitle({ eyebrow, title, lead }: { eyebrow: string; title: string; lead?: string }) {
  return (
    <div className="max-w-2xl space-y-3">
      <p className="text-xs font-bold uppercase tracking-[.18em] text-accent">{eyebrow}</p>
      <h2 className="text-3xl font-bold tracking-tight text-fg sm:text-4xl">{title}</h2>
      {lead && <p className="text-base leading-relaxed text-muted">{lead}</p>}
    </div>
  );
}

/** Public home page for signed-out visitors: what YACHA is, how it works, honest data provenance, sign-up. */
export function Landing({ language, setLanguage }: { language: Language; setLanguage: (language: Language) => void }) {
  const t = (es: string, en: string) => tr(language, es, en);

  const steps = [
    { icon: MapIcon, title: t('Dibuja tu parcela', 'Draw your field'), body: t('Marca el contorno en el mapa satelital o usa tu ubicación. Indica cultivo, fecha de siembra, riego y suelo.', 'Outline it on the satellite map or use your location. Add crop, planting date, irrigation and soil.') },
    { icon: CloudSun, title: t('YACHA lee el clima con NASA', 'YACHA reads the climate with NASA'), body: t('Cruza 20 años de clima de NASA POWER con el relieve y el pronóstico: meses secos, heladas, calor y lluvias fuertes.', 'It combines 20 years of NASA POWER climate with terrain and forecast: dry months, frost, heat and heavy rain.') },
    { icon: Scale, title: t('Compara y decide', 'Compare and decide'), body: t('Ve tu rotación actual frente a dos alternativas, con su evidencia y lo que falta revisar en campo. Tú eliges.', 'See your current rotation next to two alternatives, with evidence and what still needs field review. You choose.') },
  ];

  const features = [
    { icon: Scale, title: t('Comparador de rotaciones', 'Rotation comparison'), body: t('Tu rotación frente a dos alternativas según tu prioridad: agua, suelo, plagas o forraje.', 'Your rotation against two alternatives for your priority: water, soil, pests or forage.') },
    { icon: CalendarRange, title: t('Calendario de 12 meses', '12-month calendar'), body: t('Qué meses queda el suelo desnudo y cuándo aprieta la sequía o la helada.', 'Which months leave the soil bare and when drought or frost hits.') },
    { icon: CloudSun, title: t('Escenarios hacia 2050', 'Scenarios toward 2050'), body: t('Proyecciones NASA NEX-GDDP-CMIP6 para ver cómo cambia la decisión con otro clima.', 'NASA NEX-GDDP-CMIP6 projections to see how the decision changes in another climate.') },
    { icon: Box, title: t('Gemelo 3D de la parcela', '3D field twin'), body: t('Relieve real, cultivo por etapas y lluvia o helada de cada mes para entenderlo de un vistazo.', 'Real terrain, crop by stage and each month’s rain or frost, understood at a glance.') },
    { icon: MessageCircle, title: t('YachaBot por WhatsApp', 'YachaBot on WhatsApp'), body: t('Pregunta por tu parcela en palabras simples, por texto o nota de voz.', 'Ask about your field in plain words, by text or voice note.') },
    { icon: Languages, title: t('En tu idioma', 'In your language'), body: t('Español, inglés, portugués y más; quechua en revisión. Modo agricultor y modo técnico.', 'Spanish, English, Portuguese and more; Quechua under review. Farmer mode and technical mode.') },
  ];

  const sources = [
    ['NASA POWER', t('Clima histórico 2005–2024, humedad del suelo, radiación', 'Historical climate 2005–2024, soil wetness, radiation')],
    ['NASA NEX-GDDP-CMIP6', t('Proyecciones climáticas 2041–2060', 'Climate projections 2041–2060')],
    ['NASA GIBS · Sentinel-2', t('Imágenes satelitales y NDVI con fecha', 'Dated satellite imagery and NDVI')],
    ['Copernicus DEM · ECMWF · FAO', t('Relieve, pronóstico a 7 días y ciclos de cultivo', 'Terrain, 7-day forecast and crop cycles')],
  ];

  return (
    <div className="h-dvh overflow-y-auto scroll-smooth bg-bg text-fg">
      <header className="sticky top-0 z-50 border-b border-border/60 bg-bg/85 backdrop-blur">
        <nav className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5" aria-label={t('Principal', 'Main')}>
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-fg"><Sprout className="h-4 w-4" /></span>
            <span className="font-bold tracking-tight">YACHA</span>
          </Link>
          <div className="hidden items-center gap-5 text-sm text-muted md:flex">
            <a href="#como-funciona" className="hover:text-fg">{t('Cómo funciona', 'How it works')}</a>
            <a href="#incluye" className="hover:text-fg">{t('Qué incluye', 'Features')}</a>
            <a href="#datos" className="hover:text-fg">{t('Datos', 'Data')}</a>
            <a href="#para-quien" className="hover:text-fg">{t('Para quién', 'Who it’s for')}</a>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <select
              aria-label={t('Idioma', 'Language')}
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
              className="hidden h-9 w-28 rounded-md border border-border bg-surface px-1.5 text-xs text-fg sm:block"
            >
              {LANGUAGES.map((item) => <option key={item.code} value={item.code} lang={item.code}>{item.name}</option>)}
            </select>
            <Link to="/entrar" className="inline-flex h-9 items-center rounded-lg px-3 text-sm font-semibold text-fg-2 hover:bg-surface-2">{t('Entrar', 'Sign in')}</Link>
            <Link to="/registro" className="inline-flex h-9 items-center rounded-lg bg-primary px-3.5 text-sm font-semibold text-primary-fg hover:bg-primary-hover">{t('Crear cuenta', 'Sign up')}</Link>
          </div>
        </nav>
      </header>

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div aria-hidden="true" className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[900px] -translate-x-1/2 rounded-full bg-primary/10 blur-3xl" />
          <div className="relative mx-auto grid max-w-6xl gap-12 px-5 pb-20 pt-16 lg:grid-cols-[1fr_1.15fr] lg:items-center lg:pt-24">
            <Reveal className="space-y-7">
              <p className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-accent-soft px-3 py-1 text-xs font-semibold text-accent">
                <Trophy className="h-3.5 w-3.5" />
                {t('Finalista · Impact Startup Competition ISC UNCP 2026', 'Finalist · ISC UNCP Impact Startup Competition 2026')}
              </p>
              <h1 className="text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl lg:text-6xl">
                {t('Decide qué sembrar con ', 'Decide what to plant with ')}
                <span className="text-accent">{t('20 años de datos de la NASA', '20 years of NASA data')}</span>.
              </h1>
              <p className="max-w-xl text-lg leading-relaxed text-muted">
                {t(
                  'YACHA lee el clima de tu parcela y te muestra, en palabras claras, qué rotación cuida mejor tu agua y tu suelo. La tecnología se adapta al agricultor; la decisión sigue siendo tuya.',
                  'YACHA reads your field’s climate and shows, in plain words, which rotation best protects your water and soil. Technology adapts to the farmer; the decision stays yours.',
                )}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Link to="/registro" className="inline-flex h-12 items-center gap-2 rounded-xl bg-primary px-6 text-base font-semibold text-primary-fg transition hover:bg-primary-hover">
                  {t('Crear mi cuenta', 'Create my account')} <ArrowRight className="h-4 w-4" />
                </Link>
                <Link to="/entrar" className="inline-flex h-12 items-center rounded-xl border border-border bg-surface px-5 text-base font-semibold text-fg hover:bg-surface-2">
                  {t('Ya tengo cuenta', 'I have an account')}
                </Link>
              </div>
              <p className="text-xs text-subtle">{t('Funciona en cualquier lugar del mundo · en el navegador, sin instalar nada', 'Works anywhere in the world · in the browser, nothing to install')}</p>
            </Reveal>
            <Reveal>
              <Shot
                src="/landing/gemelo-3d.webp"
                alt={t('Gemelo 3D de una parcela de papa en el valle del Mantaro con lluvia simulada', '3D twin of a potato field in the Mantaro valley with simulated rain')}
                caption={t('Lote de papa en el valle del Mantaro, Junín · captura real del producto', 'Potato field in the Mantaro valley, Peru · real product screenshot')}
              />
            </Reveal>
          </div>
        </section>

        {/* Problem */}
        <section className="border-y border-border bg-surface">
          <div className="mx-auto grid max-w-6xl gap-8 px-5 py-16 md:grid-cols-3">
            {[
              [t('El clima ya no avisa', 'The climate no longer warns'), t('Las sequías, heladas y lluvias fuertes cambian de fecha. Muchas veces el daño se ve cuando ya es tarde.', 'Droughts, frost and heavy rain shift in time. Damage is often seen when it is already too late.')],
              [t('Sembrar lo mismo cansa la tierra', 'Planting the same tires the soil'), t('El monocultivo deja el suelo desnudo meses enteros: se erosiona, pierde humedad y acumula plagas.', 'Monocropping leaves soil bare for months: it erodes, dries out and builds up pests.')],
              [t('Cambiar da miedo', 'Change feels risky'), t('Probar otro cultivo arriesga agua, maquinaria y comprador. Hace falta evidencia clara antes de decidir.', 'A new crop risks water, machinery and buyers. Farmers need clear evidence before deciding.')],
            ].map(([title, body]) => (
              <Reveal key={title} className="space-y-2">
                <h3 className="text-lg font-bold">{title}</h3>
                <p className="text-sm leading-relaxed text-muted">{body}</p>
              </Reveal>
            ))}
          </div>
        </section>

        {/* How it works */}
        <section id="como-funciona" className="mx-auto max-w-6xl scroll-mt-20 space-y-12 px-5 py-24">
          <Reveal><SectionTitle eyebrow={t('Cómo funciona', 'How it works')} title={t('De tu parcela a una decisión en tres pasos', 'From your field to a decision in three steps')} /></Reveal>
          <div className="grid gap-10 lg:grid-cols-[1fr_1.2fr] lg:items-center">
            <ol className="space-y-8">
              {steps.map((step, i) => (
                <Reveal key={step.title}>
                  <li className="flex gap-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/30 bg-accent-soft text-sm font-bold text-accent">{i + 1}</span>
                    <div className="space-y-1">
                      <h3 className="flex items-center gap-2 text-base font-bold"><step.icon className="h-4 w-4 text-accent" />{step.title}</h3>
                      <p className="text-sm leading-relaxed text-muted">{step.body}</p>
                    </div>
                  </li>
                </Reveal>
              ))}
            </ol>
            <Reveal>
              <Shot src="/landing/mapa-parcela.webp" alt={t('Mapa con la parcela marcada y resumen climático de NASA', 'Map with the field marked and a NASA climate summary')} caption={t('Resumen NASA POWER en vivo sobre el mapa', 'Live NASA POWER summary on the map')} />
            </Reveal>
          </div>
        </section>

        {/* Features */}
        <section id="incluye" className="scroll-mt-20 border-t border-border bg-surface">
          <div className="mx-auto max-w-6xl space-y-12 px-5 py-24">
            <Reveal><SectionTitle eyebrow={t('Qué incluye', 'Features')} title={t('Evidencia que se entiende', 'Evidence you can understand')} lead={t('Cada opción muestra el índice, por qué sube o baja, sus beneficios y lo que todavía hay que validar en campo.', 'Each option shows its index, why it goes up or down, its benefits and what still needs field validation.')} /></Reveal>
            <Reveal>
              <Shot src="/landing/comparar-rotaciones.webp" alt={t('Comparador: rotación actual frente a dos alternativas con calendario de 12 meses', 'Comparison: current rotation against two alternatives with a 12-month calendar')} caption={t('Comparador de rotaciones con calendario de clima NASA · captura real', 'Rotation comparison with NASA climate calendar · real screenshot')} />
            </Reveal>
            <div className="grid gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
              {features.map((f) => (
                <div key={f.title} className="space-y-2 bg-surface p-6">
                  <f.icon className="h-5 w-5 text-accent" />
                  <h3 className="text-base font-bold">{f.title}</h3>
                  <p className="text-sm leading-relaxed text-muted">{f.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Data & honesty */}
        <section id="datos" className="mx-auto grid max-w-6xl scroll-mt-20 gap-12 px-5 py-24 lg:grid-cols-2">
          <Reveal className="space-y-6">
            <SectionTitle eyebrow={t('Datos abiertos', 'Open data')} title={t('Ciencia de la NASA, sin cajas negras', 'NASA science, no black boxes')} />
            <ul className="space-y-3">
              {[
                t('Cada dato muestra su fuente y su fecha.', 'Every value shows its source and date.'),
                t('Si NASA no responde, lo decimos. Nunca inventamos datos de clima.', 'If NASA does not respond, we say so. We never invent climate data.'),
                t('El índice orienta; no es una probabilidad de éxito ni predice cosechas.', 'The index guides; it is not a probability of success or a harvest forecast.'),
                t('El agricultor y el agrónomo local tienen la última palabra.', 'The farmer and the local agronomist have the final word.'),
              ].map((item) => (
                <li key={item} className="flex gap-3 text-sm leading-relaxed text-fg-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" />{item}</li>
              ))}
            </ul>
          </Reveal>
          <Reveal>
            <dl className="divide-y divide-border rounded-2xl border border-border bg-surface">
              {sources.map(([name, what]) => (
                <div key={name} className="flex items-start gap-4 p-5">
                  <Database className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                  <div>
                    <dt className="text-sm font-bold">{name}</dt>
                    <dd className="text-sm text-muted">{what}</dd>
                  </div>
                </div>
              ))}
            </dl>
          </Reveal>
        </section>

        {/* Who it's for */}
        <section id="para-quien" className="scroll-mt-20 border-t border-border bg-surface">
          <div className="mx-auto max-w-6xl space-y-12 px-5 py-24">
            <Reveal><SectionTitle eyebrow={t('Para quién', 'Who it’s for')} title={t('Del lote familiar a la cooperativa', 'From family plots to cooperatives')} /></Reveal>
            <div className="grid gap-6 md:grid-cols-2">
              <Reveal className="flex h-full flex-col gap-4 rounded-2xl border border-primary/30 bg-bg p-7">
                <Sprout className="h-6 w-6 text-accent" />
                <h3 className="text-xl font-bold">{t('Agricultores', 'Farmers')}</h3>
                <p className="flex-1 text-sm leading-relaxed text-muted">{t('Registra tus parcelas, compara rotaciones y consulta a YachaBot desde el navegador o WhatsApp.', 'Register your fields, compare rotations and ask YachaBot from the browser or WhatsApp.')}</p>
                <div className="flex flex-wrap gap-2">
                  <Link to="/registro" className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-fg hover:bg-primary-hover">{t('Crear cuenta', 'Sign up')} <ArrowRight className="h-4 w-4" /></Link>
                  <a href={KUSI_WHATSAPP_URL} target="_blank" rel="noopener" className="inline-flex h-10 items-center gap-2 rounded-lg border border-border px-4 text-sm font-semibold text-fg-2 hover:bg-surface-2"><MessageCircle className="h-4 w-4" />{t('Escribir a YachaBot', 'Message YachaBot')}</a>
                </div>
              </Reveal>
              <Reveal className="flex h-full flex-col gap-4 rounded-2xl border border-border bg-bg p-7">
                <Users className="h-6 w-6 text-accent" />
                <h3 className="text-xl font-bold">{t('Cooperativas, agrónomos e instituciones', 'Cooperatives, agronomists and institutions')}</h3>
                <p className="flex-1 text-sm leading-relaxed text-muted">{t('Acompaña a muchos productores con la misma evidencia: ideal para extensionistas, municipalidades, ONG y programas agrarios.', 'Support many growers with the same evidence: built for extension agents, municipalities, NGOs and farm programs.')}</p>
                <div>
                  {CONTACT ? (
                    <a href={`mailto:${CONTACT}?subject=${encodeURIComponent('YACHA para mi organización')}`} className="inline-flex h-10 items-center gap-2 rounded-lg border border-border px-4 text-sm font-semibold text-fg hover:bg-surface-2">{t('Hablemos', 'Let’s talk')} <ArrowRight className="h-4 w-4" /></a>
                  ) : (
                    <Link to="/registro" className="inline-flex h-10 items-center gap-2 rounded-lg border border-border px-4 text-sm font-semibold text-fg hover:bg-surface-2">{t('Empezar con una cuenta', 'Start with an account')} <ArrowRight className="h-4 w-4" /></Link>
                  )}
                </div>
              </Reveal>
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="mx-auto max-w-6xl px-5 py-24 text-center">
          <Reveal className="mx-auto max-w-2xl space-y-6">
            <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">{t('Tu próxima campaña, con datos del espacio.', 'Your next season, backed by data from space.')}</h2>
            <Link to="/registro" className="inline-flex h-12 items-center gap-2 rounded-xl bg-primary px-6 text-base font-semibold text-primary-fg hover:bg-primary-hover">
              {t('Crear mi cuenta', 'Create my account')} <ArrowRight className="h-4 w-4" />
            </Link>
          </Reveal>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-10 text-xs text-subtle md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <p className="font-semibold text-muted">YACHA · Soryntel · Huancayo, Perú</p>
            <p>{t('Nacido en el NASA Space Apps Challenge. YACHA usa datos abiertos de la NASA; no está afiliado ni respaldado por la NASA.', 'Born at the NASA Space Apps Challenge. YACHA uses NASA open data; it is not affiliated with or endorsed by NASA.')}</p>
          </div>
          <div className="flex gap-5">
            <Link to="/privacidad" className="hover:text-fg">{t('Privacidad', 'Privacy')}</Link>
            <Link to="/entrar" className="hover:text-fg">{t('Entrar', 'Sign in')}</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
