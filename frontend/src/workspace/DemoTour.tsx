import { useEffect, useRef } from 'react';
import { driver, type DriveStep } from 'driver.js';
import 'driver.js/dist/driver.css';
import './DemoTour.css';
import { tr } from '../i18n';
import type { Language } from '../types';

/** Runs the guided tour whenever `runKey` increments (and the anchors exist). */
export function DemoTour({
  runKey,
  language,
  ready,
  goTwin,
}: {
  runKey: number;
  language: Language;
  ready: boolean;
  goTwin: () => void;
}) {
  const handled = useRef(0);
  const goTwinRef = useRef(goTwin);
  goTwinRef.current = goTwin;

  useEffect(() => {
    if (!runKey || !ready || handled.current === runKey) return;
    handled.current = runKey;
    let drv: ReturnType<typeof driver> | null = null;
    // Wait for the ~2s fly-to to finish before highlighting.
    const timer = window.setTimeout(() => {
      drv = driver({
        showProgress: true,
        animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        overlayOpacity: 0.55,
        nextBtnText: tr(language, 'Siguiente', 'Next'),
        prevBtnText: tr(language, 'Atrás', 'Back'),
        doneBtnText: tr(language, 'Ver gemelo 3D', 'Open 3D twin'),
        progressText: '{{current}} / {{total}}',
        steps: ([
          {
            element: '#map',
            popover: {
              title: tr(language, 'Tu parcela, en el mapa', 'Your field, on the map'),
              description: tr(language, 'Un clic y ya estamos sobre tu lote.', 'One click and we are right over your plot.'),
              side: 'over',
              align: 'center',
            },
          },
          {
            element: '#tour-kpis',
            popover: {
              title: tr(language, 'Datos NASA al instante', 'NASA data, instantly'),
              description: tr(language, 'Décadas de clima satelital resumidas en 4 números.', 'Decades of satellite climate in 4 numbers.'),
              side: 'bottom',
            },
          },
          {
            element: '#tour-recommendation',
            popover: {
              title: tr(language, 'Qué sembrar después', 'What to plant next'),
              description: tr(language, 'La rotación recomendada según agua y suelo.', 'The recommended rotation based on water and soil.'),
              side: 'top',
            },
          },
          {
            element: '#tour-twin-btn',
            popover: {
              title: tr(language, 'Gemelo digital 3D', '3D digital twin'),
              description: tr(language, 'Mira tu campo y su clima en 3D.', 'See your field and its climate in 3D.'),
              side: 'right',
              onNextClick: () => {
                drv?.destroy();
                goTwinRef.current();
              },
            },
          },
        ] as DriveStep[]).filter((s) => typeof s.element === 'string' && document.querySelector(s.element)),
      });
      drv.drive();
    }, 2300);
    return () => {
      window.clearTimeout(timer);
      drv?.destroy();
    };
  }, [runKey, ready, language]);

  return null;
}
