import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check, Loader2, TriangleAlert } from 'lucide-react';
import { tr } from '../i18n';
import { useTerrainLoading, type TileStep } from '../three/loadingStore';
import type { Language } from '../types';

export type ClimateState = 'loading' | 'ok' | 'unavailable';

interface TwinLoaderProps {
  language: Language;
  parcelName: string;
  /** Terrain request key for this parcel; ignore store state from other parcels. */
  terrainKey: string;
  climate: ClimateState;
}

const GIVE_UP_MS = 28000;

function Row({ label, status, hint }: { label: string; status: 'loading' | 'ok' | 'fallback'; hint?: string }) {
  return (
    <li className="flex items-start gap-2.5 text-xs">
      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
        {status === 'ok' ? (
          <Check className="h-3.5 w-3.5 text-accent" aria-hidden />
        ) : status === 'fallback' ? (
          <TriangleAlert className="h-3.5 w-3.5 text-warn" aria-hidden />
        ) : (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-muted motion-reduce:animate-none" aria-hidden />
        )}
      </span>
      <span className={status === 'ok' ? 'text-fg-2' : status === 'fallback' ? 'text-warn' : 'text-fg'}>
        {label}
        {hint && <span className="ml-1.5 font-mono text-[11px] text-subtle tabular-nums">{hint}</span>}
      </span>
    </li>
  );
}

const hintOf = (s: TileStep) => (s.status === 'loading' && s.total > 0 ? `${s.done}/${s.total}` : undefined);
const stepStatus = (s: TileStep): 'loading' | 'ok' | 'fallback' => (s.status === 'idle' ? 'loading' : s.status);

export function TwinLoader({ language, parcelName, terrainKey, climate }: TwinLoaderProps) {
  const reduce = useReducedMotion();
  const t = useTerrainLoading();
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    setTimedOut(false);
    const id = window.setTimeout(() => setTimedOut(true), GIVE_UP_MS);
    return () => window.clearTimeout(id);
  }, [terrainKey]);

  const mine = t.key === terrainKey;
  const ready = (mine && t.ready) || timedOut;
  const elev: TileStep = mine ? t.elev : { done: 0, total: 0, status: 'loading' };
  const img: TileStep = mine ? t.img : { done: 0, total: 0, status: 'loading' };
  const frac = (s: TileStep) => (s.status === 'ok' || s.status === 'fallback' ? 1 : s.total ? s.done / s.total : 0);
  const pct = ready ? 100 : Math.round((frac(elev) * 0.4 + frac(img) * 0.6) * 100);
  const climateStatus = climate === 'ok' ? 'ok' : climate === 'unavailable' ? 'fallback' : 'loading';

  return (
    <AnimatePresence>
      {!ready && (
        <motion.div
          key="twin-loader"
          role="status"
          aria-live="polite"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0 : 0.45, ease: 'easeOut' }}
          className="absolute inset-0 z-20 flex items-center justify-center overflow-hidden bg-bg"
        >
          <div
            aria-hidden
            className="pointer-events-none absolute left-1/2 top-1/2 h-[28rem] w-[28rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/10 blur-3xl"
          />
          <motion.div
            initial={reduce ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduce ? 0 : 0.4, ease: 'easeOut' }}
            className="relative w-[min(340px,calc(100%-48px))]"
          >
            <p className="text-[11px] font-semibold uppercase tracking-widest text-accent">
              {tr(language, 'Gemelo digital', 'Digital twin')}
            </p>
            <h3 className="mt-1 truncate text-lg font-bold text-fg">{parcelName}</h3>
            <p className="mt-0.5 text-xs text-muted">
              {tr(language, 'Preparando relieve y clima reales de tu parcela', 'Preparing real terrain and climate for your field')}
            </p>

            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              className="mt-5 h-0.5 w-full overflow-hidden rounded-full bg-surface-3"
            >
              <motion.div
                className="h-full rounded-full bg-primary"
                initial={false}
                animate={{ width: `${Math.max(4, pct)}%` }}
                transition={{ duration: reduce ? 0 : 0.35, ease: 'easeOut' }}
              />
            </div>

            <ul className="mt-5 space-y-2.5">
              <Row
                label={
                  elev.status === 'fallback'
                    ? tr(language, 'Relieve no disponible, usando terreno plano', 'Terrain unavailable, using flat ground')
                    : tr(language, 'Relieve NASA SRTM', 'NASA SRTM terrain')
                }
                status={stepStatus(elev)}
                hint={hintOf(elev)}
              />
              <Row
                label={
                  img.status === 'fallback'
                    ? tr(language, 'Imagen no disponible, usando textura base', 'Imagery unavailable, using base texture')
                    : tr(language, 'Imagen satelital', 'Satellite imagery')
                }
                status={stepStatus(img)}
                hint={hintOf(img)}
              />
              <Row
                label={
                  climate === 'unavailable'
                    ? tr(language, 'Clima no disponible, usando valores neutros', 'Climate unavailable, using neutral values')
                    : tr(language, 'Clima NASA POWER · 30 años', 'NASA POWER climate · 30 years')
                }
                status={climateStatus}
              />
            </ul>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
